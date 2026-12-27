// No tag types: a runtime app gets them from lit-ui-router/runtime/tag-map, which this one does not load.
import 'lit-ui-router-ssr/register';
import { renderToString } from 'lit-ui-router-ssr';
import { bootstrap } from 'lit-ui-router-ssr/client';
import { UIRouterLit } from 'lit-ui-router/runtime';

export { bootstrap, renderToString };

const view = document.querySelector('ui-view');

// @ts-expect-error an Element has no name
export const name: unknown = view?.name;

const host = document.createElement('ui-router');

// @ts-expect-error an HTMLElement has no uiRouter
host.uiRouter = new UIRouterLit();
