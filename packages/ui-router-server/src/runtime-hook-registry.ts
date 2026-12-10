/**
 * The hook registry half of core's `TransitionService`, with no runtime
 * dependencies: event types and phases, `HookMatchCriteria` matching,
 * registration and core's hook order (#2636). Running hooks is R2b's.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters -- a hook's transition is R2b's Transition; until then it stays unknown */

import { Glob } from './runtime-glob.ts';
import type { StateDeclaration, StateObject } from './runtime-state-tree.ts';
import type { TargetState } from './runtime-target-state.ts';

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

/** A kind of hook: core's `TransitionEventType`, without the result handlers R2b adds. */
export interface TransitionEventType {
  readonly name: HookEventName;
  readonly hookPhase: TransitionHookPhase;
  /** The order within the phase. */
  readonly hookOrder: number;
  /** The path whose matched states a hook runs once each for. */
  readonly criteriaMatchPath: PathType;
  /** Deepest state first: exit hooks. */
  readonly reverseSort: boolean;
  readonly synchronous: boolean;
}

const { CREATE, BEFORE, RUN, SUCCESS, ERROR } = TransitionHookPhase;

const event = (
  name: HookEventName,
  hookPhase: TransitionHookPhase,
  hookOrder: number,
  path: PathTypeName,
  { reverseSort = false, synchronous = false } = {},
): TransitionEventType => ({
  name,
  hookPhase,
  hookOrder,
  criteriaMatchPath: PATH_TYPES[path],
  reverseSort,
  synchronous,
});

