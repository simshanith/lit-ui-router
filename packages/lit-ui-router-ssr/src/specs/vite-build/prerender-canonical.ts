import { UIRouterLit } from 'lit-ui-router/pure';
import { definePrerender } from 'lit-ui-router-ssr/vite';
import { installServerLocation } from 'ui-router-server/location';

import { page, states } from './app.ts';
import { mounts, paths } from './routes.ts';

export default definePrerender((site) => {
  const router = installServerLocation(new UIRouterLit(), {
    baseHref: site.base,
    urlConfig: { strict: false },
  });

  for (const state of states) router.stateRegistry.register(state);
  router.urlService.rules.otherwise({ state: 'notFound' });

  return {
    mounts,
    router,
    paths,
    template: page,
    // The guide's canonical: `path` has no base, and the 404 document's is a probe.
    head: ({ path, file }) =>
      file === '404.html'
        ? ''
        : `<link rel="canonical" href="https://example.com${site.base}${path.slice(1)}">`,
  };
});
