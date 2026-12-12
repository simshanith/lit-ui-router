import * as RejectType from './reject-type.ts';
import type {
  ObservableRouter,
  RouterDeregisterFn,
  RouterHookMatchCriteria,
  RouterParams,
  RouterPathNode,
  RouterRejection,
  RouterResolveEntry,
  RouterStateDeclaration,
  RouterTransition,
} from './router-types.ts';
import {
  errorNameOf,
  messageOf,
  rejectionErrorNameOf,
  rejectionMessageOf,
  rejectionOf,
} from './thrown.ts';
import { timeResolvables } from './resolve-timing.ts';
import { sourceOf } from './transition-source.ts';
import { observeViews } from './views.ts';
import {
  SCHEMA_VERSION,
  type ConfigEvent,
  type RouterEvent,
  type LocationInfo,
  type Outcome,
  type ParamValue,
  type Params,
  type KnownPhase,
  type ResultEvent,
  type Scalar,
  type StateInfo,
  type TransitionOptionsInfo,
} from './event-schema.ts';

export type {
  ObservableRouter,
  ObservableRouterPlugin,
  ObservableTransitionService,
  RouterActiveUIView,
  RouterHookEventName,
  RouterHookMatchCriteria,
  RouterHookRegOptions,
  RouterParam,
  RouterParams,
  RouterPathNode,
  RouterRegisteredHook,
  RouterRejection,
  RouterResolvable,
  RouterStateDeclaration,
  RouterStateHookFn,
  RouterStateObject,
  RouterTargetState,
  RouterTransition,
  RouterTransitionHookFn,
  RouterTransitionOptions,
  RouterTreeChanges,
  RouterViewConfig,
  RouterViewPluginApi,
  RouterViewTuple,
} from './router-types.ts';

export interface ObserveOptions {
  /** Time each resolve by wrapping its `resolveFn`; off by default because it patches core objects. */
  timeResolves?: boolean;
  /** Send a `views` snapshot of the router's `ui-view`s whenever core syncs them; off by default. */
  views?: boolean;
}

type Draft<E> = E extends RouterEvent ? Omit<E, 'v' | 'seq' | 't'> : never;

type Emit = (event: Draft<RouterEvent>) => void;

// Number.MAX_SAFE_INTEGER as a literal: shared source holds no evaluated module state.
const HIGH = 9_007_199_254_740_991;

const LOW = -9_007_199_254_740_991;

// Every target runtime has these; declared here so the module compiles without DOM or node types.
declare const performance: { now(): number };

declare function setTimeout(handler: () => void): void;

const now = (): number => performance.now();

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- an object param value, which the app types
const jsonText = (value: unknown): string => {
  try {
    // JSON.stringify returns undefined for a value whose toJSON returns undefined.
    const text: string | undefined = JSON.stringify(value);

    return text ?? '[unserializable]';
  } catch {
    return '[unserializable]';
  }
};

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a param value, which the app types
const scalarOf = (value: unknown): Scalar => {
  if (value === null || value === undefined) return null;

  if (value instanceof Date)
    return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString();

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- sorting an app's param value into what JSON can hold is this function's job
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return value;
    case 'number':
      return Number.isFinite(value) ? value : String(value);
    case 'bigint':
      return `[bigint ${value}n]`;
    case 'function':
      return '[function]';
    case 'symbol':
      return '[symbol]';
    default:
      return jsonText(value);
  }
};

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a param value, which the app types
const paramValueOf = (value: unknown): ParamValue =>
  Array.isArray(value) ? value.map(scalarOf) : scalarOf(value);

const paramsOf = (params: RouterParams): Params =>
  Object.fromEntries(
    Object.entries(params)
      .filter(([key, value]) => !(key === '#' && value == null))
      .map(([key, value]) => [key, paramValueOf(value)]),
  );

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- core types resolve tokens any
const tokenName = (token: unknown): string =>
  token instanceof Function ? token.name || '[function]' : String(token);

const isResolveList = (
  resolve: RouterStateDeclaration['resolve'],
): resolve is readonly RouterResolveEntry[] => Array.isArray(resolve);

