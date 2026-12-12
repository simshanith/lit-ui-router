/**
 * The runtime under `@uirouter/core`'s names, with every plugin the runtime
 * ships: the headless router, the memory location, the url rules and the
 * views plugin.
 *
 * @experimental
 * @module compat
 */

export {
  Glob,
  Param,
  PathNode,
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
  BuilderFunction,
  HookMatchCriteria,
  HookResult,
  ParamsFn,
  Path,
  RawParams,
  RedirectToResult,
  StateDeclaration,
  TargetStateDef,
  TransitionHookFn,
  TransitionOptions,
  TransitionStateHookFn,
  TreeChanges,
  UIRouterPlugin,
  UrlMatcher,
  UrlMatcherFactory,
  UrlService,
} from './index.ts';

export { memoryLocationPlugin } from './location-memory.ts';

export type {
  LocationPlugin,
  MemoryLocationOptions,
} from './location-memory.ts';

export { urlRulesPlugin } from './url-rules.ts';

export type { UrlRuleFactory, UrlRules, UrlRulesPlugin } from './url-rules.ts';

export { ViewService, viewsPlugin } from './views.ts';

export type {
  ActiveUIView,
  NormalizedUIViewTarget,
  ViewConfig,
  ViewConfigFactory,
  ViewContext,
  ViewServicePluginAPI,
  ViewsPlugin,
  ViewSyncListener,
  ViewTuple,
  _ViewDeclaration,
} from './views.ts';
