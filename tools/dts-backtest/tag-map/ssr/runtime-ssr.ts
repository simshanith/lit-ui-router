// Every lit-ui-router-ssr entry on a runtime router, with no cast. The server entry comes first, ahead of the tag map that types its router.
import {
  prerender,
  renderToString,
  responder,
  settle,
  type PrerenderResult,
  type RenderedPage,
  type Responder,
} from 'lit-ui-router-ssr';
import 'lit-ui-router/runtime/tag-map';
import {
  bootstrap,
  registerTraceCategory,
  type BootstrapResult,
} from 'lit-ui-router-ssr/client';
import 'lit-ui-router-ssr/register';
import {
  provideRouter,
  requestRouter,
  withRouterSync,
  type ContextRouter,
} from 'lit-ui-router/context';
import { UIRouterLit, type UIViewInjectedProps } from 'lit-ui-router/runtime';
import { html, type TemplateResult } from 'lit';
import type { Transition } from 'ui-router-runtime';

// Only the runtime tag map fills in RouterContextTypes, so the runtime's router wins in any order.
export const provided = (value: ContextRouter): UIRouterLit => value;

const router = new UIRouterLit();

export const uninstall: () => void = provideRouter(document.body, router);

export const requested: UIRouterLit | undefined = requestRouter(document.body);

export const scoped = (props: UIViewInjectedProps): number =>
  withRouterSync(props.router, () => 1);

// Each callback is handed the runtime's own router and transition.
const page = (on: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${on}><ui-view></ui-view></ui-router>`;

export const drawn: RenderedPage = renderToString(page(router), { router });

export const site: Promise<PrerenderResult> = prerender({
  router,
  template: page,
  mounts: { '/': { routes: [{ name: 'home', url: '/' }] } },
  outDir: 'dist',
  paths: ['/'],
  payload: (transition: Transition) => ({
    state: String(transition.to().name),
    params: {},
    resolves: {},
  }),
});

export const landed: Promise<Transition> = settle(router, '/');

export const respond: Responder = responder(router, {
  badge: () => new Response('ok'),
});

registerTraceCategory(router, 'HYDRATION');

export const booted: Promise<BootstrapResult> = bootstrap(
  router,
  document.body,
  page(router),
);
