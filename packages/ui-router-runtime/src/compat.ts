/**
 * The runtime under `@uirouter/core`'s names, with every plugin the runtime
 * ships: the headless router, the memory location and the url rules. A
 * headless router only, until the views plugin lands. Importing it puts back
 * the core members the runtime's own classes leave out, on those same
 * classes, so one `Rejection` or `TargetState` serves both entries.
 *
 * @experimental
 * @module compat
 */

import { isRejectionPromise, Rejection } from './rejection.ts';
import { isTargetStateDef, TargetState } from './target-state.ts';

// Core's members, as class methods: writable, configurable and not enumerable.
// oxlint-disable-next-line anti-slop/no-object-parameters -- a class or prototype to patch
const patch = (target: object, members: object): void => {
  for (const [key, value] of Object.entries(members))
    Object.defineProperty(target, key, {
      value,
      writable: true,
      configurable: true,
    });
};

type IsRejectionPromise = typeof isRejectionPromise;

/* oxlint-disable typescript/no-namespace, no-unused-vars -- a module augmentation adds a class's statics through a namespace */
declare module './target-state.js' {
  namespace TargetState {
    /** Core's `TargetState.isDef`: {@link isTargetStateDef}. */
    const isDef: typeof isTargetStateDef;
  }
}

declare module './rejection.js' {
  namespace Rejection {
    /** Core's `Rejection.isRejectionPromise`: the module function of that name. */
    const isRejectionPromise: IsRejectionPromise;
  }
}
/* oxlint-enable typescript/no-namespace, no-unused-vars */

patch(TargetState, { isDef: isTargetStateDef });

patch(Rejection, { isRejectionPromise });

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
  RawParams,
  RedirectToResult,
  StateDeclaration,
  TargetStateDef,
  TransitionHookFn,
  TransitionOptions,
  TransitionStateHookFn,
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
