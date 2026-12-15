import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { config } from 'dotenv';
import EmbeddedPostgres from 'embedded-postgres';

const mode = process.argv[2] ?? 'local';
if (!['integration', 'e2e', 'local'].includes(mode)) throw new Error('Unknown database mode');
const testing = mode !== 'local';

const secret = () => randomBytes(32).toString('hex');

async function freePort(): Promise<number> {
  return new Promise((accept, reject) => {
    const socket = createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const address = socket.address();
      if (!address || typeof address === 'string') throw new Error('Missing port');
      socket.close(() => accept(address.port));
    });
  });
}

function run(binary: string, ...args: string[]) {
  const command = resolve('node_modules/.bin', binary);
  const options = { stdio: 'inherit', env: process.env } as const;
  execFileSync(command, args, options);
}

function localConnection() {
  config({ quiet: true });
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('Set DATABASE_URL in .env first');
  const url = new URL(raw);
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['127.0.0.1', 'localhost'].includes(url.hostname) ||
    !url.username ||
    !url.password ||
    !['/fixgrid', '/fixgrid_firebase'].includes(url.pathname)
  ) {
    throw new Error(
      'db:local needs a loopback PostgreSQL URL with a username, password and /fixgrid database',
    );
  }
  return url;
}

async function testConnection() {
  const database = `postgresql://postgres:${secret()}@127.0.0.1:${await freePort()}/fixgrid_test`;
  const origin = `http://127.0.0.1:${await freePort()}`;
  const port = await freePort();
  // Do not reuse configured production or developer services.
  Object.assign(process.env, {
    NODE_ENV: mode === 'e2e' ? 'development' : 'test',
    FORCE_COLOR: '0',
    FIXGRID_REPAIR_RATIO: '0.4',
    FIXGRID_REPLACE_RATIO: '0.7',
    FIXGRID_MIN_LIFE_MONTHS: '12',
    FIXGRID_MIN_WARRANTY_DAYS: '30',
    DATABASE_URL: database,
    DIRECT_URL: database,
    REDIS_URL: '',
    FIXGRID_TEST_DB: '1',
    AUTH_MODE: 'local',
    NEXT_PUBLIC_AUTH_MODE: 'local',
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: '',
    DEMO_PASSWORD: secret(),
    DEMO_ADMIN_PASSWORD: secret(),
    JWT_SECRET: secret(),
    DATA_KEY: secret(),
    LOG_LEVEL: 'silent',
    PORT: String(port),
    WEB_ORIGIN: origin,
    NEXT_PUBLIC_API_URL: `http://127.0.0.1:${port}/api/v1`,
    FIXGRID_E2E: mode === 'e2e' ? '1' : '0',
    NEXT_TELEMETRY_DISABLED: '1',
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
    NEXT_PUBLIC_SUPABASE_URL: '',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '',
    LLM_API_KEY: '',
    LLM_URL: '',
    LLM_MODEL: '',
  });
  return new URL(database);
}

const url = testing ? await testConnection() : localConnection();
const databaseDir = testing
  ? await mkdtemp(join(tmpdir(), 'fixgrid-pg-'))
  : resolve('.local/postgres');
const db = new EmbeddedPostgres({
  databaseDir,
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  port: Number(url.port || 5432),
  persistent: !testing,
  authMethod: 'scram-sha-256',
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-h', '127.0.0.1', '-c', 'unix_socket_directories='],
  onLog: (message) => {
    if (/FATAL|PANIC/.test(message)) console.error(message);
  },
});

// The library uses a temporary file to pass a password to initdb.
const originalMask = process.umask(0o077);
try {
  if (!existsSync(join(databaseDir, 'PG_VERSION'))) await db.initialise();
} finally {
  process.umask(originalMask);
}
await db.start();
try {
  const client = db.getPgClient('postgres', '127.0.0.1');
  await client.connect();
  try {
    const name = url.pathname.slice(1);
    const existing = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (!existing.rowCount) await client.query(`CREATE DATABASE ${client.escapeIdentifier(name)}`);
  } finally {
    await client.end();
  }
  if (!testing) {
    console.log(
      `Local PostgreSQL ready on port ${url.port || 5432} (${url.pathname.slice(1)}). Press Ctrl+C to stop.`,
    );
  } else {
    const context = db.getPgClient('fixgrid_test', '127.0.0.1');
    await context.connect();
    try {
      await context.query(readFileSync('tests/rls.sql', 'utf8'));
    } finally {
      await context.end();
    }
    run('prisma', 'migrate', 'deploy', '--schema=packages/database/prisma/schema.prisma');
    run('tsx', 'packages/database/seed.ts');
    if (mode === 'integration') {
      run(
        'vitest',
        'run',
        'tests/integration.test.ts',
        'tests/supabase.test.ts',
        'tests/firebase.test.ts',
        ...process.argv.slice(3),
      );
    } else {
      run('playwright', 'test', '--config=tests/playwright.config.ts', ...process.argv.slice(3));
    }
  }
} catch (error) {
  if (!testing) await db.stop();
  throw error;
} finally {
  if (testing) await db.stop();
}
