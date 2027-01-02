import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { installLocation } from '../src/url-service.ts';
import type { InstalledLocation } from '../src/url-service.ts';
import { MemoryLocationConfig } from '../src/memory-location.ts';
import {
  memoryHistoryLocationPlugin,
  MemoryHistoryLocationService,
} from '../src/location-memory-history.ts';
import type { MemoryHistory } from '../src/location-memory-history.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';

const shown = ({ history }: MemoryHistoryLocationService): string =>
  history.entries
    .map(({ url }, at) => (at === history.index ? `[${url}]` : url))
    .join(' ');

const historyOf = (index: number, ...urls: string[]): MemoryHistory => ({
  entries: urls.map((url) => ({ url })),
  index,
});

const register = (router: UIRouter) => {
  router.stateService.defaultErrorHandler(() => undefined);

  for (const name of ['a', 'b', 'c'])
    router.stateRegistry.register({ name, url: `/${name}?q` });

  router.urlService!.listen();
};

const setup = (history?: MemoryHistory) => {
  const router = new UIRouter();
  const { service } = router.plugin(memoryHistoryLocationPlugin, { history });
  router.plugin(urlRulesPlugin);
  register(router);

  return { router, service };
};

const at = (router: UIRouter) => router.globals.current.name;

describe('memoryHistoryLocationPlugin', () => {
  it('pushes, replaces, and drops the entries after a push', async () => {
    const { router, service } = setup();

    await router.stateService.go('a');
    await router.stateService.go('b');
    assert.equal(shown(service), '/a [/b]');

    await router.stateService.go('c', {}, { location: 'replace' });
    assert.equal(shown(service), '/a [/c]');

    assert.equal(service.back(), true);
    await setImmediate();
    assert.equal(at(router), 'a');
    assert.equal(shown(service), '[/a] /c');

    assert.equal(service.forward(), true);
    await setImmediate();
    assert.equal(at(router), 'c');

    service.back();
    await setImmediate();
    await router.stateService.go('b');
    assert.equal(shown(service), '/a [/b]');
    router.dispose();
  });

  it('leaves [A, B] intact when a guard refuses Back', async () => {
    const { router, service } = setup();
    await router.stateService.go('a');
    await router.stateService.go('b');

    const allow = router.transitionService.onStart({ from: 'b' }, () => false);
    assert.equal(service.back(), true);
    await setImmediate();
    assert.equal(at(router), 'b');
    assert.equal(shown(service), '/a [/b]');

    allow();
    service.back();
    await setImmediate();
    assert.equal(at(router), 'a');
    assert.equal(shown(service), '[/a] /b');
    router.dispose();
  });

  it("would turn [A, B] into [B, B] on core's replace", async () => {
    const router = new UIRouter();
    let inner!: MemoryHistoryLocationService;

    // The same service unbranded: the url rules never ask it to roll back.
    // A `function`: `plugin()` calls it with `new`.
    router.plugin(function unbranded(owner: UIRouter): InstalledLocation {
      inner = new MemoryHistoryLocationService(owner);

      return installLocation(
        owner,
        'test.unbranded',
        {
          url: (...args: [string?, boolean?]) => inner.url(...args),
          path: () => inner.path(),
          search: () => inner.search(),
          hash: () => inner.hash(),
          onChange: (callback) => inner.onChange(callback),
          dispose: () => inner.dispose(),
        },
        new MemoryLocationConfig(),
      );
    });
    router.plugin(urlRulesPlugin);
    register(router);
    await router.stateService.go('a');
    await router.stateService.go('b');

    router.transitionService.onStart({ from: 'b' }, () => false);
    inner.back();
    await setImmediate();

    assert.equal(at(router), 'b');
    assert.equal(shown(inner), '[/b] /b');
    router.dispose();
  });

  it('drops a refused push, and keeps the entries it cut', async () => {
    const { router, service } = setup(historyOf(0, '/a', '/b'));
    router.urlService!.sync();
    await setImmediate();

    router.transitionService.onStart({ to: 'c' }, () => false);
    router.urlService!.url('/c', false);
    await setImmediate();

    assert.equal(at(router), 'a');
    assert.equal(shown(service), '[/a] /b');
    router.dispose();
  });

  it('takes a second Back while the first waits on a guard, so the app does not close', async () => {
    const { router, service } = setup(historyOf(1, '/a', '/b'));
    assert.equal(service.canGoBack, true);
    router.urlService!.sync();
    await setImmediate();

    let answer!: (value: boolean) => void;
    router.transitionService.onStart(
      { from: 'b' },
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    );
    assert.equal(service.back(), true);
    await setImmediate();
    assert.equal(service.back(), true);
    await setImmediate();

    answer(false);
    await setImmediate();
    assert.equal(at(router), 'b');
    assert.equal(shown(service), '/a [/b]');

    service.back();
    await setImmediate();
    answer(true);
    await setImmediate();
    assert.equal(at(router), 'a');
    assert.equal(service.canGoBack, false);
    assert.equal(service.back(), false);
    router.dispose();
  });

  it('keeps a Back in flight when a go() to its target is ignored', async () => {
    const { router, service } = setup(historyOf(1, '/a', '/b'));
    router.urlService!.sync();
    await setImmediate();

    let answer!: (value: boolean) => void;
    router.transitionService.onStart(
      { from: 'b' },
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    );
    service.back();
    await setImmediate();
    await router.stateService.go('a');
    answer(true);
    await setImmediate();

    assert.equal(at(router), 'a');
    assert.equal(shown(service), '[/a] /b');
    router.dispose();
  });

  it('keeps a Back between two entries of one state, which starts no transition', async () => {
    const { router, service } = setup(historyOf(1, '/a?x=1', '/a'));
    router.urlService!.sync();
    await setImmediate();

    service.back();
    router.transitionService.onStart({ to: 'c' }, () => false);
    await router.stateService.go('c').catch(() => undefined);

    assert.equal(at(router), 'a');
    assert.equal(shown(service), '[/a?x=1] /a');
    assert.equal(service.back(), false);
    router.dispose();
  });

  it('still takes Back while an async onBefore hook decides', async () => {
    const { router, service } = setup(historyOf(1, '/a', '/b'));
    router.urlService!.sync();
    await setImmediate();

    let answer!: (value: boolean) => void;
    router.transitionService.onBefore(
      { from: 'b' },
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    );
    service.back();
    await setImmediate();
    assert.equal(service.canGoBack, true);
    answer(false);
    await setImmediate();
    assert.equal(shown(service), '/a [/b]');
    router.dispose();
  });

  it('puts a Back back when a go() to the current state cancels it', async () => {
    const { router, service } = setup(historyOf(1, '/a', '/b'));
    router.urlService!.sync();
    await setImmediate();

    let answer!: (value: boolean) => void;
    router.transitionService.onStart(
      { from: 'b' },
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    );
    service.back();
    await setImmediate();
    await router.stateService.go('b');
    answer(true);
    await setImmediate();

    assert.equal(at(router), 'b');
    assert.equal(shown(service), '/a [/b]');
    router.dispose();
  });

  it('saves as JSON and restores', async () => {
    const first = setup();
    await first.router.stateService.go('a');
    await first.router.stateService.go('b', { q: '1' });
    const saved = JSON.stringify(first.service.history);
    first.router.dispose();

    // SAFETY: the test wrote it just above.
    const { router, service } = setup(JSON.parse(saved) as MemoryHistory);
    router.urlService!.sync();
    await setImmediate();
    assert.equal(at(router), 'b');
    assert.equal(router.globals.params.q, '1');

    service.back();
    await setImmediate();
    assert.equal(at(router), 'a');
    router.dispose();
  });

  it('moves a saved index outside the entries to the nearest one', () => {
    const indexOf = (index: number, ...urls: string[]) =>
      setup(historyOf(index, ...urls)).service.history.index;

    assert.equal(indexOf(9, '/a', '/b'), 1);
    assert.equal(indexOf(-4, '/a', '/b'), 0);
    assert.equal(indexOf(0.5, '/a', '/b'), 0);
    assert.equal(indexOf(Number.NaN, '/a', '/b'), 0);
    assert.equal(indexOf(3), -1);
  });

  it('goes back through the entries a deep link was seeded with, never up', async () => {
    const seeded = setup(historyOf(1, '/a', '/a/child'));
    const bare = setup(historyOf(0, '/a/child'));

    for (const { router } of [seeded, bare]) {
      router.stateRegistry.register({ name: 'a.child', url: '/child' });
      router.urlService!.sync();
    }

    await setImmediate();
    assert.equal(at(seeded.router), 'a.child');
    assert.equal(at(bare.router), 'a.child');

    assert.equal(seeded.service.back(), true);
    await setImmediate();
    assert.equal(at(seeded.router), 'a');
    assert.equal(seeded.service.back(), false);

    assert.equal(bare.service.back(), false);
    await setImmediate();
    assert.equal(at(bare.router), 'a.child');
    seeded.router.dispose();
    bare.router.dispose();
  });

  it('still runs out of entries when Back lands on a parent that redirects to the current state', async () => {
    const { router, service } = setup(historyOf(1, '/p', '/p/child'));
    router.stateRegistry.register({
      name: 'p',
      url: '/p',
      redirectTo: 'p.child',
    });
    router.stateRegistry.register({ name: 'p.child', url: '/child' });
    router.urlService!.sync();
    await setImmediate();

    assert.equal(service.back(), true);
    await setImmediate();
    assert.equal(at(router), 'p.child');
    assert.equal(shown(service), '[/p/child] /p/child');
    assert.equal(service.back(), false);
    router.dispose();
  });

  it('starts empty, reads each url part, and writes the first entry either way', () => {
    for (const replace of [true, false]) {
      const { router, service } = setup();
      assert.equal(service.url(), '');
      assert.equal(service.canGoBack, false);
      assert.equal(service.back(), false);
      assert.equal(service.forward(), false);

      assert.equal(service.url('/a?q=1&q=2#top', replace), '/a?q=1&q=2#top');
      // Writing the current url again adds nothing.
      service.url('/a?q=1&q=2#top', false);
      assert.equal(shown(service), '[/a?q=1&q=2#top]');
      assert.equal(service.path(), '/a');
      assert.deepEqual({ ...service.search() }, { q: ['1', '2'] });
      assert.equal(service.hash(), 'top');
      router.dispose();
    }
  });

  it('shapes hrefs by html5Mode and baseHref, as the memory location does', () => {
    const router = new UIRouter();
    router.plugin(memoryHistoryLocationPlugin, {
      html5Mode: true,
      baseHref: '/app/',
    });
    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'a', url: '/a' });

    assert.equal(router.stateService.href('a'), '/app/a');
    router.dispose();
  });

  it('drops its listeners and stops watching transitions on dispose', async () => {
    const { router, service } = setup(historyOf(1, '/a', '/b'));
    const seen: unknown[] = [];
    service.onChange((event) => seen.push(event));
    service.dispose();

    assert.equal(service.back(), true);
    await router.stateService.go('c', {}, { location: false });
    assert.deepEqual(seen, []);
    assert.equal(service.canGoBack, false);
    router.dispose();
  });
});

describe('memoryHistoryLocationPlugin: a Back that fails with an error', () => {
  it('stays on the failed target, as core leaves the url', async () => {
    const { router, service } = setup(historyOf(1, '/a', '/b'));
    router.urlService!.sync();
    await setImmediate();

    router.transitionService.onStart({ from: 'b' }, () => {
      throw new Error('offline');
    });
    assert.equal(service.back(), true);
    await setImmediate();

    assert.equal(at(router), 'b');
    assert.equal(shown(service), '[/a] /b');
    assert.equal(service.canGoBack, false);
    router.dispose();
  });
});
