import type {
  Rejection as CoreRejection,
  Transition as CoreTransition,
  UIRouter as CoreUIRouter,
} from '@uirouter/core';
import type { ReactiveControllerHost } from 'lit';
import type { UIRouterLit as CoreUIRouterLit } from 'lit-ui-router/pure';
import type { UIRouterLit } from 'lit-ui-router/runtime/pure';
import type { RouterStore } from 'ui-router-mobx';
import type { Rejection, Transition, UIRouter } from 'ui-router-runtime';

import {
  RouterReactionController,
  type RouterReactionControllerOptions,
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

const follow = (option: RouterReactionControllerOptions<boolean>['router']) =>
  new RouterReactionController(host, () => true, { router: option });

// -- the runtime's router ------------------------------------------------------------

follow(router);

follow(headless);

follow(undefined);

// -- the runtime's transition and rejection -------------------------------------------

const discovered = new RouterReactionController(host, (route) => {
  true satisfies Identical<typeof route, RouterStore<Transition, Rejection>>;

  return route.transition;
});

true satisfies Identical<typeof discovered.value, Transition | undefined>;

true satisfies Identical<
  typeof discovered.store,
  RouterStore<Transition, Rejection> | undefined
>;

const stateName = (route: RouterStore<Transition, Rejection>) =>
  route.transition?.to().name;

new RouterReactionController(host, stateName);

new RouterReactionController<string | undefined>(host, stateName, { router });

new RouterReactionController(host, (route) => {
  // @ts-expect-error the runtime's Rejection can have no message
  void route.error?.message.length;

  return route.error?.message?.length;
});

// -- a core-only member ------------------------------------------------------------

new RouterReactionController(host, (route) => {
  // @ts-expect-error the runtime's Transition has no dynamic()
  void route.transition?.dynamic;
});

new RouterReactionController(
  host,
  (route) => {
    // @ts-expect-error nor on a router given directly
    void route.transition?.dynamic;
  },
  { router },
);

// @ts-expect-error nor through the public store
void discovered.store?.transition?.dynamic;

const coreStateName = (route: RouterStore<CoreTransition, CoreRejection>) =>
  route.transition?.to().name;

// @ts-expect-error a selector annotated with core's types takes no runtime store
new RouterReactionController(host, coreStateName);

new RouterReactionController<CoreTransition | undefined>(
  host,
  // @ts-expect-error nor does a value typed as core's Transition take the runtime's
  (route) => route.transition,
);

// -- a core router -----------------------------------------------------------------

// @ts-expect-error a core router
follow(core);

// @ts-expect-error a core UIRouterLit
follow(coreLit);
