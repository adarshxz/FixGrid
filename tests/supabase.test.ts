import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import request from 'supertest';
import { db } from '@fixgrid/database';

if (
  process.env.FIXGRID_TEST_DB !== '1' ||
  !/^postgresql:\/\/postgres:[a-f0-9]+@127\.0\.0\.1:\d+\/fixgrid_test$/.test(
    process.env.DATABASE_URL ?? '',
  )
) {
  throw new Error('Use npm run test:integration for an isolated PostgreSQL cluster');
}

// Only discovery of the project's public verification key is substituted.
// Signatures, claim validation, profile provisioning and access checks run normally.
const origin = 'https://fixture.supabase.test';
const issuer = origin + '/auth/v1';
const subject = randomUUID();
const keys = await generateKeyPair('ES256');
const keyId = randomUUID();
const pub = await exportJWK(keys.publicKey);
const unix = Math.floor(Date.now() / 1000);

async function signed(claims: JWTPayload = {}, privateKey = keys.privateKey) {
  return new SignJWT({
    sub: subject,
    iss: issuer,
    aud: 'authenticated',
    exp: unix + 600,
    iat: unix,
    email: 'customer@hosted.fixture.test',
    user_metadata: { name: 'Fixture customer', role: 'ADMIN' },
    ...claims,
  })
    .setProtectedHeader({ alg: 'ES256', kid: keyId })
    .sign(privateKey);
}

let app: typeof import('../apps/api/src/app.js').app;
const me = async (token: string) =>
  request(app)
    .get('/api/v1/auth/me')
    .set('Authorization', 'Bearer ' + token);

beforeAll(async () => {
  vi.stubEnv('AUTH_MODE', 'supabase');
  vi.stubEnv('SUPABASE_URL', origin);
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', randomUUID());
  vi.stubGlobal('fetch', async (url: string) => {
    if (url !== issuer + '/.well-known/jwks.json')
      throw new Error('No external network in this suite');
    return Response.json({ keys: [{ ...pub, alg: 'ES256', kid: keyId, use: 'sig' }] });
  });
  app = (await import('../apps/api/src/app.js')).app;
});

afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.$disconnect();
});

describe('Supabase-mode token middleware with an ephemeral ES256 signing key', () => {
  it('provisions a customer once and disallows escalation from account metadata', async () => {
    const result = await me(await signed());
    expect(result.status).toBe(200);
    expect(result.body.data).toMatchObject({ id: subject, role: 'CUSTOMER' });
    const changed = await me(await signed({ user_metadata: { technician: true, role: 'ADMIN' } }));
    expect(changed.body.data.role).toBe('CUSTOMER');
    expect(await db.user.count({ where: { id: subject } })).toBe(1);
  });
  it('provisions a technician with no shop and honors an account suspension', async () => {
    const id = randomUUID();
    const token = await signed({
      sub: id,
      email: 'shop@hosted.fixture.test',
      user_metadata: { technician: true },
    });
    expect((await me(token)).body.data).toMatchObject({ id, role: 'TECHNICIAN', shopId: null });
    await db.user.update({ where: { id }, data: { active: false } });
    expect((await me(token)).status).toBe(403);
  });
  it.each([
    ['another project', { iss: 'https://other.supabase.test/auth/v1' }],
    ['the wrong audience', { aud: 'public' }],
    ['an expired session', { exp: unix - 600 }],
    ['an invalid subject', { sub: 'not-a-uuid' }],
    ['an omitted expiry', { exp: undefined }],
  ] as const)('refuses %s', async (_case, claims) => {
    expect((await me(await signed(claims))).status).toBe(401);
  });
  it('refuses signatures outside the configured key set', async () => {
    const other = await generateKeyPair('ES256');
    expect((await me(await signed({}, other.privateKey))).status).toBe(401);
  });
  it('refuses anonymous users and never provisions them', async () => {
    const id = randomUUID();
    const result = await me(
      await signed({ sub: id, is_anonymous: true, email: 'anonymous@hosted.fixture.test' }),
    );
    expect([401, 403]).toContain(result.status);
    expect(await db.user.count({ where: { id } })).toBe(0);
  });
});
