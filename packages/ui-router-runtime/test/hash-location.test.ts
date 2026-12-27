import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';

import type { Window } from 'happy-dom';

import {
  hashLocationPlugin as compatHashLocationPlugin,
  UIRouter as CompatRouter,
} from '../src/compat.ts';
import type { HashLocation, HashWindow } from '../src/location-hash.ts';
import {
  HashLocationService,
  hashLocationPlugin,
} from '../src/location-hash.ts';
import type { HashLocationRouter } from '../src/location-hash.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';
import type { UrlChangeEvent } from '../src/url-service.ts';
import { createWindow, settle } from './happy-window.ts';

const windows: Window[] = [];

after(() => Promise.all(windows.map((window) => window.happyDOM.close())));

const open = (href: string, baseHref?: string): Window => {
  const window = createWindow(href, baseHref);
  windows.push(window);

  return window;
};

interface HashCall {
  readonly method: 'hash' | 'replace';
  readonly value: string;
}

const PAGE = 'https://example.test/app/page';

// A window that records how the service writes, for what happy-dom can't show: its replace() adds an entry, and resolves against the page, not <base href>.
const createRecordingWindow = (initialHash = '') => {
  let hash = initialHash;
  const calls: HashCall[] = [];
  // Entries as a browser keeps them: a hash write drops the forward entries and adds one; a replace swaps the current one.
  const entries = [hash];
  let index = 0;

  const write = (value: string, push: boolean) => {
    hash = value;

    if (push) {
      entries.splice(++index, Infinity, hash);
    } else {
      entries[index] = hash;
    }
  };

  const listeners = new Set<(event: UrlChangeEvent) => void>();

  const location: HashLocation = {
    pathname: '/app/page',
    search: '',
    get href() {
      return PAGE + hash;
    },
    protocol: 'https:',
    hostname: 'example.test',
    port: '',
    get hash() {
      return hash;
    },
    set hash(value) {
      calls.push({ method: 'hash', value });
      write(value ? `#${value.replace(/^#/, '')}` : '', true);
    },
    replace(url) {
      calls.push({ method: 'replace', value: url });
      // Only a same-page url is a fragment navigation; anything else would reload.
      assert.equal(url.slice(0, url.indexOf('#')), PAGE);
      write(url.slice(url.indexOf('#')), false);
    },
  };

  // A Back, then its hashchange.
  const back = () => {
    hash = entries[--index]!;

    for (const listener of [...listeners]) listener({});
  };

  const window: HashWindow = {
    location,
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
  };

  return { window, calls, listeners, entries: () => [...entries], back };
};

const routerWithPrefix = (prefix = ''): HashLocationRouter => ({
  urlService: { config: { hashPrefix: () => prefix } },
});

