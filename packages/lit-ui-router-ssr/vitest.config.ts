import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { playwright } from '@vitest/browser-playwright';
import { configDefaults, defineConfig } from 'vitest/config';
import type { TestProjectInlineConfiguration } from 'vitest/config';
import { GithubActionsReporter } from 'vitest/node';
import type { BrowserCommand } from 'vitest/node';
import packageJson from './package.json' with { type: 'json' };
import type { RenderSsrData } from './vitest.render-ssr.ts';

// Two lanes: the server half runs in plain node under the @lit-labs/ssr DOM
// shim, where a prerender actually runs and happy-dom would mask the shim's
// gaps; the client half needs a document to parse markup into and hydrate.

const source = (path: string): string =>
  fileURLToPath(new URL(path, import.meta.url));

// Specs that need a browser-shaped document rather than the SSR DOM shim.
const clientSpecs = [
  'src/specs/bare-runtime-client.spec.ts',
  'src/specs/client.spec.ts',
  'src/specs/light-dom.spec.ts',
  'src/specs/register.spec.ts',
  'src/specs/relative-sref.spec.ts',
  'src/specs/resolve-payload.spec.ts',
  'src/specs/served-view.spec.ts',
  'src/specs/sref-boot-elsewhere.spec.ts',
  'src/specs/testing.spec.ts',
  'src/specs/trace.spec.ts',
  'src/specs/trace-absent.spec.ts',
  'src/specs/ui-view-served-slot.spec.ts',
];

// One more client lane, with its own setup: lit's hydrate support has to be imported before `lit`, which the shared client setup already imports. A routed class renders into a shadow root, so its specs need that support too.
const coexistSpecs = [
  'src/specs/client-coexist.spec.ts',
  'src/specs/light-dom-coexist.spec.ts',
  'src/specs/class-view.spec.ts',
  'src/specs/shadow-shell.spec.ts',
];

// Specs that reach `ui-router-server/vite`, which resolves into dist, as `ui-router-runtime` does in the node and happy-dom lanes, or this package's own dist: all of these need a prior build. No shim and no document in the test's own realm.
const viteSpecs = [
  'src/specs/define-prerender.spec.ts',
  'src/specs/development-build.spec.ts',
  'src/specs/hook-forms.spec.ts',
  'src/specs/runs-without-core.spec.ts',
  'src/specs/vite-build.spec.ts',
];

// The server render in node, the hydrate in a real engine: the parser's declarative shadow roots and connect order, which happy-dom gets wrong.
const browserOnlySpecs = [
  'src/specs/early-subscribers.browser.spec.ts',
  'src/specs/hydrate.browser.spec.ts',
  'src/specs/register-upgrade.browser.spec.ts',
];

// Specs that must also hold against the published build of `@lit-labs/ssr-client`.
const prodSpecs = ['src/specs/render-light-flag.spec.ts'];

// Workspace peers resolve to source so tests need no prior build; regex finds, since a string `find` would rewrite the subpath specifiers too.
const peerAliases = [
  {
    find: /^lit-ui-router$/,
    replacement: source('../lit-ui-router/src/index.ts'),
  },
  {
    find: /^lit-ui-router\/pure$/,
    replacement: source('../lit-ui-router/src/pure.ts'),
  },
  {
    find: /^lit-ui-router\/view$/,
    replacement: source('../lit-ui-router/src/view.ts'),
  },
  {
    find: /^lit-ui-router\/register$/,
    replacement: source('../lit-ui-router/src/register.ts'),
  },
  {
    find: /^lit-ui-router\/ui-router\.register$/,
    replacement: source('../lit-ui-router/src/ui-router.register.ts'),
  },
  {
    find: /^lit-ui-router\/context$/,
    replacement: source('../lit-ui-router/src/context.ts'),
  },
  {
    find: /^ui-router-server$/,
    replacement: source('../ui-router-server/src/index.ts'),
  },
  {
    find: /^ui-router-server\/location$/,
    replacement: source('../ui-router-server/src/location.ts'),
  },
  {
    find: /^ui-router-server\/prerender$/,
    replacement: source('../ui-router-server/src/prerender.ts'),
  },
  {
    find: /^ui-router-server\/ssr$/,
    replacement: source('../ui-router-server/src/ssr.ts'),
  },
  {
    find: /^ui-router-server\/ssr\/client$/,
    replacement: source('../ui-router-server/src/ssr-client.ts'),
  },
];

