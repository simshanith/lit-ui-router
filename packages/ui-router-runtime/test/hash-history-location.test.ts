import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BrowserLocationConfig,
  HashHistoryLocationService,
  hashHistoryLocationPlugin,
} from '../src/location-hash-history.ts';
import type {
  BrowserWindow,
  HashLocationRouter,
} from '../src/location-hash-history.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';
import type { UrlChangeEvent } from '../src/url-service.ts';
import { createFakeBrowser, withBrowserGlobals } from './fake-browser.ts';

const prefixed = (prefix = ''): HashLocationRouter => ({
  urlService: { config: { hashPrefix: () => prefix } },
});

const setup = (href: string, baseHref?: string) => {
  const fake = createFakeBrowser(href, baseHref);
  const router = new UIRouter();

  const plugin = router.plugin(hashHistoryLocationPlugin, {
    window: fake.window,
  });

  router.plugin(urlRulesPlugin);

  return { fake, router, plugin };
};

describe('hashHistoryLocationPlugin', () => {
  it("reads the url from the fragment, as the hash location does, with core's hash-mode config", () => {
    const { router, plugin } = setup(
      'https://example.test/app/page?x=1#/users/42?q=a&q=b&flag#top',
    );

    assert.equal(plugin.name, 'vanilla.hashHistoryLocation');
    assert.ok(plugin.service instanceof HashHistoryLocationService);
    assert.ok(plugin.configuration instanceof BrowserLocationConfig);
    assert.equal(router.urlService!.config.html5Mode(), false);
    assert.equal(router.urlService!.config.baseHref(), '/app/page');
    assert.equal(router.urlService!.path(), '/users/42');
    assert.deepEqual(router.urlService!.search(), {
      q: ['a', 'b'],
      flag: '',
    });
    assert.equal(router.urlService!.hash(), 'top');
    assert.equal(router.urlService!.url(), '/users/42?q=a&q=b&flag=#top');

    router.stateRegistry.register({ name: 'item', url: '/items/:id?q' });
    assert.equal(
      router.stateService.href('item', { id: '7', q: 'hi' }),
      '#/items/7?q=hi',
    );

    router.dispose();
  });

  it('writes with replaceState and pushState on the page path, carrying state, and notifies as push-state does', () => {
    // A <base href> that is not the page path: the write keeps the page's own.
    const { fake, router } = setup(
      'https://example.test/app/page?x=1#/a',
      'https://example.test/',
    );

    const seen: UrlChangeEvent[] = [];
    router.urlService!.onChange((event) => seen.push(event));

    // Default replace = true.
    router.urlService!.url('/items?k=1#sec');

    const state = { scroll: 20 };
    router.urlService!.url('/detail', false, state);
    // No-op write when the url is unchanged.
    router.urlService!.url('/detail', false);

    assert.deepEqual(fake.calls, [
      {
        method: 'replaceState',
        state: null,
        title: '',
        url: '/app/page?x=1#/items?k=1#sec',
      },
      {
        method: 'pushState',
        state,
        title: '',
        url: '/app/page?x=1#/detail',
      },
    ]);
    assert.deepEqual(seen, [{ url: '/items?k=1#sec' }, { url: '/detail' }]);
    assert.equal(fake.window.location.pathname, '/app/page');
    assert.equal(router.urlService!.url(), '/detail');

    router.dispose();
  });

  it('keeps a write on this origin when the page path starts with //', () => {
    const { fake, router } = setup('https://example.test//evil.test/#/a');

    router.urlService!.url('/b', false);
    assert.equal(fake.calls.at(-1)?.url, '/evil.test/#/b');

    router.dispose();
  });

  it('reads, writes and formats hrefs with the hash prefix', () => {
    const { fake, router } = setup('https://example.test/#!/a/1');
    router.urlService!.config.hashPrefix('!');
    router.stateRegistry.register({ name: 'a', url: '/a/:id' });

    assert.equal(router.urlService!.path(), '/a/1');
    assert.equal(router.stateService.href('a', { id: '2' }), '#!/a/2');

    router.urlService!.url('/a/2', false);
    assert.equal(fake.calls.at(-1)?.url, '/#!/a/2');
    assert.equal(router.urlService!.path(), '/a/2');

    router.dispose();
  });

  it('reports popstate, which a #/x link click fires, and syncs it to a state', async () => {
    const { fake, router } = setup('https://example.test/#/a');
    router.stateRegistry.register({ name: 'a', url: '/a' });
    router.stateRegistry.register({ name: 'b', url: '/b' });
    router.urlService!.listen();
    await router.stateService.go('a');

    const success = new Promise<void>((resolve) => {
      router.transitionService.onSuccess({ to: 'b' }, () => resolve());
    });

    fake.setLocation('https://example.test/#/b');
    fake.firePopState();
    await success;

    assert.equal(router.globals.current.name, 'b');
    router.dispose();
  });

  it('rolls a rejected url back with a quiet pushState, so a rejected Back keeps its entry', async () => {
    const { fake, router, plugin } = setup('https://example.test/#/a');
    router.stateRegistry.register({ name: 'a', url: '/a' });
    router.stateRegistry.register({ name: 'b', url: '/b' });

    const synced: string[] = [];
    router.urlService!.onChange((event) => {
      synced.push(router.urlService!.url());
      router.urlService!.sync(event);
    });

    await router.stateService.go('a');
    await router.stateService.go('b');
    router.transitionService.onBefore({ from: 'b' }, () => false);

    let rejected: Promise<unknown> | undefined;
    router.transitionService.onCreate({}, (transition) => {
      rejected = transition.promise;
    });

    fake.calls.length = 0;
    synced.length = 0;
    // Back to a.
    fake.setLocation('https://example.test/#/a');
    fake.firePopState();
    await assert.rejects(rejected!);

    assert.deepEqual(fake.calls, [
      { method: 'pushState', state: null, title: '', url: '/#/b' },
    ]);
    // pushState fires no popstate, and the rollback notifies nothing.
    assert.deepEqual(synced, ['/a']);
    assert.equal(router.urlService!.url(), '/b');
    assert.equal(router.globals.current.name, 'b');

    // A rollback to the url already current writes nothing.
    const { service } = plugin;
    assert.ok(service instanceof HashHistoryLocationService);
    assert.equal(service.rollback('/b'), true);
    assert.equal(fake.calls.length, 1);

    router.dispose();
  });

  it('builds a service class the caller passes, or installs a hand-built instance', () => {
    const fake = createFakeBrowser('https://example.test/#/a');
    const built: unknown[] = [];

    class Logged extends HashHistoryLocationService {
      constructor(router: HashLocationRouter, window: BrowserWindow) {
        super(router, window);
        built.push(window);
      }
    }

    const router1 = new UIRouter();

    const plugin1 = router1.plugin(hashHistoryLocationPlugin, {
      window: fake.window,
      service: Logged,
    });

    assert.ok(plugin1.service instanceof Logged);
    assert.deepEqual(built, [fake.window]);
    router1.dispose();

    const router2 = new UIRouter();
    const instance = new HashHistoryLocationService(router2, fake.window);

    const plugin2 = router2.plugin(hashHistoryLocationPlugin, {
      window: fake.window,
      service: instance,
    });

    assert.equal(plugin2.service, instance);
    assert.equal(router2.urlService!.path(), '/a');
    router2.dispose();
  });

  it("reads globalThis's window, and the baseHref and document options", () => {
    const fake = createFakeBrowser(
      'https://example.test/app/page#/x',
      'https://example.test/app/',
    );

    withBrowserGlobals(fake, () => {
      const router = new UIRouter();
      router.plugin(hashHistoryLocationPlugin);

      assert.equal(router.urlService!.config.baseHref(), '/app/');
      assert.equal(router.urlService!.path(), '/x');
      router.urlService!.url('/y', false);
      assert.equal(fake.calls.at(-1)?.url, '/app/page#/y');
      router.dispose();
    });

    const router = new UIRouter();

    router.plugin(hashHistoryLocationPlugin, {
      window: fake.window,
      baseHref: '/given/',
    });

    assert.equal(router.urlService!.config.baseHref(), '/given/');
    router.dispose();
  });

  it('drops listeners on dispose without calling them, and stops listening to popstate', () => {
    const fake = createFakeBrowser('https://example.test/#/a');
    const service = new HashHistoryLocationService(prefixed(), fake.window);
    let calls = 0;
    service.onChange(() => calls++);

    assert.equal(fake.popStateListeners.size, 1);
    service.dispose();
    assert.equal(fake.popStateListeners.size, 0);
    assert.equal(calls, 0);
  });

  it('notifies a listener added mid-notify only on the next change, as push-state does', () => {
    const fake = createFakeBrowser('https://example.test/#/a');
    const service = new HashHistoryLocationService(prefixed(), fake.window);
    const seen: string[] = [];

    const stop = service.onChange(() => {
      seen.push('first');
      stop();
      service.onChange(() => seen.push('late'));
    });

    fake.firePopState();
    fake.firePopState();
    assert.deepEqual(seen, ['first', 'late']);
    service.dispose();
  });
});
