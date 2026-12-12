import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  pushStateLocationPlugin as corePushStateLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
} from '@uirouter/core';

import { BrowserLocationConfig } from '../src/browser-location.ts';
import type {
  BrowserDocument,
  BrowserHistory,
  BrowserWindow,
} from '../src/browser-location.ts';
import { pushStateLocationPlugin } from '../src/location-push-state.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';
import type { UrlChangeEvent } from '../src/url-service.ts';

interface HistoryCall {
  readonly method: 'pushState' | 'replaceState';
  readonly state: unknown;
  readonly title: string;
  readonly url: string | undefined;
}

interface FakeBrowser {
  readonly window: BrowserWindow;
  readonly document: BrowserDocument;
  readonly calls: HistoryCall[];
  readonly popStateListeners: Set<(event: UrlChangeEvent) => void>;
  setLocation(href: string): void;
  setBaseHref(href: string | undefined): void;
  firePopState(event?: UrlChangeEvent): void;
}

const createFakeBrowser = (
  initialHref = 'https://example.test/',
  initialBaseHref?: string,
): FakeBrowser => {
  let current = new URL(initialHref);
  let baseHref = initialBaseHref;
  const calls: HistoryCall[] = [];
  const popStateListeners = new Set<(event: UrlChangeEvent) => void>();

  const updateUrl = (raw?: string) => {
    if (raw === undefined || raw === '') return;

    current = new URL(raw, current.origin);
  };

  const location = {
    get pathname() {
      return current.pathname;
    },
    get search() {
      return current.search;
    },
    get hash() {
      return current.hash;
    },
    get protocol() {
      return current.protocol;
    },
    get hostname() {
      return current.hostname;
    },
    get port() {
      return current.port;
    },
  };

  const history: BrowserHistory = {
    pushState(state, title, url) {
      calls.push({ method: 'pushState', state, title, url });
      updateUrl(url);
    },
    replaceState(state, title, url) {
      calls.push({ method: 'replaceState', state, title, url });
      updateUrl(url);
    },
  };

  const document: BrowserDocument = {
    getElementsByTagName() {
      return baseHref === undefined ? [] : [{ href: baseHref }];
    },
  };

  const window: BrowserWindow = {
    location,
    history,
    document,
    addEventListener(_type, listener) {
      popStateListeners.add(listener);
    },
    removeEventListener(_type, listener) {
      popStateListeners.delete(listener);
    },
  };

  return {
    window,
    document,
    calls,
    popStateListeners,
    setLocation(href: string) {
      current = new URL(href);
    },
    setBaseHref(href: string | undefined) {
      baseHref = href;
    },
    firePopState(event: UrlChangeEvent = {}) {
      for (const listener of [...popStateListeners]) listener(event);
    },
  };
};

// Temporarily binds a fake browser onto globalThis so @uirouter/core's pushState plugin can run in Node.
const withBrowserGlobals = <T>(fake: FakeBrowser, run: () => T): T => {
  const keys = [
    'location',
    'history',
    'document',
    'addEventListener',
    'removeEventListener',
  ] as const;

  // SAFETY: globalThis accepts arbitrary property descriptors for test harness restoration.
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- dynamic globalThis snapshot/restore
  const host = globalThis as Record<string, unknown>;

  const saved = new Map<string, PropertyDescriptor | undefined>();

  for (const key of keys) {
    saved.set(key, Object.getOwnPropertyDescriptor(host, key));
    Object.defineProperty(host, key, {
      value: fake.window[key],
      configurable: true,
      writable: true,
    });
  }

  try {
    return run();
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(host, key, descriptor);
      else delete host[key];
    }
  }
};

