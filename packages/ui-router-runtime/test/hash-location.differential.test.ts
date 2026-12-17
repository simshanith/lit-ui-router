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

  it('formats prefixed hrefs as core, but reads them back where core does not', async () => {
    const read = async (router: Router, window: Window) => {
      router.urlService!.config.hashPrefix('!');
      router.stateRegistry.register({ name: 'a', url: '/a/:id' });
      const href = router.stateService.href('a', { id: '1' });

      window.location.hash = href!;
      await settle(window);
      const path = router.urlService!.path();
      router.dispose();

      return { href, path };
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

    assert.deepEqual(core, { href: '#!/a/1', path: '!/a/1' });
    assert.deepEqual(runtime, { href: '#!/a/1', path: '/a/1' });
  });
});
