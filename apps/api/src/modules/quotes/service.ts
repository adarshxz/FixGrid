import type { Actor } from '@fixgrid/shared';
import { db } from '@fixgrid/database';
import { z } from 'zod';
import { fail } from '../../lib/http.js';
import { compatibleParts, money, reserve } from '../inventory/service.js';
import {
  type Page,
  findRequest,
  lockRequest,
  move,
  notify,
  scope,
  transaction,
} from '../requests/repository.js';
import { statusTitles } from '../repairs/lifecycle.js';

export const warrantyFields = {
  warrantyDays: z.number().int().min(0).max(3650),
  warrantyTerms: z.string().trim().max(2000).nullish(),
};
export function validTerms(value: { warrantyDays: number; warrantyTerms?: string | null }) {
  return !value.warrantyDays || !!value.warrantyTerms;
}
export const quoteInput = z
  .strictObject({
    laborCost: money,
    additionalCost: money,
    estimatedDays: z.number().int().min(1).max(365),
    ...warrantyFields,
    notes: z.string().trim().max(2000).nullish(),
    expiresAt: z.iso
      .datetime({ offset: true })
      .transform((str) => new Date(str))
      .refine((d) => d > new Date(), 'Expiry must be in the future.'),
    expectedLifeMonths: z.number().int().min(1).max(240).nullish(),
    items: z
      .array(
        z.strictObject({
          partId: z.uuid(),
          quantity: z.number().int().min(1).max(10000),
        }),
      )
      .max(50)
      .refine(
        (lines) => new Set(lines.map((i) => i.partId)).size === lines.length,
        'Combine duplicate parts.',
      ),
  })
  .refine(validTerms, 'Enter terms for the offered warranty.');

export async function quotes(user: Actor, requestId: string, page: Page) {
  const where = { requestId, request: scope(user) };
  if (
    !(await db.repairRequest.findFirst({
      where: { id: requestId, ...scope(user) },
    }))
  )
    fail(404, 'Repair request not found.');
  const [items, total] = await db.$transaction([
    db.repairQuote.findMany({
      where,
      include: { items: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...page,
    }),
    db.repairQuote.count({ where }),
  ]);
  return { items, total };
}

export function submitQuote(user: Actor, requestId: string, input: z.infer<typeof quoteInput>) {
  return transaction(async (tx) => {
    const row = await lockRequest(tx, user, requestId);
    if (!row.diagnosis || !['DIAGNOSED', 'QUOTE_REJECTED', 'QUOTE_PENDING'].includes(row.status))
      fail(409, 'A diagnosis is required before issuing an open quote.');
    const { items, ...data } = input;
    const lines = await compatibleParts(tx, row.shopId, row.device.modelId, items);
    const partsCost = lines.reduce((cost, i) => cost + i.unitCost * i.quantity, 0);
    const totalCost = money.parse(partsCost + data.laborCost + data.additionalCost);
    const quote = await tx.repairQuote.create({
      data: {
        ...data,
        requestId,
        technicianId: user.id,
        partsCost,
        totalCost,
        warrantyTerms: data.warrantyDays ? data.warrantyTerms : null,
        items: {
          create: lines.map(({ partId, quantity, unitCost, name }) => ({
            partId,
            quantity,
            unitCost,
            name,
          })),
        },
      },
      include: { items: true },
    });
    if (row.status === 'QUOTE_PENDING') await notify(tx, row, statusTitles.QUOTE_PENDING);
    else await move(tx, user, row, 'QUOTE_PENDING', 'quote');
    return quote;
  });
}

export function decideQuote(user: Actor, id: string, accept: boolean) {
  return transaction(async (tx) => {
    const ref = await tx.repairQuote.findFirst({
      where: { id, request: scope(user) },
      select: { requestId: true },
    });
    if (!ref) fail(404, 'Quote not found.');
    const requestId = ref.requestId;
    const row = await lockRequest(tx, user, requestId);
    const quote = await tx.repairQuote.findUniqueOrThrow({
      where: { id },
      include: { items: true },
    });
    if (accept && row.job?.quoteId === id && quote.status === 'ACCEPTED')
      return findRequest(tx, user, requestId);
    if (row.status !== 'QUOTE_PENDING' || quote.status !== 'PENDING' || row.job)
      fail(409, 'This quote is no longer open.');
    if (accept) {
      if (row.shop.status !== 'APPROVED' || row.shop.members.length === 0)
        fail(409, 'The repair shop is no longer verified.');
      if (quote.expiresAt <= new Date()) fail(409, 'This quote has expired.');
      await tx.repairQuote.update({
        where: { id },
        data: { status: 'ACCEPTED' },
      });
      await tx.repairQuote.updateMany({
        where: { requestId, status: 'PENDING' },
        data: { status: 'REJECTED' },
      });
      const job = await tx.repairJob.create({
        data: { requestId, quoteId: id },
      });
      const ready = await reserve(tx, user.id, job.id, row.shopId, row.device.modelId, quote.items);
      // Persist approval even when the next state immediately records a
      // shortage. Send one combined notification in that case.
      const approved = await move(tx, user, row, 'QUOTE_ACCEPTED', 'accept', ready);
      if (!ready) await move(tx, user, approved, 'AWAITING_PARTS', 'shortage');
    } else {
      await tx.repairQuote.update({
        where: { id },
        data: { status: 'REJECTED' },
      });
      const open = await tx.repairQuote.count({
        where: { requestId, status: 'PENDING', expiresAt: { gt: new Date() } },
      });
      if (open) await notify(tx, row, statusTitles.QUOTE_REJECTED);
      else await move(tx, user, row, 'QUOTE_REJECTED', 'reject');
    }
    return findRequest(tx, user, requestId);
  });
}
