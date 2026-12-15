import { type Prisma, type RepairRequest, type RepairStatus, db } from '@fixgrid/database';
import type { Actor } from '@fixgrid/shared';
import { fail } from '../../lib/http.js';
import { type Action, checkTransition, statusTitles } from '../repairs/lifecycle.js';
import { warrantyStatus } from '../warranties/status.js';

export type Tx = Prisma.TransactionClient;
export type Page = { skip: number; take: number };

export function shopOf(user: Actor) {
  if (user.role !== 'TECHNICIAN' || !user.shopId) fail(403, 'Register a shop to continue.');
  return user.shopId;
}

export function scope(user: Actor): Prisma.RepairRequestWhereInput {
  if (user.role === 'CUSTOMER') return { userId: user.id };
  if (user.role === 'TECHNICIAN') return { shopId: shopOf(user) };
  if (user.role === 'ADMIN') return {};
  return fail(403, 'Access denied.');
}

export const summary = {
  device: {
    select: {
      id: true,
      modelId: true,
      model: true,
      condition: true,
      purchaseDate: true,
      imageKey: true,
    },
  },
  category: { select: { id: true, name: true } },
  shop: {
    select: {
      id: true,
      name: true,
      address: true,
      phone: true,
      location: true,
    },
  },
} satisfies Prisma.RepairRequestInclude;

const part = { select: { name: true, sku: true } };
const details = {
  ...summary,
  images: true,
  diagnosis: true,
  history: { orderBy: { createdAt: 'asc' } },
  quotes: { include: { items: true }, orderBy: { createdAt: 'desc' } },
  disputes: { orderBy: { createdAt: 'desc' } },
  job: {
    include: {
      reservations: { include: { part } },
      partsUsed: { include: { part } },
      serviceRecord: { include: { warranty: true } },
      review: {
        select: {
          id: true,
          userId: true,
          shopId: true,
          jobId: true,
          rating: true,
          comment: true,
          status: true,
          createdAt: true,
        },
      },
    },
  },
} satisfies Prisma.RepairRequestInclude;

type FullRequest = Prisma.RepairRequestGetPayload<{
  include: typeof details;
  omit: { idempotencyKey: true };
}>;
function present(record: FullRequest, user: Actor) {
  // Moderated content remains visible to its author and moderators only.
  if (user.role === 'TECHNICIAN' && record.job?.review?.status === 'HIDDEN')
    record.job.review = null;
  const service = record.job?.serviceRecord;
  if (service?.warranty)
    Object.assign(service.warranty, {
      status: warrantyStatus(service.warranty),
    });
  return record;
}

function byId(id: string, allowJob = false): Prisma.RepairRequestWhereInput {
  return allowJob ? { OR: [{ id }, { job: { id } }] } : { id };
}

export async function findRequest(tx: Tx, user: Actor, id: string, allowJob = false) {
  const row = await tx.repairRequest.findFirst({
    where: { ...scope(user), ...byId(id, allowJob) },
    include: details,
    omit: { idempotencyKey: true },
  });
  if (!row) fail(404, 'Repair request not found.');
  return present(row, user);
}

// Resolve ownership before acquiring a row lock. Every workflow write takes
// this same lock, then reads fresh state under READ COMMITTED.
export async function lockRequest(tx: Tx, user: Actor, id: string, allowJob = false) {
  const where = { ...scope(user), ...byId(id, allowJob) };
  const row = await tx.repairRequest.findFirst({ where, select: { id: true } });
  if (!row) fail(404, 'Repair request not found.');
  await tx.$queryRaw`SELECT id FROM repair_requests WHERE id = ${row.id}::uuid FOR UPDATE`;
  const current = await tx.repairRequest.findFirst({
    where: { ...scope(user), id: row.id },
    include: {
      shop: {
        select: {
          status: true,
          members: {
            where: { user: { active: true } },
            select: { id: true },
            take: 1,
          },
        },
      },
      device: { select: { modelId: true } },
      diagnosis: true,
      job: { include: { quote: { include: { items: true } } } },
    },
  });
  if (!current) fail(404, 'Repair request not found.');
  if (user.role === 'TECHNICIAN' && current.shop.status !== 'APPROVED')
    fail(403, 'Shop verification required.');
  return current;
}

export async function requests(
  user: Actor,
  filter: Prisma.RepairRequestWhereInput,
  pagination: Page,
) {
  const where = { ...scope(user), ...filter };
  const [records, total] = await db.$transaction([
    db.repairRequest.findMany({
      where,
      include: details,
      omit: { idempotencyKey: true },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      ...pagination,
    }),
    db.repairRequest.count({ where }),
  ]);
  return { records: records.map((r) => present(r, user)), total };
}

export async function notify(tx: Tx, row: RepairRequest, title: string) {
  const members = await tx.shopMember.findMany({
    where: { shopId: row.shopId },
    select: { userId: true },
  });
  const recipients = new Set([row.userId, ...members.map((m) => m.userId)]);
  await tx.notification.createMany({
    data: [...recipients].map((userId) => ({
      userId,
      requestId: row.id,
      title,
      message: 'Open repair #' + row.id.slice(0, 8).toUpperCase() + ' for details.',
    })),
  });
}

export async function move(
  tx: Tx,
  user: Actor,
  row: RepairRequest,
  toStatus: RepairStatus,
  action: Action,
  notifyParticipants = true,
) {
  checkTransition(row.status, toStatus, user.role, action);
  // PostgreSQL now() is fixed at transaction start. A request may acquire
  // its lock after a newer transaction or advance twice on a stock shortage.
  const previous = await tx.repairStatusHistory.findFirst({
    where: { requestId: row.id },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  const createdAt = new Date(Math.max(Date.now(), (previous?.createdAt.getTime() ?? 0) + 1));
  const updated = await tx.repairRequest.update({
    where: { id: row.id, version: row.version },
    data: {
      status: toStatus,
      version: { increment: 1 },
      history: {
        create: {
          fromStatus: row.status,
          toStatus,
          actorId: user.id,
          createdAt,
        },
      },
    },
  });
  if (notifyParticipants) await notify(tx, row, statusTitles[toStatus]);
  return updated;
}

export const transaction = <T>(work: (tx: Tx) => Promise<T>) =>
  db.$transaction(work, {
    maxWait: 5000,
    timeout: 15000,
    isolationLevel: 'ReadCommitted',
  });
