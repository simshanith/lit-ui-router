// The `//#lint:complexity` lane: a hard ceiling no function passes, inline
// exceptions included. oxlint's `complexity` (.oxlintrc.json) is the gate a
// disable comment can waive; noInlineConfig makes those comments inert here.
import tsParser from '@tools/eslint-ts-parser';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig(
  // .gitignore's JS/TS entries; sibling lanes write and delete these mid-graph.
  globalIgnores([
    '**/dist/**',
    '**/tmp/**',
    '**/node_modules/**',
    '**/client_modules/**',
    '**/coverage/**',
    '**/coverage-effect3/**',
    '**/.turbo/**',
    '**/.cache/**',
    '**/.vitest/**',
    '**/.wrangler/**',
    '**/.cloudflare/**',
    '**/.claude/**',
    'tools/dts-backtest/.probe-scratch/**',
    'apps/sample-app-lit-e2e/test-results/**',
    'www/lit-ui-router.dev/.vitepress/cache/**',
    'www/lit-ui-router.dev/.vitepress/.temp/**',
    'www/lit-ui-router.dev/reference/*/**',
  ]),
  // Non-gitignored files with no branching bodies to measure.
  globalIgnores([
    '**/*.d.{ts,mts,cts}',
    // Generated type probe; its only functions are one-line value thunks.
    'packages/ui-router-registry/test-d/lineage-differential/lineage-differential.test-d.ts',
  ]),
  {
    files: ['**/*.{ts,mts,cts,tsx}'],
    languageOptions: { parser: tsParser },
  },
  {
    files: ['**/*.{js,mjs,cjs,ts,mts,cts,tsx}'],
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'off',
    },
    rules: { complexity: ['error', { max: 25 }] },
  },
  {
    // Vendored from lit-a11y; kept in upstream's shape so re-syncs stay a diff.
    files: ['packages/eslint-plugin-lit-ui-router/src/anchor-is-valid.ts'],
    rules: { complexity: ['error', { max: 34 }] },
  },
  {
    // Vendored from anti-slop; kept in upstream's shape so re-syncs stay a diff.
    files: ['tools/oxlint-anti-slop/src/rules/no-widen-then-assert.ts'],
    rules: { complexity: ['error', { max: 27 }] },
  },
);
