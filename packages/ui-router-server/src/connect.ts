/**
 * The Connect adapter: verdicts as Node-style `(req, res, next)` middleware.
 * One artifact covers every Connect-shaped stack — Express 4/5, bare
 * Connect, Koa via `koa-connect`, Fastify via `@fastify/middie`, and Vite's
 * dev/preview servers (see `./vite`) — and it is the honest-status upgrade
 * of the classic always-200 SPA fallback: redirect verdicts answer 302,
 * mount-owned misses answer 404, and only real routes reach the shell.
 *
 * The adapter owns verdict → response mechanics (status mapping,
 * {@link mergeSearch} on redirect Locations, validator stripping and status
 * relabeling on status'd shells); the HOST supplies asset IO. The default
 * host is the downstream stack itself: shells rewrite `req.url` to the
 * mount's shell path and `next()` into `express.static`/`sirv`/Vite —
 * which is why this middleware mounts BEFORE the static layer, exactly
 * where `connect-history-api-fallback` sits. Override {@link ConnectAdapterOptions.serveShell | serveShell} /
 * {@link ConnectAdapterOptions.serveNotFound | serveNotFound} to take asset IO in hand.
 *
 * Dependency-free, like the tiers it fronts: the request/response types
 * below declare the minimal structural surface the adapter touches (the
 * runtime-globals discipline applied to `node:http`), so Node, Express and
 * Connect objects all fit without this package needing node types — and
 * the DOM-free compile keeps enforcing runtime-neutrality everywhere else.
 */

import {
  baseFor,
  canonicalLink,
  checkUndeclaredBase,
  searchOf,
  stripBase,
  withBase,
} from './base-path.ts';
import { registeredDelegates } from './delegate-registry.ts';
import type { Locals } from './locals.ts';
import { mergeSearch } from './server-router.ts';
import type { ServerRouter, Verdict } from './server-router.ts';
import { mergeVary, variesWith } from './vary-header.ts';

type ShellVerdict = Extract<Verdict, { kind: 'shell' }>;

/** The subset of `http.IncomingMessage` the middleware reads (and rewrites). */
export interface ConnectRequest {
  /** The request target (`pathname?search`); the default shell host rewrites it. */
  url?: string;
  /** The HTTP method, read by the navigation heuristic. */
  method?: string;
  /** Request headers, lowercase-keyed; the adapter reads `accept` and strips validators. */
  headers: Record<string, string | string[] | undefined>;
}

/**
 * The subset of `http.ServerResponse` the middleware writes. `writeHead` is
 * variadic to admit Node's `(status, statusMessage?, headers?)` overloads —
 * the relabeling patch must forward whichever shape the downstream used.
 */
export interface ConnectResponse {
  /** Writes the status line and headers; patched to relabel a status'd shell. */
  writeHead(statusCode: number, ...rest: unknown[]): void;
  /** Sets one response header (the canonical `Link` on a shell verdict). */
  setHeader(name: string, value: string): void;
  /** Reads a header an earlier layer set, so the `vary` option merges into its `Vary`. */
  getHeader?(name: string): string | number | readonly string[] | undefined;
  /** Ends the response, optionally with a body. */
  end(body?: string): void;
}

/** Connect's continuation: call with no argument to pass, with an error to fail. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Connect's next() takes any thrown value
export type ConnectNext = (error?: unknown) => void;

/** Connect-shaped middleware: what {@link createConnectMiddleware} returns. */
export type ConnectMiddleware = (
  req: ConnectRequest,
  res: ConnectResponse,
  next: ConnectNext,
) => void;

