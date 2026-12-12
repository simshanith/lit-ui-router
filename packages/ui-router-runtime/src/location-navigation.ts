/**
 * The browser Navigation API location plugin: HTML5 location backed by
 * `window.navigation`, with `<base href>` support, `intercept` /
 * `interceptTraverse` hooks, opt-in history-preserving rollback (#2505), and
 * fallback to `pushStateLocationPlugin` when the Navigation API is unavailable.
 *
 * @module location/navigation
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

export {
  isUIRouterNavigateEvent,
  NavigationLocationService,
  navigationLocationPlugin,
} from './navigation-location.ts';

export type {
  BrowserAbortSignal,
  BrowserNavigateEvent,
  BrowserNavigation,
  BrowserNavigationCurrentEntryChangeEvent,
  BrowserNavigationDestination,
  BrowserNavigationHistoryEntry,
  BrowserNavigationInterceptOptions,
  BrowserNavigationNavigateOptions,
  BrowserNavigationOptions,
  BrowserNavigationResult,
  BrowserNavigationType,
  BrowserNavigationWindow,
  NavigationLocationFallback,
  NavigationLocationPluginOptions,
  NavigationTraverseInterceptOptions,
  UIRouterNavigateEvent,
  UIRouterNavigateInfo,
} from './navigation-location.ts';

export type { LocationPlugin } from './url-service.ts';
