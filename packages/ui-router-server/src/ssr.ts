/**
 * The server side of server-side rendering, for any renderer: moving a server
 * router to a path and waiting for its transition to land, resetting it
 * between paths, and drawing the
 * resolved values it landed with for `seed` from `ui-router-server/ssr/client`
 * to hand the client's boot transition, plus the types a response state's
 * handler is bound by.
 *
 * It takes a `@uirouter/core` router or a `ui-router-runtime` one, and imports
 * neither and no renderer.
 */

// Drives a server router's url sync to a landed transition, since `start()` and `urlService.sync()` drop the promise.
import * as RejectType from '@repo/router-events/reject-type';
import type { RouterParams, RouterRejection } from '@repo/router-types';
import { parametersOf } from '@repo/state-params';

import type {
  RedirectStatusCode,
  ResponseState,
  RouteDeclaration,
} from './index.ts';

import { decodeUrl, malformedUrlError } from './malformed-url.ts';
import type {
  SsrParam,
  SsrRouter,
  SsrState,
  SsrTransition,
  TransitionOf,
} from './ssr-router.ts';
import { onOrigin } from './trailing-slash.ts';

export { dehydrate } from './dehydrate.ts';

export { isMalformedUrlError } from './malformed-url.ts';

export type {
  DehydrateCandidate,
  DehydrateOptions,
  DehydrateResult,
} from './dehydrate.ts';

export type {
  JsonValue,
  ResolvePayload,
  Transporter,
} from './resolve-payload.ts';

export { resetRouter } from './router-reset.ts';

export type { ResettableRouter } from './router-reset.ts';

export type { SsrRouter, SsrTransition, TransitionOf } from './ssr-router.ts';

/** Resolved values by token, as a transition hands them over: any value a resolve returns. */
// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- a resolve returns any value
export type ResponseResolves = Readonly<Record<string, unknown>>;

/** What a response state's handler reads: the resolves its transition landed with, inherited ones included, and the request. */
export interface ResponseContext<Resolves extends object = ResponseResolves> {
  /** The landed state's resolved values by token. */
  resolves: Resolves;
  /** The request being answered; a prerender hands over one built from the path. */
  request: Request;
}

/** Builds a response state's answer from its {@link ResponseContext}. */
export type ResponseHandler<
  Resolves extends object = ResponseContext['resolves'],
> = (context: ResponseContext<Resolves>) => Response | Promise<Response>;

/**
 * A handler for every response state a router declares, keyed by state name:
 * exactly the names of the rows marked `response: true` for `as const`
 * routes, any name for an untyped router. `Resolves` types each handler's
 * resolves by state name; a state it omits reads untyped resolves.
 *
 * @example
 * ```ts
 * import type { ResponseHandlers } from 'ui-router-server/ssr';
 *
 * const routes = [{ name: 'badge', url: '/badge.svg', response: true }] as const;
 *
 * const responses = {
 *   badge: ({ resolves }) => new Response(resolves.svg, { headers: { 'Content-Type': 'image/svg+xml' } }),
 * } satisfies ResponseHandlers<(typeof routes)[number], { badge: { svg: string } }>;
 * ```
 */
export type ResponseHandlers<
  Decls extends RouteDeclaration = RouteDeclaration,
  // oxlint-disable-next-line typescript/no-empty-object-type -- no state's resolves typed
  Resolves extends object = {},
> = {
  readonly [N in ResponseState<Decls>]: ResponseHandler<
    N extends keyof Resolves
      ? Resolves[N] & object
      : ResponseContext['resolves']
  >;
};

/** Options for {@link settle | `settle`}. */
export interface SettleOptions {
  /**
   * How long to wait for the transition to land, in milliseconds, before
   * rejecting. Defaults to `10_000`; `0` or `Infinity` waits without a limit.
   */
  timeout?: number;
  /**
   * How many times a chain of url rules may rewrite the url to another url
   * before rejecting. Defaults to `10`.
   */
  maxRewrites?: number;
}

// The transitions core's lazyLoad hook redirected to retry their url once loaded, as `settle` observed them.
const lazyLoadRetries = new WeakSet<SsrTransition>();

/** The first transition in `transition`'s redirect chain that a redirect, not a lazy load retry, moved on. */
const redirectSource = (
  transition: SsrTransition,
): SsrTransition | undefined => {
  let source: SsrTransition | undefined;

  for (
    let from = transition.redirectedFrom();
    from;
    from = from.redirectedFrom()
  )
    if (!lazyLoadRetries.has(from)) source = from;

  return source;
};

