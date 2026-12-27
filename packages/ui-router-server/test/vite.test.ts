import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

import type { ServerRouter, Verdict } from '../src/index.ts';
import type {
  ConnectAdapterOptions,
  ConnectMiddleware,
} from '../src/connect.ts';
import { definePrerender, serverRouterPlugin } from '../src/vite.ts';
import type {
  PrerenderEntry,
  PrerenderLoader,
  ServerRouterPluginOptions,
  ViteBuildContext,
  ViteResolvedConfig,
} from '../src/vite.ts';
import { createServerRouter } from './server-router.ts';

const routerOf = (verdict: Verdict): ServerRouter => ({
  resolve: () => Promise.resolve(verdict),
});

// A fake Vite server that just captures whatever middleware the plugin installs.
const fakeServer = () => {
  const installed: ConnectMiddleware[] = [];

  return {
    installed,
    middlewares: { use: (mw: ConnectMiddleware) => installed.push(mw) },
  };
};

describe('serverRouterPlugin', () => {
  it('is a structural Vite plugin naming the package', () => {
    const plugin = serverRouterPlugin(routerOf({ kind: 'notFound' }));
    assert.equal(plugin.name, 'ui-router-server');
    assert.ok(plugin.configureServer instanceof Function);
    assert.ok(plugin.configurePreviewServer instanceof Function);
  });

  it('installs one middleware into both the dev and preview stacks', () => {
    const plugin = serverRouterPlugin(routerOf({ kind: 'notFound' }));
    const dev = fakeServer();
    const preview = fakeServer();
    plugin.configureServer(dev);
    plugin.configurePreviewServer(preview);
    assert.equal(dev.installed.length, 1);
    assert.equal(preview.installed.length, 1);
  });

  it('installs the Connect adapter behaviour (a redirect answers 302)', async () => {
    const plugin = serverRouterPlugin(
      routerOf({
        kind: 'redirect',
        mount: '/app',
        location: '/app/home',
        status: 302,
      }),
    );

    const server = fakeServer();
    plugin.configureServer(server);
    const middleware = server.installed[0];

    let status = 0;
    let location = '';
    let nexted = false;

    const req = {
      url: '/app/legacy?ref=x',
      method: 'GET',
      headers: { accept: 'text/html' },
    };

    await new Promise<void>((resolve) => {
      const res = {
        writeHead: (s: number, headers?: { Location?: string }) => {
          status = s;
          location = headers?.Location ?? '';

          return res;
        },
        setHeader: () => res,
        end: () => {
          resolve();

          return res;
        },
      };

      middleware(req, res, () => {
        nexted = true;
        resolve();
      });
    });
    assert.equal(status, 302);
    assert.equal(location, '/app/home?ref=x'); // search merged, not passed through
    assert.equal(nexted, false);
  });

  it('rewrites req.url and passes a shell into the downstream layer', async () => {
    const plugin = serverRouterPlugin(
      routerOf({ kind: 'shell', mount: '/app' }),
    );

    const server = fakeServer();
    plugin.configureServer(server);
    const middleware = server.installed[0];

    const req = {
      url: '/app/about',
      method: 'GET',
      headers: { accept: 'text/html' },
    };

    const link: string[] = [];
    await new Promise<void>((resolve) => {
      const res = {
        writeHead: () => res,
        setHeader: (_name: string, value: string) => {
          link.push(value);

          return res;
        },
        end: () => res,
      };

      middleware(req, res, () => resolve());
    });
    assert.equal(req.url, '/app'); // rewritten to the mount shell
    assert.deepEqual(link, ['</app/about>; rel="canonical"']);
  });

  it("strips the resolved config's base in dev and puts it back on the Location", async () => {
    const plugin = serverRouterPlugin(
      createServerRouter({
        mounts: {
          '/': {
            routes: [
              { name: 'about', url: '/about' },
              { name: 'legacy', url: '/legacy', redirectTo: 'about' },
            ],
          },
        },
      }),
    );

    plugin.configResolved(configOf('/nonexistent', { base: '/solar/' }));
    const server = fakeServer();
    plugin.configureServer(server);
    const [middleware] = server.installed;
    assert.ok(middleware);

    const answer = (url: string) =>
      new Promise<{ status?: number; location?: string; url?: string }>(
        (resolve) => {
          const req = { url, method: 'GET', headers: { accept: 'text/html' } };

          const res = {
            writeHead: (status: number, headers?: { Location?: string }) =>
              resolve({ status, location: headers?.Location }),
            setHeader: () => {},
            end: () => {},
          };

          middleware(req, res, () => resolve({ url: req.url }));
        },
      );

    assert.deepEqual(await answer('/solar/legacy'), {
      status: 302,
      location: '/solar/about',
    });
    assert.deepEqual(await answer('/solar/about'), { url: '/solar/' });
    assert.deepEqual(await answer('/legacy'), { url: '/legacy' });
  });

  it("takes a shared adapter options bag whose base matches Vite's, and throws for one that differs", async () => {
    const router = createServerRouter({ mounts: { '/': { routes: [] } } });
    const shared: ConnectAdapterOptions = { base: '/solar' };

    await serverRouterPlugin(router, shared).configResolved(
      configOf('/nonexistent', { base: '/solar/' }),
    );

    await assert.rejects(
      serverRouterPlugin(router, shared).configResolved(
        configOf('/nonexistent', { base: '/moon/' }),
      ),
      /serverRouterPlugin: the base option '\/solar' differs from Vite's base '\/moon\/'/,
    );
  });

  it("hands Vite the router's base, and throws for a Vite base that differs", () => {
    const plugin = serverRouterPlugin(
      createServerRouter({
        base: '/solar/',
        mounts: { '/solar/': { routes: [] } },
      }),
    );

    assert.deepEqual(plugin.config({}), { base: '/solar/' });
    assert.equal(plugin.config({ base: '/solar' }), undefined);
    assert.throws(
      () => plugin.config({ base: '/moon/' }),
      /serverRouterPlugin: Vite's base '\/moon\/' differs from the router's base '\/solar\/'; set one of them/,
    );
  });

  it('never reports mount diagnostics; construction does', (t) => {
    const warn = t.mock.method(console, 'warn', () => {});

    const router = createServerRouter({
      mounts: { '/app': { routes: [{ name: 'a', url: '/a' }] } },
    });

    assert.equal(warn.mock.callCount(), 1);

    const plugin = serverRouterPlugin(router);
    plugin.configureServer(fakeServer());
    plugin.configurePreviewServer(fakeServer());
    assert.equal(warn.mock.callCount(), 1);
  });
});

