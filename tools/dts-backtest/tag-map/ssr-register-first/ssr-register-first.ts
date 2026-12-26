// lit-ui-router-ssr/register, then the runtime tag map: each tag keeps the runtime's type.
import 'lit-ui-router-ssr/register';
import 'lit-ui-router/runtime/tag-map';
import { renderToString } from 'lit-ui-router-ssr';
import { bootstrap } from 'lit-ui-router-ssr/client';
import { UIRouterLit, type UiView } from 'lit-ui-router/runtime';

export { bootstrap, renderToString };

const router = new UIRouterLit();

const view = document.querySelector('ui-view');

if (view) view.uiRouter = router;

export const typed: UiView | null = view;

const host = document.createElement('ui-router');

host.uiRouter = router;
