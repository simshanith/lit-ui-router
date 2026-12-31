import { createRequire, registerHooks } from 'node:module';

import { afterEach, describe, expect, it } from 'vitest';
import * as core from '@uirouter/core';
import type {
  RawParams,
  StateDeclaration,
  TransitionOptions,
  UIRouter,
} from '@uirouter/core';
import { StickyStatesPlugin } from '@uirouter/sticky-states';

import type { TransitionEvent } from '../event-schema.ts';
import { observe } from '../router-events.ts';

const PLUGIN = import.meta
  .resolve('@uirouter/sticky-states/lib-esm/stickyStates.js');

const ON_COMPAT = `${PLUGIN}?compat`;

// The copy below resolves its `@uirouter/core` import to the runtime's compat entry; core's copy is loaded by now.
registerHooks({
  resolve: (specifier, context, next) => {
    if (specifier === ON_COMPAT) return { url: ON_COMPAT, shortCircuit: true };

    // A required module's parentURL has no query.
    return specifier === '@uirouter/core' && context.parentURL === PLUGIN
      ? next('ui-router-runtime/compat', {
          ...context,
          parentURL: import.meta.url,
        })
      : next(specifier, context);
  },
});

// Required, not imported: compat's types would change the runtime's for every spec here.
const load = createRequire(import.meta.url);

// SAFETY: compat claims core's surface, and the specs use only these members of it.
const compat = load('ui-router-runtime/compat') as Pick<
  typeof core,
  'UIRouter' | 'defaultTransOpts' | 'memoryLocationPlugin'
>;

// SAFETY: the url names the plugin's own module.
const onCompat = load(ON_COMPAT) as {
  StickyStatesPlugin: typeof StickyStatesPlugin;
};

const routers: UIRouter[] = [];

afterEach(() => routers.splice(0).forEach((router) => router.dispose()));

const createCore = () => {
  const router = new core.UIRouter();
  router.plugin(core.servicesPlugin);
  router.plugin(core.memoryLocationPlugin);
  router.plugin(StickyStatesPlugin);

  return router;
};

const createCompat = () => {
  const router = new compat.UIRouter();
  router.plugin(compat.memoryLocationPlugin);
  router.plugin(onCompat.StickyStatesPlugin);

  return router;
};

type Step = [name: string, params: RawParams, options?: TransitionOptions];

interface Scenario {
  title: string;
  states: StateDeclaration[];
  /** The last step is the one under test. */
  steps: Step[];
  dynamic: boolean;
  /** Whether the last step enters a state. */
  enters?: boolean;
}

const DAY = new Date(2026, 11, 12);

const q = { q: { value: '', dynamic: true } };

const day = { day: { type: 'date', value: null, dynamic: true } };

const sticky = (
  name: string,
  params: StateDeclaration['params'] = {},
): StateDeclaration => ({ name, params, sticky: true });

const withQ = [sticky('a', q), sticky('b', q), sticky('b.c')];

const own = [sticky('s', { x: '', ...q })];

const object = [{ name: 'o', params: { f: { value: null } } }];

/** To `from` and `to`, back to `from`, then to `to`: the last step swaps two kept states. */
const swap = (from: Step, to: Step): Step[] => [from, to, from, to];

