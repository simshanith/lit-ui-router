import { type Rejection, RejectType, type Transition } from '@uirouter/core';
import { Effect, Fiber } from 'effect';
import { describe, expect, it } from 'vitest';

import { go, type GoError, type RouteSnapshot } from '../index.js';
import {
  type AnyRouter,
  CPU_BOUND_TIMEOUT,
  asCore,
  type Harness,
  harnesses,
  microtasks,
  reusable,
} from './go-harness.js';

/** Change these to fuzz further. Outside CI, `FUZZ_SEEDS=5,6 FUZZ_PLANS=3000` does so for one run and prints the counts. */
const SEEDS = [1, 2, 3, 4];

const PLANS_PER_SEED = 250;

const override = process.env.CI ? {} : process.env;

const seeds = override.FUZZ_SEEDS?.split(',').map(Number) ?? SEEDS;

const plansPerSeed = Number(override.FUZZ_PLANS ?? PLANS_PER_SEED);

/** A state and its param, as `x:1`. */
type Place = 'home:0' | 'b:0' | 'x:1' | 'x:2';

const places: readonly Place[] = ['home:0', 'b:0', 'x:1', 'x:2'];

// `x:1` often, so that navigations repeat each other.
const targets: readonly Place[] = [
  'x:1',
  'x:1',
  'x:1',
  'b:0',
  'b:0',
  'x:2',
  'home:0',
];

const nameOf = (place: string) => place.split(':')[0];

const paramsOf = (place: string) => ({ p: Number(place.split(':')[1]) });

const placeOf = (
  name: string | undefined,
  params: RouteSnapshot['params'],
): string => `${name}:${Number(params.p)}`;

type Phase = 'onBefore' | 'onStart' | 'onEnter';

interface HookStep {
  /** Microtasks before the hook settles; `undefined` for a synchronous one. */
  readonly delay: number | undefined;
  readonly does: 'pass' | 'throw' | 'refuse' | Place;
}

/** Most are the default; the rest are at the router's ignore check, or right before it. */
const priorities = [0, 0, 0, -9998.9999, -9999];

interface HookPlan {
  readonly phase: Phase;
  /** Where an `onBefore` hook is registered; the others are on the service. */
  readonly on: 'service' | 'transition';
  readonly priority: number;
  readonly to: string;
  /** What it does on each call; it passes synchronously after the last. */
  readonly steps: readonly HookStep[];
}

interface NavigationPlan {
  readonly at: number;
  readonly to: Place;
  readonly by: 'go' | 'stateService';
  readonly interruptAt: number | undefined;
}

interface Plan {
  readonly hooks: readonly HookPlan[];
  readonly navigations: readonly NavigationPlan[];
  /** When the app aborts whichever transition is in flight. */
  readonly abortAt: number | undefined;
}

/** The mulberry32 generator: the same plans for the same seed on every platform. */
function randomOf(seed: number) {
  let state = seed;

  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };

  const upTo = (limit: number): number => Math.floor(next() * limit);

  return {
    upTo,
    chance: (odds: number): boolean => next() < odds,
    pick: <T>(items: readonly T[]): T => items[upTo(items.length)],
  };
}

type Random = ReturnType<typeof randomOf>;

function planStep(random: Random): HookStep {
  const delay = random.chance(0.3) ? undefined : random.upTo(40);

  return {
    delay,
    does: random.chance(0.5)
      ? 'pass'
      : random.pick(['throw', 'refuse', 'b:0', 'b:0', ...places] as const),
  };
}

const planPlace = (random: Random) => ({
  on: random.pick(['service', 'transition'] as const),
  priority: random.pick(priorities),
});

