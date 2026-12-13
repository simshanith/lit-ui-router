/**
 * The runtime under `@uirouter/core`'s names, with every plugin the runtime
 * ships: the headless router, the memory location and the url rules. A
 * headless router only, until the views plugin lands. Importing it puts back
 * the core members the runtime's own classes leave out, on those same
 * classes, so each class serves both entries. The package README lists the
 * members. Its `memoryLocationPlugin` installs `urlRulesPlugin` too, as core
 * builds url rules into every router, so core's recipe compiles state urls.
 *
 * @experimental
 * @module compat
 */

import { Queue } from './globals.ts';
import { handleInvalid, onInvalid } from './invalid-target.ts';
import { matchState } from './hook-registry.ts';
import { Param, stateParameter, stateParameters } from './params.ts';
import { paramValues } from './path.ts';
import type { Path } from './path.ts';
import {
  isRejectionPromise,
  Rejection,
  rejectionString,
  stringify,
} from './rejection.ts';
import { memoryLocationPlugin as memoryLocation } from './memory-location.ts';
import type { MemoryLocationOptions } from './memory-location.ts';
import { StateService, UIRouter } from './router.ts';
import type { PluginFactory, UIRouterPlugin } from './router.ts';
import { urlRulesPlugin } from './rules.ts';
import type { LocationPlugin } from './url-service.ts';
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
    /** Core's debug string for the transition. */
    toString(): string;
  }
}

declare module './target-state.js' {
  interface TargetState {
    /** Core's debug string for the target. */
    toString(): string;
  }
}

declare module './globals.js' {
  interface Queue<T> {
    /** Core's `dequeue()`: removes and returns the oldest item. */
    dequeue(): T | undefined;
    /** Core's `size()`. */
    size(): number;
    /** Core's `remove()`: removes the item, returning it, or false when it isn't queued. */
    remove(item: T): T | false;
    /** Core's `peekHead()`: the oldest item. */
    peekHead(): T | undefined;
  }
}

declare module './params.js' {
  interface Param {
    /** Core's debug string for the param. */
    toString(): string;
  }
}

const selves = (path: Path) => path.map(({ state }) => state.self);

const withoutEmptyHash = (params: RawParams) => {
  if (params['#'] != null) return params;
  const { '#': _hash, ...rest } = params;

  return rest;
};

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
  toString(this: Transition): string {
    const fromParams = stringify(
      withoutEmptyHash(paramValues(this.treeChanges('from'))),
    );

    const toParams = stringify(withoutEmptyHash(this.params()));
    const toValid = this.valid() ? '' : '(X) ';

    return `Transition#${this.$id}( '${this.$from().name}'${fromParams} -> ${toValid}'${this.$to().name}'${toParams} )`;
  },
});

patch(TargetState.prototype, {
  toString(this: TargetState): string {
    return `'${this.name()}'${stringify(this.params())}`;
  },
});

patch(Param.prototype, {
  toString(this: Param): string {
    // Core wraps a search param's type in an array type, which has no toString of its own.
    const type = this.isSearch()
      ? '[object Object]'
      : `{ParamType:${this.type.name}}`;

    return `{Param:${this.id} ${type} squash: '${String(this.squash)}' optional: ${String(this.isOptional)}}`;
  },
});

patch(Rejection.prototype, {
  toString(this: Rejection): string {
    return rejectionString(this);
  },
});

patch(Queue.prototype, {
  dequeue<T>(this: Queue<T>) {
    return this._items.shift();
  },
  size<T>(this: Queue<T>) {
    return this._items.length;
  },
  remove<T>(this: Queue<T>, item: T) {
    const index = this._items.indexOf(item);

    return index > -1 && this._items.splice(index, 1)[0];
  },
  peekHead<T>(this: Queue<T>) {
    return this._items[0];
  },
});

// Core's onInvalid(), on every router: what onInvalidPlugin installs on one.
patch(StateService.prototype, { _handleInvalid: handleInvalid });

const ownOnInvalid = (
  service: StateService,
  value: StateService['onInvalid'],
) =>
  Object.defineProperty(service, 'onInvalid', {
    value,
    writable: true,
    configurable: true,
  });

// Core binds every StateService method, so the first read binds onInvalid to its service and keeps it.
// The setter keeps assignment working, as onInvalidPlugin's does.
Object.defineProperty(StateService.prototype, 'onInvalid', {
  configurable: true,
  get(this: StateService) {
    const bound = onInvalid.bind(this);

    ownOnInvalid(this, bound);

    return bound;
  },
  set(this: StateService, value: StateService['onInvalid']) {
    ownOnInvalid(this, value);
  },
});

const { plugin } = UIRouter.prototype;

// Core builds url rules into every router, so installing urlRulesPlugin again returns the installed one.
patch(UIRouter.prototype, {
  plugin<T extends UIRouterPlugin, O>(
    this: UIRouter,
    factory: PluginFactory<T, O>,
    options?: O,
  ): T {
    // SAFETY: the plugin under urlRulesPlugin's name is the one it returned.
    const installed = Object.is(factory, urlRulesPlugin)
      ? (this.getPlugin('runtime.urlRules') as T | undefined)
      : undefined;

    return (
      installed ??
      plugin.call<UIRouter, [PluginFactory<T, O>, O?], T>(
        this,
        factory,
        options,
      )
    );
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

/**
 * Core's `memoryLocationPlugin`: the memory location, with `urlRulesPlugin`
 * installed too, so state urls compile, hrefs format and transitions write
 * the url, as on core's router.
 *
 * @example
 * ```ts nocheck
 * router.plugin(memoryLocationPlugin);
 * router.stateService.href('home');
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function memoryLocationPlugin(
  router: UIRouter,
  options?: MemoryLocationOptions,
): LocationPlugin {
  router.plugin(urlRulesPlugin);

  return memoryLocation(router, options);
}

export type {
  LocationPlugin,
  MemoryLocationOptions,
} from './location-memory.ts';

export { onInvalidPlugin } from './on-invalid.ts';

export type { OnInvalidCallback } from './on-invalid.ts';

export { urlRulesPlugin } from './url-rules.ts';

export type { UrlRuleFactory, UrlRules, UrlRulesPlugin } from './url-rules.ts';
