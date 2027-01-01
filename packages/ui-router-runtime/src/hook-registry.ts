/**
 * The hook registry half of core's `TransitionService`, with no runtime
 * dependencies: event types and phases, their result and error handlers,
 * `HookMatchCriteria` matching, registration and core's hook order (#2636).
 * The registry is generic over the transition its hooks receive.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- a hook's result and error are core's untyped (`any`) values */

import { Glob } from './glob.ts';
import { removeFrom } from './globals.ts';
import { isPromise, silentRejection } from './promise.ts';
import { Rejection } from './rejection.ts';
import type { StateDeclaration, StateObject } from './state-tree.ts';
import type { TargetState } from './target-state.ts';
import type { Transition } from './transition.ts';

// The phase and scope numbers the pipeline compares. Rolldown inlines them; esbuild doesn't, as this module has imports. Either way the enum objects below, which only the oracle reads, drop out of bundles.
export const CREATE = 0;

export const BEFORE = 1;

export const RUN = 2;

export const SUCCESS = 3;

export const ERROR = 4;

export const STATE = 1;

/** Core's `TransitionHookPhase` enum: names to numbers and numbers back to names. */
export const TransitionHookPhase = {
  /** While the transition is constructed. */
  CREATE: 0,
  /** Before the transition starts. */
  BEFORE: 1,
  /** While the transition runs. */
  RUN: 2,
  /** After the transition succeeds. */
  SUCCESS: 3,
  /** After the transition fails. */
  ERROR: 4,
  /** The name of phase 0. */
  0: 'CREATE',
  /** The name of phase 1. */
  1: 'BEFORE',
  /** The name of phase 2. */
  2: 'RUN',
  /** The name of phase 3. */
  3: 'SUCCESS',
  /** The name of phase 4. */
  4: 'ERROR',
} as const;

export type TransitionHookPhase = 0 | 1 | 2 | 3 | 4;

/** Core's `TransitionHookScope`: a criterion matches the path's last state, or each state. */
export const TransitionHookScope = {
  /** The path's last state, once a transition. */
  TRANSITION: 0,
  /** Each state in the path. */
  STATE: 1,
  /** The name of scope 0. */
  0: 'TRANSITION',
  /** The name of scope 1. */
  1: 'STATE',
} as const;

export type TransitionHookScope = 0 | 1;

export type PathTypeName = 'to' | 'from' | 'exiting' | 'retained' | 'entering';

export interface PathType {
  readonly name: keyof PathTypes;
  readonly scope: TransitionHookScope;
}

/** The tree-change paths by name: core's `PathTypes`. A plugin's own path is an optional member added by augmentation. */
export interface PathTypes {
  to: PathType;
  from: PathType;
  exiting: PathType;
  retained: PathType;
  entering: PathType;
}

/** The transition events by name. */
export interface EventNames {
  onCreate: true;
  onBefore: true;
  onStart: true;
  onExit: true;
  onRetain: true;
  onEnter: true;
  onFinish: true;
  onSuccess: true;
  onError: true;
}

/** An event's name; `./compat` widens it to any string, as core's. */
export type HookEventName = keyof EventNames & string;

const PATH_NAMES: readonly PathTypeName[] = [
  'to',
  'from',
  'exiting',
  'retained',
  'entering',
];

/** Core's paths, `to` and `from` transition-scoped; each service copies them. */
// SAFETY: one entry per PathTypeName.
const PATH_TYPES = Object.fromEntries(
  PATH_NAMES.map((name, index) => [
    name,
    { name, scope: index > 1 ? STATE : 0 },
  ]),
) as Record<PathTypeName, PathType>;

/** What a hook returns: `false` aborts, a target redirects; a promise of either waits. */
export type HookResult =
  | boolean
  | TargetState
  | void
  | Promise<boolean | TargetState | void>;

