import { db } from '@fixgrid/database';
import type { Actor } from '@fixgrid/shared';
import { z } from 'zod';
import { fail } from '../../lib/http.js';
import { type Page, lockRequest, transaction } from '../requests/repository.js';

export const reviewInput = z.strictObject({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(5).max(2000),
});

export function review(user: Actor, id: string, input: z.infer<typeof reviewInput>) {
  return transaction(async (tx) => {
    const row = await lockRequest(tx, user, id, true);
    if (row.status !== 'COMPLETED' || !row.job) fail(409, 'Reviews require a completed repair.');
    if (await tx.review.findUnique({ where: { jobId: row.job.id } }))
      fail(409, 'This repair already has a review.');
    const member = await tx.shopMember.findFirst({
      where: { shopId: row.shopId, userId: user.id },
    });
    if (member) fail(403, 'You cannot review your own shop.');
    return tx.review.create({
      data: {
        jobId: row.job.id,
        userId: user.id,
        shopId: row.shopId,
        ...input,
      },
    });
  });
}

export async function publicReviews(shopId: string, page: Page) {
  const shop = await db.repairShop.findFirst({
    where: {
      id: shopId,
      status: 'APPROVED',
      members: { some: { user: { active: true } } },
    },
  });
  if (!shop) fail(404, 'Verified shop not found.');
  const where = {
    shopId,
    status: 'PUBLISHED' as const,
    job: { request: { status: 'COMPLETED' as const } },
  };
  const [items, total] = await db.$transaction([
    db.review.findMany({
      where,
      select: {
        id: true,
        rating: true,
        comment: true,
        createdAt: true,
        status: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...page,
    }),
    db.review.count({ where }),
  ]);
  return { items, total };
}
