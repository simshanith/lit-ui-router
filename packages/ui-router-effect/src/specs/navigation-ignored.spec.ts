import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import type { RawParams, StateDeclaration } from '@uirouter/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Effect, Fiber } from 'effect';

import { go } from '../index.js';
import {
  type AnyRouter,
  asCore,
  CPU_BOUND_TIMEOUT,
  deferred,
  type Harness,
  harnesses,
  microtasks,
  report,
  reusable,
} from './go-harness.js';
import { tick } from './test-utils.js';

const DAY = new Date(2026, 0, 1);

const routers: AnyRouter[] = [];

const dispose = () => {
  for (const router of routers.splice(0)) router.dispose();
};

afterEach(dispose);

/** A router at `home`, where `x` redirects to `b` when asked to. */
async function setup(harness: Harness, redirect = false): Promise<AnyRouter> {
  const router = harness.create();
  routers.push(router);
  router.stateService.defaultErrorHandler(() => {});
  router.stateRegistry.register({ name: 'home' });
  router.stateRegistry.register({ name: 'b' });
  router.stateRegistry.register(
    redirect ? { name: 'x', redirectTo: 'b' } : { name: 'x' },
  );
  await router.stateService.go('home');

  return router;
}

/** How the other navigation ends, and the ignored `go`'s outcomes that match the router's final state. */
const endings = {
  throws: ['TransitionError, router at home'],
  'returns false': ['TransitionAborted, router at home'],
  redirects: ['success at b, router at b'],
  succeeds: ['success at x, router at x'],
  // From here on the older navigation runs on its own past the window.
  'is superseded': [
    'TransitionSuperseded, router at b',
    'success at x, router at x',
  ],
  'is superseded before its first hook': [
    'TransitionSuperseded, router at b',
    'success at x, router at x',
  ],
  'is aborted as it starts': [
    'TransitionAborted, router at home',
    'success at x, router at x',
  ],
} as const;

type Ending = keyof typeof endings;

/**
 * `ready`: the other `go` is newer and its hook has nothing to wait for.
 * `shared`: it is newer and waits on a promise that also releases the older one.
 * `earlier`: as `shared`, but it was called first.
 */
type Wait = 'ready' | 'shared' | 'earlier';

interface Cell {
  readonly ending: Ending;
  readonly wait: Wait;
  /** Microtasks from the newer `go` (or the shared promise) to the ignored one's release. */
  readonly delay: number;
  /** `onBefore` hooks only the ignored navigation runs. */
  readonly extraHooks: number;
}

const DELAYS = 17;

const EXTRA_HOOKS = [0, 3, 30];

const extraPriorities = [5, -5, 0, -9998, 9998];

/** A `go` to `x`, and a function that aborts its transition as an app would. */
function tracked(router: AnyRouter) {
  let abort = () => {};

  const deregister = router.transitionService.onCreate({}, (transition) => {
    abort = () => transition.abort();
  });

  const outcome = report(go(router, 'x'));
  // SAFETY: core types a deregistration function only as `Function`; it takes no arguments.
  (deregister as () => void)();

  return { outcome, abort };
}

/** Runs `callback` in the microtask after the router starts a transition. */
async function afterStart(router: AnyRouter, callback: () => void) {
  while (!router.globals.transition) await microtasks(1);

  callback();
}

async function runCell(router: AnyRouter, cell: Cell): Promise<string> {
  const { ending, wait, delay, extraHooks } = cell;
  const { transitionService } = router;
  const held = deferred();
  const shared = deferred();
  let hooks = 0;
  let starts = 0;

  const waits = {
    ready: [held.promise],
    shared: [held.promise, shared.promise],
    earlier: [shared.promise, held.promise],
  }[wait];

  transitionService.onBefore({ to: 'x' }, () => {
    hooks += 1;

    return waits[hooks - 1];
  });
  transitionService.onStart({ to: 'x' }, () => {
    starts += 1;

    if (ending === 'is superseded' && starts === 1)
      void report(go(router, 'b'));

    if (ending === 'throws') throw new Error('refused');

    return ending !== 'returns false';
  });

  const goHeld = () => {
    const deregisters = Array.from({ length: extraHooks }, (_, index) =>
      transitionService.onBefore({ to: 'x' }, () => {}, {
        priority: extraPriorities[index % extraPriorities.length],
      }),
    );

    const settled = report(go(router, 'x'));

    for (const deregister of deregisters) {
      // SAFETY: core types a deregistration function only as `Function`; it takes no arguments.
      (deregister as () => void)();
    }

    return settled;
  };

  const other = wait === 'earlier' ? tracked(router) : undefined;
  const outcome = goHeld();
  await microtasks(20);
  const followed = other ?? tracked(router);

  if (ending === 'is aborted as it starts') {
    if (wait === 'ready') followed.abort();
    else void afterStart(router, () => followed.abort());
  }

  if (ending === 'is superseded before its first hook')
    void afterStart(router, () => void report(go(router, 'b')));

  shared.resolve();
  void microtasks(delay).then(held.resolve);

  const settled = await outcome;
  await microtasks(100);

  return `${settled}, router at ${router.globals.current.name}`;
}