describe('BrowserLocationConfig', () => {
  it('reads protocol, host, port defaults, hashPrefix, and baseHref from injected host', () => {
    const https = createFakeBrowser('https://app.example.test/x');

    const cfg = new BrowserLocationConfig(true, {
      location: https.window.location,
      document: https.document,
    });

    assert.equal(cfg.html5Mode(), true);
    assert.equal(cfg.protocol(), 'https');
    assert.equal(cfg.host(), 'app.example.test');
    assert.equal(cfg.port(), 443);
    assert.equal(cfg.baseHref(), '/');
    assert.equal(cfg.hashPrefix(), '');
    assert.equal(cfg.hashPrefix('!'), '!');
    assert.equal(cfg.hashPrefix(), '!');

    const http = createFakeBrowser('http://localhost/x');

    const httpCfg = new BrowserLocationConfig(false, {
      location: http.window.location,
      document: http.document,
    });

    assert.equal(httpCfg.html5Mode(), false);
    assert.equal(httpCfg.protocol(), 'http');
    assert.equal(httpCfg.port(), 80);
    assert.equal(httpCfg.baseHref(), '/x');

    const customPort = createFakeBrowser('https://localhost:8443/');

    const portCfg = new BrowserLocationConfig(true, {
      location: customPort.window.location,
      document: customPort.document,
    });

    assert.equal(portCfg.port(), 8443);
    portCfg.dispose();
  });

  it('caches baseHref lazily and normalizes full-url baseHref options and setter values', () => {
    const fake = createFakeBrowser(
      'https://example.test/app/home',
      'https://example.test/app/',
    );

    const cfg = new BrowserLocationConfig(true, {
      location: fake.window.location,
      document: fake.document,
    });

    assert.equal(cfg.baseHref(), '/app/');
    // Changing the DOM tag after lazy read keeps the cached value, as core does.
    fake.setBaseHref('https://example.test/other/');
    assert.equal(cfg.baseHref(), '/app/');

    // Explicit setter updates and strips any origin.
    assert.equal(cfg.baseHref('https://example.test/v2/'), '/v2/');
    assert.equal(cfg.baseHref(), '/v2/');

    // Constructor option overrides without consulting <base>.
    const explicit = new BrowserLocationConfig(true, {
      location: fake.window.location,
      document: fake.document,
      baseHref: 'https://example.test/override/',
    });

    assert.equal(explicit.baseHref(), '/override/');
  });

  it('throws when no location object is available', () => {
    assert.throws(() => new BrowserLocationConfig(true), {
      message: /requires a browser location object/,
    });
  });
});

