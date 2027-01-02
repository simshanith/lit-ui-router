import { configDefaults, defineConfig } from 'vitest/config';
import { GithubActionsReporter } from 'vitest/node';
import type { BrowserCommand } from 'vitest/node';
import { playwright } from '@vitest/browser-playwright';

// Playwright forces the collection: a page has no way to, in any engine.
const requestGC: BrowserCommand = async ({ page }) => {
  // WebKit's collector scans the call stack too, where a stale value can keep a page: overwrite it first, with a new function each time, as a reused one stops working
  await page.evaluate(() => {
    const overwrite = (depth: number, a = 0, b = 0, c = 0, d = 0): number =>
      depth ? overwrite(depth - 1, b, c, d, a) + 1 : a;

    overwrite(400);
  });
  await page.requestGC();
};

// partition: every spec runs in exactly one project
const allSpecs = ['src/specs/**/*.spec.ts'];

// Real user gestures (page.elementLocator) and declarative-shadow-root composition;
// every other spec uses synthetic events that happy-dom supports.
const browserOnlySpecs = [
  'src/specs/ui-sref.spec.ts',
  'src/specs/ui-view-ssr.spec.ts',
  // composed-event retargeting at nested shadow roots, which happy-dom skips
  'src/specs/context.browser.spec.ts',
  'src/specs/sref-active.browser.spec.ts',
  'src/specs/ui-sref-active.browser.spec.ts',
  'src/specs/sref-status-controller.browser.spec.ts',
  // real custom-element connect ordering, which happy-dom gets wrong for innerHTML
  'src/specs/parser-connect.browser.spec.ts',
  // a nested view reaching its enclosing view first, which real engines show only for a late-defined tag
  'src/specs/ui-view-late-parent.browser.spec.ts',
  // a <ui-router> connecting before its children, and composed sref events across shadow roots and slots
  'src/specs/nested-router-isolation.browser.spec.ts',
  // native scoped custom element registries, which happy-dom lacks
  'src/specs/scoped-registry.browser.spec.ts',
  // real engines' click listener bookkeeping when a template component is dropped
  'src/specs/ui-view-template-teardown.browser.spec.ts',
  // a removed page coming back, whose views happy-dom connects child-first
  'src/specs/detached-relative-sref.browser.spec.ts',
  // a forced collection in real engines, whose DOM decides what a removed page still holds
  'src/specs/removed-link-retention.browser.spec.ts',
  // the same, for a request that waits under a `ContextRoot`
  'src/specs/waiting-request.browser.spec.ts',
  // elements in the page before the entry defines them, upgraded in place
  'src/specs/late-router.browser.spec.ts',
  'src/specs/late-router-register.browser.spec.ts',
  'src/specs/late-router-view.browser.spec.ts',
  'src/specs/late-router-view-runtime.browser.spec.ts',
  'src/specs/register-default-router.browser.spec.ts',
  // lit-ui-router/runtime against real engines
  'src/specs/runtime.spec.ts',
  'src/specs/runtime-placeholder.spec.ts',
  'src/specs/runtime-lifecycle.browser.spec.ts',
];

// Plain node under the @lit-labs/ssr DOM shim; happy-dom would mask the shim's gaps.
const nodeOnlySpecs = [
  'src/specs/context-ssr.spec.ts',
  'src/specs/context-ssr-view.spec.ts',
  'src/specs/runtime-bundle.spec.ts',
  'src/specs/sref-ssr.spec.ts',
  'src/specs/ssr-emit.spec.ts',
  'src/specs/transition-controller-ssr.spec.ts',
  'src/specs/view-development.spec.ts',
];

// Key caches by the API port so the concurrently running `test` and
// `test:coverage` turbo tasks never share a Vite dep-optimizer dir.
const cacheKey = process.env.VITEST_BROWSER_API_PORT ?? 'default';

// VITE_EXPECT_LIT_MAJOR=2 (test:lit2-compat) resolves every lit import —
// root and subpath — to the lit-2 alias devDep. Declared once at the root:
// since vitest 5 inline projects inherit the declaring config unless they
// opt out with `extends: false`. The VITE_ prefix carries the same variable
// into import.meta.env everywhere (browser included), where vitest.setup.ts
// asserts the swap
const lit2Compat = process.env.VITE_EXPECT_LIT_MAJOR === '2';

const litAlias = lit2Compat
  ? [
      { find: /^lit$/, replacement: 'lit-2' },
      { find: /^lit\/(.+)$/, replacement: 'lit-2/$1' },
    ]
  : [];

export default defineConfig({
  cacheDir: `node_modules/.vite-${cacheKey}`,
  resolve: { alias: litAlias },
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
      reporter: ['text', 'json', 'lcov', 'html'],
      reportsDirectory: './coverage',
      exclude: ['src/specs/**'],
    },
    projects: [
      {
        cacheDir: `node_modules/.vite-${cacheKey}-happy-dom`,
        test: {
          name: 'happy-dom',
          globals: true,
          environment: 'happy-dom',
          setupFiles: ['./vitest.setup.ts'],
          include: allSpecs,
          exclude: [
            ...configDefaults.exclude,
            ...browserOnlySpecs,
            ...nodeOnlySpecs,
          ],
          // Per-file isolation is required: register*.spec.ts assert about
          // custom-elements registry state (element not yet defined,
          // duplicate-definition guard), which a shared registry breaks.
          isolate: true,
        },
      },
      {
        cacheDir: `node_modules/.vite-${cacheKey}-node`,
        test: {
          name: 'node',
          globals: true,
          environment: 'node',
          setupFiles: ['./vitest.setup.node.ts'],
          include: nodeOnlySpecs,
        },
      },
      {
        cacheDir: `node_modules/.vite-${cacheKey}-browser`,
        // Imported by one spec at run time; a dependency found only then would make Vite reload the test.
        optimizeDeps: {
          include: ['@lit-labs/ssr-client/lit-element-hydrate-support.js'],
        },
        test: {
          name: 'browser',
          globals: true,
          setupFiles: ['./vitest.setup.ts', './vitest.setup.browser.ts'],
          include: browserOnlySpecs,
          api: process.env.VITEST_BROWSER_API_PORT
            ? { port: Number(process.env.VITEST_BROWSER_API_PORT) }
            : undefined,
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({}),
            commands: { requestGC },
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
