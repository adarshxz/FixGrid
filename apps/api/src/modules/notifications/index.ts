import { Router } from 'express';
import { db } from '@fixgrid/database';
import { actor, id, list, ok, page } from '../../lib/http.js';
import { overview } from '../users/overview.js';
export const notifications = Router();
notifications.get('/overview', async (req, res) => ok(res, await overview(actor(req))));
notifications.get('/notifications', async (req, res) => {
  const where = { userId: actor(req).id };
  const [data, total] = await db.$transaction([
    db.notification.findMany({
      where,
      ...page(req),
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    }),
    db.notification.count({ where }),
  ]);
  list(res, data, total);
});
notifications.patch('/notifications/:id/read', async (req, res) => {
  const where = { id: id(req), userId: actor(req).id };
  await db.notification.updateMany({
    where: { ...where, readAt: null },
    data: { readAt: new Date() },
  });
  ok(res, await db.notification.findFirstOrThrow({ where }));
});