describe('pushStateLocationPlugin', () => {
  it('throws in a non-browser environment when window is omitted', () => {
    const router = new UIRouter();

    assert.throws(() => router.plugin(pushStateLocationPlugin), {
      message: /requires a browser window/,
    });
  });

  it('passes state through to pushState and replaceState, defaulting state to null and replace to true', () => {
    const fake = createFakeBrowser('https://example.test/start');
    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, { window: fake.window });

    // Default replace is true, default state is null.
    assert.equal(router.urlService!.url('/first'), '/first');
    assert.deepEqual(fake.calls, [
      { method: 'replaceState', state: null, title: '', url: '/first' },
    ]);

    // replace: false uses pushState and forwards state.
    const navState = { scroll: 120 };
    assert.equal(
      router.urlService!.url('/second?a=1#top', false, navState),
      '/second?a=1#top',
    );
    assert.deepEqual(fake.calls.at(-1), {
      method: 'pushState',
      state: navState,
      title: '',
      url: '/second?a=1#top',
    });

    // replace: true forwards state too.
    assert.equal(
      router.urlService!.url('/third', true, { replaced: true }),
      '/third',
    );
    assert.deepEqual(fake.calls.at(-1), {
      method: 'replaceState',
      state: { replaced: true },
      title: '',
      url: '/third',
    });

    // Writing the identical url is a no-op (no history write, no listener call).
    const count = fake.calls.length;
    let notified = 0;
    router.urlService!.onChange(() => notified++);
    assert.equal(router.urlService!.url('/third', false, { dup: 1 }), '/third');
    assert.equal(fake.calls.length, count);
    assert.equal(notified, 0);

    router.dispose();
  });

  it('notifies onChange listeners on popstate and url writes, and cleans up on dispose', () => {
    const fake = createFakeBrowser(
      'https://example.test/app/a',
      'https://example.test/app/',
    );

    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, { window: fake.window });

    assert.equal(fake.popStateListeners.size, 1);

    const events: UrlChangeEvent[] = [];
    const off = router.urlService!.onChange((event) => events.push(event));

    router.urlService!.url('/b', false);
    assert.deepEqual(events, [{ url: '/b' }]);

    fake.setLocation('https://example.test/app/a');
    const popEvent: UrlChangeEvent = { defaultPrevented: false };
    fake.firePopState(popEvent);
    assert.equal(events.length, 2);
    assert.equal(events[1], popEvent);

    off();
    fake.firePopState({});
    assert.equal(events.length, 2);

    router.dispose();
    assert.equal(fake.popStateListeners.size, 0);
  });

  it('integrates with transitions, urlRulesPlugin, baseHref, and rollback', async () => {
    const fake = createFakeBrowser(
      'https://example.test/app/',
      'https://example.test/app/',
    );

    const router = new UIRouter();

    const plugin = router.plugin(pushStateLocationPlugin, {
      window: fake.window,
    });

    router.plugin(urlRulesPlugin);

    assert.equal(plugin.name, 'vanilla.pushStateLocation');

    router.stateRegistry.register({ name: 'home', url: '/home' });
    router.stateRegistry.register({ name: 'item', url: '/item/:id?tab' });
    router.stateRegistry.register({ name: 'blocked', url: '/blocked' });
    router.transitionService.onBefore({ to: 'blocked' }, () => false);

    await router.stateService.go('home');
    assert.equal(fake.window.location.pathname, '/app/home');
    assert.equal(fake.calls.at(-1)?.method, 'pushState');

    await router.stateService.go(
      'item',
      { id: '42', tab: 'info' },
      { location: 'replace' },
    );
    assert.equal(fake.window.location.pathname, '/app/item/42');
    assert.equal(fake.window.location.search, '?tab=info');
    assert.equal(fake.calls.at(-1)?.method, 'replaceState');

    // Simulate browser back/forward to /app/blocked and sync.
    fake.setLocation('https://example.test/app/blocked');
    fake.calls.length = 0;

    let rejected: Promise<unknown> | undefined;
    router.transitionService.onCreate({}, (transition) => {
      rejected = transition.promise;
    });

    router.urlService!.sync();
    await assert.rejects(rejected!);

    // Rolled back via replaceState to /app/item/42?tab=info.
    assert.equal(fake.calls.at(-1)?.method, 'replaceState');
    assert.equal(fake.calls.at(-1)?.url, '/app/item/42?tab=info');
    assert.equal(router.urlService!.url(), '/item/42?tab=info');

    router.dispose();
    assert.equal(fake.popStateListeners.size, 0);
  });

  it('removes the popstate listener if state backfill throws during install', () => {
    const fake = createFakeBrowser('https://example.test/');
    const router = new UIRouter();
    router.stateRegistry.register({ name: 'bad', url: '/bad/:dup/:dup' });

    assert.throws(
      () => router.plugin(pushStateLocationPlugin, { window: fake.window }),
      { message: /Duplicate parameter name 'dup'/ },
    );
    assert.equal(fake.popStateListeners.size, 0);
  });

  it('preserves __proto__ query keys safely without prototype pollution', () => {
    const fake = createFakeBrowser(
      'https://example.test/p?__proto__=safe&a=1&a=2&flag',
    );

    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, { window: fake.window });

    const search = router.urlService!.search();
    assert.equal(Object.hasOwn(search, '__proto__'), true);
    assert.equal(search.__proto__, 'safe');
    assert.deepEqual(search.a, ['1', '2']);
    assert.equal(search.flag, '');
    router.dispose();
  });
});