/** The slice of a running hook its event's handlers call: core's `TransitionHook`. */
export interface HookInvocation {
  handleHookResult(result: unknown): Promise<unknown> | undefined;
  logError(error: unknown): void;
}

/** Turns a hook's return value into the hook chain's step. */
export type ResultHandler = (result: unknown) => Promise<unknown> | undefined;

/** Turns a hook's throw or rejection into the hook chain's step. */
export type ErrorHandler = (error: unknown) => Promise<unknown> | undefined;

export type GetResultHandler = (hook: HookInvocation) => ResultHandler;

export type GetErrorHandler = (hook: HookInvocation) => ErrorHandler;

/** Core's `TransitionHook.HANDLE_RESULT`: `false` aborts, a target redirects. */
export const HANDLE_RESULT: GetResultHandler = (hook) => (result) =>
  hook.handleHookResult(result);

/** Core's `LOG_REJECTED_RESULT`: logs a rejected promise and ignores any other result. */
export const LOG_REJECTED_RESULT: GetResultHandler = (hook) => (result) => {
  if (isPromise(result))
    result.then(undefined, (error: unknown) =>
      hook.logError(Rejection.normalize(error)),
    );

  return undefined;
};

/** Core's `LOG_ERROR`: hands the error to the default error handler. */
export const LOG_ERROR: GetErrorHandler = (hook) => (error) => {
  hook.logError(error);

  return undefined;
};

/** Core's `REJECT_ERROR`: the chain rejects with the error. */
export const REJECT_ERROR: GetErrorHandler = () => (error) =>
  silentRejection(error);

/** Core's `THROW_ERROR`: the error propagates synchronously. */
export const THROW_ERROR: GetErrorHandler = () => (error) => {
  throw error;
};

/** A kind of hook: core's `TransitionEventType`. */
export interface TransitionEventType {
  readonly name: HookEventName;
  readonly hookPhase: TransitionHookPhase;
  /** The order within the phase. */
  readonly hookOrder: number;
  /** The path whose matched states a hook runs once each for. */
  readonly criteriaMatchPath: PathType;
  /** Deepest state first: exit hooks. */
  readonly reverseSort: boolean;
  /** Its result is not awaited: a promise is only checked for rejection. */
  readonly synchronous: boolean;
  readonly getResultHandler: GetResultHandler;
  readonly getErrorHandler: GetErrorHandler;
}

// A logged event's result is only checked for rejection, and its errors go to `logged`.
const event = (
  name: HookEventName,
  hookPhase: TransitionHookPhase,
  hookOrder = 0,
  path: PathTypeName = 'to',
  logged?: GetErrorHandler,
): TransitionEventType => ({
  name,
  hookPhase,
  hookOrder,
  criteriaMatchPath: PATH_TYPES[path],
  reverseSort: name === 'onExit',
  synchronous: Boolean(logged),
  getResultHandler: logged ? LOG_REJECTED_RESULT : HANDLE_RESULT,
  getErrorHandler: logged ?? REJECT_ERROR,
});

// Core's _defineCoreEvents, by phase and then order within it; each service copies the list.
const EVENT_TYPES: readonly TransitionEventType[] = [
  event('onCreate', CREATE, 0, 'to', THROW_ERROR),
  event('onBefore', BEFORE),
  event('onStart', RUN),
  event('onExit', RUN, 100, 'exiting'),
  event('onRetain', RUN, 200, 'retained'),
  event('onEnter', RUN, 300, 'entering'),
  event('onFinish', RUN, 400),
  event('onSuccess', SUCCESS, 0, 'to', LOG_ERROR),
  event('onError', ERROR, 0, 'to', LOG_ERROR),
];

/** A transition hook: called with the transition, it may cancel, redirect or delay it. */
export type TransitionHookFn<T = Transition> = (transition: T) => HookResult;

/** A state-scoped hook, called with the transition and the state's declaration. */
export type TransitionStateHookFn<T = Transition> = (
  transition: T,
  state: StateDeclaration,
) => HookResult;