// A Vite root on disk: a built dist/index.html and one entry module.
const buildRoot = async (t: TestContext, entry: string) => {
  const root = await mkdtemp(path.join(tmpdir(), 'ui-router-server-hook-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'dist'));
  await writeFile(path.join(root, 'dist/index.html'), '<main></main>');
  await writeFile(path.join(root, 'entry.mjs'), entry);

  return root;
};

const configOf = (
  root: string,
  overrides: Partial<ViteResolvedConfig> = {},
): ViteResolvedConfig & { logged: string[] } => {
  const logged: string[] = [];

  return {
    root,
    base: '/',
    command: 'build',
    mode: 'production',
    build: { outDir: 'dist', ssr: false },
    logger: { info: (message) => logged.push(message) },
    logged,
    ...overrides,
  };
};

const clientOf = (config: ViteResolvedConfig): ViteBuildContext => ({
  environment: { name: 'client', config, getTopLevelConfig: () => config },
});

const runHook = async (
  config: ViteResolvedConfig,
  context: ViteBuildContext = clientOf(config),
  error?: Error,
  prerender: ServerRouterPluginOptions['prerender'] = { entry: './entry.mjs' },
) => {
  const plugin = serverRouterPlugin(routerOf({ kind: 'notFound' }), {
    prerender,
  });

  plugin.configResolved(config);
  plugin.buildStart.call(context);
  plugin.writeBundle.call(context);
  await plugin.closeBundle.handler.call(context, error);
};

const RESULT = 'tally: {}, pages: [], rules: [], warnings: [], delegated: []';

describe('serverRouterPlugin prerender loader', () => {
  const construct = (loader: string | null | undefined) => () =>
    serverRouterPlugin(routerOf({ kind: 'notFound' }), {
      // SAFETY: a JavaScript config can hold any value here, which the plugin has to reject.
      prerender: { entry: './entry.mjs', loader: loader as PrerenderLoader },
    });

  for (const loader of ['legacy', 'Isolated', 'build', '', null])
    it(`throws on ${JSON.stringify(loader)} when the plugin is constructed`, () => {
      assert.throws(construct(loader), {
        message: `serverRouterPlugin: prerender: unknown loader '${String(loader)}'; use 'runner' or 'isolated', or leave it unset`,
      });
    });

  for (const loader of ['runner', 'isolated', undefined])
    it(`takes ${String(loader)}`, () => {
      assert.doesNotThrow(construct(loader));
    });
});

describe('serverRouterPlugin prerender build step', () => {
  it('hands the entry the outDir, the built index.html and a node:fs writer', async (t) => {
    const root = await buildRoot(
      t,
      `export default async ({ outDir, shellHtml, write }) => {
        await write(outDir + '/deep/page/index.html', shellHtml + '!');
        return { ${RESULT}, outDir };
      };`,
    );

    const config = configOf(root);
    await runHook(config);

    assert.equal(
      await readFile(path.join(root, 'dist/deep/page/index.html'), 'utf8'),
      '<main></main>!',
    );
    assert.match(config.logged[0] ?? '', /prerendered 0 files and 0 rules/);
  });

  it('hands the entry the resolved base, and fails a relative base before it runs', async (t) => {
    const root = await buildRoot(
      t,
      `export default async ({ outDir, base, write }) => {
        await write(outDir + '/base.txt', base);
        return { ${RESULT}, outDir };
      };`,
    );

    await runHook(configOf(root, { base: '/solar/' }));
    assert.equal(
      await readFile(path.join(root, 'dist/base.txt'), 'utf8'),
      '/solar/',
    );
    await assert.rejects(
      runHook(configOf(root, { base: './' })),
      /serverRouterPlugin: prerender: base '.\/' is relative/,
    );
  });

  it('takes the entry path as a string', async (t) => {
    const root = await buildRoot(
      t,
      `export default ({ outDir }) => ({ ${RESULT}, outDir });`,
    );

    const config = configOf(root);
    await runHook(config, clientOf(config), undefined, './entry.mjs');
    assert.match(config.logged[0] ?? '', /prerendered 0 files and 0 rules/);
  });

  it('loads the preloads in order before the entry, in a worker of its own', async (t) => {
    const root = await buildRoot(
      t,
      `export default async ({ outDir, write }) => {
        await write(outDir + '/order.txt', globalThis.preloaded.join(' '));
        return { ${RESULT}, outDir };
      };`,
    );

    await writeFile(path.join(root, 'a.mjs'), "globalThis.preloaded = ['a'];");
    await writeFile(
      path.join(root, 'b.mjs'),
      "globalThis.preloaded.push('b');",
    );

    await runHook(configOf(root), undefined, undefined, {
      entry: './entry.mjs',
      preload: ['./a.mjs', path.join(root, 'b.mjs')],
    });

    assert.equal(
      await readFile(path.join(root, 'dist/order.txt'), 'utf8'),
      'a b',
    );
    assert.ok(!('preloaded' in globalThis));
  });

  it('fails the build with the error a preload throws', async (t) => {
    const root = await buildRoot(
      t,
      `export default ({ outDir }) => ({ ${RESULT}, outDir });`,
    );

    await writeFile(
      path.join(root, 'a.mjs'),
      'throw new Error("preload failed");',
    );

    await assert.rejects(
      runHook(configOf(root), undefined, undefined, {
        entry: './entry.mjs',
        preload: ['./a.mjs'],
      }),
      (error: Error) =>
        error.message ===
          'serverRouterPlugin: prerender failed: preload failed' &&
        error.cause instanceof Error &&
        error.cause.message === 'preload failed',
    );
  });

  it('definePrerender returns its argument', () => {
    const entry: PrerenderEntry = () => ({
      tally: {
        shell: 0,
        redirect: 0,
        notFound: 0,
        delegate: 0,
        response: 0,
        document: 0,
      },
      pages: [],
      rules: [],
      warnings: [],
      delegated: [],
    });

    assert.equal(definePrerender(entry), entry);
  });

  it('fails the build when a listed path matches no route', async (t) => {
    const root = await buildRoot(
      t,
      `export default () => ({ ${RESULT.replace('warnings: []', "warnings: ['/a', '/b']")} });`,
    );

    await assert.rejects(runHook(configOf(root)), /no route matched \/a, \/b/);
  });

  it('rejects an entry with no default export function', async (t) => {
    const root = await buildRoot(t, 'export const run = () => {};');
    await assert.rejects(
      runHook(configOf(root)),
      /has no default export function/,
    );
  });

  it('skips serve, SSR builds, other environments and failed builds', async (t) => {
    const root = await buildRoot(t, 'throw new Error("loaded");');
    await runHook(configOf(root, { command: 'serve' }));
    await runHook(configOf(root, { build: { outDir: 'dist', ssr: true } }));
    await runHook(configOf(root), {
      environment: {
        name: 'ssr',
        config: configOf(root),
        getTopLevelConfig: () => configOf(root),
      },
    });
    await runHook(configOf(root), undefined, new Error('build failed'));
    await assert.rejects(runHook(configOf(root)), /loaded/);
  });

  // A plugin whose prerender rejects with /loaded/, so a skipped one is told from one that ran.
  const loadingPlugin = async (t: TestContext) => {
    const root = await buildRoot(t, 'throw new Error("loaded");');
    const config = configOf(root);

    const plugin = serverRouterPlugin(routerOf({ kind: 'notFound' }), {
      prerender: './entry.mjs',
    });

    plugin.configResolved(config);

    return {
      config,
      start: (context: ViteBuildContext) => plugin.buildStart.call(context),
      write: (context: ViteBuildContext) => plugin.writeBundle.call(context),
      close: (context: ViteBuildContext) =>
        plugin.closeBundle.handler.call(context),
    };
  };

  const ssrOf = (config: ViteResolvedConfig): ViteBuildContext => ({
    environment: { name: 'ssr', config, getTopLevelConfig: () => config },
  });

  it('skips a build that closes before any hook ran', async (t) => {
    const { config, close } = await loadingPlugin(t);

    await close(clientOf(config));
    await close({});
  });

  it("skips a client build that wrote nothing, whichever environment's bundle was written", async (t) => {
    const { config, start, write, close } = await loadingPlugin(t);
    const client = clientOf(config);

    start(client);
    write(ssrOf(config));
    await close(client);

    write(client);
    start(client);
    await close(client);

    write(client);
    await assert.rejects(close(client), /loaded/);
  });

  it('prerenders a client build that wrote, whichever environment starts after it', async (t) => {
    const { config, start, write, close } = await loadingPlugin(t);
    const client = clientOf(config);
    const ssr = ssrOf(config);

    start(client);
    write(client);
    start(ssr);
    write(ssr);
    await close(ssr);
    await assert.rejects(close(client), /loaded/);
  });

  it('prerenders each write once, however often the build closes', async (t) => {
    const { config, start, write, close } = await loadingPlugin(t);

    for (const context of [clientOf(config), {}]) {
      start(context);
      write(context);
      write(context);
      await assert.rejects(close(context), /loaded/);
      await close(context);
    }
  });

  it('keeps overlapping client builds apart', async (t) => {
    const { config, start, write, close } = await loadingPlugin(t);
    const first = clientOf(config);
    const second = clientOf(config);
    const failed = clientOf(config);

    start(first);
    write(first);
    start(second);
    start(failed);
    write(second);
    await assert.rejects(close(first), /loaded/);
    await close(failed);
    await assert.rejects(close(second), /loaded/);
  });

  it('names the missing index.html, as an ENOENT', async (t) => {
    const root = await buildRoot(t, `export default () => ({ ${RESULT} });`);
    const shell = path.join(root, 'dist/index.html');
    await rm(shell);

    await assert.rejects(
      runHook(configOf(root)),
      (error: NodeJS.ErrnoException) => {
        assert.equal(
          error.message,
          `serverRouterPlugin: prerender: there was no index.html at ${shell} when the prerender ran; the prerender reads it as shellHtml`,
        );
        assert.equal(error.code, 'ENOENT');

        // SAFETY: the assertions below fail on any other cause.
        const cause = error.cause as NodeJS.ErrnoException;
        assert.ok(cause instanceof Error);
        assert.equal(cause.code, 'ENOENT');
        assert.equal(cause.syscall, 'open');
        assert.equal(cause.path, shell);

        return true;
      },
    );
  });

  it('passes on any other error from reading index.html', async (t) => {
    const root = await buildRoot(t, `export default () => ({ ${RESULT} });`);
    const shell = path.join(root, 'dist/index.html');
    await rm(shell);
    await mkdir(shell);

    await assert.rejects(runHook(configOf(root)), {
      code: 'EISDIR',
      syscall: 'read',
    });
  });

  it("reads the client environment's config, not the last one resolved", async (t) => {
    const root = await buildRoot(
      t,
      `export default ({ outDir }) => ({ ${RESULT}, outDir });`,
    );

    const plugin = serverRouterPlugin(routerOf({ kind: 'notFound' }), {
      prerender: './entry.mjs',
    });

    const config = configOf(root);
    plugin.configResolved(config);
    plugin.configResolved(
      configOf('/nonexistent', { build: { outDir: 'ssr', ssr: true } }),
    );
    const client = clientOf(config);
    plugin.writeBundle.call(client);
    await plugin.closeBundle.handler.call(client);
    assert.match(config.logged[0] ?? '', /prerendered 0 files and 0 rules/);
  });

  it('falls back to the resolved config without an environment', async (t) => {
    const root = await buildRoot(
      t,
      `export default ({ outDir }) => ({ ${RESULT}, outDir });`,
    );

    const config = configOf(root);
    await runHook(config, {});
    assert.match(config.logged[0] ?? '', /prerendered 0 files and 0 rules/);
  });

  it('does nothing without the prerender option', async () => {
    const plugin = serverRouterPlugin(routerOf({ kind: 'notFound' }));
    const config = configOf('/nonexistent');
    const client = clientOf(config);
    plugin.configResolved(config);
    plugin.writeBundle.call(client);
    await plugin.closeBundle.handler.call(client);
  });

  it('previews the mount shell for a path the build wrote no page for', async () => {
    const plugin = serverRouterPlugin(
      routerOf({ kind: 'shell', mount: '/app' }),
      { prerender: { entry: './entry.mjs' } },
    );

    plugin.configResolved(configOf('/nonexistent'));
    const server = fakeServer();
    plugin.configurePreviewServer(server);

    const req = {
      url: '/app/about',
      method: 'GET',
      headers: { accept: 'text/html' },
    };

    const res = { writeHead: () => res, setHeader: () => res, end: () => res };

    await new Promise<void>((resolve) => {
      server.installed[0]?.(req, res, () => resolve());
    });
    assert.equal(req.url, '/app');
  });

  for (const [status, url] of [
    [404, '/app/404.html'],
    [400, '/app'],
  ] as const)
    it(`previews ${url} for a shell at ${status}`, async (t) => {
      const root = await mkdtemp(path.join(tmpdir(), 'preview-status-'));
      t.after(() => rm(root, { recursive: true, force: true }));
      await mkdir(path.join(root, 'dist'), { recursive: true });
      await writeFile(path.join(root, 'dist', '404.html'), '');

      const plugin = serverRouterPlugin(
        routerOf({ kind: 'shell', mount: '/app', status }),
        { prerender: { entry: './entry.mjs' } },
      );

      plugin.configResolved(configOf(root));
      const server = fakeServer();
      plugin.configurePreviewServer(server);

      const req = {
        url: '/app/c/100%',
        method: 'GET',
        headers: { accept: 'text/html' },
      };

      const res = {
        writeHead: () => res,
        setHeader: () => res,
        end: () => res,
      };

      await new Promise<void>((resolve) => {
        server.installed[0]?.(req, res, () => resolve());
      });
      assert.equal(req.url, url);
    });

  it('previews a page written under a decoded file name', async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), 'preview-decoded-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await mkdir(path.join(root, 'dist', 'tags', 'a b'), { recursive: true });
    await writeFile(path.join(root, 'dist', 'tags', 'a b', 'index.html'), '');

    const plugin = serverRouterPlugin(routerOf({ kind: 'shell', mount: '/' }), {
      prerender: { entry: './entry.mjs' },
    });

    plugin.configResolved(configOf(root));
    const server = fakeServer();
    plugin.configurePreviewServer(server);

    const req = {
      url: '/tags/a%20b',
      method: 'GET',
      headers: { accept: 'text/html' },
    };

    const res = { writeHead: () => res, setHeader: () => res, end: () => res };

    await new Promise<void>((resolve) => {
      server.installed[0]?.(req, res, () => resolve());
    });
    assert.equal(req.url, '/tags/a%20b/index.html');
  });

  it('previews the shell for a page whose file name holds a # or ?', async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), 'preview-reserved-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await mkdir(path.join(root, 'dist', 'tags', 'a#b'), { recursive: true });
    await writeFile(path.join(root, 'dist', 'tags', 'a#b', 'index.html'), '');

    const plugin = serverRouterPlugin(routerOf({ kind: 'shell', mount: '/' }), {
      prerender: { entry: './entry.mjs' },
    });

    plugin.configResolved(configOf(root));
    const server = fakeServer();
    plugin.configurePreviewServer(server);

    const req = {
      url: '/tags/a%23b',
      method: 'GET',
      headers: { accept: 'text/html' },
    };

    const res = { writeHead: () => res, setHeader: () => res, end: () => res };

    await new Promise<void>((resolve) => {
      server.installed[0]?.(req, res, () => resolve());
    });
    assert.equal(req.url, '/');
  });

  it('previews the mount shell for a path that climbs out of outDir', async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), 'preview-contained-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await mkdir(path.join(root, 'dist'), { recursive: true });
    await mkdir(path.join(root, 'secret'), { recursive: true });
    await writeFile(path.join(root, 'secret', 'index.html'), '');

    const plugin = serverRouterPlugin(
      createServerRouter({
        mounts: { '/': { routes: [{ name: 'pair', url: '/:a/:b' }] } },
      }),
      { prerender: { entry: './entry.mjs' } },
    );

    await plugin.configResolved(configOf(root));
    const server = fakeServer();
    plugin.configurePreviewServer(server);

    const req = {
      url: '/../secret',
      method: 'GET',
      headers: { accept: 'text/html' },
    };

    const res = { writeHead: () => res, setHeader: () => res, end: () => res };

    await new Promise<void>((resolve) => {
      server.installed[0]?.(req, res, () => resolve());
    });

    assert.equal(req.url, '/');
  });

  for (const base of ['/', '/atlas/'])
    it(`names a prerendered page itself as canonical under base '${base}'`, async (t) => {
      const root = await mkdtemp(path.join(tmpdir(), 'preview-canonical-'));
      t.after(() => rm(root, { recursive: true, force: true }));
      await mkdir(path.join(root, 'dist', 'sheet', '7'), { recursive: true });
      await writeFile(path.join(root, 'dist', 'sheet', '7', 'index.html'), '');

      const plugin = serverRouterPlugin(
        createServerRouter({
          base,
          mounts: {
            [base]: {
              routes: [
                { name: 'home', url: '/' },
                { name: 'sheet', url: '/sheet/:id/' },
              ],
            },
          },
        }),
        { prerender: { entry: './entry.mjs' } },
      );

      await plugin.configResolved(configOf(root, { base }));
      const server = fakeServer();
      plugin.configurePreviewServer(server);

      const preview = async (url: string) => {
        const req = { url, method: 'GET', headers: { accept: 'text/html' } };
        const links: string[] = [];

        const res = {
          writeHead: () => res,
          setHeader: (_name: string, value: string) => {
            links.push(value);

            return res;
          },
          end: () => res,
        };

        await new Promise<void>((resolve) => {
          server.installed[0]?.(req, res, () => resolve());
        });

        return { url: req.url, links };
      };

      const prefix = base.slice(0, -1);
      assert.deepEqual(await preview(`${prefix}/sheet/7/?view=full`), {
        url: `${prefix}/sheet/7/index.html`,
        links: [`<${prefix}/sheet/7/>; rel="canonical"`],
      });
      assert.deepEqual(await preview(`${prefix}/`), {
        url: base,
        links: [`<${base}>; rel="canonical"`],
      });
    });
});

