// No tag types: these lines fail this program if lit-ui-router-ssr/register declares a tag again.
import 'lit-ui-router-ssr/register';
import { renderToString } from 'lit-ui-router-ssr';
import { bootstrap } from 'lit-ui-router-ssr/client';
import { UIRouterLit, UIRouterLitElement, UiView } from 'lit-ui-router/pure';

export { bootstrap, renderToString };

const router = new UIRouterLit();

// @ts-expect-error no 'ui-view' entry
export const byMap: HTMLElementTagNameMap['ui-view'] = new UiView();

// @ts-expect-error no 'ui-router' entry
export const routerByMap: HTMLElementTagNameMap['ui-router'] =
  new UIRouterLitElement();

const view = document.querySelector('ui-view');

// @ts-expect-error an Element has no fqn
export const fqn: unknown = view?.fqn;

// @ts-expect-error an Element has no uiRouter
if (view) view.uiRouter = router;

const made = document.createElement('ui-view');

// @ts-expect-error an HTMLElement has no name
export const madeName: unknown = made.name;

const host = document.createElement('ui-router');

// @ts-expect-error an HTMLElement has no uiRouter
host.uiRouter = router;
