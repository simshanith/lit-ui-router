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

import { stateParameter, stateParameters } from './params.ts';
import type { Param } from './params.ts';
import { isRejectionPromise, Rejection } from './rejection.ts';
import { StateObject } from './state-tree.ts';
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

declare module './state-tree.js' {
  interface StateObject {
    /** Core's `StateObject.parameters()`: {@link stateParameters}. */
    parameters(opts?: {
      inherit?: boolean;
      matchingKeys?: object | null;
    }): Param[];
    /** Core's `StateObject.parameter()`: {@link stateParameter}. */
    parameter(id: string, opts?: { inherit?: boolean }): Param | undefined;
  }
}

patch(TargetState, { isDef: isTargetStateDef });

patch(Rejection, { isRejectionPromise });

patch(StateObject.prototype, {
  parameters(this: StateObject, opts?: Parameters<typeof stateParameters>[1]) {
    return stateParameters(this, opts);
  },
  parameter(this: StateObject, id: string, opts?: { inherit?: boolean }) {
    return stateParameter(this, id, opts);
  },
});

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
