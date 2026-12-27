// The runtime tag map, then lit-ui-router-ssr/register: each tag keeps the runtime's type.
import 'lit-ui-router/runtime/tag-map';
import 'lit-ui-router-ssr/register';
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
