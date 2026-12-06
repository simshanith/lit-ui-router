// The server half. It imports the route table and no view, so it loads in Node, a Worker, Deno or Bun.
import { createServerRouter, routesFromStates } from 'ui-router-server';
import {
  createFetchHandler,
  type FetchAdapterOptions,
} from 'ui-router-server/fetch';
import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';

import { otherwise, states } from './routes.ts';

// Compiles once, and throws here for a table it can't serve.
export const serverRouter = createServerRouter({
  mounts: {
    '/': {
      routes: routesFromStates(states),
      otherwise,
      // The platform's URLPattern matches each `urlPattern()` url, as it does in the browser.
      urlPattern: urlPatternCompiler,
    },
  },
});

/** `Request` to `Response`: the shell for a matched url, a 302 for a redirect, and the shell at 404 for the rest. */
export const createHandler = (
  options: Pick<FetchAdapterOptions, 'base' | 'serveShell'>,
) => createFetchHandler(serverRouter, options);
