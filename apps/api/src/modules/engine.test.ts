import { afterEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { decide, policySchema } from './intelligence/rules.js';
import { explain } from './intelligence/explanation.js';
import { checkTransition } from './repairs/lifecycle.js';
import { progress } from './repairs/service.js';
import { availability } from './inventory/service.js';
import { quoteInput } from './quotes/service.js';
import { warrantyStatus } from './warranties/status.js';

const defaults = policySchema.parse({});
const ample = {
  repairCost: 400000,
  replacementCost: 1000000,
  partsAvailable: true,
  warrantyDays: 30,
  expectedLifeMonths: 12,
  feasible: true,
  currentQuote: true,
};
describe('repair intelligence', () => {
  it('applies inclusive boundaries to the unrounded ratio', () => {
    expect(decide(ample, defaults)).toMatchObject({
      ratio: 0.4,
      decision: 'REPAIR_RECOMMENDED',
    });
    expect(decide({ ...ample, repairCost: 400001 }, defaults).decision).toBe('COMPARE_OPTIONS');
    expect(decide({ ...ample, repairCost: 700000 }, defaults)).toMatchObject({
      ratio: 0.7,
      decision: 'REPLACEMENT_WORTH_CONSIDERING',
    });
    expect(decide({ ...ample, repairCost: 1600000 }, defaults).ratio).toBe(1.6);
    expect(decide({ ...ample, repairCost: 0 }, defaults).ratio).toBe(0);
  });
  it.each([
    { replacementCost: null },
    { replacementCost: 0 },
    { currentQuote: false },
    { feasible: false },
  ])('requires evidence %o', (input) => {
    expect(decide({ ...ample, ...input }, defaults).decision).toBe('INSUFFICIENT_INFORMATION');
  });
  it.each([
    { partsAvailable: false },
    { expectedLifeMonths: null },
    { expectedLifeMonths: 11 },
    { warrantyDays: 29 },
  ])('surfaces uncertainty %o', (input) => {
    expect(decide({ ...ample, ...input }, defaults).decision).toBe('COMPARE_OPTIONS');
  });
  it('accepts custom policy and rejects inverted boundaries', () => {
    expect(decide(ample, { ...defaults, FIXGRID_REPAIR_RATIO: 0.2 }).decision).toBe(
      'COMPARE_OPTIONS',
    );
    expect(policySchema.safeParse({ FIXGRID_REPAIR_RATIO: 0.8 }).success).toBe(false);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it('constrains model output to actual calculated factors and approved questions', async () => {
    vi.stubEnv('LLM_URL', 'https://example.test/')
      .stubEnv('LLM_API_KEY', 'stub')
      .stubEnv('LLM_MODEL', 'mock');
    const answer = (content: unknown) =>
      Response.json({
        choices: [{ message: { content: JSON.stringify(content) } }],
      });
    const stub = vi
      .fn()
      .mockResolvedValueOnce(answer({ emphasis: [1, 2], question: 'COST' }))
      .mockResolvedValueOnce(
        answer({ emphasis: [0], question: 'LIFE', extra: 'Invented warranty' }),
      )
      .mockResolvedValueOnce(answer({ emphasis: [10], question: 'LIFE' }))
      .mockRejectedValueOnce(Error('Network unavailable'));
    vi.stubGlobal('fetch', stub);
    const { decision, factors } = decide(ample, defaults);
    const result = await explain(decision, factors);
    expect(result.source).toBe('model-assisted');
    expect(result.explanation).toContain(factors[1]);
    for (let i = 0; i < 3; i++) {
      const fallback = await explain(decision, factors);
      expect(fallback.source).toBe('rules');
      expect(fallback.explanation).not.toContain('Invented');
    }
  });
});

describe('state and quote guards', () => {
  it('protects approval, progress and stock handling as distinct actions', () => {
    expect(() =>
      checkTransition('SUBMITTED', 'UNDER_REVIEW', 'TECHNICIAN', 'progress'),
    ).not.toThrow();
    expect(() =>
      checkTransition('QUOTE_PENDING', 'QUOTE_ACCEPTED', 'CUSTOMER', 'accept'),
    ).not.toThrow();
    expect(() =>
      checkTransition('AWAITING_PARTS', 'QUOTE_ACCEPTED', 'TECHNICIAN', 'restock'),
    ).not.toThrow();
    expect(() =>
      checkTransition('QUOTE_PENDING', 'QUOTE_ACCEPTED', 'TECHNICIAN', 'progress'),
    ).toThrow();
    expect(() =>
      checkTransition('QUOTE_PENDING', 'QUOTE_ACCEPTED', 'TECHNICIAN', 'accept'),
    ).toThrow();
    expect(() => checkTransition('QUOTE_ACCEPTED', 'IN_REPAIR', 'ADMIN', 'progress')).toThrow();
    expect(() => checkTransition('IN_REPAIR', 'CANCELLED', 'CUSTOMER', 'cancel')).toThrow();
    expect(() => checkTransition('UNDER_REVIEW', 'DIAGNOSED', 'CUSTOMER', 'diagnose')).toThrow();
    expect(() =>
      checkTransition('QUOTE_REJECTED', 'QUOTE_PENDING', 'TECHNICIAN', 'quote'),
    ).not.toThrow();
  });
  it.each(['CANCELLED', 'UNREPAIRABLE', 'COMPLETED'] as const)(
    'cannot resume a %s repair',
    (state) => {
      expect(() => checkTransition(state, 'IN_REPAIR', 'TECHNICIAN', 'progress')).toThrow();
      expect(() => checkTransition(state, 'CANCELLED', 'CUSTOMER', 'cancel')).toThrow();
    },
  );
  it('requires evidence for diagnosis and handover', () => {
    expect(progress.safeParse({ status: 'DIAGNOSED' }).success).toBe(false);
    const handover = {
      status: 'COMPLETED',
      workPerformed: 'Display installed',
      finalCost: 250000,
    };
    expect(progress.safeParse({ ...handover, warrantyDays: 90 }).success).toBe(false);
    expect(progress.safeParse({ ...handover, warrantyDays: 0 }).success).toBe(true);
    expect(progress.safeParse({ status: 'QUOTE_PENDING' }).success).toBe(false);
  });
  it('refuses forged totals, nonintegral amounts, expired quotes, duplicate lines and missing terms', () => {
    const line = { partId: randomUUID(), quantity: 1 };
    const valid = {
      laborCost: 120000,
      additionalCost: 0,
      estimatedDays: 2,
      warrantyDays: 0,
      items: [line],
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    };
    expect(quoteInput.safeParse(valid).success).toBe(true);
    for (const patch of [
      { laborCost: -1 },
      { laborCost: 1.25 },
      { totalCost: 100 },
      { warrantyDays: 30 },
      { items: [line, line] },
      { expiresAt: new Date(0).toISOString() },
    ]) {
      expect(quoteInput.safeParse({ ...valid, ...patch }).success).toBe(false);
    }
  });
});

describe('derived inventory and warranty values', () => {
  it('deducts reservations from on-hand quantity exactly once', () => {
    expect(availability({ onHand: 4, reserved: 4 })).toEqual({
      available: 0,
      status: 'OUT_OF_STOCK',
    });
    expect(availability({ onHand: 4, reserved: 3 })).toEqual({
      available: 1,
      status: 'LOW',
    });
    expect(availability({ onHand: 4, reserved: 0 })).toEqual({
      available: 4,
      status: 'IN_STOCK',
    });
    expect(() => availability({ onHand: 1, reserved: 2 })).toThrow();
  });
  it('distinguishes missing warranty from expiry and uses an exclusive end time', () => {
    const warranty = { endDate: new Date(100) };
    expect(warrantyStatus(null)).toBe('UNAVAILABLE');
    expect(warrantyStatus(warranty, new Date(99))).toBe('ACTIVE');
    expect(warrantyStatus(warranty, new Date(100))).toBe('EXPIRED');
  });
});
