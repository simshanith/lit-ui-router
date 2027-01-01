// The simulate strategy over the router its entry builds: only the ui-router-server/strategies/* entries reach this module, and it imports neither router, so one enters a bundle only through the caller's loader.

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- a hook's result and a build's error are the caller's untyped values */

import type { RouterParams } from '@repo/router-types';

import { readyHeadlessRouter } from './headless-router.ts';
import type { HeadlessRouter, MatchedState } from './headless-router.ts';
import { decodeUrl } from './malformed-url.ts';
import type { RedirectStatusCode, UrlPatternCompiler } from './redirects.ts';
import { bindLocals } from './locals.ts';
import type { Locals, ResolveOptions } from './locals.ts';
import { createRouterPool } from './router-pool.ts';
import type { PooledRouter, RouterPool } from './router-pool.ts';
import type {
  SimulateHookCriteria,
  SimulateHookOptions,
  SimulateHookSignatures,
  SimulateState,
  SimulateTransition,
  SimulateTransitionService,
} from './mount-hooks.ts';
import { markGuarded } from './guard-marks.ts';
import { deniedVerdict, guardedVerdict } from './guarded-verdicts.ts';
import {
  malformedUrlVerdict,
  markedVerdict,
  notFoundVerdict,
  otherwiseVerdict,
  redirectVerdict,
  respelledVerdict,
  shellVerdict,
  toTarget,
} from './server-router.ts';
import type {
  DelegateVerdict,
  Mount,
  ResponseVerdict,
  SimulateTier,
  Verdict,
} from './server-router.ts';
import { onOrigin } from './trailing-slash.ts';

// Transitions settle in microtasks; the timer is only a degrade-to-shell net.
const SETTLE_TIMEOUT_MS = 100;

// Set only for the synchronous sync() call, during which core creates the request's transition.
let pendingLocals: { locals: Locals } | undefined;

/** One request's use of a setup router. */
interface Replay {
  /** The last transition created: the request's own, the tail of its redirects, or one a hook started. */
  last?: SimulateTransition;
  /** The first value a setup hook or criterion threw, on any of them. */
  threw?: { readonly error: unknown };
  /** Resolves once every transition created so far has settled. */
  settled?: Promise<unknown>;
}

const replays = new WeakMap<HeadlessRouter, Replay>();

// Each setup router's transition, and the replay it was created in; one is bound and tracked once, as it enters.
const replayOf = new WeakMap<SimulateTransition, Replay>();

// Transitions a setup hook redirected by returning a target; the router's own redirectTo hook never lands here.
const hookMoved = new WeakSet<SimulateTransition>();

const note = (transition: SimulateTransition, error: unknown): never => {
  // SAFETY: a probe of any value. A getter that throws here leaves the error unnoted, so the request gets the shell, as on core.
  const { $id, type } = Object(error) as { $id?: unknown; type?: unknown };

  // The router's own abort Rejection (type 3) is a hook's denial, as `false` is; any other is a failure.
  if (error instanceof Error || $id === undefined || type !== 3)
    // SAFETY: an onCreate hook or criterion, the first to see a transition, prepares it.
    replayOf.get(transition)!.threw ??= { error };

  throw error;
};

// Runs a setup function for a transition, noting what it throws.
const noting = <T>(transition: SimulateTransition, run: () => T): T => {
  try {
    return run();
  } catch (error) {
    return note(transition, error);
  }
};

// What each router tests a hook's result with: `instanceof` its own TargetState, so a look-alike is no redirect here either.
type IsTarget = (result: unknown) => boolean;

const targetTest = (router: HeadlessRouter): IsTarget => {
  const TargetState = router.stateService.target('').constructor;

  return (result) => result instanceof TargetState;
};

// Both routers take any object with a `then` method as async.
const isPromise = (value: unknown): value is PromiseLike<unknown> =>
  // SAFETY: a non-null object may be probed for `then`.
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { then?: unknown }).then === 'function';

// Hook options as both routers take them; `bind` is the callback's `this`.
interface HookOptions extends SimulateHookOptions {
  bind?: unknown;
}

type HookCallback = (
  transition: SimulateTransition,
  ...rest: never[]
) => unknown;

// What core takes, past the types: nullish criteria match every transition there, and throw in the runtime.
type AnyCriteria = SimulateHookCriteria | null | undefined;

// A tracked hook's registration, on a transition service or a transition; each router types the callback as its own.
type RegisterHook = (
  criteria: AnyCriteria,
  callback: HookCallback,
  options?: HookOptions,
) => unknown;

