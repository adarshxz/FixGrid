import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request, { type Test } from 'supertest';
import { db } from '@fixgrid/database';
import { app } from '../apps/api/src/app.js';

if (
  process.env.FIXGRID_TEST_DB !== '1' ||
  !/^postgresql:\/\/postgres:[a-f0-9]+@127\.0\.0\.1:\d+\/fixgrid_test$/.test(
    process.env.DATABASE_URL ?? '',
  )
) {
  throw new Error('Use npm run test:integration to get an isolated PostgreSQL cluster');
}

const prefix = '/api/v1';
const http = request(app);
function client(token: string) {
  const withAuth = (test: Test) => test.set('Authorization', `Bearer ${token}`);
  return {
    get: (path: string) => withAuth(http.get(prefix + path)),
    post: (path: string, data: object = {}) => withAuth(http.post(prefix + path)).send(data),
    patch: (path: string, data: object) => withAuth(http.patch(prefix + path)).send(data),
    remove: (path: string) => withAuth(http.delete(prefix + path)),
    upload: (image: Buffer, contentType = 'image/png') =>
      withAuth(http.post(prefix + '/files')).attach('file', image, {
        filename: 'test.png',
        contentType,
      }),
  };
}
type Client = ReturnType<typeof client>;
async function data(test: Test) {
  const result = await test;
  expect(
    result.status,
    `${test.method} failed: ${result.body.error?.message}`,
  ).toBeGreaterThanOrEqual(200);
  expect(result.status, `${test.method} failed: ${result.body.error?.message}`).toBeLessThan(300);
  return result.body.data;
}
async function rejected(test: Test, statuses = [400, 403, 404, 409]) {
  const result = await test;
  expect(statuses).toContain(result.status);
  expect(result.body.error).toMatchObject({
    message: expect.any(String),
    code: expect.any(String),
  });
}

async function login(alias: string) {
  const email = `${alias}@demo.fixgrid.test`;
  const password = alias === 'admin' ? process.env.DEMO_ADMIN_PASSWORD : process.env.DEMO_PASSWORD;
  const result = await data(http.post(prefix + '/auth/login').send({ email, password }));
  return client(result.token);
}
let customer: Client, other: Client, tech: Client, admin: Client;
beforeAll(async () => {
  [customer, other, tech, admin] = await Promise.all(
    ['customer', 'customer2', 'technician', 'admin'].map(login),
  );
});
afterAll(async () => {
  await db.$disconnect();
});

describe('authentication and authorization', () => {
  it('serves a database-backed health check and refuses anonymous or invalid sessions', async () => {
    await http.get('/health').expect(200);
    const web = new URL(process.env.WEB_ORIGIN!);
    for (const host of ['127.0.0.1', 'localhost']) {
      web.hostname = host;
      await http.get('/health').set('Origin', web.origin).expect('Access-Control-Allow-Origin', web.origin);
    }
    const external = await http.get('/health').set('Origin', 'https://unrelated.example');
    expect(external.headers['access-control-allow-origin']).toBeUndefined();
    await http.get(prefix + '/auth/me').expect(401);
    await client('invalid').get('/auth/me').expect(401);
  });
  it('registers a customer without permitting client-provided admin rights or leaking password data', async () => {
    const signup = { name: 'Test customer', email: 'new@integration.test', password: randomUUID() };
    await http
      .post(prefix + '/auth/register')
      .send({ ...signup, role: 'ADMIN' })
      .expect(400);
    const session = await data(http.post(prefix + '/auth/register').send(signup));
    expect(session.user.role).toBe('CUSTOMER');
    expect(session.user).not.toHaveProperty('passwordHash');
    const account = client(session.token);
    await http
      .post(prefix + '/auth/register')
      .send(signup)
      .expect(409);
    await account.patch('/users/me', { name: 'Changed', role: 'ADMIN' }).expect(400);
    await account.patch('/users/me', { name: 'Changed' }).expect(200);
    const info = await data(account.get('/users/me'));
    expect(info.profile.name).toBe('Changed');
    expect(info).not.toHaveProperty('passwordHash');
    await account.post('/auth/logout').expect(200);
    await account.get('/auth/me').expect(401);
  });
  it('binds fixture sessions to protected database roles', async () => {
    expect((await data(customer.get('/auth/me'))).role).toBe('CUSTOMER');
    expect((await data(tech.get('/auth/me'))).role).toBe('TECHNICIAN');
    expect((await data(admin.get('/auth/me'))).role).toBe('ADMIN');
  });
});

