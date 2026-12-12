/**
 * The headless router: `@uirouter/core`'s object model, with location, url
 * sync and url rules left to plugins from their own entries, so a bundle
 * holds only what it imports.
 *
 * @module ui-router-runtime
 */

export { Glob } from './glob.ts';

export { UIRouterGlobals } from './globals.ts';

export type {
  HookMatchCriteria,
  HookResult,
  TransitionHookFn,
  TransitionStateHookFn,
} from './hook-registry.ts';

export { Param } from './params.ts';

export { PathNode } from './path.ts';

export type { ParamsFn, Path, TreeChanges } from './path.ts';

export { Rejection, RejectType } from './rejection.ts';

export { StateService, UIRouter } from './router.ts';

export type { UIRouterPlugin } from './router.ts';

export { StateObject, StateRegistry } from './state-tree.ts';

export type { BuilderFunction, StateDeclaration } from './state-tree.ts';

export { TargetState } from './target-state.ts';

export type {
  RawParams,
  TargetStateDef,
  TransitionOptions,
} from './target-state.ts';

export { TransitionService } from './transition-service.ts';

export type { RedirectToResult } from './transition-service.ts';

export { Transition } from './transition.ts';

export type { UrlMatcher, UrlMatcherFactory } from './url-matcher-factory.ts';

export type { UrlService } from './url-service.ts';
