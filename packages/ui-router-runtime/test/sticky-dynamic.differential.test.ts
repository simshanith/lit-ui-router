import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Transition as CoreTransition } from '@uirouter/core';

import type { Transition } from '../src/index.ts';

import { isDynamic } from './core-member-replacements.ts';
import { compatRuntime, coreOracle } from './core-spec-engine.ts';
import type { CoreSpecEngine } from './core-spec-engine.ts';

// Going back to a kept state enters and exits none, so only the paths tell it from a dynamic change.
const read = async (
  engine: CoreSpecEngine,
  dynamicOf: (transition: Transition) => boolean,
) => {
  const router = engine.create(true);
  // SAFETY: the plugin is written against core's router, which each engine stands in for.
  router.plugin(engine.StickyStatesPlugin as never);

  const params = { q: { value: '', dynamic: true } };

  for (const name of ['a', 'b', 'b.c'])
    router.stateRegistry.register({
      name,
      sticky: true,
      params: name === 'b.c' ? {} : params,
    });

  const seen: string[] = [];

  const go = async (name: string, q: string) => {
    let dynamic = '';

    const off = router.transitionService.onStart({}, (transition) => {
      try {
        dynamic = String(dynamicOf(transition));
      } catch (error) {
        dynamic = String(error);
      }
    });

    await router.stateService.go(name, { q });
    off();
    seen.push(`${name} ${q}: ${dynamic}`);
  };

  await go('a', '1');
  await go('b.c', '2');
  await go('a', '1'); // the kept state, by a shorter path
  await go('b.c', '2'); // by a longer one
  await go('a', '2');
  await go('b.c', '2'); // by a longer one, with no value changed
  await go('a', '3');
  await go('a', '4'); // dynamic
  await go('b', '5'); // exits b.c
  await go('a', '4');
  await go('b', '6'); // the same length, another value

  return seen;
};

const EXPECTED = [
  'a 1: false',
  'b.c 2: false',
  'a 1: false',
  'b.c 2: false',
  'a 2: false',
  'b.c 2: false',
  'a 3: false',
  'a 4: true',
  'b 5: false',
  'a 4: false',
  'b 6: false',
];

describe('dynamic() as one sticky state replaces another', () => {
  it('core', async () => {
    assert.deepEqual(
      // SAFETY: core's own transition.
      await read(coreOracle, (transition) =>
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the two transition types share no declared type
        (transition as unknown as CoreTransition).dynamic(),
      ),
      EXPECTED,
    );
  });

  it('compat', async () => {
    assert.deepEqual(
      await read(compatRuntime, (transition) => transition.dynamic()),
      EXPECTED,
    );
  });

  it("the README's isDynamic()", async () => {
    assert.deepEqual(await read(compatRuntime, isDynamic), EXPECTED);
  });
});
