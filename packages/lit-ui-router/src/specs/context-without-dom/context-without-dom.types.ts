import type { UIRouter } from '@uirouter/core';
import {
  getScopedRouter,
  provideRouter,
  requestRouter,
  type ContextRouter,
} from 'lit-ui-router/context';
import type { UIRouterLit } from 'lit-ui-router/pure';

// A server's program: neither lib.dom nor a tag map changes the router. The compile is the assertion.

type Identical<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- comparing two deferred conditionals is how TypeScript tests type identity (#2842)
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;

[true, true] satisfies [
  Identical<ContextRouter, UIRouterLit>,
  Identical<ReturnType<typeof getScopedRouter>, UIRouter | undefined>,
];

declare const root: EventTarget;

// @ts-expect-error -- not a router
provideRouter(root, {});

export const go = (): void => void requestRouter(root)?.stateService.go('home');