const resolveTokens = (decl: RouterStateDeclaration): string[] => {
  const resolve = decl.resolve;

  return isResolveList(resolve)
    ? resolve.map((entry) =>
        tokenName('token' in entry ? entry.token : entry.provide),
      )
    : Object.keys(resolve ?? {});
};

interface NamedTarget {
  state?: string | RouterStateDeclaration;
}

type DsrProp =
  | boolean
  | string
  | ((...args: never[]) => void)
  | { default?: string | NamedTarget };

// The @uirouter/dsr and @uirouter/sticky-states declaration properties, which core does not declare.
interface PluginDeclaration extends RouterStateDeclaration {
  dsr?: DsrProp;
  deepStateRedirect?: DsrProp;
  sticky?: boolean;
}

type DeclaredTarget =
  | RouterStateDeclaration['redirectTo']
  | NamedTarget
  | boolean
  | ((...args: never[]) => void);

// Type guards over the declaration's own union: a name, a target, a target literal or a function.
const isName = (
  value: DeclaredTarget | NamedTarget['state'],
): value is string => typeof value === 'string';

type TargetData = Exclude<
  Extract<DeclaredTarget, object>,
  (...args: never[]) => void
>;

const isTargetData = (target: DeclaredTarget): target is TargetData =>
  typeof target === 'object' && target !== null;

const isDeclaration = (
  state: NamedTarget['state'],
): state is RouterStateDeclaration => typeof state === 'object' && state !== null;

// A target literal declares no name() method, so an object with one is the TargetState member (core's TargetState.isDef, turned around).
const isTargetState = (
  target: TargetData,
): target is TargetData & { name(): string } =>
  'name' in target && typeof target.name === 'function';

// A target is named only when the declaration holds it as data; a function's result is unknown until it runs.
const staticTarget = (target: DeclaredTarget): string | null => {
  if (isName(target)) return target;

  if (!isTargetData(target)) return null;

  if (isTargetState(target)) return target.name();

  if (!('state' in target)) return null;

  // A TargetState's state is its state() method, which the name() check took.
  const { state } = target;

  if (isName(state)) return state;

  return isDeclaration(state) ? (state.name ?? null) : null;
};

const dsrOf = (decl: PluginDeclaration): StateInfo['dsr'] => {
  const prop = decl.deepStateRedirect || decl.dsr;

  if (!prop) return undefined;

  return {
    default: staticTarget(
      // oxlint-disable-next-line anti-slop/no-runtime-typeof -- the plugin's own union: a config object or a bare target
      typeof prop === 'object' ? prop.default : prop,
    ),
  };
};

const describeState = (
  router: ObservableRouter,
  decl: PluginDeclaration,
): StateInfo => {
  const name = decl.name ?? '';
  const future = name.endsWith('.**');
  const bare = future ? name.slice(0, -3) : name;
  const dot = bare.lastIndexOf('.');

  const declaredParent =
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- the declaration's own union: a name or a parent declaration
    typeof decl.parent === 'string' ? decl.parent : decl.parent?.name;

  // TargetState.$state() is the public route to the built StateObject.
  const object = router.stateService.target(name).$state();

  // The own params, as core's parameters({ inherit: false }): a headless StateObject has no parameters().
  const params = Object.values(object?.params ?? {})
    .filter((param) => param.id !== '#')
    .map((param) => ({
      id: param.id,
      type: param.type.name,
      optional: param.isOptional,
      dynamic: param.dynamic,
      array: param.array ?? false,
      inherit: param.inherit,
      squash: param.squash ?? false,
    }));

  const redirectTo = staticTarget(decl.redirectTo);
  const dsr = dsrOf(decl);

  return {
    name,
    parent: declaredParent ?? (dot === -1 ? null : bare.slice(0, dot)),
    url: decl.url ?? null,
    params,
    resolves: resolveTokens(decl),
    future,
    abstract: Boolean(decl.abstract),
    redirects: decl.redirectTo !== undefined,
    ...(redirectTo !== null && { redirectTo }),
    ...(dsr && { dsr }),
    ...(decl.sticky && { sticky: true }),
  };
};

