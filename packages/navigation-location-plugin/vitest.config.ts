import { configDefaults, defineConfig } from 'vitest/config';
import { GithubActionsReporter } from 'vitest/node';
import { playwright } from '@vitest/browser-playwright';

// partition: every spec runs in exactly one project
const allSpecs = ['src/specs/**/*.spec.ts'];

// Pure functions — no DOM at all, so they get plain node speed.
const nodeSpecs = [
  'src/specs/compose-navigate-url.spec.ts',
  'src/specs/first-transition.spec.ts',
  'src/specs/url-parts.spec.ts',
];

// This plugin wraps the Navigation API (window.navigation), which happy-dom
// does not implement. NavigationLocationService reaches it through the
// protected `_navigation()` seam, so specs that only need to observe what we
// pass to the API subclass-and-stub it and run in happy-dom. Only real
// round-trips — navigations that actually commit, events that actually fire —
// need a real browser, and those are the specs listed here.
const browserOnlySpecs = [
  'src/specs/index.spec.ts',
  'src/specs/intercept-traverse.spec.ts',
  'src/specs/precommit.spec.ts',
  'src/specs/precommit-runtime.spec.ts',
  'src/specs/precommit-runtime-service.spec.ts',
  'src/specs/url-shape.spec.ts',
  'src/specs/history-api-precommit.spec.ts',
  'src/specs/rollback-app-state.spec.ts',
  'src/specs/rollback-dropped-navigation.spec.ts',
  'src/specs/rollback-dropped-push-state.spec.ts',
  'src/specs/rollback-hand-installed.spec.ts',
  'src/specs/rollback-navigation.spec.ts',
  'src/specs/rollback-none.spec.ts',
  'src/specs/rollback-overtaken-navigation.spec.ts',
  'src/specs/rollback-overtaken-push-state.spec.ts',
  'src/specs/rollback-push-state.spec.ts',
];

// TLA+ model checks; run by test:model only.
const modelSpecs = ['model/*.model.ts'];

// Key caches by the API port so the concurrently running `test` and
// `test:coverage` turbo tasks never share a Vite dep-optimizer dir.
const cacheKey = process.env.VITEST_BROWSER_API_PORT ?? 'default';

export default defineConfig({
  cacheDir: `node_modules/.vite-${cacheKey}`,
  test: {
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
      exclude: ['src/specs/**', 'model/**'],
    },
    projects: [
      {
        cacheDir: `node_modules/.vite-${cacheKey}-model`,
        test: {
          name: 'model',
          globals: true,
          environment: 'node',
          include: modelSpecs,
        },
      },
      {
        cacheDir: `node_modules/.vite-${cacheKey}-node`,
        test: {
          name: 'node',
          globals: true,
          environment: 'node',
          include: nodeSpecs,
        },
      },
      {
        cacheDir: `node_modules/.vite-${cacheKey}-happy-dom`,
        test: {
          name: 'happy-dom',
          globals: true,
          environment: 'happy-dom',
          include: allSpecs,
          exclude: [
            ...configDefaults.exclude,
            ...browserOnlySpecs,
            ...nodeSpecs,
          ],
        },
      },
      {
        cacheDir: `node_modules/.vite-${cacheKey}-browser`,
        test: {
          name: 'browser',
          globals: true,
          include: browserOnlySpecs,
          api: process.env.VITEST_BROWSER_API_PORT
            ? { port: Number(process.env.VITEST_BROWSER_API_PORT) }
            : undefined,
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({}),
            instances: [
              {
                name: 'chrome',
                browser: 'chromium',
                headless: true,
              },
              {
                name: 'firefox',
                browser: 'firefox',
                headless: true,
              },
              {
                name: 'safari',
                browser: 'webkit',
                headless: true,
              },
            ],
          },
        },
      },
    ],
  },
});