/** Four navigations that collide often: one state always has a slow guard, for the router to ignore repeats behind. */
function createPlan(random: Random): Plan {
  return {
    hooks: [
      {
        phase: 'onBefore',
        ...planPlace(random),
        to: random.pick(['x', 'b']),
        steps: Array.from({ length: 1 + random.upTo(2) }, () => ({
          delay: random.upTo(40),
          does: 'pass',
        })),
      },
      ...Array.from({ length: 1 + random.upTo(2) }, () => ({
        phase: random.pick(['onBefore', 'onStart', 'onEnter'] as const),
        ...planPlace(random),
        to: random.pick(['home', 'b', 'x', 'x', 'x']),
        steps: Array.from({ length: 1 + random.upTo(3) }, () =>
          planStep(random),
        ),
      })),
    ],
    navigations: Array.from({ length: 4 }, () => ({
      at: random.upTo(40),
      to: random.pick(targets),
      by: random.chance(0.75) ? 'go' : 'stateService',
      interruptAt: random.chance(0.1) ? random.upTo(60) : undefined,
    })),
    abortAt: random.chance(0.2) ? random.upTo(80) : undefined,
  };
}

/** One transition as the oracle's own hooks saw it, on a clock that ticks once per event. */
interface Seen {
  readonly transition: Transition;
  readonly from: string;
  readonly to: string;
  readonly redirectedFrom: Seen | undefined;
  readonly createdAt: number;
  startedAt: number | undefined;
  /** When it moved the router, which one aborted as it succeeds does not. */
  succeededAt: number | undefined;
  settledAt: number | undefined;
  /** It succeeded although the router had started another one since. */
  overtaken: boolean;
  ignored: boolean;
  /** What was in flight at the router's last ignore check of it. */
  repeats: Seen | undefined;
  /** Where the router was at that check. */
  checkedAt: string | undefined;
}

interface Call {
  /** The transition the call created. */
  readonly first: Seen;
  /** The snapshot it succeeded with; `undefined` when it failed. */
  readonly route?: RouteSnapshot;
  /** The tag of the error it failed with. */
  readonly error?: GoError['_tag'];
}

interface Observed {
  readonly seen: readonly Seen[];
  /** The first transitions of the `go`s that were interrupted. */
  readonly interrupted: readonly Seen[];
}

/** Records every transition of `router`, without going through `ui-router-effect`. */
function observe(router: AnyRouter): readonly Seen[] {
  const { globals, transitionService } = asCore(router);
  const seen: Seen[] = [];
  let clock = 0;

  const now = () => (clock += 1);

  const seenOf = (transition: Transition | null | undefined) =>
    seen.find((one) => one.transition === transition);

  transitionService.onCreate({}, (transition) => {
    const one: Seen = {
      transition,
      from: placeOf(transition.from().name, transition.params('from')),
      to: placeOf(transition.to().name, transition.params()),
      redirectedFrom: seenOf(transition.redirectedFrom()),
      createdAt: now(),
      startedAt: undefined,
      succeededAt: undefined,
      settledAt: undefined,
      overtaken: false,
      ignored: false,
      repeats: undefined,
      checkedAt: undefined,
    };

    seen.push(one);

    const settle = () => {
      one.settledAt = now();
      one.ignored = transition.error()?.type === RejectType.IGNORED;
    };

    transition.promise.then(settle, settle);

    const ignoredReason = transition._ignoredReason.bind(transition);

    transition._ignoredReason = () => {
      const reason = ignoredReason();
      one.checkedAt = placeOf(globals.current.name, globals.params);
      one.repeats =
        reason === 'SameAsPending' ? seenOf(globals.transition) : undefined;

      return reason;
    };
  });
  transitionService.onStart(
    {},
    (transition) => {
      seenOf(transition)!.startedAt = now();
    },
    { priority: Number.MAX_SAFE_INTEGER },
  );
  transitionService.onSuccess({}, (transition) => {
    const one = seenOf(transition)!;
    one.succeededAt = now();
    one.overtaken = globals.transition !== transition;
  });

  return seen;
}

