/**
 * The runtime under `@uirouter/core`'s names, with every plugin the runtime
 * ships: the headless router, the memory and push-state locations, and the
 * url rules. A headless router only, until the views plugin lands.
 *
 * @experimental
 * @module compat
 */

export {
  Glob,
  Param,
  Rejection,
  RejectType,
  StateObject,
  StateRegistry,
  StateService,
  TargetState,
  Transition,
  TransitionService,
  UIRouter,
  UIRouterGlobals,
} from './index.ts';

export type {
  HookMatchCriteria,
  HookResult,
  LocationConfig,
  LocationServices,
  RawParams,
  RedirectToResult,
  StateDeclaration,
  TargetStateDef,
  TransitionHookFn,
  TransitionOptions,
  TransitionStateHookFn,
  UIRouterPlugin,
  UrlChangeEvent,
  UrlMatcher,
  UrlMatcherFactory,
  UrlService,
} from './index.ts';

export { memoryLocationPlugin } from './location-memory.ts';

export type {
  LocationPlugin,
  MemoryLocationOptions,
} from './location-memory.ts';

export {
  BrowserLocationConfig,
  pushStateLocationPlugin,
} from './location-push-state.ts';

export type {
  BrowserBaseElement,
  BrowserDocument,
  BrowserHistory,
  BrowserLocation,
  BrowserLocationConfigOptions,
  BrowserWindow,
  PushStateLocationOptions,
} from './location-push-state.ts';

export { urlRulesPlugin } from './url-rules.ts';

export type { UrlRuleFactory, UrlRules, UrlRulesPlugin } from './url-rules.ts';
