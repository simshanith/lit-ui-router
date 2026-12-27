import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';

import {
  hashLocationPlugin as coreHashLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type { Window } from 'happy-dom';

import { hashLocationPlugin } from '../src/location-hash.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';
import { createWindow, settle, withWindowGlobals } from './happy-window.ts';

// Both routers run on a happy-dom window each: core's through globalThis, the runtime's through it too, or passed.

const windows: Window[] = [];

after(() => Promise.all(windows.map((window) => window.happyDOM.close())));

const open = (href: string, baseHref?: string): Window => {
  const window = createWindow(href, baseHref);
  windows.push(window);

  return window;
};

type Router = CoreRouter | UIRouter;

const CASES: readonly {
  label: string;
  startHref: string;
  baseTag?: string;
}[] = [
  { label: 'no hash', startHref: 'https://example.test/' },
  { label: 'a bare #', startHref: 'https://example.test/#' },
  {
    label: 'a hash url with query and hash',
    startHref: 'https://example.test/app/index.html#/users/1?q=a&q=b#sec',
  },
  {
    label: 'a non-default port and <base href>',
    startHref: 'http://localhost:8080/app/page#/a/3',
    baseTag: '/app/',
  },
  {
    label: 'an empty <base href>',
    startHref: 'https://example.test/sub/dir#/a/1?q=x',
    baseTag: '',
  },
  {
    label: 'a page query before the hash',
    startHref: 'https://example.test/app/?x=1#/a/2?q=y',
  },
  {
    label: 'a percent-encoded hash',
    startHref: 'https://example.test/#/a/x%20y?q=%26%3D#s%20t',
  },
  {
    label: 'a non-ASCII hash',
    startHref: 'https://example.test/#/a/café?q=日本',
  },
];

const snapshot = (router: Router) => {
  const urlService = router.urlService!;
  const { config } = urlService;

  return {
    html5Mode: config.html5Mode(),
    hashPrefix: config.hashPrefix(),
    protocol: config.protocol(),
    host: config.host(),
    port: config.port(),
    baseHref: config.baseHref(),
    path: urlService.path(),
    search: urlService.search(),
    hash: urlService.hash(),
    url: urlService.url(),
  };
};

// Push writes only: a replace write diverges on purpose, and happy-dom's replace() adds an entry anyway.
const scenario = async (router: Router, window: Window) => {
  const seen: string[] = [];
  router.urlService!.onChange(() => seen.push(router.urlService!.url()));
  router.stateRegistry.register({ name: 'a', url: '/a/:id?q' });

  const initial = snapshot(router);

  const writes = [
    router.urlService!.url('/a/7?q=hi#h', false),
    router.urlService!.url('rel/path?k=1&k=2', false),
    router.urlService!.url('/a/7?q=hi#h', false),
  ];

  const notifiedOnWrite = [...seen];
  await settle(window);

  window.location.hash = '#/a/9?q=back';
  await settle(window);

  const hrefs = [
    router.stateService.href('a', { id: '9', q: 'ok' }),
    router.stateService.href('a', { id: '9', q: 'ok' }, { absolute: true }),
  ];

  await router.stateService.go('a', { id: '5', q: 'go' });
  await settle(window);
  const afterGo = [router.urlService!.url(), window.location.hash];

  const notified = [...seen];
  // Core's dispose calls each listener once more; the runtime's doesn't.
  router.dispose();

  return {
    initial,
    writes,
    notifiedOnWrite,
    notified,
    hrefs,
    afterGo,
    final: snapshot(router),
  };
};

const runCore = (window: Window) =>
  withWindowGlobals(window, () => {
    const core = new CoreRouter();
    core.plugin(servicesPlugin);
    core.plugin(coreHashLocationPlugin);

    return scenario(core, window);
  });

const runtimeRouter = (window?: Window): UIRouter => {
  const runtime = new UIRouter();
  runtime.plugin(hashLocationPlugin, window ? { window } : undefined);
  runtime.plugin(urlRulesPlugin);

  return runtime;
};

describe('differential: hashLocationPlugin vs @uirouter/core', () => {
  for (const { label, startHref, baseTag } of CASES) {
    it(`matches core reads, writes, hashchange notifies and hrefs for ${label}`, async () => {
      const core = await runCore(open(startHref, baseTag));

      const globalWindow = open(startHref, baseTag);

      const runtimeGlobal = await withWindowGlobals(globalWindow, () =>
        scenario(runtimeRouter(), globalWindow),
      );

      assert.deepEqual(runtimeGlobal, core);

      const passedWindow = open(startHref, baseTag);

      assert.deepEqual(
        await scenario(runtimeRouter(passedWindow), passedWindow),
        core,
      );
    });
  }

  it('formats prefixed hrefs as core, but reads and writes them where core does not', async () => {
    const read = async (router: Router, window: Window) => {
      router.urlService!.config.hashPrefix('!');
      router.stateRegistry.register({ name: 'a', url: '/a/:id' });
      const href = router.stateService.href('a', { id: '1' });

      const absolute = router.stateService.href(
        'a',
        { id: '1' },
        { absolute: true },
      );

      window.location.hash = href!;
      await settle(window);
      const path = router.urlService!.path();

      router.urlService!.url('/a/2', false);
      const written = window.location.hash;
      router.dispose();

      return { href, absolute, path, written };
    };

    const coreWindow = open('https://example.test/');

    const core = await withWindowGlobals(coreWindow, () => {
      const router = new CoreRouter();
      router.plugin(servicesPlugin);
      router.plugin(coreHashLocationPlugin);

      return read(router, coreWindow);
    });

    const runtimeWindow = open('https://example.test/');
    const runtime = await read(runtimeRouter(runtimeWindow), runtimeWindow);

    // Core's service neither strips the prefix on read nor adds it on write, so its own links match no state.
    assert.deepEqual(core, {
      href: '#!/a/1',
      absolute: 'https://example.test/#!/a/1',
      path: '!/a/1',
      written: '#/a/2',
    });
    assert.deepEqual(runtime, {
      href: '#!/a/1',
      absolute: 'https://example.test/#!/a/1',
      path: '/a/1',
      written: '#!/a/2',
    });
  });

  for (const [label, rule] of [
    ['otherwise()', 'otherwise'],
    ['a redirect', 'redirect'],
  ] as const) {
    it(`syncs the url on load with ${label} to the same state and url as core`, async () => {
      const load = async (router: Router, window: Window) => {
        router.stateRegistry.register({ name: 'home', url: '/home' });
        router.stateRegistry.register({
          name: 'old',
          url: '/old',
          redirectTo: 'home',
        });

        if (rule === 'otherwise') router.urlService!.rules!.otherwise('/home');
        // Core's listen(), by hand: otherwise() writes the url, and its hashchange syncs.
        router.urlService!.onChange((event) => router.urlService!.sync(event));

        const success = new Promise<void>((resolve) => {
          router.transitionService.onSuccess({}, () => resolve());
        });

        router.urlService!.sync();
        await success;
        await settle(window);

        const result = {
          state: router.globals.current.name,
          url: router.urlService!.url(),
          hash: window.location.hash,
        };

        router.dispose();

        return result;
      };

      const start = rule === 'otherwise' ? '#/nowhere' : '#/old';
      const coreWindow = open(`https://example.test/app/${start}`, '/');

      const core = await withWindowGlobals(coreWindow, () => {
        const router = new CoreRouter();
        router.plugin(servicesPlugin);
        router.plugin(coreHashLocationPlugin);

        return load(router, coreWindow);
      });

      const runtimeWindow = open(`https://example.test/app/${start}`, '/');
      const runtime = await load(runtimeRouter(runtimeWindow), runtimeWindow);

      // Core adds an entry where the runtime replaces one; happy-dom's replace() adds one too, so the unit tests cover that.
      assert.deepEqual(runtime, core);
      assert.deepEqual(runtime, {
        state: 'home',
        url: '/home',
        hash: '#/home',
      });
    });
  }
});
