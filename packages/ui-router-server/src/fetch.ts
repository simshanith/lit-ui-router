/**
 * The fetch adapter: verdicts as a WinterCG `Request -> Response | null`
 * handler — the runtime-neutral sibling of the Connect adapter (see
 * `./connect`), for every fetch-shaped host (Cloudflare Workers, Deno, Bun,
 * Hono via `./hono`, node's `Request`/`Response`). It is the honest-status
 * upgrade of the always-200 SPA fallback the same way Connect is: redirect
 * verdicts answer 302, mount-owned misses answer 404, and only real routes
 * reach the shell.
 *
 * The division of labor is the Connect adapter's, adapted to fetch's
 * immutable objects: the adapter owns verdict -> response mechanics (status
 * mapping, {@link mergeSearch} on redirect Locations, validator stripping and
 * status relabeling on status'd shells, the canonical Link header), the HOST
 * supplies asset IO through {@link FetchAdapterOptions.serveShell | serveShell}. Because a fetch Request is
 * immutable and served from a DIFFERENT url than the route path, the adapter
 * hands {@link FetchAdapterOptions.serveShell | serveShell} a fully-prepared shell Request — url rewritten to the
 * mount's {@link FetchAdapterOptions.shellPath | shellPath}, conditional validators already stripped on a status'd
 * shell — so the host's job is the pure one-liner `(_m, req) => ASSETS.fetch(req)`.
 * The adapter then wraps the raw asset Response with the verdict's status and
 * headers. `null` is the pass-through: a mountless miss or a non-navigation
 * request the host serves however it would have.
 *
 * Dependency-free like the tiers it fronts: the WinterCG surface it touches is
 * declared structurally in `fetch.globals.d.ts` (compiled into the package via
 * tsconfig `include`, not referenced from source — see below), so the DOM-free,
 * runtime-neutral compile holds — no fetch, workers, or node types.
 */

// No shim here is pulled in with a `/// <reference>`: this one rides tsconfig
// `include`, the wintercg subset rides tsconfig `types`. A source-level
// reference would re-declare Request / Response / Headers in every CONSUMER's
// program — the shim's non-generic Request clashes with workerd's
// `Request<Cf, Props>` and breaks `ExportedHandler<Env>` typings (surfaced
// dogfooding the docs worker) — and it would survive the drift guard's
// `exclude`, turning that guard green.

import type { RouterParams } from '@repo/router-types';

import {
  baseFor,
  canonicalLink,
  checkUndeclaredBase,
  ORIGIN,
  searchOf,
  stripBase,
  withBase,
} from './base-path.ts';
import { registeredDelegates, sharedWeakMap } from './delegate-registry.ts';
import type { DelegateRegistration } from './delegate-registry.ts';
import type { RouteDeclaration } from './redirects.ts';
import type { Locals } from './locals.ts';
import { mergeSearch } from './server-router.ts';
import type {
  ResponseState,
  ServerRouter,
  ServerRouterDeclarations,
  Verdict,
} from './server-router.ts';
import { mergeVary, variesWith } from './vary-header.ts';

/**
 * The WinterCG handler: a verdict answered, or `null` to pass to the host.
 * `args` (a Worker's `env` and `ctx`) are forwarded to a delegate untouched.
 */
export type FetchHandler<Args extends unknown[] = []> = (
  request: Request,
  ...args: Args
) => Promise<Response | null>;

/**
 * The typed-registry seam, empty here. A typed state registry (core, a family
 * package or the app) augments it with a name-indexed `params` member holding
 * the params a pathname alone resolves for each state, which
 * {@link DelegateParams} reads. Search params hold their declared defaults.
 *
 * @example
 * ```ts
 * declare module 'ui-router-server/fetch' {
 *   interface DelegateSeam {
 *     params: { claims: { id: string } };
 *   }
 * }
 * ```
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- registries augment it
export interface DelegateSeam {}

/** The params of state `N`: `DelegateSeam['params'][N]` once a registry augments the seam, an untyped `RouterParams` otherwise. */
export type DelegateParams<N extends string> = DelegateSeam extends {
  /** The seam's name-indexed params, when a registry declares them. */
  params: infer P;
}
  ? N extends keyof P
    ? P[N]
    : RouterParams
  : RouterParams;

