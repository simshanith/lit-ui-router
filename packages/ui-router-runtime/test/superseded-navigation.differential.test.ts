import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { coreRouter } from '@tools/router-oracle/core-router';
import { drain, ticks } from '@tools/router-oracle/pipeline';

import { memoryLocationPlugin } from '../src/location-memory.ts';
import { Rejection, RejectType } from '../src/rejection.ts';
import { resolvesPlugin } from '../src/resolves.ts';
import { UIRouter } from '../src/router.ts';
import type { StateDeclaration } from '../src/state-tree.ts';
import type { Transition } from '../src/transition.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';

// A navigation started in the microtasks between an older one's last hook and its success (#3086).
// The routers take different numbers of microtasks per step, so each case sweeps every gap across the
// older one's success and asserts what holds at all of them, never the gap itself.

const GAPS = Array.from({ length: 40 }, (_, gap) => gap);

const defer = () => {
  let resolve!: () => void;

  const promise = new Promise<void>((onResolve) => {
    resolve = onResolve;
  });

  return { promise, resolve };
};

const withUrls = (router: UIRouter): UIRouter => {
  router.plugin(memoryLocationPlugin, { html5Mode: true });
  router.plugin(urlRulesPlugin);

  return router;
};

const ROUTERS = {
  // SAFETY: core's router has every member these cases use.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's class and the runtime's share no declared type
  '@uirouter/core': () => coreRouter() as unknown as UIRouter,
  runtime: () => withUrls(new UIRouter()),
  'runtime with resolvesPlugin': () => {
    const router = withUrls(new UIRouter());
    router.plugin(resolvesPlugin);

    return router;
  },
} satisfies Record<string, () => UIRouter>;

interface Race {
  router: UIRouter;
  /** Resolves once the older navigation has settled and the queue has drained. */
  settled: Promise<void>;
}

type Start = (router: UIRouter) => Promise<StateDeclaration>;

interface Scenario {
  /** Where the router is before the race; default `home`. */
  from?: Start;
  /** Starts the older navigation; its first `onEnter` or `onRetain` hook holds until released. */
  older?: Start;
  newer?: Start;
  setup?: (race: Race) => void;
}

/** A race the newer navigation must win at every gap. */
interface Overtaken {
  label: string;
  scenario: () => Scenario;
  /** Where the router ends; default `b`. */
  ends?: string;
  p?: string;
}

interface Outcome {
  gap: number;
  older: string;
  newer: string;
  /** Each transition's start and settling, in order, as `x success`. */
  events: string[];
  /** Whether the older navigation had succeeded before the newer one was asked for. */
  sequential: boolean;
  current: string;
  /** The current `p` param, where the state has one. */
  p: unknown;
  url: string;
  /** What the older navigation rejected with. */
  rejection: Rejection | undefined;
  /** What reached the default error handler. */
  handled: unknown[];
  newest: Transition | undefined;
  router: UIRouter;
}

const go =
  (name: string, params?: { p: string }): Start =>
  ({ stateService }) =>
    stateService.go(name, params);

const settle = (promise: Promise<unknown>) =>
  promise.then(
    () => ({ result: 'resolved', rejection: undefined }),
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a promise's rejection value is untyped
    (error: unknown) => {
      // SAFETY: both routers reject with a Rejection, whose type is one of RejectType's numbers.
      const rejection = error as Rejection;

      return { result: `rejected ${RejectType[rejection.type]}`, rejection };
    },
  );

