import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inspect, promisify } from 'node:util';

import { getByText } from '@testing-library/dom';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';
import { build, createBuilder, createLogger, preview } from 'vite';
import type {
  BuildOptions,
  Plugin,
  PluginOption,
  PreviewServer,
  Rollup,
  ViteBuilder,
} from 'vite';

import { serverRouterPlugin } from '../src/vite.ts';
import type { PrerenderLoader } from '../src/vite.ts';
import { LOG_LINES } from './fixtures/vite-prerender/src/prerender-logs.ts';
import { keyedMounts } from './fixtures/vite-prerender/src/routes-keyed.ts';
import { mounts } from './fixtures/vite-prerender/src/routes.ts';
import { createServerRouter } from './server-router.ts';

const execNode = promisify(execFile);

const root = path.join(import.meta.dirname, 'fixtures/vite-prerender');

/** The `<p>` whose whole text is `line`; throws unless there is exactly one. */
const paragraph = (page: string, line: string): HTMLElement =>
  getByText(parseHtml(page).body, line, { selector: 'p' });

const plugin = () =>
  serverRouterPlugin(createServerRouter({ mounts }), {
    prerender: { entry: './src/prerender.ts' },
  });

// A real `vite build` of the fixture, then `vite preview` over what it wrote.
describe('serverRouterPlugin prerender, end to end', () => {
  let outDir = '';
  let server: PreviewServer | undefined;

  before(async () => {
    outDir = await mkdtemp(path.join(tmpdir(), 'ui-router-server-vite-'));
    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      build: { outDir, emptyOutDir: true },
      plugins: [plugin()],
    });
  });

  after(async () => {
    await server?.close();
    await rm(outDir, { recursive: true, force: true });
  });

  it('writes the pages, the 404 document and _redirects into the outDir', async () => {
    const files = (await readdir(outDir, { recursive: true })).sort();
    assert.ok(files.includes('assets'));
    assert.deepEqual(
      files.filter((file) => !file.startsWith('assets')),
      ['404.html', '_redirects', 'about', 'about/index.html', 'index.html'],
    );

    const about = await readFile(path.join(outDir, 'about/index.html'), 'utf8');
    const line = paragraph(about, '/about 200');
    // the mount point and the module script have no role, so they're found by id and attribute
    const root = line.ownerDocument.querySelector('#root');
    assert.ok(root);
    assert.equal(root.childNodes.length, 1);
    assert.equal(root.firstChild, line);
    const script = line.ownerDocument.querySelector('script[src]');
    assert.ok(script);
    assert.equal(script.getAttribute('type'), 'module');
    assert.ok(script.hasAttribute('crossorigin'));
    assert.match(script.getAttribute('src') ?? '', /^\/assets\//);

    const notFound = await readFile(path.join(outDir, '404.html'), 'utf8');
    assert.ok(paragraph(notFound, '/__ui-router-server-probe__ 404'));

    assert.equal(
      await readFile(path.join(outDir, '_redirects'), 'utf8'),
      '/legacy /about 302\n/legacy/ /about 302\n',
    );
  });

  it('previews the emitted pages, with redirects still from the middleware', async () => {
    server = await preview({
      root,
      configFile: false,
      logLevel: 'silent',
      build: { outDir },
      preview: { host: '127.0.0.1', port: 0, open: false },
      plugins: [plugin()],
    });
    const origin = server.resolvedUrls?.local[0];
    assert.ok(origin);

    const page = (url: string) =>
      fetch(new URL(url, origin), {
        headers: { accept: 'text/html' },
        redirect: 'manual',
      });

    const about = await page('/about');
    assert.equal(about.status, 200);
    assert.ok(paragraph(await about.text(), '/about 200'));

    const missing = await page('/nowhere');
    assert.equal(missing.status, 404);
    assert.ok(
      paragraph(await missing.text(), '/__ui-router-server-probe__ 404'),
    );

    const legacy = await page('/legacy');
    assert.equal(legacy.status, 302);
    assert.equal(legacy.headers.get('location'), '/about');
  });
});

