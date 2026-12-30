import type {
  Rejection as CoreRejection,
  Transition as CoreTransition,
  UIRouter as CoreUIRouter,
} from '@uirouter/core';
import type { ReactiveControllerHost } from 'lit';
import type { UIRouterLit as CoreUIRouterLit } from 'lit-ui-router/pure';
import type { UIRouterLit } from 'lit-ui-router/runtime/pure';
import type { Rejection, Transition, UIRouter } from 'ui-router-runtime';
import type { RouterSignals } from 'ui-router-signals';

import {
  RouterSignalController,
  type RouterSignalControllerOptions,
} from '../../index.js';

// Type-level pin of the controller in a runtime program; the compile is the
// assertion. test-d/router-option.test-d.ts pins a core program's side.

type Identical<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- comparing two deferred conditionals is how TypeScript tests type identity
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;

declare const host: ReactiveControllerHost & Element;

declare const router: UIRouterLit;

declare const headless: UIRouter;

declare const core: CoreUIRouter;

declare const coreLit: CoreUIRouterLit;

const follow = (option: RouterSignalControllerOptions<boolean>['router']) =>
  new RouterSignalController(host, () => true, { router: option });

// -- the runtime's router, in every form -------------------------------------------

follow(router);

follow(headless);

follow(() => router);

follow((): UIRouterLit | undefined => undefined);

const controller = follow(undefined);

controller.setRouter(router);

controller.setRouter(headless);

// -- the runtime's transition and rejection -------------------------------------------

const discovered = new RouterSignalController(host, (route) => {
  true satisfies Identical<typeof route, RouterSignals<Transition, Rejection>>;

  return route.transition.get();
});

true satisfies Identical<typeof discovered.value, Transition | undefined>;

true satisfies Identical<
  typeof discovered.signals,
  RouterSignals<Transition, Rejection> | undefined
>;

const stateName = (route: RouterSignals<Transition, Rejection>) =>
  route.transition.get()?.to().name;

new RouterSignalController(host, stateName);

new RouterSignalController<string | undefined>(host, stateName, { router });

// -- a core-only member ------------------------------------------------------------

new RouterSignalController(host, (route) => {
  // @ts-expect-error the runtime's Transition has no dynamic()
  void route.transition.get()?.dynamic;
});

new RouterSignalController(
  host,
  (route) => {
    // @ts-expect-error nor on a router given directly
    void route.transition.get()?.dynamic;
  },
  { router },
);

// @ts-expect-error nor through the public signals
void discovered.signals?.transition.get()?.dynamic;

const coreStateName = (route: RouterSignals<CoreTransition, CoreRejection>) =>
  route.transition.get()?.to().name;

// @ts-expect-error a selector annotated with core's types takes no runtime signals
new RouterSignalController(host, coreStateName);

// -- a core router -----------------------------------------------------------------

// @ts-expect-error a core router
follow(core);

// @ts-expect-error a core UIRouterLit
follow(coreLit);

// @ts-expect-error a function returning one
follow(() => coreLit);

// @ts-expect-error or handed over later
controller.setRouter(coreLit);
