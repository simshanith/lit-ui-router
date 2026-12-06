import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';
import { GithubActionsReporter } from 'vitest/node';
import packageJson from './package.json' with { type: 'json' };

// Two lanes: the server half runs in plain node under the @lit-labs/ssr DOM
// shim, where a prerender actually runs and happy-dom would mask the shim's
// gaps; the client half needs a document to parse markup into and hydrate.

const source = (path: string): string =>
  fileURLToPath(new URL(path, import.meta.url));

// Specs that need a browser-shaped document rather than the SSR DOM shim.
const clientSpecs = [
  'src/specs/client.spec.ts',
  'src/specs/light-dom.spec.ts',
  'src/specs/register.spec.ts',
  'src/specs/relative-sref.spec.ts',
  'src/specs/sref-boot-elsewhere.spec.ts',
  'src/specs/resolve-payload.spec.ts',
  'src/specs/served-view.spec.ts',
  'src/specs/testing.spec.ts',
  'src/specs/trace.spec.ts',
];

// One more client lane, with its own setup: lit's hydrate support has to be imported before `lit`, which the shared client setup already imports. A routed class renders into a shadow root, so its specs need that support too.
const coexistSpecs = [
  'src/specs/client-coexist.spec.ts',
  'src/specs/light-dom-coexist.spec.ts',
  'src/specs/class-view.spec.ts',
  'src/specs/shadow-shell.spec.ts',
];

// Specs that reach `ui-router-server/vite`, which resolves into dist: the one lane that needs a prior build. No shim and no document in the test's own realm.
const viteSpecs = [
  'src/specs/define-prerender.spec.ts',
  'src/specs/vite-build.spec.ts',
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

export default defineConfig({
  cacheDir: `node_modules/.vite-${cacheKey}`,
  resolve: { alias: [devGate, ...peerAliases] },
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
      {
        cacheDir: `node_modules/.vite-${cacheKey}-node`,
        test: {
          name: 'node',
          globals: true,
          environment: 'node',
          setupFiles: ['./vitest.setup.ts'],
          include: ['src/specs/**/*.spec.ts'],
          exclude: [
            ...configDefaults.exclude,
            ...clientSpecs,
            ...coexistSpecs,
            ...viteSpecs,
          ],
          isolate: true,
        },
      },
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
        test: {
          name: 'vite',
          environment: 'node',
          include: viteSpecs,
          isolate: true,
          testTimeout: 30_000,
        },
      },
      {
        cacheDir: `node_modules/.vite-${cacheKey}-happy-dom`,
        test: {
          name: 'happy-dom',
          globals: true,
          environment: 'happy-dom',
          setupFiles: ['./vitest.setup.client.ts'],
          include: clientSpecs,
          isolate: true,
        },
      },
      {
        cacheDir: `node_modules/.vite-${cacheKey}-coexist`,
        test: {
          name: 'coexist',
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
          setupFiles: ['./vitest.setup.coexist.ts'],
          include: coexistSpecs,
          isolate: true,
        },
      },
    ],
  },
});
