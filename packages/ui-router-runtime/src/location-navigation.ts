/**
 * The browser Navigation API location plugin: HTML5 location backed by
 * `window.navigation`, with `<base href>` support, `intercept` /
 * `interceptTraverse` hooks, history-preserving rollback (#2505), and an opt-in
 * fallback location plugin where the Navigation API is unavailable.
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
  BrowserNavigationDocument,
  BrowserNavigationHistoryEntry,
  BrowserNavigationInterceptOptions,
  BrowserNavigationNavigateOptions,
  BrowserNavigationOptions,
  BrowserNavigationPrecommitController,
  BrowserNavigationResult,
  BrowserNavigationType,
  BrowserNavigationWindow,
  NavigationLocationFallback,
  NavigationLocationFallbackOptions,
  NavigationLocationPluginOptions,
  NavigationLocationRouter,
  NavigationLocationServiceClass,
  NavigationLocationServiceOptions,
  NavigationPrecommit,
  NavigationPrecommitHooks,
  NavigationTransition,
  NavigationTraverseInterceptOptions,
  UIRouterNavigateEvent,
  UIRouterNavigateInfo,
} from './navigation-location.ts';

export type { InstalledLocation, LocationPlugin } from './url-service.ts';