describe('HashLocationService', () => {
  it('reads path, search and hash from location.hash, and builds url() from them', () => {
    const window = open('https://example.test/app/#/users/1?q=a&q=b#sec');
    const service = new HashLocationService(routerWithPrefix(), window);

    assert.equal(service.path(), '/users/1');
    assert.deepEqual(service.search(), { q: ['a', 'b'] });
    assert.equal(service.hash(), 'sec');
    assert.equal(service.url(), '/users/1?q=a&q=b#sec');

    window.location.hash = '';
    assert.equal(service.path(), '');
    assert.equal(service.url(), '');
    service.dispose();
  });

  it('adds a history entry for a push and replaces it for a replace, unlike core', () => {
    const { window, calls } = createRecordingWindow('#/a');
    const service = new HashLocationService(routerWithPrefix(), window);

    assert.equal(service.url('/b', false), '/b');
    assert.equal(service.url('/c'), '/c');
    assert.equal(service.url('/d', true), '/d');
    // An unchanged url writes nothing.
    assert.equal(service.url('/d', false), '/d');
    assert.equal(service.url(''), '');

    assert.deepEqual(calls, [
      { method: 'hash', value: '/b' },
      { method: 'replace', value: `${PAGE}#/c` },
      { method: 'replace', value: `${PAGE}#/d` },
      { method: 'replace', value: `${PAGE}#` },
    ]);
  });

  it('drops one leading # from a url, for a push as for a replace', () => {
    const { window } = createRecordingWindow('#/a');
    const service = new HashLocationService(routerWithPrefix(), window);

    assert.equal(service.url('#/b', false), '/b');
    assert.equal(service.url('#/c'), '/c');

    const real = open('https://example.test/app/page#/a', '/');
    const browser = new HashLocationService(routerWithPrefix(), real);
    assert.equal(browser.url('#/b', false), '/b');
    assert.equal(browser.url('#/c'), '/c');
    assert.equal(real.location.href, 'https://example.test/app/page#/c');
    browser.dispose();
  });

  it('rolls back with a hash write, as core, and swallows the hashchange it causes', () => {
    const { window, calls, listeners } = createRecordingWindow('#!/b');
    const service = new HashLocationService(routerWithPrefix('!'), window);
    const seen: string[] = [];
    service.onChange(() => seen.push(service.url()));

    const fire = () => {
      for (const listener of [...listeners]) listener({});
    };

    // Already at the url: nothing to write.
    assert.equal(service.rollback('/b'), true);
    assert.deepEqual(calls, []);

    assert.equal(service.rollback('/a'), true);
    assert.deepEqual(calls, [{ method: 'hash', value: '!/a' }]);
    fire();
    assert.deepEqual(seen, []);

    // The next hashchange is the user's.
    fire();
    assert.deepEqual(seen, ['/a']);

    // A hashchange for another url than the rollback's is not swallowed.
    service.rollback('/c');
    window.location.hash = '!/d';
    fire();
    assert.deepEqual(seen, ['/a', '/d']);
    service.dispose();
  });

  it('swallows nothing when its rollback leaves the hash as it was', async () => {
    const window = open('https://example.test/#/a%20b');
    const service = new HashLocationService(routerWithPrefix(), window);
    const seen: string[] = [];
    service.onChange(() => seen.push(service.url()));

    // The unencoded url differs from the read, but encodes to the same hash.
    assert.equal(service.rollback('/a b'), true);
    assert.equal(window.location.hash, '#/a%20b');

    window.location.hash = '/c';
    await settle(window);
    assert.deepEqual(seen, ['/c']);
    service.dispose();
  });

  it('writes and strips the hash prefix, unlike core', () => {
    const { window, calls } = createRecordingWindow('#!/a?x=1');
    const service = new HashLocationService(routerWithPrefix('!'), window);

    assert.equal(service.path(), '/a');
    assert.deepEqual(service.search(), { x: '1' });
    assert.equal(service.url('/a?x=1', false), '/a?x=1');
    assert.equal(service.url('/b', false), '/b');
    assert.equal(service.url('/c'), '/c');
    assert.equal(window.location.hash, '#!/c');

    // A hash without the prefix reads as it is.
    window.location.hash = '/plain';
    assert.equal(service.path(), '/plain');

    assert.deepEqual(calls, [
      { method: 'hash', value: '!/b' },
      { method: 'replace', value: `${PAGE}#!/c` },
      { method: 'hash', value: '/plain' },
    ]);
  });

  it('notifies listeners on hashchange, not on its own writes, as core', async () => {
    const window = open('https://example.test/#/a');
    const service = new HashLocationService(routerWithPrefix(), window);

    const seen: string[] = [];
    const off = service.onChange(() => seen.push(service.url()));

    service.url('/b', false);
    assert.deepEqual(seen, []);
    await settle(window);
    assert.deepEqual(seen, ['/b']);

    window.location.hash = '/c';
    await settle(window);
    assert.deepEqual(seen, ['/b', '/c']);

    off();
    window.location.hash = '/d';
    await settle(window);
    assert.deepEqual(seen, ['/b', '/c']);
    service.dispose();
  });

  it('drops its listeners on dispose without calling them, unlike core, and stops listening', () => {
    const { window, listeners } = createRecordingWindow('#/a');
    const service = new HashLocationService(routerWithPrefix(), window);
    let calls = 0;
    service.onChange(() => calls++);

    assert.equal(listeners.size, 1);
    service.dispose();
    assert.equal(listeners.size, 0);
    assert.equal(calls, 0);
  });

  it('stops a notify in progress once a listener disposes the service', () => {
    const { window, listeners } = createRecordingWindow('#/a');
    const service = new HashLocationService(routerWithPrefix(), window);
    const seen: string[] = [];

    service.onChange(() => {
      seen.push('first');
      service.dispose();
    });
    service.onChange(() => seen.push('second'));

    for (const listener of [...listeners]) listener({});
    assert.deepEqual(seen, ['first']);
  });
});

