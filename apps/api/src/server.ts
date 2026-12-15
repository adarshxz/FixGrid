import { db } from '@fixgrid/database';
import { app } from './app.js';
import { env, local, firebaseDev, nativeSupabase } from './config/env.js';
import { log } from './lib/log.js';
await db.$connect();
const server = app.listen(
  env.PORT,
  local || firebaseDev || nativeSupabase ? '127.0.0.1' : '0.0.0.0',
  () => log.info({ port: env.PORT }, 'FixoWise API ready'),
);
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, () =>
    server.close(async () => {
      await db.$disconnect();
      process.exit(0);
    }),
  );