/** Runs the newer navigation `gap` microtasks after the older one's last pending hook is released. */
const race = async (
  create: () => UIRouter,
  gap: number,
  { from = go('home'), older = go('x'), newer = go('b'), setup }: Scenario,
): Promise<Outcome> => {
  const router = create();
  const { globals, stateRegistry, stateService, transitionService } = router;
  const handled: unknown[] = [];
  stateService.defaultErrorHandler((error) => handled.push(error));

  for (const name of ['home', 'x', 'b', 'r'])
    stateRegistry.register({ name, url: `/${name}` });

  stateRegistry.register({
    name: 'd',
    url: '/d?p',
    params: { p: { value: '0', dynamic: true } },
  });

  await from(router);

  const hold = defer();
  const done = defer();
  const events: string[] = [];
  let first: Transition | undefined;

  const holdFirst = (trans: Transition) => {
    if (first) return undefined;

    first = trans;

    return hold.promise;
  };

  transitionService.onEnter({}, holdFirst);
  transitionService.onRetain({ retained: 'd' }, holdFirst);
  transitionService.onStart(
    {},
    (trans) => void events.push(`#${trans.$id} start`),
    { priority: 10_000 },
  );
  transitionService.onSuccess(
    {},
    (trans) => void events.push(`#${trans.$id} success`),
  );
  transitionService.onError(
    {},
    (trans) => void events.push(`#${trans.$id} error`),
  );

  setup?.({ router, settled: done.promise });

  const olderSettled = settle(older(router));
  await drain();
  assert.ok(first, 'the older navigation reached its held hook');

  hold.resolve();
  await ticks(gap);
  const sequential = first.success === true;
  const newerSettled = settle(newer(router));

  const { result, rejection } = await olderSettled;
  await drain();
  done.resolve();
  const { result: newerResult } = await newerSettled;
  await drain();

  return {
    gap,
    older: result,
    newer: newerResult,
    events: events.map((event) =>
      event.replace(`#${first!.$id} `, 'older ').replace(/^#\d+ /, 'newer '),
    ),
    sequential,
    current: globals.current.name!,
    p: globals.params.p,
    url: router.urlService!.url(),
    rejection,
    handled,
    newest: globals.successfulTransitions.peekTail(),
    router,
  };
};

const sweep = async (
  create: () => UIRouter,
  scenario: () => Scenario = () => ({}),
): Promise<Outcome[]> => {
  const outcomes: Outcome[] = [];

  for (const gap of GAPS) outcomes.push(await race(create, gap, scenario()));

  // The sweep starts before the older navigation's last check and ends past its success.
  assert.equal(outcomes[0].older, 'rejected SUPERSEDED');
  assert.ok(outcomes.at(-1)!.sequential);

  return outcomes;
};

/** The gaps where the newer navigation started after the older one's last check, but before its success. */
const overlapping = (outcomes: Outcome[]) =>
  outcomes.filter(
    ({ older, sequential }) => older === 'resolved' && !sequential,
  );

const direct =
  (trans: () => Transition): Start =>
  () =>
    trans().run();

const create = ({ stateService, transitionService }: UIRouter, name: string) =>
  transitionService.create(
    stateService.getCurrentPath(),
    stateService.target(name),
  );

describe('a navigation overtaken after its last hook (#3086)', () => {
  // Both orders of creation: the newer one is whichever starts last.
  const createdNewestFirst = (): Scenario => {
    let older: Transition;
    let newer: Transition;

    return {
      setup({ router }) {
        newer = create(router, 'b');
        older = create(router, 'x');
      },
      older: direct(() => older),
      newer: direct(() => newer),
    };
  };

  const OVERTAKEN: readonly Overtaken[] = [
    { label: 'to another state', scenario: () => ({}) },
    {
      label: 'to other dynamic params of the state it enters',
      scenario: () => ({
        older: go('d', { p: '1' }),
        newer: go('d', { p: '2' }),
      }),
      ends: 'd',
      p: '2',
    },
    {
      label: 'to other dynamic params of the current state',
      scenario: () => ({
        from: go('d', { p: '0' }),
        older: go('d', { p: '1' }),
        newer: go('d', { p: '2' }),
      }),
      ends: 'd',
      p: '2',
    },
    {
      label: 'by one whose onSuccess starts a third, which aborts',
      scenario: () => ({
        setup({ router: { stateService, transitionService } }) {
          transitionService.onStart({ to: 'r' }, () => false);
          transitionService.onSuccess(
            { to: 'b' },
            () => void stateService.go('r'),
          );
        },
      }),
    },
    {
      label: 'by a transition created before it, both run directly',
      scenario: createdNewestFirst,
    },
  ];

  for (const [name, createRouter] of Object.entries(ROUTERS))
    describe(name, () => {
      for (const { label, scenario, ends = 'b', p } of OVERTAKEN)
        it(`never leaves the router at the older target: ${label}`, async () => {
          const outcomes = await sweep(createRouter, scenario);

          assert.deepEqual(
            outcomes.flatMap(({ gap, older, newer, current, p: value }) =>
              newer === 'resolved' && current === ends && value === p
                ? []
                : [{ gap, older, newer, current, p: value }],
            ),
            [],
          );
        });

      it('rejects it as superseded, and keeps the globals and the url', async () => {
        for (const outcome of await sweep(createRouter)) {
          const { gap, older, events, rejection, handled, newest, router } =
            outcome;

          const { globals } = router;
          const at = `gap ${gap}: ${events.join(', ')}`;
          assert.equal(outcome.url, '/b', at);
          assert.equal(globals.$current.name, 'b', at);
          assert.equal(newest!.to().name, 'b', at);
          assert.equal(globals.transition, null, at);

          // The newest success is the last one.
          assert.equal(
            events.filter((event) => event.endsWith('success')).at(-1),
            'newer success',
            at,
          );

          if (older === 'resolved') continue;

          assert.equal(older, 'rejected SUPERSEDED', at);
          assert.equal(rejection!.redirected ?? false, false, at);
          assert.equal(rejection!.detail, newest, at);
          assert.deepEqual(handled, [rejection], at);
          assert.ok(!events.includes('older success'), at);
          assert.equal(
            events.filter((event) => event === 'older error').length,
            1,
            at,
          );
        }
      });

      it('resolves it when the newer one finishes later', async () => {
        const outcomes = overlapping(
          await sweep(createRouter, () => ({
            setup: ({ router, settled }) =>
              router.transitionService.onStart({ to: 'b' }, () => settled),
          })),
        );

        assert.ok(outcomes.length > 0);

        for (const { newer, current, events } of outcomes) {
          assert.deepEqual([newer, current], ['resolved', 'b']);
          assert.deepEqual(
            events.filter((event) => event.endsWith('success')),
            ['older success', 'newer success'],
          );
        }
      });

      it('keeps it when the newer one starts, then aborts', async () => {
        const outcomes = overlapping(
          await sweep(createRouter, () => ({
            setup: ({ router }) =>
              router.transitionService.onStart({ to: 'b' }, () => false),
          })),
        );

        assert.ok(outcomes.length > 0);

        for (const { newer, current, url } of outcomes)
          assert.deepEqual(
            [newer, current, url],
            ['rejected ABORTED', 'x', '/x'],
          );
      });

      it('resolves it when it starts last, though created first', async () => {
        const router = createRouter();

        const { globals, stateRegistry, stateService, transitionService } =
          router;

        for (const name of ['x', 'b']) stateRegistry.register({ name });

        // A navigation held in onBefore while a later one runs and succeeds.
        transitionService.onBefore({ to: 'x' }, async () => {
          await stateService.go('b');
        });
        assert.equal((await stateService.go('x')).name, 'x');
        assert.equal(globals.current.name, 'x');

        // The same order, run directly.
        await stateService.go('b');
        transitionService.getHooks('onBefore').at(-1)!.deregister();
        const x = create(router, 'x');

        const reload = transitionService.create(
          stateService.getCurrentPath(),
          stateService.target('b', {}, { reload: true }),
        );

        assert.ok(x.$id < reload.$id);
        await reload.run();
        assert.equal((await x.run()).name, 'x');
        await drain();
        assert.equal(globals.current.name, 'x');
      });

      it('resolves one after a transition recorded as successful that never started', async () => {
        const router = createRouter();
        const { globals, stateRegistry, stateService } = router;

        for (const name of ['x', 'b']) stateRegistry.register({ name });

        // As ui-router-server records a redirect the router ignored.
        globals.successfulTransitions.enqueue(create(router, 'x'));

        assert.equal((await stateService.go('b')).name, 'b');
        assert.equal(globals.current.name, 'b');
      });

      it('resolves it when a success hook starts the newer one', async () => {
        const router = createRouter();

        const { globals, stateRegistry, stateService, transitionService } =
          router;

        for (const name of ['x', 'b']) stateRegistry.register({ name });

        let newer: Promise<unknown> | undefined;
        transitionService.onSuccess({ to: 'x' }, () => {
          newer = stateService.go('b');
        });

        assert.equal((await stateService.go('x')).name, 'x');
        await newer;
        assert.equal(globals.current.name, 'b');
      });
    });
});
