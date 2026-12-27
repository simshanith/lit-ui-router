import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';
import { GithubActionsReporter } from 'vitest/node';

// No spec here needs a real browser: everything is Lit render + synthetic
// events, which happy-dom supports.

// VITE_EXPECT_LIT_MAJOR=2 (test:lit2-compat) resolves every lit import —
// root and subpath, including lit-ui-router's source via the alias below —
// to the lit-2 alias devDep. The VITE_ prefix carries the same variable into
// import.meta.env, where vitest.setup.ts asserts the swap took.
const lit2Compat = process.env.VITE_EXPECT_LIT_MAJOR === '2';

// VITE_EXPECT_MOBX_MAJOR=6 (test:mobx6-compat) resolves mobx to the mobx-6
// alias devDep, proving the widened `^6.0.0 || ^7.0.0` peer range.
const mobx6Compat = process.env.VITE_EXPECT_MOBX_MAJOR === '6';

export default defineConfig({
  cacheDir: `node_modules/.vite-${process.env.VITEST_BROWSER_API_PORT ?? 'default'}`,
  resolve: {
    alias: [
      // Resolve the workspace peers, root and subpaths, to their source so
      // tests do not require a prior `lit-ui-router` or `ui-router-mobx` build.
      {
        find: /^lit-ui-router$/,
        replacement: fileURLToPath(
          new URL('../lit-ui-router/src/index.ts', import.meta.url),
        ),
      },
      {
        find: /^lit-ui-router\/(.+)$/,
        replacement: fileURLToPath(
          new URL('../lit-ui-router/src/$1.ts', import.meta.url),
        ),
      },
      {
        find: /^ui-router-mobx$/,
        replacement: fileURLToPath(
          new URL('../ui-router-mobx/src/index.ts', import.meta.url),
        ),
      },
      ...(lit2Compat
        ? [
            { find: /^lit$/, replacement: 'lit-2' },
            { find: /^lit\/(.+)$/, replacement: 'lit-2/$1' },
          ]
        : []),
      ...(mobx6Compat ? [{ find: /^mobx$/, replacement: 'mobx-6' }] : []),
    ],
  },
  test: {
    name: 'happy-dom',
    globals: true,
    environment: 'happy-dom',
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/specs/**/*.spec.ts'],
    exclude: [
      ...configDefaults.exclude,
      // Bundles dist/ with these peers external, so a compat alias changes nothing.
      ...(lit2Compat || mobx6Compat
        ? ['src/specs/runtime-bundle.spec.ts']
        : []),
    ],
    // A custom-elements registry shared across spec files is a footgun;
    // keep per-file isolation.
    isolate: true,
    // github-actions precedes the failure banner; hanging-process logs open handles in CI
    reporters: [
      ...(process.env.GITHUB_ACTIONS === 'true'
        ? [new GithubActionsReporter({ jobSummary: { enabled: false } })]
        : []),
      'default',
      ...(process.env.CI ? (['hanging-process'] as const) : []),
    ],
    coverage: {
      reporter: ['text', 'json', 'lcov'],
      reportsDirectory: './coverage',
      exclude: ['src/specs/**'],
    },
  },
});
