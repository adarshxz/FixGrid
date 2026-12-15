import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const template = readFileSync('.env.example', 'utf8');
const password = randomBytes(20).toString('hex');
const databaseUrl = `postgresql://postgres:${password}@localhost:55432/fixgrid`;
writeFileSync(
  '.env',
  template
    .replace(/^POSTGRES_PASSWORD=$/m, `POSTGRES_PASSWORD=${password}`)
    .replace(/^(DATABASE_URL|DIRECT_URL)=$/gm, (_, name) => `${name}=${databaseUrl}`)
    .replace(
      /^(JWT_SECRET|DATA_KEY|DEMO_PASSWORD|DEMO_ADMIN_PASSWORD)=$/gm,
      (_, name) => name + '=' + randomBytes(32).toString('hex'),
    ),
  { flag: 'wx', mode: 0o600 },
);
console.log('Local .env created. Keep it private. Existing files are never overwritten.');