// A runtime type may have no equality of its own; its param then supplies the loose default.
const sameValue = (
  param: SsrParam,
  left: RouterParams,
  right: RouterParams,
): boolean => {
  const { id } = param;

  try {
    return (param.equals ? param : param.type).equals!(left[id], right[id]);
  } catch {
    // `date` throws on null, and a custom type may throw: an error here would leave `settle` waiting for its timeout.
    return left[id] === right[id];
  }
};

/** Whether `next` heads to the state and params `transition` heads to, config params included. */
const headsTo = (transition: SsrTransition, next: SsrTransition): boolean => {
  const to = transition.$to();
  const params = transition.params();
  const nextParams = next.params();

  return (
    to === next.$to() &&
    parametersOf<SsrParam>(to).every((param) =>
      sameValue(param, params, nextParams),
    )
  );
};

/** Whether the paths end on different states, or any param on either has another value on the other. */
const changesPath = (transition: SsrTransition): boolean => {
  const { from, to } = transition.treeChanges();

  if (from.at(-1)?.state !== to.at(-1)?.state) return true;

  const left = transition.params('from');
  const entered = transition.params();

  return [...to, ...from].some(({ paramSchema }) =>
    paramSchema.some((param) => !sameValue(param, left, entered)),
  );
};

const lazyLoads = (state: SsrState | undefined): boolean =>
  Boolean(state?.lazyLoad ?? state?.self.lazyLoad);

/** The transition the redirect chain started from. */
const originOf = (transition: SsrTransition): SsrTransition => {
  let origin = transition;

  for (
    let from = transition.redirectedFrom();
    from;
    from = from.redirectedFrom()
  )
    origin = from;

  return origin;
};

// By its method: `instanceof` would take a router's class, and an app may subclass it or add fields.
const isRejection = (error: unknown): error is RouterRejection =>
  error instanceof Object && 'toPromise' in error && '$id' in error;

/** The router's url service, which a `ui-router-runtime` router has once its plugins supply it. */
const urlServiceOf = (
  router: SsrRouter,
): NonNullable<SsrRouter['urlService']> => {
  if (!router.urlService)
    throw new Error(
      'the router has no url service; on ui-router-runtime, install urlRulesPlugin and a location plugin',
    );

  return router.urlService;
};

/** Lands a url-moving redirect core ignored because it ends on the state and params the router already stands on. */
const landIgnoredRedirect = (
  router: SsrRouter,
  redirect: SsrTransition,
): SsrTransition => {
  const { globals } = router;
  const url = globals.$current.navigable?.url;

  // Core's success hooks never ran for it: put the url on the landed state and record it as the landed transition.
  if (url) urlServiceOf(router).url(url.format(globals.params), true);
  // SAFETY: the router's own transition, which each router types as its own.
  globals.successfulTransitions.enqueue(redirect as never);

  return redirect;
};

