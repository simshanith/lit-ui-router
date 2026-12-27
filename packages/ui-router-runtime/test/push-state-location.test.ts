import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  pushStateLocationPlugin as corePushStateLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
} from '@uirouter/core';

import { BrowserLocationConfig } from '../src/browser-location.ts';
import type {
  BrowserLocation,
  BrowserWindow,
} from '../src/browser-location.ts';
import {
  PushStateLocationService,
  pushStateLocationPlugin,
} from '../src/location-push-state.ts';
import type { BrowserLocationRouter } from '../src/location-push-state.ts';
import {
  MemoryLocationConfig,
  MemoryLocationService,
} from '../src/memory-location.ts';
import { RejectType } from '../src/rejection.ts';
import { UIRouter } from '../src/router.ts';
import type { Transition } from '../src/transition.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';
import { installLocation } from '../src/url-service.ts';
import type { UrlChangeEvent } from '../src/url-service.ts';
import { createFakeBrowser, withBrowserGlobals } from './fake-browser.ts';

// The first transition of a redirect chain, without Transition#originalTransition (compat only).
const firstOf = (transition: Transition): Transition => {
  let first = transition;

  for (let from = first.redirectedFrom(); from; from = from.redirectedFrom())
    first = from;

  return first;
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

  it("reads <base href> once, and keeps a base href set or passed as given, as core's", () => {
    const fake = createFakeBrowser(
      'https://example.test/app/home',
      'https://example.test/app/',
    );

    const cfg = new BrowserLocationConfig(true, {
      location: fake.window.location,
      document: fake.document,
    });

    assert.equal(cfg.baseHref(), '/app/');
    // Changing the DOM tag after the first read keeps the cached value, as core does.
    fake.setBaseHref('https://example.test/other/');
    assert.equal(cfg.baseHref(), '/app/');

    assert.equal(
      cfg.baseHref('https://example.test/v2/'),
      'https://example.test/v2/',
    );
    assert.equal(cfg.baseHref(), 'https://example.test/v2/');

    const explicit = new BrowserLocationConfig(true, {
      location: fake.window.location,
      document: fake.document,
      baseHref: '/override/',
    });

    assert.equal(explicit.baseHref(), '/override/');
  });

  it("reads globalThis's location and document when no location is passed", () => {
    const fake = createFakeBrowser(
      'https://global.example.test/app/page',
      'https://global.example.test/app/',
    );

    withBrowserGlobals(fake, () => {
      const cfg = new BrowserLocationConfig(true);

      assert.equal(cfg.host(), 'global.example.test');
      assert.equal(cfg.baseHref(), '/app/');
    });
  });

  it("falls back to '/' for an empty pathname outside html5 mode, as core's", () => {
    const location: BrowserLocation = {
      pathname: '',
      search: '',
      hash: '',
      protocol: 'file:',
      hostname: '',
      port: '',
    };

    assert.equal(
      new BrowserLocationConfig(false, { location }).baseHref(),
      '/',
    );
  });
});

