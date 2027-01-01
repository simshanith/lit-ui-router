/**
 * The runtime under `@uirouter/core`'s names, with every plugin the runtime
 * ships: the headless router, the memory, hash, push-state and navigation
 * locations, and the url rules, on-invalid, lazy load, resolves and views
 * plugins. Importing it puts back the core members the runtime's own classes
 * leave out, on those same classes, so each class serves both entries. The
 * package README lists the members. Its location plugins install
 * `urlRulesPlugin` and `lazyLoadPlugin` too, as core builds both into every
 * router, so core's recipes compile state urls and load lazy states, make
 * the router's states read through to their declarations, and install
 * `tracePlugin` with core's `trace` singleton, which core gives every router.
 *
 * @experimental
 * @module compat
 */

import {
  BrowserLocationConfig as RuntimeBrowserLocationConfig,
  pushStateLocationPlugin as runtimePushStateLocationPlugin,
} from './location-push-state.ts';
import type { PushStateLocationOptions } from './location-push-state.ts';
import { hashLocationPlugin as runtimeHashLocationPlugin } from './location-hash.ts';
import type { HashLocationOptions } from './location-hash.ts';
import { navigationLocationPlugin as runtimeNavigationLocationPlugin } from './location-navigation.ts';
import type { NavigationLocationPluginOptions } from './location-navigation.ts';
import type { UrlChangeEvent } from './url-service.ts';
import { Queue, removeFrom } from './globals.ts';
import { handleInvalid, onInvalid } from './invalid-target.ts';
import {
  HANDLE_RESULT,
  HookRegistry,
  matchState,
  REJECT_ERROR,
} from './hook-registry.ts';
import type {
  HookPluginApi,
  HookRegistration,
  TransitionEventType,
  TransitionStateHookFn,
} from './hook-registry.ts';
import {
  Param,
  stateParameter,
  stateParameters,
  unwrapShorthand,
} from './params.ts';
import type { StateParamType } from './params.ts';
import { completeParam, staticParams } from './param-declarations.ts';
import type { Path } from './path.ts';
import {
  isRejectionPromise,
  Rejection,
  rejectionString,
  stringify,
} from './rejection.ts';
import { memoryLocationPlugin as runtimeMemoryLocationPlugin } from './memory-location.ts';
import type { MemoryLocationOptions } from './memory-location.ts';
import { StateService } from './router.ts';
import type { UIRouter } from './router.ts';
import { lazyLoadPlugin } from './future-states.ts';
import { urlRulesPlugin } from './rules.ts';
import type { UrlServiceWithRules } from './rules.ts';
import type { InstalledLocation, LocationPlugin } from './url-service.ts';
import {
  isRelative,
  resolvePath,
  StateMatcher,
  StateObject,
} from './state-tree.ts';
import { isTargetStateDef, TargetState } from './target-state.ts';
import type { RawParams, TransitionOptions } from './target-state.ts';
import { Trace, tracePlugin, transitionString } from './trace-plugin.ts';
import { Transition } from './transition.ts';
import { defaultTransOpts as runtimeDefaultTransOpts } from './transition-service.ts';
import type { TransitionCompare } from './transition.ts';
import type { StateDeclaration, StateOrName } from './state-tree.ts';
import {
  customUrlMatchersPlugin,
  markParam,
} from './custom-url-matchers-plugin.ts';
import type {
  CustomUrlMatcherParam,
  ParamFactory,
} from './custom-url-matchers-plugin.ts';
import { UrlMatcher, UrlMatcherFactory } from './url-matcher-factory.ts';
import type { ParamTypeDefinition } from './url-matcher-factory.ts';
import { getReplace } from '@repo/router-url/compiled-param';
import type { ArrayParamType, Replace } from '@repo/router-url/compiled-param';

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
    /** Core's `is()`: whether `ref` is this state, its declaration, or its name. */
    is(ref: StateOrName): boolean;
    /** Core's `fqn()`: the parent's fqn, then this name. */
    fqn(): string;
    /** Core's `root()`: the root of this state's tree. */
    root(): StateObject;
    /** The declaration's `$$state()`: this state. */
    $$state(): StateObject;
    /** Read from the declaration, as is any property the state lacks; on a router with one of compat's location plugins. */
    onEnter?: StateDeclaration['onEnter'];
    /** Read from the declaration. */
    onExit?: StateDeclaration['onExit'];
    /** Read from the declaration. */
    onRetain?: StateDeclaration['onRetain'];
    /** Read from the declaration. */
    redirectTo?: StateDeclaration['redirectTo'];
    /** Read from the declaration. */
    resolve?: StateDeclaration['resolve'];
  }

  interface StateMatcher {
    /** Core's `isRelative()`: whether the name starts with `.` or `^`. */
    isRelative(stateName: string): boolean;
    /** Core's `resolvePath()`: the absolute name a relative one gives from `base`. */
    resolvePath(name: string, base: StateOrName): string;
  }

  interface StateRegistry {
    /** Core's `register()` for a class marked `__uiRouterState`: registers an instance of it; on a router with one of compat's location plugins. */
    register(declaration: StateClass): StateObject;
    /** Restated last, so `Parameters<register>` and a bad declaration's error read the declaration. */
    register(declaration: StateDeclaration): StateObject;
  }
}