/**
 * Moves `router` to `path` and resolves once the transition the url starts
 * has landed, resolves included, so a synchronous render reads the router
 * after it.
 *
 * It never starts the router, which happens once per router (`start()` on a
 * `UIRouterLit`, `urlService.listen()` on a core router): it sets the
 * url and syncs the router to it, whether or not the router is listening.
 * A page loop calls it once per path on the same router. A `redirectTo`
 * chain settles on its final state, and a path the router already stands on
 * resolves with the transition that brought it there. A redirect that ends
 * where the router already stands resolves with the redirected transition,
 * which becomes the router's last landed one, unless it leaves the url in
 * place (`location: false`). A path that changes only a `dynamic` param of
 * the state the router stands on keeps that state's resolves, so a loop that
 * must re-run them calls `resetRouter` before each path, as
 * `lit-ui-router-ssr`'s `prerender` does. A reused router also starts each
 * transition from the last one that landed, so without that reset
 * `transition.from()` is the previous page's state, and a render that draws
 * from it shows that page.
 *
 * It answers for the first transition its url sync starts and that
 * transition's redirects, a lazy load retry included; a transition an app
 * hook starts during the sync is not its own, nor is one started after the
 * sync returns, such as by an async url rule handler or an `onInvalid`
 * redirect. When core ignores that transition, or another supersedes it,
 * because a transition started in the meantime heads to the same state and
 * params, such as an earlier or later call's for the same path, that one
 * answers instead, landing, failing or aborting. No other transition settles
 * it: not one an earlier call left running past its timeout toward another
 * path, nor one another caller starts toward another state or params. A
 * transition that supersedes its own on the way elsewhere rejects it, once
 * the superseded transition's running hook settles. That includes a
 * `stateService.go()` an app hook calls without returning once the
 * transition runs, so a hook that moves the router returns the target state
 * instead. On a redirecting path, a later call answers an earlier one whose
 * redirect it supersedes only if the later call's own redirect to the same
 * target has started when the superseded redirect's running hook settles;
 * otherwise the earlier call rejects. An abort of the transition that
 * answers rejects it, such as another call's return to the state the router
 * stands on. Concurrent calls share the router's url, so one that moves the
 * url while another's lazy load runs may make that load's retry count as a
 * redirect.
 *
 * A failed transition still reaches `stateService.defaultErrorHandler`,
 * which logs it unless replaced.
 *
 * @param router - the server router, its location installed with `installServerLocation`
 * @param path - the url to settle on, relative to the mount, query included
 * @param options - how long to wait, and how many url rewrites to follow
 * @returns the transition that landed
 * @throws an `Error` when no url rule matches `path` and the router declares no `otherwise`
 * @throws an `Error` named `MalformedUrlError`, its message naming `path`, when a path or declared search param holds a malformed percent-escape its route cannot decode; its `cause` is the `URIError`
 * @throws an `Error` whose `cause` is the transition's `Rejection` when it fails, a failed resolve's error in that rejection's `detail`
 * @throws an `Error` whose `cause` is the `SUPERSEDED` `Rejection` when a transition heading elsewhere, other than its redirect, supersedes its own
 * @throws an `Error` whose `cause` is the `ABORTED` `Rejection` when the transition that answers it is aborted
 * @throws an `Error` when nothing lands within {@link SettleOptions.timeout | `timeout`}
 * @throws an `Error` when url rules rewrite the url more than {@link SettleOptions.maxRewrites | `maxRewrites`} times
 * @throws an `Error` whose `cause` is what a url rule threw while syncing `path`
 *
 * @example
 * ```ts
 * import type { UIRouter } from '@uirouter/core';
 * import { installServerLocation } from 'ui-router-server/location';
 * import { resetRouter, settle } from 'ui-router-server/ssr';
 *
 * declare const router: UIRouter;
 * declare const pages: Map<string, string>;
 * declare function render(router: UIRouter): string;
 *
 * installServerLocation(router, { urlConfig: { strict: false } });
 *
 * for (const path of ['/', '/sheet/7B']) {
 *   resetRouter(router);
 *   await settle(router, path);
 *   pages.set(path, render(router));
 * }
 * ```
 */
