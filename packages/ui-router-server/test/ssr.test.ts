import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  Rejection,
  RejectType,
  servicesPlugin,
  UIRouter,
  type StateDeclaration,
  type Transition,
} from '@uirouter/core';

import { installServerLocation } from '../src/location.ts';
import {
  isMalformedUrlError,
  redirectedTo,
  resetRouter,
  settle,
} from '../src/ssr.ts';

const later = <T>(value: T, ms = 5): Promise<T> =>
  new Promise((resolve) => {
    setTimeout(() => resolve(value), ms);
  });

const states = (): StateDeclaration[] => [
  { name: 'home', url: '/', resolve: { title: () => 'home' } },
  {
    name: 'sheet',
    url: '/sheet/:num',
    resolve: {
      title: [
        '$transition$',
        (trans: { params(): { num: string } }) =>
          later(`sheet ${trans.params().num}`),
      ],
    },
  },
  { name: 'a', url: '/a', redirectTo: 'b' },
  { name: 'b', url: '/b', resolve: { title: () => 'b' } },
  {
    name: 'broken',
    url: '/broken',
    resolve: { title: () => Promise.reject(new Error('no sheet')) },
  },
  {
    name: 'stuck',
    url: '/stuck',
    resolve: { title: () => new Promise<string>(() => {}) },
  },
  { name: 'notFound', resolve: { title: () => '404' } },
  {
    name: 'retired',
    url: '/retired',
    redirectTo: () => 'a',
    redirectStatusCode: 308,
  },
  {
    name: 'find',
    url: '/find?q',
    redirectStatusCode: 301,
    redirectTo: (trans) => {
      const q = String(trans.params().q ?? '');

      return q === q.toLowerCase()
        ? undefined
        : trans.targetState().withParams({ q: q.toLowerCase() });
    },
  },
  {
    name: 'quiet',
    url: '/quiet',
    redirectTo: (trans) =>
      trans.router.stateService.target('b', {}, { location: false }),
  },
];

const makeRouter = (otherwise = false): UIRouter => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  installServerLocation(router, { urlConfig: { strict: false } });

  // The failing cases assert the rejection; keep core's logger quiet.
  router.stateService.defaultErrorHandler(() => {});

  for (const state of states()) router.stateRegistry.register(state);

  if (otherwise) router.urlService.rules.otherwise({ state: 'notFound' });

  return router;
};

const microtasks = async (hops: number): Promise<void> => {
  for (let hop = 0; hop < hops; hop++) await Promise.resolve();
};

const slowState = (ms: number): StateDeclaration => ({
  name: 'slow',
  url: '/slow',
  resolve: { title: () => later('slow', ms) },
});

// Holds each call until the test releases one, oldest first, so no timer races the step it holds; a release with nothing held lets the next call through.
interface Gate<T> {
  hold: () => Promise<T>;
  release: () => void;
}

const gate = <T>(value: T): Gate<T> => {
  const waiting: ((value: T) => void)[] = [];
  let open = 0;

  return {
    hold: () => {
      if (open === 0)
        return new Promise<T>((resolve) => {
          waiting.push(resolve);
        });

      open--;

      return Promise.resolve(value);
    },
    release: () => {
      const next = waiting.shift();

      if (next) next(value);
      else open++;
    },
  };
};

// The slow state, each transition's resolve held until the test releases it.
const heldSlow = (router: UIRouter): (() => void) => {
  const { hold, release } = gate('slow');
  router.stateRegistry.register({
    name: 'slow',
    url: '/slow',
    resolve: { title: hold },
  });

  return release;
};

const isRejection =
  (type: RejectType) =>
  (error: { cause?: unknown }): boolean =>
    error.cause instanceof Rejection && error.cause.type === type;

const hookCount = (router: UIRouter): number =>
  router.transitionService.getHooks('onCreate').length +
  router.transitionService.getHooks('onBefore').length +
  router.transitionService.getHooks('onSuccess').length +
  router.transitionService.getHooks('onError').length;

describe('settle on a url its route cannot decode', () => {
  for (const otherwise of [false, true])
    it(`rejects with an error naming the url, otherwise ${otherwise}`, async () => {
      const router = makeRouter(otherwise);

      for (const path of ['/sheet/100%', '/sheet/%E0%A4%A', '/find?q=100%'])
        await assert.rejects(settle(router, path), (error: Error) => {
          assert.equal(
            error.message,
            `settle: '${path}' holds a malformed percent-escape, which its route cannot decode`,
          );
          assert.equal(error.name, 'MalformedUrlError');
          assert.ok(error.cause instanceof URIError);
          assert.ok(isMalformedUrlError(error));

          return true;
        });
    });

  it('decodes no undeclared search param', async () => {
    const transition = await settle(makeRouter(), '/sheet/7B?utm=100%');
    assert.equal(transition.params().num, '7B');
  });

  it('reports a url rule’s own URIError as the rule’s throw', async () => {
    const router = makeRouter();
    const thrown = new URIError('rule');
    router.urlService.rules.when('/throws', () => {
      throw thrown;
    });
    await assert.rejects(settle(router, '/throws'), (error: Error) => {
      assert.equal(error.message, 'settle: syncing /throws threw');
      assert.equal(error.cause, thrown);
      assert.equal(isMalformedUrlError(error), false);

      return true;
    });
  });
});

describe('isMalformedUrlError', () => {
  it('holds for an Error named MalformedUrlError, wherever it was built', () => {
    const elsewhere = Object.assign(new Error('x', { cause: new URIError() }), {
      name: 'MalformedUrlError',
    });

    assert.ok(isMalformedUrlError(elsewhere));
  });

  for (const [label, value] of [
    ['a bare URIError', new URIError('URI malformed')],
    ['an Error of another name', new Error('settle: syncing / threw')],
    ['a plain object with the name', { name: 'MalformedUrlError' }],
    [
      'an Error of the name without a URIError cause',
      Object.assign(new Error('x'), { name: 'MalformedUrlError' }),
    ],
    ['a string', 'MalformedUrlError'],
    ['undefined', undefined],
  ] as const)
    it(`fails for ${label}`, () => {
      assert.equal(isMalformedUrlError(value), false);
    });
});