// The same fixture built and previewed under `--base=/solar/`.
describe('serverRouterPlugin prerender under a base, end to end', () => {
  const base = '/solar/';
  let outDir = '';
  let server: PreviewServer | undefined;

  before(async () => {
    outDir = await mkdtemp(path.join(tmpdir(), 'ui-router-server-vite-base-'));
    await build({
      root,
      base,
      configFile: false,
      logLevel: 'silent',
      build: { outDir, emptyOutDir: true },
      plugins: [plugin()],
    });
  });

  after(async () => {
    await server?.close();
    await rm(outDir, { recursive: true, force: true });
  });

  it('writes the pages where they were, and the base into _redirects', async () => {
    const about = await readFile(path.join(outDir, 'about/index.html'), 'utf8');

    const script = paragraph(about, '/about 200').ownerDocument.querySelector(
      'script[src]',
    );

    assert.match(script?.getAttribute('src') ?? '', /^\/solar\/assets\//);
    assert.equal(
      await readFile(path.join(outDir, '_redirects'), 'utf8'),
      '/solar/legacy /solar/about 302\n/solar/legacy/ /solar/about 302\n',
    );
  });

  it('previews the pages and redirects under the base', async () => {
    server = await preview({
      root,
      base,
      configFile: false,
      logLevel: 'silent',
      build: { outDir },
      preview: { host: '127.0.0.1', port: 0, open: false },
      plugins: [plugin()],
    });
    const origin = server.resolvedUrls?.local[0];
    assert.ok(origin);

    const page = (url: string) =>
      fetch(new URL(url, origin), {
        headers: { accept: 'text/html' },
        redirect: 'manual',
      });

    const home = await page('/solar/');
    assert.equal(home.status, 200);
    assert.ok(paragraph(await home.text(), '/ 200'));

    const about = await page('/solar/about');
    assert.equal(about.status, 200);
    assert.ok(paragraph(await about.text(), '/about 200'));

    const missing = await page('/solar/nowhere');
    assert.equal(missing.status, 404);
    assert.ok(
      paragraph(await missing.text(), '/__ui-router-server-probe__ 404'),
    );

    const legacy = await page('/solar/legacy');
    assert.equal(legacy.status, 302);
    assert.equal(legacy.headers.get('location'), '/solar/about');

    const outside = await page('/legacy');
    assert.equal(outside.status, 404);
    assert.equal(outside.headers.get('location'), null);
  });
});

// Every file under dir, keyed by its path relative to dir.
const tree = async (dir: string): Promise<Map<string, string>> => {
  const files = await readdir(dir, { recursive: true, withFileTypes: true });

  const entries = await Promise.all(
    files
      .filter((file) => file.isFile())
      .map(async (file) => {
        const full = path.join(file.parentPath, file.name);

        return [
          path.relative(dir, full),
          await readFile(full, 'utf8'),
        ] as const;
      }),
  );

  return new Map(entries.sort(([a], [b]) => a.localeCompare(b)));
};

// The answers a preview gives, request by request.
const answers = async (server: PreviewServer, urls: string[]) => {
  const origin = server.resolvedUrls?.local[0];
  assert.ok(origin);

  return Promise.all(
    urls.map(async (url) => {
      const res = await fetch(new URL(url, origin), {
        headers: { accept: 'text/html' },
        redirect: 'manual',
      });

      return {
        url,
        status: res.status,
        location: res.headers.get('location'),
        body: await res.text(),
      };
    }),
  );
};

// The relative table under Vite's `base`, and the table keyed by the base under `createServerRouter({ base })`.
describe('serverRouterPlugin under a base, keyed or relative', () => {
  const base = '/app/';

  const urls = [
    '/app/',
    '/app/about',
    '/app/legacy',
    '/app/nowhere',
    '/legacy',
  ];

  const servers: PreviewServer[] = [];
  const dirs: string[] = [];

  const relative = () =>
    serverRouterPlugin(createServerRouter({ mounts }), {
      prerender: './src/prerender-relative.ts',
    });

  const keyed = () =>
    serverRouterPlugin(createServerRouter({ base, mounts: keyedMounts }), {
      prerender: './src/prerender-keyed.ts',
    });

  // The keyed table again, its paths listed base-free under an explicit pathsIncludeBase: false.
  const keyedBaseFree = () =>
    serverRouterPlugin(createServerRouter({ base, mounts: keyedMounts }), {
      prerender: './src/prerender-keyed-base-free.ts',
    });

  const buildWith = async (
    plugin: ReturnType<typeof serverRouterPlugin>,
    viteBase?: string,
  ) => {
    const outDir = await mkdtemp(path.join(tmpdir(), 'ui-router-server-base-'));
    dirs.push(outDir);
    await build({
      root,
      base: viteBase,
      configFile: false,
      logLevel: 'silent',
      build: { outDir, emptyOutDir: true },
      plugins: [plugin],
    });

    return outDir;
  };

  const previewWith = async (
    plugin: ReturnType<typeof serverRouterPlugin>,
    outDir: string,
    viteBase?: string,
  ) => {
    const server = await preview({
      root,
      base: viteBase,
      configFile: false,
      logLevel: 'silent',
      build: { outDir },
      preview: { host: '127.0.0.1', port: 0, open: false },
      plugins: [plugin],
    });

    servers.push(server);

    return server;
  };

  after(async () => {
    await Promise.all(servers.map((server) => server.close()));
    await Promise.all(
      dirs.map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });

  it('builds the same dist and previews the same answers', async () => {
    const [relativeDir, keyedDir, keyedBaseFreeDir] = await Promise.all([
      buildWith(relative(), base),
      buildWith(keyed()),
      buildWith(keyedBaseFree()),
    ]);

    const [relativeTree, keyedTree, keyedBaseFreeTree] = await Promise.all([
      tree(relativeDir),
      tree(keyedDir),
      tree(keyedBaseFreeDir),
    ]);

    assert.deepEqual(keyedTree, relativeTree);
    assert.deepEqual(keyedBaseFreeTree, relativeTree);
    assert.equal(
      relativeTree.get('_redirects'),
      '/app/legacy /app/about 302\n/app/legacy/ /app/about 302\n',
    );
    assert.ok(relativeTree.has('legacy/index.html'));
    assert.ok(relativeTree.has('404.html'));

    const relativeAnswers = await answers(
      await previewWith(relative(), relativeDir, base),
      urls,
    );

    const keyedAnswers = await answers(
      await previewWith(keyed(), keyedDir),
      urls,
    );

    assert.deepEqual(keyedAnswers, relativeAnswers);
    assert.deepEqual(
      relativeAnswers.map(({ url, status, location }) => [
        url,
        status,
        location,
      ]),
      [
        ['/app/', 200, null],
        ['/app/about', 200, null],
        ['/app/legacy', 302, '/app/about'],
        ['/app/nowhere', 404, null],
        ['/legacy', 404, null],
      ],
    );
    assert.ok(paragraph(relativeAnswers[1]?.body ?? '', '/about 200'));
  });

  const undeclared = () =>
    serverRouterPlugin(createServerRouter({ mounts: keyedMounts }), {
      prerender: './src/prerender-relative.ts',
    });

  const carried =
    /mount '\/app' already carries base '\/app\/': declare createServerRouter\(\{ base: '\/app\/', mounts \}\), or key the mount '\/'/;

  it('fails a build and a preview whose table already carries an undeclared base', async () => {
    await assert.rejects(buildWith(undeclared(), base), carried);
    await assert.rejects(previewWith(undeclared(), tmpdir(), base), carried);
  });

  it("fails when Vite's base and the router's differ", async () => {
    await assert.rejects(
      buildWith(keyed(), '/other/'),
      /Vite's base '\/other\/' differs from the router's base '\/app\/'/,
    );
  });
});

const tempDir = async (t: TestContext) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ui-router-server-vite-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  return dir;
};

describe('serverRouterPlugin prerender, in a worker', () => {
  const buildElement = async (outDir: string) => {
    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      build: { outDir, emptyOutDir: true },
      plugins: [
        serverRouterPlugin(createServerRouter({ mounts }), {
          prerender: {
            entry: './src/prerender-element.ts',
            preload: ['./src/registry.ts'],
          },
        }),
      ],
    });

    return readFile(path.join(outDir, 'index.html'), 'utf8');
  };

  it('prerenders twice in one process, with nothing left in its globals', async (t) => {
    const [first, second] = [await tempDir(t), await tempDir(t)];

    assert.equal(
      await buildElement(first),
      '<fixture-element></fixture-element>',
    );
    assert.equal(
      await buildElement(second),
      '<fixture-element></fixture-element>',
    );
    assert.ok(!('fixtureRegistry' in globalThis));
  });

  it("preloads a package by its bare name, from the app's node_modules", async (t) => {
    const app = await tempDir(t);
    const shim = path.join(app, 'node_modules/fixture-shim');
    await mkdir(shim, { recursive: true });

    await Promise.all([
      writeFile(
        path.join(shim, 'package.json'),
        JSON.stringify({
          name: 'fixture-shim',
          type: 'module',
          exports: './shim.js',
        }),
      ),
      writeFile(
        path.join(shim, 'shim.js'),
        `globalThis.fixtureShim = 'from the package';`,
      ),
      writeFile(path.join(app, 'index.html'), '<div id="root"></div>'),
      writeFile(
        path.join(app, 'prerender.js'),
        `export default async ({ outDir, write }) => {
          await write(outDir + '/shim.txt', String(globalThis.fixtureShim));
          return { pages: [], rules: [], delegated: [], warnings: [] };
        };`,
      ),
    ]);

    await build({
      root: app,
      configFile: false,
      logLevel: 'silent',
      plugins: [
        serverRouterPlugin(createServerRouter({ mounts }), {
          prerender: { entry: './prerender.js', preload: ['fixture-shim'] },
        }),
      ],
    });

    assert.equal(
      await readFile(path.join(app, 'dist/shim.txt'), 'utf8'),
      'from the package',
    );
    assert.ok(!('fixtureShim' in globalThis));
  });

  it('prerenders under vitest, in a happy-dom environment', async () => {
    const vitest = fileURLToPath(
      import.meta
        .resolve('vitest/package.json')
        .replace(/package\.json$/, 'vitest.mjs'),
    );

    await execNode(
      process.execPath,
      [vitest, 'run', '--config', 'vitest.config.ts'],
      {
        cwd: root,
      },
    );
  });
});

