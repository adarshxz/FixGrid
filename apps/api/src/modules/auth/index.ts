import { Router, type RequestHandler } from 'express';
import { SignJWT, createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { db, type User } from '@fixgrid/database';
import { credentials, signup } from '@fixgrid/shared';
import { env, local, firebase } from '../../config/env.js';
import { actor, fail, ok } from '../../lib/http.js';
import { hashPassword, validPassword } from './password.js';

const secret = new TextEncoder().encode(env.JWT_SECRET);
const issuer = local ? 'fixgrid-local' : env.SUPABASE_URL + '/auth/v1';
const jwks =
  local || firebase ? null : createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'));
const validation = { issuer, audience: 'authenticated', requiredClaims: ['exp', 'sub', 'iat'] };
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
const projectId = env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const verifier = firebase ? getAuth(initializeApp({ projectId })) : null;
async function registration(uid: string, token: string) {
  const response = await fetch(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/registrations/${encodeURIComponent(uid)}`,
    { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(8000) },
  );
  if (!response.ok) fail(503, 'Cannot load your registration. Please try again.');
  const { fields } = await response.json();
  return { name: fields?.name?.stringValue, technician: fields?.technician?.booleanValue };
}
const userSelect = {
  id: true,
  email: true,
  role: true,
  demo: true,
  active: true,
  sessionVersion: true,
  profile: true,
  membership: { select: { shopId: true } },
} as const;

async function session(user: User) {
  const token = await new SignJWT({ version: user.sessionVersion })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuer(issuer)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('8h')
    .sign(secret);
  return { token, user: { id: user.id, role: user.role, email: user.email } };
}

async function verify(token: string) {
  try {
    if (verifier) return await verifier.verifyIdToken(token);
    const { payload } = jwks
      ? await jwtVerify(token, jwks, { ...validation, algorithms: ['ES256', 'RS256'] })
      : await jwtVerify(token, secret, { ...validation, algorithms: ['HS256'] });
    if (!z.uuid().safeParse(payload.sub).success) fail(401, 'Invalid identity.');
    return payload;
  } catch {
    fail(401, 'Session invalid or expired. Please sign in again.');
  }
}

export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.get('Authorization');
  if (!header) return next();
  if (!header.startsWith('Bearer ')) fail(401, 'Expected a bearer token.');
  const claims = await verify(header.slice(7));
  const identity = firebase ? { firebaseUid: claims.sub! } : { id: claims.sub! };
  if (
    firebase &&
    (claims.email_verified !== true ||
      (claims.firebase as { sign_in_provider?: string })?.sign_in_provider !== 'password')
  )
    fail(403, 'Verify your email to sign in.');
  if (!local && claims.is_anonymous === true) fail(403, 'A verified email is required.');
  let user = await db.user.findUnique({ where: identity, select: userSelect });
  if (!user && !local) {
    if (!z.email().safeParse(claims.email).success) fail(403, 'A verified email is required.');
    const metadata = z
      .object({
        name: z.string().trim().min(1).max(100).catch('FixoWise user'),
        technician: z.boolean().catch(false),
      })
      .parse(
        firebase ? await registration(claims.sub!, header.slice(7)) : (claims.user_metadata ?? {}),
      );
    // Only the two public account types are eligible on first sign-in. Later metadata edits have no effect.
    user = await db.user.upsert({
      where: identity,
      create: {
        ...identity,
        email: (claims.email as string).toLowerCase(),
        role: metadata.technician ? 'TECHNICIAN' : 'CUSTOMER',
        profile: { create: { name: metadata.name } },
      },
      update: {},
      select: userSelect,
    });
  }
  if (!user || (local && user.sessionVersion !== claims.version)) fail(401, 'Session expired.');
  if (!user.active) fail(403, 'Your account is suspended.');
  req.user = {
    id: user.id,
    email: user.email,
    role: user.role,
    shopId: user.membership?.shopId ?? null,
  };
  next();
};
export const authRouter = Router();
if (local) {
  const limiter = rateLimit({
    windowMs: 60000,
    limit: 40,
    message: { error: { code: 'LIMIT', message: 'Please wait a minute before trying again.' } },
  });
  authRouter.post('/auth/register', limiter, async (req, res) => {
    const { name, email, password, technician } = signup.parse(req.body);
    const user = await db.user.create({
      data: {
        email,
        passwordHash: await hashPassword(password),
        role: technician ? 'TECHNICIAN' : 'CUSTOMER',
        profile: { create: { name } },
      },
    });
    ok(res, await session(user), 201);
  });
  authRouter.post('/auth/login', limiter, async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    const user = await db.user.findUnique({ where: { email } });
    if (!(await validPassword(password, user?.passwordHash)) || !user?.active)
      fail(401, 'Invalid sign-in details or inactive account.');
    ok(res, await session(user));
  });
  authRouter.post('/auth/logout', async (req, res) => {
    await db.user.update({
      where: { id: actor(req).id },
      data: { sessionVersion: { increment: 1 } },
    });
    ok(res, { signedOut: true });
  });
}
authRouter.get(['/auth/me', '/users/me'], async (req, res) => {
  const user = actor(req);
  const record = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { profile: true, demo: true },
  });
  ok(res, { ...user, ...record });
});
authRouter.patch('/users/me', async (req, res) => {
  const userId = actor(req).id;
  const data = z
    .strictObject({
      name: z.string().trim().min(1).max(100),
      phone: z.union([z.literal(''), z.string().trim().min(7).max(20)]).nullish(),
      location: z.string().trim().max(120).nullish(),
    })
    .parse(req.body);
  ok(
    res,
    await db.profile.upsert({ where: { userId }, create: { userId, ...data }, update: data }),
  );
});
