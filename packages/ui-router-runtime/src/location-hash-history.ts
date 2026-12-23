/**
 * The hash-history location plugin: browser location in the url's fragment
 * (`#/path`), written with the History API, so writes carry `state` and a
 * rejected Back keeps its history entry, with `popstate` listening and
 * `urlService.config.hashPrefix()` support.
 *
 * @module location/hash-history
 */

export { BrowserLocationConfig } from './browser-location.ts';

export type {
  BrowserBaseElement,
  BrowserDocument,
  BrowserHistory,
  BrowserLocation,
  BrowserLocationConfigOptions,
  BrowserWindow,
} from './browser-location.ts';

export type { HashLocationRouter } from './hash-location.ts';

export {
  HashHistoryLocationService,
  hashHistoryLocationPlugin,
} from './hash-history-location.ts';

export type {
  HashHistoryLocationOptions,
  HashHistoryLocationServiceClass,
} from './hash-history-location.ts';

export type { InstalledLocation, LocationPlugin } from './url-service.ts';