/** The delegate keys a router's states name: `string` for an untyped router. */
export type DelegateKey<Decls extends RouteDeclaration = RouteDeclaration> =
  string extends Decls['name']
    ? string
    : Decls extends {
          /** A typed declaration's delegate key. */
          readonly delegate: infer K extends string;
        }
      ? K
      : never;

/** The states that name delegate key `K`: `string` for an untyped router. */
export type DelegateState<
  K extends string = string,
  Decls extends RouteDeclaration = RouteDeclaration,
> = string extends Decls['name']
  ? string
  : Extract<
      Decls,
      {
        /** The key a state names. */
        readonly delegate: K;
      }
    >['name'];

/**
 * The route a delegated request matched, read with {@link delegateContext}.
 * A union over the states that name `K`, so checking `state` narrows `params`
 * for a typed router; untyped it is one object type.
 */
export type DelegateContext<
  K extends string = string,
  Decls extends RouteDeclaration = RouteDeclaration,
> = {
  [N in DelegateState<K, Decls>]: {
    /** Base of the mount that owned the pathname. */
    mount: string;
    /** The pathname within the mount, its base removed (`''` at the bare base); route on it, not on the request's url. */
    subpath: string;
    /** The key the matched state names. */
    delegate: K;
    /** Name of the matched, delegating state. */
    state: N;
    /** The params the pathname alone resolves; search params hold their declared defaults. */
    params: Readonly<DelegateParams<N>>;
  };
}[DelegateState<K, Decls>];

/**
 * Answers a request whose pathname matched a delegating state: fetch-shaped,
 * so a Hono app's `fetch` or a Worker's handler fits bare. It receives the
 * original request, body unread, plus the arguments the adapter was called
 * with; its Response goes out untouched. Read the matched route with
 * {@link delegateContext}.
 */
export type DelegateHandler<Args extends unknown[] = []> = (
  request: Request,
  ...args: Args
) => Response | Promise<Response>;

/**
 * The `delegates` option: a handler for every key a router's states name,
 * extra keys allowed. Every handler shares the adapter's one `Args`.
 */
export type DelegateHandlers<
  Args extends unknown[] = [],
  Decls extends RouteDeclaration = RouteDeclaration,
> = { readonly [K in DelegateKey<Decls>]: DelegateHandler<Args> } & {
  readonly [key: string]: DelegateHandler<Args>;
};

/** Makes `delegates` required when a typed router names delegate keys. */
export type RequiredDelegates<
  Args extends unknown[] = [],
  Decls extends RouteDeclaration = RouteDeclaration,
> =
  string extends DelegateKey<Decls>
    ? unknown
    : [DelegateKey<Decls>] extends [never]
      ? unknown
      : {
          /** Handlers for every key the router names. */
          delegates: DelegateHandlers<Args, Decls>;
        };

/**
 * Answers a request whose pathname matched a response state, handed the
 * verdict, the original request and the arguments the adapter was called
 * with. Run the state's transition and its bound handler here (for example
 * through `lit-ui-router-ssr`); its Response goes out untouched.
 */
export type ServeResponse<Args extends unknown[] = []> = (
  verdict: Extract<Verdict, { kind: 'response' }>,
  request: Request,
  ...args: Args
) => Response | Promise<Response>;

/** Makes `serveResponse` required when a typed router declares response states. */
export type RequiredServeResponse<
  Args extends unknown[] = [],
  Decls extends RouteDeclaration = RouteDeclaration,
> =
  string extends ResponseState<Decls>
    ? unknown
    : [ResponseState<Decls>] extends [never]
      ? unknown
      : {
          /** Answers the router's response states. */
          serveResponse: ServeResponse<Args>;
        };

/** Host hooks for {@link createFetchHandler}: asset IO, which requests get verdicts, delegate handlers, and response states. */
export interface FetchAdapterOptions<
  Args extends unknown[] = [],
  Decls extends RouteDeclaration = RouteDeclaration,
