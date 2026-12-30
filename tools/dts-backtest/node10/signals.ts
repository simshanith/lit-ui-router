// The controller's router types must resolve here: an unresolved one is a silent `any`.
import type { ReactiveControllerHost } from 'lit';

import { UIRouterLit } from 'lit-ui-router';
import { RouterSignalController } from 'lit-ui-router-signals';

declare const host: ReactiveControllerHost & Element;

export const dynamic = new RouterSignalController(
  host,
  (route) => route.transition.get()?.dynamic(),
  { router: new UIRouterLit() },
);

const stateName = new RouterSignalController(
  host,
  (route) => route.transition.get()?.to().name,
);

// @ts-expect-error a state name is not a number
export const notANumber: number | undefined = stateName.value;

export const notARouter = new RouterSignalController(host, () => 1, {
  // @ts-expect-error a number is not a router
  router: 5,
});
