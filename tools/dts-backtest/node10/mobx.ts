// The controller's router types must resolve here: an unresolved one is a silent `any`.
import type { ReactiveControllerHost } from 'lit';

import { UIRouterLit } from 'lit-ui-router';
import { RouterReactionController } from 'lit-ui-router-mobx';

declare const host: ReactiveControllerHost & Element;

export const dynamic = new RouterReactionController(
  host,
  (route) => route.transition?.dynamic(),
  { router: new UIRouterLit() },
);

const stateName = new RouterReactionController(
  host,
  (route) => route.transition?.to().name,
);

// @ts-expect-error a state name is not a number
export const notANumber: number | undefined = stateName.value;

export const notARouter = new RouterReactionController(host, () => 1, {
  // @ts-expect-error a number is not a router
  router: 5,
});
