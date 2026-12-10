import {
  Rejection,
  RejectType,
  servicesPlugin,
  TargetState,
  UIRouter,
} from '@uirouter/core';

import { serverLocationPlugin } from '../src/location.ts';
import { memoryLocationPlugin } from '../src/runtime-location.ts';
import {
  Rejection as RuntimeRejection,
  RejectType as RuntimeRejectType,
} from '../src/runtime-rejection.ts';
import { UIRouter as RuntimeRouter } from '../src/runtime-router.ts';
import { StateRegistry } from '../src/runtime-state-tree.ts';
import { TargetState as RuntimeTargetState } from '../src/runtime-target-state.ts';
import { urlRulesPlugin } from '../src/runtime-url-rules.ts';
import { oracleParts, runtimeParts } from './engine-parts.ts';
import type { EngineParts } from './engine-parts.ts';
import { oraclePipeline, runtimePipeline } from './engine-pipeline.ts';
import type { PipelineKit } from './engine-pipeline.ts';

// The engine-parametrized differential harness (#2636): every engine runs the
// same scenario, and its trace must equal the one recorded from @uirouter/core.
// The Engine* types are structural, so a core-free engine satisfies them.

/** A param value as the suites pass and read it; `null` is an unset optional. */
export type EngineParamValue = string | null | undefined;

export type EngineParams = Record<string, EngineParamValue>;

/** A state as the router reports it back. */
export interface EngineStateRef {
  readonly name?: string;
  readonly abstract?: boolean;
  readonly data?: unknown;
}

/** A state declaration as the suites register it. */
export interface EngineState {
  name?: string;
  url?: string;
  parent?: string | EngineState;
  abstract?: boolean;
  params?: Record<string, { value?: string }>;
  data?: unknown;
  redirectTo?:
    | string
    | ((trans: EngineTransition) => EngineRedirect)
    | ((trans: EngineTransition) => Promise<EngineRedirect>);
}

/** What a function `redirectTo` or url rule returns; the suites never return a target. */
export type EngineRedirect = string | { state: string; params?: EngineParams };

export interface EngineTargetState {
  name(): string;
  params(): EngineParams;
  valid(): boolean;
  exists(): boolean;
  error(): string | undefined;
}

export interface EngineRejection {
  readonly type: number;
  readonly redirected?: boolean;
  readonly detail?: unknown;
}

/** What a `go()` rejects with, or the default error handler receives. */
export type Failure = EngineRejection | Error;

export interface EngineTransition {
  readonly $id: number;
  readonly promise: Promise<EngineStateRef>;
  from(): EngineStateRef;
  to(): EngineStateRef;
  exiting(): readonly EngineStateRef[];
  retained(): readonly EngineStateRef[];
  entering(): readonly EngineStateRef[];
  params(): EngineParams;
  error(): EngineRejection | undefined;
  redirectedFrom(): EngineTransition | null;
  originalTransition(): EngineTransition;
  options(): { readonly source?: string };
}

// Method syntax keeps hook callbacks bivariant: a core hook returns core's TargetState.
interface HookFns {
  transition(trans: EngineTransition): EngineHookResult;
  state(trans: EngineTransition, state: EngineStateRef): EngineHookResult;
  criterion(state?: EngineStateRef, trans?: EngineTransition): boolean;
  invalid(to?: EngineTargetState, from?: EngineTargetState): EngineHookResult;
}

type HookValue = boolean | undefined | EngineTargetState;

export type EngineHookResult = HookValue | Promise<HookValue | void> | void;

export type EngineCriterion = string | boolean | HookFns['criterion'];

// A type alias, not an interface: core's criteria carry a string index signature.
export type EngineCriteria = {
  to?: EngineCriterion;
  from?: EngineCriterion;
  entering?: EngineCriterion;
  exiting?: EngineCriterion;
  retained?: EngineCriterion;
};

interface HookOptions {
  priority?: number;
}

export interface EngineMatch {
  readonly match: unknown;
  readonly rule: { readonly type: string };
}

export interface UrlParts {
  path: string;
  search?: Record<string, string>;
  hash?: string;
}