const scenarios: Scenario[] = [
  {
    title: 'a swap to a longer path, with another value',
    states: withQ,
    steps: swap(['a', { q: '1' }], ['b.c', { q: '2' }]),
    dynamic: false,
  },
  {
    title: 'a swap to a longer path, with the same value',
    states: withQ,
    steps: swap(['a', { q: '1' }], ['b.c', { q: '1' }]),
    dynamic: false,
  },
  {
    title: 'a swap to a shorter path, with another value',
    states: withQ,
    steps: swap(['b.c', { q: '2' }], ['a', { q: '1' }]),
    dynamic: false,
  },
  {
    title: 'a swap to a path as long, with another value',
    states: withQ,
    steps: swap(['a', { q: '1' }], ['b', { q: '2' }]),
    dynamic: false,
  },
  {
    title: 'a swap to a path as long, with the same value',
    states: withQ,
    steps: swap(['a', { q: '1' }], ['b', { q: '1' }]),
    dynamic: false,
  },
  {
    title: 'a swap to a state with a param of its own',
    states: [sticky('a'), sticky('b', q)],
    steps: swap(['a', {}], ['b', { q: '2' }]),
    dynamic: false,
  },
  {
    title: 'a swap to a longer path with a date',
    states: [sticky('a'), sticky('b'), sticky('b.c', day)],
    steps: swap(['a', {}], ['b.c', { day: DAY }]),
    dynamic: false,
  },
  {
    title: 'a swap from a date to a null date',
    states: [sticky('a', day), sticky('b', day)],
    steps: swap(['a', { day: DAY }], ['b', {}]),
    dynamic: false,
  },
  {
    title: "a state's own kept copy, with another non-dynamic value",
    states: own,
    steps: [
      ['s', { x: '1', q: '1' }],
      ['s', { x: '2', q: '1' }],
      ['s', { x: '1', q: '1' }],
    ],
    dynamic: false,
  },
  {
    title: "a state's own kept copy, with another dynamic value too",
    states: own,
    steps: [
      ['s', { x: '1', q: '1' }],
      ['s', { x: '2', q: '2' }],
      ['s', { x: '1', q: '1' }],
    ],
    dynamic: true,
  },
  {
    title: 'a non-dynamic object losing an undefined key',
    states: object,
    steps: [
      ['o', { f: { key: undefined } }],
      ['o', { f: {} }],
    ],
    dynamic: false,
  },
  {
    title: 'a non-dynamic object gaining an undefined key',
    states: object,
    steps: [
      ['o', { f: {} }],
      ['o', { f: { key: undefined } }],
    ],
    dynamic: false,
    enters: true,
  },
  {
    title: 'a dynamic change in place',
    states: withQ,
    steps: [
      ['a', { q: '1' }],
      ['a', { q: '2' }],
    ],
    dynamic: true,
  },
  {
    title: 'a dynamic change with a reload',
    states: withQ,
    steps: [
      ['a', { q: '1' }],
      ['a', { q: '2' }, { reload: true }],
    ],
    dynamic: false,
    enters: true,
  },
];

const run = async (router: UIRouter, { states, steps }: Scenario) => {
  routers.push(router);

  for (const state of states) router.stateRegistry.register({ ...state });

  const last = steps.length - 1;

  const go = ([name, params, options]: Step) =>
    router.stateService.go(name, params, { inherit: false, ...options });

  for (const step of steps.slice(0, last)) await go(step);

  const events: TransitionEvent[] = [];

  observe(router, (event) => {
    if (event.type === 'transition') events.push(event);
  });

  for (const step of steps.slice(last)) await go(step);

  return events.map(({ dynamic, entering }) => ({
    dynamic,
    enters: entering.length > 0,
  }));
};

describe('the dynamic flag of a transition event, with sticky states', () => {
  it.each(scenarios)("is core's dynamic() for $title", async (scenario) => {
    const router = createCore();
    const { dynamic, enters = false } = scenario;
    const answers: boolean[] = [];

    router.transitionService.onBefore(
      {},
      (trans) => {
        answers.push(trans.dynamic());
      },
      { priority: 1 },
    );

    expect(await run(router, scenario)).toEqual([{ dynamic, enters }]);
    expect(answers.at(-1)).toBe(dynamic);
  });

  it('runs the compat copy of the plugin on compat', () => {
    createCompat();

    // The plugin adds this default to the core it imports.
    expect(compat.defaultTransOpts).toHaveProperty('exitSticky');
  });

  // Compat's own dynamic() isn't asked: its package tests it.
  it.each(scenarios)('is the same on compat for $title', async (scenario) => {
    const { dynamic, enters = false } = scenario;

    expect(await run(createCompat(), scenario)).toEqual([{ dynamic, enters }]);
  });
});
