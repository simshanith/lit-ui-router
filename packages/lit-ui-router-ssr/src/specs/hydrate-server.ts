// The server half of the browser lane, loaded by vitest.render-ssr.ts in a worker.
// ORDER IS THE POINT: the module runner evaluates imports in order, so the shim's registry is in place before the fixture defines its elements.
import '@lit-labs/ssr/lib/install-global-dom-shim.js';
import { settle } from 'ui-router-server/ssr';
import { renderPage, shadowElementRenderers } from '../render.js';
import { makeRouter, page } from './hydrate-fixture.js';

/** The document a prerender would emit for each of `paths`, signature included. */
export const renderPaths = async (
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
