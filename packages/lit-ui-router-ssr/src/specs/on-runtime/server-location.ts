// What a spec's `ui-router-server/location` import becomes in the runtime lanes: that entry loads core for its memory location.
import type { UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import type { ServerLocationOptions } from 'ui-router-server/location';

import { applyUrlConfig } from 'ui-router-server/url-config';

/** `installServerLocation()`, with the runtime's own memory location. */
export const installServerLocation = <R extends UIRouter>(
  router: R,
  { baseHref, html5Mode = true, url, urlConfig }: ServerLocationOptions = {},
): R => {
  if (urlConfig) applyUrlConfig(router, urlConfig);

  router.plugin(memoryLocationPlugin, { html5Mode, baseHref });

  if (url !== undefined) router.urlService?.url(url);

  return router;
};
