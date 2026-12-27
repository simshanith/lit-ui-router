import type { TemplateResult } from 'lit';
import { UIRouterLit } from 'lit-ui-router/pure';
import { settle } from 'lit-ui-router-ssr';
import { definePrerender } from 'lit-ui-router-ssr/vite';
import type {
  PrerenderEntry,
  PrerenderScriptOptions,
} from 'lit-ui-router-ssr/vite';
import { installServerLocation } from 'ui-router-server/location';

import { states } from './app.ts';
import { mounts, paths } from './routes.ts';

/** The app's router, with its states and its `otherwise` rule. */
export const appRouter = (): UIRouterLit => {
  const router = installServerLocation(new UIRouterLit(), {
    urlConfig: { strict: false },
  });

  for (const state of states) router.stateRegistry.register(state);
  router.urlService.rules.otherwise({ state: 'notFound' });

  return router;
};

// What a prerender script holds, over the page template the entry picks.
export const scriptFor = (
  template: (router: UIRouterLit) => TemplateResult,
  head?: PrerenderScriptOptions['head'],
): PrerenderEntry => {
  const router = appRouter();

  return definePrerender(() => ({
    mounts,
    router,
    paths,
    head,
    renderShell: async (_verdict, { path }) => {
      await settle(router, path);

      return template(router);
    },
  }));
};