export const settle = <R extends SsrRouter>(
  router: R,
  path: string,
  options: SettleOptions = {},
): Promise<TransitionOf<R>> => {
  const { timeout = 10_000, maxRewrites = 10 } = options;
  const { globals, stateService, transitionService } = router;

  return new Promise<TransitionOf<R>>((resolve, reject) => {
    const urlService = urlServiceOf(router);

    let timer: ReturnType<typeof setTimeout> | undefined;

    // The transitions that answer this call: the one its url sync started, any heading to the same state and params that core ignored or superseded it for, and their redirects.
    const owned = new WeakSet<SsrTransition>();
    let starting = false;

    // The transition in flight as each transition's onBefore hooks end, which core compares it against before ignoring it.
    const inFlight = new WeakMap<
      SsrTransition,
      SsrTransition | null | undefined
    >();

    // Each transition's redirect, by the transition it moved on from.
    const redirects = new WeakMap<SsrTransition, SsrTransition>();

    const done = (): void => {
      offCreate();
      offInFlight();
      offLazyLoad();
      offError();
      clearTimeout(timer);
    };

    const land = (transition: SsrTransition): void => {
      done();
      // SAFETY: the router's own hooks and queues handed over its own transition.
      resolve(transition as TransitionOf<R>);
    };

    const fail = (reason: Error): void => {
      done();
      reject(reason);
    };

    // Its promise settles every outcome, an abort included, which skips the onError hooks; a redirect or an ignore answers through another transition.
    const own = (transition: SsrTransition): void => {
      owned.add(transition);
      transition.promise.then(
        () => land(transition),
        () => {
          // A transition whose promise rejected has its rejection.
          const rejection = transition.error()!;

          if (
            rejection.type === RejectType.IGNORED ||
            (rejection.type === RejectType.SUPERSEDED && rejection.redirected)
          )
            return;

          // A transition that superseded it on the way to the same state and params answers it; core's history holds the last one started, empty once `resetRouter` clears it.
          const latest: SsrTransition | undefined =
            globals.transitionHistory.peekTail();

          if (
            rejection.type === RejectType.SUPERSEDED &&
            latest &&
            headsTo(transition, latest)
          ) {
            adopt(latest);

            return;
          }

          fail(new Error(rejection.message, { cause: rejection }));
        },
      );
    };

    // Owns a transition already in flight and every redirect it has made since.
    const adopt = (transition: SsrTransition): void => {
      for (
        let next: SsrTransition | undefined = transition;
        next;
        next = redirects.get(next)
      )
        own(next);
    };

    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const offInFlight = transitionService.onBefore(
      {},
      (transition) => {
        inFlight.set(transition, globals.transition);
      },
      // Just ahead of core's ignore hook at -9999, after any app onBefore hook that waits.
      { priority: -9998 },
    ) as () => void;

    // The url before core's lazyLoad hook runs, for each transition that hook may run on: this hook shares its criteria and runs just before its priority 0.
    const lazyLoading = new WeakMap<SsrTransition, string>();

    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const offCreate = transitionService.onCreate({}, (transition) => {
      const from = transition.redirectedFrom();

      if (from) redirects.set(from, transition);

      // An app hook may start another transition during the sync; only the first is this call's.
      if (starting) {
        starting = false;
        own(transition);
      } else if (from && owned.has(from)) own(transition);
    }) as () => void;

    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const offLazyLoad = transitionService.onBefore(
      { entering: lazyLoads },
      (transition) => {
        if (owned.has(transition))
          lazyLoading.set(transition, urlService.url());
      },
      { priority: Number.MIN_VALUE },
    ) as () => void;

    // Core's hook retries once every entering state has loaded and dropped its `lazyLoad`: with the original target when the url did not start the transition, else with the url's best state match; without one it syncs the url and returns nothing.
    const isLazyLoadRetry = (transition: SsrTransition): boolean => {
      const url = lazyLoading.get(transition);

      if (
        url === undefined ||
        transition.treeChanges().entering.some(({ state }) => lazyLoads(state))
      )
        return false;

      if (originOf(transition).options().source !== 'url') return true;

      // A url that moved since the load began may have sent core to sync, so only an unmoved url's state match counts.
      return (
        urlService.url() === url &&
        urlService.match(urlService.parts())?.rule.type === 'STATE'
      );
    };

    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const offError = transitionService.onError({}, (transition) => {
      if (!owned.has(transition)) return;

      // An `onError` hook runs once the rejection is set.
      const rejection = transition.error()!;

      if (rejection.type === RejectType.SUPERSEDED && rejection.redirected) {
        if (isLazyLoadRetry(transition)) lazyLoadRetries.add(transition);

        return;
      }

      if (rejection.type !== RejectType.IGNORED) return;

      const { entering, exiting } = transition.treeChanges();

      // Ignored as the same as the transition in flight, such as an earlier call's, that transition answers, its failure or abort included; a changed dynamic param, or a swap of sticky states, enters and exits nothing.
      if (
        entering.length > 0 ||
        exiting.length > 0 ||
        changesPath(transition)
      ) {
        // A transition started between the capture and core's ignore hook is the last one started.
        const pending = [
          inFlight.get(transition),
          globals.transitionHistory.peekTail(),
        ].find((candidate) => candidate && headsTo(transition, candidate));

        if (pending) {
          adopt(pending);

          return;
        }

        // An app hook moved the transition in flight to one heading elsewhere.
        fail(new Error(rejection.message, { cause: rejection }));

        return;
      }

      // The router already stands where the url points; core aborts any transition in flight.
      const moved =
        redirectSource(transition) !== undefined &&
        transition.options().location !== false;

      land(
        moved
          ? landIgnoredRedirect(router, transition)
          : globals.successfulTransitions.peekTail()!,
      );
    }) as () => void;

    if (timeout > 0 && timeout !== Infinity)
      timer = setTimeout(
        () =>
          fail(new Error(`settle: ${path} did not land within ${timeout}ms`)),
        timeout,
      );

    // Moves the url and syncs it; core runs a new transition's onCreate hooks synchronously.
    const start = (): void => {
      urlService.url(path);

      for (let rewrites = 0; rewrites <= maxRewrites; rewrites++) {
        const matched = decodeUrl(() =>
          urlService.match({
            path: urlService.path(),
            search: urlService.search(),
            hash: urlService.hash(),
          }),
        );

        if ('malformed' in matched) {
          fail(malformedUrlError('settle', path, matched.malformed));

          return;
        }

        const best = matched.value;
        const landed = globals.successfulTransitions.peekTail();

        if (!best) {
          fail(
            new Error(
              `settle: no url rule matches ${urlService.url()} and the router declares no otherwise`,
            ),
          );

          return;
        }

        // Core's state rule starts nothing when the url's href is the current one.
        // SAFETY: a `STATE` rule names its state, which each router types as its own, and its match is the url's param values.
        if (
          best.rule.type === 'STATE' &&
          landed &&
          stateService.href(
            best.rule.state as never,
            best.match as RouterParams,
          ) === stateService.href(globals.current as never, globals.params)
        ) {
          land(landed);

          return;
        }

        const before = urlService.url();
        urlService.sync();

        // A rule that rewrote the url to another url needs its own sync when the router is not listening.
        if (urlService.url() === before) return;
      }

      fail(
        new Error(
          `settle: ${path} rewrote its url more than ${maxRewrites} times`,
        ),
      );
    };

    try {
      starting = true;
      start();
    } catch (error) {
      // Core throws a failing onCreate hook's error as the transition's `Rejection`; a url rule may throw anything.
      fail(
        new Error(
          isRejection(error) ? error.message : `settle: syncing ${path} threw`,
          { cause: error },
        ),
      );
    } finally {
      starting = false;
    }
  });
};

