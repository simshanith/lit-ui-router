// What the prerender script gets from a Vite build environment that the module runner does not give it. Real builds of fixtures/vite-prerender-build.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { getByText } from '@testing-library/dom';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';
import { build, createBuilder, mergeConfig, version } from 'vite';
import type { InlineConfig, Plugin } from 'vite';

import { serverRouterPlugin } from '../src/vite.ts';
import type { PrerenderOptions } from '../src/vite.ts';
import { rowsConfig } from './fixtures/vite-prerender-build/plugins.ts';
import type { HookLog } from './fixtures/vite-prerender-build/plugins.ts';
import { mounts } from './fixtures/vite-prerender/src/routes.ts';
import { createServerRouter } from './server-router.ts';

// The plugin's own switch between its two loaders: test scaffolding, not an option. This file is its own process.
process.env.UI_ROUTER_SERVER_PRERENDER_LOADER = 'build';

const execNode = promisify(execFile);

const root = path.join(import.meta.dirname, 'fixtures/vite-prerender-build');

const ENVIRONMENT = 'ui_router_server_prerender';

const tempDir = async (t?: TestContext) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ui-router-server-build-'));
  t?.after(() => rm(dir, { recursive: true, force: true }));

  return dir;
};

/** The text after `name: ` in the one `<p>` that starts with it. */
const row = (page: string, name: string): string => {
  const prefix = `${name}: `;

  const paragraph = getByText(
    parseHtml(page).body,
    (text) => text.startsWith(prefix),
    { selector: 'p' },
  );

  return (paragraph.textContent ?? '').slice(prefix.length);
};

const exists = (file: string): Promise<boolean> =>
  access(file).then(
    () => true,
    () => false,
  );

// Every directory a build in this process bundled the script into.
const bundleDirs: string[] = [];

const bundleDirLog: Plugin = {
  name: 'fixture-bundle-dir-log',
  buildStart() {
    const { root: configRoot, build } = this.environment.config;
    const dir = path.resolve(configRoot, build.outDir);

    if (path.basename(path.dirname(dir)) === '.ui-router-server')
      bundleDirs.push(dir);
  },
};

// The directory's parent is shared with builds in other processes, so only this process's own are checked.
const assertBundlesRemoved = async (): Promise<void> => {
  assert.notEqual(bundleDirs.length, 0);

  for (const dir of bundleDirs) assert.equal(await exists(dir), false);
};

const config = (
  outDir: string,
  hooks: HookLog = [],
  prerender: Partial<PrerenderOptions> = {},
): InlineConfig =>
  mergeConfig(rowsConfig(hooks), {
    root,
    configFile: false,
    logLevel: 'silent',
    build: { outDir, emptyOutDir: true },
    plugins: [
      bundleDirLog,
      serverRouterPlugin(createServerRouter({ mounts }), {
        prerender: { entry: './src/prerender.ts', ...prerender },
      }),
    ],
  });

const home = (outDir: string): Promise<string> =>
  readFile(path.join(outDir, 'index.html'), 'utf8');

// What `transform` sees for a module of the script: a build, not a dev server inside one.
const STAMP = `${ENVIRONMENT} build build ssr true watch false`;

describe('serverRouterPlugin prerender, in a Vite build environment', () => {
  const hooks: HookLog = [];
  let outDir = '';
  let page = '';

  before(async () => {
    outDir = await tempDir();
    await build(config(outDir, hooks));
    page = await home(outDir);
  });

  after(() => rm(outDir, { recursive: true, force: true }));

  it('gives a transform hook a server build to look at', () => {
    assert.equal(row(page, 'transform'), STAMP);
  });

  it("runs a server-only plugin's lifecycle hooks around the script's build", () => {
    assert.equal(row(page, 'lifecycle'), 'started true');
    assert.deepEqual(hooks, [
      `buildStart ${ENVIRONMENT}`,
      `closeBundle ${ENVIRONMENT}`,
    ]);
  });

  it('loads a stylesheet, as a side effect and with ?inline', () => {
    assert.equal(row(page, 'css inline'), '.inline{color:teal}');
  });

  it("loads a CommonJS module of the app's own", () => {
    assert.equal(row(page, 'cjs'), 'from/cjs');
  });

  it('gives an imported asset the URL the client build wrote it at', async () => {
    const url = row(page, 'asset');

    assert.match(url, /^\/assets\/logo-.+\.svg$/);
    assert.ok(await exists(path.join(outDir, url)));
  });

  // The first cut: `build.emitAssets` stays off, so such an asset needs a client import to have a file.
  it('gives an asset only the script imports a URL, and writes no file for it', async () => {
    const url = row(page, 'asset of the script alone');

    assert.match(url, /^\/assets\/server-only-.+\.svg$/);
    assert.ok(!(await exists(path.join(outDir, url))));
  });

  it('runs a plugin configured under build.rollupOptions', () => {
    assert.equal(
      row(page, 'rollupOptions plugin'),
      'build.rollupOptions.plugins',
    );
  });

  it("applies define, and the build's mode and base", () => {
    assert.equal(row(page, 'define'), 'from define');
    assert.equal(row(page, 'env'), 'production / ssr true');
  });

  it('writes the bundle outside the site, and removes it', async () => {
    await assertBundlesRemoved();
    assert.deepEqual(
      (await readdir(outDir, { recursive: true })).filter((file) =>
        /\.(?:mjs|map)$/.test(file),
      ),
      [],
    );
  });
});

