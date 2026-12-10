import {
  Glob as CoreGlob,
  HookBuilder,
  Rejection as CoreRejection,
  RejectType as CoreRejectType,
  servicesPlugin,
  TargetState as CoreTargetState,
  TransitionHookPhase as CoreTransitionHookPhase,
  TransitionHookScope as CoreTransitionHookScope,
  UIRouter,
} from '@uirouter/core';
import type {
  RegisteredHook as CoreRegisteredHook,
  Transition as CoreTransition,
} from '@uirouter/core';

import { Glob } from '../src/runtime-glob.ts';
import {
  HookRegistry,
  matchingHooks,
  TransitionHookPhase,
  TransitionHookScope,
} from '../src/runtime-hook-registry.ts';
import type { TreeChanges } from '../src/runtime-hook-registry.ts';
import { Rejection, RejectType } from '../src/runtime-rejection.ts';
import { StateRegistry } from '../src/runtime-state-tree.ts';
import type { StateObject } from '../src/runtime-state-tree.ts';
import { TargetState } from '../src/runtime-target-state.ts';
import type { EngineRouter, EngineState } from './engines.ts';

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type -- a structural slice of core's untyped (`any`) details, params and hooks */

// The transition building blocks (#2636 R2a) each engine exposes without
// running a transition: Rejection, TargetState, Glob and the hook registry.

export interface EngineRejectionInstance {
  readonly $id: number;
  readonly type: number;
  readonly message?: string;
  readonly redirected?: boolean;
  readonly detail?: unknown;
  toString(): string;
  toPromise(): Promise<unknown>;
}

export interface EngineRejectionClass {
  new (
    type: number,
    message?: string,
    detail?: unknown,
  ): EngineRejectionInstance;
  superseded(
    detail?: unknown,
    options?: { redirected?: boolean },
  ): EngineRejectionInstance;
  redirected(detail?: unknown): EngineRejectionInstance;
  invalid(detail?: unknown): EngineRejectionInstance;
  ignored(detail?: unknown): EngineRejectionInstance;
  aborted(detail?: unknown): EngineRejectionInstance;
  errored(detail?: unknown): EngineRejectionInstance;
  normalize(detail?: unknown): EngineRejectionInstance;
  isRejectionPromise(value: unknown): unknown;
}

type Names<K extends string> = Readonly<Record<K, number>> & {
  readonly [value: number]: string;
};

export type EngineIdentifier = string | EngineState;

export interface EngineTargetOptions {
  relative?: EngineIdentifier;
  inherit?: boolean;
  location?: boolean | 'replace';
}

/** A param bag as a TargetState hands it back. */
export type EngineRawParams = Readonly<Partial<Record<string, unknown>>>;

export interface EngineTarget {
  name(): unknown;
  identifier(): unknown;
  params(): EngineRawParams;
  options(): { readonly relative?: unknown; readonly inherit?: boolean };
  state(): { readonly name?: string } | undefined;
  $state(): { readonly name: string } | undefined;
  exists(): boolean;
  valid(): boolean;
  error(): string | undefined;
  toString(): string;
  withState(state: EngineIdentifier): EngineTarget;
  withParams(params: EngineRawParams, replace?: boolean): EngineTarget;
  withOptions(options: EngineTargetOptions, replace?: boolean): EngineTarget;
}

export interface EngineGlob {
  readonly text: string;
  readonly glob: readonly string[];
  matches(name: string): boolean;
}

export interface EngineGlobClass {
  new (text: string): EngineGlob;
  is(text: string): boolean;
  fromString(text: string): EngineGlob | null;
}

/** A registered state, as a criterion function and a tree-change node carry it. */
export interface EngineStateObject {
  readonly name: string;
  readonly path: readonly unknown[];
}

export interface EngineNode {
  readonly state: EngineStateObject;
}

export type EngineTreeChanges = Readonly<
  Record<
    'to' | 'from' | 'exiting' | 'retained' | 'entering',
    readonly EngineNode[]
  >
>;

// Core matches a list of globs too, though its type omits one.
export type EngineHookCriterion =
  | string
  | boolean
  | ((state: EngineStateObject, transition: unknown) => boolean);

export type EngineHookCriteria = {
  to?: EngineHookCriterion;
  from?: EngineHookCriterion;
  exiting?: EngineHookCriterion;
  retained?: EngineHookCriterion;
  entering?: EngineHookCriterion;
};

export interface EngineHookOptions {
  priority?: number;
  bind?: unknown;
  invokeLimit?: number;
}

export interface EngineEventType {
  readonly name: string;
  readonly hookPhase: number;
  readonly hookOrder: number;
  readonly reverseSort: boolean;
  readonly synchronous: boolean;
  readonly criteriaMatchPath: { readonly name: string; readonly scope: number };
}

export type EngineMatchingNodes = Readonly<
  Partial<Record<string, readonly EngineNode[] | null>>
>;

/** A registered hook's callback, read back only for its identity. */
export type EngineHookFn = (...args: never[]) => unknown;

export interface EngineRegisteredHook {
  readonly callback: EngineHookFn;
  readonly priority: number;
  readonly bind: unknown;
  readonly invokeLimit?: number | undefined;
  readonly invokeCount: number;
  readonly eventType: EngineEventType;
  readonly _deregistered: boolean;
  matches(
    treeChanges: EngineTreeChanges,
    transition?: unknown,
  ): EngineMatchingNodes | null;
  deregister(): void;
}

