import 'lit-ui-router/runtime/tag-map';
import type { RuntimeTagMapCheck } from 'lit-ui-router/runtime/tag-map';
import {
  provideRouter,
  requestContext,
  requestRouter,
  routerContext,
  withRouterSync,
  type ContextRouter,
} from 'lit-ui-router/context';
import {
  UIRouterLit,
  type UIRouterLitElement,
  type UIViewInjectedProps,
  type UiView,
} from 'lit-ui-router/runtime';

true satisfies RuntimeTagMapCheck;

const router = new UIRouterLit();

const routerEl: UIRouterLitElement = document.createElement('ui-router');

routerEl.uiRouter = router;

const view: UiView = document.createElement('ui-view');

view.name = 'main';

export const viewRouter: UIRouterLit = view.uiRouter;

export const found: UiView | null = routerEl.querySelector('ui-view');

// The tag map fills in RouterContextTypes: the context entry provides and hands back the runtime's router.
export const uninstall: () => void = provideRouter(routerEl, router);

export const contextRouters: (UIRouterLit | undefined)[] = [
  requestRouter(view),
  requestContext(view, routerContext),
];

// Both ways: an `any` or a core router would fail one.
export const provided = (value: ContextRouter): UIRouterLit => value;

// @ts-expect-error a router is more than its state service
provideRouter(routerEl, { stateService: router.stateService });

// The slot takes the router a view is handed.
export const scoped = (props: UIViewInjectedProps): number =>
  withRouterSync(props.router, () => 1);