/** Host hooks for {@link createConnectMiddleware}: asset IO, and which requests get verdicts. */
export interface ConnectAdapterOptions {
  /**
   * The url path the site is served at, such as Vite's `base`; `/` by
   * default. The middleware matches `req.url` with the base taken off, so
   * the mount table stays at `/`, passes a request outside the base to
   * `next()` untouched, and puts the base back on redirect `Location`s, the
   * canonical `Link` and the url the default {@link ConnectAdapterOptions.serveShell | serveShell}
   * hands downstream. A host `serveShell` sees `req.url` with the base on.
   * Defaults to the router's {@link index!ServerRouter.base | base}; a
   * different value throws. Under a base the router doesn't declare, the
   * middleware resolves the base once and fails every request through
   * `next(error)` when a mount already carries it.
   */
  base?: string;
  /**
   * Maps a shell verdict's mount to the path the default {@link ConnectAdapterOptions.serveShell | serveShell}
   * rewrites `req.url` to (default: the mount base itself). The hook for
   * aliased mounts whose shell lives under another prefix.
   */
  shellPath?: (mount: string) => string;
  /**
   * Serve the mount's shell. The default rewrites `req.url` to
   * {@link ConnectAdapterOptions.shellPath | shellPath} and `next()`s into the downstream static layer. By the
   * time this runs the adapter has already done the status'd-shell
   * mechanics: request validators stripped and the response relabeled to
   * the verdict's status — a host override only owns the asset IO. The
   * verdict arrives last, so a host can serve a 404 page for the `otherwise`
   * projection's `status`.
   */
  serveShell?: (
    mount: string,
    req: ConnectRequest,
    res: ConnectResponse,
    next: ConnectNext,
    verdict: ShellVerdict,
  ) => void;
  /**
   * Serve a mount-owned miss (`notFound` with a mount: the mount owned the
   * pathname but no route matched). The default answers a minimal
   * `text/plain` 404 — override to serve a real 404 page. A `notFound`
   * without a mount is never routed here: the pathname isn't this router's,
   * so the middleware always passes it through untouched.
   */
  serveNotFound?: (
    mount: string,
    req: ConnectRequest,
    res: ConnectResponse,
    next: ConnectNext,
  ) => void;
  /**
   * Which requests get verdicts. The default is the navigation heuristic
   * `connect-history-api-fallback` established (and Vite's own HTML
   * fallback mirrors): GET/HEAD requests whose Accept includes
   * `text/html`. Module and asset fetches (`Accept: *​/*`) pass through
   * untouched — essential under Vite, where a mount's module URLs live on
   * the same paths as its routes. Override with `() => true` when the
   * middleware sits behind the static layer and should judge everything.
   */
  shouldHandle?: (req: ConnectRequest) => boolean;
  /**
   * How delegating states are served. Connect has no fetch-shaped handler
   * bridge, so `'next'` is the only mode: a navigation that matches a
   * delegating state passes to the downstream stack, which must serve it.
   * Without it, construction throws for a router from `createServerRouter`
   * that names delegate keys, and a structural router's delegate verdict
   * fails the request through `next(error)`.
   */
  delegates?: 'next';
  /**
   * How response states are served, as for {@link ConnectAdapterOptions.delegates | delegates}:
   * `'next'` passes a navigation that matches one to the downstream stack,
   * which must answer it. Without it, construction throws for a router from
   * `createServerRouter` that declares response states, and a structural
   * router's response verdict fails the request through `next(error)`.
   */
  responses?: 'next';
  /**
   * The request's `Locals` for a 'simulate' mount's `setup` hooks, read with
   * `locals(transition)` from `ui-router-server`. It runs for handled
   * requests only, and only for a mount with `setup`; a throw or rejection
   * fails the request through `next(error)`. The verdict now varies with
   * what it reads, so name the headers it reads in `vary`, or set
   * `Cache-Control: private` on those answers.
   */
  locals?: (req: ConnectRequest) => Locals | Promise<Locals>;
  /**
   * Request headers `locals` reads, such as `['Cookie']`, merged into `Vary`
   * on every redirect, shell, denied shell and not-found answer of a mount
   * with `setup`, a `Vary` the downstream layer sets included, without
   * repeating a name. Mounts without `setup` answer the same for every
   * request and are left alone; delegates and response states pass
   * downstream untouched. A router `createServerRouter` didn't build can't
   * show its mounts' `setup`, so every answer of its mounts gets it.
   */
  vary?: readonly string[];
}

const isHeaderString = (
  value: string | string[] | undefined,
): value is string => typeof value === 'string';

const acceptsHtml = (req: ConnectRequest): boolean => {
  const accept = req.headers.accept;

  return isHeaderString(accept) && accept.includes('text/html');
};

const isNavigation = (req: ConnectRequest): boolean =>
  (req.method === 'GET' || req.method === 'HEAD') && acceptsHtml(req);

