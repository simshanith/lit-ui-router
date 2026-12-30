import type {
  Rejection as CoreRejection,
  Transition as CoreTransition,
} from '@uirouter/core';
import type { ReactiveControllerHost } from 'lit';
import type { UIRouterLit as CoreUIRouterLit } from 'lit-ui-router/pure';
import { UIRouterLit } from 'lit-ui-router/runtime';
import { RouterReactionController } from 'lit-ui-router-mobx';
import type { RouterStore } from 'ui-router-mobx';
import type { Rejection, Transition } from 'ui-router-runtime';

declare const host: ReactiveControllerHost & Element;

declare const core: CoreUIRouterLit;

const router = new UIRouterLit();

const stateName = (route: RouterStore<Transition, Rejection>) =>
  route.transition?.to().name;

export const given = new RouterReactionController(host, stateName, { router });

export const found = new RouterReactionController(
  host,
  (route) => route.transition,
);

export const transition: Transition | undefined = found.value;

// @ts-expect-error a core router in a runtime program
new RouterReactionController(host, stateName, { router: core });

const coreDynamic = (
  route: RouterStore<CoreTransition, CoreRejection>,
): boolean | undefined => route.transition?.dynamic();

// @ts-expect-error a selector that reads core's Transition
new RouterReactionController(host, coreDynamic);
