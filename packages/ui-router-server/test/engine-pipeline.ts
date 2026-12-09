import {
  Rejection as CoreRejection,
  RejectType as CoreRejectType,
  servicesPlugin,
  TargetState as CoreTargetState,
  UIRouter as CoreRouter,
} from '@uirouter/core';

import { serverLocationPlugin } from '../src/location.ts';
import { Rejection, RejectType } from '../src/runtime-rejection.ts';
import { UIRouter } from '../src/runtime-router.ts';
import { TargetState } from '../src/runtime-target-state.ts';

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type -- a structural slice of core's untyped (`any`) params, details and hook results */

// The async transition pipeline (#2636 R2b) each engine runs without views,
// resolves or url sync: TransitionService, Transition, the globals and the
// StateService slice that follows redirects. The oracle is core with the
// built-in hooks for those subsystems deregistered, synchronous no-ops in the
// resolve hooks' slots and the runtime's dispose, so both engines run the
// same built-ins and take the same microtasks per step.

export type PipelineParams = Readonly<Record<string, unknown>>;

export interface PipelineStateRef {
  readonly name?: string;
}

/** A state declaration as the suites register it. */
export interface PipelineState {
  name: string;
  parent?: string;
  url?: string;
  abstract?: boolean;
  params?: Record<string, unknown>;
  dynamic?: boolean;
  reloadOnSearch?: boolean;
  redirectTo?:
    | string
    | { state?: string; params?: Record<string, unknown> }
    | ((trans: PipelineTransition) => unknown);
  onEnter?: (trans: PipelineTransition, state: PipelineStateRef) => unknown;
  onExit?: (trans: PipelineTransition, state: PipelineStateRef) => unknown;
  onRetain?: (trans: PipelineTransition, state: PipelineStateRef) => unknown;
}

export interface PipelineTarget {
  name(): unknown;
  params(): PipelineParams;
  options(): { readonly reloadState?: unknown };
  exists(): boolean;
  valid(): boolean;
  error(): unknown;
}

export interface PipelineRejection {
  readonly type: number;
  readonly message?: string;
  readonly redirected?: boolean;
  readonly detail?: unknown;
}

export interface PipelineNode {
  readonly state: { readonly name: string };
  readonly paramValues: PipelineParams;
}

export type PipelineTreeChanges = Readonly<
  Record<
    'from' | 'to' | 'retained' | 'exiting' | 'entering',
    readonly PipelineNode[]
  >
>;

export interface PipelineOptions {
  readonly custom?: unknown;
  readonly source?: string;
  readonly reload?: unknown;
  readonly inherit?: boolean;
  readonly location?: unknown;
  readonly supercede?: boolean;
}

/** What a hook returns: `false` aborts, a target redirects. */
// oxlint-disable-next-line anti-slop/no-unknown-type-aliases -- core types a hook's result `any`
export type PipelineHookResult = unknown;

export type PipelineCriterion =
  | string
  | boolean
  | readonly string[]
  | ((state: { readonly name: string }, trans: PipelineTransition) => boolean);

export type PipelineCriteria = {
  to?: PipelineCriterion;
  from?: PipelineCriterion;
  entering?: PipelineCriterion;
  exiting?: PipelineCriterion;
  retained?: PipelineCriterion;
};

export interface PipelineHookOptions {
  priority?: number;
  invokeLimit?: number;
  bind?: unknown;
}

export type PipelineEvent =
  | 'onBefore'
  | 'onStart'
  | 'onExit'
  | 'onRetain'
  | 'onEnter'
  | 'onFinish'
  | 'onSuccess'
  | 'onError';

// Method syntax keeps the callbacks bivariant: core's hooks take core's Transition.
interface HookCallbacks {
  hook(trans: PipelineTransition, state?: PipelineStateRef): PipelineHookResult;
}

/** Registration for the eight transition events: a transition's own, or the service's. */
export type PipelineHooks = {
  readonly [E in PipelineEvent]: (
    criteria: PipelineCriteria,
    callback: HookCallbacks['hook'],
    options?: PipelineHookOptions,
  ) => () => void;
};

export interface PipelineTransition extends PipelineHooks {
  readonly $id: number;
  readonly promise: Promise<unknown>;
  readonly router: unknown;
  from(): PipelineStateRef;
  to(): PipelineStateRef;
  params(pathname?: string): PipelineParams;
  paramsChanged(): PipelineParams;
  entering(): readonly PipelineStateRef[];
  exiting(): readonly PipelineStateRef[];
  retained(): readonly PipelineStateRef[];
  options(): PipelineOptions;
  redirectedFrom(): PipelineTransition | null;
  originalTransition(): PipelineTransition;
  error(): unknown;
  isActive(): boolean;
  valid(): boolean;
  abort(): void;
  ignored(): boolean;
  dynamic(): boolean;
  is(compare: PipelineTransition | { to?: string; from?: string }): boolean;
  treeChanges(): PipelineTreeChanges;
  treeChanges(pathname: keyof PipelineTreeChanges): readonly PipelineNode[];
  targetState(): PipelineTarget;
  run(): Promise<unknown>;
  toString(): string;
}