const deviceDetails = {
  type: 'LAPTOP',
  brand: 'Dell',
  model: 'Inspiron 15 3520',
  purchaseDate: '2024-03-01',
  condition: 'Good',
};
const reason = 'Verified against test registration evidence.';
const makeDevice = (owner = customer) => data(owner.post('/devices', deviceDetails));
const technicianSignup = async () => {
  const signup = {
    technician: true,
    name: 'Test technician',
    email: randomUUID() + '@integration.test',
    password: randomUUID(),
  };
  const session = await data(http.post(prefix + '/auth/register').send(signup));
  return { userId: session.user.id, actor: client(session.token) };
};

describe('devices, public discovery and administration', () => {
  it('encrypts serials, restricts edits and archives devices', async () => {
    const serial = randomUUID().slice(0, 12);
    const device = await data(customer.post('/devices', { ...deviceDetails, serial }));
    expect(JSON.stringify(device)).not.toContain(serial);
    expect(device).not.toHaveProperty('serialEncrypted');
    const persisted = await db.device.findUniqueOrThrow({ where: { id: device.id } });
    expect(persisted.serialEncrypted).toBeTruthy();
    expect(persisted.serialEncrypted).not.toContain(serial);
    const path = '/devices/' + device.id;
    await rejected(other.get(path), [403, 404]);
    await rejected(other.patch(path, { condition: 'Poor' }), [403, 404]);
    await rejected(other.remove(path), [403, 404]);
    await rejected(tech.post('/devices', deviceDetails), [403]);
    await data(customer.patch(path, { condition: 'Fair' }));
    expect((await data(customer.get(path))).condition).toBe('Fair');
    await data(customer.remove(path));
    expect(
      (await data(customer.get('/devices'))).some((row: { id: string }) => row.id === device.id),
    ).toBe(false);
  });
  it('keeps unverified shops private, checks filters and audits approval', async () => {
    const { actor } = await technicianSignup();
    const { repairs } = await data(http.get(prefix + '/categories'));
    const battery = repairs.find((c: { name: string }) => c.name === 'Battery');
    const shop = await data(
      actor.post('/shops', {
        name: 'Example Loop Service',
        location: 'Pune',
        address: '12 Fictional Road, Pune',
        phone: '9000000000',
        description: 'Laptop battery replacement and diagnostics.',
        deviceTypes: ['LAPTOP'],
        categoryIds: [battery.id],
        details: 'Private fictional supporting records.',
      }),
    );
    const find = (type: string) =>
      http
        .get(prefix + '/shops')
        .query({ q: 'Example Loop', location: 'pune', categoryId: battery.id, type });
    expect(await data(find('LAPTOP'))).toHaveLength(0);
    await rejected(http.get(prefix + '/shops/' + shop.id), [403, 404]);
    const path = '/admin/shops/' + shop.id + '/approve';
    await actor.post(path, { reason }).expect(403);
    await customer.post(path, { reason }).expect(403);
    await data(admin.post(path, { reason }));
    const [listing] = await data(find('LAPTOP'));
    expect(listing).toMatchObject({
      id: shop.id,
      status: 'APPROVED',
      reviewCount: 0,
      rating: null,
    });
    expect(listing).not.toHaveProperty('verifications');
    expect(await data(find('SMARTPHONE'))).toHaveLength(0);
    const audit = await data(admin.get('/admin/audit-logs'));
    expect(audit).toContainEqual(expect.objectContaining({ entityId: shop.id, reason }));
    await rejected(tech.patch('/shops/' + shop.id, { name: 'Wrong shop' }));
  });
  it('suspends an account and prevents privileged data leaking to other roles', async () => {
    const { actor, userId } = await technicianSignup();
    const users = await data(admin.get('/admin/users'));
    expect(JSON.stringify(users)).not.toContain('passwordHash');
    await actor.get('/admin/overview').expect(403);
    await customer.get('/admin/audit-logs').expect(403);
    await data(admin.patch('/admin/users/' + userId, { active: false, reason }));
    await rejected(actor.get('/auth/me'), [401, 403]);
    await data(admin.patch('/admin/users/' + userId, { active: true, reason }));
  });
  it('protects category management and removes disabled categories from public choices', async () => {
    const path = '/admin/categories';
    const name = 'Integration accessory';
    await rejected(tech.post(path, { name }), [403]);
    const category = await data(admin.post(path, { name }));
    const choices = async () =>
      (await data(http.get(prefix + '/categories'))).repairs as { id: string }[];
    expect((await choices()).some((item) => item.id === category.id)).toBe(true);
    await data(admin.patch(path + '/' + category.id, { kind: 'repairs', active: false }));
    expect((await choices()).some((item) => item.id === category.id)).toBe(false);
    const adminChoices = await data(admin.get('/categories'));
    expect(adminChoices.repairs).toContainEqual(expect.objectContaining({ name, active: false }));
  });
  it('validates pages and reports real totals', async () => {
    const page = await admin.get('/admin/users?page=2&limit=1').expect(200);
    expect(page.body.data).toHaveLength(1);
    expect(page.body.total).toBeGreaterThanOrEqual(5);
    await admin.get('/admin/users?page=-1').expect(400);
  });
});

