// The server half of hydrate.browser.spec.ts, loaded by vitest.render-ssr.ts in a worker.
// ORDER IS THE POINT: the module runner evaluates imports in order, so the shim's registry is in place before the fixture defines its elements.
import '@lit-labs/ssr/lib/install-global-dom-shim.js';
import * as app from './hydrate-fixture.js';
import { renderApp } from './render-paths.js';

export const renderPaths = (
  paths: readonly string[],
): Promise<Record<string, string>> => renderApp(app, paths);