/** The drop-in router surface the suites drive: a structural slice of @uirouter/core's. */
export interface EngineRouter {
  dispose(): void;
  readonly globals: {
    readonly current: EngineStateRef;
    readonly params: EngineParams;
    readonly transition?: EngineTransition | null;
  };
  readonly stateRegistry: {
    root(): { readonly name: string };
    register(state: EngineState): { readonly name: string };
    get(): EngineStateRef[];
    get(state: string | EngineState, base?: string): EngineStateRef | null;
    deregister(
      state: string | EngineState,
    ): readonly { readonly name: string }[];
    onStatesChanged(
      listener: (event: string, states: readonly EngineStateRef[]) => void,
    ): () => void;
    dispose(): void;
  };
  readonly stateService: {
    go(
      to: string,
      params?: EngineParams,
      options?: { reload?: boolean | string },
    ): Promise<EngineStateRef>;
    target(
      name: string,
      params?: EngineParams,
      options?: { relative?: string },
    ): EngineTargetState;
    href(
      name: string,
      params?: EngineParams,
      options?: { inherit?: boolean; absolute?: boolean; relative?: string },
    ): string | null;
    is(
      name: string,
      params?: EngineParams,
      options?: { relative?: string },
    ): boolean | undefined;
    includes(name: string, params?: EngineParams): boolean | undefined;
    defaultErrorHandler(handler: (failure: Failure) => void): void;
    onInvalid(callback: HookFns['invalid']): void;
  };
  readonly transitionService: {
    onBefore(
      criteria: EngineCriteria,
      callback: HookFns['transition'],
      options?: HookOptions,
    ): void;
    onStart(
      criteria: EngineCriteria,
      callback: HookFns['transition'],
      options?: HookOptions,
    ): void;
    onFinish(
      criteria: EngineCriteria,
      callback: HookFns['transition'],
      options?: HookOptions,
    ): void;
    onSuccess(
      criteria: EngineCriteria,
      callback: HookFns['transition'],
      options?: HookOptions,
    ): void;
    onError(
      criteria: EngineCriteria,
      callback: HookFns['transition'],
      options?: HookOptions,
    ): void;
    onExit(
      criteria: EngineCriteria,
      callback: HookFns['state'],
      options?: HookOptions,
    ): void;
    onRetain(
      criteria: EngineCriteria,
      callback: HookFns['state'],
      options?: HookOptions,
    ): void;
    onEnter(
      criteria: EngineCriteria,
      callback: HookFns['state'],
      options?: HookOptions,
    ): void;
  };
  readonly urlService: {
    url(next?: string): string;
    sync(): void;
    listen(enabled?: boolean): void;
    parts(): UrlParts;
    match(url: UrlParts): EngineMatch | undefined;
    readonly rules: {
      when(
        matcher: string,
        handler: string | ((params: EngineParams) => EngineRedirect),
      ): void;
      otherwise(
        handler: string | ((params: EngineParams) => EngineRedirect),
      ): void;
    };
  };
}

/**
 * What a case exercises, so a partial engine joins the suites as it grows:
 * `stateTree` is the `StateRegistry`; `rejection`, `targetState` and
 * `hookRegistry` the transition building blocks `parts()` exposes;
 * `pipeline` the async transition pipeline `pipeline()` exposes, without
 * views, resolves or url sync;
 * `transitions` the `StateService` and `TransitionService`, `href` url
 * building, `urlRules` url sync and matching. `urlListen` and
 * `urlRuleFunctions` are Milestone 2.
 */
export const CAPABILITIES = [
  'stateTree',
  'rejection',
  'targetState',
  'hookRegistry',
  'pipeline',
  'transitions',
  'href',
  'urlRules',
  'urlListen',
  'urlRuleFunctions',
] as const;

export type Capability = (typeof CAPABILITIES)[number];

export interface RouterEngine {
  readonly name: string;
  /** The cases this engine runs; the rest are skipped. */
  readonly capabilities: ReadonlySet<Capability>;
  /**
   * A fresh router on in-memory location services, html5-shaped as a server
   * render's. A partial engine implements only what its capabilities reach.
   */
  create(): EngineRouter;
  /** The failure classes {@link recordTrace} reads; an engine without `transitions` has none. */
  readonly Rejection?: abstract new (...args: never[]) => EngineRejection;
  readonly RejectType?: {
    readonly SUPERSEDED: number;
    readonly [type: number]: string;
  };
  readonly TargetState?: abstract new (...args: never[]) => EngineTargetState;
  /** The transition building blocks on a fresh tree, for `rejection`, `targetState` and `hookRegistry` cases. */
  readonly parts?: () => EngineParts;
  /** A fresh router for `pipeline` cases. */
  readonly pipeline?: () => PipelineKit;
}

