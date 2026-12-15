import { Queue, Worker } from 'bullmq';
import { db } from '@fixgrid/database';
import { log } from '../lib/log.js';
import { sendReminders } from './reminders.js';
const url = process.env.REDIS_URL;
if (!url) throw new Error('Configure REDIS_URL for the worker, or run npm run reminders:once.');
const connection = { url, maxRetriesPerRequest: null };
const name = 'fixgrid-warranties';
const queue = new Queue(name, { connection });
const worker = new Worker(name, async () => ({ created: await sendReminders() }), {
  connection,
  concurrency: 1,
});
queue.on('error', () => log.error('Warranty queue unavailable'));
worker.on('error', () => log.error('Warranty worker connection failed'));
worker.on('failed', (job) =>
  log.warn({ id: job?.id, attempts: job?.attemptsMade }, 'Reminder processing failed'),
);
worker.on('completed', (job) =>
  log.info({ id: job.id, ...job.returnvalue }, 'Reminder processing complete'),
);
await queue.upsertJobScheduler(
  'hourly-reminders',
  { every: 3600000 },
  {
    name: 'expiring-warranties',
    opts: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 30000 },
      removeOnComplete: 50,
      removeOnFail: 100,
    },
  },
);
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, async () => {
    await worker.close();
    await queue.close();
    await db.$disconnect();
  });
