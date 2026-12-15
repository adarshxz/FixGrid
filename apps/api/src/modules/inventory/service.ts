import { db, Prisma, type InventoryPart } from '@fixgrid/database';
import type { Actor } from '@fixgrid/shared';
import { z } from 'zod';
import { fail } from '../../lib/http.js';
import { type Page, type Tx, shopOf, transaction } from '../requests/repository.js';

export const money = z.number().int().min(0).max(2_000_000_000);
export const partInput = z.strictObject({
  name: z.string().trim().min(1).max(160),
  sku: z.string().trim().min(1).max(80).toUpperCase(),
  onHand: z.number().int().min(0).max(1_000_000),
  unitCost: money,
  supplierRef: z.string().trim().max(250).nullish(),
  modelIds: z
    .array(z.uuid())
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, 'Duplicate device model.'),
});
export const partPatch = partInput
  .partial()
  .refine((o) => Object.keys(o).length > 0, 'Supply at least one change.');

export function availability(part: Pick<InventoryPart, 'onHand' | 'reserved'>) {
  const available = part.onHand - part.reserved;
  if (available < 0 || part.reserved < 0) fail(409, 'Invalid stock count.');
  return {
    available,
    status: available === 0 ? 'OUT_OF_STOCK' : available <= 3 ? 'LOW' : 'IN_STOCK',
  };
}
const compatibility = { include: { model: true } };
const present = <T extends InventoryPart>(part: T) => ({
  ...part,
  ...availability(part),
});

async function validateModels(tx: Tx, ids: string[]) {
  if ((await tx.deviceModel.count({ where: { id: { in: ids } } })) !== ids.length)
    fail(422, 'Select valid device models.');
  return ids.map((modelId) => ({ modelId }));
}

export async function inventory(user: Actor, page: Page, modelId?: string) {
  const where = {
    shopId: shopOf(user),
    ...(modelId && { compatibility: { some: { modelId } } }),
  };
  const [items, total] = await db.$transaction([
    db.inventoryPart.findMany({
      where,
      include: { compatibility },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      ...page,
    }),
    db.inventoryPart.count({ where }),
  ]);
  return { items: items.map(present), total };
}

export function createPart(user: Actor, input: z.infer<typeof partInput>) {
  return transaction(async (tx) => {
    const shopId = shopOf(user);
    const { modelIds, ...data } = input;
    const part = await tx.inventoryPart.create({
      data: {
        ...data,
        shopId,
        compatibility: { create: await validateModels(tx, modelIds) },
        movements: {
          create: { type: 'ADJUST', actorId: user.id, quantity: data.onHand },
        },
      },
      include: { compatibility },
    });
    return present(part);
  });
}