export const oracle = {
  name: '@uirouter/core',
  capabilities: new Set(CAPABILITIES),
  create() {
    const router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(serverLocationPlugin);

    return router;
  },
  Rejection,
  RejectType,
  TargetState,
  parts: oracleParts,
  pipeline: oraclePipeline,
} satisfies RouterEngine;

const stateTree = (): Partial<EngineRouter> => {
  const stateRegistry = new StateRegistry();

  return {
    stateRegistry: stateRegistry satisfies EngineRouter['stateRegistry'],
    dispose: () => stateRegistry.dispose(),
  };
};

/** The modular runtime (#2636) as R1 left it: the bare state tree. */
export const runtimeStateTree = {
  name: 'runtime state tree',
  capabilities: new Set<Capability>(['stateTree']),
  // SAFETY: gate() skips every case that reaches past the state registry.
  create: () => stateTree() as EngineRouter,
} satisfies RouterEngine;

/** The modular runtime (#2636): its router, with the memory location and url rules plugins. */
export const runtime = {
  name: 'runtime',
  capabilities: new Set<Capability>([
    'stateTree',
    'rejection',
    'targetState',
    'hookRegistry',
    'pipeline',
    'transitions',
    'href',
    'urlRules',
    'urlRuleFunctions',
  ]),
  create() {
    const router = new RuntimeRouter();
    router.plugin(memoryLocationPlugin, { html5Mode: true });
    router.plugin(urlRulesPlugin);

    // SAFETY: the plugins set urlService and its rules; listen() is Milestone 2, which gate() skips.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime's optional urlService and the slice share no declared type
    return router as unknown as EngineRouter;
  },
  Rejection: RuntimeRejection,
  RejectType: RuntimeRejectType,
  // SAFETY: the runtime types params `unknown`; the suites only pass strings.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- as above
  TargetState: RuntimeTargetState as unknown as RouterEngine['TargetState'],
  parts: runtimeParts,
  pipeline: runtimePipeline,
} satisfies RouterEngine;

/** Every engine under test; the oracle is the first. */
export const ENGINES: readonly RouterEngine[] = [
  oracle,
  runtimeStateTree,
  runtime,
];

/** The engine's building blocks; throws for an engine without them, which gate() skips. */
export const partsOf = (engine: RouterEngine): EngineParts => {
  if (!engine.parts) throw new Error(`${engine.name} has no parts`);

  return engine.parts();
};

/** The engine's pipeline; throws for an engine without one, which gate() skips. */
export const pipelineOf = (engine: RouterEngine): PipelineKit => {
  if (!engine.pipeline) throw new Error(`${engine.name} has no pipeline`);

  return engine.pipeline();
};

/** `it()` options that skip a case an engine lacks a capability for. */
export const gate = (engine: RouterEngine, needs: readonly Capability[]) => {
  const missing = needs.filter((need) => !engine.capabilities.has(need));

  return { skip: missing.length > 0 && `needs ${missing.join(', ')}` };
};

const TRANSITION_HOOKS = [
  'onBefore',
  'onStart',
  'onFinish',
  'onSuccess',
] as const;

const STATE_HOOKS = ['onExit', 'onRetain', 'onEnter'] as const;

export type HookName =
  | (typeof TRANSITION_HOOKS)[number]
  | (typeof STATE_HOOKS)[number]
  | 'onError';

export interface RouterSnapshot {
  current: string | undefined;
  params: EngineParams;
  url: string;
}

export interface TraceRecorder {
  /** `#<n> <event>` lines in the order they happened; `n` counts transitions from 1. */
  readonly events: string[];
  log(event: string, trans?: EngineTransition): void;
  /** `#<n>`: the transition's number in this trace. */
  label(trans: EngineTransition): string;
  /** Records how a `go()`/`transitionTo()` promise settled. */
  outcome(name: string, promise: Promise<EngineStateRef>): Promise<void>;
  /** Waits until no transition is pending, its BEFORE phase included. */
  settle(): Promise<void>;
  snapshot(): RouterSnapshot;
}