describe('settle', () => {
  it('lands after an async resolve, its value readable at once', async () => {
    const router = makeRouter();
    const transition = await settle(router, '/sheet/7B');
    assert.equal(transition.to().name, 'sheet');
    assert.equal(transition.injector().get('title'), 'sheet 7B');
    assert.equal(router.globals.current.name, 'sheet');
  });

  it('settles a redirectTo chain on its final state', async () => {
    const router = makeRouter();
    const transition = await settle(router, '/a');
    assert.equal(transition.to().name, 'b');
    assert.equal(router.globals.current.name, 'b');
    assert.equal(router.urlService.url(), '/b');
  });

  it('rejects with an error whose cause is the transition’s rejection when a resolve fails', async () => {
    const router = makeRouter();

    await assert.rejects(
      settle(router, '/broken'),
      (error: Error) =>
        error.cause instanceof Rejection &&
        error.cause.type === RejectType.ERROR &&
        error.cause.detail instanceof Error &&
        error.cause.detail.message === 'no sheet',
    );
  });

  it('rejects an unknown url when the router declares no otherwise', async () => {
    const router = makeRouter();
    await assert.rejects(settle(router, '/nowhere'), {
      message: /no url rule matches \/nowhere/,
    });
  });

  it('settles an unknown url on the otherwise state', async () => {
    const router = makeRouter(true);
    const transition = await settle(router, '/nowhere');
    assert.equal(transition.to().name, 'notFound');
    assert.equal(transition.injector().get('title'), '404');
    const again = await settle(router, '/elsewhere');
    assert.equal(again.to().name, 'notFound');
  });

  it('follows a url rule that rewrites the url', async () => {
    const router = makeRouter();
    router.urlService.rules.when('/old', '/sheet/1');
    const transition = await settle(router, '/old');
    assert.equal(transition.params().num, '1');
  });

  it('rejects a url rule loop rather than spinning', async () => {
    const router = makeRouter();
    router.urlService.rules.when('/ping', '/pong');
    router.urlService.rules.when('/pong', '/ping');
    await assert.rejects(settle(router, '/ping'), {
      message: /rewrote its url more than 10 times/,
    });
  });

  it('rejects a url rule loop at the maxRewrites it is given', async () => {
    const router = makeRouter();
    router.urlService.rules.when('/ping', '/pong');
    router.urlService.rules.when('/pong', '/ping');
    await assert.rejects(settle(router, '/ping', { maxRewrites: 3 }), {
      message: /rewrote its url more than 3 times/,
    });
  });

  it('resolves at once on the path the router already stands on', async () => {
    const router = makeRouter();
    const first = await settle(router, '/sheet/7B');
    const second = await settle(router, '/sheet/7B');
    assert.equal(second, first);
  });

  it('settles a router the app already started, path after path', async () => {
    const router = makeRouter();
    router.urlService.url('/');
    router.urlService.listen();
    router.urlService.sync();
    const sheet = await settle(router, '/sheet/7B');
    assert.equal(sheet.to().name, 'sheet');
    assert.equal(sheet.injector().get('title'), 'sheet 7B');
    const redirected = await settle(router, '/a');
    assert.equal(redirected.to().name, 'b');
    assert.equal(router.urlService.url(), '/b');
  });

  it('removes its hooks on every exit', async () => {
    const router = makeRouter();
    const before = hookCount(router);
    await settle(router, '/sheet/7B');
    await settle(router, '/sheet/7B');
    await settle(router, '/broken').catch(() => {});
    await settle(router, '/nowhere').catch(() => {});
    await settle(router, '/stuck', { timeout: 20 }).catch(() => {});
    assert.equal(hookCount(router), before);
  });

  it('removes its hooks on every exit from a lazy load', async () => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'lazy',
      url: '/lazy',
      lazyLoad: () => later({}),
    });
    router.stateRegistry.register({
      name: 'failing',
      url: '/failing',
      lazyLoad: () => Promise.reject(new Error('no chunk')),
    });
    const before = hookCount(router);
    await settle(router, '/lazy');
    await assert.rejects(
      settle(router, '/failing'),
      (error: Error) =>
        error.cause instanceof Rejection &&
        error.cause.detail instanceof Error &&
        error.cause.detail.message === 'no chunk',
    );
    assert.equal(hookCount(router), before);
  });

  it('rejects and removes its hooks when starting the transition throws', async () => {
    const router = makeRouter();
    router.transitionService.onCreate({ to: 'b' }, () => {
      throw new Error('no create');
    });
    const before = hookCount(router);
    await assert.rejects(
      settle(router, '/b'),
      (error: Error) =>
        error.cause instanceof Rejection &&
        error.cause.detail instanceof Error &&
        error.cause.detail.message === 'no create',
    );
    assert.equal(hookCount(router), before);
  });

  it('rejects with a url rule’s throw as the cause and removes its hooks', async () => {
    const router = makeRouter();
    const thrown = new Error('no rule');
    router.urlService.rules.when('/throws', () => {
      throw thrown;
    });
    const before = hookCount(router);
    await assert.rejects(settle(router, '/throws'), {
      message: 'settle: syncing /throws threw',
      cause: thrown,
    });
    assert.equal(hookCount(router), before);
  });

  it('rejects when nothing lands within the timeout', async () => {
    const router = makeRouter();
    await assert.rejects(settle(router, '/stuck', { timeout: 20 }), {
      message: 'settle: /stuck did not land within 20ms',
    });
  });

  it('lands the next path after one times out and its transition then fails', async () => {
    const router = makeRouter();
    let fail!: (error: Error) => void;

    const failing = new Promise<string>((_, reject) => {
      fail = reject;
    });

    router.stateRegistry.register({
      name: 'slowFail',
      url: '/slowfail',
      resolve: { title: () => failing },
    });
    const release = heldSlow(router);
    await assert.rejects(settle(router, '/slowfail', { timeout: 10 }), {
      message: 'settle: /slowfail did not land within 10ms',
    });
    const settled = settle(router, '/slow');
    fail(new Error('late'));
    await later(null, 1);
    release();
    const transition = await settled;
    assert.equal(transition.to().name, 'slow');
  });

  it('answers concurrent calls each with the transition it started', async () => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'slow',
      url: '/slow',
      resolve: { title: () => later('slow', 20) },
    });

    const [first, second] = await Promise.allSettled([
      settle(router, '/sheet/7B'),
      settle(router, '/slow'),
    ]);

    assert.equal(
      second.status === 'fulfilled' && second.value.to().name,
      'slow',
    );
    assert.ok(
      first.status === 'rejected' &&
        first.reason instanceof Error &&
        first.reason.cause instanceof Rejection &&
        first.reason.cause.type === RejectType.SUPERSEDED,
    );
  });
  it('lands both calls when two settle the same path at once', async () => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'slow',
      url: '/slow',
      resolve: { title: () => later('slow', 20) },
    });
    const hooks = hookCount(router);

    const [first, second] = await Promise.all([
      settle(router, '/slow'),
      settle(router, '/slow'),
    ]);

    assert.equal(first.to().name, 'slow');
    assert.equal(second, first);
    assert.equal(hookCount(router), hooks);
  });

  for (const timeout of [10_000, 0])
    it(`lands a retry of a path that timed out, waiting ${timeout || 'without a limit'}`, async () => {
      const router = makeRouter();
      const release = heldSlow(router);
      const hooks = hookCount(router);
      await assert.rejects(settle(router, '/slow', { timeout: 10 }), {
        message: 'settle: /slow did not land within 10ms',
      });

      const retry = settle(router, '/slow', { timeout });
      release();
      const transition = await retry;

      assert.equal(transition.to().name, 'slow');
      assert.equal(router.globals.current.name, 'slow');
      assert.equal(hookCount(router), hooks);
    });

  it('lands where the router stands when a rule leads back there while another transition runs', async () => {
    const router = makeRouter();
    const { hold, release } = gate('away');
    router.stateRegistry.register({
      name: 'stuckAway',
      url: '/stuck-away',
      resolve: { title: hold },
    });
    router.urlService.rules.when('/home-alias', () =>
      router.stateService.target('home'),
    );
    const home = await settle(router, '/');
    const hooks = hookCount(router);
    const away = router.stateService.go('stuckAway');
    const awayAborted = assert.rejects(away, { type: RejectType.ABORTED });
    await later(null, 1);
    assert.equal(router.globals.transition?.to().name, 'stuckAway');

    const transition = await settle(router, '/home-alias');

    assert.equal(transition, home);
    release();
    await awayAborted;
    assert.equal(router.globals.current.name, 'home');
    assert.equal(hookCount(router), hooks);
  });

  it('rejects when a transition it did not start supersedes its own, and removes its hooks', async () => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'slow',
      url: '/slow',
      resolve: { title: () => later('slow', 20) },
    });
    const hooks = hookCount(router);
    const settled = settle(router, '/slow');
    const other = router.stateService.go('b');

    await assert.rejects(
      settled,
      (error: Error) =>
        error.cause instanceof Rejection &&
        error.cause.type === RejectType.SUPERSEDED &&
        !error.cause.redirected,
    );
    await other;
    assert.equal(router.globals.current.name, 'b');
    assert.equal(hookCount(router), hooks);
  });

  it('rejects a retry of a path whose timed-out transition was then aborted', async () => {
    const router = makeRouter();
    const release = heldSlow(router);
    const hooks = hookCount(router);
    await assert.rejects(settle(router, '/slow', { timeout: 10 }));
    router.globals.transition?.abort();

    const retry = assert.rejects(
      settle(router, '/slow'),
      isRejection(RejectType.ABORTED),
    );

    release();
    await retry;

    assert.equal(hookCount(router), hooks);
  });

  it('stays quiet when a timed-out transition is superseded after resetRouter clears the history', async () => {
    const router = makeRouter();
    const release = heldSlow(router);
    const rejections: unknown[] = [];

    // node:test fails a test on any unhandled rejection; take its listeners
    // off to collect them instead.
    const runnerListeners = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection');
    process.on('unhandledRejection', (reason) => rejections.push(reason));

    try {
      await assert.rejects(settle(router, '/slow', { timeout: 10 }), {
        message: 'settle: /slow did not land within 10ms',
      });
      const slow = router.globals.transition;
      await settle(router, '/b');
      resetRouter(router);
      release();

      await assert.rejects(slow?.promise, { type: RejectType.SUPERSEDED });
      await new Promise((resolve) => setImmediate(resolve));
    } finally {
      process.removeAllListeners('unhandledRejection');

      for (const listener of runnerListeners)
        process.on('unhandledRejection', listener);
    }

    assert.deepEqual(rejections, []);
  });

  it('rejects a path whose transition a rule leading back aborted while it still runs', async () => {
    const router = makeRouter();
    const release = heldSlow(router);
    router.urlService.rules.when('/home-alias', () =>
      router.stateService.target('home'),
    );
    await settle(router, '/');
    const slow = router.stateService.go('slow');
    const slowAborted = assert.rejects(slow, { type: RejectType.ABORTED });
    await later(null, 1);
    await settle(router, '/home-alias');
    const hooks = hookCount(router);

    const retry = assert.rejects(
      settle(router, '/slow'),
      isRejection(RejectType.ABORTED),
    );

    release();
    await retry;

    await slowAborted;
    assert.equal(router.globals.current.name, 'home');
    assert.equal(hookCount(router), hooks);
  });

  for (let hops = 0; hops < 25; hops++)
    for (const fails of [true, false])
      it(`answers a second call for a path with the first’s transition, started ${hops} microtasks after that one ${fails ? 'fails' : 'lands'} its resolve`, async () => {
        const router = makeRouter();
        let finish!: () => void;

        const title = new Promise<string>((resolve, reject) => {
          finish = () =>
            fails ? reject(new Error('late')) : resolve('pending');
        });

        router.stateRegistry.register({
          name: 'pending',
          url: '/pending',
          resolve: { title: () => title },
        });
        const hooks = hookCount(router);
        const first = settle(router, '/pending');

        const firstFailed =
          fails && assert.rejects(first, isRejection(RejectType.ERROR));

        await later(null, 1);

        finish();
        await microtasks(hops);
        const second = settle(router, '/pending', { timeout: 200 });

        if (firstFailed)
          await Promise.all([
            firstFailed,
            assert.rejects(second, isRejection(RejectType.ERROR)),
          ]);
        else assert.equal(await second, await first);
        assert.equal(hookCount(router), hooks);
      });

  for (const hops of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    it(`lands both calls on one transition when the second settles a redirecting path ${hops} microtasks after the first, before its redirect runs`, async () => {
      const router = makeRouter();
      router.stateRegistry.register(slowState(10));
      router.stateRegistry.register({
        name: 'toSlow',
        url: '/to-slow',
        redirectTo: 'slow',
      });
      const hooks = hookCount(router);

      const first = settle(router, '/to-slow');
      await microtasks(hops);
      const second = settle(router, '/to-slow', { timeout: 200 });

      const landed = await first;
      assert.equal(landed.to().name, 'slow');
      assert.equal(await second, landed);
      assert.equal(hookCount(router), hooks);
    });

  it('lands both calls on the second’s redirect when it settles a redirecting path once the first’s redirect runs and its own redirect starts first', async () => {
    const router = makeRouter();
    const release = heldSlow(router);
    router.stateRegistry.register({
      name: 'toSlow',
      url: '/to-slow',
      redirectTo: 'slow',
    });
    const hooks = hookCount(router);

    const first = settle(router, '/to-slow');
    await later(null, 1);
    assert.equal(router.globals.transition?.to().name, 'slow');
    const pending = router.globals.transition;
    const second = settle(router, '/to-slow');
    await later(null, 1);
    release();
    release();

    const landed = await second;
    assert.equal(await first, landed);
    assert.notEqual(landed, pending);
    assert.equal(landed.to().name, 'slow');
    assert.equal(router.globals.current.name, 'slow');
    assert.equal(hookCount(router), hooks);
  });

  it('rejects the first call when the second settles a redirecting path once the first’s redirect runs and its own hop is still held', async () => {
    const router = makeRouter();
    router.stateRegistry.register(slowState(10));
    router.stateRegistry.register({
      name: 'toSlow',
      url: '/to-slow',
      redirectTo: 'slow',
    });
    // An async guard holds each intermediate hop after it starts, ahead of core's redirect hook.
    const hop = gate(true);
    router.transitionService.onStart({ to: 'toSlow' }, hop.hold, {
      priority: 1,
    });

    const redirected = new Promise<void>((resolve) => {
      router.transitionService.onStart({ to: 'slow' }, () => resolve());
    });

    const hooks = hookCount(router);

    const first = settle(router, '/to-slow');
    hop.release();

    const firstSuperseded = assert.rejects(
      first,
      isRejection(RejectType.SUPERSEDED),
    );

    await redirected;
    const second = settle(router, '/to-slow');

    await firstSuperseded;
    assert.equal(router.globals.transition?.to().name, 'toSlow');
    hop.release();
    const landed = await second;
    assert.equal(landed.to().name, 'slow');
    assert.equal(router.globals.current.name, 'slow');
    assert.equal(hookCount(router), hooks);
  });

  // An async guard holds each transition in onBefore, past the point its onCreate hooks ran, until the test releases it; `started` resolves once the first one starts.
  interface SlowGuard {
    release: () => void;
    started: Promise<void>;
  }

  const guardSlow = (router: UIRouter): SlowGuard => {
    router.stateRegistry.register(slowState(20));
    const { hold, release } = gate(true);
    router.transitionService.onBefore({ to: 'slow' }, hold);

    const started = new Promise<void>((resolve) => {
      router.transitionService.onStart({ to: 'slow' }, () => resolve());
    });

    return { release, started };
  };

  it('lands both calls on one transition when two settle a path behind an async onBefore hook', async () => {
    const router = makeRouter();
    const { release, started } = guardSlow(router);
    const hooks = hookCount(router);

    const first = settle(router, '/slow');
    const second = settle(router, '/slow', { timeout: 200 });
    assert.ok(!router.globals.transition);
    release();
    await started;
    release();

    const landed = await first;
    assert.equal(landed.to().name, 'slow');
    assert.equal(await second, landed);
    assert.equal(hookCount(router), hooks);
  });

  for (const timeout of [10_000, 0])
    it(`lands a retry of a path behind an async onBefore hook that timed out, waiting ${timeout || 'without a limit'}`, async () => {
      const router = makeRouter();
      const { release, started } = guardSlow(router);
      const hooks = hookCount(router);
      await assert.rejects(settle(router, '/slow', { timeout: 5 }), {
        message: 'settle: /slow did not land within 5ms',
      });
      assert.ok(!router.globals.transition);

      const retry = settle(router, '/slow', { timeout });
      release();
      await started;
      release();
      const transition = await retry;

      assert.equal(transition.to().name, 'slow');
      assert.equal(router.globals.current.name, 'slow');
      assert.equal(hookCount(router), hooks);
    });

  // Holds a dynamic param change in flight until the test releases it; it re-runs no resolve.
  interface DynRouter {
    router: UIRouter;
    release: () => void;
  }

  const dynRouter = async (): Promise<DynRouter> => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'dyn',
      url: '/dyn?x',
      params: { x: { dynamic: true } },
    });
    await settle(router, '/dyn?x=1');
    const { hold, release } = gate(true);
    router.transitionService.onStart({ to: 'dyn' }, hold);

    return { router, release };
  };

  it('lands both calls with the new param when two settle a dynamic param change at once', async () => {
    const { router, release } = await dynRouter();
    const hooks = hookCount(router);

    const both = Promise.all([
      settle(router, '/dyn?x=2'),
      settle(router, '/dyn?x=2', { timeout: 200 }),
    ]);

    await later(null, 1);
    release();
    const [first, second] = await both;

    assert.equal(first.params().x, '2');
    assert.equal(second, first);
    assert.equal(router.globals.params.x, '2');
    assert.equal(hookCount(router), hooks);
  });

  for (const timeout of [10_000, 0])
    it(`lands a retry of a dynamic param change that timed out with the new param, waiting ${timeout || 'without a limit'}`, async () => {
      const { router, release } = await dynRouter();
      const hooks = hookCount(router);
      await assert.rejects(settle(router, '/dyn?x=2', { timeout: 5 }), {
        message: 'settle: /dyn?x=2 did not land within 5ms',
      });

      const retry = settle(router, '/dyn?x=2', { timeout });
      release();
      const transition = await retry;

      assert.equal(transition.params().x, '2');
      assert.equal(router.globals.params.x, '2');
      assert.equal(hookCount(router), hooks);
    });

  // A hook on every transition that returns a resolved promise, as an async hook does, holds each in onBefore for a microtask, ahead of core's ignore hook.
  const asyncBefore = (router: UIRouter): void => {
    router.transitionService.onBefore({}, () => Promise.resolve(true));
  };

  const sameTarget = [
    {
      name: 'a path',
      path: '/slow',
      setup: (): Promise<UIRouter> => {
        const router = makeRouter();
        router.stateRegistry.register(slowState(10));
        asyncBefore(router);

        return Promise.resolve(router);
      },
      check: (router: UIRouter, landed: Transition): void => {
        assert.equal(landed.to().name, 'slow');
        assert.equal(router.globals.current.name, 'slow');
      },
    },
    {
      name: 'a dynamic param change',
      path: '/dyn?x=2',
      setup: async (): Promise<UIRouter> => {
        const router = makeRouter();
        router.stateRegistry.register({
          name: 'dyn',
          url: '/dyn?x',
          params: { x: { dynamic: true } },
        });
        await settle(router, '/dyn?x=1');
        asyncBefore(router);

        return router;
      },
      check: (router: UIRouter, landed: Transition): void => {
        assert.equal(landed.params().x, '2');
        assert.equal(router.globals.params.x, '2');
      },
    },
  ];

  for (const { name, path, setup, check } of sameTarget) {
    it(`lands both calls when two settle ${name} behind an async onBefore hook at once`, async () => {
      const router = await setup();
      const hooks = hookCount(router);

      const [first, second] = await Promise.all([
        settle(router, path),
        settle(router, path, { timeout: 200 }),
      ]);

      check(router, first);
      check(router, second);
      assert.equal(hookCount(router), hooks);
    });

    for (let hops = 0; hops <= 6; hops++)
      it(`lands both calls when the second settles ${name} behind an async onBefore hook ${hops} microtasks after the first`, async () => {
        const router = await setup();
        const hooks = hookCount(router);

        const first = settle(router, path);
        await microtasks(hops);
        const second = settle(router, path, { timeout: 200 });

        const [landed, again] = await Promise.all([first, second]);
        check(router, landed);
        check(router, again);
        assert.equal(hookCount(router), hooks);
      });
  }

  it('lands both calls when the second settles a path behind an async onBefore hook a microtask after the first while another path runs', async () => {
    const router = makeRouter();
    router.stateRegistry.register(slowState(10));
    let release!: (title: string) => void;

    const held = new Promise<string>((resolve) => {
      release = resolve;
    });

    router.stateRegistry.register({
      name: 'other',
      url: '/other',
      resolve: { title: () => held },
    });
    asyncBefore(router);

    const started = new Promise<void>((resolve) => {
      router.transitionService.onStart({ to: 'other' }, () => resolve());
    });

    const hooks = hookCount(router);

    const other = settle(router, '/other');

    const otherRejected = assert.rejects(
      other,
      isRejection(RejectType.SUPERSEDED),
    );

    await started;
    assert.equal(router.globals.transition?.to().name, 'other');
    const first = settle(router, '/slow');
    await Promise.resolve();
    const second = settle(router, '/slow', { timeout: 200 });

    const [landed, again] = await Promise.all([first, second]);
    assert.equal(landed.to().name, 'slow');
    assert.equal(again, landed);
    assert.equal(router.globals.current.name, 'slow');
    release('other');
    await otherRejected;
    assert.equal(hookCount(router), hooks);
  });

  it('rejects an ignored call when the transition core compared it with heads elsewhere by its error hooks', async () => {
    const router = makeRouter();
    router.stateRegistry.register(slowState(20));
    await settle(router, '/');
    const hooks = hookCount(router);

    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const offPose = router.transitionService.onBefore(
      {},
      (transition) => {
        // Core's ignore hook compares the transition with itself, which it never started.
        router.globals.transition = transition;
      },
      { priority: -9998.5 },
    ) as () => void;

    await assert.rejects(
      settle(router, '/slow'),
      isRejection(RejectType.IGNORED),
    );
    offPose();
    // Core types the transition in flight as always set, yet clears it to null between transitions.
    Object.assign(router.globals, { transition: null });

    assert.equal(router.globals.current.name, 'home');
    assert.equal(hookCount(router), hooks);
  });

  for (const timeout of [10_000, 0])
    it(`rejects and removes its hooks when its own transition is aborted, waiting ${timeout || 'without a limit'}`, async () => {
      const router = makeRouter();
      const release = heldSlow(router);
      const hooks = hookCount(router);

      const settled = settle(router, '/slow', { timeout });
      const aborted = assert.rejects(settled, isRejection(RejectType.ABORTED));
      await later(null, 1);
      router.globals.transition?.abort();
      release();

      await aborted;
      assert.equal(hookCount(router), hooks);
    });

  it('rejects when another call returns the router to where it stands, and lands that call', async () => {
    const router = makeRouter();
    const release = heldSlow(router);
    router.urlService.rules.when('/home-alias', () =>
      router.stateService.target('home'),
    );
    const home = await settle(router, '/');
    const hooks = hookCount(router);

    const slow = settle(router, '/slow', { timeout: 0 });
    const slowAborted = assert.rejects(slow, isRejection(RejectType.ABORTED));
    await later(null, 1);

    assert.equal(await settle(router, '/home-alias'), home);
    release();
    await slowAborted;
    assert.equal(hookCount(router), hooks);
  });

  it('lands its own transition when an app hook starts another during the sync without returning it', async () => {
    const router = makeRouter();
    router.stateRegistry.register(slowState(10));
    const asides: Promise<unknown>[] = [];

    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const off = router.transitionService.onBefore({ to: 'slow' }, () => {
      asides.push(
        assert.rejects(router.stateService.go('b'), {
          type: RejectType.SUPERSEDED,
        }),
      );
    }) as () => void;

    const transition = await settle(router, '/slow');
    off();

    assert.equal(transition.to().name, 'slow');
    assert.equal(router.globals.current.name, 'slow');
    assert.equal(asides.length, 1);
    await Promise.all(asides);
  });
});

