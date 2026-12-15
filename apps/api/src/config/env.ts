import { z } from 'zod';
const parsed = z
  .object({
    PORT: z.coerce.number().int().positive().default(4000),
    AUTH_MODE: z.enum(['local', 'supabase', 'firebase']).default('supabase'),
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().regex(/^[a-z][a-z0-9-]{4,29}$/).optional(),
    ),
    WEB_ORIGIN: z.url(),
    DATABASE_URL: z.string().min(1),
    DATA_KEY: z.string().regex(/^[a-f0-9]{64}$/i),
    JWT_SECRET: z.string().optional(),
    SUPABASE_URL: z.string().optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
    REDIS_URL: z.string().optional(),
  })
  .safeParse(process.env);
if (!parsed.success)
  throw Error(
    'Missing or invalid environment variables: ' +
      parsed.error.issues.map((i) => i.path.join('.')).join(', '),
  );
export const env = parsed.data;
export const local = env.AUTH_MODE === 'local';
if (
  local &&
  (process.env.NODE_ENV === 'production' ||
    new URL(env.DATABASE_URL).searchParams.has('host') ||
    !['localhost', '127.0.0.1', '[::1]'].includes(new URL(env.DATABASE_URL).hostname) ||
    !env.JWT_SECRET ||
    env.JWT_SECRET.length < 32 ||
    !['localhost', '127.0.0.1', '[::1]'].includes(new URL(env.WEB_ORIGIN).hostname))
)
  throw Error(
    'Local auth requires a local database and web origin, non-production mode and a strong JWT_SECRET.',
  );
export const firebase = env.AUTH_MODE === 'firebase';
if (
  firebase &&
  (!env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    !env.JWT_SECRET ||
    env.JWT_SECRET.length < 32 ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST)
)
  throw Error(
    'Firebase requires a project ID, a strong file signing secret and live token verification.',
  );
export const firebaseDev =
  firebase &&
  process.env.NODE_ENV !== 'production' &&
  ['localhost', '127.0.0.1'].includes(new URL(env.WEB_ORIGIN).hostname);
// Native Supabase runs a real Auth, Storage and Realtime gateway on loopback.
// Only allow its HTTP gateway alongside a loopback database and web client.
export const nativeSupabase =
  !local &&
  !firebase &&
  process.env.NODE_ENV !== 'production' &&
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(env.SUPABASE_URL ?? '') &&
  ['localhost', '127.0.0.1'].includes(new URL(env.DATABASE_URL).hostname) &&
  !new URL(env.DATABASE_URL).searchParams.has('host') &&
  ['localhost', '127.0.0.1'].includes(new URL(env.WEB_ORIGIN).hostname);
if (
  !local &&
  !firebase &&
  ((!nativeSupabase && !env.SUPABASE_URL?.startsWith('https://')) || !env.SUPABASE_SERVICE_ROLE_KEY)
)
  throw Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
if (process.env.NODE_ENV === 'production' && !env.WEB_ORIGIN.startsWith('https://'))
  throw Error('Production web origin must be HTTPS');
