import 'lit-ui-router/runtime/tag-map';
import type { RuntimeTagMapCheck } from 'lit-ui-router/runtime/tag-map';
import {
  UIRouterLit,
  type UIRouterLitElement,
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
