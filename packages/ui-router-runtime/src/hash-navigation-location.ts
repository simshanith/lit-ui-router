/**
 * Hash (`#/path`) urls written with the Navigation API, beyond core (#2824).
 * Installing `hashNavigationLocationPlugin` is the only way this module
 * enters a bundle.
 *
 * @internal
 * @module
 */

import type { BrowserUrls } from './browser-location.ts';
import { composeHashUrl, readHashUrl } from './hash-url.ts';
import { navigationLocationPlugin } from './navigation-location.ts';
import type { NavigationLocationPluginOptions } from './navigation-location.ts';
import type { UIRouter } from './router.ts';
import type { InstalledLocation } from './url-service.ts';

/** Options for {@link hashNavigationLocationPlugin}: the navigation location's. */
export type HashNavigationLocationOptions = NavigationLocationPluginOptions;

// The url in the browser's fragment, after the hash prefix.
const hashUrls: BrowserUrls = {
  read: (location, config) => readHashUrl(location, config.hashPrefix()),
  write: (url, location, config) =>
    composeHashUrl(url, location, config.hashPrefix()),
  // A fragment of another path or query is another page's.
  owns: ({ pathname, search }, location) =>
    pathname === location.pathname && search === location.search,
};

/**
 * The hash (`#/path`) location on the Navigation API: `navigationLocationPlugin`
 * with hash urls, so writes carry `state`, a `<base href>` can't redirect
 * them, and a rejected url-started transition rolls back by traversing
 * history. Where the Navigation API is missing, it installs `fallback`, such
 * as `hashHistoryLocationPlugin`. Core has no such location.
 *
 * @example
 * ```ts nocheck
 * router.plugin(hashNavigationLocationPlugin, {
 *   fallback: hashHistoryLocationPlugin,
 * });
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function hashNavigationLocationPlugin(
  router: UIRouter,
  options: HashNavigationLocationOptions = {},
): InstalledLocation {
  return navigationLocationPlugin(router, { ...options, _urls: hashUrls });
}