/** Where a redirected transition landed, as {@link redirectedTo | `redirectedTo`} reports it. */
export interface SettledRedirect {
  /** The url it landed on, relative to the mount, query included; a leading `//` an empty param formats collapses to one `/`. */
  url: string;
  /** The redirecting state's `redirectStatusCode`, `302` when it declares none. */
  status: RedirectStatusCode;
}

/**
 * Reports where `transition` was redirected to, so a host answers the
 * request with a redirect instead of the page it landed on. A transition is
 * redirected when a `redirectTo`, data or function, or a hook returning a
 * target state moved it, a change of params alone included. The status is
 * the `redirectStatusCode` of the state the redirect chain started from, the
 * state the url matched, or the first state a redirect moved on from.
 *
 * Core's `lazyLoad` hook retries a transition once a state's `lazyLoad`
 * resolves, as a redirect to what the url now matches: a future state's
 * replacement, a closer match the load registered, or the same state. That
 * retry is no redirect; `settle` observes which hops it made, so a guard
 * that redirects before the load, or a redirect after it, still counts.
 *
 * A url rule that rewrites the url (`when('/old', '/new')`) starts a fresh
 * transition rather than redirecting one, so it reports nothing: the
 * verdict answers a mount's pattern rules before render. A redirect with
 * `location: false` leaves the url where it was and reports nothing either.
 *
 * Call it with the transition `settle` resolved: on a transition `settle`
 * did not run, every lazy load retry counts as a redirect. On a router that serves
 * more than one path, `settle` on the path the router already stands on
 * resolves with the transition that brought it there, which may be an
 * earlier path's redirect.
 *
 * @param router - the router `transition` ran on, read for the url it landed on
 * @param transition - the transition `settle` resolved with
 * @returns the landed url and status, or `undefined` when nothing redirected it
 *
 * @example
 * ```ts
 * import type { UIRouter } from '@uirouter/core';
 * import { redirectedTo, settle } from 'ui-router-server/ssr';
 *
 * // `router` serves the mount at /releases; `subpath` is the request's path within it.
 * async function serveRedirect(router: UIRouter, subpath: string) {
 *   const redirect = redirectedTo(router, await settle(router, subpath));
 *
 *   if (redirect)
 *     return new Response(null, {
 *       status: redirect.status,
 *       headers: { Location: `/releases${redirect.url}` },
 *     });
 * }
 * ```
 */
export const redirectedTo = (
  router: SsrRouter,
  transition: SsrTransition,
): SettledRedirect | undefined => {
  if (transition.options().location === false) return undefined;

  const source = redirectSource(transition);

  if (source === undefined) return undefined;

  return {
    url: onOrigin(urlServiceOf(router).url()),
    status: source.to().redirectStatusCode ?? 302,
  };
};
