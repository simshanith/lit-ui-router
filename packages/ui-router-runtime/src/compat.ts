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

import { matchState } from './hook-registry.ts';
import { Param, stateParameter, stateParameters } from './params.ts';
import type { Path } from './path.ts';
import { isRejectionPromise, Rejection } from './rejection.ts';
import { StateObject } from './state-tree.ts';
import { isTargetStateDef, TargetState } from './target-state.ts';
import type { RawParams } from './target-state.ts';
import { Transition } from './transition.ts';
import type { TransitionCompare } from './transition.ts';
import type { StateDeclaration } from './state-tree.ts';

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

declare module './transition.js' {
  interface Transition {
    /** Core's `is()`: whether the transition goes to and from states matching the criteria, or another transition's. */
    is(compare: Transition | TransitionCompare): boolean;
    /** Core's `paramsChanged()`: the `to` values of the params whose values change. */
    paramsChanged(): RawParams;
    /** Core's `dynamic()`: whether only dynamic params change, so no state enters or exits. */
    dynamic(): boolean;
    /** Core's `originalTransition()`: the first transition of this one's redirect chain. */
    originalTransition(): Transition;
    /** Core's `entering()`: the declarations of the states being entered. */
    entering(): StateDeclaration[];
    /** Core's `exiting()`: the declarations of the states being exited, deepest first. */
    exiting(): StateDeclaration[];
    /** Core's `retained()`: the declarations of the states being retained. */
    retained(): StateDeclaration[];
  }
}

const selves = (path: Path) => path.map(({ state }) => state.self);

patch(TargetState, { isDef: isTargetStateDef });

patch(Rejection, { isRejectionPromise });

patch(Transition.prototype, {
  is(this: Transition, compare: Transition | TransitionCompare): boolean {
    if (compare instanceof Transition)
      return this.is({ to: compare.$to().name, from: compare.$from().name });

    return !(
      (compare.to && !matchState(this.$to(), compare.to, this)) ||
      (compare.from && !matchState(this.$from(), compare.from, this))
    );
  },
  paramsChanged(this: Transition): RawParams {
    const { to, from } = this.treeChanges();
    const fromParams = this.params('from');
    const toParams = this.params('to');

    const schema = [
      ...new Set([...to, ...from].flatMap((node) => node.paramSchema)),
    ];

    return Object.fromEntries(
      Param.changed(schema, fromParams, toParams).map(({ id }) => [
        id,
        toParams[id],
      ]),
    );
  },
  dynamic(this: Transition): boolean {
    const { exiting, entering, to, from } = this.treeChanges();

    return (
      !this.options().reload &&
      exiting.length === 0 &&
      entering.length === 0 &&
      to.some((node, index) =>
        Param.changed(
          node.paramSchema,
          node.paramValues,
          from[index].paramValues,
        ).some((param) => param.dynamic),
      )
    );
  },
  originalTransition(this: Transition): Transition {
    return this.redirectedFrom()?.originalTransition() ?? this;
  },
  entering(this: Transition): StateDeclaration[] {
    return selves(this.treeChanges('entering'));
  },
  exiting(this: Transition): StateDeclaration[] {
    return selves(this.treeChanges('exiting')).reverse();
  },
  retained(this: Transition): StateDeclaration[] {
    return selves(this.treeChanges('retained'));
  },
});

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