/** Called with the registered state, as core's, and the transition. */
export type HookCriterionFn<T = Transition> = (
  state: StateObject,
  transition: T,
) => boolean;

/**
 * `true` matches any path, empty ones included; a glob or list of globs
 * matches by state name; a function by its truthy result.
 */
export type HookMatchCriterion<T = Transition> =
  | string
  | readonly string[]
  | boolean
  | HookCriterionFn<T>;

/** Which transitions a hook runs for: a criterion per tree-change path, all of which must match. */
export type HookMatchCriteria<T = Transition> = {
  [K in keyof PathTypes]?: HookMatchCriterion<T>;
};

/** Core's `HookRegOptions`: how a hook is registered. */
export interface HookRegOptions {
  /** Higher runs first among hooks on the same state; default 0. */
  priority?: number;
  /** The callback's `this`. */
  bind?: unknown;
  /** Deregisters the hook after this many invocations. */
  invokeLimit?: number;
}

/** A state in a tree-change path; R2b's `PathNode` satisfies it. */
export interface HookNode {
  readonly state: StateObject;
}

/** A transition's paths: core's `TreeChanges`. */
export type TreeChanges<N extends HookNode = HookNode> = {
  readonly [K in keyof PathTypes]: readonly N[];
};

/** The nodes each path's criterion matched; every path has some when a hook matches. */
export type MatchingNodes<N extends HookNode = HookNode> = {
  [K in keyof PathTypes]: readonly N[] | null;
};

/** Core's `matchState`: whether a state meets one criterion. A missing one, which core throws for, matches nothing. */
export const matchState = <T>(
  state: StateObject,
  criterion: HookMatchCriterion<T> = false,
  transition?: T,
): boolean => {
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's union: a function, globs or a boolean
  if (typeof criterion === 'function')
    // SAFETY: a criteria function runs only where a transition is at hand, as core's.
    // oxlint-disable-next-line typescript/no-unnecessary-type-conversion -- core coerces a criterion's truthy result
    return Boolean(criterion(state, transition as T));

  // SAFETY: as core, any other value is read by its live `length`; one without a length, such as a boolean, lists no globs.
  const globs = (
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- as above
    typeof criterion === 'string' ? [criterion] : criterion
  ) as readonly string[];

  // Not `some`, which an array-like lacks and which skips the holes core throws for.
  for (let index = 0; index < globs.length; index++)
    if (new Glob(globs[index]).matches(state.name)) return true;

  return false;
};

export type HookFn<T = unknown> =
  | TransitionHookFn<T>
  | TransitionStateHookFn<T>;

/** A registered hook: core's `RegisteredHook`. */
export class RegisteredHook<T = unknown> {
  readonly eventType: TransitionEventType;
  callback: HookFn<T>;
  readonly matchCriteria: HookMatchCriteria<T>;
  readonly priority: number;
  readonly bind: unknown;
  readonly invokeLimit: number | undefined;
  invokeCount = 0;
  /** Set once the hook is deregistered; R2b skips it if it is still queued. */
  _deregistered = false;
  readonly #registry: TransitionHookRegistry<T>;

  constructor(
    registry: TransitionHookRegistry<T>,
    eventType: TransitionEventType,
    callback: HookFn<T>,
    matchCriteria: HookMatchCriteria<T>,
    options: HookRegOptions = {},
  ) {
    this.#registry = registry;
    this.eventType = eventType;
    this.callback = callback;
    // Nullish criteria, which the type rules out, match everything, as core's.
    this.matchCriteria = matchCriteria ?? {};
    this.priority = options.priority || 0;
    this.bind = options.bind || null;
    this.invokeLimit = options.invokeLimit;
  }

