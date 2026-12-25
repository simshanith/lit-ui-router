import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { coreRouter } from '@tools/router-oracle/core-router';

import { UIRouter as CompatRouter } from '../src/compat.ts';
import { goAfterAbortPlugin } from '../src/go-after-abort.ts';
import { memoryLocationPlugin } from '../src/location-memory.ts';
import { pushStateLocationPlugin } from '../src/location-push-state.ts';
import { Rejection, RejectType } from '../src/rejection.ts';
import { resolvesPlugin } from '../src/resolves.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';
import { viewsPlugin } from '../src/views.ts';
import type { ViewConfig } from '../src/views.ts';
import { createFakeBrowser } from './fake-browser.ts';

// What `goAfterAbortPlugin` changes: core and a runtime router without it ignore a go to an aborted transition's target.

const defer = <T = void>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;

  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
};

const flush = () => new Promise((resolve) => setTimeout(resolve));

/** How a promise settles: the state's name, or the rejection's type. */
const outcome = (promise: Promise<{ name?: string }>): Promise<string> =>
  promise.then(
    ({ name }) => `resolved ${name || '(root)'}`,
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a promise's rejection value is untyped
    (error: unknown) =>
      // SAFETY: both cores reject with a Rejection, whose type is one of RejectType's numbers.
      `rejected ${RejectType[(error as Rejection).type as keyof typeof RejectType]}`,
  );

/** A router at `home`, whose `target` holds in `onEnter` on its first `held` runs. */
const setup = async (
  plugin: boolean,
  { held = 1, router = new UIRouter() } = {},
) => {
  if (plugin) router.plugin(goAfterAbortPlugin);

  const { stateRegistry, stateService } = router;
  const events: string[] = [];
  const errors: unknown[] = [];
  const hold = defer<unknown>();
  stateService.defaultErrorHandler((error) => errors.push(error));

  stateRegistry.register({ name: 'app' });
  stateRegistry.register({
    name: 'app.home',
    onExit: (trans) => void events.push(`exit home #${trans.$id}`),
  });
  stateRegistry.register({
    name: 'app.target',
    params: { id: null },
    onEnter: (trans) => {
      events.push(`enter target #${trans.$id}`);

      // SAFETY: the held value stands for whatever a hook resolves with.
      return held-- > 0 ? (hold.promise as Promise<void>) : undefined;
    },
  });
  stateRegistry.register({ name: 'app.other' });
  await stateService.go('app.home');

  return { router, stateService, events, errors, hold };
};

describe('a go to the target of an aborted transition', () => {
  const routers = {
    '@uirouter/core': () => coreRouter(false),
    'the runtime without the plugin': () => new UIRouter(),
    'compat without the plugin': () => new CompatRouter(),
  };

  for (const [name, create] of Object.entries(routers))
    it(`is ignored on ${name} until the running hook ends`, async () => {
      const router = create();
      const hold = defer();
      let entered = 0;
      router.stateRegistry.register({
        name: 'target',
        onEnter: () => (entered++ ? undefined : hold.promise),
      });

      const first = router.stateService.go('target');
      await flush();
      first.transition!.abort();
      const second = router.stateService.go('target');

      assert.equal(await outcome(second), 'resolved (root)');
      assert.equal(
        await outcome(second.transition!.promise),
        'rejected IGNORED',
      );
      assert.equal(entered, 1);

      hold.resolve();
      assert.equal(await outcome(first), 'rejected ABORTED');
      assert.equal(
        await outcome(router.stateService.go('target')),
        'resolved target',
      );
    });

  for (const [name, create] of Object.entries({
    'the root entry': () => new UIRouter(),
    compat: () => new CompatRouter(),
  }))
    it(`starts in the same tick with the plugin, on ${name}`, async () => {
      const { stateService, router, errors, hold } = await setup(true, {
        router: create(),
      });

      const first = stateService.go('app.target');
      first.transition!.abort();
      const second = stateService.go('app.target');

      assert.equal(router.globals.transition, second.transition);
      hold.resolve(undefined);
      assert.equal(await outcome(second), 'resolved app.target');
      assert.equal(await outcome(first), 'rejected ABORTED');
      assert.deepEqual(errors, []);
    });

  it('needs reload without the plugin', async () => {
    const { stateService, hold } = await setup(false);
    const first = stateService.go('app.target');
    await flush();
    first.transition!.abort();

    assert.equal(
      await outcome(stateService.go('app.target', {}, { reload: true })),
      'resolved app.target',
    );
    hold.resolve(undefined);
    assert.equal(await outcome(first), 'rejected ABORTED');
  });
});

