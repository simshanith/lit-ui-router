// The simulate strategy: only ui-router-server/strategies/simulate reaches this module, so @uirouter/core enters a bundle only through the caller's loader.

import { isPromise, TargetState } from '@uirouter/core';
import type {
  HookRegOptions,
  HookResult,
  IHookRegistry,
  RawParams,
  StateObject,
  StateRule,
  Transition,
  TransitionService,
} from '@uirouter/core';

import { createHeadlessRouter } from './headless.ts';
import { decodeUrl } from './malformed-url.ts';
import type { RedirectStatusCode, UrlPatternCompiler } from './redirects.ts';
import { bindLocals } from './locals.ts';
import type { Locals, ResolveOptions } from './locals.ts';
import { createRouterPool } from './router-pool.ts';
import type { PooledRouter, RouterPool } from './router-pool.ts';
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

// The last transition a setup router created: the request's own, or the tail of its redirects.
const lastCreated = new WeakMap<PooledRouter['router'], Transition>();

// Transitions a setup hook redirected by returning a target; core's own redirectTo hook never lands here.
const hookMoved = new WeakSet<Transition>();

const noted = (transition: Transition, result: HookResult): HookResult => {
  if (result instanceof TargetState) hookMoved.add(transition);

  return result;
};

// Core calls a hook with its options' `bind` as `this`, so the wrapper does too.
const tracked =
  <Rest extends readonly unknown[]>(
    callback: (transition: Transition, ...rest: Rest) => HookResult,
    options: HookRegOptions | undefined,
  ) =>
  (transition: Transition, ...rest: Rest): HookResult => {
    const result = callback.call(options?.bind, transition, ...rest);

    // Core takes any thenable as async, so this does too.
    return isPromise(result)
      ? Promise.resolve(result).then((settled) => noted(transition, settled))
      : noted(transition, result);
  };

// Core registered its own redirectTo hook at construction, so from here on only setup's hooks pass through tracked(), on the service or a transition.
const trackHooks = (service: IHookRegistry): void => {
  const onBefore = service.onBefore.bind(service);
  const onStart = service.onStart.bind(service);
  const onFinish = service.onFinish.bind(service);
  const onExit = service.onExit.bind(service);
  const onRetain = service.onRetain.bind(service);
  const onEnter = service.onEnter.bind(service);

  service.onBefore = (criteria, callback, options) =>
    onBefore(criteria, tracked(callback, options), options);
  service.onStart = (criteria, callback, options) =>
    onStart(criteria, tracked(callback, options), options);
  service.onFinish = (criteria, callback, options) =>
    onFinish(criteria, tracked(callback, options), options);
  service.onExit = (criteria, callback, options) =>
    onExit(criteria, tracked(callback, options), options);
  service.onRetain = (criteria, callback, options) =>
    onRetain(criteria, tracked(callback, options), options);
  service.onEnter = (criteria, callback, options) =>
    onEnter(criteria, tracked(callback, options), options);
};

// Each transition is bound and tracked once, by whichever onCreate hook runs first.
const prepared = new WeakSet<Transition>();

// A setup onCreate hook prepares its transition first, so it reads locals and its own hooks are tracked whatever its priority.
const prepareFirst = (
  service: TransitionService,
  prepare: (transition: Transition) => void,
): void => {
  const onCreate = service.onCreate.bind(service);

  service.onCreate = (criteria, callback, options) =>
    onCreate(
      criteria,
      (transition) => {
        prepare(transition);

        return callback.call(options?.bind, transition);
      },
      options,
    );
};