describe('hashLocationPlugin', () => {
  it('throws outside a browser when no window is passed', () => {
    assert.throws(() => new UIRouter().plugin(hashLocationPlugin));
  });

  it('installs hash-mode config with the page path as base href, as core', () => {
    const window = open('https://example.test:8443/app/index.html#/a');
    const router = new UIRouter();

    const plugin = router.plugin(hashLocationPlugin, {
      window,
    });

    assert.equal(plugin.name, 'vanilla.hashBangLocation');
    assert.ok(router.locationService instanceof HashLocationService);

    const { config } = router.urlService!;
    assert.equal(config.html5Mode(), false);
    assert.equal(config.baseHref(), '/app/index.html');
    assert.equal(config.port(), 8443);
    assert.equal(config.host(), 'example.test');
    assert.equal(config.hashPrefix(), '');
    assert.equal(router.urlService!.path(), '/a');
    router.dispose();
  });

  it('reads <base href>, or the baseHref and document passed', () => {
    const window = open('https://example.test/app/page', '/root/');

    const fromTag = new UIRouter();
    fromTag.plugin(hashLocationPlugin, { window });
    assert.equal(fromTag.urlService!.config.baseHref(), '/root/');

    const given = new UIRouter();
    given.plugin(hashLocationPlugin, {
      window,
      baseHref: '/given/',
    });
    assert.equal(given.urlService!.config.baseHref(), '/given/');

    const other = open('https://example.test/', '/other/');
    const fromDocument = new UIRouter();
    fromDocument.plugin(hashLocationPlugin, {
      window,
      document: other.document,
    });
    assert.equal(fromDocument.urlService!.config.baseHref(), '/other/');
  });

  it('builds a service class it is given with the router and window, or installs an instance', () => {
    const window = open('https://example.test/#/a');
    let built: [HashLocationRouter, HashWindow] | undefined;

    class Custom extends HashLocationService {
      constructor(router: HashLocationRouter, win: HashWindow) {
        super(router, win);
        built = [router, win];
      }
    }

    const router = new UIRouter();
    router.plugin(hashLocationPlugin, { window, service: Custom });
    assert.ok(router.locationService instanceof Custom);
    assert.equal(built?.[0], router);
    assert.equal(built?.[1], window);

    const instance = new HashLocationService(router, window);
    const other = new UIRouter();
    other.plugin(hashLocationPlugin, { window, service: instance });
    assert.equal(other.locationService, instance);
  });

  it('formats hrefs with the hash prefix and base href, and reads them back', async () => {
    const window = open('https://example.test/app/', '/app/');
    const router = new UIRouter();
    router.plugin(hashLocationPlugin, { window });
    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'item', url: '/item/:id?tab' });

    assert.equal(router.stateService.href('item', { id: '1' }), '#/item/1');
    router.urlService!.config.hashPrefix('!');

    const href = router.stateService.href('item', { id: '1', tab: 'x' });
    assert.equal(href, '#!/item/1?tab=x');
    assert.equal(
      router.stateService.href('item', { id: '1' }, { absolute: true }),
      'https://example.test/app/#!/item/1',
    );

    // A click on the link, then core's listen(), by hand.
    router.locationService!.onChange((event) => router.urlService!.sync(event));
    window.location.hash = href!;
    await settle(window);
    await router.globals.transition?.promise;

    assert.equal(router.globals.current.name, 'item');
    assert.deepEqual(
      { ...router.globals.params },
      { '#': null, id: '1', tab: 'x' },
    );

    await router.stateService.go('item', { id: '2' });
    assert.equal(window.location.hash, '#!/item/2?tab=x');
    router.dispose();
  });

  it('replaces the entry a url redirects from, so Back does not redirect again', async () => {
    const { window, calls } = createRecordingWindow('#/old');
    const router = new UIRouter();
    router.plugin(hashLocationPlugin, { window });
    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({
      name: 'old',
      url: '/old',
      redirectTo: 'new',
    });
    router.stateRegistry.register({ name: 'new', url: '/new' });

    const success = new Promise<void>((resolve) => {
      router.transitionService.onSuccess({}, () => resolve());
    });

    router.urlService!.sync();
    await success;

    assert.equal(router.globals.current.name, 'new');
    assert.deepEqual(calls, [{ method: 'replace', value: `${PAGE}#/new` }]);
    router.dispose();
  });

  it('keeps the entry a guard-rejected Back leaves, as core, so a second Back stays in the app', async () => {
    const { window, calls, entries, back } = createRecordingWindow('#/a');
    const router = new UIRouter();
    router.plugin(hashLocationPlugin, { window });
    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'a', url: '/a' });
    router.stateRegistry.register({ name: 'b', url: '/b' });
    const synced: string[] = [];
    router.locationService!.onChange((event) => {
      synced.push(router.urlService!.url());
      router.urlService!.sync(event);
    });

    await router.stateService.go('a');
    await router.stateService.go('b');
    router.transitionService.onBefore({ from: 'b' }, () => false);
    assert.deepEqual(entries(), ['#/a', '#/b']);

    back();
    await router.globals.transition?.promise.catch(() => undefined);

    assert.equal(router.globals.current.name, 'b');
    assert.deepEqual(entries(), ['#/a', '#/b']);
    assert.deepEqual(calls.at(-1), { method: 'hash', value: '/b' });
    // The rollback's own hashchange syncs nothing.
    assert.deepEqual(synced, ['/a']);

    back();
    await router.globals.transition?.promise.catch(() => undefined);
    assert.equal(router.globals.current.name, 'b');
    assert.deepEqual(entries(), ['#/a', '#/b']);
    router.dispose();
  });

  it('puts the last good url back when a guard rejects a hashchange', async () => {
    const window = open('https://example.test/#/a');
    const router = new UIRouter();
    router.plugin(hashLocationPlugin, { window });
    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'a', url: '/a' });
    router.stateRegistry.register({ name: 'b', url: '/b' });
    router.transitionService.onBefore({ to: 'b' }, () => false);
    router.locationService!.onChange((event) => router.urlService!.sync(event));

    await router.stateService.go('a');
    window.location.hash = '/b';
    await settle(window);
    await router.globals.transition?.promise.catch(() => undefined);

    assert.equal(router.globals.current.name, 'a');
    assert.equal(window.location.hash, '#/a');
    router.dispose();
  });
});

describe('compat hashLocationPlugin', () => {
  it('installs url rules and calls each listener once with no event on dispose, as core', () => {
    const { window } = createRecordingWindow('#/a');
    const router = new CompatRouter();
    router.plugin(compatHashLocationPlugin, { window });
    router.stateRegistry.register({ name: 'a', url: '/a' });

    assert.equal(router.stateService.href('a'), '#/a');

    const events: (UrlChangeEvent | undefined)[] = [];
    router.locationService!.onChange((event) => events.push(event));
    router.dispose();
    assert.deepEqual(events, [undefined]);
  });
});
