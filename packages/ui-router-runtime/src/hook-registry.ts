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
import { isPromise, silentRejection } from './promise.ts';
import { Rejection } from './rejection.ts';
import type { StateDeclaration, StateObject } from './state-tree.ts';
import type { TargetState } from './target-state.ts';
import type { Transition } from './transition.ts';

/** Core's `TransitionHookPhase` enum: names to numbers and numbers back to names. */
export const TransitionHookPhase = {
  CREATE: 0,
  BEFORE: 1,
  RUN: 2,
  SUCCESS: 3,
  ERROR: 4,
  0: 'CREATE',
  1: 'BEFORE',
  2: 'RUN',
  3: 'SUCCESS',
  4: 'ERROR',
} as const;

export type TransitionHookPhase = 0 | 1 | 2 | 3 | 4;

/** Core's `TransitionHookScope`: a criterion matches the path's last state, or each state. */
export const TransitionHookScope = {
  TRANSITION: 0,
  STATE: 1,
  0: 'TRANSITION',
  1: 'STATE',
} as const;

export type TransitionHookScope = 0 | 1;

export type PathTypeName = 'to' | 'from' | 'exiting' | 'retained' | 'entering';

export interface PathType {
  readonly name: PathTypeName;
  readonly scope: TransitionHookScope;
}

const { TRANSITION, STATE } = TransitionHookScope;

/** The tree-change paths a criteria object names: core's `_criteriaPaths`. */
const PATH_TYPES: Readonly<Record<PathTypeName, PathType>> = {
  to: { name: 'to', scope: TRANSITION },
  from: { name: 'from', scope: TRANSITION },
  exiting: { name: 'exiting', scope: STATE },
  retained: { name: 'retained', scope: STATE },
  entering: { name: 'entering', scope: STATE },
};

export type HookEventName =
  | 'onCreate'
  | 'onBefore'
  | 'onStart'
  | 'onExit'
  | 'onRetain'
  | 'onEnter'
  | 'onFinish'
  | 'onSuccess'
  | 'onError';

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

const { CREATE, BEFORE, RUN, SUCCESS, ERROR } = TransitionHookPhase;

const event = (
  name: HookEventName,
  hookPhase: TransitionHookPhase,
  hookOrder: number,
  path: PathTypeName,
  {
    reverseSort = false,
    synchronous = false,
    getResultHandler = HANDLE_RESULT,
    getErrorHandler = REJECT_ERROR,
  }: Partial<
    Pick<
      TransitionEventType,
      'reverseSort' | 'synchronous' | 'getResultHandler' | 'getErrorHandler'
    >
  > = {},
): TransitionEventType => ({
  name,
  hookPhase,
  hookOrder,
  criteriaMatchPath: PATH_TYPES[path],
  reverseSort,
  synchronous,
  getResultHandler,
  getErrorHandler,
});

const logged = (getErrorHandler: GetErrorHandler) => ({
  synchronous: true,
  getResultHandler: LOG_REJECTED_RESULT,
  getErrorHandler,
});

// Core's _defineCoreEvents, in its definition order.
const EVENT_TYPES: readonly TransitionEventType[] = [
  event('onCreate', CREATE, 0, 'to', logged(THROW_ERROR)),
  event('onBefore', BEFORE, 0, 'to'),
  event('onStart', RUN, 0, 'to'),
  event('onExit', RUN, 100, 'exiting', { reverseSort: true }),
  event('onRetain', RUN, 200, 'retained'),
  event('onEnter', RUN, 300, 'entering'),
  event('onFinish', RUN, 400, 'to'),
  event('onSuccess', SUCCESS, 0, 'to', logged(LOG_ERROR)),
  event('onError', ERROR, 0, 'to', logged(LOG_ERROR)),
];

/** The event types of one phase, or all of them, by phase and then order within it. */
export const getEvents = (phase?: number): TransitionEventType[] =>
  EVENT_TYPES.filter(
    (type) => phase === undefined || type.hookPhase === phase,
  ).sort(
    (left, right) =>
      left.hookPhase - right.hookPhase || left.hookOrder - right.hookOrder,
  );

/** The tree-change paths by name: core's `_getPathTypes`. */
export const getPathTypes = (): Readonly<Record<PathTypeName, PathType>> =>
  PATH_TYPES;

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
export type HookMatchCriteria<T = Transition> = Partial<
  Record<PathTypeName, HookMatchCriterion<T>>
>;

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
export type TreeChanges<N extends HookNode = HookNode> = Readonly<
  Record<PathTypeName, readonly N[]>
>;

/** The nodes each path's criterion matched; every path has some when a hook matches. */
export type MatchingNodes<N extends HookNode = HookNode> = Record<
  PathTypeName,
  readonly N[] | null
>;

/** Core's `matchState`: whether a state meets one criterion. */
export const matchState = <T>(
  state: StateObject,
  criterion: HookMatchCriterion<T> | undefined,
  transition?: T,
): boolean => {
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's union: a function, globs or a boolean
  if (typeof criterion === 'function')
    // SAFETY: a criteria function runs only where a transition is at hand, as core's.
    // oxlint-disable-next-line typescript/no-unnecessary-type-conversion -- core coerces a criterion's truthy result
    return Boolean(criterion(state, transition as T));

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- as above
  if (typeof criterion === 'string')
    return new Glob(criterion).matches(state.name);

  // Core reads a boolean's (or a missing criterion's) globs as none.
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- as above
  if (criterion === undefined || typeof criterion === 'boolean') return false;

  return criterion.some((glob) => new Glob(glob).matches(state.name));
};

const ALL_PATHS: Readonly<Record<PathTypeName, true>> = {
  to: true,
  from: true,
  exiting: true,
  retained: true,
  entering: true,
};

