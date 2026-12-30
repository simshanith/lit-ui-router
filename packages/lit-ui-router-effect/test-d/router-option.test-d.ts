// `tsc --noEmit` is the assertion: the controller takes a router on either core. Nothing runs this file.
import type { UIRouter } from '@uirouter/core';
import type { ReactiveControllerHost } from 'lit';
import type { UIRouterLit } from 'lit-ui-router/pure';
import type { UIRouterLit as RuntimeUIRouterLit } from 'lit-ui-router/runtime/pure';
import type { UIRouter as RuntimeUIRouter } from 'ui-router-runtime';

import { RouterRefController } from '../src/index.js';
import type {
  RouteRefRouter,
  RouterRefControllerOptions,
} from '../src/index.js';

declare function accepts<T>(value: T): T;

declare const host: ReactiveControllerHost & Element;

declare const core: UIRouter;

declare const lit: UIRouterLit;

declare const headless: RuntimeUIRouter;

declare const runtime: RuntimeUIRouterLit;

declare const either: UIRouterLit | RuntimeUIRouterLit;

const follow = (router: RouterRefControllerOptions<boolean>['router']) =>
  new RouterRefController(host, () => true, { router });

// -- instances ------------------------------------------------------------------

follow(core);

follow(lit);

follow(headless);

follow(runtime);

follow(either);

// -- functions ------------------------------------------------------------------

follow(() => core);

follow(() => lit);

follow(() => headless);

follow(() => runtime);

follow(() => either);

follow((): RuntimeUIRouterLit | undefined => undefined);

// -- setRouter ------------------------------------------------------------------

const controller = follow(undefined);

controller.setRouter(core);

controller.setRouter(lit);

controller.setRouter(headless);

controller.setRouter(runtime);

controller.setRouter(either);

// -- values that are no router ----------------------------------------------------

// @ts-expect-error an empty object
follow({});

// @ts-expect-error a router's service
follow(lit.stateService);

// @ts-expect-error a function returning no router
follow(() => 'home');

// @ts-expect-error a promise of a router
follow(() => Promise.resolve(runtime));

// @ts-expect-error an empty object
controller.setRouter({});

// @ts-expect-error setRouter takes the router, not a function returning it
controller.setRouter(() => runtime);

// -- the option read back ---------------------------------------------------------

declare const given: RouteRefRouter;

// @ts-expect-error the structural type names only what the controller reads
accepts<UIRouter>(given);

// SAFETY: the app passed the controller its core router.
accepts<UIRouter>(given as UIRouter);
