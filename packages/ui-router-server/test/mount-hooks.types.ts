import type {
  HookMatchCriteria,
  StateObject,
  TargetState,
  Transition,
  UIRouter,
} from '@uirouter/core';

import { locals } from '../src/index.ts';
import type {
  SimulateHookResult,
  SimulateRouter,
  SimulateState,
  SimulateTargetState,
  SimulateTransition,
} from '../src/index.ts';

// The API freeze for 'simulate' mounts: core's router satisfies the surface setup receives, and a runtime router must too (#2636 R5).

type AssignableTo<From, To> = [From] extends [To] ? true : false;

export const router: AssignableTo<UIRouter, SimulateRouter> = true;

export const transition: AssignableTo<Transition, SimulateTransition> = true;

export const state: AssignableTo<StateObject, SimulateState> = true;

export const target: AssignableTo<TargetState, SimulateTargetState> = true;

declare const simulate: SimulateRouter;

// A hook typed against core, as the client's requiresAuth is, registers unchanged.
const requiresAuth = {
  criteria: {
    to: (to: StateObject | undefined) => Boolean(to?.data),
  } satisfies HookMatchCriteria,
  callback: (hooked: Transition) =>
    locals(hooked)
      ? undefined
      : hooked.router.stateService.target('login', undefined, {
          location: false,
        }),
};

simulate.transitionService.onBefore(
  requiresAuth.criteria,
  requiresAuth.callback,
  { priority: 10 },
);

// A hook typed against the simulate surface alone.
simulate.transitionService.onBefore(
  { to: (to) => Boolean(to?.data) },
  (hooked) => hooked.router.stateService.target('login'),
);

simulate.transitionService.onEnter(
  { entering: 'admin.**' },
  (_hooked, entered) => {
    void entered.name;
  },
);

// An async guard registers without a void wrapper or a lint suppression, typed against either surface.
simulate.transitionService.onBefore(
  { to: (to) => Boolean(to?.data) },
  async (hooked) => {
    await Promise.resolve();

    return hooked.router.stateService.target('login');
  },
);

simulate.transitionService.onBefore(
  requiresAuth.criteria,
  async (hooked: Transition) => {
    await Promise.resolve();

    return hooked.router.stateService.target('login');
  },
);

export const result: AssignableTo<
  Promise<SimulateTargetState>,
  SimulateHookResult
> = true;
