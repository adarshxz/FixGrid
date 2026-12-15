import next from 'eslint-config-next/core-web-vitals';
import ts from 'typescript-eslint';
export default [
  { ignores: ['**/.next*/**', '**/dist/**', '**/next-env.d.ts', '**/.local/**'] },
  ...ts.configs.recommended,
  ...next.map((config) => ({ ...config, files: ['apps/web/src/**/*.{ts,tsx}'] })),
  {
    settings: { next: { rootDir: 'apps/web' } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@next/next/no-img-element': 'off',
    },
  },
];
