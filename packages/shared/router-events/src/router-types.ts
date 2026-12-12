/**
 * Structural router interfaces shared by `@repo/router-events`, `ui-router-devtools`,
 * and `ui-router-otel` so they accept both `@uirouter/core` and `ui-router-runtime`
 * without importing either core's types.
 *
 * @module
 */

/** Untyped parameter bag shared by `@uirouter/core` and `ui-router-runtime`. */
export interface RouterParams {
  // oxlint-disable-next-line typescript/no-explicit-any, anti-slop/no-unsafe-dictionary-type -- core and runtime both type RawParams values as any
  [key: string]: any;
}

/** Minimal rejection surface shared by `@uirouter/core` and `ui-router-runtime`. */
export interface RouterRejection {
  readonly $id: number;
  readonly type: 2 | 3 | 4 | 5 | 6;
  readonly message?: string;
  readonly detail?: unknown;
  readonly redirected?: boolean;
  toString(): string;
}

/** Minimal param surface read when describing states or validating invalid transitions. */
export interface RouterParam {
  readonly id: string;
  readonly type: { readonly name: string };
  readonly isOptional: boolean;
  readonly dynamic: boolean;
  readonly array?: boolean;
  readonly inherit: boolean;
  readonly squash?: boolean | string;
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- param values are untyped across both cores
  validates(value: unknown): boolean;
}

/** Minimal target-state surface shared by `@uirouter/core` and `ui-router-runtime`. */
export interface RouterTargetState {
  name(): string;
  params(): RouterParams;
  $state(): RouterStateObject | undefined;
}

/** Hook deregistration handle returned by both `@uirouter/core` (`Function`) and `ui-router-runtime` (`() => void`). */
// oxlint-disable-next-line typescript/no-unsafe-function-type -- core types hook deregistration as Function
export type RouterDeregisterFn = Function;

/** One entry in an array-form state `resolve` declaration. */
export type RouterResolveEntry =
  | { readonly token: unknown }
  | { readonly provide: unknown };

/** Minimal state declaration surface read by event observers and plugins. */
export interface RouterStateDeclaration {
  readonly name?: string;
  readonly parent?: string | RouterStateDeclaration;
  readonly url?: string | null;
  readonly abstract?: boolean;
  readonly resolve?:
    | readonly RouterResolveEntry[]
    // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- object-form state resolves map arbitrary token names to injectable factories
    | Readonly<Record<string, unknown>>;
  readonly redirectTo?:
    | string
    | RouterTargetState
    | { readonly state?: string | RouterStateDeclaration }
    // oxlint-disable-next-line anti-slop/no-unknown-returns -- redirectTo functions return core's RedirectToResult or a Promise of one
    | ((...args: never[]) => unknown)
    | void;
}

/** Minimal registered state object surface read by event observers and OTel lazy-load tracing. */
export interface RouterStateObject {
  readonly name: string;
  parameters(opts?: { inherit?: boolean }): readonly RouterParam[];
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- core's lazyLoad returns Promise<LazyLoadResult>
  lazyLoad?: (...args: never[]) => unknown;
}

/** Minimal resolvable surface wrapped by opt-in resolve timing and OTel resolve spans. */
export interface RouterResolvable {
  readonly token: unknown;
  readonly resolved: boolean;
  readonly promise?: unknown;
  // oxlint-disable-next-line typescript/no-unsafe-function-type -- core types Resolvable.resolveFn as Function
  resolveFn?: Function;
}

/** Minimal path-node surface read from `Transition.treeChanges()`. */
export interface RouterPathNode {
  readonly state: RouterStateObject;
  readonly resolvables?: readonly RouterResolvable[];
}

/** Minimal tree-changes surface read from `Transition.treeChanges()`. */
export interface RouterTreeChanges {
  readonly from: readonly RouterPathNode[];
  readonly to: readonly RouterPathNode[];
  readonly retained: readonly RouterPathNode[];
  readonly exiting: readonly RouterPathNode[];
  readonly entering: readonly RouterPathNode[];
}

