import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isDeepStrictEqual } from 'node:util';

import {
  ALL_EVENTS,
  recordPipeline,
  ticks,
} from '@tools/router-oracle/pipeline';
import type {
  PipelineEvent,
  PipelineKit,
  PipelineState,
  PipelineTrace,
  PipelineTransition,
  PipelineTransitionOptions,
} from '@tools/router-oracle/pipeline';
import { gate, oracle, pipelineOf } from '@tools/router-oracle/engines';
import { ENGINES } from './runtime-engines.ts';
import type { RouterEngine } from '@tools/router-oracle/engines';

// Seeded fuzzing of the async transition pipeline (#2636 R2b) against core:
// random state trees with typed, search and invalid param values and every
// redirectTo shape; hooks that answer synchronously or after random
// microtasks or macrotasks, with random results, reading the globals and
// accessors mid-flight; overlapping transitions, aborts and disposes, with
// and without RUN hooks. Every engine's event log and final globals must
// equal core's for the same seed.
//
// RUNTIME_FUZZ_RUNS and RUNTIME_FUZZ_SEED widen a local run:
//   RUNTIME_FUZZ_RUNS=5000 node --import ./test/import-meta-env.ts --test test/transition-fuzz.differential.test.ts

// oxlint-disable-next-line turbo/no-undeclared-env-vars -- a local knob; cached test runs take the default
const RUNS = Number(process.env.RUNTIME_FUZZ_RUNS ?? 1000);

// oxlint-disable-next-line turbo/no-undeclared-env-vars -- a local knob; cached test runs take the default
const FIRST_SEED = Number(process.env.RUNTIME_FUZZ_SEED ?? 1);

// Seeds that once diverged (a second dispose()), run on every pass.
const PINNED_SEEDS = [31395702, 77799528];

const SEEDS = [
  ...PINNED_SEEDS,
  ...Array.from({ length: RUNS }, (_, index) => FIRST_SEED + index),
];

/** Transitions a scenario's hooks may start, so nested starts end. */
const NESTED_BUDGET = 6;

// mulberry32: a small, fast seeded PRNG.
const random = (seed: number) => {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let next = Math.imul(state ^ (state >>> 15), state | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);

    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
};

type Rng = ReturnType<typeof random>;

const pick = <T>(rng: Rng, items: readonly T[]): T =>
  items[Math.floor(rng() * items.length)];

const chance = (rng: Rng, odds: number) => rng() < odds;

/** A param value as a step passes it: a string, a number for an int, or absent. */
type ParamValue = string | number | undefined;

interface Go {
  to: string;
  params: Record<string, ParamValue>;
  options: PipelineTransitionOptions;
}

type HookOutcome = 'none' | 'false' | 'redirect' | 'throw';

/** Answer synchronously, or after microtasks or macrotasks. */
type Delay = null | { micro: number } | { macro: number };

interface HookPlan {
  event: PipelineEvent | 'onCreate';
  criteria: Record<string, string | boolean>;
  priority: number;
  invokeLimit?: number;
  delay: Delay;
  outcome: HookOutcome;
  redirect?: Go;
  start?: Go;
  abort?: boolean;
  checkActive?: boolean;
  /** Logs the globals and the transition's dynamic() and paramsChanged(). */
  read?: boolean;
  deregister?: boolean;
  dispose?: boolean;
  /** Registered on each transition in its onBefore instead of on the service. */
  own?: boolean;
}

interface StatePlan {
  name: string;
  parent?: string;
  url: string;
  abstract?: boolean;
  dynamic?: boolean;
  reloadOnSearch?: boolean;
  params?: Record<string, { value: string; dynamic: boolean }>;
  /** The param its url declares, if any. */
  urlParam?: { id: string; kind: ParamKind };
  redirectTo?: { kind: RedirectKind; to: string };
  enterAnswer?: 'false' | 'throw';
}

type ParamKind = 'path' | 'int' | 'search';

type RedirectKind =
  | 'name'
  | 'object'
  | 'params'
  | 'function'
  | 'async'
  | 'target'
  | 'nothing';

interface Step {
  /** Delay after the previous step starts. */
  gap: Delay;
  /** Dispose the router instead of starting a transition. */
  dispose?: boolean;
  go: Go;
  /** Run through create().run(), which follows no redirect. */
  direct?: boolean;
  /** Abort the transition this many microtasks after it starts. */
  abortAfter?: number;
}

interface Scenario {
  /** The events the recorder logs: none, or only SUCCESS and ERROR, leave RUN to the built-ins. */
  observe: readonly PipelineEvent[];
  states: StatePlan[];
  hooks: HookPlan[];
  steps: Step[];
}

