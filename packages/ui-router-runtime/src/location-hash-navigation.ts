/**
 * The hash-navigation location plugin: browser location in the url's
 * fragment (`#/path`), written with the Navigation API, with
 * `navigationLocationPlugin`'s `intercept`/`interceptTraverse` hooks and
 * history-preserving rollback, and an opt-in fallback location plugin, such
 * as `hashHistoryLocationPlugin`, where the Navigation API is unavailable.
 *
 * @module location/hash-navigation
 */

export { BrowserLocationConfig } from './browser-location.ts';

export { hashNavigationLocationPlugin } from './hash-navigation-location.ts';

export type { HashNavigationLocationOptions } from './hash-navigation-location.ts';

export type {
  NavigationLocationFallback,
  NavigationLocationFallbackOptions,
  NavigationLocationPluginOptions,
  NavigationPrecommit,
} from './navigation-location.ts';

export type { InstalledLocation, LocationPlugin } from './url-service.ts';
