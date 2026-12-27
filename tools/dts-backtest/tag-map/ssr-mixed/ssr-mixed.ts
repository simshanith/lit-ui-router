import 'lit-ui-router/runtime/tag-map';
import type { Transition } from '@uirouter/core';
import { html, type TemplateResult } from 'lit';
import { UIRouterLit } from 'lit-ui-router/pure';
import {
  prerender,
  renderToString,
  responder,
  settle,
  type PrerenderOptions,
  type RenderedPage,
} from 'lit-ui-router-ssr';
import { bootstrap, registerTraceCategory } from 'lit-ui-router-ssr/client';

// The tag map types the entries' router as the runtime's, program-wide, so a core router no longer fits.

const router = new UIRouterLit();

const site = { mounts: {}, outDir: 'dist', paths: [] };

const page = (on: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${on}></ui-router>`;

const draw = (transition: Transition) => ({
  state: String(transition.to().name),
  params: {},
  resolves: {},
});

// @ts-expect-error TS2739: the core router lacks the runtime router's members
export const drawn: RenderedPage = renderToString(html``, { router });

// @ts-expect-error TS2739 (TS2322 on 5.0): as above
export const written = prerender({ ...site, router });

// @ts-expect-error TS2322: the callback is handed the runtime's router
export const template: PrerenderOptions['template'] = page;

// @ts-expect-error TS2322: the callback is handed the runtime's transition
export const payload: PrerenderOptions['payload'] = draw;

// @ts-expect-error TS2739 (TS2345 before 7.0): the core router again
export const booted = bootstrap(router, document.body, html``);

// @ts-expect-error TS2739 (TS2345 before 7.0): as above
registerTraceCategory(router, 'HYDRATION');

// These two take either router in any program.
export const respond = responder(router, {});

export const landed = settle(router, '/');