export interface PipelineGlobals {
  readonly transition?: PipelineTransition | null;
  readonly current: PipelineStateRef;
  readonly $current: { readonly name: string };
  readonly params: PipelineParams;
  readonly lastStartedTransitionId: number;
  readonly successfulTransitions: {
    peekTail(): PipelineTransition | undefined;
  };
  readonly transitionHistory: { peekTail(): PipelineTransition | undefined };
}

export interface PipelineTransitionOptions {
  reload?: boolean | string | { name?: string };
  inherit?: boolean;
  supercede?: boolean;
  custom?: unknown;
  location?: boolean | 'replace';
  source?: 'sref' | 'url' | 'redirect' | 'otherwise' | 'unknown';
  relative?: string;
}

/** The drop-in surface the pipeline suites drive. */
export interface PipelineRouter {
  dispose(): void;
  readonly globals: PipelineGlobals;
  readonly stateRegistry: {
    register(state: PipelineState): unknown;
    /** The registered declaration, which carries the state's hooks. */
    get(name: string): PipelineState | null;
  };
  readonly transitionService: PipelineHooks & {
    onCreate(
      criteria: PipelineCriteria,
      callback: HookCallbacks['hook'],
      options?: PipelineHookOptions,
    ): () => void;
    create(fromPath: unknown, target: PipelineTarget): PipelineTransition;
  };
  readonly stateService: {
    target(
      identifier: string,
      params?: PipelineParams,
      options?: PipelineTransitionOptions,
    ): PipelineTarget;
    transitionTo(
      to: string,
      params?: PipelineParams,
      options?: PipelineTransitionOptions,
    ): Promise<unknown> & { transition?: PipelineTransition };
    getCurrentPath(): unknown;
    defaultErrorHandler(handler?: (error: unknown) => void): unknown;
  };
}

/** One engine's pipeline: a fresh router and the classes failures are read with. */
export interface PipelineKit {
  readonly router: PipelineRouter;
  readonly Rejection: abstract new (...args: never[]) => PipelineRejection;
  readonly RejectType: { readonly [type: number]: string };
  readonly TargetState: abstract new (...args: never[]) => PipelineTarget;
}

/** Core's built-ins for subsystems R2b leaves out: resolves, views, url sync, lazy loading. */
const OUT_OF_SCOPE_HOOKS = [
  'addCoreResolves',
  'eagerResolve',
  'lazyResolve',
  'resolveAll',
  'loadViews',
  'activateViews',
  'updateUrl',
  'lazyLoad',
];

// Core's RESOLVE_HOOK_PRIORITY: the runtime holds the resolve hooks' slots with no-ops.
const RESOLVE_PRIORITY = 1000;

interface CoreRegisteredHook {
  _deregistered: boolean;
}

const coreRouter = () => {
  const router = new CoreRouter();
  router.plugin(servicesPlugin);
  router.plugin(serverLocationPlugin);

  return router;
};

const coreKit = (router: CoreRouter): PipelineKit => ({
  // SAFETY: core's surface is this slice; its any-typed params and results widen it.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's class and the slice share no declared type
  router: router as unknown as PipelineRouter,
  Rejection: CoreRejection,
  RejectType: CoreRejectType,
  TargetState: CoreTargetState,
});

export const oraclePipeline = (): PipelineKit => {
  const router = coreRouter();
  const { transitionService } = router;

  // SAFETY: core keeps each built-in's deregister function, and each event's hooks, on these internal fields.
  const { _deregisterHookFns: builtIns, _registeredHooks: registered } =
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core types the fields' functions as bare `Function`
    transitionService as unknown as {
      _deregisterHookFns: Record<string, () => void>;
      _registeredHooks: Record<string, CoreRegisteredHook[]>;
    };

  for (const name of OUT_OF_SCOPE_HOOKS) builtIns[name]();

  const noop = () => undefined;
  const resolveSlot = { priority: RESOLVE_PRIORITY };
  transitionService.onStart({}, noop, resolveSlot);
  transitionService.onEnter({ entering: () => true }, noop, resolveSlot);
  transitionService.onFinish({}, noop, resolveSlot);

  const kept = new Set(
    Object.entries(registered).flatMap(([event, hooks]) =>
      event === 'onCreate' ? [] : hooks,
    ),
  );

  // Core's dispose drops every other hook; the oracle drops the runtime's set, all but the built-ins after CREATE.
  transitionService.dispose = () => {
    for (const hooks of Object.values(registered))
      for (const hook of [...hooks])
        if (!kept.has(hook)) {
          hook._deregistered = true;
          hooks.splice(hooks.indexOf(hook), 1);
        }
  };

  return coreKit(router);
};

/** Core with every built-in and its own dispose: the stock-core cases check outcomes against it. */
export const stockPipeline = (): PipelineKit => coreKit(coreRouter());