/** Collects garbage: `--expose-gc` reaches contexts created after it is set. */
const collectGarbage = (): void => {
  setFlagsFromString('--expose-gc');
  runInNewContext('gc')();
};

describe.each(harnesses)('go ignored for a newer one on $name', (harness) => {
  it('fails when the newer navigation is never allowed', async () => {
    const router = await setup(harness);
    const session = deferred();
    let hasSession = false;
    router.transitionService.onBefore({ to: 'x' }, () =>
      hasSession ? undefined : session.promise,
    );
    router.transitionService.onStart({ to: 'x' }, () => false);

    const older = report(go(router, 'x'));
    await tick();
    hasSession = true;
    const newer = report(go(router, 'x'));
    session.resolve();

    expect(await Promise.all([older, newer])).toEqual([
      'TransitionAborted',
      'TransitionAborted',
    ]);
    expect(router.globals.current.name).toBe('home');
  });

  describe.each<Wait>(['ready', 'shared', 'earlier'])(
    'with %s hooks',
    (wait) => {
      // SAFETY: the keys of a literal object.
      it.each(Object.keys(endings) as Ending[])(
        'settles as the router does at any delay when the other one %s',
        async (ending) => {
          const expected: readonly string[] = endings[ending];
          const misses: string[] = [];
          const router = await setup(harness, ending === 'redirects');
          const rewind = reusable(router);

          for (const extraHooks of EXTRA_HOOKS)
            for (let delay = 0; delay < DELAYS; delay += 1) {
              const actual = await runCell(router, {
                ending,
                wait,
                delay,
                extraHooks,
              });

              await rewind();

              if (!expected.includes(actual))
                misses.push(`${extraHooks} hooks, delay ${delay}: ${actual}`);
            }

          expect(misses).toEqual([]);
        },
        CPU_BOUND_TIMEOUT,
      );
    },
  );

  it.each([
    [true, ['TransitionError', 'TransitionError', 'TransitionError'], 'home'],
    [false, ['success at b', 'success at b', 'success at b'], 'b'],
  ])(
    'follows a redirect the router ignores for another go (which fails: %s)',
    async (fails, outcomes, restsAt) => {
      const router = await setup(harness, true);
      const redirect = deferred();
      const guard = deferred();
      const entering = deferred();
      let guards = 0;
      router.transitionService.onStart({ to: 'x' }, () => redirect.promise, {
        priority: 1,
      });
      router.transitionService.onBefore({ to: 'b' }, () => {
        guards += 1;

        return guards === 1 ? guard.promise : undefined;
      });

      const entered = entering.promise.then(() => {
        if (fails) throw new Error('b failed');
      });

      router.transitionService.onStart({ to: 'b' }, () => entered);

      const settled = [report(go(router, 'x'))];
      await tick();
      settled.push(report(go(router, 'x')));
      await tick();
      redirect.resolve();
      await tick();
      settled.push(report(go(router, 'b')));
      await tick();
      guard.resolve();
      await tick();
      entering.resolve();

      expect(await Promise.all(settled)).toEqual(outcomes);
      expect(router.globals.current.name).toBe(restsAt);
    },
  );

  it('fails when aborted as it succeeds, at any delay', async () => {
    const actual = new Set<string>();

    for (let delay = 0; delay < 40; delay += 1) {
      const router = await setup(harness);
      const settled = report(go(router, 'x'));
      const transition = router.globals.transition;
      void microtasks(delay).then(() => transition?.abort());
      actual.add(`${await settled}, router at ${router.globals.current.name}`);
    }

    expect([...actual].sort()).toEqual([
      'TransitionAborted, router at home',
      'success at x, router at x',
    ]);
  });

  it.each(['abort', 'dispose'] as const)(
    'settles with the navigation it repeats when its own %s follows the ignore',
    async (how) => {
      const actual = new Set<string>();

      for (let delay = 0; delay < 30; delay += 1) {
        const router = await setup(harness);
        const entering = deferred();
        router.transitionService.onStart({ to: 'x' }, () => entering.promise);
        void report(go(router, 'x'));
        await microtasks(5);
        const { outcome: settled, abort } = tracked(router);
        void microtasks(delay).then(() =>
          how === 'abort' ? abort() : router.dispose(),
        );
        void microtasks(40).then(entering.resolve);
        actual.add(
          `${await settled}, router at ${router.globals.current.name}`,
        );
      }

      expect([...actual]).toEqual([
        how === 'abort'
          ? 'success at x, router at x'
          : 'TransitionAborted, router at home',
      ]);
    },
  );

  it('fails with TransitionIgnored when a hook rejects with the router’s own ignore', async () => {
    const router = await setup(harness);
    const held = deferred();
    router.transitionService.onStart({ to: 'x' }, () => held.promise);
    void report(go(router, 'x'));

    const ignore = Effect.runPromise(
      Effect.flip(go(router, 'x', {}, { supercede: false })),
    ).then(({ rejection }) => {
      // oxlint-disable-next-line typescript/only-throw-error -- a hook can reject with the router's rejection
      throw rejection;
    });

    router.transitionService.onBefore({ to: 'b' }, () => ignore);

    expect(await report(go(router, 'b'))).toBe('TransitionIgnored');
    held.resolve();
  });

  it('fails with TransitionIgnored for a repeat with supercede false', async () => {
    const router = await setup(harness);
    const held = deferred();
    router.transitionService.onStart({ to: 'x' }, () => held.promise);

    const first = report(go(router, 'x'));
    await tick();

    expect(await report(go(router, 'x', {}, { supercede: false }))).toBe(
      'TransitionIgnored',
    );
    held.resolve();
    expect(await first).toBe('success at x');
  });

  describe('to the current state, held by an async hook', () => {
    /** A router at `p:1`, and a `go` there that waits for `release`, or for a redirect back from `x`. */
    async function held(redirected = false) {
      const router = await setup(harness);
      const { stateRegistry, stateService, transitionService } = asCore(router);
      stateRegistry.register({ name: 'p', params: { id: '0' } });
      await stateService.go('p', { id: '1' });

      const { promise, resolve: release } = deferred();

      const back = promise.then(() =>
        redirected ? stateService.target('p', { id: '1' }) : undefined,
      );

      const to = redirected ? 'x' : 'p';

      // Only the first, so that other navigations there pass.
      transitionService.onBefore({ to }, () => back, { invokeLimit: 1 });
      const effect = go(router, to, redirected ? {} : { id: '1' });

      return { router: asCore(router), effect, release };
    }

    const at = ({ globals }: ReturnType<typeof asCore>) =>
      `${globals.current.name}:${globals.params.id}`;

    describe.each([
      ['called with it', false],
      ['redirected back to it', true],
    ])('%s', (_, redirected) => {
      it.each([
        ['another state', 'b', {}, 'b:undefined'],
        ['other parameters', 'p', { id: '2' }, 'p:2'],
      ])(
        'fails when the router moved to %s meanwhile',
        async (_, to, params, moved) => {
          const { router, effect, release } = await held(redirected);

          const settled = Effect.runPromise(Effect.flip(effect));
          await tick();
          await router.stateService.go(to, params);
          release();
          const error = await settled;

          expect(error._tag).toBe('TransitionSuperseded');
          expect(error.message).toBe(
            'Another navigation moved the router away from the target',
          );
          expect(error.toJSON()).toMatchObject({
            rejectType: 2,
            target: { state: redirected ? 'x' : 'p' },
          });
          expect(at(router)).toBe(moved);
        },
      );

      it('succeeds when the router did not move', async () => {
        const { router, effect, release } = await held(redirected);

        const settled = Effect.runPromise(effect);
        await tick();
        release();
        const route = await settled;

        expect(route.current?.name).toBe('p');
        expect(route.params.id).toBe('1');
        expect(at(router)).toBe('p:1');
      });

      it('leaves the router where it moved to when interrupted', async () => {
        const { router, effect, release } = await held(redirected);

        const fiber = Effect.runFork(effect);
        await tick();
        await router.stateService.go('b');
        await Effect.runPromise(Fiber.interrupt(fiber));
        release();
        await tick();

        expect(at(router)).toBe('b:undefined');
      });
    });

    it('succeeds when the router moved away and back', async () => {
      const { router, effect, release } = await held();

      const settled = Effect.runPromise(effect);
      await tick();
      await router.stateService.go('b');
      const back = router.stateService.go('p', { id: '1' });
      await back;
      release();

      expect((await settled).transition).toBe(back.transition);
    });

    it('succeeds when the router reloaded the state', async () => {
      const { router, effect, release } = await held();

      const settled = report(effect);
      await tick();
      await router.stateService.reload();
      release();

      expect(await settled).toBe('success at p');
    });

    it('succeeds when another navigation failed', async () => {
      const { router, effect, release } = await held();
      router.transitionService.onStart({ to: 'b' }, () => false);

      const settled = report(effect);
      await tick();
      expect(await report(go(router, 'b'))).toBe('TransitionAborted');
      release();

      expect(await settled).toBe('success at p');
    });

    it('succeeds, and aborts another navigation still in flight', async () => {
      const { router, effect, release } = await held();
      const starting = deferred();
      router.transitionService.onStart({ to: 'b' }, () => starting.promise);

      const settled = report(effect);
      await tick();
      const other = report(go(router, 'b'));
      await tick();
      release();

      expect(await settled).toBe('success at p');
      starting.resolve();
      expect(await other).toBe('TransitionAborted');
      expect(at(router)).toBe('p:1');
    });

    it('succeeds when the state was only deregistered meanwhile', async () => {
      const { router, effect, release } = await held();

      const settled = report(effect);
      await tick();
      router.stateRegistry.deregister('p');
      release();

      expect(await settled).toBe('success at p');
    });

    it('fails when the router moved and the state was deregistered', async () => {
      const { router, effect, release } = await held();

      const settled = report(effect);
      await tick();
      await router.stateService.go('b');
      router.stateRegistry.deregister('p');
      release();

      expect(await settled).toBe('TransitionSuperseded');
    });

    it('succeeds when the state was only registered again meanwhile', async () => {
      const { router, effect, release } = await held();
      const declaration = router.stateRegistry.get('p');

      const settled = report(effect);
      await tick();
      router.stateRegistry.deregister('p');
      router.stateRegistry.register(declaration);
      release();

      expect(await settled).toBe('success at p');
    });

    it('fails when only the parameters moved and the state was deregistered', async () => {
      const { router, effect, release } = await held();

      const settled = report(effect);
      await tick();
      await router.stateService.go('p', { id: '2' });
      router.stateRegistry.deregister('p');
      release();

      expect(await settled).toBe('TransitionSuperseded');
      expect(at(router)).toBe('p:2');
    });

    // The headless runtime takes no function as a default.
    describe.skipIf(harness.name.startsWith('ui-router-runtime'))(
      'with a default that changes meanwhile',
      () => {
        /** A held `go` to the current `p`, whose default was `null` and is `'ada'` now. */
        async function heldAtDefault() {
          const router = asCore(await setup(harness));
          const { promise, resolve: release } = deferred();
          let user: string | null = null;
          router.stateRegistry.register({
            name: 'p',
            params: { user: { value: () => user } },
          });
          await router.stateService.go('p');
          router.transitionService.onBefore({ to: 'p' }, () => promise, {
            invokeLimit: 1,
          });
          const settled = report(go(router, 'p'));
          await tick();
          user = 'ada';

          return { router, settled, release };
        }

        it('succeeds when the router did not move', async () => {
          const { router, settled, release } = await heldAtDefault();
          release();

          expect(await settled).toBe('success at p');
          expect(router.globals.params.user).toBeNull();
        });

        it('fails when the router moved to the new default', async () => {
          const { router, settled, release } = await heldAtDefault();
          await router.stateService.go('p', {}, { inherit: false });
          release();

          expect(await settled).toBe('TransitionSuperseded');
          expect(router.globals.params.user).toBe('ada');
        });
      },
    );

    /** A held `go` to the current `p.k`, with `q` at `from`. */
    async function heldInChild(
      parent: StateDeclaration,
      child: StateDeclaration,
      from: RawParams,
    ) {
      const router = asCore(await setup(harness));
      const { promise, resolve: release } = deferred();
      router.stateRegistry.register({ ...parent, name: 'p' });
      router.stateRegistry.register({ ...child, name: 'p.k' });
      await router.stateService.go('p.k', from);
      router.transitionService.onBefore({ to: 'p.k' }, () => promise, {
        invokeLimit: 1,
      });
      const settled = report(go(router, 'p.k', from));
      await tick();

      return { router, settled, release };
    }

    it('fails when only a parameter of the parent state changed', async () => {
      const { router, settled, release } = await heldInChild(
        { params: { q: '0' } },
        {},
        { q: '1' },
      );

      await router.stateService.go('p.k', { q: '2' });
      release();

      expect(await settled).toBe('TransitionSuperseded');
      expect(router.globals.current.name).toBe('p.k');
    });

    it('succeeds when the child declares a parameter of its parent again', async () => {
      const { settled, release } = await heldInChild(
        { url: '/p?{q:date}', params: { q: DAY } },
        { params: { q: null } },
        {},
      );

      release();

      expect(await settled).toBe('success at p.k');
    });

    it('fails when the router moved to a new declaration of the state', async () => {
      const { router, effect, release } = await held();

      const settled = report(effect);
      await tick();
      router.stateRegistry.deregister('p');
      router.stateRegistry.register({ name: 'p', params: { id: '0' } });
      await router.stateService.go('p', { id: '1' });
      release();

      expect(await settled).toBe('TransitionSuperseded');
      expect(at(router)).toBe('p:1');
    });

    it('leaves no rejection unhandled when the router cannot compare the target', async () => {
      const router = asCore(await setup(harness));
      // The `date` type throws on `null`.
      router.stateRegistry.register({
        name: 'p',
        url: '/p?{day:date}',
        params: { day: { value: null, dynamic: true } },
      });
      await router.stateService.go('p');
      router.transitionService.onBefore({ to: 'p' }, () => tick());
      const listener = vi.fn();
      process.on('unhandledRejection', listener);

      try {
        const error = await Effect.runPromise(Effect.flip(go(router, 'p')));
        await tick();

        expect(error._tag).toBe('TransitionError');
        expect(error.message).toContain('getFullYear');
        expect(listener).not.toHaveBeenCalled();
      } finally {
        process.off('unhandledRejection', listener);
      }
    });

    describe('when the router cannot compare the target of a plain navigation', () => {
      /** At `p`, whose `day` is `null`: the `date` type's `equals` throws on it. */
      async function atNullDate() {
        const router = asCore(await setup(harness));
        const { promise, resolve: release } = deferred();
        const onError = vi.fn();
        const errorHandler = vi.fn();
        router.stateRegistry.register({
          name: 'p',
          url: '/p?{day:date}',
          params: { day: { value: null, dynamic: true } },
        });
        await router.stateService.go('p');
        router.stateService.defaultErrorHandler(errorHandler);
        router.transitionService.onError({ to: 'p' }, onError);
        router.transitionService.onBefore({ to: 'x' }, () => promise);

        /** What a caller of `stateService.go` sees. */
        const navigate = async (day?: Date) => {
          let settled: Promise<unknown>;

          try {
            settled = router.stateService.go('p', { day });
          } catch (error) {
            return `throws ${String(error)}`;
          }

          const outcome = await settled.then(() => 'resolves', String);

          return [
            outcome.replace(/\$id: \d+/, '$id'),
            `onError ${onError.mock.calls.length}`,
            `defaultErrorHandler ${errorHandler.mock.calls.length}`,
            `at ${router.globals.current.name}`,
          ].join('; ');
        };

        return { router, navigate, release };
      }

      it.each([
        ['to the same value', undefined],
        ['to a date', DAY],
      ])('rejects it as without a running go, %s', async (_, day) => {
        const alone = await (await atNullDate()).navigate(day);
        const { router, navigate, release } = await atNullDate();
        const running = report(go(router, 'x'));

        expect(await navigate(day)).toBe(alone);
        expect(alone).toMatch(
          /^Transition Rejection.*getFullYear.*; onError 1; defaultErrorHandler 1; at p$/,
        );
        release();
        expect(await running).toBe('success at x');
      });

      it('rejects one that repeats the running go, as it does a repeat of a plain navigation', async () => {
        const outcomes = [];

        for (const start of ['stateService.go', 'go']) {
          const router = asCore(await setup(harness));
          const { promise, resolve: release } = deferred();
          router.stateRegistry.register({
            name: 'p',
            url: '/p?{day:date}',
            params: { day: null },
          });
          await router.stateService.go('p');
          router.transitionService.onStart({ to: 'x' }, () => promise);

          const running =
            start === 'go'
              ? report(go(router, 'x'))
              : router.stateService.go('x').then(() => 'success at x');

          await tick();
          const repeat = router.stateService.go('x');
          await expect(repeat).rejects.toHaveProperty(
            'detail.message',
            expect.stringContaining('getFullYear'),
          );
          release();
          outcomes.push(await running);
        }

        expect(outcomes).toEqual(['success at x', 'success at x']);
      });

      it('counts it as another navigation for the followers of an interrupted go', async () => {
        const { router, navigate } = await atNullDate();
        const held = deferred();
        router.stateRegistry.register({ name: 'p.k' });
        router.transitionService.onStart({ to: 'p.k' }, () => held.promise);
        const owner = Effect.runFork(go(router, 'p.k', { day: DAY }));
        const follower = report(go(router, 'p.k', { day: DAY }));
        await tick();
        await Effect.runPromise(Fiber.interrupt(owner));

        expect(await navigate()).toContain('getFullYear');
        held.resolve();
        expect(await follower).toBe('TransitionAborted');
        expect(router.globals.current.name).toBe('p');
      });
    });

    it('fails when the router moved to a value the type cannot compare', async () => {
      const router = asCore(await setup(harness));
      const { promise, resolve: release } = deferred();
      router.stateRegistry.register({
        name: 'p',
        url: '/p?{day:date}',
        params: { day: null },
      });
      await router.stateService.go('p', { day: DAY });
      router.transitionService.onBefore({ to: 'p' }, () => promise, {
        invokeLimit: 1,
      });
      const settled = report(go(router, 'p', { day: DAY }));
      await tick();
      await router.stateService.go('b');
      await router.stateService.go('p', { day: null });
      release();

      expect(await settled).toBe('TransitionSuperseded');
      expect(router.globals.params.day).toBeNull();
    });

    describe.each([
      ['the hash', { day: DAY }, { day: DAY, '#': 'top' }],
      ['a dynamic parameter', { day: DAY, tab: 'a' }, { day: DAY, tab: 'b' }],
      ['a typed parameter', { day: DAY }, { day: new Date(2026, 0, 2) }],
    ])('when only %s changes meanwhile', (_, from, to) => {
      async function atTyped() {
        const router = asCore(await setup(harness));
        const { promise, resolve: release } = deferred();
        router.stateRegistry.register({
          name: 'p',
          url: '/p?tab&{day:date}',
          params: { tab: { value: 'a', dynamic: true } },
        });
        await router.stateService.go('p', from);
        router.transitionService.onBefore({ to: 'p' }, () => promise, {
          invokeLimit: 1,
        });

        return { router, release };
      }

      it('fails, although stateService.go resolves', async () => {
        const plain = await atTyped();
        const resolved = plain.router.stateService.go('p', from);
        await tick();
        await plain.router.stateService.go('p', to);
        plain.release();

        expect((await resolved).name).toBe('p');

        const { router, release } = await atTyped();
        const settled = report(go(router, 'p', from));
        await tick();
        await router.stateService.go('p', to);
        release();

        expect(await settled).toBe('TransitionSuperseded');
        expect(router.globals.params).toMatchObject(to);
      });

      it('succeeds when it changed back to an equal value', async () => {
        const { router, release } = await atTyped();
        const settled = report(go(router, 'p', from));
        await tick();
        await router.stateService.go('p', to);
        await router.stateService.go('p', structuredClone(from));
        release();

        expect(await settled).toBe('success at p');
      });
    });
  });

  it(
    'retains no settled navigation while a go never settles',
    async () => {
      const router = await setup(harness);
      router.transitionService.onBefore(
        { to: 'x' },
        () => new Promise<undefined>(() => {}),
      );
      const pending = Effect.runFork(go(router, 'x'));
      const settled: WeakRef<object>[] = [];

      for (let index = 0; index < 100; index += 1) {
        const to = index % 2 ? 'home' : 'b';
        settled.push(new WeakRef(router.stateService.go(to).transition!));
        await tick();
        await report(go(router, to));
      }

      await tick();
      collectGarbage();

      // The router itself keeps the last few.
      expect(
        settled.filter((transition) => transition.deref()).length,
      ).toBeLessThan(10);
      await Effect.runPromise(Fiber.interrupt(pending));
    },
    CPU_BOUND_TIMEOUT,
  );

  it.each([
    ['the transition', -9999],
    ['the transition', -9998.9999],
    ['the service', -9999],
    ['the service', -9998.9999],
  ] as const)(
    'follows the navigation it repeats past an async hook on %s at %d',
    async (on, priority) => {
      const misses: string[] = [];
      const router = await setup(harness);
      const { transitionService } = asCore(router);
      const rewind = reusable(router);

      for (let hooked = 0; hooked < 12; hooked += 1)
        for (let delay = 0; delay < 12; delay += 1) {
          const entering = deferred();
          const hook = () => microtasks(hooked);

          if (on === 'the service')
            transitionService.onBefore({ to: 'x' }, hook, { priority });
          else
            transitionService.onCreate({ to: 'x' }, (transition) => {
              transition.onBefore({}, hook, { priority });
            });

          transitionService.onStart({ to: 'x' }, () => entering.promise);

          const settled = [report(go(router, 'x'))];
          await microtasks(delay);
          settled.push(report(go(router, 'x')));
          void microtasks(60).then(entering.resolve);
          const actual = await Promise.all(settled);
          await rewind();

          // Both can pass the check before either starts: then the later one supersedes.
          if (
            actual[1] !== 'success at x' ||
            !['success at x', 'TransitionSuperseded'].includes(actual[0])
          )
            misses.push(`hook ${hooked}, delay ${delay}: ${actual.join()}`);
        }

      expect(misses).toEqual([]);
    },
    CPU_BOUND_TIMEOUT,
  );

  it('follows a navigation already in flight to its failure', async () => {
    const router = await setup(harness);
    const held = deferred();
    const refused = held.promise.then(() => false as const);
    router.transitionService.onStart({ to: 'x' }, () => refused);

    const first = report(go(router, 'x'));
    const second = report(go(router, 'x'));
    held.resolve();

    expect(await Promise.all([first, second])).toEqual([
      'TransitionAborted',
      'TransitionAborted',
    ]);
  });

  it('restarts followers once the navigation they follow is interrupted', async () => {
    const router = await setup(harness);
    const held = deferred();
    router.transitionService.onStart({ to: 'x' }, () => held.promise);

    const owner = Effect.runFork(go(router, 'x'));
    const followers = [report(go(router, 'x')), report(go(router, 'x'))];
    await tick();
    await Effect.runPromise(Fiber.interrupt(owner));
    held.resolve();

    expect(await Promise.all(followers)).toEqual([
      'success at x',
      'success at x',
    ]);
  });

  it('counts a navigation to the current state as another one for the followers of an interrupted go', async () => {
    const router = await setup(harness);
    const held = deferred();
    router.transitionService.onStart({ to: 'x' }, () => held.promise);

    const owner = Effect.runFork(go(router, 'x'));
    const follower = report(go(router, 'x'));
    await tick();
    await Effect.runPromise(Fiber.interrupt(owner));
    await router.stateService.go('home');
    held.resolve();

    expect(await follower).toBe('TransitionAborted');
    expect(router.globals.current.name).toBe('home');
  });

  it('succeeds at the current state while another navigation is in flight', async () => {
    const router = await setup(harness);
    const held = deferred();
    router.transitionService.onStart({ to: 'x' }, () => held.promise);

    const away = report(go(router, 'x'));
    await tick();

    expect(await report(go(router, 'home'))).toBe('success at home');
    held.resolve();
    expect(await away).toBe('TransitionAborted');
    expect(router.globals.current.name).toBe('home');
  });
});