/** A class core's `register()` instantiates: one with a static `__uiRouterState = true`. */
export type StateClass = (new () => StateDeclaration) & {
  /** Core's marker: `true` on a class `register()` instantiates. */
  readonly __uiRouterState: boolean;
  /** The class's own name, which every class has; the state's name is its instance's. */
  readonly name: string;
};

declare module './transition.js' {
  interface Transition {
    /** Core's `is()`: whether the transition goes to and from states matching the criteria, or another transition's. */
    is(compare: Transition | TransitionCompare): boolean;
    /** Core's `paramsChanged()`: the `to` values of the params whose values change. */
    paramsChanged(): RawParams;
    /** The same values as `T`, which the caller asserts; nothing checks it. */
    // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- core's overload
    paramsChanged<T>(): T;
    /** Restated last, so `ReturnType<paramsChanged>` reads the param values. */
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
    /** Core's `array`, typed as core types it: the array mode, `'auto'` for a search param that declares none. */
    readonly array: boolean;
    /** Core's `raw`: whether a url holds the value unencoded; the declaration's on a router with one of compat's location plugins, else the type's. */
    readonly raw: boolean;
    /** Core's `replace`: the input values the param reads as another, such as an empty one as absent. */
    readonly replace: readonly Replace[];
    /** Core's debug string for the param. */
    toString(): string;
  }
}

declare module './hook-registry.js' {
  interface EventNames {
    /** An event a plugin defines. */
    [name: string]: true;
  }

  interface HookPluginApi<T> {
    /** Core's `_definePathType()`: adds a tree-change path to this router, for hook criteria to name. */
    _definePathType(name: string, hookScope: TransitionHookScope): void;
    /** Core's `_defineEvent()`: adds an event to this router, with its registration method on the transition service and on each later transition. */
    _defineEvent(
      name: string,
      hookPhase: TransitionHookPhase,
      hookOrder: number,
      criteriaMatchPath: PathType,
      reverseSort?: boolean,
      getResultHandler?: GetResultHandler,
      getErrorHandler?: GetErrorHandler,
      synchronous?: boolean,
    ): void;
  }
}

// What `@uirouter/sticky-states` adds: its own typings augment core's modules, which the runtime doesn't have.
declare module './hook-registry.js' {
  interface PathTypes {
    /** The sticky-states plugin's path of the states being inactivated. */
    inactivating?: PathType;
    /** The sticky-states plugin's path of the states being reactivated. */
    reactivating?: PathType;
  }
}

declare module './path.js' {
  interface TreeChanges {
    /** Set by the sticky-states plugin: the nodes being inactivated. */
    readonly inactivating?: Path;
    /** Set by the sticky-states plugin: the nodes being reactivated, with the `to` path's param values. */
    readonly reactivating?: Path;
  }
}

declare module './state-tree.js' {
  interface StateDeclaration {
    /** Read by the sticky-states plugin: whether the state is kept, inactive, when a transition leaves it for one outside it. */
    sticky?: boolean;
    /** Runs as the sticky-states plugin inactivates this state. */
    onInactivate?: TransitionStateHookFn;
    /** Runs as the sticky-states plugin reactivates this state. */
    onReactivate?: TransitionStateHookFn;
  }

  interface StateObject {
    /** Read from the declaration. */
    sticky?: StateDeclaration['sticky'];
    /** Read from the declaration. */
    onInactivate?: StateDeclaration['onInactivate'];
    /** Read from the declaration. */
    onReactivate?: StateDeclaration['onReactivate'];
  }
}