const locationKind = (plugin: string | null): LocationInfo['kind'] => {
  if (!plugin) return 'other';

  if (/hash/i.test(plugin)) return 'hash';

  if (/pushstate/i.test(plugin)) return 'pushState';

  if (/memory/i.test(plugin)) return 'memory';

  return 'other';
};

// Headless routers omit urlService, and url-rules without a location plugin throw on location config getters.
const readOr = <T>(read: () => T | undefined, fallback: T): T => {
  try {
    return read() ?? fallback;
  } catch {
    return fallback;
  }
};

const readConfig = (router: ObservableRouter): Draft<ConfigEvent> => {
  const config = router.urlService?.config;
  const installed = router.getPlugin();
  const plugins = installed.map((plugin) => plugin.name);

  // Location plugins are the ones that carry a `service`; the plugin type does not declare it.
  const location =
    installed.find((plugin) => 'service' in plugin && 'configuration' in plugin)
      ?.name ?? null;

  return {
    type: 'config',
    location: {
      kind: locationKind(location),
      plugin: location,
      baseHref: readOr(() => config?.baseHref(), ''),
      hashPrefix: readOr(() => config?.hashPrefix(), ''),
      html5Mode: readOr(() => config?.html5Mode(), false),
    },
    strictMode: readOr(() => config?.strictMode(), true),
    caseInsensitive: readOr(() => config?.caseInsensitive(), false),
    plugins,
  };
};

const optionsOf = (trans: RouterTransition): TransitionOptionsInfo => {
  const options = trans.options();
  const reload = options.reload;

  return {
    source: sourceOf(options),
    location: options.location ?? true,
    reload:
      // oxlint-disable-next-line anti-slop/no-runtime-typeof -- the option's own union: a flag, a state name or a state
      typeof reload === 'object' && reload !== null
        ? String(reload.name)
        : (reload ?? false),
    inherit: options.inherit ?? true,
    supercede: options.supercede ?? true,
  };
};

// Core's enum widened to its number, to compare with the mirrored constants.
const typeOf = (rejection: RouterRejection): number => rejection.type;

const outcomeOf = (error: RouterRejection): Outcome => {
  switch (typeOf(error)) {
    case RejectType.SUPERSEDED:
      return error.redirected ? 'redirected' : 'superseded';
    case RejectType.ABORTED:
      return 'aborted';
    case RejectType.IGNORED:
      return 'ignored';
    case RejectType.INVALID:
      return 'invalid';
    default:
      return 'error';
  }
};

// Core's invalid-transition hook throws `trans.error()` as a plain Error's message, so the rejection arrives as an error.
const invalidOf = (
  trans: RouterTransition,
  error: RouterRejection,
): RouterRejection | null => {
  if (typeOf(error) !== RejectType.ERROR) return null;

  const invalid = trans.error();

  if (!invalid || typeOf(invalid) !== RejectType.INVALID) return null;

  const thrown: unknown = error.detail;

  return thrown instanceof Error &&
    thrown.message.includes(String(invalid.detail))
    ? invalid
    : null;
};

const invalidParamsOf = (trans: RouterTransition): string[] => {
  const values = trans.params();

  // The target's params with its ancestors', as core's $to().parameters(), read from the path both cores build.
  return trans
    .treeChanges('to')
    .flatMap((node) => node.paramSchema)
    .filter((param) => !param.validates(values[param.id]))
    .map((param) => param.id);
};

/* oxlint-disable anti-slop/no-unknown-parameters -- param values are untyped in both cores */
// Core's ParamType.equals, else its loose default: a headless param type may declare none.
const paramChanged = (
  type: { equals?(left: unknown, right: unknown): boolean },
  left: unknown,
  right: unknown,
): boolean =>
  // oxlint-disable-next-line eqeqeq -- core's default equals compares loosely
  !(type.equals ? type.equals(left, right) : left == right);
/* oxlint-enable anti-slop/no-unknown-parameters */

