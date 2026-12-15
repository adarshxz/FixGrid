import express, { Router, type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';
import { MulterError } from 'multer';
import { db, Prisma } from '@fixgrid/database';
import { env, local, firebaseDev, nativeSupabase } from './config/env.js';
import { HttpError, fail, ok } from './lib/http.js';
import { log } from './lib/log.js';
import { devices } from './modules/devices/index.js';
import { files } from './modules/devices/files.js';
import { shops } from './modules/shops/index.js';
import { engineRouter } from './modules/engine.js';
import { notifications } from './modules/notifications/index.js';
import { admin } from './modules/admin/index.js';
import { authRouter, authenticate } from './modules/auth/index.js';

export const app = express();
const origins = [env.WEB_ORIGIN];
if (local || firebaseDev || nativeSupabase) {
  const alias = new URL(env.WEB_ORIGIN);
  alias.hostname = alias.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
  origins.push(alias.origin);
}
app.disable('x-powered-by');
if (process.env.TRUST_PROXY_HOPS === '1') app.set('trust proxy', 1);
app.use(
  helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }),
  cors({ origin: origins, allowedHeaders: ['Content-Type', 'Authorization'], maxAge: 600 }),
);
app.use((req, res, next) => {
  const requestId = randomUUID(),
    start = Date.now();
  res.set({ 'Cache-Control': 'no-store', 'X-Request-Id': requestId });
  res.on('finish', () =>
    log.info(
      {
        requestId,
        method: req.method,
        status: res.statusCode,
        route: req.route?.path,
        ms: Date.now() - start,
      },
      'http',
    ),
  );
  next();
});
app.get('/health', async (_req, res) => {
  await db.$queryRaw`SELECT 1`;
  ok(res, { status: 'ok' });
});
const api = Router();
app.use('/api/v1', api);
api.use(
  rateLimit({
    windowMs: 60000,
    limit: 600,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'LIMIT', message: 'Too many requests.' } },
  }),
);
api.use(
  express.json({ limit: '128kb' }),
  authenticate,
  authRouter,
  devices,
  files,
  shops,
  engineRouter,
  notifications,
);
api.use('/admin', admin);

app.use(() => fail(404, 'Endpoint not found.'));
const errors: ErrorRequestHandler = (error, _req, res, _next) => {
  let status = 500,
    message = 'Unable to complete this request.';
  if (error instanceof HttpError) {
    status = error.status;
    message = error.message;
  } else if (error instanceof ZodError) {
    status = 400;
    const issue = error.issues[0];
    message = (issue.path.join('.') || 'Input') + ': ' + issue.message;
  } else if (error instanceof MulterError || error?.status === 413) {
    status = 413;
    message = 'Upload a single image up to 5 MB.';
  } else if (error?.status === 400) {
    status = 400;
    message = 'Invalid request.';
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2025') {
      status = 404;
      message = 'Record not found.';
    }
    if (['P2002', 'P2003', 'P2034', 'P2004'].includes(error.code)) {
      status = 409;
      message = 'This change conflicts with an existing record. Refresh and try again.';
    }
  }
  if (status >= 500)
    log.error(
      { requestId: res.get('X-Request-Id'), type: error?.name, code: error?.code },
      'request failed',
    );
  res.status(status).json({ error: { code: 'HTTP_' + status, message } });
};
app.use(errors);