describe('test:vite7-compat coverage', () => {
  it('lists every test file that reaches vite or src/vite.ts', async () => {
    const testDir = path.dirname(fileURLToPath(import.meta.url));
    const pkgDir = path.dirname(testDir);

    const viteEntries = new Set([
      path.join(pkgDir, 'src', 'vite.ts'),
      path.join(pkgDir, 'src', 'prerender-thread.ts'),
      path.join(pkgDir, 'dist', 'vite.js'),
      path.join(pkgDir, 'dist', 'development', 'vite.js'),
    ]);

    // SAFETY: ui-router-server/package.json declares scripts as a string map.
    const manifest = JSON.parse(
      await readFile(path.join(pkgDir, 'package.json'), 'utf8'),
    ) as { scripts: Record<string, string> };

    const script = manifest.scripts['test:vite7-compat'] ?? '';
    const listed = script.match(/\btest\/[\w./-]+\.test\.ts\b/g) ?? [];

    const stripComments = (source: string): string =>
      source.replace(
        /`(?:\\.|[^`\\])*`|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
        (match) =>
          match.startsWith('//') || match.startsWith('/*') ? '' : match,
      );

    const specifiersOf = (source: string): string[] => {
      const code = stripComments(source);

      return [
        ...[...code.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)].map((m) => m[1]),
        ...[...code.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)].map(
          (m) => m[1],
        ),
        ...[...code.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)].map(
          (m) => m[1],
        ),
        ...[...code.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)].map(
          (m) => m[1],
        ),
        ...[
          ...code.matchAll(
            /\bcreateRequire\([^)]*\)\(\s*['"]([^'"]+)['"]\s*\)/g,
          ),
        ].map((m) => m[1]),
      ];
    };

    const sourceCache = new Map<string, string>();

    const readCached = async (file: string): Promise<string> => {
      const hit = sourceCache.get(file);

      if (hit !== undefined) return hit;

      const text = await readFile(file, 'utf8');
      sourceCache.set(file, text);

      return text;
    };

    const isViteSpecifier = (spec: string): boolean =>
      spec === 'vite' ||
      spec.startsWith('vite/') ||
      spec === 'ui-router-server/vite';

    const reachesVite = async (
      file: string,
      seen: Set<string>,
    ): Promise<boolean> => {
      if (viteEntries.has(file)) return true;

      if (seen.has(file)) return false;

      seen.add(file);

      let source: string;

      try {
        source = await readCached(file);
      } catch (error) {
        if (
          error instanceof Error &&
          'code' in error &&
          error.code === 'ENOENT' &&
          file.startsWith(`${path.join(pkgDir, 'dist')}${path.sep}`)
        ) {
          return false;
        }

        throw error;
      }

      for (const spec of specifiersOf(source)) {
        if (isViteSpecifier(spec)) return true;

        if (!spec.startsWith('.')) continue;

        const resolved = path.resolve(path.dirname(file), spec);

        if (await reachesVite(resolved, seen)) return true;
      }

      return false;
    };

    const testFiles = (await readdir(testDir, { recursive: true }))
      .map((name) => (path.sep === '/' ? name : name.replaceAll(path.sep, '/')))
      .filter((name) => name.endsWith('.test.ts'))
      .sort();

    const expected: string[] = [];

    for (const name of testFiles) {
      if (await reachesVite(path.join(testDir, name), new Set())) {
        expected.push(`test/${name}`);
      }
    }

    assert.deepEqual([...listed].sort(), expected);
  });
});