/** Minimal transition-options surface read from `Transition.options()`. */
export interface RouterTransitionOptions {
  readonly location?: boolean | 'replace';
  readonly reload?: boolean | string | { readonly name?: string };
  readonly inherit?: boolean;
  readonly supercede?: boolean;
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

/** Minimal registered hook surface read by `activateHookSpans`. */
export interface RouterRegisteredHook {
  // oxlint-disable-next-line typescript/no-unsafe-function-type -- hook callbacks vary across transition and state hooks
  readonly callback: Function;
  readonly priority: number;
  readonly bind?: unknown;
}

/** Minimal transition surface read by event observers and OTel instrumentation. */
export interface RouterTransition {
  readonly $id: number;
  readonly promise: Promise<unknown>;
  from(): RouterStateDeclaration;
  to(): RouterStateDeclaration;
  $to(): RouterStateObject;
  params(pathname?: 'to' | 'from'): RouterParams;
  options(): RouterTransitionOptions;
  dynamic(): boolean;
  error(): RouterRejection | undefined;
  redirectedFrom(): RouterTransition | null | undefined;
  treeChanges(): RouterTreeChanges;
  treeChanges(pathname: keyof RouterTreeChanges): readonly RouterPathNode[];
  getHooks?(name: RouterHookEventName): readonly RouterRegisteredHook[];
}

/** Minimal hook match criteria passed when registering observer hooks. */
// Type alias (not interface) so it satisfies core's `[key: string]: HookMatchCriterion` index signature.
export type RouterHookMatchCriteria = {
  readonly to?: boolean | ((state?: RouterStateObject) => boolean);
  readonly from?: boolean | ((state?: RouterStateObject) => boolean);
  readonly exiting?: boolean | ((state?: RouterStateObject) => boolean);
  readonly retained?: boolean | ((state?: RouterStateObject) => boolean);
  readonly entering?: boolean | ((state?: RouterStateObject) => boolean);
};

/** Minimal hook registration options passed when registering observer hooks. */
export interface RouterHookRegOptions {
  readonly priority?: number;
}

/** Transition-scoped observer hook callback. */
export type RouterTransitionHookFn = (transition: RouterTransition) => void;

/** State-scoped observer hook callback. */
export type RouterStateHookFn = (
  transition: RouterTransition,
  state?: RouterStateDeclaration,
) => void;

/** Minimal view-config surface read by `observeViews`. */
export interface RouterViewConfig {
  readonly viewDecl: {
    readonly $context?: { readonly name?: string };
    readonly $name?: string;
    readonly $uiViewName?: string;
    readonly $uiViewContextAnchor?: string;
    readonly component?: unknown;
  };
}

/** Minimal active `ui-view` surface read by `observeViews`. */
export interface RouterActiveUIView {
  readonly id: number;
  readonly name: string;
  readonly fqn: string;
  readonly $type: string;
  readonly creationContext: { readonly name?: string };
  readonly config?: RouterViewConfig;
}

/** Minimal view-sync pairing tuple passed by `viewService._pluginapi._onSync`. */
export interface RouterViewTuple {
  readonly uiView?: RouterActiveUIView;
  readonly viewConfig: RouterViewConfig;
}

/** Minimal view-service plugin API surface read by `observeViews`. */
export interface RouterViewPluginApi {
  _activeViewConfigs(): readonly RouterViewConfig[];
  _registeredUIViews(): readonly RouterActiveUIView[];
  _onSync(
    listener: (tuples: readonly RouterViewTuple[]) => void,
  ): RouterDeregisterFn;
}

/** Minimal transition-service surface read by event observers and OTel instrumentation. */
export interface ObservableTransitionService {
  onBefore(
    criteria: RouterHookMatchCriteria,
    callback: RouterTransitionHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  onStart(
    criteria: RouterHookMatchCriteria,
    callback: RouterTransitionHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  onExit(
    criteria: RouterHookMatchCriteria,
    callback: RouterStateHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  onRetain(
    criteria: RouterHookMatchCriteria,
    callback: RouterStateHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  onEnter(
    criteria: RouterHookMatchCriteria,
    callback: RouterStateHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  onFinish(
    criteria: RouterHookMatchCriteria,
    callback: RouterTransitionHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  onSuccess(
    criteria: RouterHookMatchCriteria,
    callback: RouterTransitionHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  onError(
    criteria: RouterHookMatchCriteria,
    callback: RouterTransitionHookFn,
    options?: RouterHookRegOptions,
  ): RouterDeregisterFn;
  getHooks?(name: RouterHookEventName): readonly RouterRegisteredHook[];
}

/** Minimal plugin surface compatible with both `@uirouter/core` and `ui-router-runtime`. */
export interface ObservableRouterPlugin {
  name: string;
  dispose(router?: ObservableRouter): void;
}

/** Minimal router surface accepted by `observe()`, `record()`, `DevtoolsPlugin`, and `OtelPlugin`. */
export interface ObservableRouter {
  readonly globals: {
    readonly current: RouterStateDeclaration;
    readonly params: RouterParams;
  };
  readonly stateRegistry: {
    get(): readonly RouterStateDeclaration[];
    onStatesChanged(listener: () => void): RouterDeregisterFn;
  };
  readonly stateService: {
    target(identifier: string): RouterTargetState;
    onInvalid?(
      callback: (to?: RouterTargetState, from?: RouterTargetState) => void,
    ): RouterDeregisterFn;
    go(to: string): Promise<{ readonly name?: string }>;
  };
  readonly transitionService: ObservableTransitionService;
  readonly urlService?: {
    readonly config?: {
      baseHref(): string;
      hashPrefix(): string;
      html5Mode(): boolean;
      strictMode(): boolean;
      caseInsensitive(): boolean;
    };
  };
  readonly viewService?: {
    readonly _pluginapi?: RouterViewPluginApi;
  };
  getPlugin(): readonly { readonly name: string }[];
}
