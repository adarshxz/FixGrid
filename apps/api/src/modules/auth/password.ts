import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  return salt + '.' + (await derive(password, salt)).toString('hex');
}
export async function validPassword(password: string, hash?: string | null) {
  const [salt, value] = hash?.split('.') ?? ['unused', '0'.repeat(128)];
  return timingSafeEqual(await derive(password, salt), Buffer.from(value, 'hex')) && !!hash;
}
