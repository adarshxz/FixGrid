import { db } from '@fixgrid/database';
import type { Actor } from '@fixgrid/shared';
import { z } from 'zod';
import { fail } from '../../lib/http.js';
import { money } from '../inventory/service.js';
import { scope } from '../requests/repository.js';
import { decide, policySchema } from './rules.js';
import { explain } from './explanation.js';

export const evaluation = z.strictObject({
  quoteId: z.uuid(),
  replacementCost: money.positive().nullish(),
});
const policy = policySchema.parse(process.env);

export async function evaluate(user: Actor, input: z.infer<typeof evaluation>) {
  const quote = await db.repairQuote.findFirst({
    where: { id: input.quoteId, request: scope(user) },
    include: {
      request: {
        include: {
          device: { include: { model: true } },
          diagnosis: true,
          shop: { select: { status: true } },
        },
      },
      job: { include: { reservations: true } },
      items: { include: { part: { include: { compatibility: true } } } },
    },
  });
  if (!quote) fail(404, 'Quote not found.');
  const { device, shop, status, diagnosis } = quote.request;
  const now = new Date();
  const partsAvailable = quote.items.every((line) => {
    const held = quote.job?.reservations.some(
      (h) => h.partId === line.partId && h.quantity === line.quantity && h.status !== 'RELEASED',
    );
    return (
      held ||
      (line.part.onHand - line.part.reserved >= line.quantity &&
        line.part.compatibility.some((c) => c.modelId === device.modelId))
    );
  });
  const snapshot = {
    deviceType: device.model.type,
    brand: device.model.brand,
    model: device.model.model,
    condition: device.condition,
    ageMonths: Math.max(
      0,
      Math.floor((now.getTime() - device.purchaseDate.getTime()) / 2629800000),
    ),
    diagnosis: diagnosis?.findings ?? null,
    repairCost: quote.totalCost,
    replacementCost: input.replacementCost ?? null,
    expectedLifeMonths: quote.expectedLifeMonths,
    warrantyDays: quote.warrantyDays,
    warrantyTerms: quote.warrantyTerms,
    partsAvailable,
    feasible: !!diagnosis && status !== 'UNREPAIRABLE' && shop.status === 'APPROVED',
    currentQuote:
      quote.status === 'ACCEPTED' || (quote.status === 'PENDING' && quote.expiresAt > now),
    evaluatedAt: now.toISOString(),
    policy,
  };
  const result = decide(snapshot, policy);
  const { explanation, source } = await explain(result.decision, result.factors);
  return db.repairRecommendation.create({
    data: {
      quoteId: quote.id,
      version: '1.0',
      ...result,
      snapshot: { ...snapshot, explanationSource: source },
      explanation,
    },
  });
}

export async function latest(user: Actor, requestId: string) {
  const request = await db.repairRequest.findFirst({
    where: { id: requestId, ...scope(user) },
  });
  if (!request) fail(404, 'Repair request not found.');
  return db.repairRecommendation.findFirst({
    where: { quote: { requestId } },
    orderBy: { createdAt: 'desc' },
  });
}