const REDIRECTING_HOOKS = [
  'onBefore',
  'onStart',
  'onExit',
  'onRetain',
  'onEnter',
  'onFinish',
] as const;

// The last two can't redirect, and the router ignores what they throw but not what their criteria do.
const TRACKED_HOOKS = [...REDIRECTING_HOOKS, 'onSuccess', 'onError'] as const;

type TrackedHook = (typeof TRACKED_HOOKS)[number];

type HookRegistry = Record<TrackedHook, RegisterHook>;

const redirects = (name: TrackedHook): boolean =>
  // SAFETY: each redirecting hook is a tracked one.
  (REDIRECTING_HOOKS as readonly TrackedHook[]).includes(name);

// A router calls a hook with its options' `bind` as `this`, so the wrapper does too.
const tracked =
  (
    callback: HookCallback,
    options: HookOptions | undefined,
    isTarget: IsTarget,
  ): HookCallback =>
  (transition, ...rest) => {
    const noted = (result: unknown): unknown => {
      if (isTarget(result)) hookMoved.add(transition);

      return result;
    };

    return noting(transition, () => {
      const result: unknown = callback.call(options?.bind, transition, ...rest);

      return isPromise(result)
        ? Promise.resolve(result).then(noted, (error: unknown) =>
            note(transition, error),
          )
        : noted(result);
    });
  };

type Criterion = SimulateHookCriteria[keyof SimulateHookCriteria];

const isPredicate = (
  criterion: Criterion,
): criterion is SimulateHookSignatures['match'] =>
  typeof criterion === 'function';

// Core reads any other criterion as globs, by its live `length`, holes included and a Set's or a number's as none; the runtime calls its `some`.
const asGlobs = (criterion: readonly string[]): readonly string[] =>
  new Proxy<readonly string[]>([], {
    get: (_, key) =>
      key === 'some'
        ? (matches: (glob: string | undefined) => boolean) => {
            for (let index = 0; index < criterion.length; index++)
              if (matches(criterion[index])) return true;

            return false;
          }
        : // SAFETY: a router reads the length and entries of any value but undefined.
          criterion[key as never],
  });

// The runtime reads these as core does, but for `undefined`, which matches nothing there and throws on core.
const isPlain = (
  criterion: Criterion,
): criterion is string | boolean | undefined =>
  typeof criterion === 'string' ||
  typeof criterion === 'boolean' ||
  criterion === undefined;

// A criterion runs as its hooks are matched, outside the router's handling of a hook's throw.
const trackedCriteria = (
  criteria: AnyCriteria,
  prepare?: (transition: SimulateTransition) => void,
): SimulateHookCriteria =>
  Object.fromEntries(
    Object.entries({ ...criteria }).map(([path, criterion]) => [
      path,
      isPredicate(criterion)
        ? (state?: SimulateState, transition?: SimulateTransition) => {
            // SAFETY: both routers pass a predicate its transition.
            prepare?.(transition!);

            return noting(transition!, () => criterion(state, transition));
          }
        : isPlain(criterion)
          ? criterion
          : asGlobs(criterion),
    ]),
  );

// The router registered its own redirectTo hook at construction, so from here on only setup's hooks pass through tracked(), on the service or a transition.
const trackHooks = (
  registry: SimulateTransition | SimulateTransitionService,
  isTarget: IsTarget,
): void => {
  // SAFETY: both routers' transition service and transition carry every tracked hook's registration method.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the public surface leaves a transition's own hooks out
  const hooks = registry as unknown as HookRegistry;

  for (const name of TRACKED_HOOKS) {
    const register = hooks[name].bind(registry);

    hooks[name] = (criteria, callback, options) =>
      register(
        trackedCriteria(criteria),
        redirects(name) ? tracked(callback, options, isTarget) : callback,
        options,
      );
  }
};

// A setup onCreate hook prepares its transition first, so it reads locals and its own hooks are tracked whatever its priority.
const prepareFirst = (
  service: SimulateTransitionService,
  prepare: (transition: SimulateTransition) => void,
): void => {
  const onCreate = service.onCreate.bind(service);

  service.onCreate = (criteria, callback, options?: HookOptions) =>
    onCreate(
      // Its criteria run before any onCreate hook, the one that prepares included.
      trackedCriteria(criteria, prepare),
      (transition) => {
        prepare(transition);

        // A rejected promise from an onCreate hook is the router's to report.
        return noting(transition, () =>
          callback.call(options?.bind, transition),
        );
      },
      options,
    );
};