> {
  /**
   * The url path the site is served at, `/` by default. The handler matches
   * each request with the base taken off, so the mount table stays at `/`,
   * returns `null` for a request outside the base, and puts the base back on
   * redirect `Location`s, the canonical `Link` and the shell Request's url.
   * Delegates and `serveResponse` get the original request. Defaults to the
   * router's {@link index!ServerRouter.base | base}; a different value
   * throws. Under a base the router doesn't declare, the handler resolves
   * the base once and every request rejects when a mount already carries it.
   */
  base?: string;
  /**
   * Maps a shell verdict's mount to the pathname the shell Request is built
   * at (default: the mount base itself). The hook for aliased mounts whose
   * shell asset lives under another prefix (e.g. a 404 exhibit that borrows
   * the vanilla app's shell).
   */
  shellPath?: (mount: string) => string;
  /**
   * Serve the mount's shell asset. The adapter hands over a shell Request
   * already rewritten to {@link FetchAdapterOptions.shellPath | shellPath} and, for a status'd shell, already
   * stripped of conditional validators — so the host returns the RAW asset
   * Response (`(mount, request) => env.ASSETS.fetch(request)`) and the adapter
   * owns the status relabel and Link header on the way out. REQUIRED: asset IO
   * is the one thing a runtime-neutral adapter cannot default.
   */
  serveShell: (mount: string, request: Request) => Response | Promise<Response>;
  /**
   * Serve a mount-owned miss (`notFound` with a mount: the mount owned the
   * pathname but no route matched). The default answers a minimal `text/plain`
   * 404 — override to serve a real 404 page. A `notFound` without a mount is
   * never routed here: the pathname isn't this router's, so the handler returns
   * `null` and the host serves it.
   */
  serveNotFound?: (
    mount: string,
    request: Request,
  ) => Response | Promise<Response>;
  /**
   * Which requests get verdicts. The default is the navigation heuristic the
   * Connect adapter uses (and Vite's HTML fallback mirrors): GET/HEAD requests
   * whose Accept includes `text/html`. Module and asset fetches (`Accept: *​/*`)
   * pass as `null`. Override with `() => true` when the handler runs behind the
   * static layer and should judge everything. Delegating states ignore it:
   * they answer every request that matches them.
   */
  shouldHandle?: (request: Request) => boolean;
  /**
   * Handlers for the keys states name in {@link index!RouteDeclaration.delegate | `delegate`}.
   * A request of any method or Accept that matches a delegating state goes
   * to its handler, called with the original request and the arguments the
   * adapter got (`delegates: { ledger: app.fetch }`), so every handler shares
   * one `Args` signature. A typed router requires every key it names at
   * compile time; construction throws when a router from `createServerRouter`
   * names a key missing here. A structural router is checked per request
   * instead, so its delegate verdict throws.
   *
   * Requests outside {@link FetchAdapterOptions.shouldHandle | shouldHandle} only match urls, never
   * a transition, and pass as `null` without matching when the router names
   * no keys (or, for a structural router, when this option is absent).
   */
  delegates?: DelegateHandlers<Args, Decls>;
  /**
   * Answers the states marked {@link index!RouteDeclaration.response | `response`}.
   * A GET or HEAD of any Accept that matches one comes here, so an `<img>`
   * reaches its badge; other methods get a 405. A typed router that declares
   * response states requires it at compile time; construction throws when a
   * router from `createServerRouter` declares one and it is absent. A
   * structural router's response verdict throws per request instead.
   */
  serveResponse?: ServeResponse<Args>;
  /**
   * The request's {@link index!Locals | locals} for a 'simulate' mount's
   * {@link index!MountConfig.setup | setup} hooks, read with
   * {@link index!locals | locals(transition)}: a cookie check, or an
   * async session lookup (the hooks' settle timer doesn't count it). It runs
   * on the navigation path only, and only for a mount with `setup`; called
   * with the original request and the adapter's arguments (a Worker's `env`
   * holds a session secret), so it is an `Args` inference site like
   * `serveResponse`. A throw reaches the host.
   *
   * The verdict now varies with what it reads, so a cache in front must too:
   * name the headers it reads in {@link FetchAdapterOptions.vary | vary}, or
   * set `Cache-Control: private`. The adapter can't know which header it read.
   */
  locals?: (request: Request, ...args: Args) => Locals | Promise<Locals>;
  /**
   * Request headers {@link FetchAdapterOptions.locals | locals} reads, such as
   * `['Cookie']`, merged into `Vary` on every redirect, shell, denied shell
   * and not-found answer of a mount with `setup`, without repeating a name
   * the response already varies on. Mounts without `setup` answer the same
   * for every request and are left alone; delegates and response states set
   * their own headers. A router `createServerRouter` didn't build can't show
   * its mounts' `setup`, so every answer of its mounts gets it.
   */
  vary?: readonly string[];
}