// Core's Transition.dynamic(), from the tree changes both cores build: no state enters or exits and a dynamic param changed.
const dynamicOf = (trans: RouterTransition): boolean => {
  const { to, from, entering, exiting } = trans.treeChanges();

  if (trans.options().reload || entering.length > 0 || exiting.length > 0)
    return false;

  return to.some((node, index) =>
    node.paramSchema.some(
      (param) =>
        param.dynamic &&
        paramChanged(
          param.type,
          node.paramValues[param.id],
          from[index]?.paramValues[param.id],
        ),
    ),
  );
};

type Settled = Omit<Draft<ResultEvent>, 'type' | 'id'>;

// What a rejection says, read from core's own objects rather than its printed form.
const settledOf = (
  trans: RouterTransition,
  error: RouterRejection,
): Settled => {
  const invalid = invalidOf(trans, error);

  if (invalid) {
    const invalidParams = invalidParamsOf(trans);

    return {
      outcome: 'invalid',
      message: rejectionMessageOf(invalid),
      ...(invalidParams.length && { invalidParams }),
    };
  }

  const outcome = outcomeOf(error);
  const detail: unknown = error.detail;

  // Core says why it aborted: a hook returned false, or the router was disposed; abort() gives no reason.
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's abort reason is a string or nothing
  if (outcome === 'aborted' && typeof detail === 'string')
    return { outcome, message: detail };

  if (outcome !== 'error' && outcome !== 'invalid') return { outcome };

  const errorName = rejectionErrorNameOf(error);

  return {
    outcome,
    message: rejectionMessageOf(error),
    ...(errorName !== undefined && { errorName }),
  };
};

// Core normalises a hook's errors, but a match criterion that throws rejects the promise with the raw value.
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a transition's rejection reason, which core types any
const failedOf = (trans: RouterTransition, reason: unknown): Settled => {
  const rejection = rejectionOf(reason);

  if (rejection) return settledOf(trans, rejection);

  const thrown: unknown = reason ?? 'rejected';
  const errorName = errorNameOf(thrown);

  return {
    outcome: 'error',
    message: messageOf(thrown),
    ...(errorName !== undefined && { errorName }),
  };
};

const names = (nodes: readonly RouterPathNode[]): string[] =>
  nodes.flatMap((node) => (node.state.name ? [node.state.name] : []));

