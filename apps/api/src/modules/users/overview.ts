import { db, Prisma, type RepairStatus } from '@fixgrid/database';
import type { Actor } from '@fixgrid/shared';
const terminal: RepairStatus[] = ['COMPLETED', 'CANCELLED', 'UNREPAIRABLE'];
export async function lowStockCount(shopId?: string) {
  const result = await db.$queryRaw<
    { count: number }[]
  >`SELECT COUNT(*)::int AS count FROM inventory_parts
 WHERE "onHand"-reserved <= 3 ${shopId ? Prisma.sql`AND "shopId"=${shopId}::uuid` : Prisma.empty}`;
  return result[0].count;
}
export async function overview(user: Actor) {
  const customer = user.role === 'CUSTOMER';
  const where: Prisma.RepairRequestWhereInput = customer
    ? { userId: user.id }
    : user.role === 'ADMIN'
      ? {}
      : user.shopId
        ? { shopId: user.shopId }
        : { id: { in: [] } };
  const [
    devices,
    activeRequests,
    pendingQuotes,
    ongoingRepairs,
    completedRepairs,
    lowStock,
    unread,
  ] = await Promise.all([
    customer ? db.device.count({ where: { userId: user.id, archivedAt: null } }) : 0,
    db.repairRequest.count({ where: { ...where, status: { notIn: terminal }, job: null } }),
    db.repairQuote.count({
      where: { request: where, status: 'PENDING', expiresAt: { gt: new Date() } },
    }),
    db.repairRequest.count({
      where: { ...where, status: { notIn: terminal }, job: { isNot: null } },
    }),
    db.repairRequest.count({ where: { ...where, status: 'COMPLETED' } }),
    user.shopId ? lowStockCount(user.shopId) : 0,
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return {
    devices,
    activeRequests,
    pendingQuotes,
    ongoingRepairs,
    completedRepairs,
    lowStock,
    unread,
  };
}
export async function adminOverview() {
  const [
    users,
    verifiedShops,
    pendingShops,
    activeRepairs,
    completedRepairs,
    accepted,
    total,
    lowStock,
    trends,
  ] = await Promise.all([
    db.user.count(),
    db.repairShop.count({ where: { status: 'APPROVED' } }),
    db.repairShop.count({ where: { status: 'PENDING' } }),
    db.repairRequest.count({ where: { status: { notIn: terminal }, job: { isNot: null } } }),
    db.repairRequest.count({ where: { status: 'COMPLETED' } }),
    db.repairQuote.count({ where: { status: 'ACCEPTED' } }),
    db.repairQuote.count(),
    lowStockCount(),
    db.$queryRaw<{ month: string; count: number }[]>`WITH months AS (
   SELECT generate_series(date_trunc('month',now())-interval '5 months',date_trunc('month',now()),interval '1 month') AS month
  ) SELECT to_char(m.month,'Mon YY') AS month,count(s.id)::int AS count
    FROM months m LEFT JOIN service_records s ON s."completedAt">=m.month AND s."completedAt"<m.month+interval '1 month'
    GROUP BY m.month ORDER BY m.month`,
  ]);
  return {
    users,
    verifiedShops,
    pendingShops,
    activeRepairs,
    completedRepairs,
    acceptanceRate: total ? Math.round((1000 * accepted) / total) / 10 : null,
    lowStock,
    trends,
  };
}