const PRIORITIES = [-10001, -10000, -9999, -9998, -1, 0, 0, 0, 1, 10, 10000];

const VALUES: Record<ParamKind, readonly ParamValue[]> = {
  path: ['x', 'y', 'x y'],
  // '3' and 'x' are invalid for an int.
  int: [1, 2, '3', 'x'],
  search: ['x', 'y', undefined],
};

const CONFIG_VALUES = ['x', 'y'];

const REDIRECT_KINDS: readonly RedirectKind[] = [
  'name',
  'object',
  'params',
  'function',
  'async',
  'target',
  'nothing',
];

const planDelay = (rng: Rng, sync: number): Delay => {
  const roll = rng();

  if (roll < sync) return null;

  if (roll < 0.9)
    return { micro: Math.floor(rng() * (chance(rng, 0.3) ? 12 : 4)) };

  return { macro: 1 + Math.floor(rng() * 2) };
};

const planStates = (rng: Rng): StatePlan[] => {
  const states: StatePlan[] = [];
  const count = 2 + Math.floor(rng() * 6);

  for (let index = 0; index < count; index++) {
    const name = `s${index}`;

    const parent =
      states.length > 0 && chance(rng, 0.6)
        ? pick(rng, states).name
        : undefined;

    const state: StatePlan = { name, parent, url: `/${name}` };

    if (chance(rng, 0.4)) {
      const kind = pick(rng, ['path', 'int', 'search'] as const);
      const id = `p${index}`;
      state.urlParam = { id, kind };
      state.url += { path: `/:${id}`, int: `/{${id}:int}`, search: `?${id}` }[
        kind
      ];
    }

    if (chance(rng, 0.3))
      state.params = {
        [`q${index}`]: {
          value: pick(rng, CONFIG_VALUES),
          dynamic: chance(rng, 0.5),
        },
      };

    if (chance(rng, 0.1)) state.abstract = true;

    if (chance(rng, 0.3)) state.dynamic = chance(rng, 0.8);

    if (chance(rng, 0.25)) state.reloadOnSearch = false;

    if (chance(rng, 0.2))
      state.enterAnswer = chance(rng, 0.5) ? 'false' : 'throw';
    states.push(state);
  }

  for (const state of states)
    if (chance(rng, 0.15))
      state.redirectTo = {
        kind: pick(rng, REDIRECT_KINDS),
        to: pick(rng, states).name,
      };

  return states;
};

const planGo = (
  rng: Rng,
  states: readonly StatePlan[],
  state: StatePlan = pick(rng, states),
): Go => {
  const params: Record<string, ParamValue> = {};

  // The params of the target and its ancestors, some left to defaults.
  for (let each: StatePlan | undefined = state; each;) {
    const { urlParam } = each;

    if (urlParam && chance(rng, 0.85))
      params[urlParam.id] = pick(rng, VALUES[urlParam.kind]);

    for (const id of Object.keys(each.params ?? {}))
      if (chance(rng, 0.5)) params[id] = pick(rng, CONFIG_VALUES);

    const parentName: string | undefined = each.parent;
    each = states.find(({ name }) => name === parentName);
  }

  const options: PipelineTransitionOptions = { custom: { n: rng() } };

  if (chance(rng, 0.15))
    options.reload = pick(rng, [true, false, '', state.name]);

  if (chance(rng, 0.25)) options.inherit = true;

  if (chance(rng, 0.1)) options.supercede = false;

  return { to: state.name, params, options };
};

const planCriteria = (rng: Rng, states: readonly StatePlan[]) => {
  const roll = rng();

  if (roll < 0.4) return {};

  const path = pick(rng, ['to', 'from', 'entering', 'exiting', 'retained']);

  return { [path]: roll < 0.9 ? pick(rng, states).name : true };
};

const planHook = (rng: Rng, states: readonly StatePlan[]): HookPlan => {
  const event = chance(rng, 0.05) ? 'onCreate' : pick(rng, ALL_EVENTS);
  const roll = rng();

  const hook: HookPlan = {
    event,
    criteria: planCriteria(rng, states),
    priority: pick(rng, PRIORITIES),
    delay: planDelay(rng, 0.45),
    outcome:
      roll < 0.6
        ? 'none'
        : roll < 0.75
          ? 'false'
          : roll < 0.9
            ? 'redirect'
            : 'throw',
  };

  if (hook.outcome === 'redirect') hook.redirect = planGo(rng, states);

  if (chance(rng, 0.15)) hook.start = planGo(rng, states);

  if (chance(rng, 0.15)) hook.invokeLimit = 1 + Math.floor(rng() * 2);

  if (event !== 'onCreate' && chance(rng, 0.15)) hook.own = true;

  return planActions(rng, hook);
};

