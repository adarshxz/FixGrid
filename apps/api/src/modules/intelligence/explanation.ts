import type { Decision } from '@fixgrid/database';
import { z } from 'zod';

const conclusions: Record<Decision, string> = {
  REPAIR_RECOMMENDED: 'Repair meets the configured cost, usability, stock and warranty criteria.',
  COMPARE_OPTIONS:
    'Compare the trade-offs before approving this repair. One or more repair criteria are unmet or unknown.',
  REPLACEMENT_WORTH_CONSIDERING:
    'The repair cost meets or exceeds the configured replacement threshold. Check the price of a comparable replacement.',
  INSUFFICIENT_INFORMATION:
    'A current quote, feasible repair and replacement estimate are needed for a decision.',
};

const envelope = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().max(500) }) })).min(1),
});
const composition = z.strictObject({
  emphasis: z
    .array(z.number().int().min(0).max(5))
    .min(1)
    .max(3)
    .refine((ids) => new Set(ids).size === ids.length),
  question: z.enum(['COST', 'LIFE', 'WARRANTY', 'PARTS']),
});
const questions = {
  COST: 'Ask the shop what could change the final cost.',
  LIFE: 'Ask how the shop estimated the remaining device life.',
  WARRANTY: 'Ask which failures the warranty excludes.',
  PARTS: 'Ask when the required parts can be secured.',
};

// The model composes an explanation using references to prevalidated facts.
// No model-provided prose, numbers or decision codes reach the customer.
export async function explain(decision: Decision, factors: string[]) {
  const fixed = conclusions[decision];
  const fallback = { explanation: fixed + ' ' + factors[0], source: 'rules' };
  const { LLM_URL, LLM_MODEL, LLM_API_KEY } = process.env;
  if (!LLM_URL || !LLM_MODEL || !LLM_API_KEY) return fallback;
  try {
    const url = new URL(LLM_URL);
    if (
      url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname))
    )
      return fallback;
    const response = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(4500),
      redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + LLM_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: LLM_MODEL,
        temperature: 0,
        max_tokens: 120,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Compose a short explanation of the fixed conclusion using only the supplied facts. Return JSON with emphasis (one to three different zero-based fact indices in narrative order) and question (one of COST, LIFE, WARRANTY, PARTS), no other keys. Prioritize uncertainties.',
          },
          {
            role: 'user',
            content: JSON.stringify({ conclusion: fixed, facts: factors }),
          },
        ],
      }),
    });
    if (!response.ok) return fallback;
    const payload = envelope.parse(await response.json());
    const plan = composition.parse(JSON.parse(payload.choices[0].message.content));
    return {
      explanation: [
        fixed,
        ...plan.emphasis.map((index) => factors[index]),
        questions[plan.question],
      ].join(' '),
      source: 'model-assisted',
    };
  } catch {
    return fallback;
  }
}