describe('redirectedTo', () => {
  it('reports nothing for a transition no redirect moved', async () => {
    const router = makeRouter();
    assert.equal(
      redirectedTo(router, await settle(router, '/sheet/7B')),
      undefined,
    );
  });

  it('reports a data redirectTo at 302 by default', async () => {
    const router = makeRouter();
    assert.deepEqual(redirectedTo(router, await settle(router, '/a')), {
      url: '/b',
      status: 302,
    });
  });

  it('answers with the status of the state the url matched, through a chain', async () => {
    const router = makeRouter();
    assert.deepEqual(redirectedTo(router, await settle(router, '/retired')), {
      url: '/b',
      status: 308,
    });
  });

  it('counts a redirect that changes only params, query included', async () => {
    const router = makeRouter();
    assert.deepEqual(
      redirectedTo(router, await settle(router, '/find?q=ABC')),
      { url: '/find?q=abc', status: 301 },
    );
    assert.equal(
      redirectedTo(router, await settle(router, '/find?q=xyz')),
      undefined,
    );
  });

  const registerReports = (
    router: UIRouter,
    redirectStatusCode?: 301,
  ): void => {
    router.stateRegistry.register({
      name: 'reports.**',
      url: '/reports',
      lazyLoad: () =>
        later({
          states: [
            {
              name: 'reports',
              url: '/reports',
              redirectTo: 'reports.summary',
              redirectStatusCode,
            },
            { name: 'reports.summary', url: '/summary' },
            { name: 'reports.detail', url: '/detail/:id' },
          ],
        }),
    });
  };

  it('reports nothing when a future state loads the state the url matched', async () => {
    const router = makeRouter();
    registerReports(router);
    const transition = await settle(router, '/reports/summary');
    assert.equal(transition.to().name, 'reports.summary');
    assert.notEqual(transition.redirectedFrom(), null);
    assert.equal(redirectedTo(router, transition), undefined);
  });

  it('reports nothing when a future state loads a state with params', async () => {
    const router = makeRouter();
    registerReports(router);
    assert.equal(
      redirectedTo(router, await settle(router, '/reports/detail/7')),
      undefined,
    );
  });

  it('reports a redirect the loaded state makes after a future state loads', async () => {
    const router = makeRouter();
    registerReports(router, 301);
    assert.deepEqual(redirectedTo(router, await settle(router, '/reports')), {
      url: '/reports/summary',
      status: 301,
    });
  });

  it('reports nothing when a lazy state retries itself', async () => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'lazy',
      url: '/lazy/:id',
      lazyLoad: () => later({}),
    });
    const transition = await settle(router, '/lazy/3');
    assert.equal(transition.to().name, 'lazy');
    assert.notEqual(transition.redirectedFrom(), null);
    assert.equal(redirectedTo(router, transition), undefined);
  });

  const guardReports = (router: UIRouter, priority: number): void => {
    router.stateRegistry.register({ name: 'login', url: '/login' });
    router.transitionService.onBefore(
      { to: 'reports.**' },
      (transition) => transition.router.stateService.target('login'),
      { priority },
    );
  };

  it('reports a guard’s redirect that runs before a future state loads', async () => {
    const router = makeRouter();
    registerReports(router);
    guardReports(router, 10);
    assert.deepEqual(
      redirectedTo(router, await settle(router, '/reports/summary')),
      { url: '/login', status: 302 },
    );
  });

  it('answers with the future state’s status when a guard’s redirect chains on', async () => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'reports.**',
      url: '/reports',
      redirectStatusCode: 301,
      lazyLoad: () => later({ states: [{ name: 'reports', url: '/reports' }] }),
    });
    router.stateRegistry.register({
      name: 'login',
      url: '/login',
      redirectTo: 'b',
      redirectStatusCode: 307,
    });
    router.transitionService.onBefore(
      { to: 'reports.**' },
      (transition) => transition.router.stateService.target('login'),
      { priority: 10 },
    );
    assert.deepEqual(redirectedTo(router, await settle(router, '/reports')), {
      url: '/b',
      status: 301,
    });
  });

  it('reports a future state’s redirectTo when it loads nothing', async () => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'gone.**',
      url: '/gone',
      redirectTo: 'b',
    });
    router.stateRegistry.register({
      name: 'legacy.**',
      url: '/legacy',
      redirectTo: 'b',
      lazyLoad: () => later({}),
    });
    assert.deepEqual(redirectedTo(router, await settle(router, '/gone')), {
      url: '/b',
      status: 302,
    });
    assert.deepEqual(redirectedTo(router, await settle(router, '/legacy')), {
      url: '/b',
      status: 302,
    });
  });

  it('reports a hook’s redirect after a load leaves the url matching no state', async () => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'reports.**',
      url: '/reports',
      lazyLoad: () => later({ states: [{ name: 'reports', url: '/reports' }] }),
    });
    router.transitionService.onBefore({ to: 'reports.**' }, (transition) =>
      transition.router.stateService.target('b'),
    );
    assert.deepEqual(
      redirectedTo(router, await settle(router, '/reports/missing')),
      { url: '/b', status: 302 },
    );
  });

  it('reports a hook’s redirect after a load moves the url off every state', async () => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'reports.**',
      url: '/reports',
      lazyLoad: async () => {
        const result = await later({
          states: [{ name: 'reports', url: '/reports' }],
        });

        router.urlService.url('/missing');

        return result;
      },
    });
    router.transitionService.onBefore({ to: 'reports.**' }, (transition) =>
      transition.router.stateService.target('b'),
    );
    assert.deepEqual(redirectedTo(router, await settle(router, '/reports')), {
      url: '/b',
      status: 302,
    });
  });

  const fallBackOnReports = (
    router: UIRouter,
    redirect?: Pick<StateDeclaration, 'redirectTo' | 'redirectStatusCode'>,
  ): void => {
    router.stateRegistry.register({ name: 'fallback', url: '/fallback' });
    router.urlService.rules.otherwise('/fallback');
    router.stateRegistry.register({
      name: 'reports.**',
      url: '/reports',
      ...redirect,
      lazyLoad: () => later({ states: [{ name: 'reports', url: '/reports' }] }),
    });
  };

  it('reports a hook’s redirect after a load sends the url to otherwise', async () => {
    const router = makeRouter();
    fallBackOnReports(router);
    router.transitionService.onBefore({ to: 'reports.**' }, (transition) =>
      transition.router.stateService.target('b'),
    );
    assert.deepEqual(
      redirectedTo(router, await settle(router, '/reports/missing')),
      { url: '/b', status: 302 },
    );
  });

  it('reports a hook’s redirect onto the otherwise state after a load', async () => {
    const router = makeRouter();
    fallBackOnReports(router);
    router.transitionService.onBefore({ to: 'reports.**' }, (transition) =>
      transition.router.stateService.target('fallback'),
    );
    assert.deepEqual(
      redirectedTo(router, await settle(router, '/reports/missing')),
      { url: '/fallback', status: 302 },
    );
  });

  it('reports a future state’s redirectTo after a load sends the url to otherwise', async () => {
    const router = makeRouter();
    fallBackOnReports(router, { redirectTo: 'b', redirectStatusCode: 301 });
    assert.deepEqual(
      redirectedTo(router, await settle(router, '/reports/missing')),
      { url: '/b', status: 301 },
    );
  });

  const guardReportsPerTransition = (router: UIRouter): void => {
    router.stateRegistry.register({ name: 'login', url: '/login' });
    router.transitionService.onCreate({ to: 'reports.**' }, (transition) => {
      transition.onBefore({}, (redirected) =>
        redirected.router.stateService.target('login'),
      );
    });
  };

  it('reports a transition hook’s redirect that runs before a future state loads', async () => {
    const router = makeRouter();
    registerReports(router);
    guardReportsPerTransition(router);
    assert.deepEqual(
      redirectedTo(router, await settle(router, '/reports/summary')),
      { url: '/login', status: 302 },
    );
  });

  it('reports a transition hook’s redirect before a load that otherwise started', async () => {
    const router = makeRouter();
    registerReports(router);
    guardReportsPerTransition(router);
    router.urlService.rules.otherwise({ state: 'reports.summary' });
    assert.deepEqual(redirectedTo(router, await settle(router, '/nowhere')), {
      url: '/login',
      status: 302,
    });
  });

  it('reports nothing when otherwise targets a future state', async () => {
    const router = makeRouter();
    registerReports(router);
    router.urlService.rules.otherwise({ state: 'reports.summary' });
    const transition = await settle(router, '/nowhere');
    assert.equal(transition.to().name, 'reports.summary');
    assert.notEqual(transition.redirectedFrom(), null);
    assert.equal(redirectedTo(router, transition), undefined);
  });

  it('reports nothing for a redirect that leaves the url in place after a load', async () => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'hidden.**',
      url: '/hidden',
      lazyLoad: () =>
        later({
          states: [
            {
              name: 'hidden',
              url: '/hidden',
              redirectTo: (transition) =>
                transition.router.stateService.target(
                  'b',
                  {},
                  { location: false },
                ),
            },
          ],
        }),
    });
    const transition = await settle(router, '/hidden');
    assert.equal(transition.to().name, 'b');
    assert.equal(redirectedTo(router, transition), undefined);
  });

  it('reports a loaded state’s redirect onto the state the router already stands on', async () => {
    const router = makeRouter();
    await settle(router, '/b');
    router.stateRegistry.register({
      name: 'reports.**',
      url: '/reports',
      lazyLoad: () =>
        later({
          states: [
            {
              name: 'reports',
              url: '/reports',
              redirectTo: 'b',
              redirectStatusCode: 301,
            },
          ],
        }),
    });
    assert.deepEqual(redirectedTo(router, await settle(router, '/reports')), {
      url: '/b',
      status: 301,
    });
  });

  it('reports nothing when a load’s retry lands on the state the router already stands on', async () => {
    const router = makeRouter();
    router.stateRegistry.register({ name: 'item', url: '/item/:id' });
    const landed = await settle(router, '/item/1');
    router.stateRegistry.register({
      name: 'first.**',
      url: '/item/1',
      lazyLoad: () => later({ states: [{ name: 'first' }] }),
    });
    const transition = await settle(router, '/item/1');
    assert.equal(transition, landed);
    assert.equal(redirectedTo(router, transition), undefined);
  });

  it('reports nothing when a lazy state loads a closer match for the url', async () => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'docs',
      url: '/docs/:slug',
      lazyLoad: () =>
        later({ states: [{ name: 'docsSpecial', url: '/docs/special' }] }),
    });
    const transition = await settle(router, '/docs/special');
    assert.equal(transition.to().name, 'docsSpecial');
    assert.equal(redirectedTo(router, transition), undefined);
  });

  it('counts a redirect that only canonicalizes the url', async () => {
    const router = makeRouter();

    const canonical: StateDeclaration['redirectTo'] = (transition) =>
      transition.redirectedFrom() === null &&
      transition.router.urlService.url() !==
        transition.router.stateService.href(
          transition.to(),
          transition.params(),
        )
        ? transition.targetState()
        : undefined;

    router.stateRegistry.register({
      name: 'item',
      url: '/items/{id:int}',
      redirectStatusCode: 301,
      redirectTo: canonical,
    });
    router.stateRegistry.register({
      name: 'list',
      url: '/list?{page:int}',
      params: { page: { value: 1, squash: true } },
      redirectTo: canonical,
    });
    assert.deepEqual(redirectedTo(router, await settle(router, '/items/01')), {
      url: '/items/1',
      status: 301,
    });
    assert.deepEqual(
      redirectedTo(router, await settle(router, '/list?page=1')),
      { url: '/list', status: 302 },
    );
  });

  it('answers with the first redirect’s status when a redirect leads into a future state', async () => {
    const router = makeRouter();
    registerReports(router);
    router.stateRegistry.register({
      name: 'oldReports',
      url: '/old-reports',
      redirectTo: 'reports.summary',
      redirectStatusCode: 308,
    });
    const transition = await settle(router, '/old-reports');
    assert.equal(transition.to().name, 'reports.summary');
    assert.deepEqual(redirectedTo(router, transition), {
      url: '/reports/summary',
      status: 308,
    });
  });

  it('answers with the first redirect’s status through a chain after a future state loads', async () => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'reports.**',
      url: '/reports',
      lazyLoad: () =>
        later({
          states: [
            { name: 'reports', url: '/reports' },
            {
              name: 'reports.old',
              url: '/old',
              redirectTo: 'reports.older',
              redirectStatusCode: 301,
            },
            {
              name: 'reports.older',
              url: '/older',
              redirectTo: 'reports.summary',
              redirectStatusCode: 307,
            },
            { name: 'reports.summary', url: '/summary' },
          ],
        }),
    });
    assert.deepEqual(
      redirectedTo(router, await settle(router, '/reports/old')),
      { url: '/reports/summary', status: 301 },
    );
  });

  it('reports nothing when one settle loads nested future states', async () => {
    const router = makeRouter();
    router.stateRegistry.register({
      name: 'reports.**',
      url: '/reports',
      lazyLoad: () =>
        later({
          states: [
            { name: 'reports', url: '/reports' },
            {
              name: 'reports.admin.**',
              url: '/admin',
              lazyLoad: () =>
                later({
                  states: [
                    { name: 'reports.admin', url: '/admin' },
                    { name: 'reports.admin.users', url: '/users' },
                  ],
                }),
            },
          ],
        }),
    });
    const transition = await settle(router, '/reports/admin/users');
    assert.equal(transition.to().name, 'reports.admin.users');
    assert.equal(redirectedTo(router, transition), undefined);
  });

  it('reports a url on this origin when the landed state formats an empty leading param', async () => {
    const router = makeRouter();
    router.stateRegistry.register({ name: 'page', url: '/:lang/:slug' });
    router.stateRegistry.register({
      name: 'moved',
      url: '/:lang/moved/:slug',
      redirectTo: 'page',
    });
    router.stateRegistry.register({
      name: 'bare',
      url: '/bare',
      redirectTo: () => ({
        state: 'page',
        params: { lang: '', slug: 'evil.example' },
      }),
    });

    // A function redirectTo names the empty param itself; no request url carries it.
    assert.deepEqual(redirectedTo(router, await settle(router, '/bare')), {
      url: '/evil.example',
      status: 302,
    });
    // A caller that settles a '//…' path itself, past the verdict.
    assert.deepEqual(
      redirectedTo(router, await settle(router, '//moved/other.example')),
      { url: '/other.example', status: 302 },
    );
  });

  it('reports a redirect onto the state the router already stands on', async () => {
    const router = makeRouter();
    const stood = await settle(router, '/b');
    const transition = await settle(router, '/a');
    assert.notEqual(transition, stood);
    assert.equal(transition.to().name, 'b');
    assert.equal(transition.injector().get('title'), 'b');
    assert.deepEqual(redirectedTo(router, transition), {
      url: '/b',
      status: 302,
    });
    assert.equal(router.urlService.url(), '/b');
  });

  it('reports a params-only redirect onto the params the router already stands on', async () => {
    const router = makeRouter();
    await settle(router, '/find?q=abc');
    assert.deepEqual(
      redirectedTo(router, await settle(router, '/find?q=ABC')),
      { url: '/find?q=abc', status: 301 },
    );
  });

  it('reports the status of the matched state through a chain onto the current state', async () => {
    const router = makeRouter();
    await settle(router, '/b');
    assert.deepEqual(redirectedTo(router, await settle(router, '/retired')), {
      url: '/b',
      status: 308,
    });
  });

  it('reports nothing for a redirect onto the current state that leaves the url in place', async () => {
    const router = makeRouter();
    const landed = await settle(router, '/b');
    const transition = await settle(router, '/quiet');
    assert.equal(transition, landed);
    assert.equal(router.globals.successfulTransitions.peekTail(), landed);
    assert.equal(redirectedTo(router, transition), undefined);
  });

  it('reports nothing for the same url settled twice', async () => {
    const router = makeRouter();
    const first = await settle(router, '/sheet/7B');
    const second = await settle(router, '/sheet/7B');
    assert.equal(second, first);
    assert.equal(redirectedTo(router, second), undefined);
  });

  it('reports nothing for a url rule that rewrites the url', async () => {
    const router = makeRouter();
    router.urlService.rules.when('/old', '/sheet/1');
    assert.equal(redirectedTo(router, await settle(router, '/old')), undefined);
  });

  it('reports nothing for a redirect that leaves the url in place', async () => {
    const router = makeRouter();
    const transition = await settle(router, '/quiet');
    assert.equal(transition.to().name, 'b');
    assert.equal(redirectedTo(router, transition), undefined);
  });
});