// What a hook does besides answering.
const planActions = (rng: Rng, hook: HookPlan): HookPlan => {
  // Core leaves an unhandled rejection when an onCreate hook aborts; the runtime diverges there.
  if (hook.event !== 'onCreate' && chance(rng, 0.05)) hook.abort = true;

  if (chance(rng, 0.3)) hook.checkActive = true;

  if (chance(rng, 0.2)) hook.read = true;

  if (chance(rng, 0.1)) hook.deregister = true;

  if (chance(rng, 0.02)) hook.dispose = true;

  return hook;
};

const OBSERVED: readonly (readonly PipelineEvent[])[] = [
  ALL_EVENTS,
  ALL_EVENTS,
  ['onSuccess', 'onError'],
  [],
];

const plan = (seed: number): Scenario => {
  const rng = random(seed);
  const observe = pick(rng, OBSERVED);
  const states = planStates(rng);

  const hooks = Array.from({ length: Math.floor(rng() * 8) }, () =>
    planHook(rng, states),
  );

  const steps: Step[] = [];

  for (let count = 1 + Math.floor(rng() * 4); count > 0; count--) {
    const previous = steps.at(-1)?.go.to;

    // Back to the same state, inheriting what it omits, where dynamic() can hold.
    const same =
      previous !== undefined && chance(rng, 0.5)
        ? states.find(({ name }) => name === previous)
        : undefined;

    const go = planGo(rng, states, same);

    if (same) go.options.inherit = true;

    steps.push({
      gap: planDelay(rng, 0.2),
      dispose: chance(rng, 0.05),
      go,
      direct: chance(rng, 0.1),
      abortAfter: chance(rng, 0.1) ? Math.floor(rng() * 4) : undefined,
    });
  }

  return { observe, states, hooks, steps };
};

const wait = (delay: Exclude<Delay, null>): Promise<void> =>
  'micro' in delay ? ticks(delay.micro) : macrotasks(delay.macro);

// setImmediate: a macrotask without setTimeout's 1 ms floor.
const macrotasks = async (count: number) => {
  for (let turn = 0; turn < count; turn++)
    await new Promise((resolve) => setImmediate(resolve));
};

// Each redirectTo form core takes: a name, an object, or a function's result, sync or async.
const redirectOf = (
  { kind, to }: NonNullable<StatePlan['redirectTo']>,
  router: PipelineKit['router'],
): PipelineState['redirectTo'] => {
  switch (kind) {
    case 'name':
      return to;
    case 'object':
      return { state: to };
    case 'params':
      return { params: { [`p${to.slice(1)}`]: 'y' } };
    case 'function':
      return () => to;
    case 'async':
      return () => ticks(1).then(() => to);
    case 'target':
      return () => router.stateService.target(to);
    default:
      return () => undefined;
  }
};

const declare = (
  state: StatePlan,
  { router, log }: { router: PipelineKit['router']; log: PipelineTrace['log'] },
): PipelineState => {
  const { name, parent, url, abstract, params, redirectTo, enterAnswer } =
    state;

  const declaration: PipelineState = { name, url };

  if (parent) declaration.parent = parent;

  if (abstract) declaration.abstract = true;

  if (state.dynamic !== undefined) declaration.dynamic = state.dynamic;

  if (state.reloadOnSearch !== undefined)
    declaration.reloadOnSearch = state.reloadOnSearch;

  if (params) declaration.params = params;

  if (redirectTo) declaration.redirectTo = redirectOf(redirectTo, router);

  if (enterAnswer)
    declaration.onEnter = (trans) => {
      log(`state ${name} onEnter ${enterAnswer}`, trans);

      if (enterAnswer === 'throw') throw new Error(`${name} onEnter threw`);

      return false;
    };

  return declaration;
};

// Core's target() writes reloadState into the options it is given.
const copy = ({ to, params, options }: Go): Go => ({
  to,
  params: { ...params },
  options: { ...options },
});

// undefined values written out, as the globals' params are.
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a trace prints whatever an accessor returns
const json = (value: unknown) =>
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- as above
  JSON.stringify(value, (_key, each: unknown) =>
    each === undefined ? '(undefined)' : each,
  );

