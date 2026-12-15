import { db } from '@fixgrid/database';

const windowMs = 7 * 24 * 60 * 60 * 1000;
export async function sendReminders(now = new Date()) {
  let count = 0,
    cursor: string | undefined;
  while (true) {
    const batch = await db.warranty.findMany({
      where: {
        endDate: { gt: now, lte: new Date(now.getTime() + windowMs) },
        id: cursor ? { gt: cursor } : undefined,
      },
      select: {
        id: true,
        endDate: true,
        serviceRecord: {
          select: { job: { select: { request: { select: { id: true, userId: true } } } } },
        },
      },
      orderBy: { id: 'asc' },
      take: 250,
    });
    if (!batch.length) break;
    const result = await db.notification.createMany({
      data: batch.map(
        ({
          id,
          endDate,
          serviceRecord: {
            job: { request },
          },
        }) => ({
          userId: request.userId,
          requestId: request.id,
          dedupeKey: 'warranty-reminder-' + id,
          title: 'Warranty ending soon',
          message:
            'Your warranty for repair #' +
            request.id.slice(0, 8).toUpperCase() +
            ' expires on ' +
            endDate.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' }) +
            '.',
        }),
      ),
      skipDuplicates: true,
    });
    count += result.count;
    cursor = batch.at(-1)!.id;
  }
  return count;
}
