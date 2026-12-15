import { parseEnv } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
if (existsSync('../../.env')) {
  const local = parseEnv(readFileSync('../../.env', 'utf8'));
  for (const [key, value] of Object.entries(local)) {
    if (key.startsWith('NEXT_PUBLIC_')) process.env[key] ??= value;
  }
}
export default {
  distDir: process.env.FIXGRID_E2E === '1' ? '.next-e2e' : process.env.FIXGRID_NATIVE === '1' ? '.next-native' : '.next',
  devIndicators: false,
  poweredByHeader: false,
  transpilePackages: ['@fixgrid/shared'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          {
            key: 'Content-Security-Policy',
            value: "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
          },
        ],
      },
    ];
  },
};