/** Runs the scenario on one engine and returns its event log and final globals. */
const execute = async (engine: RouterEngine, scenario: Scenario) => {
  const kit: PipelineKit = pipelineOf(engine);
  const { router } = kit;
  const { stateService, transitionService } = router;
  const trace = recordPipeline(kit, { events: scenario.observe });
  const { log } = trace;
  const settled: Promise<void>[] = [];
  let budget = NESTED_BUDGET;

  for (const state of scenario.states)
    router.stateRegistry.register(declare(state, { router, log }));

  // dynamic() and paramsChanged() for every transition started, beside the hooks' mid-flight reads.
  const started = (label: string, trans?: PipelineTransition) => {
    if (trans)
      log(
        `${label} dynamic ${String(trans.dynamic())} changed ${json(trans.paramsChanged())}`,
        trans,
      );

    return trans;
  };

  const start = (label: string, go: Go, direct = false) => {
    const { to, params, options } = copy(go);

    try {
      if (direct) {
        const trans = transitionService.create(
          stateService.getCurrentPath(),
          stateService.target(to, params, options),
        );

        settled.push(trace.outcome(`${label} run ${to}`, trans.run()));

        return started(label, trans);
      }

      const promise = stateService.transitionTo(to, params, options);
      settled.push(trace.outcome(`${label} to ${to}`, promise));

      return started(label, promise.transition);
    } catch (error) {
      log(`${label} to ${to} threw ${trace.describe(error)}`);

      return undefined;
    }
  };

  const callback = (hook: HookPlan, index: number) => {
    let deregister = () => {};

    const fn = (trans: PipelineTransition, state?: { name?: string }) => {
      const where = state ? ` ${state.name || '(root)'}` : '';
      log(`hook${index} ${hook.event}${where}`, trans);

      if (hook.abort) trans.abort();

      if (hook.read)
        log(
          `hook${index} read ${json({
            globals: trace.globals(),
            dynamic: trans.dynamic(),
            changed: trans.paramsChanged(),
          })}`,
          trans,
        );

      if (hook.deregister) deregister();

      if (hook.dispose) router.dispose();

      if (hook.start && budget-- > 0) start(`hook${index}`, hook.start);

      const answer = () => {
        if (hook.checkActive)
          log(`hook${index} active ${String(trans.isActive())}`, trans);

        switch (hook.outcome) {
          case 'false':
            return false;
          case 'redirect': {
            const { to, params, options } = copy(hook.redirect!);

            return stateService.target(to, params, options);
          }

          case 'throw':
            throw new Error(`hook${index} threw`);
          default:
            return undefined;
        }
      };

      if (hook.delay === null) return answer();

      return wait(hook.delay).then(answer);
    };

    return {
      fn,
      bind(dereg: () => void) {
        deregister = dereg;
      },
    };
  };

  scenario.hooks.forEach((hook, index) => {
    const { fn, bind } = callback(hook, index);
    const options = { priority: hook.priority, invokeLimit: hook.invokeLimit };

    if (hook.own && hook.event !== 'onCreate') {
      const event = hook.event;

      transitionService.onBefore(
        {},
        (trans) => {
          bind(trans[event](hook.criteria, fn, options));
        },
        { priority: 20000 },
      );
    } else if (hook.event === 'onCreate') {
      bind(transitionService.onCreate(hook.criteria, fn, options));
    } else {
      bind(transitionService[hook.event](hook.criteria, fn, options));
    }
  });

  for (const [index, step] of scenario.steps.entries()) {
    if (step.gap) await wait(step.gap);

    if (step.dispose) {
      log(`step${index} dispose`);
      router.dispose();
      continue;
    }

    const trans = start(`step${index}`, step.go, step.direct);

    if (trans && step.abortAfter !== undefined) {
      const after = step.abortAfter;

      settled.push(
        ticks(after).then(() => {
          log(`abort after ${after}`, trans);
          trans.abort();
        }),
      );
    }
  }

  // Settle every start, nested ones included, which push as they happen.
  for (let index = 0; index < settled.length; index++) await settled[index];
  // Past the longest planned delay, so no answer lands in the next engine's run.
  await macrotasks(3);

  return { events: [...trace.events], globals: trace.globals() };
};

describe('transition pipeline: seeded fuzz against core (#2636 R2b)', () => {
  for (const engine of ENGINES) {
    if (engine === oracle) continue;

    it(
      `${engine.name}: ${RUNS} scenarios from seed ${FIRST_SEED}, plus ${PINNED_SEEDS.length} pinned`,
      gate(engine, ['pipeline']),
      async () => {
        for (const seed of SEEDS) {
          const scenario = plan(seed);
          const expected = await execute(oracle, scenario);
          const actual = await execute(engine, scenario);

          if (!isDeepStrictEqual(actual, expected))
            assert.deepEqual(
              actual,
              expected,
              `seed ${seed} diverged; rerun with RUNTIME_FUZZ_SEED=${seed} RUNTIME_FUZZ_RUNS=1\n${JSON.stringify(scenario)}`,
            );
        }
      },
    );
  }
});
