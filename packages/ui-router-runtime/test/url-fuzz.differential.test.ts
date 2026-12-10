import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { oracle, runtime } from './engine-router.ts';
import type {
  CaseState,
  RouterEngine,
  RouterUnderTest,
} from './engine-router.ts';

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type -- matches and params are core's untyped (`any`) values */

// A seeded fuzz of R3's url half against @uirouter/core (#2636): random
// state trees with typed, optional, squashed, search and absolute urls,
// random url settings and rules, then random urls matched, synced and
// written back through href, compared step for step with core.
//
// RUNTIME_FUZZ_RUNS and RUNTIME_FUZZ_SEED widen a local run:
//   RUNTIME_FUZZ_RUNS=5000 node --import ./test/import-meta-env.ts --test test/url-fuzz.differential.test.ts

// oxlint-disable-next-line turbo/no-undeclared-env-vars -- a local knob; cached test runs take the default
const RUNS = Number(process.env.RUNTIME_FUZZ_RUNS ?? 1000);

// oxlint-disable-next-line turbo/no-undeclared-env-vars -- a local knob; cached test runs take the default
const FIRST_SEED = Number(process.env.RUNTIME_FUZZ_SEED ?? 1);

const SEEDS = Array.from({ length: RUNS }, (_, index) => FIRST_SEED + index);

