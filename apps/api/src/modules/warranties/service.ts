import { db } from '@fixgrid/database';
import type { Actor } from '@fixgrid/shared';
import { fail } from '../../lib/http.js';
import { type Page, scope, summary } from '../requests/repository.js';
import { warrantyStatus } from './status.js';

const include = {
  serviceRecord: {
    include: {
      job: {
        include: {
          request: { include: summary, omit: { idempotencyKey: true } },
          partsUsed: {
            include: { part: { select: { name: true, sku: true } } },
          },
        },
      },
    },
  },
};
export async function warranties(user: Actor, page: Page) {
  const where = { serviceRecord: { job: { request: scope(user) } } };
  const [rows, total] = await db.$transaction([
    db.warranty.findMany({
      where,
      include,
      orderBy: [{ endDate: 'desc' }, { id: 'asc' }],
      ...page,
    }),
    db.warranty.count({ where }),
  ]);
  return {
    items: rows.map((w) => ({ ...w, status: warrantyStatus(w) })),
    total,
  };
}

export async function warranty(user: Actor, id: string) {
  const row = await db.warranty.findFirst({
    where: { id, serviceRecord: { job: { request: scope(user) } } },
    include,
  });
  if (!row) fail(404, 'Warranty not found.');
  return { ...row, status: warrantyStatus(row) };
}