const stateName = (state: EngineStateRef | undefined) =>
  state ? state.name || '(root)' : '?';

export interface RecorderOptions {
  /** The phases the recorder logs, each matching every transition; default all eight. */
  hooks?: readonly HookName[];
}

/**
 * Registers a recording hook on each transition phase and replaces the
 * default error handler, so every engine reports the same trace shape.
 * Failures record their reject type and only the detail a caller authored:
 * a redirect target, the superseding transition, or a thrown Error.
 */
export const recordTrace = (
  engine: RouterEngine,
  router: EngineRouter,
  {
    hooks = [...TRANSITION_HOOKS, ...STATE_HOOKS, 'onError'],
  }: RecorderOptions = {},
): TraceRecorder => {
  const { Rejection, RejectType, TargetState } = engine;

  if (!Rejection || !RejectType || !TargetState)
    throw new Error(`${engine.name} can't record transitions`);

  const events: string[] = [];
  const ids = new Map<EngineTransition, number>();
  const pending = new Set<EngineTransition>();

  const label = (trans: EngineTransition) => {
    let id = ids.get(trans);

    if (id === undefined) {
      id = ids.size + 1;
      ids.set(trans, id);
    }

    return `#${id}`;
  };

  const describe = (failure: Failure | undefined): string => {
    if (failure instanceof Error) return `Error ${failure.message}`;

    if (!failure) return 'none';

    const type =
      failure.type === RejectType.SUPERSEDED && failure.redirected
        ? 'REDIRECTED'
        : RejectType[failure.type];

    const { detail } = failure;

    if (detail instanceof TargetState)
      return `${type} ${detail.name()} ${JSON.stringify(detail.params())}`;

    if (detail instanceof Error) return `${type} ${detail.message}`;

    if (detail instanceof Rejection) return `${type} (${describe(detail)})`;

    const superseding = [...ids.keys()].find((trans) => trans === detail);

    if (superseding) return `${type} by ${label(superseding)}`;

    return type ?? 'unknown';
  };

  const log = (event: string, trans?: EngineTransition) => {
    events.push(trans ? `${label(trans)} ${event}` : event);
  };

  const { transitionService, stateService, globals, urlService } = router;

  transitionService.onBefore(
    {},
    (trans) => {
      label(trans);
      pending.add(trans);
      const done = () => pending.delete(trans);
      trans.promise.then(done, done);
    },
    { priority: Number.MAX_SAFE_INTEGER },
  );

  for (const hook of TRANSITION_HOOKS) {
    if (!hooks.includes(hook)) continue;

    transitionService[hook]({}, (trans) => {
      log(
        `${hook} ${stateName(trans.from())}->${stateName(trans.to())}`,
        trans,
      );
    });
  }

  for (const hook of STATE_HOOKS) {
    if (!hooks.includes(hook)) continue;

    transitionService[hook]({}, (trans, state) => {
      log(`${hook} ${stateName(state)}`, trans);
    });
  }

  if (hooks.includes('onError')) {
    transitionService.onError({}, (trans) => {
      log(`onError ${describe(trans.error())}`, trans);
    });
  }

  stateService.defaultErrorHandler((failure) => {
    log(`defaultErrorHandler ${describe(failure)}`);
  });

  return {
    events,
    log,
    label,
    async outcome(name, promise) {
      try {
        log(`${name} resolved ${stateName(await promise)}`);
      } catch (error) {
        if (!(error instanceof Rejection || error instanceof Error))
          throw error;

        log(`${name} rejected ${describe(error)}`);
      }
    },
    async settle() {
      for (let i = 0; i < 50; i++) {
        await delay();

        if (pending.size === 0 && !globals.transition) return;
      }

      throw new Error('a transition never settled');
    },
    snapshot() {
      return {
        current: globals.current.name,
        params: { ...globals.params },
        url: urlService.url(),
      };
    },
  };
};

/** Resolves after `ms` on the macrotask queue: an async hook's body. */
export const delay = (ms = 0): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));
