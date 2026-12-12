/**
 * The HTML5 History (`pushState`/`replaceState`) location plugin: browser
 * location with `<base href>` support, `popstate` listening, and `history`
 * updates.
 *
 * @module location/push-state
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

export { pushStateLocationPlugin } from './push-state-location.ts';

export type { PushStateLocationOptions } from './push-state-location.ts';

export type { LocationPlugin } from './url-service.ts';