// The runtime lanes run a core spec unedited: what builds its router resolves to ui-router-runtime, ahead of the peers above.
const runtimeAliases = [
  {
    find: /^@uirouter\/core$/,
    replacement: source('./src/specs/on-runtime/core.ts'),
  },
  {
    find: /^lit-ui-router$/,
    replacement: source('./src/specs/on-runtime/lit-ui-router.ts'),
  },
  {
    find: /^lit-ui-router\/pure$/,
    replacement: source('./src/specs/on-runtime/lit-ui-router-pure.ts'),
  },
  {
    find: /^lit-ui-router\/ui-router\.register$/,
    replacement: source('./src/specs/on-runtime/ui-router.register.ts'),
  },
  {
    find: /^ui-router-server\/location$/,
    replacement: source('../ui-router-server/src/location-runtime.ts'),
  },
  ...peerAliases,
];

// Specs of what only core has: a router wired by hand, its trace singleton's categories and `stringify`, its `lit-ui-router/register`, and a `ui-router-server/vite` build. A spec that builds its runtime router itself runs once too.
const coreOnlySpecs = [
  'src/specs/bare-runtime-client.spec.ts',
  'src/specs/bare-runtime.spec.ts',
  'src/specs/hand-wired-core.spec.ts',
  'src/specs/register.spec.ts',
  'src/specs/signature.spec.ts',
  'src/specs/stringify.spec.ts',
  'src/specs/trace.spec.ts',
  'src/specs/trace-absent.spec.ts',
  'src/specs/trace-categories.spec.ts',
];

// package.json#imports maps #dev-gate into dist/; specs read the node source, which vi.stubEnv drives.
const devGate = {
  find: /^#dev-gate$/,
  replacement: source('./src/dev-gate.node.ts'),
};

// Vitest resolves the `development` condition, so the published build is reached by path.
const renderLightProd = {
  find: /^@lit-labs\/ssr-client\/directives\/render-light\.js$/,
  replacement: source(
    './node_modules/@lit-labs/ssr-client/directives/render-light.js',
  ),
};

const cacheKey = process.env.VITEST_BROWSER_API_PORT ?? 'default';

// `@lit-labs/ssr` renders only in node, so the browser lane asks the vitest process for its documents.
const renderSsrWith =
  (
    aliases: typeof peerAliases,
  ): BrowserCommand<
    [paths: readonly string[], app: string],
    Record<string, string>
  > =>
  (_context, paths, app) =>
    new Promise<Record<string, string>>((resolve, reject) => {
      const workerData: RenderSsrData = {
        entry: source(`./src/specs/${app}-server.ts`),
        alias: [devGate, ...aliases],
        version: packageJson.version,
        paths,
      };

      const worker = new Worker(source('./vitest.render-ssr.ts'), {
        workerData,
      });

      worker.once('message', (rendered: Record<string, string>) => {
        resolve(rendered);
        void worker.terminate();
      });
      worker.once('error', reject);
    });

declare module 'vitest' {
  interface ProvidedContext {
    router: 'core' | 'runtime';
  }
}

/** One router package's lanes. */
interface RouterLanes {
  /** Appended to each project's name. */
  suffix: '' | '-runtime';
  aliases: typeof peerAliases;
  /** Read with `inject` by a spec that skips a case on one router. */
  provide: { router: 'core' | 'runtime' };
  /** Runs after each lane's own setup. */
  setupFiles: string[];
  /** Specs these lanes leave out. */
  exclude: string[];
  browsers: { name: string; browser: 'chromium' | 'firefox' | 'webkit' }[];
}

// Every spec runs on core, and again on ui-router-runtime unless it is one of `coreOnlySpecs`.
const lanes: RouterLanes[] = [
  {
    suffix: '',
    aliases: peerAliases,
    provide: { router: 'core' },
    setupFiles: [],
    exclude: [],
    browsers: [
      { name: 'chrome', browser: 'chromium' },
      { name: 'firefox', browser: 'firefox' },
      { name: 'safari', browser: 'webkit' },
    ],
  },
  {
    suffix: '-runtime',
    aliases: runtimeAliases,
    provide: { router: 'runtime' },
    setupFiles: ['./vitest.setup.runtime.ts'],
    exclude: coreOnlySpecs,
    browsers: [{ name: 'chrome-runtime', browser: 'chromium' }],
  },
];

