import { Router } from 'express';
import { db, type Prisma } from '@fixgrid/database';
import { deviceType } from '@fixgrid/shared';
import { actor, fail, id, list, ok, page, requireRole } from '../../lib/http.js';
import { z } from 'zod';
const text = z.string().trim().min(1).max(150);
const shopInput = z.strictObject({
  name: text,
  location: text,
  address: z.string().trim().min(1).max(300),
  description: z.string().trim().min(1).max(2000),
  phone: text.min(7).max(20),
  deviceTypes: z.array(deviceType).min(1).max(2),
  categoryIds: z.array(z.uuid()).min(1).max(100),
  details: z.string().trim().min(1).max(3000),
});
const filters = z.object({
  q: z.string().trim().max(150).optional(),
  type: deviceType.optional(),
  location: z.string().trim().max(150).optional(),
  categoryId: z.uuid().optional(),
});
export const shopInclude = {
  categories: true,
  verifications: { orderBy: { createdAt: 'desc' as const } },
};

async function saveShop(userId: string, input: unknown, shopId?: string) {
  const { categoryIds, details, ...values } = shopInput.parse(input);
  return db.$transaction(
    async (tx) => {
      const categories = await tx.repairCategory.count({
        where: { id: { in: categoryIds }, active: true },
      });
      const types = await tx.deviceCategory.count({
        where: { type: { in: values.deviceTypes }, active: true },
      });
      if (categories !== categoryIds.length || types !== values.deviceTypes.length)
        fail(400, 'Only active categories are allowed.');
      const links = categoryIds.map((id) => ({ id }));
      const data = { ...values, verifications: { create: { details } } };
      if (shopId) {
        const old = await tx.repairShop.findFirstOrThrow({
          where: { id: shopId, members: { some: { userId } } },
        });
        if (old.status === 'PENDING')
          await tx.shopVerification.updateMany({
            where: { shopId, status: 'PENDING' },
            data: { status: 'REJECTED', reason: 'Replaced by a new submission' },
          });
        return tx.repairShop.update({
          where: { id: shopId },
          data: { ...data, status: 'PENDING', categories: { set: links } },
          include: shopInclude,
        });
      }
      return tx.repairShop.create({
        data: { ...data, members: { create: { userId } }, categories: { connect: links } },
        include: shopInclude,
      });
    },
    { isolationLevel: 'Serializable' },
  );
}
export async function rated<T extends { id: string }>(shops: T[]) {
  const groups = await db.review.groupBy({
    by: ['shopId'],
    where: {
      shopId: { in: shops.map((s) => s.id) },
      status: 'PUBLISHED',
      job: { request: { status: 'COMPLETED' } },
    },
    _avg: { rating: true },
    _count: true,
  });
  return shops.map((shop) => {
    const row = groups.find((g) => g.shopId === shop.id);
    return { ...shop, rating: row?._avg.rating ?? null, reviewCount: row?._count ?? 0 };
  });
}
export const shops = Router();
shops.get('/shops', async (req, res) => {
  const { q, type, location, categoryId } = filters.parse(req.query);
  const where: Prisma.RepairShopWhereInput = {
    status: 'APPROVED',
    members: { some: { user: { active: true } } },
    name: { contains: q, mode: 'insensitive' },
    location: { contains: location, mode: 'insensitive' },
    deviceTypes: type ? { has: type } : undefined,
    categories: { some: { id: categoryId, active: true } },
  };
  const [data, total] = await db.$transaction([
    db.repairShop.findMany({
      where,
      ...page(req),
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: { categories: { where: { active: true } } },
    }),
    db.repairShop.count({ where }),
  ]);
  list(res, await rated(data), total);
});
shops.get('/shops/mine', requireRole('TECHNICIAN'), async (req, res) => {
  const shopId = actor(req).shopId;
  const data = shopId
    ? await db.repairShop.findUnique({ where: { id: shopId }, include: shopInclude })
    : null;
  ok(res, data ? (await rated([data]))[0] : null);
});
shops.get('/shops/:id', async (req, res) => {
  const shopId = id(req);
  const internal = req.user?.role === 'ADMIN' || req.user?.shopId === shopId;
  const data = await db.repairShop.findFirstOrThrow({
    where: {
      id: shopId,
      ...(internal ? {} : { status: 'APPROVED', members: { some: { user: { active: true } } } }),
    },
    include: internal ? shopInclude : { categories: { where: { active: true } } },
  });
  ok(res, (await rated([data]))[0]);
});
shops.post('/shops', requireRole('TECHNICIAN'), async (req, res) =>
  ok(res, await saveShop(actor(req).id, req.body), 201),
);
shops.patch('/shops/:id', requireRole('TECHNICIAN'), async (req, res) => {
  if (actor(req).shopId !== id(req)) fail(403, 'You cannot edit this shop.');
  ok(res, await saveShop(actor(req).id, req.body, id(req)));
});
