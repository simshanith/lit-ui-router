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

// A core app that narrows the context's router to its own: the entries take that one, program-wide.

interface AppRouter extends UIRouterLit {
  store: Map<string, string>;
}

declare module 'lit-ui-router/context' {
  interface RouterContextTypes {
    router: AppRouter;
  }
}

const plain = new UIRouterLit();

const app: AppRouter = Object.assign(new UIRouterLit(), {
  store: new Map<string, string>(),
});

const site = { mounts: {}, outDir: 'dist', paths: [] };

const page = (on: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${on}></ui-router>`;

const draw = (transition: Transition) => ({
  state: String(transition.to().name),
  params: {},
  resolves: {},
});

export const drawnPlain: RenderedPage = renderToString(html``, {
  // @ts-expect-error TS2741: a plain router lacks the app router's `store`
  router: plain,
});

// @ts-expect-error TS2741 (TS2322 on 5.0): as above
export const writtenPlain = prerender({ ...site, router: plain });

// @ts-expect-error TS2741 (TS2345 before 7.0): as above
export const bootedPlain = bootstrap(plain, document.body, html``);

export const drawn: RenderedPage = renderToString(html``, { router: app });

export const written = prerender({
  ...site,
  router: app,
  template: ({ store }) => html`${store.size}`,
});

export const booted = bootstrap(app, document.body, html``);

// These take a plain router, or a callback written for one, in this program too.
export const template: PrerenderOptions['template'] = page;

export const payload: PrerenderOptions['payload'] = draw;

registerTraceCategory(plain, 'HYDRATION');

export const respond = responder(plain, {});

export const landed = settle(plain, '/');