// Lock in UUID order regardless of quote line order. An empty parts list is
// valid for labour-only repairs. Prisma.join binds parameters, never SQL text.
async function lockParts(tx: Tx, shopId: string, ids: string[]) {
  if (!ids.length) return [];
  const keys = Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`));
  await tx.$queryRaw`SELECT id FROM inventory_parts WHERE "shopId"=${shopId}::uuid AND id IN (${keys}) ORDER BY id FOR UPDATE`;
  const parts = await tx.inventoryPart.findMany({
    where: { id: { in: ids }, shopId },
    include: { compatibility: true },
  });
  if (parts.length !== ids.length) fail(404, 'Inventory part not found.');
  return parts;
}

export function updatePart(user: Actor, id: string, input: z.infer<typeof partPatch>) {
  return transaction(async (tx) => {
    const [part] = await lockParts(tx, shopOf(user), [id]);
    const { modelIds, ...data } = input;
    if (data.onHand !== undefined && data.onHand < part.reserved)
      fail(409, 'On-hand count cannot be less than reserved stock.');
    if (
      modelIds &&
      part.reserved > 0 &&
      part.compatibility.some((c) => !modelIds.includes(c.modelId))
    )
      fail(409, 'Cannot remove compatibility while parts are reserved.');
    const delta = (data.onHand ?? part.onHand) - part.onHand;
    const updated = await tx.inventoryPart.update({
      where: { id },
      data: {
        ...data,
        ...(modelIds && {
          compatibility: {
            deleteMany: {},
            create: await validateModels(tx, modelIds),
          },
        }),
        ...(delta !== 0 && {
          movements: {
            create: { actorId: user.id, quantity: delta, type: 'ADJUST' },
          },
        }),
      },
      include: { compatibility },
    });
    return present(updated);
  });
}

export async function movements(user: Actor, partId: string, page: Page) {
  const where = { partId, part: { shopId: shopOf(user) } };
  if (
    !(await db.inventoryPart.findFirst({
      where: { id: partId, shopId: where.part.shopId },
    }))
  )
    fail(404, 'Inventory part not found.');
  const [items, total] = await db.$transaction([
    db.inventoryMovement.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...page,
    }),
    db.inventoryMovement.count({ where }),
  ]);
  return { items, total };
}

type Line = { partId: string; quantity: number };

export async function compatibleParts(tx: Tx, shopId: string, modelId: string, items: Line[]) {
  const rows = await lockParts(
    tx,
    shopId,
    items.map((i) => i.partId),
  );
  return items.map((item) => {
    const part = rows.find((p) => p.id === item.partId);
    if (!part?.compatibility.some((c) => c.modelId === modelId))
      fail(422, 'A quoted part is incompatible with this device.');
    return {
      ...item,
      unitCost: part.unitCost,
      name: part.name,
      available: availability(part).available,
    };
  });
}

// Caller owns the request lock. Acquire and validate the entire bill of
// materials before any mutation; retries are checked against the exact job.
export async function reserve(
  tx: Tx,
  actorId: string,
  jobId: string,
  shopId: string,
  modelId: string,
  items: Line[],
) {
  const holds = await tx.inventoryReservation.findMany({ where: { jobId } });
  if (holds.length) {
    if (
      holds.length === items.length &&
      items.every((i) =>
        holds.some(
          (h) => h.status === 'RESERVED' && h.partId === i.partId && h.quantity === i.quantity,
        ),
      )
    )
      return true;
    fail(409, 'Job already has a different reservation.');
  }
  const lines = await compatibleParts(tx, shopId, modelId, items);
  if (lines.some((i) => i.available < i.quantity)) return false;
  for (const { partId, quantity } of lines) {
    await tx.inventoryPart.update({
      where: { id: partId },
      data: {
        reserved: { increment: quantity },
        reservations: { create: { jobId, quantity } },
        movements: { create: { type: 'RESERVE', quantity, jobId, actorId } },
      },
    });
  }
  return true;
}

export async function settle(
  tx: Tx,
  actorId: string,
  jobId: string,
  shopId: string,
  type: 'CONSUME' | 'RELEASE',
  items: Line[],
) {
  const held = await tx.inventoryReservation.findMany({
    where: { jobId, status: 'RESERVED' },
  });
  const installing = type === 'CONSUME';
  if (
    installing &&
    (items.length !== held.length ||
      !items.every((i) => held.some((h) => h.partId === i.partId && h.quantity === i.quantity)))
  )
    fail(409, 'All quoted parts must be reserved before installation.');
  await lockParts(
    tx,
    shopId,
    held.map((h) => h.partId),
  );
  for (const { id, partId, quantity } of held) {
    await tx.inventoryReservation.update({
      where: { id, status: 'RESERVED' },
      data: { status: installing ? 'CONSUMED' : 'RELEASED' },
    });
    await tx.inventoryPart.update({
      where: { id: partId },
      data: {
        reserved: { decrement: quantity },
        ...(installing && {
          consumed: { increment: quantity },
          onHand: { decrement: quantity },
          usages: { create: { jobId, quantity } },
        }),
        movements: { create: { type, quantity, actorId, jobId } },
      },
    });
  }
}