describe('serverRouterPlugin prerender, in a Vite build environment, by entry point', () => {
  // One `buildStart` for the script's environment: it is built once, whoever builds it.
  const builtOnce = (hooks: HookLog) =>
    assert.deepEqual(
      hooks.filter((hook) => hook === `buildStart ${ENVIRONMENT}`),
      [`buildStart ${ENVIRONMENT}`],
    );

  // `build()` sets up the client environment alone, whatever `builder` says.
  it('prerenders from build() when the config sets builder', async (t) => {
    const outDir = await tempDir(t);
    const hooks: HookLog = [];

    await build({ ...config(outDir, hooks), builder: {} });

    assert.equal(row(await home(outDir), 'transform'), STAMP);
    builtOnce(hooks);
  });

  // `createBuilder()` sets every environment up, with or without `builder`.
  it('prerenders from createBuilder().buildApp() when the config sets no builder', async (t) => {
    const outDir = await tempDir(t);
    const hooks: HookLog = [];

    await (await createBuilder(config(outDir, hooks))).buildApp();

    assert.equal(row(await home(outDir), 'transform'), STAMP);
    builtOnce(hooks);
  });

  // Vite builds every environment itself only while no hook has built one.
  it('builds every environment of an app build once, the ssr environment too', async (t) => {
    const [outDir, ssrOutDir] = await Promise.all([tempDir(t), tempDir(t)]);
    const hooks: HookLog = [];

    const builder = await createBuilder({
      ...config(outDir, hooks),
      builder: {},
      environments: {
        ssr: {
          build: {
            outDir: ssrOutDir,
            emptyOutDir: true,
            ssr: path.join(root, 'src/stamped.ts'),
          },
        },
      },
    });

    await builder.buildApp();

    assert.equal(row(await home(outDir), 'transform'), STAMP);
    assert.deepEqual(hooks, [
      'buildStart ssr',
      'closeBundle ssr',
      `buildStart ${ENVIRONMENT}`,
      `closeBundle ${ENVIRONMENT}`,
    ]);
    assert.deepEqual(await readdir(ssrOutDir), ['stamped.js']);
  });

  const vite = fileURLToPath(
    import.meta.resolve('vite/package.json').replace(/package\.json$/, 'bin/'),
  );

  // Under test:vite7-compat the child needs the same hook, so the plugin's own `vite` import is Vite 7 too.
  const compat = version.startsWith('7.')
    ? ['--import', path.join(import.meta.dirname, 'vite7-compat.ts')]
    : [];

  for (const args of [[], ['--app']])
    it(`prerenders from \`${['vite build', ...args].join(' ')}\``, async (t) => {
      const outDir = await tempDir(t);

      await execNode(
        process.execPath,
        [
          ...compat,
          path.join(vite, 'vite.js'),
          'build',
          ...args,
          '--outDir',
          outDir,
          '--emptyOutDir',
          '--logLevel',
          'silent',
        ],
        { cwd: root },
      );

      assert.equal(row(await home(outDir), 'transform'), STAMP);
    });
});

describe('serverRouterPlugin prerender, in a Vite build environment, configured by the user', () => {
  it("builds the script in the environment the option names, with the config's settings for it", async (t) => {
    const outDir = await tempDir(t);
    const hooks: HookLog = [];

    await build({
      ...config(outDir, hooks, { environment: 'docs_prerender' }),
      environments: {
        docs_prerender: {
          define: { __ROWS_DEFINE__: JSON.stringify('from the environment') },
        },
      },
    });

    const page = await home(outDir);

    assert.equal(row(page, 'define'), 'from the environment');
    assert.equal(
      row(page, 'transform'),
      STAMP.replace(ENVIRONMENT, 'docs_prerender'),
    );
    assert.deepEqual(hooks, [
      'buildStart docs_prerender',
      'closeBundle docs_prerender',
    ]);
  });

  /** The chunk and asset names the script's environment generated. */
  const serverOutput = (names: string[]): Plugin => ({
    name: 'fixture-server-output',
    generateBundle(_options, bundle) {
      if (this.environment.config.consumer === 'server')
        names.push(...Object.keys(bundle));
    },
  });

  // Vite merges a top-level `input` object into each environment's.
  it("keeps the client's entries out of the script's build", async (t) => {
    const outDir = await tempDir(t);
    const names: string[] = [];

    await build(
      mergeConfig(config(outDir), {
        build: {
          rollupOptions: { input: { main: path.join(root, 'index.html') } },
        },
        plugins: [serverOutput(names)],
      }),
    );

    assert.deepEqual(names.sort(), ['entry.mjs', 'entry.mjs.map']);
  });

  it("lets the config's settings for the environment win over the plugin's defaults", async (t) => {
    const outDir = await tempDir(t);
    const names: string[] = [];

    await build(
      mergeConfig(config(outDir), {
        environments: { [ENVIRONMENT]: { build: { sourcemap: false } } },
        plugins: [serverOutput(names)],
      }),
    );

    assert.deepEqual(names, ['entry.mjs']);
  });
});

describe('serverRouterPlugin prerender, in a Vite build environment, when the script throws', () => {
  it("points the error's stack at the line and column of the source", async (t) => {
    const outDir = await tempDir(t);

    await assert.rejects(
      build(config(outDir, [], { entry: './src/prerender-throws.ts' })),
      (error: Error) => {
        assert.equal(
          error.message,
          'serverRouterPlugin: prerender failed: thrown while prerendering',
        );
        assert.ok(error.cause instanceof Error);
        // src/throws.ts, where `throw` is at line 3, column 9.
        assert.match(
          error.cause.stack ?? '',
          /vite-prerender-build\/src\/throws\.ts:3:9\)/,
        );

        return true;
      },
    );

    await assertBundlesRemoved();
  });
});