export type HookFn<T = unknown> =
  | TransitionHookFn<T>
  | TransitionStateHookFn<T>;

/** A registered hook: core's `RegisteredHook`. */
export class RegisteredHook<T = unknown> {
  readonly eventType: TransitionEventType;
  readonly callback: HookFn<T>;
  readonly matchCriteria: HookMatchCriteria<T>;
  readonly priority: number;
  readonly bind: unknown;
  readonly invokeLimit: number | undefined;
  invokeCount = 0;
  /** Set once the hook is deregistered; R2b skips it if it is still queued. */
  _deregistered = false;
  readonly #remove: (hook: RegisteredHook<T>) => void;

  constructor(
    eventType: TransitionEventType,
    callback: HookFn<T>,
    matchCriteria: HookMatchCriteria<T>,
    remove: (hook: RegisteredHook<T>) => void,
    options: HookRegOptions = {},
  ) {
    this.eventType = eventType;
    this.callback = callback;
    this.matchCriteria = matchCriteria;
    this.#remove = remove;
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
    const criteria: HookMatchCriteria<T> = {
      ...ALL_PATHS,
      ...this.matchCriteria,
    };

    // SAFETY: the loop below sets every path.
    const matches = {} as MatchingNodes<N>;
    let all = true;

    for (const { name, scope } of Object.values(PATH_TYPES)) {
      const path = treeChanges[name];
      const nodes = scope === STATE ? path : path.slice(-1);
      const criterion = criteria[name];

      // Core's `true` matches the path as is: `entering: true` matches no entering states.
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
    this.#remove(this);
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

/** The lookups core's `TransitionService._pluginapi` exposes, so far. */
export interface HookPluginApi<T = unknown> {
  _getPathTypes: typeof getPathTypes;
  _getEvents: typeof getEvents;
  getHooks(name: HookEventName): RegisteredHook<T>[];
}

/**
 * Registration for every event but `onCreate`, each method returning the
 * hook's deregister function: core's `makeEvent` on a `Transition`.
 */
export class TransitionHookRegistry<T = unknown> implements HookSource<T> {
  readonly #hooks = new Map<HookEventName, RegisteredHook<T>[]>(
    EVENT_TYPES.map(({ name }) => [name, []]),
  );

  // Bound per instance, as core's makeEvent: `const { onStart } = trans` works.
  /** Registers a hook that runs before the transition starts. */
  readonly onBefore: HookRegistration<T, TransitionHookFn<T>> = (
    criteria,
    callback,
    options,
  ) => this._register('onBefore', criteria, callback, options);

  /** Registers a hook that runs as the transition starts. */
  readonly onStart: HookRegistration<T, TransitionHookFn<T>> = (
    criteria,
    callback,
    options,
  ) => this._register('onStart', criteria, callback, options);

  /** Registers a hook that runs for each state being exited. */
  readonly onExit: HookRegistration<T, TransitionStateHookFn<T>> = (
    criteria,
    callback,
    options,
  ) => this._register('onExit', criteria, callback, options);

  /** Registers a hook that runs for each state being retained. */
  readonly onRetain: HookRegistration<T, TransitionStateHookFn<T>> = (
    criteria,
    callback,
    options,
  ) => this._register('onRetain', criteria, callback, options);

  /** Registers a hook that runs for each state being entered. */
  readonly onEnter: HookRegistration<T, TransitionStateHookFn<T>> = (
    criteria,
    callback,
    options,
  ) => this._register('onEnter', criteria, callback, options);

  /** Registers a hook that runs once every state hook has run. */
  readonly onFinish: HookRegistration<T, TransitionHookFn<T>> = (
    criteria,
    callback,
    options,
  ) => this._register('onFinish', criteria, callback, options);

  /** Registers a hook that runs after the transition succeeds. */
  readonly onSuccess: HookRegistration<T, TransitionHookFn<T>> = (
    criteria,
    callback,
    options,
  ) => this._register('onSuccess', criteria, callback, options);

  /** Registers a hook that runs after the transition fails. */
  readonly onError: HookRegistration<T, TransitionHookFn<T>> = (
    criteria,
    callback,
    options,
  ) => this._register('onError', criteria, callback, options);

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

  /** @internal */
  protected _register(
    name: HookEventName,
    criteria: HookMatchCriteria<T>,
    callback: HookFn<T>,
    options: HookRegOptions | undefined,
  ): () => void {
    const hooks = this.getHooks(name);

    const hook = new RegisteredHook<T>(
      EVENT_TYPES.find((type) => type.name === name)!,
      callback,
      criteria,
      (registered) => {
        const index = hooks.indexOf(registered);

        if (index >= 0) hooks.splice(index, 1);
      },
      options,
    );

    hooks.push(hook);

    return () => hook.deregister();
  }
}

/**
 * Core's `IHookRegistry` on the `TransitionService`: a transition's
 * registration methods, plus `onCreate`, the plugin lookups and `dispose`.
 */
export class HookRegistry<T = unknown> extends TransitionHookRegistry<T> {
  /** The plugin-facing lookups core's `_pluginapi` exposes. */
  readonly _pluginapi: HookPluginApi<T> = {
    _getPathTypes: getPathTypes,
    _getEvents: getEvents,
    getHooks: (name) => this.getHooks(name),
  };

  /** @internal Runs while a transition is constructed; plugins only. */
  readonly onCreate: HookRegistration<T, TransitionHookFn<T>> = (
    criteria,
    callback,
    options,
  ) => this._register('onCreate', criteria, callback, options);

  /** Deregisters every hook. */
  dispose(): void {
    this._deregisterAll(new Set());
  }
}
