import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

if (process.env.FIXGRID_E2E !== '1' || !process.env.WEB_ORIGIN) {
  throw new Error('Start with npm run test:e2e to get a fresh PostgreSQL database');
}
const baseURL = process.env.WEB_ORIGIN;
const port = new URL(baseURL).port;
const cwd = resolve(import.meta.dirname, '..');

export default defineConfig({
  testDir: '.',
  testMatch: 'workflow.spec.ts',
  outputDir: resolve(cwd, 'test-results'),
  workers: 1,
  retries: 0,
  timeout: 150_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    ...(existsSync('/Applications/Google Chrome.app') ? { channel: 'chrome' } : {}),
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'node_modules/.bin/tsx apps/api/src/server.ts',
      cwd,
      port: Number(process.env.PORT),
      timeout: 60_000,
    },
    {
      command: `node_modules/.bin/next dev apps/web --hostname 127.0.0.1 --port ${port}`,
      cwd,
      url: baseURL + '/login',
      timeout: 120_000,
    },
  ],
});
