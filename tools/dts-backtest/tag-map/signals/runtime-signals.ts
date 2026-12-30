import type {
  Rejection as CoreRejection,
  Transition as CoreTransition,
} from '@uirouter/core';
import type { ReactiveControllerHost } from 'lit';
import type { UIRouterLit as CoreUIRouterLit } from 'lit-ui-router/pure';
import { UIRouterLit } from 'lit-ui-router/runtime';
import { RouterSignalController } from 'lit-ui-router-signals';
import type { Rejection, Transition } from 'ui-router-runtime';
import type { RouterSignals } from 'ui-router-signals';

declare const host: ReactiveControllerHost & Element;

declare const core: CoreUIRouterLit;

const router = new UIRouterLit();

const stateName = (route: RouterSignals<Transition, Rejection>) =>
  route.transition.get()?.to().name;

export const given = new RouterSignalController(host, stateName, { router });

export const found = new RouterSignalController(
  host,
  (route) => route.transition.get(),
  { router: () => router },
);

export const transition: Transition | undefined = found.value;

found.setRouter(router);

// @ts-expect-error a core router in a runtime program
found.setRouter(core);

const coreDynamic = (
  route: RouterSignals<CoreTransition, CoreRejection>,
): boolean | undefined => route.transition.get()?.dynamic();

// @ts-expect-error a selector that reads core's Transition
new RouterSignalController(host, coreDynamic);