// Status'd shells must suppress the conditional path (Verdict contract):
// the downstream serve has to answer 200 + full body so the relabel never
// manufactures a bodied 304 — or a body-less 404.
const stripValidators = (req: ConnectRequest): void => {
  delete req.headers['if-none-match'];
  delete req.headers['if-modified-since'];
};

// The verdict's status wins outright over whatever the downstream layer
// writes — express.static and sirv both decide their own status, so the
// override has to happen at writeHead (Node's implicit header flush funnels
// through it too). A 304 passes unrelabeled per the Verdict contract: it
// has no body, and the stripped validators make one unreachable anyway.
const relabel = (res: ConnectResponse, status: number): void => {
  const writeHead = res.writeHead.bind(res);
  res.writeHead = (downstream: number, ...rest: unknown[]) =>
    writeHead(downstream === 304 ? downstream : status, ...rest);
};

// Node's setHeader replaces: a Link the downstream layer sets joins the canonical one.
const setCanonical = (res: ConnectResponse, canonical: string): void => {
  const setHeader = res.setHeader.bind(res);

  res.setHeader = (name, value) =>
    setHeader(
      name,
      name.toLowerCase() !== 'link' || value.includes(canonical)
        ? value
        : `${canonical}, ${value}`,
    );

  setHeader('Link', canonical);
};

// Node's setHeader and writeHead replace: a Vary an earlier or downstream layer sets merges with the adapter's names.
const addVary = (res: ConnectResponse, vary: readonly string[]): void => {
  const setHeader = res.setHeader.bind(res);
  const writeHead = res.writeHead.bind(res);

  // A later write keeps what res already holds: the earlier layer's names, the adapter's, and its own.
  const kept = (value: string | readonly string[]): string =>
    mergeVary([res.getHeader?.('Vary') ?? [], value].flat().map(String), vary);

  res.setHeader = (name, value) =>
    setHeader(name, name.toLowerCase() === 'vary' ? kept(value) : value);
  res.writeHead = (status: number, ...rest: unknown[]) =>
    writeHead(
      status,
      ...rest.map((arg) => {
        // Node's raw form: each name at an even offset, its value after it; the names merge into the first Vary pair only.
        if (Array.isArray(arg)) {
          const raw: unknown[] = arg;

          const first = raw.findIndex(
            (name, index) =>
              index % 2 === 0 && String(name).toLowerCase() === 'vary',
          );

          return raw.map((value, index) =>
            index === first + 1 && first !== -1
              ? // SAFETY: Node's raw form gives each name's value as a string.
                kept(value as string)
              : value,
          );
        }

        // SAFETY: Object(arg) === arg holds for any non-primitive, from any realm.
        return Object(arg) === arg
          ? Object.fromEntries(
              Object.entries(arg as object).map(([name, value]) => [
                name,
                // SAFETY: a header value Node takes is a string or a list of strings.
                name.toLowerCase() === 'vary'
                  ? kept(value as string | string[])
                  : value,
              ]),
            )
          : arg;
      }),
    );

  setHeader('Vary', kept([]));
};

const defaultServeNotFound = (
  mount: string,
  req: ConnectRequest,
  res: ConnectResponse,
): void => {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(req.method === 'HEAD' ? undefined : `404 Not Found — ${mount}\n`);
};

const unservedDelegate = (key: string): Error =>
  new Error(
    `createConnectMiddleware: a delegate verdict for '${key}' needs delegates: 'next'`,
  );

const unservedResponse = (state: string): Error =>
  new Error(
    `createConnectMiddleware: a response verdict for '${state}' needs responses: 'next'`,
  );