describe('differential: pushStateLocationPlugin vs @uirouter/core', () => {
  const BASE_CASES: readonly {
    label: string;
    baseTag: string | undefined;
    startHref: string;
  }[] = [
    {
      label: 'no base tag',
      baseTag: undefined,
      startHref: 'https://example.test/users/1?q=a&q=b#sec',
    },
    {
      label: 'root base /',
      baseTag: 'https://example.test/',
      startHref: 'https://example.test/',
    },
    {
      label: 'nested base /app/',
      baseTag: 'https://example.test/app/',
      startHref: 'https://example.test/app/',
    },
    {
      label: 'nested base /app/ on subpath',
      baseTag: 'https://example.test/app/',
      startHref: 'https://example.test/app/users/42?x=1&y#top',
    },
    {
      label: 'nested base /app/ on non-matching path',
      baseTag: 'https://example.test/app/',
      startHref: 'https://example.test/other/path',
    },
    {
      label: 'file base /app/index.html exact',
      baseTag: 'https://example.test/app/index.html',
      startHref: 'https://example.test/app/index.html',
    },
    {
      label: 'file base /app/index.html subpath',
      baseTag: 'https://example.test/app/index.html',
      startHref: 'https://example.test/app/docs?v=2#intro',
    },
    {
      label: 'base without trailing slash /app',
      baseTag: 'https://example.test/app',
      startHref: 'https://example.test/docs',
    },
    {
      label: 'protocol-relative base //example.test/sub/',
      baseTag: '//example.test/sub/',
      startHref: 'https://example.test/sub/a/b',
    },
    {
      label: 'empty base href attr',
      baseTag: '',
      startHref: 'http://localhost:8080/hello?k=v',
    },
    {
      label: 'origin-only base http://localhost:8080',
      baseTag: 'http://localhost:8080',
      startHref: 'http://localhost:8080/page',
    },
    {
      label: 'origin-slash base http://localhost:8080/',
      baseTag: 'http://localhost:8080/',
      startHref: 'http://localhost:8080/page',
    },
  ];

  const snapshot = (router: CoreRouter | UIRouter) => {
    const urlService = router.urlService!;
    const { config } = urlService;

    return {
      html5Mode: config.html5Mode(),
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

  for (const { label, baseTag, startHref } of BASE_CASES) {
    it(`matches core reads, writes, and hrefs for ${label}`, () => {
      const coreFake = createFakeBrowser(startHref, baseTag);
      const runtimeFake = createFakeBrowser(startHref, baseTag);

      const coreResult = withBrowserGlobals(coreFake, () => {
        const core = new CoreRouter();
        core.plugin(servicesPlugin);
        core.plugin(corePushStateLocationPlugin);
        core.stateRegistry.register({ name: 'a', url: '/a/:id?q' });

        const initial = snapshot(core);

        const writes = [
          core.urlService.url('/'),
          core.urlService.url('/a/7?q=hi#h', false),
          core.urlService.url('rel/path?k=1&k=2', true),
          core.urlService.url('', false),
          core.urlService.url('/a/1#', true),
        ];

        const hrefs = [
          core.stateService.href('a', { id: '9', q: 'ok' }),
          core.stateService.href('a', { id: '9', q: 'ok' }, { absolute: true }),
        ];

        core.dispose();

        return {
          initial,
          writes,
          hrefs,
          historyCalls: coreFake.calls.map(({ method, url }) => ({
            method,
            url,
          })),
        };
      });

      // Run runtime both through globalThis (zero-arg call) and via explicit window option.
      const runtimeGlobalResult = withBrowserGlobals(runtimeFake, () => {
        const runtime = new UIRouter();
        runtime.plugin(pushStateLocationPlugin);
        runtime.stateRegistry.register({ name: 'a', url: '/a/:id?q' });

        const initial = snapshot(runtime);

        const writes = [
          runtime.urlService!.url('/'),
          runtime.urlService!.url('/a/7?q=hi#h', false),
          runtime.urlService!.url('rel/path?k=1&k=2', true),
          runtime.urlService!.url('', false),
          runtime.urlService!.url('/a/1#', true),
        ];

        const hrefs = [
          runtime.stateService.href('a', { id: '9', q: 'ok' }),
          runtime.stateService.href(
            'a',
            { id: '9', q: 'ok' },
            { absolute: true },
          ),
        ];

        runtime.dispose();

        return {
          initial,
          writes,
          hrefs,
          historyCalls: runtimeFake.calls.map(({ method, url }) => ({
            method,
            url,
          })),
        };
      });

      assert.deepEqual(runtimeGlobalResult, coreResult);
      assert.equal(runtimeFake.popStateListeners.size, 0);
    });
  }
});