/** The transition a call that created `one` stands or falls with. */
function endOf(one: Seen, seen: readonly Seen[]): Seen {
  const next =
    seen.find(({ redirectedFrom }) => redirectedFrom === one) ??
    (one.ignored ? one.repeats : undefined);

  return next ? endOf(next, seen) : one;
}

/** The ends a call can report: its own, or a restart's when it followed an interrupted one. */
function endsOf({ first }: Call, { seen, interrupted }: Observed): Seen[] {
  const end = endOf(first, seen);

  return [
    end,
    ...seen
      .filter(
        (one) =>
          interrupted.some((other) => endOf(other, seen) === end) &&
          !one.redirectedFrom &&
          one.to === first.to &&
          one.createdAt > end.createdAt,
      )
      .map((restarted) => endOf(restarted, seen)),
  ];
}

const tags: Partial<Record<RejectType, GoError['_tag']>> = {
  [RejectType.SUPERSEDED]: 'TransitionSuperseded',
  [RejectType.ABORTED]: 'TransitionAborted',
  [RejectType.INVALID]: 'TransitionInvalid',
  [RejectType.IGNORED]: 'TransitionIgnored',
  [RejectType.ERROR]: 'TransitionError',
};

/** The error a call that ends with `end` fails with. */
function tagOf(end: Seen): GoError['_tag'] | undefined {
  // The router ignored it for being there already, but another navigation had moved it.
  if (end.ignored && end.from === end.to && end.checkedAt !== end.to)
    return 'TransitionSuperseded';

  // SAFETY: core types `error()` as `any`.
  const error = end.transition.error() as Rejection | undefined;

  // The router resolves a transition aborted as it succeeds.
  return error ? tags[error.type] : 'TransitionAborted';
}

type Verdict =
  | 'true'
  /** Success, but an older transition the router let finish then moved it (#3086). */
  | 'overtaken'
  | 'false success'
  | 'false failure'
  | 'wrong error';

/**
 * A failure is false when the transition the call stands or falls with moved
 * the router, or was ignored for being there already, and was; else its error is
 * that transition's, or `TransitionSuperseded` when another navigation had moved
 * the router before it was ignored. A success is true when the snapshot's transition
 * - is the one the call stands or falls with, and moved the router, and
 * - no transition the router had already started another over moved it later;
 * or when the router ignored the navigation for being at that place, and was.
 */
function judge(call: Call, observed: Observed): Verdict {
  const { seen } = observed;
  const { route, error } = call;
  const ends = endsOf(call, observed);

  // The router ignored it for being there already, and was.
  const stayed = ends.filter(
    (end) => end.ignored && end.from === end.to && end.checkedAt === end.to,
  );

  if (!route) {
    if (ends[0].succeededAt !== undefined || stayed.includes(ends[0]))
      return 'false failure';

    return ends.some((end) => tagOf(end) === error) ? 'true' : 'wrong error';
  }

  const at = placeOf(route.current?.name, route.params);
  const by = ends.find(({ transition }) => transition === route.transition);
  const movedAt = by?.succeededAt;

  if (by && movedAt !== undefined && by.to === at) {
    const overtook = seen.some(
      (one) =>
        one.overtaken &&
        one.startedAt! < by.startedAt! &&
        one.succeededAt! > movedAt,
    );

    return overtook ? 'overtaken' : 'true';
  }

  if (stayed.some((end) => end.to === at)) return 'true';

  return 'false success';
}

function register(router: AnyRouter, plan: HookPlan): void {
  const { phase, on, priority, to, steps } = plan;
  const { stateService, transitionService } = asCore(router);
  let calls = 0;

  const settle = (does: HookStep['does']) => {
    if (does === 'pass') return undefined;

    if (does === 'throw') throw new Error('thrown');

    return does === 'refuse'
      ? false
      : stateService.target(nameOf(does), paramsOf(does));
  };

  const hook = () => {
    const step = steps[calls];
    calls += 1;

    if (!step) return undefined;

    return step.delay === undefined
      ? settle(step.does)
      : microtasks(step.delay).then(() => settle(step.does));
  };

  if (phase !== 'onBefore') transitionService[phase]({ to }, hook);
  else if (on === 'service')
    transitionService.onBefore({ to }, hook, { priority });
  else
    transitionService.onCreate({ to }, (transition) => {
      transition.onBefore({}, hook, { priority });
    });
}

