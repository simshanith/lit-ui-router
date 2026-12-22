/**
 * The router surface `@repo/router-events`, `ui-router-devtools` and
 * `ui-router-otel` observe, built on `@repo/router-types` so it accepts both
 * `@uirouter/core` and `ui-router-runtime` without importing either core's
 * types.
 *
 * @module
 */
import type {
  RouterDeregisterFn,
  RouterParam,
  RouterParams,
  RouterStateDeclaration,
  RouterStateObject,
  RouterTransition,
} from '@repo/router-types';

/** One entry in an array-form state `resolve` declaration. */
export type RouterResolveEntry =
  | { readonly token: unknown }
  | { readonly provide: unknown };

/** A state declaration as the observers read it: {@link RouterStateDeclaration} plus its parent, url, resolves and redirect. */
export interface ObservedStateDeclaration extends RouterStateDeclaration {
  /** The parent state's name or declaration. */
  readonly parent?: string | ObservedStateDeclaration;
  /** The state's url fragment. */
  readonly url?: string | null;
  /** The state's resolves, in array or object form. */
  readonly resolve?:
    | readonly RouterResolveEntry[]
    // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- object-form state resolves map arbitrary token names to injectable factories
    | Readonly<Record<string, unknown>>;
  /** Where the state redirects to: a name, a target, a target literal or a function. */
  readonly redirectTo?:
    | string
    | RouterTargetState
    | { readonly state?: string | ObservedStateDeclaration }
    // oxlint-disable-next-line anti-slop/no-unknown-returns -- redirectTo functions return core's RedirectToResult or a Promise of one
    | ((...args: never[]) => unknown)
    | void;
}

/** A target state: the members both cores' `TargetState` share. */
export interface RouterTargetState {
  /** The target state's name. */
  name(): string;
  /** The target's param values. */
  params(): RouterParams;
  /** The registered state the target names, if any. */
  $state(): RouterStateObject | undefined;
}

/** A resolvable that opt-in resolve timing and OTel resolve spans wrap. */
export interface RouterResolvable {
  /** The resolve's token. */
  readonly token: unknown;
  /** Whether the resolve has settled. */
  readonly resolved: boolean;
  /** The resolve's promise, once it starts. */
  readonly promise?: unknown;
  /** The function that produces the resolved value. */
  // oxlint-disable-next-line typescript/no-unsafe-function-type -- core types Resolvable.resolveFn as Function
  resolveFn?: Function;
}

/** A node in a transition's path. */
export interface RouterPathNode {
  /** The node's state. */
  readonly state: RouterStateObject;
  /** The state's own params. */
  readonly paramSchema: readonly RouterParam[];
  /** The values of the state's own params on this path. */
  readonly paramValues: RouterParams;
  /** The state's resolvables; core only. */
  readonly resolvables?: readonly RouterResolvable[];
}

/** A transition's paths, as `Transition.treeChanges()` returns them. */
export interface RouterTreeChanges {
  /** The path the transition leaves. */
  readonly from: readonly RouterPathNode[];
  /** The path the transition enters. */
  readonly to: readonly RouterPathNode[];
  /** The nodes both paths keep. */
  readonly retained: readonly RouterPathNode[];
  /** The nodes the transition exits. */
  readonly exiting: readonly RouterPathNode[];
  /** The nodes the transition enters. */
  readonly entering: readonly RouterPathNode[];
}

/** The transition options the observers read. */
export interface RouterTransitionOptions {
  /** Whether and how the transition updates the url. */
  readonly location?: boolean | 'replace';
  /** Which states the transition reloads. */
  readonly reload?: boolean | string | { readonly name?: string };
  /** Whether the transition inherits current param values. */
  readonly inherit?: boolean;
  /** Whether the transition may supersede a running one. */
  readonly supercede?: boolean;
  /** What started the transition. */
  readonly source?: 'sref' | 'url' | 'redirect' | 'otherwise' | 'unknown';
}

/** Transition hook event names observed by `@repo/router-events` and `ui-router-otel`. */
export type RouterHookEventName =
  | 'onBefore'
  | 'onStart'
  | 'onExit'
  | 'onRetain'
  | 'onEnter'
  | 'onFinish'
  | 'onSuccess'
  | 'onError';

/** A registered hook, as `activateHookSpans` reads it. */
export interface RouterRegisteredHook {
  /** The hook's callback. */
  // oxlint-disable-next-line typescript/no-unsafe-function-type -- hook callbacks vary across transition and state hooks
  readonly callback: Function;
  /** The hook's priority. */
  readonly priority: number;
  /** The `this` the callback runs with. */
  readonly bind?: unknown;
}

/** A transition as the observers read it: {@link RouterTransition} plus its paths and options. */
export interface ObservedTransition extends RouterTransition {
  /** The registered state the transition enters. */
  $to(): RouterStateObject;
  /** The transition's options. */
  options(): RouterTransitionOptions;
  /** The transition this one redirected from. */
  redirectedFrom(): ObservedTransition | null | undefined;
  /** The transition's paths. */
  treeChanges(): RouterTreeChanges;
  /** One of the transition's paths. */
  treeChanges(pathname: keyof RouterTreeChanges): readonly RouterPathNode[];
  /** The hooks registered for an event on this transition; core only. */
  getHooks?(name: RouterHookEventName): readonly RouterRegisteredHook[];
}