export const runtimePipeline = (): PipelineKit => ({
  // SAFETY: the runtime's surface is this slice; its hook results are typed narrower.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- as above
  router: new UIRouter() as unknown as PipelineRouter,
  Rejection,
  RejectType,
  TargetState,
});

export interface PipelineTrace {
  /** Lines in the order they happened, each transition labelled `#<$id>`. */
  readonly events: string[];
  log(event: string, trans?: PipelineTransition): void;
  /** How a failure reads in a trace: its type, and the detail a caller authored. */
  describe(failure: unknown): string;
  /** Records how a promise settled. */
  outcome(name: string, promise: Promise<unknown>): Promise<void>;
  /** The globals, by name and `$id`. */
  globals(): object;
}

const stateName = (state: PipelineStateRef | undefined) =>
  state ? state.name || '(root)' : '?';

export const ALL_EVENTS: readonly PipelineEvent[] = [
  'onBefore',
  'onStart',
  'onExit',
  'onRetain',
  'onEnter',
  'onFinish',
  'onSuccess',
  'onError',
];

const STATE_EVENTS = new Set<PipelineEvent>(['onExit', 'onRetain', 'onEnter']);

// Rejection and router ids count per process, so a message quoting one differs between engines.
const withoutIds = (text: string) =>
  text
    .replaceAll(/\$id: \d+/g, '$id: N')
    .replaceAll(/UIRouter instance #\d+/g, 'UIRouter instance #N');

/**
 * Logs every event the case asks for, on every transition, and replaces the
 * default error handler, so both engines report the same trace shape.
 */
export const recordPipeline = (
  kit: PipelineKit,
  { events = ALL_EVENTS }: { events?: readonly PipelineEvent[] } = {},
): PipelineTrace => {
  const { router, Rejection, RejectType, TargetState } = kit;
  const lines: string[] = [];

  const label = (trans: PipelineTransition) => `#${trans.$id}`;

  const describe = (failure: unknown): string => {
    if (failure instanceof Error) return `Error ${withoutIds(failure.message)}`;

    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core rejects with Errors, Rejections and strings
    if (typeof failure === 'string') return `"${withoutIds(failure)}"`;

    if (!(failure instanceof Rejection)) return String(failure);

    const type =
      failure.redirected === true ? 'REDIRECTED' : RejectType[failure.type];

    const { detail } = failure;

    if (detail instanceof TargetState)
      return `${type} ${String(detail.name())} ${JSON.stringify(detail.params())}`;

    if (detail instanceof Error || detail instanceof Rejection)
      return `${type} (${describe(detail)})`;

    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a rejection's detail is core's untyped (`any`) value
    if (typeof detail === 'string') return `${type} "${withoutIds(detail)}"`;

    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- as above
    if (detail && typeof detail === 'object' && '$id' in detail)
      return `${type} by #${String(detail.$id)}`;

    // oxlint-disable-next-line typescript/no-base-to-string -- the trace prints any other detail as core would
    return `${type}${detail === undefined ? '' : ` ${String(detail)}`}`;
  };

  const log = (event: string, trans?: PipelineTransition) => {
    lines.push(trans ? `${label(trans)} ${event}` : event);
  };

  const { transitionService, stateService, globals } = router;

  for (const event of events) {
    transitionService[event]({}, (trans, state) => {
      const where = STATE_EVENTS.has(event)
        ? stateName(state)
        : `${stateName(trans.from())}->${stateName(trans.to())}`;

      const failed = event === 'onError' ? ` ${describe(trans.error())}` : '';
      log(`${event} ${where}${failed}`, trans);
    });
  }

  stateService.defaultErrorHandler((failure) => {
    log(`defaultErrorHandler ${describe(failure)}`);
  });

  const id = (trans: PipelineTransition | null | undefined) =>
    trans ? label(trans) : String(trans);

  return {
    events: lines,
    log,
    describe,
    async outcome(name, promise) {
      try {
        const value = await promise;

        const landed =
          // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a transition resolves to its state declaration
          value && typeof value === 'object' && 'name' in value
            ? // SAFETY: a named object here is the state a transition landed on.
              stateName(value as PipelineStateRef)
            : String(value);

        log(`${name} resolved ${landed}`);
      } catch (error) {
        log(`${name} rejected ${describe(error)}`);
      }
    },
    globals: () => ({
      current: stateName(globals.current),
      $current: globals.$current.name,
      params: JSON.stringify(globals.params, (_key, value: unknown) =>
        value === undefined ? '(undefined)' : value,
      ),
      transition: id(globals.transition),
      lastStartedTransitionId: globals.lastStartedTransitionId,
      successful: id(globals.successfulTransitions.peekTail()),
      history: id(globals.transitionHistory.peekTail()),
    }),
  };
};

/** Resolves after `ticks` microtasks: an async hook's body. */
export const ticks = async (count: number): Promise<void> => {
  for (let tick = 0; tick < count; tick++) await Promise.resolve();
};

/** Resolves once the microtask queue drains and timers queued before it run. */
export const drain = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));