declare module './target-state.js' {
  interface TransitionOptions {
    /** Read by the sticky-states plugin: the inactive states to exit. */
    exitSticky?: StateOrName | StateOrName[];
  }
}

declare module './transition-service.js' {
  interface TransitionService {
    /** Registers a hook that runs for each state being inactivated; there once the sticky-states plugin is installed. */
    onInactivate?: HookRegistration<Transition, TransitionStateHookFn>;
    /** Registers a hook that runs for each state being reactivated; there once the sticky-states plugin is installed. */
    onReactivate?: HookRegistration<Transition, TransitionStateHookFn>;
  }
}

// What `paramFactory` returns, for an app's own declarations to name; the root entry exports the rest.
export type { CustomUrlMatcherParam, ParamFactory, Replace };

declare module './custom-url-matchers-plugin.js' {
  interface ParamFactory {
    /** Core's `fromConfig()`, on a router with one of compat's location plugins: a param no url holds, typed `any` when neither `type` nor the declaration gives a type. */
    fromConfig(
      id: string,
      type: StateParamType | null,
      state: StateDeclaration,
    ): CustomUrlMatcherParam;
  }
}

declare module './rules.js' {
  interface UrlRuleFactory {
    /** Core's `compile()`, on a router with one of compat's location plugins: `urlMatcherFactory.compile()` for a pattern alone. */
    compile(pattern: string): UrlMatcher;
  }
}

declare module './url-service.js' {
  interface UrlConfig {
    /** Core's internal `_decodeParams`, on a router with one of compat's location plugins: `false` leaves a matched path value encoded. Set it before the states register. */
    _decodeParams: boolean;
  }
}

declare module './url-matcher-factory.js' {
  interface UrlMatcherFactory {
    /** Core's `paramFactory`, on a router with one of compat's location plugins. */
    paramFactory: ParamFactory;
    /** Core's `isMatcher()`, on a router with one of compat's location plugins: whether the value has the functions the runtime calls on a state's url. */
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- core takes any value
    isMatcher(value: unknown): boolean;
  }

  interface UrlMatcher {
    /** Core's `parameter()`, once a router has one of compat's location plugins: the param named `id`, the last appended pattern's first, else null; with `inherit: false`, only that pattern's. */
    parameter(id: string, opts?: { inherit?: boolean }): Param | null;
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
      // A sticky state can replace another with none entering or exiting; the same state has the same path.
      this.$to() === this.$from() &&
      entering.length + exiting.length === 0 &&
      to.some((node, index) =>
        // SAFETY: the two paths hold the same states, so there is a diff.
        (node.diff(from[index]) as Param[]).some((param) => param.dynamic),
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
    return transitionString(this);
  },
});

const { _makeEvent: makeEvent } = HookRegistry.prototype;

patch(HookRegistry.prototype, {
  // The constructor makes its last event with `_pluginapi` set: the methods go on then, once.
  _makeEvent(this: HookRegistry<Transition>, event: TransitionEventType): void {
    makeEvent.call(this, event);
    const api: Partial<HookPluginApi<Transition>> | undefined = this._pluginapi;

    if (!api || api._defineEvent) return;

    Object.assign(api, {
      _definePathType: (name, scope) => {
        Object.assign(this._types.paths, { [name]: { name, scope } });
      },
      _defineEvent: (
        name,
        hookPhase,
        hookOrder,
        criteriaMatchPath,
        reverseSort = false,
        getResultHandler = HANDLE_RESULT,
        getErrorHandler = REJECT_ERROR,
        synchronous = false,
      ) => {
        const type: TransitionEventType = {
          name,
          hookPhase,
          hookOrder,
          criteriaMatchPath,
          reverseSort,
          synchronous,
          getResultHandler,
          getErrorHandler,
        };

        const { events } = this._types;

        events.push(type);
        events.sort(
          (left, right) =>
            left.hookPhase - right.hookPhase ||
            left.hookOrder - right.hookOrder,
        );
        this._makeEvent(type);
      },
    } satisfies Partial<HookPluginApi<Transition>>);
  },
});

patch(TargetState.prototype, {
  toString(this: TargetState): string {
    return `'${this.name()}'${stringify(this.params())}`;
  },
});

patch(Param.prototype, {
  toString(this: Param): string {
    // Core's array type has no toString of its own.
    const type = this.array
      ? '[object Object]'
      : `{ParamType:${this.type.name}}`;

    return `{Param:${this.id} ${type} squash: '${String(this.squash)}' optional: ${String(this.isOptional)}}`;
  },
});