// A fresh Response, so the headers of an asset or a host's not-found Response stay untouched even when immutable.
const withVary = (response: Response, vary: readonly string[]): Response => {
  const headers = new Headers(response.headers);
  headers.set('Vary', mergeVary(headers.get('Vary'), vary));

  return new Response(response.body, {
    status: response.status,
    headers,
  });
};

const acceptsHtml = (request: Request): boolean => {
  const accept = request.headers.get('accept');

  return accept?.includes('text/html') ?? false;
};

const isNavigation = (request: Request): boolean =>
  (request.method === 'GET' || request.method === 'HEAD') &&
  acceptsHtml(request);

// The request's origin (`scheme://host`), the same runtime-neutral parse
// index.ts's pathnameOf uses to strip it. A WinterCG Request.url is always
// absolute, so this always matches; the shell Request is built at origin +
// shellPath so it points at the asset, not the route path.
const originOf = (url: string): string => {
  const match = ORIGIN.exec(url);

  return match ? match[0] : '';
};

// Status'd shells must suppress the conditional path (Verdict contract): the
// asset fetch has to answer 200 + full body so the relabel never manufactures
// a bodied 304 — or a body-less 404. The shell Request is freshly constructed,
// so its headers are mutable (unlike the immutable incoming request).
const stripValidators = (request: Request): void => {
  request.headers.delete('If-None-Match');
  request.headers.delete('If-Modified-Since');
};

const defaultServeNotFound = (mount: string, request: Request): Response =>
  new Response(
    request.method === 'HEAD' ? null : `404 Not Found — ${mount}\n`,
    {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    },
  );

type DelegateVerdict = Extract<Verdict, { kind: 'delegate' }>;

type ResponseVerdict = Extract<Verdict, { kind: 'response' }>;

type MarkedVerdict = DelegateVerdict | ResponseVerdict;

interface DelegatedRequest {
  context: DelegateContext;
  router: ServerRouter;
}

// Keyed by the Request object itself: a clone or a rebuilt Request carries no context.
const delegatedRequests = sharedWeakMap<Request, DelegatedRequest>(
  'ui-router-server/delegate',
);

const missingDelegate = (key: string): Error =>
  new Error(`No handler in delegates for delegate key '${key}'`);

const missingServeResponse = (state: string): Error =>
  new Error(`No serveResponse for response state '${state}'`);

// Fail fast: a key the tree names but the host never mapped is a deploy bug.
const checkDelegates = <Args extends unknown[]>(
  registration: DelegateRegistration | undefined,
  delegates: Readonly<Record<string, DelegateHandler<Args>>>,
): void => {
  for (const key of registration?.keys ?? []) {
    if (!Object.hasOwn(delegates, key)) throw missingDelegate(key);
  }
};

const checkServeResponse = (
  registration: DelegateRegistration | undefined,
  served: boolean,
): void => {
  const [state] = registration?.responses ?? [];

  if (state !== undefined && !served) throw missingServeResponse(state);
};

// Non-navigations only ever reach a marked state, so a registered router matches urls and never replays a transition.
const markedMatcher = (
  router: ServerRouter,
  registration: DelegateRegistration | undefined,
): ((url: string) => Promise<MarkedVerdict | null>) => {
  if (registration !== undefined) return (url) => registration.markedFor(url);

  return async (url) => {
    const verdict = await router.resolve(url);

    return verdict.kind === 'delegate' || verdict.kind === 'response'
      ? verdict
      : null;
  };
};

const methodNotAllowed = (): Response =>
  new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });

const isDelegatedTo = <K extends string>(
  context: DelegateContext,
  key: K,
): context is DelegateContext<K> => context.delegate === key;

/**
 * The route a request matched when the fetch adapter delegated it to `key`'s
 * handler: `{ mount, subpath, delegate, state, params }`. Call it with the
 * very Request the handler received (`c.req.raw` in a Hono route): the
 * context is keyed by that object, so `request.clone()` or
 * `new Request(request)` has none. Pass the router to type `state` and
 * `params` from its `as const` routes and to check the request came through it.
 *
 * @param request - the request a delegate handler received
 * @param key - the delegate key the handler is mapped to
 * @param router - the router the adapter was built with
 * @throws when the request was not delegated, was delegated to another key,
 * or came through another router
 */
export function delegateContext<
  K extends DelegateKey<Decls>,
  Decls extends RouteDeclaration = RouteDeclaration,
>(
  request: Request,
  key: K,
  router?: ServerRouter<Decls>,
): DelegateContext<K, Decls> {
  const delegated = delegatedRequests.get(request);

  if (delegated === undefined)
    throw new Error(
      `delegateContext: this request was not delegated (expected '${key}'); pass the Request the handler received, not a clone`,
    );

  const { context } = delegated;

  if (!isDelegatedTo(context, key))
    throw new Error(
      `delegateContext: this request was delegated to '${context.delegate}', not '${key}'`,
    );

  if (router !== undefined && router !== delegated.router)
    throw new Error(
      `delegateContext: this request was delegated by a handler built from another router`,
    );

  return context;
}

/**
 * Wraps a {@link ServerRouter} as a WinterCG fetch handler. `resolve()` is always
 * async (the simulate tier's lazy boundary), which fetch absorbs naturally —
 * with matcher-tier mounts nothing async ever actually runs.
 *
 * - `redirect` -> `Response(null, { status, Location })`, the request's search
 *   MERGED into the location via {@link mergeSearch} (targets that declare their
 *   own query keep it — never `?a=1?b=2`).
 * - `shell` -> {@link FetchAdapterOptions.serveShell | serveShell} on a Request rewritten to {@link FetchAdapterOptions.shellPath | shellPath}, the raw
 *   asset Response wrapped with a `Link: <path>; rel="canonical"` header: the
 *   request's own path with the base on and the query dropped (each route
 *   path is its own page, prerendered or not).
 * - `shell` with status (the otherwise projection's 404, a malformed url's
 *   400) -> validators stripped, the asset Response's status relabeled to the
 *   verdict's, no canonical Link (an error page is not a page to index).
 * - `notFound` with a mount -> {@link FetchAdapterOptions.serveNotFound | serveNotFound} (honest 404).
 * - `delegate`, for any request -> the handler {@link FetchAdapterOptions.delegates | delegates} maps its key to,
 *   called with the original request and the handler's own extra arguments
 *   (`handler(request, env, ctx)` reaches `delegate(request, env, ctx)`); its
 *   Response goes out untouched and its throw propagates to the host.
 * - `response`, for a GET or HEAD of any Accept -> {@link FetchAdapterOptions.serveResponse | serveResponse},
 *   its Response untouched; any other method -> 405.
 * - `notFound` without a mount, or a non-navigation request that matches no
 *   delegating or response state -> `null` (the host serves it however it
 *   would have). Non-navigations only match urls, never a transition, and
 *   skip matching when the router names no delegate keys or response states.
 *
 * `R` is the router's type and `Args` the host's extra handler arguments;
 * write both (`createFetchHandler<typeof router, [Env]>`) or annotate the
 * result (`const handle: FetchHandler<[Env]> = …`), so the router's delegate
 * keys stay checked.
 *
 * @throws at construction when the router names a delegate key
 * {@link FetchAdapterOptions.delegates | delegates} lacks, or declares a
 * response state without {@link FetchAdapterOptions.serveResponse | serveResponse}
 */
export function createFetchHandler<
  R extends ServerRouter,
  Args extends unknown[] = [],