/** Builds the bare router a mount's states register on: a location and url rules, and no states. */
type CreateRouter = () => HeadlessRouter;

const buildHeadlessRouter = (
  createRouter: CreateRouter,
  mount: Mount,
): HeadlessRouter => {
  const router = createRouter();
  readyHeadlessRouter(router, {
    states: mount.config.routes,
    config: mount.config.config,
    // SAFETY: compileMount rejects a 'simulate' mount whose compiler has no plugin.
    urlPattern: mount.config.urlPattern as UrlPatternCompiler | undefined,
  });

  // The real rule, replayed: otherwise() only fires when no other rule
  // matches, and the url-less target leaves the memory location unmoved.
  if (mount.config.otherwise) {
    const state = mount.config.otherwise.state;
    router.urlService.rules.otherwise(() => ({ state }));
  }

  for (const rule of mount.config.redirects ?? []) {
    const to = toTarget(rule.to);

    if (rule.pattern instanceof RegExp) {
      router.urlService.rules.when(rule.pattern, () => ({
        state: to.state,
        params: to.params,
      }));
    } else {
      router.urlService.rules.when(rule.pattern, (match) => ({
        state: to.state,
        // SAFETY: a pattern rule's match is its url matcher's RouterParams.
        params: { ...(match as RouterParams), ...to.params },
      }));
    }
  }

  if (mount.config.setup) {
    const isTarget = targetTest(router);

    const prepare = (transition: SimulateTransition): void => {
      if (replayOf.has(transition)) return;
      // None yet for a transition setup itself starts.
      const replay = replays.get(router) ?? {};
      replay.last = transition;
      replay.settled = Promise.allSettled([
        replay.settled,
        // SAFETY: both routers' transitions carry it; the public surface leaves it out.
        (transition as SimulateTransition & { promise: Promise<unknown> })
          .promise,
      ]);
      replayOf.set(transition, replay);

      if (pendingLocals) bindLocals(transition, pendingLocals.locals);
      trackHooks(transition, isTarget);
    };

    // Once per build; a redirect reads its original's binding.
    router.transitionService.onCreate({}, prepare, {
      priority: Number.MAX_SAFE_INTEGER,
    });
    trackHooks(router.transitionService, isTarget);
    prepareFirst(router.transitionService, prepare);
    mount.config.setup(router);
  }

  return router;
};

/** What a request rejects with when its mount's router fails to build, or for a setup hook's throw that is no Error; `what` says which. */
type MountFailure = (mount: Mount, error: unknown, what: string) => Error;

/** One mount's routers, one per request. */
interface MountPool {
  /** Null when the router fails to build on a strategy that degrades that to the shell. */
  checkOut(): PooledRouter | null;
  warm(count: number): void;
  /** Undefined on a strategy that answers the shell for either. */
  readonly failure: MountFailure | undefined;
}

const createMountPool = (
  createRouter: CreateRouter,
  mount: Mount,
  failure: MountFailure | undefined,
): MountPool => {
  const pool: RouterPool = createRouterPool();
  const build = () => buildHeadlessRouter(createRouter, mount);

  return {
    checkOut() {
      try {
        return pool.checkOut(build);
      } catch (error) {
        if (failure) throw failure(mount, error, "couldn't build its router");

        return null;
      }
    },
    warm: (count) => pool.warm(build, count),
    failure,
  };
};

const prewarmPools = (
  mounts: Mount[],
  poolOf: (mount: Mount) => MountPool,
): void => {
  for (const mount of mounts) {
    try {
      poolOf(mount).warm(mount.prewarm);
    } catch {
      // That mount's requests build on demand, as they do without prewarm.
    }
  }
};

