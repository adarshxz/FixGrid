import { Router } from 'express';
import { db, type Prisma, type Device } from '@fixgrid/database';
import { deviceType } from '@fixgrid/shared';
import { z } from 'zod';
import { actor, fail, id, list, ok, page, requireRole } from '../../lib/http.js';
import { imageKey, encrypt, ensureUpload } from './files.js';

const label = z.string().trim().min(1).max(100);
const modelSchema = z.strictObject({ type: deviceType, brand: label, model: label });
const deviceSchema = modelSchema.extend({
  purchaseDate: z.iso
    .date()
    .transform((d) => new Date(d))
    .refine((d) => d.getTime() <= Date.now(), 'Purchase date cannot be in the future.'),
  condition: z.string().trim().min(1).max(500),
  serial: z.string().trim().max(150).optional(),
  imageKey: imageKey.nullish(),
});
function safeDevice({ serialEncrypted, ...value }: Device) {
  return { ...value, hasSerial: !!serialEncrypted };
}
async function modelFor(tx: Prisma.TransactionClient, data: z.infer<typeof modelSchema>) {
  const category = await tx.deviceCategory.findUnique({ where: { type: data.type } });
  if (!category?.active) fail(400, 'Device category unavailable.');
  return tx.deviceModel.upsert({ where: { type_brand_model: data }, create: data, update: {} });
}
async function saveDevice(userId: string, body: unknown, deviceId?: string) {
  const data = deviceId ? deviceSchema.partial().parse(body) : deviceSchema.parse(body);
  if (data.imageKey && !data.imageKey.startsWith(userId + '_'))
    fail(403, 'Use your own device photo.');
  if (data.imageKey) await ensureUpload(data.imageKey);
  return db.$transaction(
    async (tx) => {
      if (deviceId)
        await tx.$queryRaw`SELECT id FROM devices WHERE id=${deviceId}::uuid AND "userId"=${userId}::uuid FOR UPDATE`;
      const existing = deviceId
        ? await tx.device.findFirstOrThrow({
            where: { id: deviceId, userId, archivedAt: null },
            include: { model: true, _count: { select: { requests: true } } },
          })
        : null;
      const model = modelSchema.parse({
        type: data.type ?? existing?.model.type,
        brand: data.brand ?? existing?.model.brand,
        model: data.model ?? existing?.model.model,
      });
      const same =
        existing &&
        model.type === existing.model.type &&
        model.brand === existing.model.brand &&
        model.model === existing.model.model;
      if (existing?._count.requests && !same)
        fail(
          409,
          'Model changes would alter this device’s repair history. Register a new device instead.',
        );
      const modelId = same ? existing.modelId : (await modelFor(tx, model)).id;
      const values = {
        modelId,
        condition: data.condition ?? existing!.condition,
        purchaseDate: data.purchaseDate ?? existing!.purchaseDate,
        imageKey: data.imageKey,
        serialEncrypted: data.serial ? encrypt(data.serial) : undefined,
      };
      return safeDevice(
        existing
          ? await tx.device.update({
              where: { id: existing.id },
              data: values,
              include: { model: true },
            })
          : await tx.device.create({ data: { userId, ...values }, include: { model: true } }),
      );
    },
    { isolationLevel: 'Serializable' },
  );
}

export const devices = Router();
devices.get('/categories', async (req, res) => {
  const where = req.user?.role === 'ADMIN' ? {} : { active: true };
  const [devices, repairs] = await Promise.all([
    db.deviceCategory.findMany({ where, orderBy: { type: 'asc' } }),
    db.repairCategory.findMany({ where, orderBy: { name: 'asc' } }),
  ]);
  ok(res, { devices, repairs });
});
devices.get('/models', requireRole('TECHNICIAN', 'CUSTOMER', 'ADMIN'), async (req, res) => {
  const q = label.optional().parse(req.query.q);
  const where: Prisma.DeviceModelWhereInput = q
    ? {
        OR: [
          { brand: { contains: q, mode: 'insensitive' } },
          { model: { contains: q, mode: 'insensitive' } },
        ],
      }
    : {};
  const [data, total] = await db.$transaction([
    db.deviceModel.findMany({
      where,
      ...page(req),
      orderBy: [{ brand: 'asc' }, { model: 'asc' }, { id: 'asc' }],
    }),
    db.deviceModel.count({ where }),
  ]);
  list(res, data, total);
});
devices.post('/models', requireRole('TECHNICIAN'), async (req, res) =>
  ok(res, await db.$transaction((tx) => modelFor(tx, modelSchema.parse(req.body))), 201),
);
devices.use('/devices', requireRole('CUSTOMER'));
devices.get('/devices', async (req, res) => {
  const where = { userId: actor(req).id, archivedAt: null };
  const [items, total] = await db.$transaction([
    db.device.findMany({
      where,
      ...page(req),
      orderBy: { createdAt: 'desc' },
      include: { model: true },
    }),
    db.device.count({ where }),
  ]);
  list(res, items.map(safeDevice), total);
});
devices.post('/devices', async (req, res) =>
  ok(res, await saveDevice(actor(req).id, req.body), 201),
);
devices.patch('/devices/:id', async (req, res) =>
  ok(res, await saveDevice(actor(req).id, req.body, id(req))),
);
devices.get('/devices/:id', async (req, res) =>
  ok(
    res,
    safeDevice(
      await db.device.findFirstOrThrow({
        where: { id: id(req), userId: actor(req).id },
        include: { model: true },
      }),
    ),
  ),
);
devices.delete('/devices/:id', async (req, res) => {
  const deviceId = id(req),
    userId = actor(req).id;
  const updated = await db.device.updateMany({
    where: { id: deviceId, userId, archivedAt: null },
    data: { archivedAt: new Date() },
  });
  if (!updated.count) fail(404, 'Device not found.');
  ok(res, { archived: true });
});
