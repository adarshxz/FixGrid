import { db } from '@fixgrid/database';
import { sendReminders } from './reminders.js';
import { log } from '../lib/log.js';
try {
  log.info({ created: await sendReminders() }, 'Reminder processing complete');
} catch {
  log.error('Reminder processing failed');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