describe('goAfterAbortPlugin', () => {
  it('still ignores a go while the transition is not aborted, or to the current state', async () => {
    const { stateService, hold } = await setup(true);
    const first = stateService.go('app.target');
    await flush();
    const repeat = stateService.go('app.target');
    assert.equal(await outcome(repeat.transition!.promise), 'rejected IGNORED');

    first.transition!.abort();
    const home = stateService.go('app.home');
    assert.equal(await outcome(home.transition!.promise), 'rejected IGNORED');

    // The restarted transition counts as pending in its turn.
    const gate = defer();
    stateService.go('app.target').transition!.onFinish({}, () => gate.promise);
    await flush();
    const again = stateService.go('app.target');
    assert.equal(await outcome(again.transition!.promise), 'rejected IGNORED');
    gate.resolve();
    hold.resolve(undefined);
    await flush();
    assert.equal(stateService.current.name, 'app.target');
  });

  it('leaves supercede: false ignored while the aborted transition runs', async () => {
    const { stateService, hold } = await setup(true);
    const first = stateService.go('app.target');
    await flush();
    first.transition!.abort();

    await assert.rejects(
      stateService.go('app.target', {}, { supercede: false }),
      { type: RejectType.IGNORED },
    );
    hold.resolve(undefined);
    assert.equal(await outcome(first), 'rejected ABORTED');
  });

  for (const [label, settle] of [
    ['value', () => true],
    ['false', () => false],
    ['redirect', (router: UIRouter) => router.stateService.target('app.other')],
  ] as const)
    it(`drops the aborted hook's late ${label}`, async () => {
      const { router, stateService, errors, hold } = await setup(true);
      const first = stateService.go('app.target');
      await flush();
      first.transition!.abort();
      const second = stateService.go('app.target');
      assert.equal(await outcome(second), 'resolved app.target');

      hold.resolve(settle(router));
      assert.equal(await outcome(first), 'rejected ABORTED');
      await flush();
      assert.equal(stateService.current.name, 'app.target');
      assert.equal(
        router.globals.successfulTransitions.peekTail(),
        second.transition,
      );
      assert.equal(router.globals.transition, null);
      assert.deepEqual(errors, []);
    });

  it("reports the aborted hook's late throw to defaultErrorHandler", async () => {
    const { stateService, errors, hold } = await setup(true);
    const first = stateService.go('app.target');
    await flush();
    first.transition!.abort();
    const second = stateService.go('app.target');
    assert.equal(await outcome(second), 'resolved app.target');

    const late = new Error('late');
    hold.reject(late);
    assert.equal(await outcome(first), 'rejected ERROR');
    assert.equal(errors.length, 1);
    assert.ok(errors[0] instanceof Rejection);
    assert.equal(errors[0].detail, late);
    assert.equal(stateService.current.name, 'app.target');
  });

  it("starts after the new transition's async onBefore, whichever settles first", async () => {
    for (const abortedFirst of [true, false]) {
      const { router, stateService, errors, hold } = await setup(true);
      const first = stateService.go('app.target');
      await flush();
      first.transition!.abort();

      const before = defer();
      router.transitionService.onBefore({}, () => before.promise);
      const second = stateService.go('app.target');
      await flush();
      assert.equal(router.globals.transition, first.transition);

      if (abortedFirst) {
        hold.resolve(undefined);
        assert.equal(await outcome(first), 'rejected ABORTED');
        assert.equal(router.globals.transition, null);
      }

      before.resolve();
      assert.equal(await outcome(second), 'resolved app.target');
      hold.resolve(undefined);
      assert.equal(await outcome(first), 'rejected ABORTED');
      assert.equal(stateService.current.name, 'app.target');
      assert.deepEqual(errors, []);
    }
  });

  it('overlaps the hooks: onExit runs twice and an abandoned onEnter keeps its effects', async () => {
    const { router, stateService, events, hold } = await setup(true);
    router.transitionService.onRetain({ retained: 'app' }, (trans) => {
      events.push(`retain app #${trans.$id}`);
    });
    const opened: number[] = [];
    router.transitionService.onEnter(
      { entering: 'app.target' },
      (trans) => void opened.push(trans.$id),
      { priority: 1 },
    );

    const first = stateService.go('app.target');
    await flush();
    first.transition!.abort();
    const second = stateService.go('app.target');
    await second;
    hold.resolve(undefined);
    assert.equal(await outcome(first), 'rejected ABORTED');

    const [a, b] = [first.transition!.$id, second.transition!.$id];
    assert.deepEqual(events, [
      `exit home #${a}`,
      `retain app #${a}`,
      `enter target #${a}`,
      `exit home #${b}`,
      `retain app #${b}`,
      `enter target #${b}`,
    ]);
    // Nothing undoes what the aborted transition's onEnter did.
    assert.deepEqual(opened, [a, b]);
  });

  it("fetches resolves again and enters with the new transition's values", async () => {
    const router = new UIRouter();
    router.plugin(goAfterAbortPlugin);
    router.plugin(resolvesPlugin);
    const gates = [defer<string>(), defer<string>()];
    const entered: unknown[] = [];
    let calls = 0;
    router.stateRegistry.register({
      name: 'target',
      resolve: [
        { token: 'data', deps: [], resolveFn: () => gates[calls++].promise },
      ],
      onEnter: (trans) => void entered.push(trans.injector().get('data')),
    });

    const first = router.stateService.go('target');
    await flush();
    first.transition!.abort();
    const second = router.stateService.go('target');
    await flush();
    assert.equal(calls, 2);

    gates[0].resolve('old');
    assert.equal(await outcome(first), 'rejected ABORTED');
    assert.equal(router.globals.transition, second.transition);

    gates[1].resolve('new');
    assert.equal(await outcome(second), 'resolved target');
    assert.deepEqual(entered, ['new']);
    assert.equal(second.transition!.injector().get('data'), 'new');
  });

  it("activates only the new transition's views while the two overlap", async () => {
    const router = new UIRouter();
    router.plugin(goAfterAbortPlugin);
    const { viewService } = router.plugin(viewsPlugin);
    const loads: (() => void)[] = [];
    let id = 0;
    viewService._pluginapi._viewConfigFactory(
      'test',
      (path, viewDecl): ViewConfig => ({
        $id: id++,
        path,
        viewDecl,
        loaded: false,
        async load() {
          const loading = defer();
          loads.push(loading.resolve);
          await loading.promise;
          this.loaded = true;

          return this;
        },
      }),
    );
    router.stateRegistry.decorator('views', (state) =>
      state.name
        ? {
            $default: {
              $type: 'test',
              $context: state,
              $name: '$default',
              $uiViewName: '$default',
              $uiViewContextAnchor: '',
            },
          }
        : {},
    );
    const seen: unknown[] = [];
    viewService.registerUIView({
      $type: 'test',
      id: 1,
      name: '$default',
      fqn: '$default',
      creationContext: router.stateRegistry.root(),
      config: undefined,
      configUpdated(config) {
        this.config = config;

        if (config) seen.push(config.path.at(-1)!._transition);
      },
    });
    router.stateRegistry.register({ name: 'target' });

    const first = router.stateService.go('target');
    await flush();
    first.transition!.abort();
    const second = router.stateService.go('target');
    await flush();
    assert.equal(loads.length, 2);

    loads[0]();
    assert.equal(await outcome(first), 'rejected ABORTED');
    assert.deepEqual(seen, []);

    loads[1]();
    assert.equal(await outcome(second), 'resolved target');
    assert.equal(seen.length, 1);
    assert.equal(seen[0], second.transition);
  });
});

