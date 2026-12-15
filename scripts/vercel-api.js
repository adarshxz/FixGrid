// Next supplies its own query and response helpers. Express needs the original Node interfaces.
export const config = { api: { bodyParser: false, externalResolver: true }, maxDuration: 60 };
export default async function handler(req, res) {
  const { app, sendReminders } = await import('../../express.mjs');
  const pathname = new URL(req.url, 'https://localhost').pathname;
  if (pathname === '/api/cron/reminders') {
    if (
      req.method !== 'GET' ||
      !process.env.CRON_SECRET ||
      req.headers.authorization !== 'Bearer ' + process.env.CRON_SECRET
    )
      return res.status(401).end();
    return res.json({ created: await sendReminders() });
  }
  if (pathname === '/api/health') req.url = '/health';
  delete req.query;
  for (const field of ['status', 'send', 'json', 'redirect']) delete res[field];
  return new Promise((resolve, reject) => {
    res.once('finish', resolve);
    res.once('close', resolve);
    res.once('error', reject);
    app(req, res);
  });
}
