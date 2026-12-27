// The server half that draws `<app-nav>`; the shim goes first.
import '@lit-labs/ssr/lib/install-global-dom-shim.js';
import '../../register.js';
import './app-nav.js';
import { renderApp } from '../render-paths.js';
import * as app from './fixture.js';

export const renderPaths = (
  paths: readonly string[],
): Promise<Record<string, string>> => renderApp(app, paths);
