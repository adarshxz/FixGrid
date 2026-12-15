import type { Actor } from '@fixgrid/shared';
import { z } from 'zod';
import { fail } from '../../lib/http.js';
import { statusTitles } from '../repairs/lifecycle.js';
import { findRequest, lockRequest, notify, transaction } from './repository.js';

import type { submission, edit } from './inputs.js';
import { ensureUpload } from '../devices/files.js';

export async function createRequest(user: Actor, input: z.infer<typeof submission>) {
  const { deviceId, shopId, categoryId, idempotencyKey, imageKeys, symptoms } = input;
  const validKey = new RegExp('^' + user.id + '_[a-f0-9-]{36}\\.jpg$');
  if (imageKeys.some((k) => !validKey.test(k)) || new Set(imageKeys).size !== imageKeys.length)
    fail(400, 'Choose distinct uploads from your own account.');
  await Promise.all(imageKeys.map((key) => ensureUpload(key)));
  return transaction(async (tx) => {
    // Lock the customer's device before reading eligible categories and shop.
    await tx.$queryRaw`SELECT id FROM devices WHERE id = ${deviceId}::uuid AND "userId" = ${user.id}::uuid FOR UPDATE`;
    const existing = await tx.repairRequest.findUnique({
      where: { userId_idempotencyKey: { userId: user.id, idempotencyKey } },
    });
    if (existing) fail(409, 'This request has already been submitted.');
    const device = await tx.device.findFirst({
      where: {
        id: deviceId,
        userId: user.id,
        archivedAt: null,
        model: { category: { active: true } },
      },
      include: { model: true },
    });
    if (!device) fail(404, 'Eligible device not found.');
    const shop = await tx.repairShop.findFirst({
      where: {
        id: shopId,
        status: 'APPROVED',
        members: { some: { user: { active: true } } },
        deviceTypes: { has: device.model.type },
        categories: { some: { id: categoryId, active: true } },
      },
    });
    if (!shop) fail(422, 'Choose a verified shop that supports this device and issue.');
    const row = await tx.repairRequest.create({
      data: {
        userId: user.id,
        deviceId,
        shopId,
        categoryId,
        symptoms,
        idempotencyKey,
        history: { create: { actorId: user.id, toStatus: 'SUBMITTED' } },
        images: { create: imageKeys.map((key) => ({ key })) },
      },
    });
    await notify(tx, row, statusTitles.SUBMITTED);
    return findRequest(tx, user, row.id);
  });
}

export function editRequest(user: Actor, id: string, input: z.infer<typeof edit>) {
  return transaction(async (tx) => {
    const current = await lockRequest(tx, user, id);
    if (current.status !== 'SUBMITTED') fail(409, 'Symptoms cannot be edited once review begins.');
    await tx.repairRequest.update({
      where: { id },
      data: { ...input, version: { increment: 1 } },
    });
    return findRequest(tx, user, id);
  });
}

export function openDispute(user: Actor, id: string, description: string) {
  return transaction(async (tx) => {
    const current = await lockRequest(tx, user, id);
    if (await tx.dispute.findFirst({ where: { requestId: id, resolvedAt: null } }))
      fail(409, 'A dispute is already open.');
    const report = await tx.dispute.create({
      data: { userId: user.id, requestId: id, description },
    });
    await notify(tx, current, 'Dispute submitted');
    return report;
  });
}
