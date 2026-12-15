import { Router } from 'express';
import { z } from 'zod';
import { db } from '@fixgrid/database';
import { actor, id, list, ok, page, requireRole } from '../../lib/http.js';
import { adminOverview } from '../users/overview.js';
import { shopInclude, rated } from '../shops/index.js';
import { category, decideShop, moderate, resolve, setActive } from './service.js';

export const admin = Router();
const reason = z.string().trim().min(1).max(2000);
admin.use(requireRole('ADMIN'));
admin.get('/overview', async (_req, res) => ok(res, await adminOverview()));
admin.get(['/shops', '/shops/pending'], async (req, res) => {
  const where = req.path.endsWith('/pending') ? { status: 'PENDING' as const } : {};
  const [rows, count] = await db.$transaction([
    db.repairShop.findMany({
      where,
      ...page(req),
      orderBy: { updatedAt: 'desc' },
      include: shopInclude,
    }),
    db.repairShop.count({ where }),
  ]);
  list(res, await rated(rows), count);
});
for (const action of ['approve', 'reject']) {
  admin.post('/shops/:id/' + action, async (req, res) => {
    const input = z.strictObject({ reason }).parse(req.body);
    ok(res, await decideShop(actor(req).id, id(req), action === 'approve', input.reason));
  });
}
admin.get('/users', async (req, res) => {
  const [rows, total] = await db.$transaction([
    db.user.findMany({
      ...page(req),
      orderBy: { createdAt: 'desc' },
      select: { id: true, email: true, active: true, role: true, profile: true },
    }),
    db.user.count(),
  ]);
  list(res, rows, total);
});
admin.patch('/users/:id', async (req, res) => {
  const input = z.strictObject({ active: z.boolean(), reason }).parse(req.body);
  ok(res, await setActive(actor(req).id, id(req), input.active, input.reason));
});
admin.get('/reviews', async (req, res) => {
  const [rows, total] = await db.$transaction([
    db.review.findMany({
      ...page(req),
      orderBy: { createdAt: 'desc' },
      include: { shop: { select: { name: true } } },
    }),
    db.review.count(),
  ]);
  list(res, rows, total);
});
admin.patch('/reviews/:id', async (req, res) => {
  const input = z.strictObject({ status: z.enum(['HIDDEN', 'PUBLISHED']), reason }).parse(req.body);
  ok(res, await moderate(actor(req).id, id(req), input.status, input.reason));
});
admin.get('/disputes', async (req, res) => {
  const [rows, total] = await db.$transaction([
    db.dispute.findMany({ ...page(req), orderBy: { createdAt: 'desc' } }),
    db.dispute.count(),
  ]);
  list(res, rows, total);
});
admin.patch('/disputes/:id', async (req, res) => {
  const { resolution } = z.strictObject({ resolution: reason }).parse(req.body);
  ok(res, await resolve(actor(req).id, id(req), resolution));
});
admin.post('/categories', async (req, res) =>
  ok(
    res,
    await category(actor(req).id, z.strictObject({ name: reason.max(100) }).parse(req.body)),
    201,
  ),
);
admin.patch('/categories/:id', async (req, res) => {
  const input = z
    .strictObject({ kind: z.enum(['devices', 'repairs']), active: z.boolean() })
    .parse(req.body);
  ok(res, await category(actor(req).id, { ...input, id: id(req) }));
});
admin.get('/audit-logs', async (req, res) => {
  const [rows, total] = await db.$transaction([
    db.auditLog.findMany({ ...page(req), orderBy: { createdAt: 'desc' } }),
    db.auditLog.count(),
  ]);
  list(res, rows, total);
});