  /**
   * The nodes each criterion matched, or null unless every one matched. A
   * transition-scoped path matches its last state; a state-scoped one, each.
   */
  matches<N extends HookNode>(
    treeChanges: TreeChanges<N>,
    transition?: T,
  ): MatchingNodes<N> | null {
    // SAFETY: the loop below sets every path.
    const matches = {} as MatchingNodes<N>;
    let all = true;
    const { paths } = this.#registry._types;
    let name: keyof PathTypes;

    for (name in paths) {
      // A plugin's path is missing until its onCreate hook sets it.
      const path = treeChanges[name] ?? [];
      const nodes = paths[name]!.scope === STATE ? path : path.slice(-1);

      // Omitted criteria default to `true`, which matches even an empty path.
      const criterion = Object.hasOwn(this.matchCriteria, name)
        ? this.matchCriteria[name]
        : true;

      const matching =
        criterion === true
          ? nodes
          : nodes.filter(({ state }) =>
              matchState(state, criterion, transition),
            );

      // Every criterion runs, as core's, even after one fails.
      matches[name] =
        criterion === true || matching.length > 0 ? matching : null;
      all &&= matches[name] !== null;
    }

    return all ? matches : null;
  }

  deregister(): void {
    removeFrom(this.#registry.getHooks(this.eventType.name), this);
    this._deregistered = true;
  }
}

/** A registration method: the hook's deregister function back. */
export type HookRegistration<T, F> = (
  criteria: HookMatchCriteria<T>,
  callback: F,
  options?: HookRegOptions,
) => () => void;

/** Anything with core's `getHooks`: a service's registry, or a transition's own. */
export interface HookSource<T = unknown> {
  getHooks(name: HookEventName): readonly RegisteredHook<T>[];
}

/** A hook and a node it runs for. */
export interface HookTuple<N extends HookNode = HookNode, T = unknown> {
  readonly hook: RegisteredHook<T>;
  readonly node: N;
}

/**
 * The hooks one event runs for a tree change, as core's `HookBuilder`: each
 * source's matching hooks in order (a transition's own, then the service's),
 * once per matched node, sorted by node depth (deepest first for a
 * `reverseSort` event) and then by priority. The sort is stable, so ties keep
 * source and registration order. Each hook's criteria run once, where core
 * runs them again for the hooks that matched.
 */
export const matchingHooks = <N extends HookNode, T = unknown>(
  sources: readonly HookSource<T>[],
  eventType: TransitionEventType,
  treeChanges: TreeChanges<N>,
  transition?: T,
): HookTuple<N, T>[] => {
  const tuples: HookTuple<N, T>[] = [];

  for (const source of sources) {
    // Snapshot first, as core does: a criterion may register or deregister hooks.
    for (const hook of [...source.getHooks(eventType.name)]) {
      const matches = hook.matches(treeChanges, transition);

      if (!matches) continue;

      for (const node of matches[eventType.criteriaMatchPath.name]!)
        tuples.push({ hook, node });
    }
  }

  const factor = eventType.reverseSort ? -1 : 1;

  return tuples.sort(
    (left, right) =>
      (left.node.state.path.length - right.node.state.path.length) * factor ||
      right.hook.priority - left.hook.priority,
  );
};

/** The lookups core's `TransitionService._pluginapi` exposes; `./compat` adds the methods that define paths and events. */
export interface HookPluginApi<T = unknown> {
  /** The router's tree-change paths by name: the live object, as core's. */
  _getPathTypes(): PathTypes;
  /** The event types of one phase, or all of them, by phase and then order within it. */
  _getEvents(phase?: number): TransitionEventType[];
  getHooks(name: HookEventName): RegisteredHook<T>[];
}

/** The tree-change paths and event types of one router. */
export interface HookTypes {
  readonly paths: PathTypes;
  /** By phase, then order within it. */
  readonly events: TransitionEventType[];
}

/**
 * Registration for every event but a CREATE one, each method returning the
 * hook's deregister function: core's `makeEvent` on a `Transition`.
 */
export class TransitionHookRegistry<T = unknown> implements HookSource<T> {
  readonly #hooks = new Map<HookEventName, RegisteredHook<T>[]>();
  /** @internal The router's own paths and events, shared with its transitions. */
  readonly _types: HookTypes;

