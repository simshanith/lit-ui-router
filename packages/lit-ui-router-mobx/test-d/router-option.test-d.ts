// `tsc --noEmit` is the assertion: in a program that doesn't load the runtime's router types,
// the controller is typed by `@uirouter/core`. Nothing runs this file.
import type { Rejection, Transition, UIRouter } from '@uirouter/core';
import type { ReactiveControllerHost } from 'lit';
import type { UIRouterLit } from 'lit-ui-router/pure';
import type { UIRouterLit as RuntimeUIRouterLit } from 'lit-ui-router/runtime/pure';
import { RouterStore } from 'ui-router-mobx';

import { ReactionController, RouterReactionController } from '../src/index.js';
import type { RouterReactionControllerOptions } from '../src/index.js';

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
  RouterReactionControllerOptions<boolean>['router'],
  UIRouter | undefined
>;

true satisfies Identical<
  RouterReactionController<boolean>['store'],
  RouterStore<Transition, Rejection> | undefined
>;

new RouterReactionController(host, (route) => {
  true satisfies Identical<typeof route, RouterStore<Transition, Rejection>>;

  return route.transition?.dynamic();
});

// -- core routers -------------------------------------------------------------------

const follow = (router: RouterReactionControllerOptions<boolean>['router']) =>
  new RouterReactionController(host, () => true, { router });

follow(core);

follow(lit);

// -- a runtime router, without the runtime's types -----------------------------------

// @ts-expect-error given directly
follow(runtime);

// SAFETY: the selector reads only what both cores share.
follow(runtime as never);

// The generic controller reads a given router's own store, with no cast.
new ReactionController(host, () => RouterStore.for(runtime).transition?.to());

new ReactionController(host, () => {
  // @ts-expect-error the runtime's Transition has no dynamic()
  void RouterStore.for(runtime).transition?.dynamic;
});