async function setup(harness: Harness): Promise<AnyRouter> {
  const router = harness.create();
  const { stateRegistry, stateService } = asCore(router);
  stateService.defaultErrorHandler(() => {});

  for (const name of ['home', 'b', 'x'])
    stateRegistry.register({ name, params: { p: 0 } });

  await stateService.go('home');

  return router;
}

async function runPlan(router: AnyRouter, plan: Plan): Promise<Verdict[]> {
  const { globals, stateService } = asCore(router);
  const calls: Call[] = [];
  const interrupted: Seen[] = [];

  const seen = observe(router);

  for (const hook of plan.hooks) register(router, hook);

  const navigate = async (navigation: NavigationPlan): Promise<void> => {
    const { at, to, by, interruptAt } = navigation;
    await microtasks(at);

    if (by === 'stateService') {
      await stateService.go(nameOf(to), paramsOf(to)).catch(() => {});

      return;
    }

    const index = seen.length;

    const settle = (outcome: Omit<Call, 'first'>) => {
      calls.push({ first: seen[index], ...outcome });
    };

    const fiber = Effect.runFork(
      Effect.match(go(router, nameOf(to), paramsOf(to)), {
        onSuccess: (route) => settle({ route }),
        onFailure: ({ _tag }) => settle({ error: _tag }),
      }),
    );

    if (interruptAt !== undefined) {
      await microtasks(interruptAt);
      interrupted.push(seen[index]);
      Effect.runFork(Fiber.interrupt(fiber));
    }

    await Effect.runPromise(Fiber.await(fiber));
  };

  const abort = async (at: number): Promise<void> => {
    await microtasks(at);
    globals.transition?.abort();
  };

  await Promise.all([
    ...plan.navigations.map(navigate),
    ...(plan.abortAt === undefined ? [] : [abort(plan.abortAt)]),
  ]);

  // An interrupted `go`'s transition outlives it.
  while (seen.some(({ settledAt }) => settledAt === undefined))
    await microtasks(10);

  return calls.map((call) => judge(call, { seen, interrupted }));
}

describe.each(harnesses)('go under random navigations on $name', (harness) => {
  it.each(seeds)(
    'reports what the router did, with seed %i',
    async (seed) => {
      const random = randomOf(seed);
      const router = await setup(harness);
      const rewind = reusable(router);

      // Only the runtime without `resolvesPlugin` finishes a transition it started another over.
      const known = new Set<Verdict>(
        harness.name === 'ui-router-runtime' ? ['true', 'overtaken'] : ['true'],
      );

      const plansWith = new Map<Verdict, number>();
      const misses: string[] = [];

      for (let index = 0; index < plansPerSeed; index += 1) {
        const plan = createPlan(random);
        const verdicts = new Set(await runPlan(router, plan));
        await rewind();

        for (const verdict of verdicts) {
          plansWith.set(verdict, (plansWith.get(verdict) ?? 0) + 1);

          if (!known.has(verdict))
            misses.push(`${verdict} in plan ${index}: ${JSON.stringify(plan)}`);
        }
      }

      router.dispose();

      if (override.FUZZ_PLANS)
        console.log(
          'FUZZ',
          harness.name,
          seed,
          JSON.stringify(Object.fromEntries(plansWith)),
        );

      expect(misses).toEqual([]);
      expect(plansWith.get('true')).toBeGreaterThan(plansPerSeed / 2);
    },
    CPU_BOUND_TIMEOUT,
  );
});
