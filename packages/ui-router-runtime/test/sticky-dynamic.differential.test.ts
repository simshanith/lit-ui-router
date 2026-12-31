import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Transition as CoreTransition } from '@uirouter/core';

import type { StateDeclaration, Transition } from '../src/index.ts';
import type { RawParams, TransitionOptions } from '../src/target-state.ts';

import { isDynamic } from './core-member-replacements.ts';
import { compatRuntime, coreOracle } from './core-spec-engine.ts';
import type { CoreSpecEngine } from './core-spec-engine.ts';

type Step = readonly [
  name: string,
  params: RawParams,
  dynamic: boolean,
  options?: TransitionOptions,
];

interface Case {
  readonly label: string;
  readonly sticky: boolean;
  readonly states: readonly StateDeclaration[];
  /** Each navigation, with what core's `dynamic()` returns in it. */
  readonly steps: readonly Step[];
}

const q = { q: { value: '', dynamic: true } };

const CASES: readonly Case[] = [
  {
    // Going back to a kept state enters and exits none, so only the paths tell it from a dynamic change.
    label: 'one sticky state replaces another',
    sticky: true,
    states: [
      { name: 'a', sticky: true, params: q },
      { name: 'b', sticky: true, params: q },
      { name: 'b.c', sticky: true },
    ],
    steps: [
      ['a', { q: '1' }, false],
      ['b.c', { q: '2' }, false],
      ['a', { q: '1' }, false], // the kept state, by a shorter path
      ['b.c', { q: '2' }, false], // by a longer one
      ['a', { q: '2' }, false],
      ['b.c', { q: '2' }, false], // by a longer one, with no value changed
      ['a', { q: '3' }, false],
      ['a', { q: '4' }, true],
      ['a', { q: '5' }, false, { reload: 'b' }], // reloads a state outside the path
      ['b', { q: '5' }, false], // exits b.c
      ['a', { q: '4' }, false],
      ['b', { q: '6' }, false], // the same length, another value
    ],
  },
  {
    label: 'a sticky state goes back to its own kept copy',
    sticky: true,
    states: [
      {
        name: 'a',
        sticky: true,
        params: { id: '', tab: { value: '', dynamic: true } },
      },
    ],
    steps: [
      ['a', { id: '1' }, false],
      ['a', { id: '2' }, false],
      ['a', { id: '1' }, false],
      ['a', { id: '2' }, false],
      ['a', { id: '1', tab: 'x' }, true],
    ],
  },
  {
    // A dynamic param changes in both, so only the state that enters or exits makes them not dynamic.
    label: 'the same state is entered again, or another kept state exits',
    sticky: true,
    states: [
      {
        name: 'a',
        sticky: true,
        params: { id: '', tab: { value: '', dynamic: true } },
      },
      { name: 'b', sticky: true },
    ],
    steps: [
      ['b', {}, false],
      ['a', { id: '1' }, false],
      ['a', { id: '2', tab: 'x' }, false], // enters only
      ['a', { tab: 'y' }, false, { exitSticky: 'b' }], // exits only
      ['a', { tab: 'z' }, true],
    ],
  },
  {
    // The comparison reads the target's keys, so it differs one way round.
    label: 'an object param loses a key set to undefined',
    sticky: false,
    states: [
      {
        name: 'a',
        params: { filter: null, tab: { value: '', dynamic: true } },
      },
    ],
    steps: [
      ['a', { filter: { q: undefined } }, false],
      ['a', { filter: {} }, false],
      ['a', { filter: {}, tab: 'x' }, true],
    ],
  },
];

const expected = ({ steps }: Case) =>
  steps.map(([name, params, dynamic]) => ({
    to: `${name} ${JSON.stringify(params)}`,
    seen: [String(dynamic)],
  }));

const read = async (
  engine: CoreSpecEngine,
  dynamicOf: (transition: Transition) => boolean,
  { sticky, states, steps }: Case,
) => {
  const router = engine.create(true);
  router.stateService.defaultErrorHandler(() => undefined);

  if (sticky) {
    // SAFETY: the plugin is written against core's router, which each engine stands in for.
    router.plugin(engine.StickyStatesPlugin as never);
  }

  for (const state of states) router.stateRegistry.register({ ...state });

  const seen = new Set<string>();

  const note = (transition: Transition) => {
    try {
      seen.add(String(dynamicOf(transition)));
    } catch (error) {
      seen.add(String(error));
    }
  };

  // Before the ignored check, and after it.
  router.transitionService.onBefore({}, note);
  router.transitionService.onStart({}, note);

  const results: { to: string; seen: string[] }[] = [];

  for (const [name, params, , options] of steps) {
    seen.clear();
    await router.stateService.go(name, params, options);
    results.push({ to: `${name} ${JSON.stringify(params)}`, seen: [...seen] });
  }

  return results;
};

for (const each of CASES)
  describe(`dynamic() as ${each.label}`, () => {
    it('core', async () => {
      assert.deepEqual(
        await read(
          coreOracle,
          // SAFETY: core's own transition.
          (transition) =>
            // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the two transition types share no declared type
            (transition as unknown as CoreTransition).dynamic(),
          each,
        ),
        expected(each),
      );
    });

    it('compat', async () => {
      assert.deepEqual(
        await read(compatRuntime, (transition) => transition.dynamic(), each),
        expected(each),
      );
    });

    it("the README's isDynamic()", async () => {
      assert.deepEqual(
        await read(compatRuntime, isDynamic, each),
        expected(each),
      );
    });
  });