// Core's _defineCoreEvents, in its definition order.
const EVENT_TYPES: readonly TransitionEventType[] = [
  event('onCreate', CREATE, 0, 'to', { synchronous: true }),
  event('onBefore', BEFORE, 0, 'to'),
  event('onStart', RUN, 0, 'to'),
  event('onExit', RUN, 100, 'exiting', { reverseSort: true }),
  event('onRetain', RUN, 200, 'retained'),
  event('onEnter', RUN, 300, 'entering'),
  event('onFinish', RUN, 400, 'to'),
  event('onSuccess', SUCCESS, 0, 'to', { synchronous: true }),
  event('onError', ERROR, 0, 'to', { synchronous: true }),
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

/** What a hook returns: `false` aborts, a target redirects; a promise of either waits. */
export type HookResult =
  | boolean
  | TargetState
  | void
  | Promise<boolean | TargetState | void>;

export type TransitionHookFn = (transition: unknown) => HookResult;

export type TransitionStateHookFn = (
  transition: unknown,
  state: StateDeclaration,
) => HookResult;

/** Called with the registered state, as core's, and the transition. */
export type HookCriterionFn = (
  state: StateObject,
  transition: unknown,
) => boolean;

/**
 * `true` matches any path, empty ones included; a glob or list of globs
 * matches by state name; a function by its truthy result.
 */
export type HookMatchCriterion =
  | string
  | readonly string[]
  | boolean
  | HookCriterionFn;

export type HookMatchCriteria = Partial<
  Record<PathTypeName, HookMatchCriterion>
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
export const matchState = (
  state: StateObject,
  criterion: HookMatchCriterion | undefined,
  transition?: unknown,
): boolean => {
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's union: a function, globs or a boolean
  if (typeof criterion === 'function')
    // oxlint-disable-next-line typescript/no-unnecessary-type-conversion -- core coerces a criterion's truthy result
    return Boolean(criterion(state, transition));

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

export type HookFn = TransitionHookFn | TransitionStateHookFn;

/** A registered hook: core's `RegisteredHook`. */
export class RegisteredHook {
  readonly eventType: TransitionEventType;
  readonly callback: HookFn;
  readonly matchCriteria: HookMatchCriteria;
  readonly priority: number;
  readonly bind: unknown;
  readonly invokeLimit: number | undefined;
  invokeCount = 0;
  /** Set once the hook is deregistered; R2b skips it if it is still queued. */
  _deregistered = false;
  readonly #remove: (hook: RegisteredHook) => void;

  constructor(
    eventType: TransitionEventType,
    callback: HookFn,
    matchCriteria: HookMatchCriteria,
    remove: (hook: RegisteredHook) => void,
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
    transition?: unknown,
  ): MatchingNodes<N> | null {
    const criteria: HookMatchCriteria = {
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

/** Anything with core's `getHooks`: a service's registry, or a transition's own. */
export interface HookSource {
  getHooks(name: HookEventName): readonly RegisteredHook[];
}

/** A hook and a node it runs for. */
export interface HookTuple<N extends HookNode = HookNode> {
  readonly hook: RegisteredHook;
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
export const matchingHooks = <N extends HookNode>(
  sources: readonly HookSource[],
  eventType: TransitionEventType,
  treeChanges: TreeChanges<N>,
  transition?: unknown,
): HookTuple<N>[] => {
  const tuples: HookTuple<N>[] = [];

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
export interface HookPluginApi {
  _getPathTypes: typeof getPathTypes;
  _getEvents: typeof getEvents;
  getHooks(name: HookEventName): RegisteredHook[];
}

/**
 * Core's `IHookRegistry` on the `TransitionService`: one registration method
 * per event, each returning the hook's deregister function.
 */
export class HookRegistry implements HookSource {
  readonly #hooks = new Map<HookEventName, RegisteredHook[]>(
    EVENT_TYPES.map(({ name }) => [name, []]),
  );

  /** The plugin-facing lookups core's `_pluginapi` exposes. */
  readonly _pluginapi: HookPluginApi = {
    _getPathTypes: getPathTypes,
    _getEvents: getEvents,
    getHooks: (name) => this.getHooks(name),
  };

  /** @internal Runs while a transition is constructed; plugins only. */
  onCreate(
    criteria: HookMatchCriteria,
    callback: TransitionHookFn,
    options?: HookRegOptions,
  ): () => void {
    return this.#register('onCreate', criteria, callback, options);
  }

  onBefore(
    criteria: HookMatchCriteria,
    callback: TransitionHookFn,
    options?: HookRegOptions,
  ): () => void {
    return this.#register('onBefore', criteria, callback, options);
  }

  onStart(
    criteria: HookMatchCriteria,
    callback: TransitionHookFn,
    options?: HookRegOptions,
  ): () => void {
    return this.#register('onStart', criteria, callback, options);
  }

  onExit(
    criteria: HookMatchCriteria,
    callback: TransitionStateHookFn,
    options?: HookRegOptions,
  ): () => void {
    return this.#register('onExit', criteria, callback, options);
  }

  onRetain(
    criteria: HookMatchCriteria,
    callback: TransitionStateHookFn,
    options?: HookRegOptions,
  ): () => void {
    return this.#register('onRetain', criteria, callback, options);
  }

  onEnter(
    criteria: HookMatchCriteria,
    callback: TransitionStateHookFn,
    options?: HookRegOptions,
  ): () => void {
    return this.#register('onEnter', criteria, callback, options);
  }

  onFinish(
    criteria: HookMatchCriteria,
    callback: TransitionHookFn,
    options?: HookRegOptions,
  ): () => void {
    return this.#register('onFinish', criteria, callback, options);
  }

  onSuccess(
    criteria: HookMatchCriteria,
    callback: TransitionHookFn,
    options?: HookRegOptions,
  ): () => void {
    return this.#register('onSuccess', criteria, callback, options);
  }

  onError(
    criteria: HookMatchCriteria,
    callback: TransitionHookFn,
    options?: HookRegOptions,
  ): () => void {
    return this.#register('onError', criteria, callback, options);
  }

  /** The event's registered hooks in registration order: the live list, as core's. */
  getHooks(name: HookEventName): RegisteredHook[] {
    return this.#hooks.get(name)!;
  }

  /** Deregisters every hook. */
  dispose(): void {
    // Core's forEach-and-splice skips every other hook; this deregisters them all.
    for (const hooks of this.#hooks.values())
      for (const hook of hooks.splice(0)) hook._deregistered = true;
  }

  #register(
    name: HookEventName,
    criteria: HookMatchCriteria,
    callback: HookFn,
    options: HookRegOptions | undefined,
  ) {
    const hooks = this.getHooks(name);

    const hook = new RegisteredHook(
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