// Transitions settle in microtasks; the timer is only a degrade-to-shell net.
const settledWithinTimeout = (settled: Promise<boolean>): Promise<boolean> => {
  let timer: ReturnType<typeof setTimeout> | undefined;

  return Promise.race([
    settled,
    new Promise<false>((expire) => {
      timer = setTimeout(() => expire(false), SETTLE_TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(timer));
};

// The state a url rule belongs to, when it is a state's own url rule.
const ruleState = (rule: {
  readonly type: string;
  readonly state?: MatchedState;
}): MatchedState | undefined =>
  rule.type === 'STATE' ? rule.state : undefined;

const matchUrl = (router: HeadlessRouter, subpath: string) =>
  router.urlService.match({ path: subpath, search: {}, hash: '' });

// The url's own state, as the matcher reads it; a pattern rule's match has none.
const urlState = (
  router: HeadlessRouter,
  subpath: string,
): MatchedState | undefined => {
  const matched = matchUrl(router, subpath);

  return matched ? ruleState(matched.rule) : undefined;
};

// The url's own state's redirect status; a pattern rule's match has none.
const matchedStatus = (
  router: HeadlessRouter,
  subpath: string,
): RedirectStatusCode | undefined =>
  urlState(router, subpath)?.self.redirectStatusCode;

// Observed, not inferred: a step of the redirect chain a setup hook made, whatever state it names.
const hookRedirected = (router: HeadlessRouter): boolean => {
  for (
    let from = replays.get(router)?.last?.redirectedFrom();
    from;
    from = from.redirectedFrom()
  )
    if (hookMoved.has(from)) return true;

  return false;
};

// A setup hook redirected the request: where it landed, or the denied shell for an unmoved landing on that state.
const guardVerdict = (
  router: HeadlessRouter,
  mount: Mount,
  subpath: string,
  landed: string,
): Verdict => {
  if (landed !== subpath) return guardedVerdict(mount, landed);
  const { $current, params } = router.globals;

  const denied = mount.config.denied?.state;

  // A request for the denied state's own url is that page, so a hook re-targeting it answers as on a mount without denied.
  if ($current.name === denied && urlState(router, subpath)?.name !== denied)
    return deniedVerdict(mount);
  // A url-less landing has no url to send the browser to; the client shows it at this url.
  const target = $current.url?.format(params);

  const located =
    target === null || target === undefined ? subpath : onOrigin(target);

  return located === subpath
    ? markGuarded(shellVerdict(mount))
    : guardedVerdict(mount, located);
};

// Core creates the url's transition synchronously inside sync(), so the pending slot binds it and no other.
const syncWith = (
  router: HeadlessRouter,
  bound: { locals: Locals } | undefined,
): void => {
  pendingLocals = bound;

  try {
    router.urlService.sync();
  } finally {
    pendingLocals = undefined;
  }
};

// Verdicts decided by url matching alone; a marked state never transitions here, so its resolves never block the verdict.
const matchedVerdict = (
  router: HeadlessRouter,
  mount: Mount,
  subpath: string,
): Verdict | null => {
  const matched = matchUrl(router, subpath);

  if (!matched) return notFoundVerdict(mount);
  const state = ruleState(matched.rule)?.name;

  if (state === undefined) return null;

  // SAFETY: a StateRule's match is its url matcher's RouterParams.
  const params = matched.match as RouterParams;

  return markedVerdict(mount, subpath, { state, params });
};

// A denied 404 answers before the respelling, so the 308 never shows that a hidden area exists.
const guardsFirst = (mount: Mount): boolean =>
  mount.config.denied?.status === 404 ||
  mount.config.config?.trailingSlash?.afterGuard === true;

// The state whose slash policy respells the url: its own, so a refused url's 308 comes before its guard's answer, unless the mount answers its guard first; a guard's landing never respells a pattern rule's url.
const respellingState = (
  router: HeadlessRouter,
  mount: Mount,
  subpath: string,
  guarded: boolean,
): string | undefined => {
  if (!guarded)
    return urlState(router, subpath)?.name ?? router.globals.$current.name;

  return guardsFirst(mount) ? undefined : urlState(router, subpath)?.name;
};

// The verdict for where a settled transition landed.
const settledVerdict = (
  router: HeadlessRouter,
  mount: Mount,
  subpath: string,
): Verdict => {
  const guarded = hookRedirected(router);

  // A transition that settled on the otherwise state IS the 404 page.
  if (router.globals.current.name === mount.config.otherwise?.state)
    return guarded
      ? markGuarded(otherwiseVerdict(mount))
      : otherwiseVerdict(mount);
  // The memory location only moves when the client's address bar would:
  // core skips the url push for url-sourced transitions.
  const landed = onOrigin(router.urlService.url());

  if (landed !== subpath && !guarded)
    return redirectVerdict(mount, landed, matchedStatus(router, subpath));
  const own = respellingState(router, mount, subpath, guarded);

  const respelled =
    own === undefined ? null : respelledVerdict(mount, subpath, own);

  return (
    respelled ??
    (guarded
      ? guardVerdict(router, mount, subpath, landed)
      : shellVerdict(mount))
  );
};

// Every answer that needs no transition, a url its route cannot decode included: a mount that reads locals awaits them after all of these.
const untransitionedVerdict = (
  router: HeadlessRouter,
  mount: Mount,
  subpath: string,
): Verdict | null => {
  try {
    const matched = decodeUrl(() => matchedVerdict(router, mount, subpath));

    if ('malformed' in matched) return malformedUrlVerdict(mount);
    const decided = matched.value;

    return decided?.kind === 'response' || decided?.kind === 'delegate'
      ? (respelledVerdict(mount, subpath, decided.state) ?? decided)
      : decided;
  } catch {
    // Matching can throw synchronously; degrade to the shell, as the replay does.
    return shellVerdict(mount);
  }
};

// Whether the first of the request's transitions to settle succeeded. With a replay, a failure waits for the rest, whose hooks may yet throw.
const answered = async (
  settled: Promise<boolean>,
  replay: Replay | undefined,
): Promise<boolean> => {
  const succeeded = await settled;
  let seen: unknown;

  while (replay && !succeeded && !replay.threw && seen !== replay.settled)
    await (seen = replay.settled);

  return succeeded;
};

const replayedVerdict = async (
  pooled: PooledRouter,
  mount: Mount,
  subpath: string,
  bound: { locals: Locals } | undefined,
  failure: MountFailure | undefined,
): Promise<Verdict> => {
  const { router } = pooled;
  const replay: Replay = {};
  replays.set(router, replay);

  try {
    const settled = answered(pooled.nextSettled(), failure && replay);
    router.urlService.url(subpath);
    syncWith(router, bound);

    // Failed and timed-out transitions degrade to the shell — the client
    // router re-runs them with its full configuration; never a wrong redirect.
    if (await settledWithinTimeout(settled))
      return settledVerdict(router, mount, subpath);
  } catch {
    // Matching and sync can throw synchronously; degrade to the shell —
    // the client router re-runs the url with its full configuration —
    // never a wrong redirect or a spurious 404.
  }

  // A transition that succeeded has answered by now, whatever one it superseded threw.
  if (failure && replay.threw) {
    const { error } = replay.threw;

    throw error instanceof Error
      ? error
      : failure(mount, error, 'has a hook that threw');
  }

  return shellVerdict(mount);
};

const simulateVerdict = async (
  pool: MountPool,
  mount: Mount,
  subpath: string,
  locals: ResolveOptions['locals'],
): Promise<Verdict> => {
  const pooled = pool.checkOut();

  if (pooled === null) return shellVerdict(mount);

  const decided = untransitionedVerdict(pooled.router, mount, subpath);

  if (decided !== null) return decided;

  // Only a mount with setup hooks reads locals. Awaited right before the transition that reads them; the router is this request's alone, so no other waits on the host's I/O.
  const bound =
    mount.config.setup && locals ? { locals: await locals() } : undefined;

  return replayedVerdict(pooled, mount, subpath, bound, pool.failure);
};

// Url matching only: no transition runs on the router.
const simulateMarked = (
  pool: MountPool,
  mount: Mount,
  subpath: string,
): DelegateVerdict | ResponseVerdict | null => {
  const pooled = pool.checkOut();

  // The navigation path answers the shell, which marks nothing.
  if (pooled === null) return null;

  try {
    const verdict = matchedVerdict(pooled.router, mount, subpath);

    return verdict?.kind === 'delegate' || verdict?.kind === 'response'
      ? verdict
      : null;
  } catch {
    // The navigation path answers the same throw: a URIError with the malformedUrl verdict, any other with the shell.
    return null;
  }
};

/**
 * The simulate tier for one router: each mount builds a router for every request.
 *
 * @param createRouter - builds the bare router each mount's states register on
 * @param failure - given, a request rejects when its mount's router fails to build, and with what a `setup` hook or criterion throws; it makes the error for the first, and for a thrown value that is no Error. Without it both answer the shell
 */
export const createSimulateTier = (
  createRouter: CreateRouter,
  failure?: MountFailure,
): SimulateTier => {
  const pools = new WeakMap<Mount, MountPool>();

  const poolOf = (mount: Mount): MountPool => {
    let pool = pools.get(mount);

    if (!pool)
      pools.set(mount, (pool = createMountPool(createRouter, mount, failure)));

    return pool;
  };

  return {
    start: (mounts) => prewarmPools(mounts, poolOf),
    verdict: (mount, subpath, locals) =>
      simulateVerdict(poolOf(mount), mount, subpath, locals),
    marked: (mount, subpath) =>
      Promise.resolve(simulateMarked(poolOf(mount), mount, subpath)),
  };
};
