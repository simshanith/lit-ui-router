// The server half that leaves `<app-nav>` a bare tag, for the client alone to define; the shim goes first.
import '@lit-labs/ssr/lib/install-global-dom-shim.js';
import '../../register.js';
import { renderApp } from '../render-paths.js';
import * as app from './fixture.js';

export const renderPaths = (
  paths: readonly string[],
): Promise<Record<string, string>> => renderApp(app, paths);