const buildHeadlessRouter = (mount: Mount) => {
  const router = createHeadlessRouter(
    mount.config.routes,
    mount.config.config,
    // SAFETY: compileMount rejects a 'simulate' mount whose compiler has no plugin.
    { urlPattern: mount.config.urlPattern as UrlPatternCompiler | undefined },
  );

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
      router.urlService.rules.when(rule.pattern, (params: RawParams) => ({
        state: to.state,
        params: { ...params, ...to.params },
      }));
    }
  }

  if (mount.config.setup) {
    const prepare = (transition: Transition): void => {
      if (prepared.has(transition)) return;
      prepared.add(transition);

      if (pendingLocals) bindLocals(transition, pendingLocals.locals);
      lastCreated.set(router, transition);
      trackHooks(transition);
    };

    // Once per build, as the pool's own hooks; a redirect reads its original's binding.
    router.transitionService.onCreate({}, prepare, {
      priority: Number.MAX_SAFE_INTEGER,
    });
    trackHooks(router.transitionService);
    prepareFirst(router.transitionService, prepare);
    mount.config.setup(router);
  }

  return router;
};

const prewarmPools = (
  mounts: Mount[],
  poolOf: (mount: Mount) => RouterPool,
): void => {
  for (const mount of mounts) {
    try {
      poolOf(mount).warm(() => buildHeadlessRouter(mount), mount.prewarm);
    } catch {
      // That mount's requests build on demand, as an unwarmed pool's do.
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
const ruleState = (rule: { type: string }): string | undefined =>
  // SAFETY: core tags a state's url rule 'STATE', and only StateRule carries that tag.
  rule.type === 'STATE' ? (rule as StateRule).state.name : undefined;

// The url's own state, as the matcher reads it; a pattern rule's match has none.
const urlState = (
  router: PooledRouter['router'],
  subpath: string,
): StateObject | undefined => {
  const matched = router.urlService.match({
    path: subpath,
    search: {},
    hash: '',
  });

  // SAFETY: core tags a state's url rule 'STATE', and only StateRule carries that tag.
  return matched?.rule.type === 'STATE'
    ? (matched.rule as StateRule).state
    : undefined;
};

// The url's own state's redirect status; a pattern rule's match has none.
const matchedStatus = (
  router: PooledRouter['router'],
  subpath: string,
): RedirectStatusCode | undefined =>
  urlState(router, subpath)?.self.redirectStatusCode;

// Observed, not inferred: a step of the redirect chain a setup hook made, whatever state it names.
const hookRedirected = (router: PooledRouter['router']): boolean => {
  for (
    let from = lastCreated.get(router)?.redirectedFrom();
    from;
    from = from.redirectedFrom()
  )
    if (hookMoved.has(from)) return true;

  return false;
};

// A setup hook redirected the request: where it landed, or the denied shell for an unmoved landing on that state.
const guardVerdict = (
  router: PooledRouter['router'],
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
  router: PooledRouter['router'],
  bound: { locals: Locals } | undefined,
): void => {
  pendingLocals = bound;
  lastCreated.delete(router);

  try {
    router.urlService.sync();
  } finally {
    pendingLocals = undefined;
  }
};

// Verdicts decided by url matching alone; a marked state never transitions here, so its resolves never block the verdict.
const matchedVerdict = (
  router: PooledRouter['router'],
  mount: Mount,
  subpath: string,
): Verdict | null => {
  const matched = router.urlService.match({
    path: subpath,
    search: {},
    hash: '',
  });

  if (!matched) return notFoundVerdict(mount);
  const state = ruleState(matched.rule);

  if (state === undefined) return null;

  // SAFETY: a StateRule's match is its url matcher's RawParams.
  const params = matched.match as RawParams;

  return markedVerdict(mount, subpath, { state, params });
};

// A denied 404 answers before the respelling, so the 308 never shows that a hidden area exists.
const guardsFirst = (mount: Mount): boolean =>
  mount.config.denied?.status === 404 ||
  mount.config.config?.trailingSlash?.afterGuard === true;

// The state whose slash policy respells the url: its own, so a refused url's 308 comes before its guard's answer, unless the mount answers its guard first; a guard's landing never respells a pattern rule's url.
const respellingState = (
  router: PooledRouter['router'],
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
  router: PooledRouter['router'],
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
  router: PooledRouter['router'],
  mount: Mount,
  subpath: string,
): Verdict | null => {
  // Url matching never moves the router, so a url it cannot decode leaves it fit to pool.
  const matched = decodeUrl(() => matchedVerdict(router, mount, subpath));

  if ('malformed' in matched) return malformedUrlVerdict(mount);
  const decided = matched.value;

  return decided?.kind === 'response' || decided?.kind === 'delegate'
    ? (respelledVerdict(mount, subpath, decided.state) ?? decided)
    : decided;
};

// Null when the transition failed or timed out: that router may still be mid-transition.
const replayVerdict = async (
  pooled: PooledRouter,
  mount: Mount,
  subpath: string,
  bound: { locals: Locals } | undefined,
): Promise<Verdict | null> => {
  const { router } = pooled;

  // A bound request ran these on its first check-out, before awaiting its locals.
  const decided =
    bound === undefined ? untransitionedVerdict(router, mount, subpath) : null;

  if (decided !== null) return decided;
  const settled = pooled.nextSettled();
  router.urlService.url(subpath);
  syncWith(router, bound);

  return (await settledWithinTimeout(settled))
    ? settledVerdict(router, mount, subpath)
    : null;
};

const replayedVerdict = async (
  pool: RouterPool,
  mount: Mount,
  subpath: string,
  bound: { locals: Locals } | undefined,
): Promise<Verdict> => {
  try {
    const pooled = pool.checkOut(() => buildHeadlessRouter(mount));

    const verdict = await replayVerdict(pooled, mount, subpath, bound);

    // Failed and timed-out transitions degrade to the shell — the client
    // router re-runs them with its full configuration; never a wrong redirect.
    // Their router is dropped, never pooled.
    if (verdict === null) return shellVerdict(mount);
    pooled.release();

    return verdict;
  } catch {
    // Core can throw synchronously (registration, matching, sync); degrade
    // to the shell — the client router re-runs the url with its full
    // configuration — never a wrong redirect or a spurious 404.
    return shellVerdict(mount);
  }
};

// The untransitioned answers on a router checked straight back in: null when the url needs a transition.
const untransitionedOnly = (
  pool: RouterPool,
  mount: Mount,
  subpath: string,
): Verdict | null => {
  try {
    const pooled = pool.checkOut(() => buildHeadlessRouter(mount));

    const decided = untransitionedVerdict(pooled.router, mount, subpath);
    pooled.release();

    return decided;
  } catch {
    // The replay degrades the same throw to the shell.
    return shellVerdict(mount);
  }
};

const simulateVerdict = async (
  pool: RouterPool,
  mount: Mount,
  subpath: string,
  locals: ResolveOptions['locals'],
): Promise<Verdict> => {
  // Only a mount with setup hooks reads locals.
  if (mount.config.setup === undefined || locals === undefined)
    return replayedVerdict(pool, mount, subpath, undefined);
  const decided = untransitionedOnly(pool, mount, subpath);

  if (decided !== null) return decided;

  // Awaited between check-outs, right before the transition that reads them, so no router waits on the host's I/O.
  return replayedVerdict(pool, mount, subpath, { locals: await locals() });
};

// Url matching only: the router is checked out, matched against and released without a transition.
const simulateMarked = (
  pool: RouterPool,
  mount: Mount,
  subpath: string,
): DelegateVerdict | ResponseVerdict | null => {
  try {
    const pooled = pool.checkOut(() => buildHeadlessRouter(mount));

    const verdict = matchedVerdict(pooled.router, mount, subpath);
    pooled.release();

    return verdict?.kind === 'delegate' || verdict?.kind === 'response'
      ? verdict
      : null;
  } catch {
    // The navigation path answers the same throw: a URIError with the malformedUrl verdict, any other with the shell.
    return null;
  }
};

/** The simulate tier for one router, with one pool per mount, made on its first use. */
export const createSimulateTier = (): SimulateTier => {
  const pools = new WeakMap<Mount, RouterPool>();

  const poolOf = (mount: Mount): RouterPool => {
    let pool = pools.get(mount);

    if (!pool) pools.set(mount, (pool = createRouterPool()));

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