patch(Param.prototype, {
  // On the param, for its pattern and `replace` to read.
  _complete(this: Param, ...args: Parameters<Param['_complete']>) {
    const _compiled = completeParam(...args);

    patch(this, { _compiled });

    return _compiled;
  },
});

Object.defineProperty(Param.prototype, 'array', {
  configurable: true,
  get(this: Param) {
    // SAFETY: only an array type carries the mode; any other reads undefined.
    return (this.type as Partial<ArrayParamType>).$arrayMode ?? false;
  },
});

Object.defineProperty(Param.prototype, 'raw', {
  configurable: true,
  // A url param carries its own, as a compat router builds it; any other has its type's.
  get(this: Param) {
    return Boolean(this.type.raw);
  },
});

Object.defineProperty(Param.prototype, 'replace', {
  configurable: true,
  get(this: Param) {
    // Uncompleted when built before this module loaded; an array param's empty value is absent too.
    return (
      this._compiled?.replace ??
      getReplace(this.isOptional || this.array, this.squash)
    );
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

/**
 * Core's `trace` singleton: the one tracer of every router that installs one
 * of this entry's location plugins. A router with no location plugin takes it
 * with `router.plugin(tracePlugin, { trace })`; a router that installed
 * `tracePlugin` first keeps the tracer it has.
 *
 * @example
 * ```ts
 * import {
 *   Category,
 *   memoryLocationPlugin,
 *   trace,
 *   UIRouter,
 * } from 'ui-router-runtime/compat';
 *
 * trace.enable(Category.TRANSITION);
 *
 * const router = new UIRouter();
 * router.plugin(memoryLocationPlugin);
 * router.stateRegistry.register({ name: 'home' });
 * await router.stateService.go('home');
 * ```
 */
export const trace: Trace = new Trace();

patch(StateObject.prototype, {
  parameters(this: StateObject, opts?: Parameters<typeof stateParameters>[1]) {
    return stateParameters(this, opts);
  },
  parameter(this: StateObject, id: string, opts?: { inherit?: boolean }) {
    return stateParameter(this, id, opts);
  },
  is(this: StateObject, ref: StateOrName) {
    return this === ref || this.self === ref || this.fqn() === ref;
  },
  fqn(this: StateObject) {
    return this.toString();
  },
  root(this: StateObject): StateObject {
    return this.parent?.root() ?? this;
  },
  $$state(this: StateObject): StateObject {
    // SAFETY: the registry sets it on every declaration it builds a state from.
    return this.self.$$state!();
  },
});

const unset = { value: undefined, writable: true, configurable: true };

// What the runtime itself sets on a state: a declaration's own value under these names stays on `self`.
const BUILT = { resolvables: unset, views: unset, _initNode: unset };

/** Core's prototype chain for a state: its class's members, copied, then its declaration. */
const inheritDeclaration = (state: StateObject): StateObject => {
  // SAFETY: Object.create returns an object.
  const chain = Object.create(state.self, {
    ...Object.getOwnPropertyDescriptors(StateObject.prototype),
    ...BUILT,
  }) as Partial<StateObject>;

  // The declaration's own is enumerable, as core's `for…in` shows it.
  delete chain.$$state;

  // Read through too, as core has no builder for it.
  // SAFETY: the declaration's own `abstract` is the value read once this one is gone.
  delete (state as Partial<StateObject>).abstract;

  Object.setPrototypeOf(state, chain);

  return state;
};

// Core's class default, which its built-in types carry as their own.
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- core compares any two values
const looseEquals = (left: unknown, right: unknown) => left == right;

// Gives each registered type without `equals` a copy that has it, as the shared built-ins are frozen; params built before this follow their type.
const addTypeEquals = (
  types: Record<string, StateParamType>,
  params: readonly Param[],
): void => {
  for (const [name, type] of Object.entries(types)) {
    if (type.equals) continue;

    const complete = { ...type, equals: looseEquals };
    types[name] = complete;

    for (const param of params) {
      if (param.type === type) Object.assign(param, { type: complete });
      // An inline regexp's type: its base type under a pattern of its own. An app's own type object is never changed.
      else if (
        Object.getPrototypeOf(param.type) === type &&
        String(Object.keys(param.type)) === 'pattern'
      )
        Object.assign(param, {
          // SAFETY: the same type over the completed base.
          type: Object.create(
            complete,
            Object.getOwnPropertyDescriptors(param.type),
          ) as StateParamType,
        });
    }
  }
};

// Url params read their function defaults and `replace` lists off the pattern too, so each pattern takes its params' own.
let completesUrlParams = false;

const completeUrlParams = (): void => {
  if (completesUrlParams) return;

  completesUrlParams = true;
  const { prototype } = UrlMatcherFactory;
  const { _config: compilerConfig, _matcher: compileMatcher } = prototype;

  patch(prototype, {
    _config(
      this: UrlMatcherFactory,
      ...[params, config]: Parameters<typeof compilerConfig>
    ) {
      return compilerConfig.call(this, staticParams(params), config);
    },
    _matcher(
      this: UrlMatcherFactory,
      ...args: Parameters<typeof compileMatcher>
    ) {
      const built = compileMatcher.apply(this, args);
      const own = built.parameters();
      const [level] = built._levels;
      const plain = [...level.pathParams, ...level.searchParams];
      const { length } = level.pathParams;
      const compiled = own.map((param) => param._compiled!);

      if (compiled.every((each, index) => each === plain[index])) return built;

      return new UrlMatcher(
        [
          {
            ...level,
            pathParams: compiled.slice(0, length),
            searchParams: compiled.slice(length),
          },
        ],
        own,
      );
    },
  });
};

// What core builds into every router and a location plugin adds here, once per router.
const installCore = (router: UIRouter): void => {
  // First: the url rules compile the states already registered.
  completeUrlParams();

  const { stateRegistry } = router;
  const { rules } = router.plugin(urlRulesPlugin);

  router.plugin(lazyLoadPlugin);
  router.plugin(tracePlugin, { trace });

  const { urlMatcherFactory: factory } = router.plugin(customUrlMatchersPlugin);

  // SAFETY: urlRulesPlugin set it.
  const { config } = router.urlService!;

  // Here, not as the module loads: a compat bundle without a location has no matcher.
  UrlMatcher.prototype.parameter ??= function (id, opts) {
    return (
      this.parameters(opts)
        .reverse()
        .find((param) => param.id === id) ?? null
    );
  };

  rules.urlRuleFactory.compile ??= (pattern) => factory.compile(pattern);

  if (!Object.hasOwn(factory, '_config')) {
    const compilerConfig = factory._config.bind(factory);
    const matcher = factory._matcher.bind(factory);

    factory._config = (...args) => ({
      ...compilerConfig(...args),
      decodeParams: config._decodeParams,
    });
    factory._matcher = (...args) => {
      const built = matcher(...args);
      built.parameters().forEach((each) => markParam(each, each._compiled!));

      return built;
    };

    const { paramFactory } = factory;

    // SAFETY: the implementation under the overloads, which leave out the definition function it throws for.
    const registerType = factory.type.bind(factory) as (
      name: string,
      definition?: ParamTypeDefinition,
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- as below
      definitionFn?: unknown,
    ) => never;

    // Core's class default, for a type registered from here on; `addTypeEquals` covers those before.
    factory.type = (
      name: string,
      definition?: ParamTypeDefinition,
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- passed on for the factory to refuse
      definitionFn?: unknown,
    ) =>
      registerType(
        name,
        definition && { equals: looseEquals, ...definition },
        definitionFn,
      );

    // A path param's build, with core's own default type for a config param.
    paramFactory.fromConfig = (id, type, state) =>
      Object.assign(
        paramFactory.fromPath(
          id,
          type ??
            (unwrapShorthand(state.params?.[id]).type
              ? null
              : factory.type('any')!),
          state,
        ),
        { location: 'config' as const },
      );

    addTypeEquals(
      // The router's own type registry, which `type()` reads too.
      compilerConfig({}).types,
      stateRegistry._states().flatMap(({ params }) => Object.values(params)),
    );
  }

  if (Object.hasOwn(stateRegistry, '_create')) return;

  const create = stateRegistry._create.bind(stateRegistry);

  stateRegistry._create = (...args) => inheritDeclaration(create(...args));

  for (const state of stateRegistry._states()) inheritDeclaration(state);

  const register = stateRegistry.register.bind(stateRegistry);

  // Core's StateObject.create: a marked class registers as an instance of it.
  stateRegistry.register = (declaration: StateDeclaration | StateClass) =>
    register(
      // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's isFunction, as untyped callers pass anything
      typeof declaration === 'function' && declaration.__uiRouterState
        ? new declaration()
        : declaration,
    );

  // A state queued before this, still an instance of the class, once its parent registers.
  stateRegistry._onState({
    registered(state) {
      if (state instanceof StateObject) inheritDeclaration(state);
    },
    deregistered: () => undefined,
  });
};

patch(StateMatcher.prototype, {
  isRelative,
  resolvePath(this: StateMatcher, name: string, base: StateOrName) {
    return resolvePath(this, name, base);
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
  HrefOptions,
  LocationConfig,
  LocationServices,
  ParamsFn,
  Path,
  RawParams,
  RedirectToResult,
  StateDeclaration,
  TargetStateDef,
  TransitionHookFn,
  TransitionOptions,
  TransitionPromise,
  TransitionStateHookFn,
  TreeChanges,
  UIRouterPlugin,
  UrlChangeEvent,
  UrlMatcher,
  UrlMatcherFactory,
  UrlService,
} from './index.ts';

export type { StateOrName } from './state-tree.ts';

export { PathNode } from './path.ts';

/** Core's `defaultTransOpts`, shared by every router: a key a plugin adds is an option each transition then carries. */
export const defaultTransOpts: TransitionOptions = runtimeDefaultTransOpts;

export { TransitionHookPhase, TransitionHookScope } from './hook-registry.ts';

export type { HookRegOptions } from './hook-registry.ts';

export { isString } from './params.ts';

export * as PathUtils from './path-utils.ts';

export {
  anyTrueR,
  assertMap,
  extend,
  identity,
  inArray,
  isArray,
  not,
  pushTo,
  removeFrom,
  tail,
  UIRouterPluginBase,
  uniqR,
} from './plugin-helpers.ts';

export type {
  InstalledLocation,
  LocationPlugin,
  MemoryLocationOptions,
} from './location-memory.ts';

export { onInvalidPlugin } from './on-invalid.ts';

export type { OnInvalidCallback } from './on-invalid.ts';

export { lazyLoadPlugin } from './lazy-load.ts';

export type { LazyLoadResult } from './lazy-load.ts';

export { HashLocationService } from './location-hash.ts';

export type {
  HashLocation,
  HashLocationOptions,
  HashLocationRouter,
  HashLocationServiceClass,
  HashWindow,
} from './location-hash.ts';

export { PushStateLocationService } from './location-push-state.ts';

export type {
  BrowserBaseElement,
  BrowserDocument,
  BrowserHistory,
  BrowserLocation,
  BrowserLocationConfigOptions,
  BrowserLocationRouter,
  BrowserWindow,
  PushStateLocationOptions,
  PushStateLocationServiceClass,
} from './location-push-state.ts';

export {
  isUIRouterNavigateEvent,
  NavigationLocationService,
} from './location-navigation.ts';

export type {
  BrowserNavigateEvent,
  BrowserNavigation,
  BrowserNavigationWindow,
  NavigationLocationFallback,
  NavigationLocationPluginOptions,
  NavigationLocationServiceOptions,
  NavigationTraverseInterceptOptions,
  UIRouterNavigateEvent,
  UIRouterNavigateInfo,
} from './location-navigation.ts';

/** Core's `BrowserLocationConfig`, with core's constructor: the router, unread, then html5 mode. */
export class BrowserLocationConfig extends RuntimeBrowserLocationConfig {
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- core's constructor takes the router and never reads it
  constructor(_router?: unknown, isHtml5 = false) {
    super(isHtml5);
  }
}

/** What compat's location plugins return: they install the url rules and trace too. */
export interface CompatLocation extends InstalledLocation {
  /** The router's url service, with the url rules on it. */
  urlService: UrlServiceWithRules;
  /** The router's tracer, read from `router.trace`: core's `trace` singleton, unless the router has its own. */
  trace: Trace;
}

type Listener = (event?: UrlChangeEvent) => void;

// Services already wrapped, such as a compat fallback the compat navigation plugin installed.
const wrapped = new WeakSet<LocationPlugin['service']>();

// Core's deregAll on dispose: each url change listener is called once, with no event, then dropped.
const withCoreDispose = (
  location: InstalledLocation,
  router: UIRouter,
): CompatLocation => {
  // SAFETY: installCore put the url rules on this router's url service first.
  const plugin = location as CompatLocation;
  const { service } = plugin;

  // Read each time: a tracePlugin installed after the first one's dispose replaces router.trace.
  Object.defineProperty(plugin, 'trace', {
    get: () => router.trace,
    enumerable: true,
    configurable: true,
  });

  if (wrapped.has(service)) return plugin;

  wrapped.add(service);
  const { onChange, dispose } = service;
  const listeners: Listener[] = [];

  service.onChange = (callback) => {
    const off = onChange.call(service, callback);
    // SAFETY: core calls a listener with no event on dispose, and types it to allow that.
    const listener = callback as Listener;
    listeners.push(listener);

    return () => {
      removeFrom(listeners, listener);
      off();
    };
  };

  service.dispose = (owner) => {
    for (const listener of [...listeners]) {
      // oxlint-disable-next-line anti-slop/no-runtime-typeof -- untyped callers can register a non-function, which core skips
      if (typeof listener === 'function') listener();
      removeFrom(listeners, listener);
    }

    dispose.call(service, owner);
  };

  return plugin;
};

/**
 * Core's `memoryLocationPlugin`: the memory location, with `urlRulesPlugin`
 * and `lazyLoadPlugin` installed too. State urls compile, hrefs format,
 * transitions write the url, and future states and `lazyLoad` work, as on
 * core's router. Dispose calls each url change listener once, with no event,
 * as core's does.
 *
 * @example
 * ```ts nocheck
 * router.plugin(memoryLocationPlugin);
 * router.stateService.href('home');
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`, and a bundle that never calls it drops url rules and lazy load.
export function memoryLocationPlugin(
  router: UIRouter,
  options?: MemoryLocationOptions,
): CompatLocation {
  installCore(router);

  return withCoreDispose(runtimeMemoryLocationPlugin(router, options), router);
}

/**
 * Core's `hashLocationPlugin`, with `urlRulesPlugin` and
 * `lazyLoadPlugin` installed too, as {@link memoryLocationPlugin}. Dispose
 * calls each url change listener once, with no event, as core's does.
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function hashLocationPlugin(
  router: UIRouter,
  options?: HashLocationOptions,
): CompatLocation {
  installCore(router);

  return withCoreDispose(runtimeHashLocationPlugin(router, options), router);
}

/**
 * Core's `pushStateLocationPlugin`, with `urlRulesPlugin` and
 * `lazyLoadPlugin` installed too, as {@link memoryLocationPlugin}. Dispose
 * calls each url change listener once, with no event, as core's does.
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function pushStateLocationPlugin(
  router: UIRouter,
  options?: PushStateLocationOptions,
): CompatLocation {
  installCore(router);

  return withCoreDispose(
    runtimePushStateLocationPlugin(router, options),
    router,
  );
}

/**
 * Core 6's `navigationLocationPlugin`, with `urlRulesPlugin` and
 * `lazyLoadPlugin` installed too, as {@link memoryLocationPlugin}. Dispose
 * calls each url change listener once, with no event, as core 6's does.
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function navigationLocationPlugin(
  router: UIRouter,
  options?: NavigationLocationPluginOptions,
): CompatLocation {
  installCore(router);

  return withCoreDispose(
    runtimeNavigationLocationPlugin(router, options),
    router,
  );
}

export {
  defaultResolvePolicy,
  NATIVE_INJECTOR_TOKEN,
  Resolvable,
  ResolveContext,
  resolvePolicies,
  resolvesPlugin,
  services,
} from './resolves.ts';

export type {
  CustomAsyncPolicy,
  IInjectable,
  InjectorLike,
  PolicyAsync,
  PolicyWhen,
  ProviderLike,
  ResolvableLiteral,
  ResolvePolicy,
  ResolvesPlugin,
  ResolvesPluginOptions,
  ResolveTypes,
  Services,
  StateResolve,
  UIInjector,
} from './resolves.ts';

export { isFunction } from './resolve-context.ts';

export { Category, Trace, tracePlugin } from './trace.ts';

export type {
  CategoryName,
  TraceCategory,
  TracePlugin,
  TracePluginOptions,
} from './trace.ts';

export { urlRulesPlugin } from './url-rules.ts';

export type { UrlRuleFactory, UrlRules, UrlRulesPlugin } from './url-rules.ts';

export { ViewService, viewsPlugin } from './views.ts';

export type {
  ActiveUIView,
  BuilderFunction,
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
