import { z } from 'zod';
const symptoms = z.string().trim().min(10).max(3000);
export const submission = z.strictObject({
  deviceId: z.uuid(),
  categoryId: z.uuid(),
  shopId: z.uuid(),
  symptoms,
  imageKeys: z.array(z.string().max(100)).max(5).default([]),
  idempotencyKey: z.uuid(),
});
export const edit = z.strictObject({ symptoms });
export const dispute = z.strictObject({
  description: z.string().trim().min(10).max(2000),
});
