import {
  servicesPlugin,
  UIRouter as CoreRouter,
  type Transition as CoreTransition,
} from '@uirouter/core';
import { UIRouter, type Transition } from 'ui-router-runtime';

import { firstTransition, type RedirectLink } from '../first-transition.js';

// The traverse watcher's chain check, on a root-only runtime router (no ./compat) and on core.

/** Registers `from` (redirecting to `to`) and `to`, goes to `from`, and returns each transition created. */
const chain = async <T extends RedirectLink>(
  register: (name: string, redirectTo?: string) => void,
  onCreate: (hook: (created: T) => void) => void,
  go: (to: string) => Promise<void>,
): Promise<T[]> => {
  const created: T[] = [];

  register('from', 'to');
  register('to');
  onCreate((transition) => void created.push(transition));
  await go('from');

  return created;
};

describe('firstTransition', () => {
  it('walks a root-only runtime router redirect chain to its first transition', async () => {
    const router = new UIRouter();

    const [first, redirect, ...rest] = await chain<Transition>(
      (name, redirectTo) =>
        void router.stateRegistry.register({ name, redirectTo }),
      (hook) => void router.transitionService.onCreate({}, hook),
      async (to) => {
        await router.stateService.go(to);
      },
    );

    expect(rest).toEqual([]);
    expect(first).toBeDefined();
    expect(redirect).toBeDefined();
    expect('originalTransition' in (first ?? {})).toBe(false);
    expect(redirect && firstTransition(redirect)).toBe(first);
    expect(first && firstTransition(first)).toBe(first);
  });

  it("agrees with core's originalTransition()", async () => {
    const router = new CoreRouter();
    router.plugin(servicesPlugin);

    const created = await chain<CoreTransition>(
      (name, redirectTo) =>
        void router.stateRegistry.register({ name, redirectTo }),
      (hook) => void router.transitionService.onCreate({}, hook),
      async (to) => {
        await router.stateService.go(to);
      },
    );

    expect(created).toHaveLength(2);
    expect(created.map(firstTransition)).toEqual(
      created.map((transition) => transition.originalTransition()),
    );
  });
});
