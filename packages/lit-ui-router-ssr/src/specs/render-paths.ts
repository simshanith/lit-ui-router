// What a server entry of the browser lane renders with; the entry imports the DOM shim ahead of this.
import type { TemplateResult } from 'lit';
import type { UIRouterLit } from 'lit-ui-router/pure';
import { settle } from 'ui-router-server/ssr';

import { renderPage, shadowElementRenderers } from '../render.js';

/** The app both halves of a browser spec share. */
export interface ServedApp {
  makeRouter: () => UIRouterLit;
  page: (router: UIRouterLit) => TemplateResult;
}

/** The document a prerender of `app` would emit for each of `paths`, signature included. */
export const renderApp = async (
  { makeRouter, page }: ServedApp,
  paths: readonly string[],
): Promise<Record<string, string>> => {
  const rendered: Record<string, string> = {};

  for (const path of paths) {
    const router = makeRouter();
    await settle(router, path);
    rendered[path] = renderPage(
      page(router),
      router,
      new EventTarget(),
      shadowElementRenderers,
    );
    router.dispose();
  }

  return rendered;
};
