import { db, type Prisma, type ReviewStatus } from '@fixgrid/database';
import { fail } from '../../lib/http.js';
type Tx = Prisma.TransactionClient;
function audit(
  tx: Tx,
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  reason?: string,
) {
  return tx.auditLog.create({ data: { actorId, action, entity, entityId, reason } });
}
const serializable = { isolationLevel: 'Serializable' } as const;
export function decideShop(actorId: string, shopId: string, approved: boolean, reason: string) {
  return db.$transaction(async (tx) => {
    const status = approved ? 'APPROVED' : 'REJECTED';
    const shop = await tx.repairShop.findUniqueOrThrow({
      where: { id: shopId },
      include: { members: true, verifications: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    const latest = shop.verifications[0];
    if (!latest || shop.status === status) fail(409, 'No verification change to apply.');
    if (latest.status === 'PENDING')
      await tx.shopVerification.update({
        where: { id: latest.id, status: 'PENDING' },
        data: { status, reason, reviewerId: actorId },
      });
    else
      await tx.shopVerification.create({
        data: { shopId, details: latest.details, reason, status, reviewerId: actorId },
      });
    const updated = await tx.repairShop.update({ where: { id: shopId }, data: { status } });
    await audit(tx, actorId, 'SHOP_' + status, 'RepairShop', shopId, reason);
    await tx.notification.createMany({
      data: shop.members.map(({ userId }) => ({
        userId,
        title: approved ? 'Shop approved' : 'Shop verification declined',
        message: reason,
      })),
    });
    return updated;
  }, serializable);
}
export function setActive(actorId: string, id: string, active: boolean, reason: string) {
  return db.$transaction(async (tx) => {
    if (id === actorId) fail(409, 'You cannot change your own account status.');
    const user = await tx.user.update({
      where: { id },
      data: { active, sessionVersion: { increment: 1 } },
      select: { id: true, role: true, active: true },
    });
    await audit(tx, actorId, active ? 'USER_ACTIVATED' : 'USER_SUSPENDED', 'User', id, reason);
    return user;
  });
}
export function moderate(actorId: string, id: string, status: ReviewStatus, reason: string) {
  return db.$transaction(async (tx) => {
    const record = await tx.review.update({ where: { id }, data: { status, reason } });
    await audit(tx, actorId, 'REVIEW_' + status, 'Review', id, reason);
    return record;
  });
}
export function resolve(actorId: string, id: string, resolution: string) {
  return db.$transaction(async (tx) => {
    const record = await tx.dispute.update({
      where: { id, resolvedAt: null },
      data: { resolution, resolvedAt: new Date() },
    });
    await audit(tx, actorId, 'DISPUTE_RESOLVED', 'Dispute', id, resolution);
    await tx.notification.create({
      data: {
        title: 'Dispute resolved',
        message: resolution,
        userId: record.userId,
        requestId: record.requestId,
      },
    });
    return record;
  });
}
export function category(
  actorId: string,
  action: { name: string } | { kind: 'devices' | 'repairs'; id: string; active: boolean },
) {
  return db.$transaction(async (tx) => {
    if ('name' in action) {
      const record = await tx.repairCategory.create({ data: action });
      await audit(tx, actorId, 'CATEGORY_ADDED', 'RepairCategory', record.id, record.name);
      return record;
    }
    const { kind, id, active } = action,
      params = { where: { id }, data: { active } };
    const record =
      kind === 'devices'
        ? await tx.deviceCategory.update(params)
        : await tx.repairCategory.update(params);
    await audit(tx, actorId, active ? 'CATEGORY_ACTIVATED' : 'CATEGORY_DISABLED', kind, id);
    return record;
  });
}