  // Bound per instance, as core's makeEvent: `const { onStart } = trans` works.
  /** Registers a hook that runs before the transition starts. */
  declare readonly onBefore: HookRegistration<T, TransitionHookFn<T>>;
  /** Registers a hook that runs as the transition starts. */
  declare readonly onStart: HookRegistration<T, TransitionHookFn<T>>;
  /** Registers a hook that runs for each state being exited. */
  declare readonly onExit: HookRegistration<T, TransitionStateHookFn<T>>;
  /** Registers a hook that runs for each state being retained. */
  declare readonly onRetain: HookRegistration<T, TransitionStateHookFn<T>>;
  /** Registers a hook that runs for each state being entered. */
  declare readonly onEnter: HookRegistration<T, TransitionStateHookFn<T>>;
  /** Registers a hook that runs once every state hook has run. */
  declare readonly onFinish: HookRegistration<T, TransitionHookFn<T>>;
  /** Registers a hook that runs after the transition succeeds. */
  declare readonly onSuccess: HookRegistration<T, TransitionHookFn<T>>;
  /** Registers a hook that runs after the transition fails. */
  declare readonly onError: HookRegistration<T, TransitionHookFn<T>>;

  constructor(types: HookTypes) {
    this._types = types;

    // CREATE, which is 0, belongs to the service alone.
    for (const type of types.events) if (type.hookPhase) this._makeEvent(type);
  }

  /** @internal Core's `makeEvent`: the event's hook list and registration method. */
  _makeEvent(type: TransitionEventType): void {
    const hooks: RegisteredHook<T>[] = [];

    this.#hooks.set(type.name, hooks);
    Object.assign(this, {
      [type.name]: (
        criteria: HookMatchCriteria<T>,
        callback: HookFn<T>,
        options?: HookRegOptions,
      ) => {
        const hook = new RegisteredHook<T>(
          this,
          type,
          callback,
          criteria,
          options,
        );

        hooks.push(hook);

        return () => hook.deregister();
      },
    });
  }

  /** The event's registered hooks in registration order: the live list, as core's. */
  getHooks(name: HookEventName): RegisteredHook<T>[] {
    return this.#hooks.get(name)!;
  }

  /** @internal Every registered hook, event by event. */
  protected _allHooks(): RegisteredHook<T>[] {
    return [...this.#hooks.values()].flat();
  }

  /** @internal Deregisters every hook but the kept ones. */
  protected _deregisterAll(kept: ReadonlySet<RegisteredHook<T>>): void {
    for (const hook of this._allHooks()) if (!kept.has(hook)) hook.deregister();
  }
}

/**
 * Core's `IHookRegistry` on the `TransitionService`: a transition's
 * registration methods, plus `onCreate`, the plugin lookups and `dispose`.
 */
export class HookRegistry<T = unknown> extends TransitionHookRegistry<T> {
  /** @internal Runs while a transition is constructed; plugins only. */
  declare readonly onCreate: HookRegistration<T, TransitionHookFn<T>>;

  constructor() {
    super({ paths: { ...PATH_TYPES }, events: [...EVENT_TYPES] });
    this._makeEvent(EVENT_TYPES[0]);
  }

  /** The plugin-facing lookups core's `_pluginapi` exposes: one object per router. */
  // SAFETY: ./compat, which types the other methods, adds them.
  readonly _pluginapi = {
    _getPathTypes: () => this._types.paths,
    _getEvents: (phase) =>
      this._types.events.filter(
        (type) => phase === undefined || type.hookPhase === phase,
      ),
    getHooks: (name) => this.getHooks(name),
  } as HookPluginApi<T>;

  /** Deregisters every hook. */
  dispose(): void {
    this._deregisterAll(new Set());
  }
}