const routerProjects = ({
  suffix,
  aliases,
  provide,
  setupFiles,
  exclude,
  browsers,
}: RouterLanes): TestProjectInlineConfiguration[] => [
  {
    cacheDir: `node_modules/.vite-${cacheKey}-node${suffix}`,
    resolve: { alias: [devGate, ...aliases] },
    test: {
      name: `node${suffix}`,
      provide,
      globals: true,
      environment: 'node',
      setupFiles: ['./vitest.setup.ts', ...setupFiles],
      include: ['src/specs/**/*.spec.ts'],
      exclude: [
        ...configDefaults.exclude,
        ...clientSpecs,
        ...coexistSpecs,
        ...viteSpecs,
        ...browserOnlySpecs,
        ...exclude,
      ],
      isolate: true,
    },
  },
  {
    cacheDir: `node_modules/.vite-${cacheKey}-happy-dom${suffix}`,
    resolve: { alias: [devGate, ...aliases] },
    test: {
      name: `happy-dom${suffix}`,
      provide,
      globals: true,
      environment: 'happy-dom',
      setupFiles: ['./vitest.setup.client.ts', ...setupFiles],
      include: clientSpecs,
      exclude: [...configDefaults.exclude, ...exclude],
      isolate: true,
    },
  },
  {
    cacheDir: `node_modules/.vite-${cacheKey}-coexist${suffix}`,
    resolve: { alias: [devGate, ...aliases] },
    test: {
      name: `coexist${suffix}`,
      provide,
      globals: true,
      environment: 'happy-dom',
      // Inlined, so this lane's `lit` is the one the setup file patched: an externalized copy would leave the support on a second instance.
      server: {
        deps: {
          inline: [
            'lit',
            'lit-element',
            'lit-html',
            '@lit/reactive-element',
            '@lit-labs/ssr-client',
          ],
        },
      },
      setupFiles: ['./vitest.setup.coexist.ts', ...setupFiles],
      include: coexistSpecs,
      isolate: true,
    },
  },
  {
    cacheDir: `node_modules/.vite-${cacheKey}-browser${suffix}`,
    resolve: { alias: [devGate, ...aliases] },
    // Loaded by url into a frame, so named here: a dependency vite meets mid-page reloads the page.
    optimizeDeps: { entries: ['src/specs/early-subscribers/entry-*.ts'] },
    test: {
      name: `browser${suffix}`,
      provide,
      globals: true,
      setupFiles: ['./vitest.setup.browser.ts', ...setupFiles],
      include: browserOnlySpecs,
      // Each browser project runs a server of its own.
      api: process.env.VITEST_BROWSER_API_PORT
        ? {
            port:
              Number(process.env.VITEST_BROWSER_API_PORT) + (suffix ? 2 : 0),
          }
        : undefined,
      browser: {
        enabled: true,
        headless: true,
        provider: playwright({}),
        commands: { renderSsr: renderSsrWith(aliases) },
        instances: browsers.map((instance) => ({
          ...instance,
          headless: true,
        })),
      },
    },
  },
];

export default defineConfig({
  cacheDir: `node_modules/.vite-${cacheKey}`,
  test: {
    // What oxc-emit-js defines as `import.meta.env.PACKAGE_VERSION` in dist/.
    env: { PACKAGE_VERSION: packageJson.version },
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
    projects: [
      ...lanes.flatMap(routerProjects),
      {
        cacheDir: `node_modules/.vite-${cacheKey}-prod`,
        // The lane that reads the published build of `@lit-labs/ssr-client`, where the renderLight flag carries a minified name.
        resolve: { alias: [renderLightProd, devGate, ...peerAliases] },
        test: {
          name: 'prod-conditions',
          globals: true,
          environment: 'node',
          setupFiles: ['./vitest.setup.ts'],
          include: prodSpecs,
          isolate: true,
        },
      },
      {
        cacheDir: `node_modules/.vite-${cacheKey}-vite`,
        resolve: { alias: [devGate, ...peerAliases] },
        test: {
          name: 'vite',
          environment: 'node',
          include: viteSpecs,
          isolate: true,
          testTimeout: 30_000,
        },
      },
    ],
  },
});
