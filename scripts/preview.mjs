import { chromium } from '@playwright/test';
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
try {
  for (const width of [1440, 1024, 390]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 920 } });
    page.on('pageerror', (err) => console.error(err.message));
    await page.goto('http://localhost:3000' + (process.argv[2] || '/'), {
      waitUntil: 'networkidle',
    });
    await page.screenshot({ path: '.local/home-' + width + '.png' });
    console.log(
      width,
      await page.title(),
      await page.locator('body').evaluate((b) => b.scrollWidth),
    );
    await page.close();
  }
} finally {
  await browser.close();
}