describe('goAfterAbortPlugin with a location', () => {
  const states = (router: UIRouter, hold: Promise<void>) => {
    let held = false;
    router.plugin(goAfterAbortPlugin);
    router.stateRegistry.register({ name: 'a', url: '/a' });
    router.stateRegistry.register({
      name: 'b',
      url: '/b',
      onEnter: () => (held ? undefined : ((held = true), hold)),
    });
  };

  it('writes the url once on the memory location, and the aborted transition leaves it', async () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin);
    router.plugin(urlRulesPlugin);
    const hold = defer();
    states(router, hold.promise);
    const { stateService, urlService } = router;
    await stateService.go('a');

    const first = stateService.go('b');
    await flush();
    first.transition!.abort();
    await stateService.go('b');
    assert.equal(urlService!.url(), '/b');

    hold.resolve();
    assert.equal(await outcome(first), 'rejected ABORTED');
    assert.equal(urlService!.url(), '/b');
  });

  it('keeps the url a push-state navigation committed', async () => {
    const fake = createFakeBrowser('https://example.test/a');
    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, {
      window: fake.window,
      document: fake.document,
    });
    router.plugin(urlRulesPlugin);
    const hold = defer();
    states(router, hold.promise);
    const { stateService, urlService } = router;
    await stateService.go('a');

    // As a Back or Forward to /b does: the url first, then the sync.
    urlService!.url('/b');
    urlService!.sync();
    await flush();
    const first = router.globals.transition!;
    assert.equal(first.to().name, 'b');
    first.abort();
    await stateService.go('b');
    assert.equal(urlService!.url(), '/b');

    hold.resolve();
    assert.equal(await outcome(first.promise), 'rejected ABORTED');
    await flush();
    assert.equal(urlService!.url(), '/b');
    assert.equal(stateService.current.name, 'b');
    router.dispose();
  });

  it('keeps that url when the aborted transition settles while the new one is still entering', async () => {
    const fake = createFakeBrowser('https://example.test/a');
    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, {
      window: fake.window,
      document: fake.document,
    });
    router.plugin(urlRulesPlugin);
    const hold = defer();
    states(router, hold.promise);
    const { stateService, urlService } = router;
    await stateService.go('a');

    urlService!.url('/b');
    urlService!.sync();
    await flush();
    const first = router.globals.transition!;
    first.abort();
    const writes = fake.calls.length;

    const entering = defer();
    const second = stateService.go('b');
    second.transition!.onEnter({}, () => entering.promise);
    await flush();
    assert.equal(router.globals.transition, second.transition);

    hold.resolve();
    assert.equal(await outcome(first.promise), 'rejected ABORTED');
    await flush();
    assert.equal(router.globals.transition, second.transition);
    assert.equal(urlService!.url(), '/b');

    entering.resolve();
    assert.equal(await outcome(second), 'resolved b');
    assert.equal(urlService!.url(), '/b');
    assert.equal(fake.calls.length, writes);
    router.dispose();
  });
});
