import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  getEvents,
  HookRegistry,
  matchingHooks,
  matchState,
} from '../src/runtime-hook-registry.ts';
import type { TreeChanges } from '../src/runtime-hook-registry.ts';
import { StateRegistry } from '../src/runtime-state-tree.ts';

// The edges the differential suite can't compare against core: teardown,
// a missing criterion and hooks from more than one registry.

const tree = () => {
  const states = new StateRegistry();
  states.register({ name: 'a' });
  const node = (name: string) => ({ state: states.matcher.find(name)! });

  const changes: TreeChanges = {
    from: [node('')],
    to: [node(''), node('a')],
    exiting: [],
    retained: [node('')],
    entering: [node('a')],
  };

  return { states, changes };
};

const onStart = getEvents().find(({ name }) => name === 'onStart')!;

describe('runtime HookRegistry', () => {
  it('dispose deregisters every hook', () => {
    const registry = new HookRegistry();
    registry.onStart({}, () => undefined);
    registry.onStart({}, () => undefined);
    registry.onStart({}, () => undefined);
    registry.onEnter({}, () => undefined);

    const hooks = [
      ...registry.getHooks('onStart'),
      ...registry.getHooks('onEnter'),
    ];

    registry.dispose();

    // Core's forEach-and-splice leaves every other hook registered.
    assert.deepEqual(registry.getHooks('onStart'), []);
    assert.deepEqual(registry.getHooks('onEnter'), []);
    assert.ok(hooks.every((hook) => hook._deregistered));
  });

  it('reads a missing criterion as no match', () => {
    const { states, changes } = tree();
    const registry = new HookRegistry();
    // Core throws reading the undefined criterion's length; ours matches nothing.
    registry.onStart({ to: undefined }, () => undefined);

    assert.equal(registry.getHooks('onStart')[0]?.matches(changes), null);
    assert.equal(matchState(states.root(), undefined), false);
  });

  it('snapshots each registry before running criteria', () => {
    const { changes } = tree();
    const registry = new HookRegistry();
    const oneShot = () => undefined;
    const second = () => undefined;
    const third = () => undefined;

    const off = registry.onStart(
      {
        to: () => {
          off();
          registry.onStart({}, () => undefined);

          return true;
        },
      },
      oneShot,
    );

    registry.onStart({}, second);
    registry.onStart({}, third);

    const built = matchingHooks([registry], onStart, changes).map(
      ({ hook }) => hook.callback,
    );

    // Core's HookBuilder: the removed hook still runs, the added one waits.
    assert.deepEqual(built, [oneShot, second, third]);
  });

  it('orders hooks across registries by priority, then source order', () => {
    const { changes } = tree();
    const own = new HookRegistry();
    const service = new HookRegistry();
    const service0 = () => undefined;
    const own0 = () => undefined;
    const service5 = () => undefined;
    service.onStart({}, service0);
    own.onStart({}, own0);
    service.onStart({}, service5, { priority: 5 });

    const built = matchingHooks([own, service], onStart, changes).map(
      ({ hook }) => hook.callback,
    );

    assert.deepEqual(built, [service5, own0, service0]);
    assert.equal(own._pluginapi.getHooks('onStart')[0]?.callback, own0);
  });
});
