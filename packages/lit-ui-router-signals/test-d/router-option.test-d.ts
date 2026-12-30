// `tsc --noEmit` is the assertion: in a program that doesn't load the runtime's router types,
// the controller is typed by `@uirouter/core`. Nothing runs this file.
import type { Rejection, Transition, UIRouter } from '@uirouter/core';
import type { ReactiveControllerHost } from 'lit';
import type { UIRouterLit } from 'lit-ui-router/pure';
import type { UIRouterLit as RuntimeUIRouterLit } from 'lit-ui-router/runtime/pure';
import { RouterSignals } from 'ui-router-signals';

import { RouterSignalController, SignalController } from '../src/index.js';
import type { RouterSignalControllerOptions } from '../src/index.js';

type Identical<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- comparing two deferred conditionals is how TypeScript tests type identity
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;

declare const host: ReactiveControllerHost & Element;

declare const core: UIRouter;

declare const lit: UIRouterLit;

declare const runtime: RuntimeUIRouterLit;

// -- the published types, unchanged ------------------------------------------------

true satisfies Identical<
  RouterSignalControllerOptions<boolean>['router'],
  UIRouter | (() => UIRouter | undefined) | undefined
>;

true satisfies Identical<
  Parameters<RouterSignalController<boolean>['setRouter']>,
  [router: UIRouter]
>;

true satisfies Identical<
  RouterSignalController<boolean>['signals'],
  RouterSignals<Transition, Rejection> | undefined
>;

new RouterSignalController(host, (route) => {
  true satisfies Identical<typeof route, RouterSignals<Transition, Rejection>>;

  return route.transition.get()?.dynamic();
});

// -- core routers -------------------------------------------------------------------

const follow = (router: RouterSignalControllerOptions<boolean>['router']) =>
  new RouterSignalController(host, () => true, { router });

follow(core);

follow(() => lit);

follow(lit).setRouter(core);

// -- a runtime router, without the runtime's types -----------------------------------

// @ts-expect-error given directly
follow(runtime);

// @ts-expect-error returned by a function
follow(() => runtime);

// @ts-expect-error handed over later
follow(core).setRouter(runtime);

// SAFETY: the selector reads only what both cores share.
follow(runtime as never);

// The generic controller reads a given router's own signals, with no cast.
new SignalController(host, () =>
  RouterSignals.for(runtime).transition.get()?.to(),
);

new SignalController(host, () => {
  // @ts-expect-error the runtime's Transition has no dynamic()
  void RouterSignals.for(runtime).transition.get()?.dynamic;
});
