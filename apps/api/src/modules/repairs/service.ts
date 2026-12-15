import type { Actor } from '@fixgrid/shared';
import { db } from '@fixgrid/database';
import { z } from 'zod';
import { fail } from '../../lib/http.js';
import { money, reserve, settle } from '../inventory/service.js';
import { validTerms, warrantyFields } from '../quotes/service.js';
import { type Page, findRequest, lockRequest, move, transaction } from '../requests/repository.js';
import { checkTransition } from './lifecycle.js';

export const progress = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.enum(['UNDER_REVIEW', 'IN_REPAIR', 'READY_FOR_HANDOVER']),
  }),
  z.strictObject({
    status: z.enum(['DIAGNOSED', 'UNREPAIRABLE']),
    findings: z.string().trim().min(5).max(3000),
  }),
  z.strictObject({ status: z.literal('QUOTE_ACCEPTED') }),
  z.strictObject({ status: z.literal('QUALITY_CHECK') }),
  z
    .strictObject({
      status: z.literal('COMPLETED'),
      workPerformed: z.string().trim().min(5).max(3000),
      finalCost: money,
      ...warrantyFields,
    })
    .refine(validTerms, 'Enter the warranty terms.'),
]);

export function transition(user: Actor, id: string, input: z.infer<typeof progress>) {
  return transaction(async (tx) => {
    const row = await lockRequest(tx, user, id, true);
    const { job } = row;
    const technicianId = user.id;
    switch (input.status) {
      case 'DIAGNOSED':
      case 'UNREPAIRABLE': {
        checkTransition(row.status, input.status, user.role, 'diagnose');
        const { findings } = input;
        await tx.diagnosis.upsert({
          where: { requestId: row.id },
          create: { requestId: row.id, findings, technicianId },
          update: { findings, technicianId },
        });
        await move(tx, user, row, input.status, 'diagnose');
        break;
      }
      case 'QUOTE_ACCEPTED': {
        if (!job) fail(409, 'No accepted quote.');
        if (row.status === 'QUOTE_ACCEPTED') return findRequest(tx, user, row.id);
        checkTransition(row.status, input.status, user.role, 'restock');
        const ready = await reserve(
          tx,
          user.id,
          job.id,
          row.shopId,
          row.device.modelId,
          job.quote.items,
        );
        if (!ready) fail(409, 'Insufficient stock for all required parts.');
        await move(tx, user, row, input.status, 'restock');
        break;
      }
      case 'QUALITY_CHECK': {
        if (!job) fail(409, 'No approved repair job.');
        checkTransition(row.status, input.status, user.role, 'install');
        await settle(tx, user.id, job.id, row.shopId, 'CONSUME', job.quote.items);
        await move(tx, user, row, input.status, 'install');
        break;
      }
      case 'COMPLETED': {
        if (!job) fail(409, 'No approved repair job.');
        checkTransition(row.status, input.status, user.role, 'handover');
        const { warrantyDays, workPerformed, finalCost, warrantyTerms } = input;
        const completedAt = new Date();
        await tx.serviceRecord.create({
          data: {
            jobId: job.id,
            technicianId,
            workPerformed,
            finalCost,
            completedAt,
            ...(warrantyDays > 0 &&
              warrantyTerms && {
                warranty: {
                  create: {
                    startDate: completedAt,
                    endDate: new Date(completedAt.getTime() + warrantyDays * 86400000),
                    durationDays: warrantyDays,
                    terms: warrantyTerms,
                  },
                },
              }),
          },
        });
        await move(tx, user, row, input.status, 'handover');
        break;
      }
      default:
        if (input.status !== 'UNDER_REVIEW' && !job) fail(409, 'No approved repair job.');
        await move(tx, user, row, input.status, 'progress');
    }
    return findRequest(tx, user, row.id);
  });
}

export function cancel(user: Actor, id: string) {
  return transaction(async (tx) => {
    const row = await lockRequest(tx, user, id);
    checkTransition(row.status, 'CANCELLED', user.role, 'cancel');
    if (row.job) await settle(tx, user.id, row.job.id, row.shopId, 'RELEASE', row.job.quote.items);
    await tx.repairQuote.updateMany({
      where: { requestId: id, status: { in: ['PENDING', 'ACCEPTED'] } },
      data: { status: 'CANCELLED' },
    });
    await move(tx, user, row, 'CANCELLED', 'cancel');
    return findRequest(tx, user, id);
  });
}

export async function history(user: Actor, id: string, page: Page) {
  const request = await findRequest(db, user, id, true);
  const where = { requestId: request.id };
  const [items, total] = await db.$transaction([
    db.repairStatusHistory.findMany({
      where,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      ...page,
    }),
    db.repairStatusHistory.count({ where }),
  ]);
  return { items, total };
}