describe('serverRouterPlugin prerender, per environment', () => {
  it("prerenders once, after the client environment's build under buildApp", async (t) => {
    const [outDir, ssrOutDir] = await Promise.all([tempDir(t), tempDir(t)]);

    const builder = await createBuilder({
      root,
      configFile: false,
      logLevel: 'silent',
      builder: {},
      environments: {
        client: { build: { outDir, emptyOutDir: true } },
        ssr: {
          build: {
            outDir: ssrOutDir,
            emptyOutDir: true,
            ssr: path.join(root, 'src/main.ts'),
          },
        },
      },
      plugins: [plugin()],
    });

    await builder.buildApp();

    const about = await readFile(path.join(outDir, 'about/index.html'), 'utf8');
    assert.ok(paragraph(about, '/about 200'));
    assert.ok(!(await readdir(ssrOutDir)).includes('_redirects'));
  });

  const buildUnder = async (
    t: TestContext,
    args: string[],
    env: Record<string, string> = {},
  ) => {
    const outDir = await tempDir(t);
    await execNode(
      process.execPath,
      [
        ...args,
        '--import',
        './test/import-meta-env.ts',
        '--import',
        path.join(root, 'capture-prerender.ts'),
        path.join(root, 'build-entry.ts'),
        outDir,
        './src/prerender-identity.ts',
      ],
      {
        cwd: path.join(import.meta.dirname, '..'),
        env: { ...process.env, ...env },
      },
    );

    return readFile(path.join(outDir, 'index.html'), 'utf8');
  };

  // This package's `node` export is its development build, so `production` is the condition that splits it.
  it("loads the entry's dependencies under the process's --conditions", async (t) => {
    assert.ok(
      paragraph(
        await buildUnder(t, ['--conditions', 'production']),
        'one copy: true',
      ),
    );
  });

  it('reads --conditions from NODE_OPTIONS too', async (t) => {
    assert.ok(
      paragraph(
        await buildUnder(t, [], { NODE_OPTIONS: '--conditions=production' }),
        'one copy: true',
      ),
    );
  });
});

describe("serverRouterPlugin prerender, the worker's output", () => {
  const expected = (stream: string) =>
    Array.from(
      { length: LOG_LINES },
      (_, line) => `${stream} line ${String(line)}`,
    );

  const buildLogs = async (t: TestContext, entry: string) =>
    execNode(
      process.execPath,
      [
        '--import',
        './test/import-meta-env.ts',
        path.join(root, 'build-entry.ts'),
        await tempDir(t),
        entry,
      ],
      { cwd: path.join(import.meta.dirname, '..') },
    );

  it('reaches the parent whole before the worker is terminated', async (t) => {
    const { stdout, stderr } = await buildLogs(t, './src/prerender-logs.ts');

    const lines = (stream: string, output: string) =>
      output.split('\n').filter((line) => line.startsWith(`${stream} line `));

    assert.deepEqual(lines('stdout', stdout), expected('stdout'));
    assert.deepEqual(lines('stderr', stderr), expected('stderr'));
  });

  it('reaches the parent whole when the entry throws', async (t) => {
    await assert.rejects(buildLogs(t, './src/prerender-logs-throw.ts'), {
      stdout: new RegExp(expected('stdout').join('\n')),
      stderr: new RegExp(expected('stderr').join('\n')),
    });
  });
});

