/**
 * The hash (`#`) location plugin: browser location in the url's fragment, so
 * an app runs on any static host, with `hashchange` listening and
 * `urlService.config.hashPrefix()` support.
 *
 * @module location/hash
 */

export { BrowserLocationConfig } from './browser-location.ts';

export type {
  BrowserBaseElement,
  BrowserDocument,
  BrowserLocation,
  BrowserLocationConfigOptions,
  HashLocation,
  HashWindow,
} from './browser-location.ts';

export { HashLocationService, hashLocationPlugin } from './hash-location.ts';

export type {
  HashLocationOptions,
  HashLocationRouter,
  HashLocationServiceClass,
} from './hash-location.ts';

export type { InstalledLocation, LocationPlugin } from './url-service.ts';
