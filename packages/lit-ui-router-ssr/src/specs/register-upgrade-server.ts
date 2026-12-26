// The server half of register-upgrade.browser.spec.ts, loaded by vitest.render-ssr.ts in a worker; the shim goes first, as in hydrate-server.ts.
import '@lit-labs/ssr/lib/install-global-dom-shim.js';
import '../register.js';
import * as app from './register-upgrade-fixture.js';
import { renderApp } from './render-paths.js';

export const renderPaths = (
  paths: readonly string[],
): Promise<Record<string, string>> => renderApp(app, paths);
