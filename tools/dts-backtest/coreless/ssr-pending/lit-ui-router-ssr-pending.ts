import { html, type TemplateResult } from 'lit';
import {
  prerender,
  renderToString,
  responder,
  settle,
  type PrerenderOptions,
  type RenderedPage,
  type RenderToStringOptions,
  type Responder,
} from 'lit-ui-router-ssr';
import { bootstrap, type BootstrapResult } from 'lit-ui-router-ssr/client';
import {
  definePrerender,
  type PrerenderEntry,
  type PrerenderScriptOptions,
} from 'lit-ui-router-ssr/vite';
import type { ContextRouter } from 'lit-ui-router/context';
import { UIRouterLit } from 'lit-ui-router/runtime/pure';
import 'lit-ui-router/runtime/tag-map';
import type { Transition } from 'ui-router-runtime';

import type { Same } from '../same.js';

// The entries whose declarations reach core's types through their peers. An unresolved core type reads as `any`, so each router and transition is compared by identity.
const router = new UIRouterLit();

const page = (on: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${on}><ui-view></ui-view></ui-router>`;

export const routers: [
  Same<ContextRouter, UIRouterLit>,
  Same<PrerenderOptions['router'], UIRouterLit>,
  Same<RenderToStringOptions['router'], UIRouterLit>,
  Same<PrerenderScriptOptions['router'], UIRouterLit>,
  Same<Parameters<typeof bootstrap>[0], UIRouterLit>,
] = [true, true, true, true, true];

export const payloadTransition: Same<
  Parameters<NonNullable<PrerenderOptions['payload']>>[0],
  Transition
> = true;

export const drawn: RenderedPage = renderToString(page(router), { router });

const options = {
  router,
  template: page,
  mounts: { '/': { routes: [{ name: 'home', url: '/' }] } },
  paths: ['/'],
} satisfies Partial<PrerenderOptions>;

export const site = prerender({ ...options, outDir: 'dist' });

export const script: PrerenderEntry = definePrerender(() => options);

const landed = settle(router, '/');

export const settled: Same<typeof landed, Promise<Transition>> = true;

export const respond: Responder = responder(router, {
  badge: () => new Response('ok'),
});

export const booted: Promise<BootstrapResult> = bootstrap(
  router,
  document.body,
  page(router),
);
