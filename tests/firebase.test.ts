import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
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

const verifyIdToken = vi.hoisted(() => vi.fn());
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ verifyIdToken }) }));
const uid = 'firebase-' + randomUUID();
const claims = {
  sub: uid,
  email: 'firebase@fixture.test',
  email_verified: true,
  firebase: { sign_in_provider: 'password' },
  role: 'ADMIN',
};
let app: typeof import('../apps/api/src/app.js').app;
const me = () => request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer fixture');
const read = vi.fn(async (url: string, options: RequestInit) => {
  expect(url).toBe(
    'https://firestore.googleapis.com/v1/projects/test-project/databases/(default)/documents/registrations/' +
      uid,
  );
  expect(options.headers).toEqual({ Authorization: 'Bearer fixture' });
  return Response.json({
    fields: {
      technician: { booleanValue: true },
      name: { stringValue: 'Fixture shop' },
      role: { stringValue: 'ADMIN' },
    },
  });
});
beforeAll(async () => {
  vi.stubEnv('AUTH_MODE', 'firebase');
  vi.stubEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'test-project');
  vi.stubGlobal('fetch', read);
  app = (await import('../apps/api/src/app.js')).app;
});
afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await db.$disconnect();
});
describe('Firebase account provisioning', () => {
  it('rejects invalid and unverified identities before Firestore access', async () => {
    verifyIdToken
      .mockRejectedValueOnce(Error('invalid'))
      .mockResolvedValueOnce({ ...claims, email_verified: false });
    expect((await me()).status).toBe(401);
    expect((await me()).status).toBe(403);
    expect(read).not.toHaveBeenCalled();
  });
  it('provisions once with a UUID and ignores attempts to claim admin', async () => {
    verifyIdToken.mockResolvedValue(claims);
    const result = await me();
    expect(result.status).toBe(200);
    expect(result.body.data).toMatchObject({
      role: 'TECHNICIAN',
      profile: { name: 'Fixture shop' },
    });
    expect((await me()).body.data.id).toEqual(result.body.data.id);
    expect(read).toHaveBeenCalledTimes(1);
  });
});

it('keeps photos encrypted in PostgreSQL and checks access and integrity', async () => {
  const sub = randomUUID();
  verifyIdToken.mockResolvedValue({ ...claims, sub, email: 'photo@fixture.test' });
  read.mockResolvedValueOnce(
    Response.json({
      fields: { name: { stringValue: 'Photo owner' }, technician: { booleanValue: false } },
    }),
  );
  const http = request(app),
    auth = 'Bearer fixture';
  const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: 'red' } })
    .png()
    .toBuffer();
  const result = await http
    .post('/api/v1/files')
    .set('Authorization', auth)
    .attach('file', png, 'image.png')
    .expect(201);
  const { key } = result.body.data;
  const stored = await db.privatePhoto.findUniqueOrThrow({ where: { key } });
  const path = '/api/v1/files/' + key;
  await http.get(path).expect(401);
  const signed = await http.get(path).set('Authorization', auth).expect(200);
  const url = new URL(signed.body.data.url);
  const preview = url.pathname + url.search;
  const jpeg = await http.get(preview).expect(200).expect('Content-Type', /jpeg/);
  expect(Buffer.from(stored.payload).includes(jpeg.body)).toBe(false);
  expect((await sharp(jpeg.body).metadata()).format).toBe('jpeg');
  url.searchParams.set('signature', '0'.repeat(64));
  await http.get(url.pathname + url.search).expect(403);
  verifyIdToken.mockResolvedValue(claims);
  await http.get(path).set('Authorization', auth).expect(403);
  stored.payload[30] ^= 1;
  await db.privatePhoto.update({ where: { key }, data: { payload: stored.payload } });
  await http.get(preview).expect(500);
});