describe('pushStateLocationPlugin', () => {
  it('throws outside a browser when no window is passed', () => {
    const router = new UIRouter();

    assert.throws(() => router.plugin(pushStateLocationPlugin), TypeError);
  });

  it('passes state through to pushState and replaceState, defaulting state to null and replace to true', () => {
    const fake = createFakeBrowser('https://example.test/start');
    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, { window: fake.window });

    assert.equal(router.urlService!.url('/first'), '/first');
    assert.deepEqual(fake.calls, [
      { method: 'replaceState', state: null, title: '', url: '/first' },
    ]);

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

  it('notifies onChange listeners on popstate and url writes', () => {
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

  it('drops its listeners on dispose without calling them, unlike core', () => {
    const fake = createFakeBrowser('https://example.test/a');
    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, { window: fake.window });

    const calls: unknown[] = [];
    router.urlService!.onChange((event) => calls.push(event));

    router.dispose();
    fake.firePopState({});

    assert.deepEqual(calls, []);
  });

  it('notifies no later listener once a listener disposes the router', () => {
    const fake = createFakeBrowser('https://example.test/a');
    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, { window: fake.window });

    const calls: string[] = [];

    router.urlService!.onChange(() => {
      calls.push('first');
      router.dispose();
    });

    router.urlService!.onChange(() => calls.push('second'));
    router.urlService!.url('/b');

    assert.deepEqual(calls, ['first']);
  });

  it('builds url() from path(), search() and hash(), so an override agrees with urlService.parts()', () => {
    class FixedHash extends PushStateLocationService {
      override hash(): string {
        return 'pinned';
      }
    }

    const fake = createFakeBrowser('https://example.test/a?x=1#h');
    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, {
      window: fake.window,
      service: FixedHash,
    });

    assert.equal(router.urlService!.url(), '/a?x=1#pinned');
    assert.equal(router.urlService!.parts().hash, 'pinned');
  });

  it('builds a service class it is given with the router and window', () => {
    const built: [BrowserLocationRouter, BrowserWindow][] = [];

    class Recorded extends PushStateLocationService {
      constructor(router: BrowserLocationRouter, window: BrowserWindow) {
        super(router, window);
        built.push([router, window]);
      }
    }

    const fake = createFakeBrowser('https://example.test/a');
    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, {
      window: fake.window,
      service: Recorded,
    });

    assert.ok(router.locationService instanceof Recorded);
    assert.deepEqual(built, [[router, fake.window]]);
    assert.equal(router.urlService!.url(), '/a');
  });

  it('installs a service built by hand', () => {
    const fake = createFakeBrowser('https://example.test/a');
    const router = new UIRouter();
    const service = new PushStateLocationService(router, fake.window);

    const plugin = router.plugin(pushStateLocationPlugin, {
      window: fake.window,
      service,
    });

    assert.equal(router.locationService, service);
    assert.equal(plugin.service, service);
    assert.equal(router.urlService!.url('/b'), '/b');

    router.dispose();
    assert.equal(fake.popStateListeners.size, 0);
  });

  it("reads the url config live, as core's service does", () => {
    const fake = createFakeBrowser('https://example.test/app/a');
    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, { window: fake.window });

    assert.equal(router.urlService!.path(), '/app/a');

    router.urlService!.config.baseHref = () => '/app/';
    assert.equal(router.urlService!.path(), '/a');
  });

  it('integrates with transitions, urlRulesPlugin, baseHref, and the replace rollback', async () => {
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

    // No rollback on the push-state service: core's replace, so [B, B].
    assert.equal(fake.calls.at(-1)?.method, 'replaceState');
    assert.equal(fake.calls.at(-1)?.url, '/app/item/42?tab=info');
    assert.equal(router.urlService!.url(), '/item/42?tab=info');

    router.dispose();
    assert.equal(fake.popStateListeners.size, 0);
  });

  it('installs without compiling state urls, which url rules then compile', () => {
    const fake = createFakeBrowser('https://example.test/');
    const router = new UIRouter();
    router.stateRegistry.register({ name: 'bad', url: '/bad/:dup/:dup' });
    router.plugin(pushStateLocationPlugin, { window: fake.window });

    assert.equal(router.stateService.href('bad', {}), null);
    assert.throws(() => router.plugin(urlRulesPlugin), {
      message: /Duplicate parameter name 'dup'/,
    });

    router.dispose();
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

describe('LocationServices.rollback', () => {
  type Handle = (url: string, transition: Transition) => boolean | void;

  const setup = (handle: Handle) => {
    const fake = createFakeBrowser('https://example.test/');
    const rollbacks: { url: string; transition: Transition }[] = [];

    class RollingBack extends PushStateLocationService {
      rollback(url: string, transition: Transition): boolean | void {
        rollbacks.push({ url, transition });

        return handle(url, transition);
      }
    }

    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, {
      window: fake.window,
      service: RollingBack,
    });
    router.plugin(urlRulesPlugin);

    for (const name of ['a', 'b', 'c'])
      router.stateRegistry.register({ name, url: `/${name}` });

    // The url changes as a Back would: no write, no notify.
    const browse = (url: string) => {
      fake.setLocation(`https://example.test${url}`);
      fake.calls.length = 0;
    };

    return { router, fake, rollbacks, browse, RollingBack };
  };

  it('offers the aborted transition and the last good url, and skips the replace when it returns true', async () => {
    const { router, fake, rollbacks, browse } = setup(() => true);

    await router.stateService.go('a');
    assert.equal(rollbacks.length, 0);

    router.transitionService.onBefore({ to: 'b' }, () => false);
    browse('/b');

    const promise = router.stateService.transitionTo(
      'b',
      {},
      { source: 'url' },
    );

    await assert.rejects(promise);

    assert.equal(rollbacks.length, 1);
    assert.equal(rollbacks[0].url, '/a');
    assert.equal(rollbacks[0].transition, promise.transition);
    assert.equal(rollbacks[0].transition.error()?.type, RejectType.ABORTED);
    assert.deepEqual(fake.calls, []);
    assert.equal(router.urlService!.url(), '/b');
  });

  it('falls back to the replace when it returns false or nothing', async () => {
    for (const outcome of [false, undefined] as const) {
      const { router, fake, rollbacks, browse } = setup(() => outcome);

      await router.stateService.go('a');
      router.transitionService.onBefore({ to: 'b' }, () => false);
      browse('/b');

      await assert.rejects(
        router.stateService.transitionTo('b', {}, { source: 'url' }),
      );

      assert.equal(rollbacks.length, 1);
      assert.deepEqual(
        fake.calls.map(({ method, url }) => [method, url]),
        [['replaceState', '/a']],
      );
      assert.equal(router.urlService!.url(), '/a');
    }
  });

  it('offers an ignored transition too, so the service can tell IGNORED from ABORTED', async () => {
    const { router, fake, rollbacks, browse } = setup(
      (_url, transition) => transition.error()?.type === RejectType.ABORTED,
    );

    await router.stateService.go('a');
    browse('/a?extra=1');

    const promise = router.stateService.transitionTo(
      'a',
      {},
      { source: 'url' },
    );

    await promise;

    assert.equal(rollbacks.length, 1);
    assert.equal(rollbacks[0].transition, promise.transition);
    assert.equal(rollbacks[0].transition.error()?.type, RejectType.IGNORED);
    assert.deepEqual(
      fake.calls.map(({ method, url }) => [method, url]),
      [['replaceState', '/a']],
    );
  });

  it("offers a redirect's last transition, whose chain starts from the url", async () => {
    const { router, rollbacks, browse } = setup(() => true);

    await router.stateService.go('a');
    router.transitionService.onBefore({ to: 'b' }, (trans) =>
      trans.router.stateService.target('c'),
    );
    router.transitionService.onBefore({ to: 'c' }, () => false);
    browse('/b');

    await assert.rejects(
      router.stateService.transitionTo('b', {}, { source: 'url' }),
    );

    assert.equal(rollbacks.length, 1);
    const { url, transition } = rollbacks[0];
    assert.equal(url, '/a');
    assert.equal(transition.to().name, 'c');
    assert.equal(firstOf(transition).options().source, 'url');
  });

  it('is not offered on a read or a put-back with no transition, and is offered an unchanged url', async () => {
    const { router, fake, rollbacks, browse } = setup(() => true);

    await router.stateService.go('a');
    router.urlService!._update!(true);

    router.transitionService.onBefore({ to: 'b' }, () => false);
    // A rollback in flight may still be about to change an unchanged url.
    await assert.rejects(router.stateService.go('b'));
    assert.equal(rollbacks.length, 1);
    assert.equal(rollbacks[0].url, '/a');

    browse('/b');
    router.urlService!._update!();

    assert.equal(rollbacks.length, 1);
    assert.deepEqual(
      fake.calls.map(({ method, url }) => [method, url]),
      [['replaceState', '/a']],
    );
  });

  it('is offered once per rejection after a second browser location installs', async () => {
    // Declining shows a second install replaces the dispatch rather than stacking it.
    const { router, fake, rollbacks, browse, RollingBack } = setup(() => false);
    const first = router.locationService;

    router.plugin(pushStateLocationPlugin, {
      window: fake.window,
      service: RollingBack,
    });

    assert.notEqual(router.locationService, first);

    await router.stateService.go('a');
    router.transitionService.onBefore({ to: 'b' }, () => false);
    browse('/b');

    await assert.rejects(
      router.stateService.transitionTo('b', {}, { source: 'url' }),
    );

    assert.equal(rollbacks.length, 1);
    assert.deepEqual(
      fake.calls.map(({ method, url }) => [method, url]),
      [['replaceState', '/a']],
    );
  });

  it('is not offered to a service the runtime did not brand, nor under the memory location', async () => {
    let offered = 0;

    class Foreign extends MemoryLocationService {
      rollback(): boolean {
        offered++;

        return true;
      }
    }

    const fake = createFakeBrowser('https://example.test/');
    const browser = new UIRouter();
    browser.plugin(pushStateLocationPlugin, {
      window: fake.window,
      service: new Foreign(),
    });

    const memory = new UIRouter();
    installLocation(
      memory,
      'memory',
      new Foreign(),
      new MemoryLocationConfig(),
    );

    for (const router of [browser, memory]) {
      router.plugin(urlRulesPlugin);
      router.stateRegistry.register({ name: 'a', url: '/a' });
      router.stateRegistry.register({ name: 'b', url: '/b' });
      await router.stateService.go('a');
      router.transitionService.onBefore({ to: 'b' }, () => false);
      router.locationService!.url('/b');

      await assert.rejects(
        router.stateService.transitionTo('b', {}, { source: 'url' }),
      );

      assert.equal(router.urlService!.url(), '/a');
    }

    assert.equal(offered, 0);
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
        runtime.plugin(urlRulesPlugin);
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
