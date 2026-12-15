import { randomUUID, createCipheriv, randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';
import { db } from '@fixgrid/database';
import { z } from 'zod';
import sharp from 'sharp';
import multer from 'multer';
import { env, local, firebase } from '../../config/env.js';
import { actor, fail, ok, requireRole } from '../../lib/http.js';

import { savePhoto, readPhoto } from './photos.js';

const keyBytes = Buffer.from(env.DATA_KEY, 'hex');
export function encrypt(serial: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', keyBytes, iv);
  return Buffer.concat([
    iv,
    cipher.update(serial, 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64');
}
const storage =
  local || firebase
    ? null
    : createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
      }).storage.from('repair-images');
const folder = join(process.cwd(), '.local', 'images');
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5242880, files: 1, fields: 0 },
});
export const imageKey = z.string().regex(/^[0-9a-f-]{36}_[0-9a-f-]{36}\.jpg$/);
const sign = (key: string, expires: number) =>
  createHmac('sha256', env.JWT_SECRET!)
    .update(key + ':' + expires)
    .digest('hex');
export const files = Router();

const uploadLimit = rateLimit({
  windowMs: 60000,
  limit: 30,
  keyGenerator: (req) => actor(req).id,
  message: {
    error: { message: 'Please wait a minute before uploading more photos.', code: 'LIMIT' },
  },
});
files.post(
  '/files',
  requireRole('CUSTOMER'),
  uploadLimit,
  upload.single('file'),
  async (req, res) => {
    const file = req.file ?? fail(400, 'Select a file.');
    const image = sharp(file.buffer, { limitInputPixels: 32000000, failOn: 'error' });
    const meta = await image.metadata().catch(() => fail(400, 'Invalid image.'));
    if (!['jpeg', 'png', 'webp'].includes(meta.format) || file.mimetype !== 'image/' + meta.format)
      fail(400, 'Choose a JPEG, PNG or WebP image.');
    const data = await image
      .rotate()
      .resize(firebase ? 1600 : 2048, firebase ? 1600 : 2048, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: firebase ? 80 : 88 })
      .toBuffer()
      .catch(() => fail(400, 'Image cannot be decoded.'));
    const key = actor(req).id + '_' + randomUUID() + '.jpg';
    if (storage) {
      const { error } = await storage.upload(key, data, {
        contentType: 'image/jpeg',
        upsert: false,
      });
      if (error) fail(502, 'Could not store photo.');
    } else if (firebase) {
      await savePhoto(key, data);
    } else {
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await writeFile(join(folder, key), data, { mode: 0o600, flag: 'wx' });
    }
    ok(res, { key }, 201);
  },
);
files.get('/files/:key', async (req, res) => {
  const user = actor(req),
    key = imageKey.parse(req.params.key);
  if (!key.startsWith(user.id + '_')) {
    if (user.role === 'CUSTOMER' || (user.role === 'TECHNICIAN' && !user.shopId))
      fail(403, 'Private photo.');
    const allowed = await db.repairRequest.count({
      where: {
        shopId: user.role === 'ADMIN' ? undefined : user.shopId!,
        OR: [{ images: { some: { key } } }, { device: { imageKey: key } }],
      },
    });
    if (!allowed) fail(403, 'Private photo.');
  }
  if (storage) {
    const { data, error } = await storage.createSignedUrl(key, 300);
    if (error) fail(404, 'Photo unavailable.');
    ok(res, { url: data.signedUrl });
  } else {
    const expires = Date.now() + 300000;
    ok(res, {
      url:
        (firebase && process.env.NODE_ENV === 'production'
          ? env.WEB_ORIGIN
          : 'http://localhost:' + env.PORT) +
        '/api/v1/files/' +
        key +
        '/preview?expires=' +
        expires +
        '&signature=' +
        sign(key, expires),
    });
  }
});
if (!storage)
  files.get('/files/:key/preview', async (req, res) => {
    const key = imageKey.parse(req.params.key),
      expires = z.coerce.number().int().parse(req.query.expires);
    const signature = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(req.query.signature);
    if (
      expires < Date.now() ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(sign(key, expires)))
    )
      fail(403, 'Link expired.');
    const data = firebase
      ? await readPhoto(key)
      : await readFile(join(folder, key)).catch(() => fail(404, 'Photo unavailable.'));
    res.type('jpeg').send(data);
  });
export async function ensureUpload(key: string) {
  imageKey.parse(key);
  if (storage) {
    const { data, error } = await storage.exists(key);
    if (error || !data) fail(400, 'Photo upload is missing.');
  } else if (firebase) {
    if (!(await db.privatePhoto.count({ where: { key } }))) fail(400, 'Photo upload is missing.');
  } else {
    await stat(join(folder, key)).catch(() => fail(400, 'Photo upload is missing.'));
  }
}
