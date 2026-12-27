// The type-only line brings the tag types the README names.
import 'lit-ui-router-ssr/register';
import type {} from 'lit-ui-router/register';
import { renderToString } from 'lit-ui-router-ssr';
import { bootstrap } from 'lit-ui-router-ssr/client';
import { UIRouterLit, UIRouterLitElement, UiView } from 'lit-ui-router/pure';

export { bootstrap, renderToString };

const router = new UIRouterLit();

export const byMap: HTMLElementTagNameMap['ui-view'] = new UiView();

export const routerByMap: HTMLElementTagNameMap['ui-router'] =
  new UIRouterLitElement();

const view = document.querySelector('ui-view');

export const fqn: string | undefined = view?.fqn;

if (view) view.uiRouter = router;

const made = document.createElement('ui-view');

export const madeName: string = made.name;

const host = document.createElement('ui-router');

host.uiRouter = router;
