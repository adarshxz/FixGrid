// Assemble only the application and its production dependencies. Never copy the workspace .env.
import { cpSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { build } from 'esbuild';
const out = '.local/production';
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const write = (name, data) =>
  writeFileSync(
    out + '/' + name,
    typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n',
  );
mkdirSync(out + '/src/pages/api', { recursive: true });
for (const path of ['src', 'public', 'postcss.config.mjs', 'tsconfig.json'])
  cpSync('apps/web/' + path, out + '/' + path, { recursive: true });
cpSync('packages/shared/src', out + '/src/shared', { recursive: true });
cpSync('packages/database/prisma/schema.prisma', out + '/schema.prisma');
const ts = read(out + '/tsconfig.json');
ts.compilerOptions.paths['@fixgrid/shared'] = ['./src/shared/index.ts'];
write('tsconfig.json', ts);
const next = readFileSync('apps/web/next.config.mjs', 'utf8');
write(
  'next.config.mjs',
  next
    .slice(next.indexOf('export default'))
    .replace(
      "transpilePackages: ['@fixgrid/shared'],",
      `outputFileTracingIncludes:{'/api/**':['./node_modules/.prisma/client/**','./node_modules/jwks-rsa/node_modules/jose/**']},`,
    ),
);
const packages = read('package-lock.json').packages;
const deps = {
  ...read('apps/web/package.json').dependencies,
  ...read('apps/api/package.json').dependencies,
  '@prisma/client': '',
  prisma: '',
  typescript: '',
  '@types/react': '',
  '@types/node': '',
  '@types/react-dom': '',
  tailwindcss: '',
  '@tailwindcss/postcss': '',
  'react-is': '',
};
const dependencies = Object.fromEntries(
  Object.keys(deps)
    .filter((k) => !k.startsWith('@fixgrid/'))
    .map((k) => [k, packages['node_modules/' + k].version]),
);
write('package.json', {
  name: 'fixowise',
  private: true,
  engines: { node: '24.x' },
  scripts: {
    build:
      'node prepare-auth.cjs && prisma generate --schema=schema.prisma && next build --webpack',
    start: 'next start',
  },
  dependencies,
});
write('.npmrc', 'legacy-peer-deps=true\n');
write('.vercelignore', '.env*\nnode_modules\n.next\n*.log\n');
write('vercel.json', {
  framework: 'nextjs',
  regions: ['sin1'],
  crons: [{ path: '/api/cron/reminders', schedule: '0 3 * * *' }],
});
await build({
  stdin: {
    contents:
      "export {app} from './apps/api/src/app.ts'; export {sendReminders} from './apps/api/src/jobs/reminders.ts';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  packages: 'external',
  platform: 'node',
  format: 'esm',
  target: 'node22',
  alias: {
    jose: './node_modules/jose/dist/webapi/index.js',
    '@fixgrid/database': './packages/database/src/index.ts',
    '@fixgrid/shared': './packages/shared/src/index.ts',
  },
  outfile: out + '/src/express.mjs',
});
cpSync('scripts/vercel-api.js', out + '/src/pages/api/[...path].js');

// Vercel disables require(ESM). Firebase Admin imports jwks-rsa via CJS,
// so provide that package a CJS build of the same locked JOSE implementation.
await build({
  entryPoints: ['node_modules/jose/dist/webapi/index.js'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  outfile: out + '/jose.cjs',
});
write(
  'prepare-auth.cjs',
  `
const fs = require('node:fs');
const dir = 'node_modules/jwks-rsa/node_modules/jose';
fs.mkdirSync(dir, {recursive:true});
fs.copyFileSync('jose.cjs',dir+'/index.js');
fs.writeFileSync(dir+'/package.json',JSON.stringify({name:'jose',version:'${packages['node_modules/jose'].version}',type:'commonjs',main:'index.js'}));
require('firebase-admin/auth');
`,
);
