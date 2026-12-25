import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import { afterEach, describe, expect, it } from 'vitest';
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
