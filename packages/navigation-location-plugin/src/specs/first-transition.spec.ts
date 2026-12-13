import {
  memoryLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
  type Transition as CoreTransition,
} from '@uirouter/core';
import { UIRouter, type Transition } from 'ui-router-runtime';

import { firstTransition, type RedirectLink } from '../first-transition.js';

// The traverse watcher's chain check, on a root-only runtime router (no ./compat) and on core.

/** Registers `start` → `middle` → `end` redirects, goes to `start`, and returns each transition created. */
const chain = async <T extends RedirectLink>(
  register: (name: string, redirectTo?: string) => void,
  onCreate: (hook: (created: T) => void) => void,
  go: (to: string) => Promise<void>,
): Promise<T[]> => {
  const created: T[] = [];

  register('start', 'middle');
  register('middle', 'end');
  register('end');
  onCreate((transition) => void created.push(transition));
  await go('start');

  return created;
};

describe('firstTransition', () => {
  it('walks a root-only runtime router redirect chain to its first transition', async () => {
    const router = new UIRouter();

    const created = await chain<Transition>(
      (name, redirectTo) =>
        void router.stateRegistry.register({ name, redirectTo }),
      (hook) => void router.transitionService.onCreate({}, hook),
      async (to) => {
        await router.stateService.go(to);
      },
    );

    const [first] = created;

    expect(created).toHaveLength(3);
    expect('originalTransition' in (first ?? {})).toBe(false);

    for (const transition of created)
      expect(firstTransition(transition)).toBe(first);
  });

  it("agrees with core's originalTransition()", async () => {
    const router = new CoreRouter();
    router.plugin(servicesPlugin);
    router.plugin(memoryLocationPlugin);

    const created = await chain<CoreTransition>(
      (name, redirectTo) =>
        void router.stateRegistry.register({ name, redirectTo }),
      (hook) => void router.transitionService.onCreate({}, hook),
      async (to) => {
        await router.stateService.go(to);
      },
    );

    expect(created).toHaveLength(3);
    expect(created.map(firstTransition)).toEqual(
      created.map((transition) => transition.originalTransition()),
    );
  });
});