export type EngineHookEvent =
  | 'onCreate'
  | 'onBefore'
  | 'onStart'
  | 'onExit'
  | 'onRetain'
  | 'onEnter'
  | 'onFinish'
  | 'onSuccess'
  | 'onError';

/** A hook an event runs, and the state it runs for (null for a transition-scoped event). */
export interface EngineBuiltHook {
  readonly hook: EngineRegisteredHook;
  readonly state: string | null;
}

/** One engine's building blocks, on a fresh state tree and hook registry. */
export interface EngineParts {
  readonly stateRegistry: EngineRouter['stateRegistry'];
  readonly Rejection: EngineRejectionClass;
  readonly RejectType: Names<
    'SUPERSEDED' | 'ABORTED' | 'INVALID' | 'IGNORED' | 'ERROR'
  >;
  readonly Glob: EngineGlobClass;
  readonly TransitionHookPhase: Names<
    'CREATE' | 'BEFORE' | 'RUN' | 'SUCCESS' | 'ERROR'
  >;
  readonly TransitionHookScope: Names<'TRANSITION' | 'STATE'>;
  /** Core's `new TargetState(stateRegistry, ...)`, as `StateService.target` builds one. */
  target(
    identifier: EngineIdentifier,
    params?: EngineRawParams | null,
    options?: EngineTargetOptions | null,
  ): EngineTarget;
  isTargetDef(value: unknown): unknown;
  /** The state object a registered name resolves to. */
  stateObject(name: string): EngineStateObject;
  /** `transitionService[event](...)`: returns the deregister function. */
  register(
    event: EngineHookEvent,
    criteria: EngineHookCriteria,
    callback: () => void,
    options?: EngineHookOptions,
  ): () => void;
  /** `transitionService.getHooks(event)`. */
  getHooks(event: EngineHookEvent): readonly EngineRegisteredHook[];
  /** `transitionService._pluginapi._getEvents(phase)`. */
  events(phase?: number): readonly EngineEventType[];
  /** `transitionService._pluginapi._getPathTypes()`. */
  pathTypes(): Readonly<
    Partial<Record<string, { readonly name: string; readonly scope: number }>>
  >;
  /** The registered hooks one event runs for a tree change, in run order. */
  buildHooks(
    event: EngineHookEvent,
    tree: EngineTreeChanges,
  ): EngineBuiltHook[];
}

export const oracleParts = (): EngineParts => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  const { stateRegistry, transitionService } = router;

  return {
    stateRegistry,
    // SAFETY: the suites' criteria are core's at runtime; a glob list is cast where a case passes one.
    register: (event, criteria, callback, options) =>
      // SAFETY: core types the deregister function it returns as Function.
      transitionService[event](
        criteria as never,
        callback,
        options,
      ) as () => void,
    getHooks: (event) => transitionService.getHooks(event),
    events: (phase) => transitionService._pluginapi._getEvents(phase),
    pathTypes: () => transitionService._pluginapi._getPathTypes(),
    Rejection: CoreRejection,
    RejectType: CoreRejectType,
    Glob: CoreGlob,
    TransitionHookPhase: CoreTransitionHookPhase,
    TransitionHookScope: CoreTransitionHookScope,
    target: (identifier, params, options) =>
      // SAFETY: core types the identifier, params and options wider than the suites pass.
      new CoreTargetState(
        stateRegistry,
        identifier,
        params as never,
        options as never,
      ),
    isTargetDef: (value) => CoreTargetState.isDef(value),
    stateObject: (name) => stateRegistry.matcher.find(name),
    buildHooks(name, tree) {
      const eventType = transitionService._pluginapi
        ._getEvents()
        .find((type) => type.name === name)!;

      // SAFETY: buildHooks reads only these members of the transition.
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a stub with only those members overlaps no further
      const transition = {
        treeChanges: () => tree,
        options: () => ({}),
        router,
        getHooks: (): CoreRegisteredHook[] => [],
      } as unknown as CoreTransition;

      return new HookBuilder(transition).buildHooks(eventType).map((built) => {
        // SAFETY: TransitionHook's fields are private in core's types only.
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a private member is unreachable through one assertion
        const { registeredHook, stateContext } = built as unknown as {
          registeredHook: EngineRegisteredHook;
          stateContext: { name?: string } | null;
        };

        return { hook: registeredHook, state: stateContext?.name ?? null };
      });
    },
  };
};

export const runtimeParts = (): EngineParts => {
  const stateRegistry = new StateRegistry();
  const hooks = new HookRegistry();

  return {
    stateRegistry,
    register: (event, criteria, callback, options) =>
      hooks[event](criteria, callback, options),
    getHooks: (event) => hooks.getHooks(event),
    events: (phase) => hooks._pluginapi._getEvents(phase),
    pathTypes: () => hooks._pluginapi._getPathTypes(),
    Rejection,
    RejectType,
    Glob,
    TransitionHookPhase,
    TransitionHookScope,
    target: (identifier, params, options) =>
      new TargetState(stateRegistry, identifier, params, options),
    isTargetDef: (value) => TargetState.isDef(value),
    stateObject: (name) => stateRegistry.matcher.find(name)!,
    buildHooks(name, tree) {
      const eventType = hooks._pluginapi
        ._getEvents()
        .find((type) => type.name === name)!;

      // SAFETY: the suites build tree changes from this registry's states.
      const changes = tree as TreeChanges<{ state: StateObject }>;

      return matchingHooks([hooks], eventType, changes).map(
        ({ hook, node }) => ({
          hook,
          state:
            eventType.criteriaMatchPath.scope === TransitionHookScope.STATE
              ? node.state.name
              : null,
        }),
      );
    },
  };
};