// mulberry32: a small, fast seeded PRNG.
const random = (seed: number) => {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

type Rng = ReturnType<typeof random>;

const pick = <T>(rng: Rng, items: readonly T[]): T =>
  items[Math.floor(rng() * items.length)];

const chance = (rng: Rng, odds: number) => rng() < odds;

const STATICS = ['a', 'b', 'list', 'x-y'];

const TYPES = ['', ':int', ':bool', ':[a-z]+'];

const SQUASH = [undefined, true, false, '~'];

const SEGMENT_VALUES = ['a', 'b', '7', '0', '1', 'x%20y', '~', '', 'Z', '-3'];

const SEARCH_VALUES = ['1', 'a', 'a%20b', '', '7', 'true'];

interface Scenario {
  html5: boolean;
  settings: {
    strict?: boolean;
    caseInsensitive?: boolean;
    squash?: boolean | string;
    /** Replaces the built-in `int`. */
    int?: boolean;
  };
  /** The settings apply before registering the state at this index. */
  settingsAt: number;
  states: CaseState[];
  rules: { when?: [string, string]; otherwise?: string };
  urls: string[];
  hrefs: [string, Record<string, unknown>][];
}

const planUrl = (rng: Rng, names: string[], id: number) => {
  const params: Record<string, unknown> = {};
  const segments: string[] = [];

  for (let i = 0; i < 1 + Math.floor(rng() * 2); i++) {
    // A child's url may join its parent's without a slash.
    const slash = i === 0 && chance(rng, 0.2) ? pick(rng, ['', '-']) : '/';

    if (chance(rng, 0.5)) {
      segments.push(`${slash}${pick(rng, STATICS)}`);
      continue;
    }

    // An ancestor's id may repeat at another level.
    const reused = names.filter((each) => each.startsWith('p'));

    const name =
      reused.length > 0 && chance(rng, 0.2) ? pick(rng, reused) : `p${id}${i}`;

    if (segments.some((segment) => segment.includes(`{${name}`))) continue;
    names.push(name);
    segments.push(`${slash}{${name}${pick(rng, TYPES)}}`);

    if (chance(rng, 0.4))
      params[name] = {
        value: pick(rng, ['a', 'b', '7']),
        squash: pick(rng, SQUASH),
      };
  }

  if (chance(rng, 0.4)) {
    const name = `q${id}`;
    names.push(name);
    segments.push(`?${name}`);

    if (chance(rng, 0.3))
      params[name] = { value: 'd', squash: pick(rng, SQUASH) };
  }

  const url = `${chance(rng, 0.1) ? '^' : ''}${segments.join('')}`;

  return { url, params };
};

const planStates = (rng: Rng, names: string[]): CaseState[] => {
  const states: CaseState[] = [];

  for (let id = 0; id < 2 + Math.floor(rng() * 5); id++) {
    const parent =
      id > 0 && chance(rng, 0.6) ? pick(rng, states).name : undefined;

    const name = parent ? `${parent}.s${id}` : `s${id}`;
    const state: CaseState = { name };

    if (chance(rng, 0.85)) {
      const { url, params } = planUrl(rng, names, id);
      state.url = url;

      if (Object.keys(params).length > 0) state.params = params;
    }

    if (chance(rng, 0.1)) state.abstract = true;
    states.push(state);
  }

  return states;
};

const planPath = (rng: Rng): string => {
  let path = '';

  for (let i = 0; i < Math.floor(rng() * 4); i++)
    path += `/${pick(rng, [...STATICS, ...SEGMENT_VALUES, 'A'])}`;

  return path + (chance(rng, 0.15) ? '/' : '');
};

const planSearch = (rng: Rng, names: readonly string[]): string => {
  const pairs: string[] = [];

  for (let i = 0; i < Math.floor(rng() * 3); i++)
    pairs.push(`${pick(rng, [...names, 'zz'])}=${pick(rng, SEARCH_VALUES)}`);

  return pairs.length > 0 ? `?${pairs.join('&')}` : '';
};

const plan = (seed: number): Scenario => {
  const rng = random(seed);
  const names: string[] = [];
  const states = planStates(rng, names);
  const settings: Scenario['settings'] = {};

  if (chance(rng, 0.2)) settings.strict = false;

  if (chance(rng, 0.2)) settings.caseInsensitive = true;

  if (chance(rng, 0.2)) settings.squash = pick(rng, [true, '~']);

  if (chance(rng, 0.15)) settings.int = true;

  // Half the scenarios change settings between registrations.
  const settingsAt = chance(rng, 0.5)
    ? 0
    : Math.floor(rng() * (states.length + 1));

  const rules: Scenario['rules'] = {};

  if (chance(rng, 0.3)) rules.when = ['/old/:id', `/${pick(rng, STATICS)}/:id`];

  if (chance(rng, 0.3)) rules.otherwise = `/${pick(rng, STATICS)}`;

  const urls = Array.from(
    { length: 2 + Math.floor(rng() * 5) },
    () =>
      planPath(rng) +
      planSearch(rng, names) +
      (chance(rng, 0.15) ? `#${pick(rng, ['h', 'x%20'])}` : ''),
  );

  const hrefs = Array.from(
    { length: 3 },
    (): [string, Record<string, unknown>] => [
      pick(rng, states).name!,
      pickValues(rng, names),
    ],
  );

  return {
    html5: chance(rng, 0.7),
    settings,
    settingsAt,
    states,
    rules,
    urls,
    hrefs,
  };
};

// Draws every inclusion before any value, which keeps recorded seeds reproducible.
function pickValues(rng: Rng, names: readonly string[]) {
  const kept = names.filter(() => chance(rng, 0.5));

  return Object.fromEntries(
    kept.map((name) => [
      name,
      pick(rng, ['a', '7', 'x y', true, 3, ['a', 'b']]),
    ]),
  );
}

const json = (value: unknown) =>
  JSON.stringify(value, (_key, each: unknown) =>
    each instanceof Error ? `Error ${each.message}` : each,
  );

const attempt = (fn: () => unknown): string => {
  try {
    return json(fn()) ?? 'undefined';
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    // url-matcher quotes a bad default as JSON, where core interpolates it.
    return `threw ${message.replace(/^Default value \("(.*)"\)/, 'Default value ($1)')}`;
  }
};

// A replacement `int` whose values differ from the built-in's.
const TENS = {
  pattern: /[0-9]+/,
  decode: (value: string) => Number(value) * 10,
  encode: (value: unknown) => String(Number(value) / 10),
  is: Number.isInteger,
};

// A sync's transition has no async hooks, so it settles within these microtasks on both engines.
const drain = async () => {
  for (let i = 0; i < 100; i++) await Promise.resolve();
};

const execute = async (engine: RouterEngine, scenario: Scenario) => {
  const router: RouterUnderTest = engine.create(scenario.html5);
  const { urlService, stateRegistry, stateService, globals } = router;
  const { config } = urlService;
  const lines: string[] = [];
  const failures: string[] = [];

  stateService.defaultErrorHandler(() => failures.push('error'));

  const { settings, settingsAt } = scenario;

  const applySettings = () => {
    if (settings.strict !== undefined) config.strictMode(settings.strict);

    if (settings.caseInsensitive !== undefined)
      config.caseInsensitive(settings.caseInsensitive);

    if (settings.squash !== undefined)
      config.defaultSquashPolicy(settings.squash);

    if (settings.int) config.type('int', TENS);
  };

  for (const [index, state] of scenario.states.entries()) {
    if (index === settingsAt) applySettings();

    lines.push(
      `register ${state.name!} ${attempt(() => stateRegistry.register({ ...state }).name)}`,
    );
  }

  if (settingsAt === scenario.states.length) applySettings();

  if (scenario.rules.when) urlService.rules.when(...scenario.rules.when);

  if (scenario.rules.otherwise)
    urlService.rules.otherwise(scenario.rules.otherwise);

  for (const url of scenario.urls) {
    urlService.url(url);

    lines.push(
      `match ${url} ${attempt(() => {
        const best = urlService.match(urlService.parts());

        // Core returns the first rule's falsy match where the runtime returns undefined.
        return best
          ? {
              type: best.rule.type,
              state: best.rule.state?.name,
              match: best.match,
            }
          : 'none';
      })}`,
    );

    lines.push(`sync ${attempt(() => urlService.sync())}`);
    await drain();
    lines.push(
      `at ${globals.current.name} ${json(globals.params)} ${urlService.url()} ${failures.length}`,
    );
  }

  for (const [name, params] of scenario.hrefs)
    for (const absolute of [false, true])
      lines.push(
        `href ${name} ${json(params)} ${attempt(() => stateService.href(name, params, { absolute }))}`,
      );

  return lines;
};

describe(`differential: url fuzz vs @uirouter/core (${SEEDS.length} seeds from ${FIRST_SEED})`, () => {
  it('matches, syncs and builds every url as core does', async () => {
    for (const seed of SEEDS) {
      const scenario = plan(seed);
      const expected = await execute(oracle, scenario);
      const actual = await execute(runtime, scenario);

      assert.deepEqual(
        actual,
        expected,
        `seed ${seed} diverged; rerun with RUNTIME_FUZZ_SEED=${seed} RUNTIME_FUZZ_RUNS=1\n${JSON.stringify(scenario)}`,
      );
    }
  });
});