/** Hook match criteria passed when registering observer hooks. */
// Type alias (not interface) so it satisfies core's `[key: string]: HookMatchCriterion` index signature.
export type RouterHookMatchCriteria = {
  readonly to?: boolean | ((state?: RouterStateObject) => boolean);
  readonly from?: boolean | ((state?: RouterStateObject) => boolean);
  readonly exiting?: boolean | ((state?: RouterStateObject) => boolean);
  readonly retained?: boolean | ((state?: RouterStateObject) => boolean);
  readonly entering?: boolean | ((state?: RouterStateObject) => boolean);
};

/** Hook registration options passed when registering observer hooks. */
export interface RouterHookRegOptions {
  /** The hook's priority. */
  readonly priority?: number;
}

/** Transition-scoped observer hook callback. */
export type RouterTransitionHookFn = (transition: ObservedTransition) => void;

/** State-scoped observer hook callback. */
export type RouterStateHookFn = (
  transition: ObservedTransition,
  state?: ObservedStateDeclaration,
) => void;

/** A view config, as `observeViews` reads it. */
export interface RouterViewConfig {
  /** The view's declaration. */
  readonly viewDecl: {
    readonly $context?: { readonly name?: string };
    readonly $name?: string;
    readonly $uiViewName?: string;
    readonly $uiViewContextAnchor?: string;
    readonly component?: unknown;
  };
}

/** An active `ui-view`, as `observeViews` reads it. */
export interface RouterActiveUIView {
  /** The view's id. */
  readonly id: number;
  /** The view's name. */
  readonly name: string;
  /** The view's fully qualified name. */
  readonly fqn: string;
  /** The view's type. */
  readonly $type: string;
  /** The state context the view was created in. */
  readonly creationContext: { readonly name?: string };
  /** The view config the view renders. */
  readonly config?: RouterViewConfig;
}

/** A view-sync pairing, as `viewService._pluginapi._onSync` passes it. */
export interface RouterViewTuple {
  /** The `ui-view`, when one is paired. */
  readonly uiView?: RouterActiveUIView | undefined;
  /** The view config; core passes none for a `ui-view` that nothing fills. */
  readonly viewConfig: RouterViewConfig | undefined;
}

/** The view-service plugin API `observeViews` reads. */
export interface RouterViewPluginApi {
  /** The active view configs. */
  _activeViewConfigs(): readonly RouterViewConfig[];
  /** The registered `ui-view`s. */
  _registeredUIViews(): readonly RouterActiveUIView[];
  /** Calls the listener after each view sync. */
  _onSync(
    listener: (tuples: readonly RouterViewTuple[]) => void,
  ): RouterDeregisterFn;
}

/** The transition-service surface the observers register hooks on. */
export interface ObservableTransitionService {
  /** Registers a hook that runs before the transition starts. */
  onBefore(
    criteria: RouterHookMatchCriteria,
    callback: RouterTransitionHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  /** Registers a hook that runs when the transition starts. */
  onStart(
    criteria: RouterHookMatchCriteria,
    callback: RouterTransitionHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  /** Registers a hook that runs as each state exits. */
  onExit(
    criteria: RouterHookMatchCriteria,
    callback: RouterStateHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  /** Registers a hook that runs for each retained state. */
  onRetain(
    criteria: RouterHookMatchCriteria,
    callback: RouterStateHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  /** Registers a hook that runs as each state enters. */
  onEnter(
    criteria: RouterHookMatchCriteria,
    callback: RouterStateHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  /** Registers a hook that runs before the transition finishes. */
  onFinish(
    criteria: RouterHookMatchCriteria,
    callback: RouterTransitionHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  /** Registers a hook that runs after the transition succeeds. */
  onSuccess(
    criteria: RouterHookMatchCriteria,
    callback: RouterTransitionHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  /** Registers a hook that runs after the transition fails. */
  onError(
    criteria: RouterHookMatchCriteria,
    callback: RouterTransitionHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  /** The hooks registered for an event; core only. */
  getHooks?(name: RouterHookEventName): readonly RouterRegisteredHook[];
}

/** A router plugin, as both cores' `UIRouterPlugin` declare it. */
export interface ObservableRouterPlugin {
  /** The plugin's name. */
  name: string;
  /** Removes the plugin's hooks; the router calls it when it disposes. */
  dispose(router?: ObservableRouter): void;
}

/** The router surface `observe()`, `record()`, `DevtoolsPlugin` and `OtelPlugin` accept. */
export interface ObservableRouter {
  /** The router's current state and params. */
  readonly globals: {
    readonly current: ObservedStateDeclaration;
    readonly params: RouterParams;
  };
  /** The router's state registry. */
  readonly stateRegistry: {
    get(): readonly ObservedStateDeclaration[];
    onStatesChanged(listener: () => void): RouterDeregisterFn;
  };
  /** The router's state service. */
  readonly stateService: {
    target(identifier: string): RouterTargetState;
    onInvalid?(
      callback: (to?: RouterTargetState, from?: RouterTargetState) => void,
    ): RouterDeregisterFn;
    go(to: string): Promise<{ readonly name?: string }>;
  };
  /** The router's transition service. */
  readonly transitionService: ObservableTransitionService;
  /** The router's url service; absent on a headless router. */
  readonly urlService?: {
    readonly config?: {
      baseHref(): string;
      hashPrefix(): string;
      html5Mode(): boolean;
      strictMode(): boolean;
      caseInsensitive(): boolean;
    };
  };
  /** The router's view service; absent on a headless router. */
  readonly viewService?: {
    readonly _pluginapi?: RouterViewPluginApi;
  };
  /** The router's installed plugins. */
  getPlugin(): readonly { readonly name: string }[];
}