>(
  router: R,
  options: FetchAdapterOptions<Args, ServerRouterDeclarations<R>> &
    RequiredDelegates<Args, ServerRouterDeclarations<R>> &
    RequiredServeResponse<Args, ServerRouterDeclarations<R>>,
): FetchHandler<Args> {
  const base = baseFor(router, options.base, 'createFetchHandler');
  const ready = checkUndeclaredBase(router, base, 'createFetchHandler');
  ready.catch(() => {});

  const {
    serveShell,
    serveNotFound = defaultServeNotFound,
    shellPath = (mount) => mount,
    shouldHandle = isNavigation,
    serveResponse,
    locals,
    vary = [],
  } = options;

  const varies = variesWith(router, vary);

  // SAFETY: a DelegateHandlers record keyed by string; the key check below covers the typed keys at runtime.
  const delegates = (options.delegates ?? {}) as Readonly<
    Record<string, DelegateHandler<Args>>
  >;

  const registration = registeredDelegates(router);
  checkDelegates(registration, delegates);
  checkServeResponse(registration, serveResponse !== undefined);

  const marking =
    registration === undefined
      ? options.delegates !== undefined || serveResponse !== undefined
      : registration.keys.size > 0 || registration.responses.size > 0;

  const markedFor = markedMatcher(router, registration);

  const delegateTo = (
    verdict: DelegateVerdict,
    request: Request,
    args: Args,
  ): Response | Promise<Response> => {
    const { delegate, mount, subpath, state, params } = verdict;

    if (!Object.hasOwn(delegates, delegate)) throw missingDelegate(delegate);
    delegatedRequests.set(request, {
      context: { mount, subpath, delegate, state, params },
      router,
    });

    return delegates[delegate](request, ...args);
  };

  const respondTo = (
    verdict: ResponseVerdict,
    request: Request,
    args: Args,
  ): Response | Promise<Response> => {
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return methodNotAllowed();

    if (serveResponse === undefined) throw missingServeResponse(verdict.state);

    return serveResponse(verdict, request, ...args);
  };

  const answerMarked = (
    verdict: MarkedVerdict,
    request: Request,
    args: Args,
  ): Response | Promise<Response> =>
    verdict.kind === 'delegate'
      ? delegateTo(verdict, request, args)
      : respondTo(verdict, request, args);

  const answer = async (
    verdict: Exclude<Verdict, MarkedVerdict>,
    request: Request,
    url: string,
  ): Promise<Response | null> => {
    if (verdict.kind === 'redirect') {
      return new Response(null, {
        status: verdict.status,
        headers: {
          Location: mergeSearch(
            withBase(base, verdict.location),
            searchOf(request.url),
          ),
        },
      });
    }

    if (verdict.kind === 'shell') {
      const shellRequest = new Request(
        originOf(request.url) + withBase(base, shellPath(verdict.mount)),
        request,
      );

      if (verdict.status !== undefined) stripValidators(shellRequest);
      const asset = await serveShell(verdict.mount, shellRequest);
      const headers = new Headers(asset.headers);

      // No canonical Link on a status'd shell: an error page is not a page to index.
      if (verdict.status === undefined)
        headers.append('Link', canonicalLink(base, url));

      return new Response(asset.body, {
        status: verdict.status ?? asset.status,
        headers,
      });
    }

    if (verdict.mount === undefined) return null;

    return serveNotFound(verdict.mount, request);
  };

  // The request's url as the mounts see it, or undefined outside the base.
  const routedUrl = (url: string): string | undefined =>
    base === '/'
      ? url
      : stripBase(base, url.slice(originOf(url).length) || '/');

  return async (request, ...args) => {
    const url = routedUrl(request.url);

    if (url === undefined) return null;
    await ready;

    if (!shouldHandle(request)) {
      if (!marking) return null;
      const verdict = await markedFor(url);

      return verdict === null ? null : answerMarked(verdict, request, args);
    }

    const verdict = await router.resolve(
      url,
      locals && { locals: () => locals(request, ...args) },
    );

    if (verdict.kind === 'delegate' || verdict.kind === 'response')
      return answerMarked(verdict, request, args);
    const response = await answer(verdict, request, url);

    return response !== null && varies(verdict.mount)
      ? withVary(response, vary)
      : response;
  };
}
