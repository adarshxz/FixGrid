import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { db } from '@fixgrid/database';
import { env } from '../../config/env.js';
import { fail } from '../../lib/http.js';

const encryptionKey = Buffer.from(
  hkdfSync('sha256', Buffer.from(env.DATA_KEY, 'hex'), '', 'fixgrid/photos/v1', 32),
);
const capacity = 600 * 1024 * 1024;
const perAccount = 30 * 1024 * 1024;

export async function savePhoto(key: string, image: Buffer) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey, nonce);
  cipher.setAAD(Buffer.from(key));
  const encrypted = Buffer.concat([cipher.update(image), cipher.final()]);
  const payload = Buffer.concat([nonce, cipher.getAuthTag(), encrypted]);
  await db.$transaction(async (tx) => {
    // Serialize quota checks and inserts across API replicas.
    await tx.$executeRaw`LOCK TABLE private_photos IN SHARE ROW EXCLUSIVE MODE`;
    const [usage] = await tx.$queryRaw<{ total: bigint; personal: bigint }[]>`
      SELECT coalesce(sum(octet_length(payload)),0) AS total,
        coalesce(sum(octet_length(payload)) FILTER (WHERE left(key,36) = ${key.slice(0, 36)}),0) AS personal
      FROM private_photos`;
    if (
      Number(usage.personal) + payload.length > perAccount ||
      Number(usage.total) + payload.length > capacity
    )
      fail(507, 'Photo storage limit reached. Please contact support.');
    await tx.privatePhoto.create({ data: { key, payload }, select: { key: true } });
  });
}

export async function readPhoto(key: string) {
  const row = await db.privatePhoto.findUnique({ where: { key }, select: { payload: true } });
  if (!row) fail(404, 'Photo unavailable.');
  const { payload } = row;
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey, payload.subarray(0, 12));
  cipher.setAAD(Buffer.from(key));
  cipher.setAuthTag(payload.subarray(12, 28));
  return Buffer.concat([cipher.update(payload.subarray(28)), cipher.final()]);
}
