import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const template = readFileSync('.env.example', 'utf8');
writeFileSync(
  '.env',
  template
    .replaceAll('CHANGE_ME', randomBytes(20).toString('hex'))
    .replace(
      /^(JWT_SECRET|DATA_KEY|DEMO_PASSWORD|DEMO_ADMIN_PASSWORD)=$/gm,
      (_, name) => name + '=' + randomBytes(32).toString('hex'),
    ),
  { flag: 'wx', mode: 0o600 },
);
console.log('Local .env created. Keep it private. Existing files are never overwritten.');