/**
 * Wraps a {@link ServerRouter} as Connect middleware. Mount it BEFORE the
 * static layer; the default host serves shells by rewriting `req.url` and
 * `next()`ing into it. `resolve()` is always async (the simulate tier's
 * lazy boundary), which Connect absorbs naturally — with matcher-tier
 * mounts nothing async ever actually runs.
 *
 * Under a {@link ConnectAdapterOptions.base | base}, the mounts see each
 * url with the base taken off, and every url the middleware writes gets it
 * back.
 *
 * - `redirect` → `writeHead(302, { Location })`, the request's search
 *   MERGED into the verdict's location via {@link mergeSearch} (targets that
 *   declare their own query keep it — never `?a=1?b=2`).
 * - `shell` → `Link: <path>; rel="canonical"`, the request's own path with
 *   the base on and the query dropped (each route path is its own page,
 *   prerendered or not), then {@link ConnectAdapterOptions.serveShell | serveShell}.
 * - `shell` with status (the otherwise projection's 404, a malformed url's
 *   400) → validators stripped, downstream status relabeled, no canonical
 *   Link (an error page is not a page to index), then
 *   {@link ConnectAdapterOptions.serveShell | serveShell}.
 * - `notFound` with a mount → {@link ConnectAdapterOptions.serveNotFound | serveNotFound} (honest 404).
 * - `notFound` without a mount, or a non-navigation request → `next()`.
 * - `delegate` → `next()` with {@link ConnectAdapterOptions.delegates | `delegates: 'next'`}; mount the
 *   handlers for delegating states downstream.
 * - `response` → `next()` with {@link ConnectAdapterOptions.responses | `responses: 'next'`}; answer
 *   response states downstream.
 *
 * @throws at construction when the router names delegate keys and
 * {@link ConnectAdapterOptions.delegates | delegates} is not `'next'`, or
 * declares response states and {@link ConnectAdapterOptions.responses | responses} is not `'next'`
 */
export function createConnectMiddleware(
  router: ServerRouter,
  options: ConnectAdapterOptions = {},
): ConnectMiddleware {
  const base = baseFor(router, options.base, 'createConnectMiddleware');
  const ready = checkUndeclaredBase(router, base, 'createConnectMiddleware');
  ready.catch(() => {});

  const {
    shellPath = (mount) => mount,
    serveShell = (mount, req, _res, next) => {
      req.url = withBase(base, shellPath(mount));
      next();
    },
    serveNotFound = defaultServeNotFound,
    shouldHandle = isNavigation,
    locals,
    vary = [],
  } = options;

  const varies = variesWith(router, vary);

  const passDelegates = options.delegates === 'next';
  const passResponses = options.responses === 'next';
  const registration = registeredDelegates(router);
  const keys = registration?.keys ?? new Set<string>();
  const responses = registration?.responses ?? new Set<string>();

  if (!passDelegates && keys.size > 0)
    throw new Error(
      `createConnectMiddleware: the router names delegate keys (${[...keys].join(', ')}); Connect cannot call them, so pass delegates: 'next' and serve those states downstream`,
    );

  if (!passResponses && responses.size > 0)
    throw new Error(
      `createConnectMiddleware: the router declares response states (${[...responses].join(', ')}); Connect cannot answer them, so pass responses: 'next' and answer those states downstream`,
    );

  return (req, res, next) => {
    const url = stripBase(base, req.url ?? '/');

    if (url === undefined || !shouldHandle(req)) {
      next();

      return;
    }

    const search = searchOf(url);
    let passed = false;

    const pass: ConnectNext = (...args) => {
      passed = true;
      next(...args);
    };

    // A throw after the request was passed on has no second next() to take.
    const fail: ConnectNext = (error) => {
      if (passed) throw error;

      next(error);
    };

    ready
      .then(() => router.resolve(url, locals && { locals: () => locals(req) }))
      .then((verdict) => {
        if (
          verdict.kind !== 'delegate' &&
          verdict.kind !== 'response' &&
          varies(verdict.mount)
        )
          addVary(res, vary);

        if (verdict.kind === 'redirect') {
          res.writeHead(verdict.status, {
            Location: mergeSearch(withBase(base, verdict.location), search),
          });
          res.end();

          return;
        }

        if (verdict.kind === 'shell') {
          if (verdict.status === undefined) {
            setCanonical(res, canonicalLink(base, url));
          } else {
            stripValidators(req);
            relabel(res, verdict.status);
          }

          serveShell(verdict.mount, req, res, pass, verdict);

          return;
        }

        if (verdict.kind === 'delegate' && !passDelegates) {
          pass(unservedDelegate(verdict.delegate));

          return;
        }

        if (verdict.kind === 'response' && !passResponses) {
          pass(unservedResponse(verdict.state));

          return;
        }

        if (
          verdict.kind === 'delegate' ||
          verdict.kind === 'response' ||
          verdict.mount === undefined
        ) {
          pass();

          return;
        }

        serveNotFound(verdict.mount, req, res, pass);
      })
      .catch(fail);
  };
}
