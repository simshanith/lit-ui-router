import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { installLocation } from '../src/url-service.ts';
import type { InstalledLocation } from '../src/url-service.ts';
import { MemoryLocationConfig } from '../src/memory-location.ts';
import { lazyLoadPlugin } from '../src/lazy-load.ts';
import { memoryHistoryLocationPlugin } from '../src/location-memory-history.ts';
import { pushStateLocationPlugin } from '../src/location-push-state.ts';
import type { MemoryHistory } from '../src/location-memory-history.ts';
import { MemoryHistoryLocationService } from '../src/memory-history-location.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';
import type { UrlServiceWithRules } from '../src/url-rules.ts';
import { createFakeBrowser } from './fake-browser.ts';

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

  it('starts empty from anything that is not a valid history', () => {
    const urls = [{ url: '/a' }, { url: '/b' }];

    const damaged: unknown[] = [
      null,
      {},
      { entries: 'ab', index: 0 },
      { entries: [null], index: 0 },
      { entries: [{}], index: 0 },
      { entries: ['/a'], index: 0 },
      { entries: [{ url: '/a' }, { url: 5 }], index: 0 },
      { entries: urls },
      ...[9, -1, 0.5, Number.NaN, '1', 'length'].map((index) => ({
        entries: urls,
        index,
      })),
    ];

    for (const save of damaged) {
      // SAFETY: a damaged save, which an app's cast lets through.
      const { router, service } = setup(save as MemoryHistory);
      router.urlService!.sync();
      assert.deepEqual(service.history, { entries: [], index: -1 });
      router.dispose();
    }
  });

  it('hands out a copy of its history, and keeps none of the one it got', () => {
    const given = { entries: [{ url: '/a' }], index: 0 };
    const { router, service } = setup(given);
    given.entries[0].url = '/given';

    // SAFETY: what an app that ignores `readonly` could do.
    (service.history.entries as { url: string }[])[0].url = '/read';
    assert.equal(shown(service), '[/a]');
    router.dispose();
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

// A hook result the test gives later.
const held = () => {
  let answer!: (value: boolean) => void;

  const hook = () =>
    new Promise<boolean>((resolve) => {
      answer = resolve;
    });

  return { hook, answer: (value: boolean) => answer(value) };
};

const started = async (index: number, ...urls: string[]) => {
  const app = setup(historyOf(index, ...urls));
  const { stateRegistry, urlService } = app.router;
  stateRegistry.register({ name: 'p', url: '/p', redirectTo: 'p.k' });
  stateRegistry.register({ name: 'p.k', url: '/k' });
  urlService!.sync();
  await setImmediate();

  return app;
};

describe('memoryHistoryLocationPlugin: a redirect to the current state', () => {
  it('counts as a completed Back, so the entry is used up', async () => {
    const { router, service } = await started(2, '/a', '/p', '/p/k');
    service.back();
    await setImmediate();
    assert.equal(at(router), 'p.k');
    assert.equal(shown(service), '/a [/p/k] /p/k');

    service.back();
    await setImmediate();
    assert.equal(at(router), 'a');
    assert.equal(shown(service), '[/a] /p/k /p/k');
    router.dispose();
  });

  it('does not refuse Back when a guard redirects, unlike returning false', async () => {
    const { router, service } = await started(1, '/a', '/b');
    const { stateService, transitionService } = router;
    transitionService.onStart({ from: 'b' }, () => stateService.target('b'));

    service.back();
    await setImmediate();
    assert.equal(at(router), 'b');
    assert.equal(shown(service), '[/b] /b');
    assert.equal(service.back(), false);
    router.dispose();
  });

  it('adds an entry for a pushed url that redirects, and none for the current url', async () => {
    const { router, service } = await started(0, '/p/k');
    router.urlService!.url('/p/k', false);
    await setImmediate();
    assert.equal(shown(service), '[/p/k]');

    router.urlService!.url('/p', false);
    await setImmediate();
    assert.equal(at(router), 'p.k');
    assert.equal(shown(service), '/p/k [/p/k]');
    router.dispose();
  });
});

describe('memoryHistoryLocationPlugin: overlapping navigations', () => {
  for (const event of ['onBefore', 'onStart'] as const)
    it(`cancels a link still held in ${event} when Back returns to the current state`, async () => {
      const { router, service } = await started(0, '/a');
      const { hook, answer } = held();
      router.transitionService[event]({ to: 'c' }, hook);
      router.urlService!.url('/c', false);
      await setImmediate();

      assert.equal(service.back(), true);
      answer(true);
      await setImmediate();
      assert.equal(at(router), 'a');
      assert.equal(shown(service), '[/a] /c');
      assert.equal(service.canGoBack, false);
      router.dispose();
    });

  // The newer navigation puts the history back; the Back, still allowed, has to move it again.
  for (const [event, newer, refusedIn] of [
    ['onBefore', 'b', undefined],
    ['onBefore', 'c', 'onBefore'],
    ['onBefore', 'c', 'onStart'],
    ['onStart', 'c', 'onBefore'],
  ] as const)
    it(`finishes a Back held in ${event} after go('${newer}') ends${refusedIn ? ` in ${refusedIn}` : ' ignored'}`, async () => {
      const { router, service } = await started(1, '/a', '/b');
      const { hook, answer } = held();
      router.transitionService[event]({ from: 'b', to: 'a' }, hook);

      if (refusedIn)
        router.transitionService[refusedIn]({ to: 'c' }, () => false);

      service.back();
      await setImmediate();
      await router.stateService.go(newer).catch(() => undefined);
      assert.equal(shown(service), '/a [/b]');

      answer(true);
      await setImmediate();
      assert.equal(at(router), 'a');
      assert.equal(shown(service), '[/a] /b');
      assert.equal(router.urlService!.url(), '/a');
      router.dispose();
    });

  it('goes as far as two Backs to one pending state moved', async () => {
    const { router, service } = await started(2, '/a', '/a?', '/b');
    const { hook, answer } = held();
    router.transitionService.onStart({ from: 'b' }, hook);
    service.back();
    await setImmediate();
    service.back();
    await setImmediate();

    answer(true);
    await setImmediate();
    assert.equal(at(router), 'a');
    assert.equal(service.history.index, 0);
    router.dispose();
  });

  it('keeps pushed urls that start no transition past a refused navigation', async () => {
    const { router, service } = await started(0, '/a');
    router.urlService!.url('/a?utm=1', false);
    router.urlService!.url('/nowhere', false);
    router.transitionService.onStart({ to: 'c' }, () => false);
    await router.stateService.go('c').catch(() => undefined);

    assert.equal(shown(service), '/a /a?utm=1 [/nowhere]');
    router.dispose();
  });

  it('leaves Back to the host while the first url loads', async () => {
    const { router, service } = setup();
    router.transitionService.onStart({}, held().hook);
    router.urlService!.url('/a');
    await setImmediate();

    assert.equal(service.canGoBack, false);
    assert.equal(service.back(), false);
    router.dispose();
  });
});

// `lazyLoad()` creates a transition and never runs it.
const preloading = async (index: number, ...urls: string[]) => {
  const app = await started(index, ...urls);
  const { stateRegistry, stateService } = app.router;
  app.router.plugin(lazyLoadPlugin);
  stateRegistry.register({
    name: 'lazy',
    url: '/lazy',
    lazyLoad: () => Promise.resolve({}),
  });

  return { ...app, preload: () => stateService.lazyLoad('lazy') };
};

describe('memoryHistoryLocationPlugin: a preload beside a navigation', () => {
  it('still puts a refused Back back', async () => {
    const { router, service, preload } = await preloading(1, '/a', '/b');
    const { hook, answer } = held();
    router.transitionService.onStart({ from: 'b' }, hook);
    service.back();
    await setImmediate();
    await preload();

    answer(false);
    await setImmediate();
    assert.equal(at(router), 'b');
    assert.equal(shown(service), '/a [/b]');
    router.dispose();
  });

  it('still lets Back cancel a link', async () => {
    const { router, service, preload } = await preloading(0, '/a');
    const { hook, answer } = held();
    router.transitionService.onStart({ to: 'c' }, hook);
    router.urlService!.url('/c', false);
    await setImmediate();
    await preload();

    assert.equal(service.back(), true);
    answer(true);
    await setImmediate();
    assert.equal(at(router), 'a');
    router.dispose();
  });

  it('still leaves Back to the host after a failed one', async () => {
    const { router, service, preload } = await preloading(1, '/a', '/b');
    router.transitionService.onStart({ from: 'b' }, () => {
      throw new Error('offline');
    });
    service.back();
    await setImmediate();
    await preload();

    assert.equal(service.canGoBack, false);
    assert.equal(service.back(), false);
    router.dispose();
  });
});

describe('memoryHistoryLocationPlugin: several navigations held at once', () => {
  // Each transition's hook waits for its own answer, in the order they were created.
  const holding = (router: UIRouter, event: 'onBefore' | 'onStart') => {
    const answers: ((value: boolean) => void)[] = [];

    router.transitionService[event](
      {},
      () =>
        new Promise<boolean>((resolve) => {
          answers.push(resolve);
        }),
    );

    return async (index: number, value: boolean) => {
      answers[index](value);
      await setImmediate();
    };
  };

  it('cancels every one when Back returns to the current state', async () => {
    const { router, service } = await started(0, '/a');
    const answer = holding(router, 'onBefore');
    router.urlService!.url('/b', false);
    router.urlService!.url('/c', false);
    assert.equal(service.back(), true);
    assert.equal(service.back(), true);

    // The two links, then the first Back, to `/b`.
    for (const index of [0, 1, 2]) await answer(index, true);

    assert.equal(at(router), 'a');
    assert.equal(shown(service), '[/a] /b /c');
    assert.equal(service.back(), false);
    router.dispose();
  });

  it('cancels one created before the last success', async () => {
    const { router, service } = await started(0, '/a');
    const c = held();
    const d = held();
    router.stateRegistry.register({ name: 'd', url: '/d' });
    router.transitionService.onBefore({ to: 'c' }, c.hook);
    router.transitionService.onBefore({ to: 'd' }, d.hook);
    const gone = router.stateService.go('c').catch(() => undefined);
    await router.stateService.go('b');
    router.urlService!.url('/d', false);

    assert.equal(service.back(), true);
    c.answer(true);
    d.answer(true);
    await gone;
    await setImmediate();
    assert.equal(at(router), 'b');
    assert.equal(shown(service), '/a [/b] /d');
    router.dispose();
  });

  it('cancels one that goes elsewhere when Back goes to another state', async () => {
    const { router, service } = await started(1, '/a', '/b');
    const { hook, answer } = held();
    router.transitionService.onBefore({ to: 'c' }, hook);
    const gone = router.stateService.go('c').catch(() => undefined);

    service.back();
    await setImmediate();
    assert.equal(at(router), 'a');
    answer(true);
    await gone;
    await setImmediate();
    assert.equal(at(router), 'a');
    assert.equal(shown(service), '[/a] /b');
    router.dispose();
  });

  it('counts a second Back after the first cancelled a navigation', async () => {
    const { router, service } = await started(2, '/a', '/b', '/c');
    const p = held();
    const b = held();
    router.transitionService.onBefore({ to: 'p' }, p.hook);
    router.transitionService.onBefore({ to: 'b' }, b.hook);
    void router.stateService.go('p').catch(() => undefined);

    service.back();
    p.answer(true);
    await setImmediate();
    service.back();
    await setImmediate();
    b.answer(true);
    await setImmediate();
    assert.equal(at(router), 'a');
    assert.equal(shown(service), '[/a] /b /c');
    router.dispose();
  });

  it('lands on the second of two Backs when the first starts last', async () => {
    const { router, service } = await started(2, '/a', '/b', '/c');
    const first = held();
    const second = held();
    router.transitionService.onBefore({ to: 'b' }, first.hook);
    router.transitionService.onStart({ to: 'a' }, second.hook);
    router.transitionService.onStart({ to: 'b' }, () => false);
    service.back();
    service.back();
    await setImmediate();

    first.answer(true);
    await setImmediate();
    second.answer(true);
    await setImmediate();
    assert.equal(at(router), 'a');
    assert.equal(shown(service), '[/a] /b /c');
    router.dispose();
  });

  it('puts the history back when a link that starts last is refused', async () => {
    const { router, service } = await started(0, '/c');
    const first = held();
    const second = held();
    router.transitionService.onBefore({ to: 'b' }, first.hook);
    router.transitionService.onStart({ to: 'a' }, second.hook);
    router.transitionService.onStart({ to: 'b' }, () => false);
    router.urlService!.url('/b', false);
    router.urlService!.url('/a', false);
    await setImmediate();

    // `/b` supersedes `/a`, which was created after it, and then is refused.
    first.answer(true);
    await setImmediate();
    second.answer(true);
    await setImmediate();
    assert.equal(at(router), 'c');
    assert.equal(shown(service), '[/c]');
    router.dispose();
  });

  it('moves with a second Back allowed after the first was refused', async () => {
    const { router, service } = await started(2, '/a', '/a?', '/b');
    const start = held();
    router.transitionService.onStart({ from: 'b' }, start.hook);
    service.back();
    await setImmediate();

    const answer = holding(router, 'onBefore');
    service.back();
    start.answer(false);
    await setImmediate();
    await answer(0, true);
    start.answer(true);
    await setImmediate();

    assert.equal(at(router), 'a');
    assert.equal(shown(service), '[/a] /a? /b');
    router.dispose();
  });

  it('restores every entry when two Backs to one state end ignored and refused', async () => {
    const { router, service } = await started(2, '/a', '/a?', '/b');
    const start = held();
    router.transitionService.onStart({ from: 'b' }, start.hook);
    const answer = holding(router, 'onBefore');
    service.back();
    service.back();
    await answer(0, true);
    await answer(1, true);
    start.answer(false);
    await setImmediate();

    assert.equal(at(router), 'b');
    assert.equal(shown(service), '/a /a? [/b]');
    router.dispose();
  });

  it('restores every entry when a second Back joins a started one that is refused', async () => {
    const { router, service } = await started(2, '/a', '/a?', '/b');
    const { hook, answer } = held();
    router.transitionService.onStart({ from: 'b' }, hook);
    service.back();
    await setImmediate();
    service.back();
    await setImmediate();
    answer(false);
    await setImmediate();

    assert.equal(at(router), 'b');
    assert.equal(shown(service), '/a /a? [/b]');
    router.dispose();
  });

  it('forgets one refused before it started', async () => {
    const { router, service } = await started(1, '/a', '/b');
    router.transitionService.onBefore({ to: 'c' }, () => false);
    await router.stateService.go('c').catch(() => undefined);
    router.transitionService.onStart({ to: 'a' }, () => {
      throw new Error('failed');
    });
    service.back();
    await setImmediate();

    assert.equal(shown(service), '[/a] /b');
    assert.equal(service.canGoBack, false);
    assert.equal(service.back(), false);
    router.dispose();
  });

  it('is not held up by a superseded one whose hook never ends', async () => {
    const { router, service } = await started(0, '/a');
    router.transitionService.onStart({ to: 'c' }, held().hook);
    router.urlService!.url('/c', false);
    await setImmediate();
    await router.stateService.go('b');

    router.urlService!.url('/b?utm=1', false);
    await setImmediate();
    const before = shown(service);
    const allow = router.transitionService.onStart({}, () => false);
    service.url('/a', false);
    await setImmediate();
    allow();

    assert.equal(at(router), 'b');
    assert.equal(shown(service), before);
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

describe('memoryHistoryLocationPlugin: a url rule that returns a state', () => {
  type Rule = (
    router: UIRouter,
    urlRules: UrlServiceWithRules['rules'],
  ) => void;

  const addStates = (router: UIRouter, rule: Rule) => {
    register(router);
    router.plugin(lazyLoadPlugin);
    const { stateRegistry } = router;
    stateRegistry.register({ name: 'p', url: '/p', redirectTo: 'a' });
    stateRegistry.register({
      name: 'lazy.**',
      url: '/lazy',
      lazyLoad: () =>
        Promise.resolve({ states: [{ name: 'lazy', url: '/lazy' }] }),
    });
    rule(router, router.plugin(urlRulesPlugin).urlService.rules);
  };

  // Each press: the state, the history, and whether Back was taken.
  const presses = async (
    router: UIRouter,
    history: () => string,
    back: () => boolean,
  ) => {
    router.urlService!.sync();
    await setImmediate();
    const seen = [`${at(router)} ${history()}`];

    for (let press = 0; press < 5; press += 1) {
      const taken = back();
      await setImmediate();
      seen.push(`${taken} ${at(router)} ${history()}`);
    }

    router.dispose();

    return seen;
  };

  const onMemory = (rule: Rule, ...urls: string[]) => {
    const router = new UIRouter();

    const { service } = router.plugin(memoryHistoryLocationPlugin, {
      history: historyOf(urls.length - 1, ...urls),
    });

    router.plugin(urlRulesPlugin);
    addStates(router, rule);

    return presses(
      router,
      () => shown(service),
      () => service.back(),
    );
  };

  const onPushState = (rule: Rule, ...urls: string[]) => {
    const origin = 'https://example.test';
    const entries = [...urls];
    let index = entries.length - 1;
    const fake = createFakeBrowser(origin + entries[index]);
    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, {
      window: fake.window,
      document: fake.document,
    });
    router.plugin(urlRulesPlugin);
    addStates(router, rule);

    // The fake only records the writes, so this keeps the browser's list.
    const history = () => {
      for (const { method, url } of fake.calls.splice(0)) {
        if (method === 'pushState') entries.length = ++index;
        entries[index] = url!;
      }

      return entries
        .map((url, entry) => (entry === index ? `[${url}]` : url))
        .join(' ');
    };

    return presses(router, history, () => {
      if (index === 0) return false;

      index -= 1;
      fake.setLocation(origin + entries[index]);
      fake.firePopState();

      return true;
    });
  };

  const rules = {
    'when(), a state': (_router, urlRules) =>
      urlRules.when('/old', () => ({ state: 'a' })),
    'when(), a TargetState': ({ stateService }, urlRules) =>
      urlRules.when('/old', () => stateService.target('a')),
    'when(), the current state': (_router, urlRules) =>
      urlRules.when('/old', () => ({ state: 'b' })),
    'when(), a lazy state': (_router, urlRules) =>
      urlRules.when('/old', () => ({ state: 'lazy' })),
    'when(), a state that redirects': (_router, urlRules) =>
      urlRules.when('/old', () => ({ state: 'p' })),
    'otherwise(), a state': (_router, urlRules) =>
      urlRules.otherwise({ state: 'a' }),
    'otherwise(), a TargetState': ({ stateService }, urlRules) =>
      urlRules.otherwise(() => stateService.target('a')),
  } satisfies Record<string, Rule>;

  for (const [name, rule] of Object.entries(rules))
    it(`runs out of Backs press for press as push-state does: ${name}`, async () => {
      for (const urls of [['/old', '/b'], ['/c', '/old', '/b'], ['/old']]) {
        const seen = await onMemory(rule, ...urls);
        assert.deepEqual(seen, await onPushState(rule, ...urls));
        assert.match(seen.at(-1)!, /^false /);
      }
    });

  it('lets Back take over a started navigation to the same state', async () => {
    const { router, service } = setup(historyOf(1, '/old', '/b'));
    router
      .plugin(urlRulesPlugin)
      .urlService.rules.when('/old', () => ({ state: 'c' }));
    router.urlService!.sync();
    await setImmediate();
    const { hook, answer } = held();
    router.transitionService.onStart({ to: 'c' }, hook);
    const going = router.stateService.go('c');
    await setImmediate();

    service.back();
    await setImmediate();
    answer(true);
    await going;
    await setImmediate();
    assert.equal(at(router), 'c');
    assert.equal(shown(service), '/old [/c]');
    router.dispose();
  });

  it('keeps a Back whose rule returns the current url when it cancels a navigation', async () => {
    const { router, service } = setup(historyOf(1, '/old', '/b'));
    router.plugin(urlRulesPlugin).urlService.rules.when('/old', '/b');
    router.urlService!.sync();
    await setImmediate();
    const { hook, answer } = held();
    router.transitionService.onBefore({ to: 'c' }, hook);
    const going = router.stateService.go('c').catch(() => undefined);

    service.back();
    answer(true);
    await going;
    await setImmediate();
    assert.equal(at(router), 'b');
    assert.equal(shown(service), '[/b] /b');
    router.dispose();
  });

  it('tells a later go() from a url whose listener threw', async () => {
    const { router, service } = await started(0, '/a');
    router.stateRegistry.register({ name: 'user', url: '/user/:id' });
    assert.throws(() => router.urlService!.url('/user/%E0%A4%A', false));

    await router.stateService.go('a');
    assert.equal(shown(service), '[/a]');
    router.dispose();
  });
});