// Observes one router through public hooks and calls `listener` with JSON-safe events; returns the disposer.
export const observe = (
  router: ObservableRouter,
  listener: (event: RouterEvent) => void,
  { timeResolves = false, views = false }: ObserveOptions = {},
): (() => void) => {
  let seq = 0;

  const emit: Emit = (draft) =>
    listener({ v: SCHEMA_VERSION, seq: ++seq, t: now(), ...draft });

  const started: { id: number; redirectedFrom: number | null }[] = [];
  // Ids in the order they left the before phase, the order core makes each the current transition.
  const began: number[] = [];
  let lastConfig = '';

  const emitConfig = () => {
    const config = readConfig(router);
    const key = JSON.stringify(config);

    if (key === lastConfig) return;
    lastConfig = key;
    emit(config);
  };

  const emitStates = () =>
    emit({
      type: 'states',
      states: router.stateRegistry
        .get()
        .filter((decl) => decl.name)
        .map((decl) => describeState(router, decl)),
    });

  const emitCurrent = () =>
    emit({
      type: 'current',
      name: router.globals.current.name ?? '',
      params: paramsOf(router.globals.params),
    });

  emitConfig();
  emitStates();
  emitCurrent();

  const stopViews = views ? observeViews(router, emit) : undefined;

  // A redirect's origin rejects before its successor starts, so its result waits for the successor or a task.
  const pendingRedirects = new Map<number, () => void>();

  // Core's superseded detail is whichever transition is current when this one notices: possibly a later one, or none.
  const takenOverBy = (outcome: Outcome, id: number): number | undefined => {
    if (outcome === 'redirected')
      return started.find((s) => s.redirectedFrom === id)?.id;

    if (outcome !== 'superseded') return undefined;

    // An id that has left the window has no known successor.
    const index = began.indexOf(id);

    return index === -1 ? undefined : began[index + 1];
  };

  const settle = (trans: RouterTransition, settled: Settled) => {
    const id = trans.$id;

    const send = () => {
      pendingRedirects.delete(id);

      const by = takenOverBy(settled.outcome, id);

      emit({
        type: 'result',
        id,
        ...settled,
        ...(by !== undefined && { by }),
      });
    };

    if (settled.outcome !== 'redirected') {
      send();

      return;
    }

    pendingRedirects.set(id, send);
    setTimeout(() => pendingRedirects.get(id)?.());
  };

  const service = router.transitionService;
  const deregister: (() => void)[] = [];

  // SAFETY: core types every hook deregistration as Function; each takes no arguments
  const add = (fn: RouterDeregisterFn) => deregister.push(fn as () => void);

  const mark =
    (phase: KnownPhase, edge: 'start' | 'end') =>
    (trans: RouterTransition, state?: RouterStateDeclaration) => {
      // State hooks also fire for the unnamed root state; it is not a row anywhere.
      if (state && !state.name) return;

      // The lowest-priority before hook runs after core's ignore and validity checks, just before core makes the transition current.
      if (phase === 'before' && edge === 'end') {
        began.push(trans.$id);

        if (began.length > 256) began.shift();
      }

      emit({
        type: 'phase',
        id: trans.$id,
        phase,
        edge,
        state: state?.name || null,
      });
    };

  const bracket = (
    register: typeof service.onStart | typeof service.onEnter,
    phase: KnownPhase,
    criteria: RouterHookMatchCriteria = {},
  ) => {
    add(
      register.call(service, criteria, mark(phase, 'start'), {
        priority: HIGH,
      }),
    );
    add(
      register.call(service, criteria, mark(phase, 'end'), { priority: LOW }),
    );
  };

  add(
    service.onBefore(
      {},
      (trans) => {
        emitConfig();
        const changes = trans.treeChanges();
        const redirectedFrom = trans.redirectedFrom()?.$id ?? null;
        started.push({ id: trans.$id, redirectedFrom });

        if (started.length > 256) started.shift();

        if (redirectedFrom !== null) pendingRedirects.get(redirectedFrom)?.();
        emit({
          type: 'transition',
          id: trans.$id,
          from: trans.from().name ?? '',
          to: trans.to().name ?? '',
          fromParams: paramsOf(trans.params('from')),
          toParams: paramsOf(trans.params('to')),
          entering: names(changes.entering),
          exiting: names(changes.exiting),
          retained: names(changes.retained),
          redirectedFrom,
          options: optionsOf(trans),
          dynamic: dynamicOf(trans),
        });
        trans.promise.then(
          () => settle(trans, { outcome: 'success' }),
          // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a transition's rejection reason, which core types any
          (reason: unknown) => settle(trans, failedOf(trans, reason)),
        );
      },
      { priority: HIGH + 1 },
    ),
  );

  if (timeResolves)
    add(
      service.onStart(
        {},
        (trans) => {
          for (const node of trans.treeChanges('to'))
            timeResolvables(trans, node, now, emit);
        },
        { priority: HIGH },
      ),
    );

  bracket(service.onBefore, 'before');
  bracket(service.onStart, 'start');
  bracket(service.onExit, 'exit', { exiting: () => true });
  bracket(service.onRetain, 'retain', { retained: () => true });
  bracket(service.onEnter, 'enter', { entering: () => true });
  bracket(service.onFinish, 'finish');
  bracket(service.onSuccess, 'success');
  bracket(service.onError, 'error');

  add(service.onSuccess({}, emitCurrent, { priority: LOW }));
  add(router.stateRegistry.onStatesChanged(emitStates));
  // ui-router-runtime keeps onInvalid on its onInvalidPlugin, so a headless router may lack it.
  const states = router.stateService;

  // Returning undefined leaves core's onInvalid chain unchanged.
  if (states.onInvalid)
    add(
      states.onInvalid((to, from) => {
        emit({
          type: 'invalid',
          // name() returns the state object for the root state, whose name is empty.
          from: from?.$state()?.name ?? router.globals.current.name ?? '',
          to: to?.name() ?? '',
          toParams: paramsOf(to?.params() ?? {}),
        });

        return undefined;
      }),
    );

  return () => {
    stopViews?.();
    deregister.splice(0).forEach((fn) => fn());
  };
};