describe('serverRouterPlugin prerender, with Vite plugins and config', () => {
  const virtualId = 'virtual:highlighted-code';
  const resolvedVirtualId = `\0${virtualId}`;
  const buildOnlyId = 'virtual:build-only';
  const resolvedBuildOnlyId = `\0${buildOnlyId}`;

  const createFixturePlugins = (label: string) => {
    let isBuild = false;
    let computed = '';
    const lifecycleCalls = { configResolved: 0, buildStart: 0, closeBundle: 0 };

    const highlightedPlugin: Plugin = {
      name: 'fixture-highlighted-code',
      configResolved(config) {
        lifecycleCalls.configResolved += 1;
        isBuild = config.command === 'build';
      },
      buildStart() {
        lifecycleCalls.buildStart += 1;
        computed = `code:${label}`;
      },
      resolveId(id) {
        if (id === virtualId) return resolvedVirtualId;

        return undefined;
      },
      load(id) {
        if (id === resolvedVirtualId)
          return `export const snippet = ${JSON.stringify(computed)}; export const isBuild = ${String(isBuild)};`;

        return undefined;
      },
      closeBundle() {
        lifecycleCalls.closeBundle += 1;
      },
    };

    const buildOnlyPlugin: Plugin = {
      name: 'fixture-build-only',
      apply: 'build',
      resolveId(id) {
        if (id === buildOnlyId) return resolvedBuildOnlyId;

        return undefined;
      },
      load(id) {
        if (id === resolvedBuildOnlyId)
          return `export const marker = 'from-build-only';`;

        return undefined;
      },
    };

    // Must NOT run during `vite build` prerender.
    const serveOnlyPlugin: Plugin = {
      name: 'fixture-serve-only',
      apply: 'serve',
      resolveId(id) {
        if (id === buildOnlyId) return resolvedBuildOnlyId;

        return undefined;
      },
      load(id) {
        if (id === resolvedBuildOnlyId)
          return `export const marker = 'wrong-serve-only';`;

        return undefined;
      },
    };

    const transformPlugin: Plugin = {
      name: 'fixture-transform',
      transform(code, id) {
        if (!id.endsWith('virtual-consumer.ts')) return undefined;

        return code.replace('__TRANSFORM_TOKEN__', 'from-transform');
      },
    };

    return {
      lifecycleCalls,
      plugins: [
        highlightedPlugin,
        buildOnlyPlugin,
        serveOnlyPlugin,
        transformPlugin,
      ],
    };
  };

  it('resolves virtual modules, stateful plugins, apply: build, transform, alias, and define without re-running lifecycle hooks', async (t) => {
    const outDir = await tempDir(t);
    const { lifecycleCalls, plugins } = createFixturePlugins('first');

    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      define: { __PRERENDER_DEFINE__: JSON.stringify('from-define') },
      resolve: {
        alias: { '@fixture-alias': path.join(root, 'src') },
      },
      build: { outDir, emptyOutDir: true },
      plugins: [
        ...plugins,
        serverRouterPlugin(createServerRouter({ mounts }), {
          prerender: './src/prerender-plugins.ts',
        }),
      ],
    });

    const html = await readFile(path.join(outDir, 'index.html'), 'utf8');

    assert.ok(
      paragraph(
        html,
        'code:first|build:true|from-build-only|from-alias|from-define|from-transform',
      ),
    );
    assert.deepEqual(lifecycleCalls, {
      configResolved: 1,
      buildStart: 1,
      closeBundle: 1,
    });
  });

  it('preserves worker isolation and closes cleanly across repeated builds with plugins', async (t) => {
    const [firstDir, secondDir] = await Promise.all([tempDir(t), tempDir(t)]);

    const runBuild = async (outDir: string, label: string) => {
      const { plugins } = createFixturePlugins(label);

      await build({
        root,
        configFile: false,
        logLevel: 'silent',
        define: { __PRERENDER_DEFINE__: JSON.stringify(label) },
        resolve: {
          alias: { '@fixture-alias': path.join(root, 'src') },
        },
        build: { outDir, emptyOutDir: true },
        plugins: [
          ...plugins,
          serverRouterPlugin(createServerRouter({ mounts }), {
            prerender: './src/prerender-plugins.ts',
          }),
        ],
      });

      return readFile(path.join(outDir, 'index.html'), 'utf8');
    };

    const firstHtml = await runBuild(firstDir, 'run-1');
    const secondHtml = await runBuild(secondDir, 'run-2');

    assert.ok(
      paragraph(
        firstHtml,
        'code:run-1|build:true|from-build-only|from-alias|run-1|from-transform',
      ),
    );
    assert.ok(
      paragraph(
        secondHtml,
        'code:run-2|build:true|from-build-only|from-alias|run-2|from-transform',
      ),
    );
  });

  describe('by loader', () => {
    const buildWith = async (
      t: TestContext,
      loader: PrerenderLoader | undefined,
      plugins: Plugin[],
      warn: (message: string) => void = () => {},
    ): Promise<string> => {
      const outDir = await tempDir(t);

      await build({
        root,
        base: '/solar/',
        configFile: false,
        customLogger: { ...createLogger('silent'), warn },
        define: { __PRERENDER_DEFINE__: JSON.stringify('from-define') },
        resolve: {
          alias: { './aliased.ts': path.join(root, 'src/aliased-target.ts') },
        },
        build: { outDir, emptyOutDir: true },
        plugins: [
          ...plugins,
          serverRouterPlugin(createServerRouter({ mounts }), {
            prerender: {
              entry: './src/prerender-isolated.ts',
              ...(loader && { loader }),
            },
          }),
        ],
      });

      return readFile(path.join(outDir, 'index.html'), 'utf8');
    };

    const transformToken: Plugin = {
      name: 'fixture-transform-token',
      transform: (code) =>
        code.replace('__TRANSFORM_TOKEN__', 'from-transform'),
    };

    for (const loader of [undefined, 'runner'] as const)
      it(`gives the script the app's plugins, alias, define and base with loader ${String(loader)}`, async (t) => {
        assert.ok(
          paragraph(
            await buildWith(t, loader, [transformToken]),
            'from-transform|from-alias-target|from-define|/solar/',
          ),
        );
      });

    it('gives the script none of them with loader isolated', async (t) => {
      assert.ok(
        paragraph(
          await buildWith(t, 'isolated', [transformToken]),
          '__TRANSFORM_TOKEN__|from-alias|no define|/',
        ),
      );
    });

    it('writes the same site through either loader, after the preload', async (t) => {
      const siteWith = async (loader: PrerenderLoader) => {
        const outDir = await tempDir(t);

        await build({
          root,
          configFile: false,
          customLogger: { ...createLogger('silent'), warn: () => {} },
          build: { outDir, emptyOutDir: true },
          plugins: [
            serverRouterPlugin(createServerRouter({ mounts }), {
              prerender: {
                // No leading `./`: the entry is always a path under the root.
                entry: 'src/prerender-element.ts',
                preload: ['./src/registry.ts'],
                loader,
              },
            }),
          ],
        });

        return tree(outDir);
      };

      const [runner, isolated] = await Promise.all([
        siteWith('runner'),
        siteWith('isolated'),
      ]);

      assert.equal(
        runner.get('index.html'),
        '<fixture-element></fixture-element>',
      );
      assert.deepEqual(isolated, runner);
    });

    it('fails on a plugin that throws under ssr, except with loader isolated', async (t) => {
      const browserOnly: Plugin = {
        name: 'fixture-browser-only',
        transform(_code, _id, options) {
          if (options?.ssr) throw new Error('browser code only');
        },
      };

      await assert.rejects(
        buildWith(t, undefined, [browserOnly]),
        /browser code only/,
      );
      assert.ok(await buildWith(t, 'isolated', [browserOnly]));
    });

    it('never asks a server-only plugin, or needs its buildStart state, with loader isolated', async (t) => {
      const asked: string[] = [];
      let state: string | undefined;

      const serverOnly: Plugin = {
        name: 'fixture-server-only',
        applyToEnvironment(environment) {
          asked.push(environment.name);

          return environment.config.consumer === 'server';
        },
        buildStart() {
          state = 'started';
        },
        transform(code) {
          if (state === undefined) throw new Error('no buildStart state');

          return code.replace('__TRANSFORM_TOKEN__', state);
        },
      };

      assert.ok(
        paragraph(
          await buildWith(t, 'isolated', [serverOnly]),
          '__TRANSFORM_TOKEN__|from-alias|no define|/',
        ),
      );
      assert.ok(asked.includes('client'));
      assert.ok(!asked.includes('ui_router_server_prerender'));
    });

    it('warns once per build with loader isolated, and never by default', async (t) => {
      const noticesOf = async (
        loader: PrerenderLoader | undefined,
      ): Promise<string[]> => {
        const lines: string[] = [];

        await buildWith(t, loader, [], (message) => lines.push(message));

        return lines.filter((line) => line.includes("loader: 'isolated'"));
      };

      const [notice, ...rest] = await noticesOf('isolated');
      assert.match(notice ?? '', /prerender-with-vite#upgrading-from-0-15/);
      assert.deepEqual(rest, []);
      assert.deepEqual(await noticesOf(undefined), []);
      assert.deepEqual(await noticesOf('runner'), []);
    });
  });

  it('propagates plugin load errors with cause and cleans up the environment', async (t) => {
    const outDir = await tempDir(t);

    const failingPlugin: Plugin = {
      name: 'fixture-failing-virtual',
      resolveId(id) {
        if (id === virtualId) return resolvedVirtualId;

        if (id === buildOnlyId) return resolvedBuildOnlyId;

        return undefined;
      },
      load(id) {
        if (id === resolvedBuildOnlyId) return `export const marker = 'ok';`;

        if (id === resolvedVirtualId)
          throw new Error('virtual snippet failed to highlight');

        return undefined;
      },
    };

    await assert.rejects(
      build({
        root,
        configFile: false,
        logLevel: 'silent',
        define: { __PRERENDER_DEFINE__: JSON.stringify('ignored') },
        resolve: {
          alias: { '@fixture-alias': path.join(root, 'src') },
        },
        build: { outDir, emptyOutDir: true },
        plugins: [
          failingPlugin,
          serverRouterPlugin(createServerRouter({ mounts }), {
            prerender: './src/prerender-plugins.ts',
          }),
        ],
      }),
      (error: Error) => {
        assert.match(
          error.message,
          /serverRouterPlugin: prerender failed:.*virtual snippet failed to highlight/,
        );
        assert.ok(error.cause instanceof Error);
        assert.match(
          error.cause.message,
          /virtual snippet failed to highlight$/,
        );

        return true;
      },
    );
  });

  // Supplies both virtual modules the entry imports.
  const virtualModules = (from: string): Plugin => ({
    name: `fixture-modules-${from}`,
    resolveId: (id) =>
      id === virtualId || id === buildOnlyId ? `\0${id}` : undefined,
    load: (id) =>
      id === resolvedVirtualId || id === resolvedBuildOnlyId
        ? `export const snippet = '${from}'; export const isBuild = true; export const marker = '${from}';`
        : undefined,
  });

  const buildModules = async (t: TestContext, ...plugins: PluginOption[]) => {
    const outDir = await tempDir(t);

    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      define: { __PRERENDER_DEFINE__: JSON.stringify('defined') },
      resolve: { alias: { '@fixture-alias': path.join(root, 'src') } },
      build: { outDir, emptyOutDir: true },
      plugins: [
        ...plugins,
        serverRouterPlugin(createServerRouter({ mounts }), {
          prerender: './src/prerender-plugins.ts',
        }),
      ],
    });

    return readFile(path.join(outDir, 'index.html'), 'utf8');
  };

  const rendered = (from: string) =>
    `${from}|build:true|${from}|from-alias|defined|__TRANSFORM_TOKEN__`;

  it('runs a plugin that applies to server environments only', async (t) => {
    const serverOnly: Plugin = {
      ...virtualModules('server'),
      applyToEnvironment(environment) {
        return (
          this.name === 'fixture-modules-server' &&
          environment.config.consumer === 'server'
        );
      },
    };

    const html = await buildModules(t, serverOnly);

    assert.ok(paragraph(html, rendered('server')));
  });

  it('leaves out a plugin that applies to the client environment only', async (t) => {
    await assert.rejects(
      buildModules(t, {
        ...virtualModules('client'),
        applyToEnvironment: ({ name }) => name === 'client',
      }),
      /prerender failed: .*virtual:/,
    );
  });

  it('asks a plugin that matches ssr by name about ui_router_server_prerender', async (t) => {
    const asked: string[] = [];

    await assert.rejects(
      buildModules(t, {
        ...virtualModules('ssr'),
        applyToEnvironment({ name }) {
          asked.push(name);

          return name === 'ssr';
        },
      }),
      /prerender failed: .*virtual:/,
    );
    assert.ok(asked.includes('ui_router_server_prerender'), asked.join());
  });

  it('runs the plugins applyToEnvironment returns, without their lifecycle hooks', async (t) => {
    const lifecycle: string[] = [];

    const html = await buildModules(t, {
      name: 'fixture-per-environment',
      applyToEnvironment: ({ name }) =>
        name !== 'client' && [
          Promise.resolve({
            ...virtualModules('replaced'),
            buildStart: () => void lifecycle.push('buildStart'),
            closeBundle: () => void lifecycle.push('closeBundle'),
          }),
          null,
        ],
    });

    assert.ok(paragraph(html, rendered('replaced')));
    assert.deepEqual(lifecycle, []);
  });

  it("runs a plugin's lifecycle hooks for the build's environment only", async (t) => {
    const lifecycle: string[] = [];

    await buildModules(t, {
      ...virtualModules('both'),
      applyToEnvironment: () => true,
      buildStart() {
        lifecycle.push(`buildStart ${this.environment.name}`);
      },
      closeBundle() {
        lifecycle.push(`closeBundle ${this.environment.name}`);
      },
    });

    assert.deepEqual(lifecycle, ['buildStart client', 'closeBundle client']);
  });

  // `@rollup/plugin-alias` and `@rollup/plugin-commonjs`, whose names Vite's own plugins have too.
  for (const name of ['alias', 'commonjs'])
    it(`forwards a user plugin named ${name}`, async (t) => {
      const html = await buildModules(t, { ...virtualModules('user'), name });

      assert.ok(paragraph(html, rendered('user')));
    });

  it('forwards nested, promised and repeated plugins, and skips falsy ones', async (t) => {
    const calls: string[] = [];

    const repeated: Plugin = {
      name: 'fixture-repeated',
      transform(_code, id) {
        if (id.endsWith('/prerender-plugins.ts')) calls.push('transform');
      },
    };

    const html = await buildModules(
      t,
      false,
      null,
      [undefined, [Promise.resolve([virtualModules('nested')])]],
      repeated,
      Promise.resolve(repeated),
    );

    assert.ok(paragraph(html, rendered('nested')));
    assert.deepEqual(calls, ['transform', 'transform']);
  });

  // Vite fixes the plugin list before it runs `config` hooks, for the client build too.
  it("leaves out a plugin another plugin's config hook adds, as the build does", async (t) => {
    const added = virtualModules('added');
    let started = false;

    const adds: Plugin = {
      name: 'fixture-adds',
      enforce: 'pre',
      config(config) {
        config.plugins?.push({
          ...added,
          buildStart: () => void (started = true),
        });
      },
    };

    await assert.rejects(buildModules(t, adds), /prerender failed: .*virtual:/);
    assert.equal(started, false);
  });

  it('forwards a sharedDuringBuild plugin under buildApp with a config file', async (t) => {
    const [outDir, ssrOutDir] = await Promise.all([tempDir(t), tempDir(t)]);

    const builder = await createBuilder({
      root,
      configFile: path.join(root, 'shared-plugin.config.ts'),
      logLevel: 'silent',
      builder: {},
      define: { __PRERENDER_DEFINE__: JSON.stringify('defined') },
      resolve: { alias: { '@fixture-alias': path.join(root, 'src') } },
      environments: {
        client: { build: { outDir, emptyOutDir: true } },
        ssr: {
          build: {
            outDir: ssrOutDir,
            emptyOutDir: true,
            ssr: path.join(root, 'src/main.ts'),
          },
        },
      },
    });

    await builder.buildApp();

    assert.ok(
      paragraph(
        await readFile(path.join(outDir, 'index.html'), 'utf8'),
        rendered('shared'),
      ),
    );
  });

  it("prerenders between the client and ssr builds under buildApp, with each environment's plugins", async (t) => {
    const [outDir, ssrOutDir] = await Promise.all([tempDir(t), tempDir(t)]);
    const order: string[] = [];

    const builder = await createBuilder({
      root,
      configFile: false,
      logLevel: 'silent',
      builder: {},
      define: { __PRERENDER_DEFINE__: JSON.stringify('defined') },
      resolve: { alias: { '@fixture-alias': path.join(root, 'src') } },
      environments: {
        client: { build: { outDir, emptyOutDir: true } },
        ssr: {
          build: {
            outDir: ssrOutDir,
            emptyOutDir: true,
            ssr: path.join(root, 'src/main.ts'),
          },
        },
      },
      plugins: [
        {
          ...virtualModules('server'),
          applyToEnvironment: ({ config }) => config.consumer === 'server',
        },
        {
          name: 'fixture-order',
          buildStart() {
            order.push(`start ${this.environment.name}`);
          },
          transform(_code, id) {
            if (id.endsWith('/prerender-plugins.ts'))
              order.push(`transform ${this.environment.name}`);
          },
          closeBundle() {
            order.push(`close ${this.environment.name}`);
          },
        },
        serverRouterPlugin(createServerRouter({ mounts }), {
          prerender: './src/prerender-plugins.ts',
        }),
      ],
    });

    await builder.buildApp();

    assert.ok(
      paragraph(
        await readFile(path.join(outDir, 'index.html'), 'utf8'),
        rendered('server'),
      ),
    );
    assert.deepEqual(order, [
      'start client',
      'close client',
      'transform ui_router_server_prerender',
      'start ssr',
      'close ssr',
    ]);
  });

  // Builds with a plugin that throws `thrown` while it loads the routes module, and returns the build's error.
  const failureOf = async (
    t: TestContext,
    thrown: NonNullable<unknown> | null | undefined,
  ): Promise<Error> => {
    const outDir = await tempDir(t);

    let failure = new Error('the build passed');

    await assert.rejects(
      build({
        root,
        configFile: false,
        logLevel: 'silent',
        build: { outDir, emptyOutDir: true },
        plugins: [
          {
            name: 'fixture-throws',
            load(id) {
              // oxlint-disable-next-line typescript/only-throw-error -- a plugin can throw any value
              if (id.endsWith('/routes.ts')) throw thrown;
            },
          },
          plugin(),
        ],
      }),
      (error: Error) => {
        failure = error;

        return true;
      },
    );

    return failure;
  };

  it("keeps a plugin error's own properties, stack and cause", async (t) => {
    const failure = await failureOf(
      t,
      Object.assign(new Error('outer', { cause: new Error('inner') }), {
        hint: 'add one',
      }),
    );

    assert.match(failure.message, /prerender failed: outer$/);

    const { cause } = failure;
    assert.ok(cause instanceof Error);
    assert.equal(Object.assign({ hint: '' }, cause).hint, 'add one');
    assert.match(cause.stack ?? '', /vite-prerender\.test\.ts/);
    assert.ok(cause.cause instanceof Error);
    assert.equal(cause.cause.message, 'inner');
  });

  it('keeps the message and stack of a plugin error that cannot be cloned', async (t) => {
    const uncloneable = [
      Object.assign(new Error('no routes'), { retry: () => {} }),
      new Error('no routes', { cause: () => {} }),
    ];

    for (const thrown of uncloneable) {
      const failure = await failureOf(t, thrown);

      assert.match(failure.message, /prerender failed: no routes$/);
      assert.ok(failure.cause instanceof Error);
      assert.match(failure.cause.stack ?? '', /vite-prerender\.test\.ts/);
    }
  });

  const throwing = (key: string, target: Error | { message?: string }) =>
    Object.defineProperty(target, key, {
      enumerable: true,
      get() {
        throw new Error('unreadable');
      },
    });

  for (const [what, thrown, message] of [
    [
      'whose name is a symbol',
      Object.assign(new Error('no routes'), { name: Symbol('name') }),
      'no routes',
    ],
    [
      'whose stack throws',
      throwing('stack', new Error('no routes')),
      'no routes',
    ],
    [
      'whose message throws',
      throwing('message', {}),
      'a plugin threw a value that cannot be read',
    ],
  ] as const)
    it(`reports a plugin error ${what}`, { timeout: 20_000 }, async (t) => {
      const failure = await failureOf(t, thrown);

      assert.equal(
        failure.message,
        `serverRouterPlugin: prerender failed: ${message}`,
      );
    });

  for (const [thrown, message] of [
    ['no routes', "a plugin threw 'no routes'"],
    [{ message: 7 }, 'a plugin threw { message: 7'],
    [{ message: 'no routes' }, 'no routes'],
    [Symbol('no routes'), 'a plugin threw Symbol(no routes)'],
    [null, 'a plugin threw null'],
    [undefined, 'a plugin threw undefined'],
  ] as const)
    it(`reports a plugin that throws ${inspect(thrown)}`, async (t) => {
      const failure = await failureOf(t, thrown);

      // A prefix: Vite can add the plugin's name to a thrown object.
      assert.ok(
        failure.message.startsWith(
          `serverRouterPlugin: prerender failed: ${message}`,
        ),
        failure.message,
      );
    });

  // `@vitejs/plugin-vue` is `vite:vue`, so a `vite:` name does not make a plugin Vite's own.
  it('forwards a user plugin whose name starts with vite:', async (t) => {
    const outDir = await tempDir(t);
    const { plugins } = createFixturePlugins('prefixed');

    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      define: { __PRERENDER_DEFINE__: JSON.stringify('defined') },
      resolve: { alias: { '@fixture-alias': path.join(root, 'src') } },
      build: { outDir, emptyOutDir: true },
      plugins: [
        ...plugins.map((each) => ({ ...each, name: `vite:${each.name}` })),
        serverRouterPlugin(createServerRouter({ mounts }), {
          prerender: './src/prerender-plugins.ts',
        }),
      ],
    });

    assert.ok(
      paragraph(
        await readFile(path.join(outDir, 'index.html'), 'utf8'),
        'code:prefixed|build:true|from-build-only|from-alias|defined|from-transform',
      ),
    );
  });

  it("prints the config's warnings once", async (t) => {
    const warn = t.mock.method(console, 'warn', () => {});
    const outDir = await tempDir(t);

    await build({
      root,
      configFile: false,
      logLevel: 'warn',
      resolve: { alias: [{ find: '/', replacement: '/nowhere' }] },
      build: { outDir, emptyOutDir: true },
      plugins: [plugin()],
    });

    const printed = warn.mock.calls.filter(({ arguments: [line] }) =>
      String(line).includes('contains an alias that maps `/`'),
    );

    assert.equal(printed.length, 1);
  });
});