const paidQuote = (ids: string[]) => ({
  laborCost: 50000,
  additionalCost: 0,
  estimatedDays: 2,
  warrantyDays: 90,
  warrantyTerms: 'Covers the installed battery during normal use.',
  expectedLifeMonths: 18,
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  items: ids.map((partId) => ({ partId, quantity: 1 })),
});

describe('repair workflow, quotes and stock integrity', () => {
  let shopId: string, categoryId: string, modelId: string, secondTech: Client, foreign: Client;
  beforeAll(async () => {
    const shop = await data(tech.get('/shops/mine'));
    shopId = shop.id;
    categoryId = shop.categories.find(
      (category: { name: string }) => category.name === 'Battery',
    ).id;
    const { userId, actor } = await technicianSignup();
    // A second authorized member of this shop, independent of the first session.
    await db.shopMember.create({ data: { shopId, userId } });
    secondTech = actor;
    foreign = await login('technician2');
    modelId = (await db.deviceModel.findFirstOrThrow({ where: { model: deviceDetails.model } })).id;
  });

  const intake = (deviceId: string) => ({
    deviceId,
    categoryId,
    shopId,
    symptoms: 'Laptop turns off when power is unplugged.',
    idempotencyKey: randomUUID(),
  });
  const addPart = (onHand: number, compatible = modelId) =>
    data(
      tech.post('/inventory', {
        name: 'Integration battery',
        sku: 'INT-' + randomUUID().slice(0, 10),
        onHand,
        unitCost: 300000,
        modelIds: [compatible],
      }),
    );
  const partInfo = (id: string) => db.inventoryPart.findUniqueOrThrow({ where: { id } });
  const transition = (id: string, status: string, details: object = {}, by = tech) =>
    by.post('/repairs/' + id + '/transition', { status, ...details });
  const detail = (id: string) => data(customer.get('/repair-requests/' + id));
  const quotePath = (id: string) => '/repair-requests/' + id + '/quotes';
  const accept = (quoteId: string, owner = customer) =>
    owner.post('/quotes/' + quoteId + '/accept');
  const cancel = (id: string) => customer.post('/repair-requests/' + id + '/cancel');
  const diagnose = async (actor = tech) => {
    const device = await makeDevice();
    const { id } = await data(customer.post('/repair-requests', intake(device.id)));
    await data(transition(id, 'UNDER_REVIEW', {}, actor));
    await data(
      transition(id, 'DIAGNOSED', { findings: 'Test finding: unable to hold charge.' }, actor),
    );
    return id as string;
  };
  const offered = async (parts: string[], actor = tech) => {
    const id = await diagnose(actor);
    const quote = await data(actor.post(quotePath(id), paidQuote(parts)));
    return { id, quoteId: quote.id as string };
  };

  it('authorizes private uploads by ownership and assigned shop, validates signatures and decodes images', async () => {
    const image = await sharp({
      create: { width: 8, height: 8, channels: 3, background: '#ffffff' },
    })
      .png()
      .toBuffer();
    await customer.upload(Buffer.from('A text file')).expect(400);
    await customer.upload(image, 'image/jpeg').expect(400);
    await customer.upload(Buffer.alloc(5_242_881)).expect(413);
    const { key } = await data(customer.upload(image));
    expect(key).toMatch(/^[0-9a-f-]{36}_[0-9a-f-]{36}\.jpg$/);
    try {
      const path = '/files/' + key;
      await rejected(other.get(path), [403, 404]);
      await rejected(tech.get(path), [403, 404]);
      await rejected(other.post('/devices', { ...deviceDetails, imageKey: key }), [403, 404]);
      const device = await makeDevice();
      const report = await data(
        customer.post('/repair-requests', { ...intake(device.id), imageKeys: [key] }),
      );
      expect(report.images[0].key).toBe(key);
      await rejected(foreign.get(path), [403, 404]);
      await data(customer.get(path));
      const { url } = await data(tech.get(path));
      const signed = new URL(url);
      await http
        .get(signed.pathname + signed.search)
        .expect('Content-Type', /image\/jpeg/)
        .expect(200);
      signed.searchParams.set('signature', '0'.repeat(64));
      await http.get(signed.pathname + signed.search).expect(403);
    } finally {
      await unlink('.local/images/' + key);
    }
  });

  it('restricts dispute reporting and resolution and records the decision', async () => {
    const id = await diagnose();
    const path = '/repair-requests/' + id + '/disputes';
    const description = 'Please check the diagnosis reported for this device.';
    await rejected(other.post(path, { description }), [403, 404]);
    const dispute = await data(customer.post(path, { description }));
    await rejected(customer.post(path, { description }), [409]);
    const target = '/admin/disputes/' + dispute.id;
    const resolution = 'Reviewed the diagnosis with the shop and the customer.';
    await rejected(tech.patch(target, { resolution }), [403]);
    await data(admin.patch(target, { resolution }));
    expect((await detail(id)).disputes[0].resolution).toBe(resolution);
    const audit = await data(admin.get('/admin/audit-logs'));
    expect(audit).toContainEqual(expect.objectContaining({ entityId: dispute.id }));
  });

  it('deduplicates concurrent intake, enforces ownership, validates progress and persists notifications', async () => {
    const device = await makeDevice();
    const draft = intake(device.id);
    await rejected(other.post('/repair-requests', draft), [403, 404]);
    await rejected(
      customer.post('/repair-requests', {
        ...draft,
        shopId: (await data(foreign.get('/shops/mine'))).id,
      }),
      [400, 403, 404, 422],
    );
    const submissions = await Promise.all([
      customer.post('/repair-requests', draft),
      customer.post('/repair-requests', draft),
    ]);
    expect(submissions.map((r) => r.status).sort()).toEqual([201, 409]);
    const { id } = submissions.find((r) => r.status === 201)!.body.data;
    const path = '/repair-requests/' + id;
    await rejected(other.get(path), [403, 404]);
    await rejected(foreign.get(path), [403, 404]);
    await rejected(foreign.get(quotePath(id)), [403, 404]);
    await rejected(customer.patch(path, { findings: 'tampered' }), [400]);
    await rejected(transition(id, 'UNDER_REVIEW', {}, customer), [403]);
    await rejected(transition(id, 'IN_REPAIR'), [409]);
    await rejected(tech.post(quotePath(id), paidQuote([])), [409]);
    expect((await detail(id)).history).toHaveLength(1);
    await data(transition(id, 'UNDER_REVIEW'));
    await rejected(transition(id, 'DIAGNOSED'), [400, 422]);
    await rejected(customer.patch(path, { symptoms: 'Already under review' }), [409]);
    const notifications = await data(customer.get('/notifications'));
    const mine = notifications.filter((n: { requestId: string }) => n.requestId === id);
    expect(mine).toHaveLength(2);
    const read = '/notifications/' + mine[0].id + '/read';
    await rejected(other.patch(read, {}), [403, 404]);
    await data(customer.patch(read, {}));
    expect(
      (await db.notification.findUniqueOrThrow({ where: { id: mine[0].id } })).readAt,
    ).toBeInstanceOf(Date);
    await data(
      transition(id, 'UNREPAIRABLE', { findings: 'No compatible replacement is available.' }),
    );
    await rejected(transition(id, 'DIAGNOSED', { findings: 'A different finding.' }), [409]);
  });

  it('refuses invalid or incompatible inventory and isolates shop movements', async () => {
    const phone = await db.deviceModel.findFirstOrThrow({ where: { type: 'SMARTPHONE' } });
    const item = await addPart(2, phone.id);
    const id = await diagnose();
    await rejected(tech.post(quotePath(id), paidQuote([item.id])), [400, 409, 422]);
    await rejected(customer.get('/inventory'), [403]);
    await rejected(foreign.get('/inventory/' + item.id + '/movements'), [403, 404]);
    await rejected(foreign.patch('/inventory/' + item.id, { onHand: 5 }), [403, 404]);
    await rejected(tech.patch('/inventory/' + item.id, { onHand: -1 }), [400]);
    expect((await partInfo(item.id)).onHand).toBe(2);
    await expect(
      db.inventoryPart.update({ where: { id: item.id }, data: { reserved: 3 } }),
    ).rejects.toThrow();
    expect((await partInfo(item.id)).reserved).toBe(0);
  });

  it('freezes a quoted unit price and rolls back acceptance if compatibility changes', async () => {
    const item = await addPart(2);
    const { id, quoteId } = await offered([item.id]);
    const phone = await db.deviceModel.findFirstOrThrow({ where: { type: 'SMARTPHONE' } });
    const path = '/inventory/' + item.id;
    await data(tech.patch(path, { modelIds: [phone.id], unitCost: 400000 }));
    await rejected(accept(quoteId), [409, 422]);
    const unchanged = await detail(id);
    expect(unchanged.status).toBe('QUOTE_PENDING');
    expect(unchanged.job).toBeNull();
    expect(unchanged.quotes[0]).toMatchObject({ totalCost: 350000, status: 'PENDING' });
    expect(await partInfo(item.id)).toMatchObject({ onHand: 2, reserved: 0, unitCost: 400000 });
    await data(tech.patch(path, { modelIds: [modelId] }));
    await data(accept(quoteId));
    await data(accept(quoteId));
    await rejected(tech.patch(path, { modelIds: [phone.id] }), [409]);
    expect(await partInfo(item.id)).toMatchObject({ onHand: 2, reserved: 1 });
    expect((await detail(id)).quotes[0].totalCost).toBe(350000);
  });

  it('allows exactly one of two concurrent quote approvals and releases reservations on cancellation', async () => {
    const item = await addPart(2);
    const { id, quoteId } = await offered([item.id]);
    const second = await data(
      tech.post(quotePath(id), { ...paidQuote([item.id]), laborCost: 75000 }),
    );
    await rejected(accept(quoteId, other), [403, 404]);
    await rejected(accept(quoteId, tech), [403]);
    const answers = await Promise.all([accept(quoteId), accept(second.id)]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
    const record = await detail(id);
    expect(record.status).toBe('QUOTE_ACCEPTED');
    expect(record.quotes.filter((q: { status: string }) => q.status === 'ACCEPTED')).toHaveLength(
      1,
    );
    expect(record.job.reservations).toHaveLength(1);
    expect(await partInfo(item.id)).toMatchObject({ onHand: 2, reserved: 1, consumed: 0 });
    await rejected(tech.patch('/inventory/' + item.id, { onHand: 0 }), [400, 409, 422]);
    await data(cancel(id));
    await rejected(cancel(id), [409]);
    expect((await detail(id)).job.reservations[0].status).toBe('RELEASED');
    expect(await partInfo(item.id)).toMatchObject({ onHand: 2, reserved: 0, consumed: 0 });
    const movements = await data(tech.get('/inventory/' + item.id + '/movements'));
    expect(movements.map((m: { type: string }) => m.type).sort()).toEqual([
      'ADJUST',
      'RELEASE',
      'RESERVE',
    ]);
  });

  it('allows rejection, revised quotes and cancellation, but blocks expired offers', async () => {
    const { id, quoteId } = await offered([]);
    await data(customer.post('/quotes/' + quoteId + '/reject'));
    expect((await detail(id)).status).toBe('QUOTE_REJECTED');
    await rejected(accept(quoteId), [409]);
    const revised = await data(tech.post(quotePath(id), paidQuote([])));
    expect((await detail(id)).status).toBe('QUOTE_PENDING');
    await db.repairQuote.update({
      where: { id: revised.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await rejected(accept(revised.id), [409, 422]);
    expect((await detail(id)).job).toBeNull();
    await data(cancel(id));
  });

  it('reserves a final unit only once across simultaneous acceptances and rolls back unavailable bundles', async () => {
    const common = await addPart(2),
      last = await addPart(1);
    const a = await offered([common.id, last.id]);
    const b = await offered([last.id, common.id], secondTech);
    await Promise.all([data(accept(a.quoteId)), data(accept(b.quoteId))]);
    const records = await Promise.all([detail(a.id), detail(b.id)]);
    expect(records.map((row) => row.status).sort()).toEqual(['AWAITING_PARTS', 'QUOTE_ACCEPTED']);
    const waiting = records.find((row) => row.status === 'AWAITING_PARTS');
    const granted = records.find((row) => row.status === 'QUOTE_ACCEPTED');
    expect(waiting.job.reservations).toHaveLength(0);
    expect(granted.job.reservations).toHaveLength(2);
    expect(await partInfo(last.id)).toMatchObject({ onHand: 1, reserved: 1 });
    expect(await partInfo(common.id)).toMatchObject({ onHand: 2, reserved: 1 });
    await rejected(transition(waiting.id, 'IN_REPAIR'), [409]);
    await data(cancel(granted.id));
    await data(transition(waiting.id, 'QUOTE_ACCEPTED'));
    expect((await detail(waiting.id)).job.reservations).toHaveLength(2);
  });

  it('two technicians retrying after restock cannot both reserve the last item', async () => {
    const item = await addPart(0);
    const a = await offered([item.id]),
      b = await offered([item.id], secondTech);
    await Promise.all([data(accept(a.quoteId)), data(accept(b.quoteId))]);
    expect((await detail(a.id)).status).toBe('AWAITING_PARTS');
    expect((await detail(b.id)).status).toBe('AWAITING_PARTS');
    await data(tech.patch('/inventory/' + item.id, { onHand: 1 }));
    const requests = await Promise.all([
      transition(a.id, 'QUOTE_ACCEPTED'),
      transition(b.id, 'QUOTE_ACCEPTED', {}, secondTech),
    ]);
    expect(requests.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = requests[0].status === 200 ? a : b;
    const retry = await transition(winner.id, 'QUOTE_ACCEPTED');
    expect([200, 409]).toContain(retry.status);
    expect(
      await db.inventoryReservation.count({ where: { partId: item.id, status: 'RESERVED' } }),
    ).toBe(1);
    expect(await db.inventoryMovement.count({ where: { partId: item.id, type: 'RESERVE' } })).toBe(
      1,
    );
    expect(await partInfo(item.id)).toMatchObject({ onHand: 1, reserved: 1, consumed: 0 });
  });

  it('calculates recommendations from stored amounts and never assumes a missing replacement price', async () => {
    const item = await addPart(1);
    const { id, quoteId } = await offered([item.id]);
    const path = '/intelligence/evaluate';
    await rejected(other.post(path, { quoteId, replacementCost: 1000000 }), [403, 404]);
    const incomplete = await data(customer.post(path, { quoteId }));
    expect(incomplete).toMatchObject({ decision: 'INSUFFICIENT_INFORMATION', ratio: null });
    const decision = await data(customer.post(path, { quoteId, replacementCost: 1000000 }));
    expect(decision).toMatchObject({
      quoteId,
      ratio: 0.35,
      snapshot: { repairCost: 350000, replacementCost: 1000000, partsAvailable: true },
    });
    expect(decision.explanation).toBeTruthy();
    expect(decision.factors.length).toBeGreaterThan(0);
    const pathToDecision = '/repair-requests/' + id + '/recommendation';
    expect((await data(customer.get(pathToDecision))).ratio).toBe(0.35);
    await rejected(other.get(pathToDecision), [403, 404]);
  });

  it('consumes each reservation once, records handover, enforces review ownership, and audits moderation', async () => {
    const item = await addPart(3);
    const { id, quoteId } = await offered([item.id]);
    const review = '/repairs/' + id + '/review';
    const content = { rating: 4, comment: 'Clear estimate and prompt handover.' };
    await data(accept(quoteId));
    await rejected(customer.post(review, content), [400, 409, 422]);
    await data(transition(id, 'IN_REPAIR'));
    await rejected(cancel(id), [409]);
    const installs = await Promise.all([
      transition(id, 'QUALITY_CHECK'),
      transition(id, 'QUALITY_CHECK', {}, secondTech),
    ]);
    expect(installs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await partInfo(item.id)).toMatchObject({ onHand: 2, reserved: 0, consumed: 1 });
    expect(await db.repairPartUsed.count({ where: { partId: item.id } })).toBe(1);
    await data(transition(id, 'READY_FOR_HANDOVER'));
    await rejected(transition(id, 'COMPLETED'), [400, 422]);
    const completion = {
      workPerformed: 'Fitted a new battery and tested charging.',
      finalCost: 350000,
      warrantyDays: 90,
      warrantyTerms: 'Normal use covered for 90 days.',
    };
    await data(transition(id, 'COMPLETED', completion));
    const { job, status, history } = await detail(id);
    expect(status).toBe('COMPLETED');
    expect(history.map((h: { toStatus: string }) => h.toStatus)).toEqual([
      'SUBMITTED',
      'UNDER_REVIEW',
      'DIAGNOSED',
      'QUOTE_PENDING',
      'QUOTE_ACCEPTED',
      'IN_REPAIR',
      'QUALITY_CHECK',
      'READY_FOR_HANDOVER',
      'COMPLETED',
    ]);
    for (const entry of history)
      expect(entry).toEqual(
        expect.objectContaining({ actorId: expect.any(String), createdAt: expect.any(String) }),
      );
    expect(job.partsUsed[0]).toMatchObject({ quantity: 1, partId: item.id });
    expect(job.serviceRecord).toMatchObject({
      finalCost: 350000,
      workPerformed: completion.workPerformed,
    });
    const warranty = job.serviceRecord.warranty;
    expect(warranty).toMatchObject({
      durationDays: 90,
      terms: completion.warrantyTerms,
      status: 'ACTIVE',
    });
    expect(Date.parse(warranty.endDate) - Date.parse(warranty.startDate)).toEqual(90 * 86_400_000);
    const warrantyPath = '/warranties/' + warranty.id;
    await rejected(other.get(warrantyPath), [403, 404]);
    await rejected(foreign.get(warrantyPath), [403, 404]);
    expect((await data(customer.get(warrantyPath))).id).toBe(warranty.id);
    await rejected(other.post(review, content), [403, 404]);
    await rejected(tech.post(review, content), [403]);
    const saved = await data(customer.post(review, content));
    await rejected(customer.post(review, content), [409]);
    const reviews = () => data(http.get(prefix + '/shops/' + shopId + '/reviews'));
    expect(saved.jobId).toBe(job.id);
    expect(await reviews()).toContainEqual(
      expect.objectContaining({ id: saved.id, rating: 4, comment: content.comment }),
    );
    const moderation = '/admin/reviews/' + saved.id;
    await rejected(customer.patch(moderation, { status: 'HIDDEN', reason }), [403]);
    await data(admin.patch(moderation, { status: 'HIDDEN', reason }));
    expect(await reviews()).not.toContainEqual(expect.objectContaining({ id: saved.id }));
    const audit = await data(admin.get('/admin/audit-logs'));
    expect(audit).toContainEqual(expect.objectContaining({ entityId: saved.id, reason }));
    const metrics = await data(admin.get('/admin/overview'));
    expect(metrics.completedRepairs).toBe(await db.serviceRecord.count());
    expect(metrics.trends.some((point: { count: number }) => point.count > 0)).toBe(true);
  });
});

describe('scheduled notifications', () => {
  it('sends one approaching-expiry reminder per warranty even under duplicate scheduling', async () => {
    const { sendReminders } = await import('../apps/api/src/jobs/reminders.js');
    const warranty = await db.warranty.findFirstOrThrow({
      include: { serviceRecord: { include: { job: { include: { request: true } } } } },
    });
    const key = 'warranty-reminder-' + warranty.id;
    const at = (days: number) => new Date(warranty.endDate.getTime() - days * 86400000);
    await sendReminders(at(8));
    await sendReminders(at(0));
    expect(await db.notification.count({ where: { dedupeKey: key } })).toEqual(0);
    await Promise.all([sendReminders(at(7)), sendReminders(at(7))]);
    await sendReminders(at(1));
    const alerts = await db.notification.findMany({ where: { dedupeKey: key } });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].userId).toBe(warranty.serviceRecord.job.request.userId);
  });
});

describe('Realtime row policies on PostgreSQL', () => {
  it('denies direct writes and isolates history and notifications by JWT subject', async () => {
    const owner = await db.user.findUniqueOrThrow({
      where: { email: 'customer@demo.fixgrid.test' },
    });
    const guest = await db.user.findUniqueOrThrow({
      where: { email: 'customer2@demo.fixgrid.test' },
    });
    const job = await db.repairRequest.findFirstOrThrow({
      where: { userId: owner.id, status: 'COMPLETED' },
    });
    const tech = await db.shopMember.findFirstOrThrow({
      where: { shopId: job.shopId, user: { active: true } },
    });
    const alert = await db.notification.findFirstOrThrow({ where: { userId: owner.id } });
    async function visible(id: string) {
      return db.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL ROLE authenticated`;
        await tx.$queryRaw`SELECT set_config('request.jwt.claim.sub',${id},true)`;
        const grants = await tx.$queryRaw<{ private: boolean; mutate: boolean }[]>`
          SELECT has_table_privilege('public.users','SELECT') AS private,
          has_table_privilege('public.inventory_reservations','INSERT') OR
          has_table_privilege('public.notifications','UPDATE') AS mutate`;
        expect(grants[0]).toEqual({ private: false, mutate: false });
        return [
          await tx.repairStatusHistory.count({ where: { requestId: job.id } }),
          await tx.notification.count({ where: { id: alert.id } }),
        ];
      });
    }
    expect(await visible(guest.id)).toEqual([0, 0]);
    const own = await visible(owner.id);
    expect(own[0]).toBeGreaterThan(0);
    expect(own[1]).toBe(1);
    expect(await visible(tech.userId)).toEqual([own[0], 0]);
    await db.user.update({ where: { id: owner.id }, data: { active: false } });
    try {
      expect(await visible(owner.id)).toEqual([0, 0]);
    } finally {
      await db.user.update({ where: { id: owner.id }, data: { active: true } });
    }
  });
});
