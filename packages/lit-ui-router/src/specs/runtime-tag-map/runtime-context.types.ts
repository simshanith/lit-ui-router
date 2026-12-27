import { consume, ContextProvider } from '@lit/context';
import { LitElement } from 'lit';
import {
  getScopedRouter,
  parentUiViewContext,
  provideContext,
  provideRouter,
  requestContext,
  requestRouter,
  routerContext,
  RouterContextRequestEvent,
  withRouterSync,
  type ContextRouter,
  type ContextType,
  type RequestRouterOptions,
  type RouterContext,
} from 'lit-ui-router/context';
import type {} from 'lit-ui-router/runtime/tag-map';
import type { UIRouterLit, UIViewInjectedProps } from 'lit-ui-router/runtime';
import type { UIRouter } from 'ui-router-runtime';

// Type-level pin of lit-ui-router/context in a program on lit-ui-router/runtime/tag-map; the
// compile is the assertion. context-router.types.ts pins the `.` entry's side.

type Identical<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- comparing two deferred conditionals is how TypeScript tests type identity (#2842)
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;

declare const router: UIRouterLit;

declare const root: HTMLElement;

[true, true, true] satisfies [
  Identical<ContextRouter, UIRouterLit>,
  Identical<ReturnType<typeof getScopedRouter>, UIRouter | undefined>,
  Identical<ContextType<RouterContext>, UIRouterLit>,
];

// Provided and consumed through @lit/context.
new ContextProvider(root, {
  context: routerContext,
  initialValue: router,
}).setValue(router);

export class Consumer extends LitElement {
  @consume({ context: routerContext })
  router!: UIRouterLit;
}

// Provided and consumed through this entry's own helpers.
export const uninstall: (() => void)[] = [
  provideRouter(root, router),
  provideContext(root, routerContext, router),
];

export const requested: (UIRouterLit | undefined)[] = [
  requestRouter(root),
  requestContext(root, routerContext),
  requestContext(root, parentUiViewContext)?.uiRouter,
];

// The slot takes the router a view is handed, as the `.` entry's does.
export const scoped = (props: UIViewInjectedProps): UIRouter | undefined =>
  withRouterSync(props.router, () => getScopedRouter());

export const options: RequestRouterOptions = {
  callback: (provided) => {
    provided satisfies UIRouterLit;
  },
};

export const request: RouterContextRequestEvent = new RouterContextRequestEvent(
  (provided) => {
    provided satisfies UIRouterLit;
  },
);