describe('serverRouterPlugin prerender, after failed, repeated and overlapping builds', () => {
  const missingExport = /"nope" is not exported by/;

  // Rewrites the client entry to import a name its dependency lacks, while `broken()` holds.
  const breaks = (name: string, broken = () => true): Plugin => ({
    name: 'fixture-breaks',
    applyToEnvironment: (environment) => environment.name === name,
    transform(_code, id) {
      if (broken() && id.endsWith('/src/main.ts'))
        return `import { nope } from './element.ts';\nexport const booted = nope;`;

      return undefined;
    },
  });

  const buildInto = (
    outDir: string,
    plugins: PluginOption[],
    options: BuildOptions = {},
    customLogger = createLogger('silent'),
  ) =>
    build({
      root,
      configFile: false,
      customLogger,
      build: { outDir, emptyOutDir: true, ...options },
      plugins,
    });

  const buildAppInto = async (
    outDir: string,
    ssrOutDir: string,
    plugins: PluginOption[],
    buildApp?: (builder: ViteBuilder) => Promise<void>,
    customLogger = createLogger('silent'),
  ) => {
    const builder = await createBuilder({
      root,
      configFile: false,
      customLogger,
      builder: buildApp ? { buildApp } : {},
      environments: {
        client: { build: { outDir, emptyOutDir: true } },
        ssr: {
          build: {
            outDir: ssrOutDir,
            emptyOutDir: true,
            ssr: path.join(root, 'src/main.ts'),
          },
        },
      },
      plugins,
    });

    await builder.buildApp();
  };

  const bundling = (rollupOptions: {
    input?: string;
    output?: Rollup.OutputOptions[];
  }): BuildOptions => ({
    // oxlint-disable-next-line typescript/no-deprecated -- Vite 7 has no `rolldownOptions`
    rollupOptions,
  });

  // This plugin's own log lines, one per prerender, and every warning.
  const recordingLogger = () => {
    const logger = createLogger('silent');
    const lines: string[] = [];
    const warnings: string[] = [];

    logger.info = (message) => {
      if (message.startsWith('ui-router-server/vite:')) lines.push(message);
    };

    logger.warn = (message) => {
      warnings.push(message);
    };

    return { logger, lines, warnings };
  };

  const assertPrerendered = async (outDir: string) => {
    const about = await readFile(path.join(outDir, 'about/index.html'), 'utf8');
    assert.ok(paragraph(about, '/about 200'));
  };

  it("reports the bundler's error when the client build fails", async (t) => {
    const outDir = await tempDir(t);

    await assert.rejects(
      buildInto(outDir, [breaks('client'), plugin()]),
      missingExport,
    );
    assert.deepEqual(await readdir(outDir), []);
  });

  it("reports a plugin's error from generateBundle, which reaches no error hook", async (t) => {
    const throws: Plugin = {
      name: 'fixture-throws',
      generateBundle() {
        throw new Error('no bundle');
      },
    };

    await assert.rejects(
      buildInto(await tempDir(t), [throws, plugin()]),
      /no bundle/,
    );
  });

  it("reports the bundler's error when the client build fails under buildApp", async (t) => {
    const [outDir, ssrOutDir] = await Promise.all([tempDir(t), tempDir(t)]);

    await assert.rejects(
      buildAppInto(outDir, ssrOutDir, [breaks('client'), plugin()]),
      missingExport,
    );
    assert.deepEqual(await readdir(outDir), []);
  });

  it('keeps the prerendered pages when the ssr build fails under buildApp', async (t) => {
    const [outDir, ssrOutDir] = await Promise.all([tempDir(t), tempDir(t)]);

    await assert.rejects(
      buildAppInto(outDir, ssrOutDir, [breaks('ssr'), plugin()]),
      missingExport,
    );
    await assertPrerendered(outDir);
  });

  it('follows each build of one plugin instance, failed or not', async (t) => {
    let broken = true;
    const plugins = [breaks('client', () => broken), plugin()];
    const outDirs = await Promise.all([tempDir(t), tempDir(t), tempDir(t)]);

    await assert.rejects(buildInto(outDirs[0], plugins), missingExport);

    broken = false;
    await buildInto(outDirs[1], plugins);
    await assertPrerendered(outDirs[1]);

    broken = true;
    await assert.rejects(buildInto(outDirs[2], plugins), missingExport);
  });

  it('prerenders each of two overlapping builds of one plugin instance', async (t) => {
    const [first, second] = await Promise.all([tempDir(t), tempDir(t)]);
    const shared = plugin();
    let overlapping: Promise<unknown> | undefined;

    // Between the first build's `writeBundle` and its prerender, runs the second as far as its `buildStart`.
    const overlaps: Plugin = {
      name: 'fixture-overlaps',
      closeBundle: {
        order: 'pre',
        handler: () =>
          new Promise<void>((resolve) => {
            overlapping = buildInto(second, [
              shared,
              { name: 'fixture-started', buildStart: () => resolve() },
            ]);
          }),
      },
    };

    await buildInto(first, [shared, overlaps]);
    await overlapping;

    await assertPrerendered(first);
    await assertPrerendered(second);
  });

  it('prerenders for each of two plugin instances in one build', async (t) => {
    const outDir = await tempDir(t);

    const nested = serverRouterPlugin(createServerRouter({ mounts }), {
      prerender: './src/prerender-nested.ts',
    });

    await buildInto(outDir, [plugin(), nested]);

    const pages = ['about/index.html', 'nested/about/index.html'].map((file) =>
      path.normalize(file),
    );

    const files = await readdir(outDir, { recursive: true });

    assert.deepEqual(
      pages.filter((file) => files.includes(file)),
      pages,
    );

    const [about = '', nestedAbout = ''] = await Promise.all(
      pages.map((file) => readFile(path.join(outDir, file), 'utf8')),
    );

    assert.ok(paragraph(about, '/about 200'));
    assert.ok(paragraph(nestedAbout, 'nested /about'));
  });

  it("reports an earlier plugin's buildStart error after a successful build", async (t) => {
    let broken = false;

    const throws: Plugin = {
      name: 'fixture-throws',
      buildStart() {
        if (broken) throw new Error('no start');
      },
    };

    const plugins = [throws, plugin()];

    await buildInto(await tempDir(t), plugins);
    broken = true;
    await assert.rejects(buildInto(await tempDir(t), plugins), /no start/);
  });

  it('prerenders once for a build with two outputs', async (t) => {
    const outDir = await tempDir(t);
    const { logger, lines } = recordingLogger();

    await buildInto(
      outDir,
      [plugin()],
      bundling({ output: [{}, { entryFileNames: 'second/[name].js' }] }),
      logger,
    );

    assert.ok((await readdir(outDir)).includes('second'));
    await assertPrerendered(outDir);
    assert.equal(lines.length, 1);
  });

  for (const [order, buildApp] of [
    [
      'the ssr build first',
      async (builder: ViteBuilder) => {
        await builder.build(builder.environments.ssr);
        await builder.build(builder.environments.client);
      },
    ],
    [
      'both builds at once',
      async (builder: ViteBuilder) => {
        await Promise.all(
          Object.values(builder.environments).map((environment) =>
            builder.build(environment),
          ),
        );
      },
    ],
  ] as const)
    it(`prerenders once under buildApp with ${order}`, async (t) => {
      const [outDir, ssrOutDir] = await Promise.all([tempDir(t), tempDir(t)]);
      const { logger, lines } = recordingLogger();

      await buildAppInto(outDir, ssrOutDir, [plugin()], buildApp, logger);

      await assertPrerendered(outDir);
      assert.equal(lines.length, 1);
      assert.ok(!(await readdir(ssrOutDir)).includes('_redirects'));
    });

  it('skips a build that writes nothing, without a warning', async (t) => {
    const outDir = await tempDir(t);
    const { logger, lines, warnings } = recordingLogger();

    await buildInto(outDir, [plugin()], { write: false }, logger);

    assert.deepEqual(await readdir(outDir), []);
    assert.deepEqual(lines, []);
    assert.deepEqual(warnings, []);
  });

  const removes = (remove: (file: string) => Promise<void>): Plugin => ({
    name: 'fixture-removes',
    async writeBundle({ dir = '' }) {
      await remove(path.join(dir, 'index.html'));
    },
  });

  const main = path.join(root, 'src/main.ts');

  const withoutShell: [string, BuildOptions, PluginOption][] = [
    ['a script input', bundling({ input: main }), null],
    ['a library build', { lib: { entry: main, formats: ['es'] } }, null],
    [
      'a plugin that deletes it from writeBundle',
      {},
      removes((file) => rm(file)),
    ],
    [
      'a plugin that moves it from writeBundle',
      {},
      removes((file) => rename(file, `${file}.moved`)),
    ],
  ];

  for (const [name, options, extra] of withoutShell)
    it(`names the missing index.html after ${name}`, async (t) => {
      const outDir = await tempDir(t);

      await assert.rejects(
        buildInto(outDir, [plugin(), extra], options),
        // The bundler puts its own `code` on a hook's error, and the hook's in `pluginCode`.
        (error: Error & { pluginCode?: string }) => {
          assert.ok(
            error.message.includes(
              `there was no index.html at ${path.join(outDir, 'index.html')} when the prerender ran`,
            ),
          );
          assert.equal(error.pluginCode, 'ENOENT');

          return true;
        },
      );
    });
});
