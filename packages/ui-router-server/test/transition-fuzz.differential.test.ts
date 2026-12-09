import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isDeepStrictEqual } from 'node:util';

import { ALL_EVENTS, drain, recordPipeline, ticks } from './engine-pipeline.ts';
import type {
  PipelineEvent,
  PipelineKit,
  PipelineState,
  PipelineTransition,
  PipelineTransitionOptions,
} from './engine-pipeline.ts';
import { ENGINES, gate, oracle, pipelineOf } from './engines.ts';
import type { RouterEngine } from './engines.ts';

// Seeded fuzzing of the async transition pipeline (#2636 R2b) against core:
// random state trees, hooks that answer synchronously or after random
// microtasks with random results, and overlapping transitions. Every engine's
// event log and final globals must equal core's for the same seed.
//
// RUNTIME_FUZZ_RUNS and RUNTIME_FUZZ_SEED widen a local run:
//   RUNTIME_FUZZ_RUNS=5000 node --import ./test/import-meta-env.ts --test test/transition-fuzz.differential.test.ts

// oxlint-disable-next-line turbo/no-undeclared-env-vars -- a local knob; cached test runs take the default
const RUNS = Number(process.env.RUNTIME_FUZZ_RUNS ?? 200);

// oxlint-disable-next-line turbo/no-undeclared-env-vars -- a local knob; cached test runs take the default
const FIRST_SEED = Number(process.env.RUNTIME_FUZZ_SEED ?? 1);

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

interface Go {
  to: string;
  params: Record<string, string>;
  options: PipelineTransitionOptions;
}

type HookOutcome = 'none' | 'false' | 'redirect' | 'throw';

interface HookPlan {
  event: PipelineEvent | 'onCreate';
  criteria: Record<string, string | boolean>;
  priority: number;
  invokeLimit?: number;
  /** Microtasks before it answers, or null to answer synchronously. */
  delay: number | null;
  outcome: HookOutcome;
  redirect?: Go;
  start?: Go;
  abort?: boolean;
  checkActive?: boolean;
  deregister?: boolean;
  /** Registered on each transition in its onBefore instead of on the service. */
  own?: boolean;
}

interface StatePlan {
  name: string;
  parent?: string;
  url: string;
  abstract?: boolean;
  params?: Record<string, { value: string; dynamic: boolean }>;
  /** The param its url declares, if any. */
  urlParam?: string;
  redirectTo?: string;
  enterAnswer?: 'false' | 'throw';
}

interface Step {
  /** Microtasks after the previous step starts. */
  gap: number;
  go: Go;
  /** Run through create().run(), which follows no redirect. */
  direct?: boolean;
  /** Abort the transition this many microtasks after it starts. */
  abortAfter?: number;
}

interface Scenario {
  states: StatePlan[];
  hooks: HookPlan[];
  steps: Step[];
}

const PRIORITIES = [-10001, -10000, -9999, -9998, -1, 0, 0, 0, 1, 10, 10000];

const VALUES = ['x', 'y'];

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

    if (chance(rng, 0.3)) {
      state.urlParam = `p${index}`;
      state.url += `/:p${index}`;
    }

    if (chance(rng, 0.3))
      state.params = {
        [`q${index}`]: { value: pick(rng, VALUES), dynamic: chance(rng, 0.5) },
      };

    if (chance(rng, 0.1)) state.abstract = true;

    if (chance(rng, 0.2))
      state.enterAnswer = chance(rng, 0.5) ? 'false' : 'throw';
    states.push(state);
  }

  for (const state of states)
    if (chance(rng, 0.12)) state.redirectTo = pick(rng, states).name;

  return states;
};

const planGo = (rng: Rng, states: readonly StatePlan[]): Go => {
  const state = pick(rng, states);
  const params: Record<string, string> = {};

  // The params of the target and its ancestors, some left to defaults.
  for (let each: StatePlan | undefined = state; each;) {
    if (each.urlParam && chance(rng, 0.85))
      params[each.urlParam] = pick(rng, VALUES);

    for (const id of Object.keys(each.params ?? {}))
      if (chance(rng, 0.5)) params[id] = pick(rng, VALUES);

    const parentName: string | undefined = each.parent;
    each = states.find(({ name }) => name === parentName);
  }

  const options: PipelineTransitionOptions = { custom: { n: rng() } };

  if (chance(rng, 0.15)) options.reload = chance(rng, 0.5) ? true : state.name;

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
    delay: chance(rng, 0.5) ? null : Math.floor(rng() * 4),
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

  // Core leaves an unhandled rejection when an onCreate hook aborts; the runtime diverges there.
  if (event !== 'onCreate' && chance(rng, 0.05)) hook.abort = true;

  if (chance(rng, 0.3)) hook.checkActive = true;

  if (chance(rng, 0.1)) hook.deregister = true;

  if (chance(rng, 0.15)) hook.invokeLimit = 1 + Math.floor(rng() * 2);

  if (event !== 'onCreate' && chance(rng, 0.15)) hook.own = true;

  return hook;
};

const plan = (seed: number): Scenario => {
  const rng = random(seed);
  const states = planStates(rng);

  const hooks = Array.from({ length: Math.floor(rng() * 8) }, () =>
    planHook(rng, states),
  );

  const steps = Array.from({ length: 1 + Math.floor(rng() * 4) }, (): Step => ({
    gap: Math.floor(rng() * 5),
    go: planGo(rng, states),
    direct: chance(rng, 0.1),
    abortAfter: chance(rng, 0.1) ? Math.floor(rng() * 4) : undefined,
  }));

  return { states, hooks, steps };
};

const declare = (
  state: StatePlan,
  log: (line: string, trans?: PipelineTransition) => void,
): PipelineState => {
  const { name, parent, url, abstract, params, redirectTo, enterAnswer } =
    state;

  const declaration: PipelineState = { name, url };

  if (parent) declaration.parent = parent;

  if (abstract) declaration.abstract = true;

  if (params) declaration.params = params;

  if (redirectTo) declaration.redirectTo = redirectTo;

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

/** Runs the scenario on one engine and returns its event log and final globals. */
const execute = async (engine: RouterEngine, scenario: Scenario) => {
  const kit: PipelineKit = pipelineOf(engine);
  const { router } = kit;
  const { stateService, transitionService } = router;
  const trace = recordPipeline(kit);
  const { log } = trace;
  const settled: Promise<void>[] = [];
  let budget = NESTED_BUDGET;

  for (const state of scenario.states)
    router.stateRegistry.register(declare(state, log));

  const start = (label: string, go: Go, direct = false) => {
    const { to, params, options } = copy(go);

    try {
      if (direct) {
        const trans = transitionService.create(
          stateService.getCurrentPath(),
          stateService.target(to, params, options),
        );

        settled.push(trace.outcome(`${label} run ${to}`, trans.run()));

        return trans;
      }

      const promise = stateService.transitionTo(to, params, options);
      settled.push(trace.outcome(`${label} to ${to}`, promise));

      return promise.transition;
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

      if (hook.deregister) deregister();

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

      return ticks(hook.delay).then(answer);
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
    await ticks(step.gap);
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
  await drain();

  return { events: trace.events, globals: trace.globals() };
};

describe('transition pipeline: seeded fuzz against core (#2636 R2b)', () => {
  for (const engine of ENGINES) {
    if (engine === oracle) continue;

    it(
      `${engine.name}: ${RUNS} scenarios from seed ${FIRST_SEED}`,
      gate(engine, ['pipeline']),
      async () => {
        for (let seed = FIRST_SEED; seed < FIRST_SEED + RUNS; seed++) {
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
