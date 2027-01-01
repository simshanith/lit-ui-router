// The verdict core; the simulate strategy arrives through the caller's loader, so this module never reaches @uirouter/core at runtime.

import type { RouterParams } from '@repo/router-types';

import { mountsUnder, normalizeBase as siteBase, pathOf } from './base-path.ts';
import { registerDelegates } from './delegate-registry.ts';
import { isGuardedVerdict, markGuarded } from './guard-marks.ts';
import { warnMountDiagnostics } from './dev-warn.ts';
import { decodeUrl } from './malformed-url.ts';
import { compileResolver, REDIRECT_STATUS_CODES } from './redirects.ts';
import type {
  CompiledResolver,
  RedirectRule,
  RedirectStatusCode,
  RedirectTarget,
  RouteDeclaration,
  RouteIndex,
  RouteMatch,
  RouteTableConfig,
  UrlPatternMatcherCompiler,
} from './redirects.ts';
import type { ResolveOptions } from './locals.ts';
import type { SimulateRouter } from './mount-hooks.ts';
import { subpathIn } from './site-paths.ts';
import { onOrigin, registerMountPolicies, respell } from './trailing-slash.ts';
import { splitUrl } from '@repo/router-url/url-parts';

// Deprecated without a `@deprecated` tag, which would also flag the fields on `StateDeclaration & ServerStateFields`.
declare module '@uirouter/core' {
  interface StateDeclaration {
    /** The host handler key a server adapter answers this state's url with (see {@link RouteDeclaration.delegate}). */
    delegate?: string;
    /** Marks a response state, answered by the handler bound to its name (see {@link RouteDeclaration.response}). */
    response?: true;
    /** The status this state's `redirectTo` answers with, `302` by default (see {@link RouteDeclaration.redirectStatusCode}). */
    redirectStatusCode?: RedirectStatusCode;
  }
}

/**
 * One mount's routing configuration: its state tree, its redirects, and the
 * tier that resolves them. `R` is the type of `routes`; an `as const` array
 * types the router's delegate keys, response states and state names (see
 * {@link ServerRouter}).
 */
export interface MountConfig<
  R extends readonly RouteDeclaration[] = readonly RouteDeclaration[],
> {
  /** The mount's state tree; dotted names nest, urls append (see {@link RouteDeclaration}). */
  routes: R;
  /** when()-style pattern rules, evaluated before per-state redirectTo entries; `to` suggests the url-full, non-abstract states of `routes`. */
  redirects?: RedirectRule<RedirectState<R[number]> | (string & {})>[];
  /**
   * 'matcher' (default): dependency-free pattern matching plus data
   * redirects. 'simulate': replay through a headless @uirouter/core router,
   * which also runs {@link MountConfig.setup | setup}'s hooks and the
   * {@link MountConfig.denied | denied} projection; without them, both
   * strategies give identical verdicts. Resolves aren't reachable yet; they
   * would arrive as a later, additive field.
   */
  strategy?: 'matcher' | 'simulate';
  /**
   * Url options (defaults: strict, case-sensitive, no squash, slashes as
   * requested); 'simulate' mounts apply all but decodeParams, and reject
   * `types`, which isn't forwarded to their core router yet. Hand the same
   * object to {@link url-config!applyUrlConfig | `applyUrlConfig`} on the
   * client router so both sides compile and format urls alike. Under a
   * `trailingSlash` policy, a url matching a state in the other spelling
   * verdicts as a `308` redirect to the canonical one.
   */
  config?: RouteTableConfig;
  /**
   * How a 'matcher' mount looks up the route a pathname matches. Default: a
   * linear scan that tries every route. {@link routeTrie} walks a segment
   * trie to the few routes whose spelling fits, with the same verdicts, and
   * throws at construction for a route it can't express. Only the index a
   * mount names is bundled. On a 'simulate' mount it throws at construction.
   *
   * @example
   * ```ts
   * import { routeTrie } from 'ui-router-server';
   * import type { MountConfig } from 'ui-router-server';
   *
   * const app: MountConfig = {
   *   routes: [{ name: 'home', url: '' }, { name: 'item', url: '/items/:id' }],
   *   routeIndex: routeTrie,
   * };
   * ```
   */
  routeIndex?: RouteIndex;
  /**
   * The compiler for the mount's
   * {@link url-pattern!urlPattern | urlPattern} urls, for either strategy:
   * {@link url-pattern/server!urlPatternCompiler | `urlPatternCompiler`}. A
   * 'matcher' mount may take
   * {@link url-pattern/server!urlPatternMatcherCompiler | `urlPatternMatcherCompiler`}
   * instead, which leaves the client plugin out of the bundle; a 'simulate'
   * mount given it throws at construction. A mount declaring a urlPattern()
   * url without a compiler throws at construction. Only a mount that names
   * one bundles URLPattern code. Experimental.
   *
   * @example
   * ```ts
   * import type { MountConfig } from 'ui-router-server';
   * import { urlPattern } from 'ui-router-server/url-pattern';
   * import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';
   *
   * const app: MountConfig = {
   *   routes: [{ name: 'user', url: urlPattern('/users/:id') }],
   *   urlPattern: urlPatternCompiler,
   * };
   * ```
   */
  urlPattern?: UrlPatternMatcherCompiler;
  /**
   * Projection of the client's otherwise() rule. `state` references a
   * declared, url-less state that is not abstract (url-less so the unmatched
   * url stays in the address bar, like a server 404 — mirroring the real
   * rule's semantics; core cannot enter an abstract state).
   * When declared, unknown paths under this mount verdict as shell with
   * status 404: the resource genuinely doesn't exist and the shell IS the
   * error page (never 200) — the client boots at the retained path and its
   * own otherwise rule renders the rich notFound state. Redirect rules and
   * route matches take precedence; undeclared keeps the notFound verdict.
   */
  otherwise?: {
    /** Name of the declared, url-less, non-abstract state unknown paths verdict as. */
    state: OtherwiseState<R[number]> | (string & {});
  };
  /**
   * The verdict for a path whose route matches but cannot decode it: a path
   * param holds a malformed percent-escape, as `100%` does in
   * `/contacts/100%`. Default `{ kind: 'shell', status: 400 }`: the client
   * boots at the retained url and renders its own error view. A mount whose
   * {@link MountConfig.denied | denied} status is `404` defaults to the
   * `404` shell instead, and takes no other answer.
   * `{ kind: 'notFound' }` answers it as a path that names nothing, through
   * the host's not-found handling, and `{ kind: 'redirect', location, status }`
   * sends it elsewhere: `location` is a site path without the `base`, like
   * every verdict location, or a full url, and `status` defaults to 302. The
   * router adds `mount`.
   *
   * Routes rank as core ranks them, so a path that a more specific route
   * matches cleanly is never decoded by a less specific one, and a path no
   * route matches gets `otherwise` or `notFound` as usual. Both strategies
   * honour it. `resolve` reads the pathname only, so a malformed escape in a
   * declared search param gets the plain shell; `settle` rejects that url.
   * An unknown `kind`, a redirect without a `location` or with a status other
   * than a {@link RedirectStatusCode}, or a shell `status` outside 200–599 or
   * one that carries no body (204, 205, 304) throws at construction.
   *
   * @example
   * ```ts
   * import type { MountConfig } from 'ui-router-server';
   *
   * const app: MountConfig = {
   *   routes: [{ name: 'contact', url: '/contacts/:id' }],
   *   malformedUrl: { kind: 'notFound' },
   * };
   * ```
   */
  malformedUrl?: MalformedUrlVerdict;
  /**
   * Registers hooks on each headless router a 'simulate' mount builds, after
   * its states and rules: the routing that data can't express, such as an
   * auth guard or a function-form `redirectTo` (an `onStart` hook). A
   * simulate mount builds a router for every request and never reuses it, and
   * `setup` runs in each build, prewarm included, so it must be synchronous,
   * do no I/O, and capture nothing per request: hooks read the request through
   * {@link index!locals | locals}. On a 'matcher' mount it throws at
   * construction.
   *
   * Let nothing outside the router hold it: a subscription or an interval
   * that `setup` starts keeps one more router in memory for every request.
   * Nothing tells `setup` that a request is over, and a hook that releases one
   * doesn't run for a url that starts no transition. Every router is built
   * from the same {@link MountConfig.routes | routes}, so a hook treats a
   * state's `data` and `params` as read-only.
   *
   * A hook that redirects answers as a redirect to the state it lands on,
   * even with `{ location: false }`, which on the client keeps the url: a
   * guard sending a signed-out request to `login` gives a `302` to login's
   * url, as SvelteKit's `redirect()` does. A redirect a hook decides is
   * always a `302`, since a state's
   * {@link RouteDeclaration.redirectStatusCode | redirectStatusCode} belongs
   * to its data `redirectTo` and a cached permanent redirect would outlive a
   * sign-in. A step that follows the source state's data `redirectTo` stays a
   * data redirect with its own status, and a hook landing back on the
   * requested url answers the shell. A url-less landing state has no url to
   * send, so it answers the shell, and {@link MountConfig.denied | denied}
   * turns one landing state into a 403 or 404 shell instead. A hook should
   * redirect rather than return `false`: an aborted or failed transition, like
   * a throwing `setup`, degrades to the plain shell.
   *
   * @example
   * ```ts
   * import type { MountConfig } from 'ui-router-server';
   *
   * const app: MountConfig = {
   *   routes: [
   *     { name: 'home', url: '/' },
   *     { name: 'legacy', url: '/old' },
   *   ],
   *   strategy: 'simulate',
   *   setup(router) {
   *     router.transitionService.onStart({ to: 'legacy' }, (transition) =>
   *       transition.router.stateService.target('home'),
   *     );
   *   },
   * };
   * ```
   */
  setup?: (router: SimulateRouter) => void;
  /**
   * Opts a refusal into a status'd shell: when a
   * {@link MountConfig.setup | setup} hook redirects to this state with the
   * url unmoved (`{ location: false }`), the verdict is the shell at
   * `status` (default `403`) at the requested url, as `otherwise` gives
   * `404`, and the client's own hook then shows the state. Without it, that
   * hook answers as a redirect to the state's url, the common case. Pick the
   * 403 for a static SPA that wants an honest status at the edge while its
   * url stays put; pick `404` to hide that the area exists at all; pick the
   * redirect when the login page should own its url.
   *
   * The url's own state answers as usual, so a direct request for the
   * `denied` state's url is a page. A hook whose redirect moves the url
   * answers as a redirect either way. `otherwise` wins over it, and a
   * delegate or response state never reaches it. A trailing-slash `308`
   * wins over a `403` unless the policy sets
   * {@link index!TrailingSlashPolicy.afterGuard | afterGuard}; a `404`
   * answers first either way, so a guarded url's other spelling answers as
   * an unknown url's does.
   *
   * The status is HTTP semantics, not a security boundary: the shell is public,
   * and data APIs enforce their own auth. The status varies with the
   * request's {@link index!Locals | locals}, so the host sets `Vary` (or
   * `private`) to match, or passes the adapter's `vary` option. `state`
   * names a declared, non-abstract state that neither delegates nor answers
   * a response; on a 'matcher' mount it throws at construction.
   */
  denied?: {
    /** Name of the declared, non-abstract state a refusing hook redirects to. */
    state: DeniedState<R[number]> | (string & {});
    /** The shell's status: `403` (the default) says the area exists, `404` hides it and answers ahead of the trailing-slash `308`; `404` needs {@link MountConfig.otherwise | otherwise}, so an unknown url answers the same 404 shell, and answers a malformed escape with that shell too, so {@link MountConfig.malformedUrl | malformedUrl} stays unset or names it. */
    status?: 403 | 404;
  };
  /**
   * Headless routers a 'simulate' mount builds ahead once its strategy
   * loads. Each serves one request, so this many requests skip the build and
   * later ones build their own; it is not refilled. Default 0: every request
   * builds its router. An integer from 0 to 16; any other value, or a
   * positive count on a 'matcher' mount, throws at construction. A failed
   * prewarm build is dropped silently and requests build on demand.
   *
   * The builds chain onto the import that construction starts, ahead of
   * every request on the mount, so the first request never races them and
   * there is nothing extra to await. In a Cloudflare Worker that constructs
   * its router at module scope, the builds may run during startup: they do
   * no I/O, timers or randomness, so global scope permits them, but their
   * CPU counts toward the Worker's startup time limit.
   */
  prewarm?: number;
  /**
   * Diagnostic kinds this mount means to trip, turned off for it alone: the
   * construction warning skips them and {@link diagnoseMounts} omits them,
   * so development and CI agree. A kind outside {@link MountDiagnosticKind}
   * throws at construction.
   *
   * @example
   * ```ts
   * import type { MountConfig } from 'ui-router-server';
   *
   * // /api owns its bare base and answers it with a 404 on purpose.
   * const mounts = {
   *   '/api': {
   *     routes: [{ name: 'item', url: '/items/:id' }],
   *     ignoreDiagnostics: ['bareBaseNotFound'],
   *   },
   * } satisfies Record<string, MountConfig>;
   * ```
   */
  ignoreDiagnostics?: readonly MountDiagnosticKind[];
}

/**
 * What the caller should serve for a pathname — the one output of
 * {@link ServerRouter.resolve}. Discriminate on `kind`. (Consumer note: under
 * oxlint's switch-exhaustiveness-check + consistent-return combination, an
 * if-chain reads cleaner than a switch over this union.)
 */
export type Verdict =
  /**
   * Serve the app shell. Status precedence: when `status` is absent, serve
   * the shell however you normally would — including 304 conditional
   * responses. When it is set (404 via the otherwise projection, 400 for a
   * url its route cannot decode, 403 or 404 via
   * {@link MountConfig.denied | denied}), the verdict's status wins
   * outright — and you must suppress the conditional path BY STRIPPING the
   * request's validators (If-None-Match, If-Modified-Since) before the
   * assets fetch, so it returns 200 + full body to relabel. Never relabel a
   * 304 itself: it has no body (a 404 with a null body is malformed) and
   * would let a probe read cache freshness for a path that doesn't exist.
   */
  | {
      /** Discriminates the shell verdict. */
      kind: 'shell';
      /** Base of the mount that owned the pathname. */
      mount: string;
      /** Status to serve the shell as; absent means serve it however you normally would. */
      status?: number;
    }
  /**
   * Redirect to `location`: the mount-joined target path, which MAY carry
   * its own query string when the target declares search params. Callers
   * preserving the request's search must MERGE query params into it —
   * string concatenation (`location + url.search`) produces `?a=1?b=2`.
   * The matcher tier resolves pathnames only: incoming search values never
   * flow into redirect params.
   */
  | {
      /** Discriminates the redirect verdict. */
      kind: 'redirect';
      /** Base of the mount that owned the pathname. */
      mount: string;
      /**
       * The mount-joined target path; merge the request's search with {@link mergeSearch}.
       * A route's `redirectTo` names a state, never a url, so a location `createServerRouter`
       * formats can only mean a path on this site: it starts with exactly one `/`, and a
       * leading `//` an empty param would format collapses to one. The adapters answer
       * `location` as written: a custom resolver that returns a `//host` or full-url location
       * redirects there.
       */
      location: string;
      /**
       * Redirect status to answer with: the matched state's {@link RouteDeclaration.redirectStatusCode},
       * else 302; 308 for a trailing-slash respelling.
       */
      status: number;
    }
  /**
   * Hand the request to the host's handler for `delegate`: the pathname
   * matched a state that declares {@link RouteDeclaration.delegate}. Answer
   * any method and any Accept with it, not only navigations.
   */
  | {
      /** Discriminates the delegate verdict. */
      kind: 'delegate';
      /** Base of the mount that owned the pathname. */
      mount: string;
      /** The pathname within the mount, its base removed (`''` at the bare base). */
      subpath: string;
      /** The key the matched state names; the host maps it to a handler. */
      delegate: string;
      /** Name of the matched state. */
      state: string;
      /** The params the pathname alone resolves; search params hold their declared defaults. */
      params: RouterParams;
    }
  /**
   * Answer with the `Response` the handler bound to `state` builds from its
   * resolves: the pathname matched a state that declares
   * {@link RouteDeclaration.response}, decided by url matching alone, with
   * no transition. Never serve the shell for it.
   */
  | {
      /** Discriminates the response verdict. */
      kind: 'response';
      /** Base of the mount that owned the pathname. */
      mount: string;
      /** The pathname within the mount, its base removed (`''` at the bare base). */
      subpath: string;
      /** Name of the matched response state; the host maps it to a handler. */
      state: string;
      /** The params the pathname alone resolves; search params hold their declared defaults. */
      params: RouterParams;
    }
  /** `mount` is set when a mount owned the pathname but nothing matched (per-mount 404s); absent when no mount matched at all. */
  | {
      /** Discriminates the no-route verdict. */
      kind: 'notFound';
      /** Base of the mount that owned the pathname, when one did. */
      mount?: string;
    };

/**
 * What {@link MountConfig.malformedUrl} answers with: a {@link Verdict} of
 * kind `shell`, `notFound` or `redirect`, without the `mount`, which the
 * router adds.
 */
export type MalformedUrlVerdict =
  | {
      /** Serve the mount's shell. */
      kind: 'shell';
      /** Status to serve the shell as; absent serves the plain shell. */
      status?: number;
    }
  | {
      /** Answer through the host's not-found handling. */
      kind: 'notFound';
    }
  | {
      /** Redirect elsewhere. */
      kind: 'redirect';
      /**
       * A path on the site, spelled without its `base` like every verdict
       * location (the adapters add it), or a full or `//host` url.
       */
      location: string;
      /** Redirect status; default 302. */
      status?: RedirectStatusCode;
    };

/** What a {@link MountDiagnostic} reports; new kinds may join the union in a minor release. */
export type MountDiagnosticKind = 'bareBaseNotFound';

/** One {@link diagnoseMounts} finding. Discriminate on `kind`. */
export interface MountDiagnostic {
  /** What the finding reports. */
  kind: MountDiagnosticKind;
  /** Base of the mount the finding is about, normalized as in a {@link Verdict}. */
  mount: string;
  /** What to fix, in a sentence; the development build's construction warning prints it. */
  message: string;
}

declare const routeDeclarations: unique symbol;

/**
 * The compiled resolver {@link createServerRouter} returns: a pathname in, a
 * {@link Verdict} out. `Decls` is the union of the route declarations it was
 * built from, inferred from `as const` routes; the fetch adapter reads its
 * delegate keys and state names. Untyped routes keep the default,
 * {@link RouteDeclaration}, under which keys and names are `string`.
 */
export interface ServerRouter<
  Decls extends RouteDeclaration = RouteDeclaration,
> {
  /**
   * Accepts a pathname, an absolute url string, or anything with a `pathname`
   * (URL, Location). Under a {@link ServerRouter.base | base}, the pathname
   * lies under it, with the base taken off, as the adapters hand it over;
   * verdict mounts and redirect locations come back the same way.
   *
   * A path that begins with `//` below its mount is answered from its
   * collapsed spelling, so no state matches it with an empty leading param:
   * a `302` to that spelling, the redirect that spelling itself answers, or
   * `notFound` when it matches no route.
   */
  resolve(
    pathnameOrUrl: string | { pathname: string },
    options?: ResolveOptions,
  ): Promise<Verdict>;
  /**
   * The url path the site is served at, from `createServerRouter({ base })`,
   * with one trailing slash. The adapters, `serverRouterPlugin` and
   * `prerender` default their own `base` to it.
   */
  readonly base?: string;
  /** Type-only: carries `Decls`; never set at runtime. */
  readonly [routeDeclarations]?: Decls;
}

/** The route declarations a {@link ServerRouter} type was built from. */
export type ServerRouterDeclarations<R extends ServerRouter> =
  R extends ServerRouter<infer Decls> ? Decls : never;

/** The names of a router's response states: `string` for an untyped router. */
export type ResponseState<Decls extends RouteDeclaration = RouteDeclaration> =
  string extends Decls['name']
    ? string
    : Extract<
        Decls,
        {
          /** A typed declaration's response marker. */
          readonly response: true;
        }
      >['name'];

/**
 * Rejects, at compile time, an `as const` row that is both a response state
 * and a delegate: it requires a property naming the offending states.
 */
export type ExclusiveMarkers<
  Decls extends RouteDeclaration = RouteDeclaration,
> = [
  Extract<
    Decls,
    {
      /** A typed declaration's response marker. */
      readonly response: true;
      /** A typed declaration's delegate key. */
      readonly delegate: string;
    }
  >,
] extends [never]
  ? unknown
  : {
      /** The states marked both `response` and `delegate`; a state is a page, a response state or a delegate. */
      responseAndDelegate: Extract<
        Decls,
        {
          /** A typed declaration's response marker. */
          readonly response: true;
          /** A typed declaration's delegate key. */
          readonly delegate: string;
        }
      >['name'];
    };

/**
 * The states an `otherwise` rule may name: the url-less, non-abstract states
 * of `as const` routes, or `string` for untyped routes.
 */
export type OtherwiseState<Decls extends RouteDeclaration = RouteDeclaration> =
  string extends Decls['name']
    ? string
    : Exclude<
        Decls,
        | {
            /** A url-full declaration. */
            readonly url: string;
          }
        | {
            /** An abstract declaration. */
            readonly abstract: true;
          }
      >['name'];

/**
 * The states a {@link MountConfig.denied | denied} projection may name: the
 * non-abstract states of `as const` routes, or `string` for untyped routes.
 */
export type DeniedState<Decls extends RouteDeclaration = RouteDeclaration> =
  string extends Decls['name']
    ? string
    : Exclude<
        Decls,
        {
          /** An abstract declaration. */
          readonly abstract: true;
        }
      >['name'];

/**
 * The states a redirect may target: the url-full, non-abstract states of
 * `as const` routes, or `string` for untyped routes.
 */
export type RedirectState<Decls extends RouteDeclaration = RouteDeclaration> =
  string extends Decls['name']
    ? string
    : Exclude<
        Extract<
          Decls,
          {
            /** A url-full declaration. */
            readonly url: string;
          }
        >,
        {
          /** An abstract declaration. */
          readonly abstract: true;
        }
      >['name'];

/**
 * Rejects, at compile time, a mount whose literal targets its `as const`
 * routes don't declare: it requires a property naming them. `To` is the
 * mount's `redirects` targets, names or {@link RedirectTarget}s,
 * `Otherwise` its `otherwise` state and `Denied` its `denied` state; a
 * `redirectTo`, `to` or `state` widened to `string` passes, as do untyped
 * routes, and the construction checks catch those. A rule whose `to` is
 * widened to `string` widens the whole `redirects` array's `To`, so its
 * sibling literal rules go unchecked too; `redirectTo` rows check one by one.
 */
export type DeclaredTargets<
  Decls extends RouteDeclaration = RouteDeclaration,
  To = never,
  Otherwise = never,
  Denied = never,
> = string extends Decls['name']
  ? unknown
  : ([
      Exclude<
        | (Decls extends {
            /** A row's redirect target. */
            readonly redirectTo: infer Target;
          }
            ? Target extends string
              ? string extends Target
                ? never
                : Target
              : Target extends {
                    /** A target object's state. */
                    readonly state: infer State extends string;
                  }
                ? string extends State
                  ? never
                  : State
                : never
            : never)
        | (To extends string
            ? string extends To
              ? never
              : To
            : To extends {
                  /** A target object's state. */
                  readonly state: infer State extends string;
                }
              ? string extends State
                ? never
                : State
              : never),
        RedirectState<Decls>
      >,
    ] extends [infer Missing]
      ? [Missing] extends [never]
        ? unknown
        : {
            /** The literal redirect targets that name no url-full, non-abstract state of the mount. */
            undeclaredRedirectTargets: Missing;
          }
      : never) &
      ([Otherwise] extends [string]
        ? string extends Otherwise
          ? unknown
          : [Exclude<Otherwise, OtherwiseState<Decls>>] extends [never]
            ? unknown
            : {
                /** The `otherwise` state, when it names no url-less, non-abstract state of the mount. */
                undeclaredOtherwiseState: Exclude<
                  Otherwise,
                  OtherwiseState<Decls>
                >;
              }
        : unknown) &
      ([Denied] extends [string]
        ? string extends Denied
          ? unknown
          : [Exclude<Denied, DeniedState<Decls>>] extends [never]
            ? unknown
            : {
                /** The `denied` state, when it names no non-abstract state of the mount. */
                undeclaredDeniedState: Exclude<Denied, DeniedState<Decls>>;
              }
        : unknown);

/** The delegate member of {@link Verdict}. */
export type DelegateVerdict = Extract<Verdict, { kind: 'delegate' }>;

/** The response member of {@link Verdict}. */
export type ResponseVerdict = Extract<Verdict, { kind: 'response' }>;

/**
 * The most routers a simulate mount builds ahead.
 *
 * @internal
 */
export const PREWARM_MAX = 16;

/** One compiled mount. */
export interface Mount {
  base: string;
  config: MountConfig;
  strategy: 'matcher' | 'simulate';
  compiled: CompiledResolver;
  delegates: Map<string, string>;
  responses: Set<string>;
  prewarm: number;
}

const isUrlText = (input: string | { pathname: string }): input is string =>
  typeof input === 'string';

const pathnameOf = (input: string | { pathname: string }): string =>
  isUrlText(input) ? pathOf(input) : input.pathname;

const join = (base: string, path: string): string =>
  base === '/' ? path || '/' : base + path;

const isStateName = (to: string | RedirectTarget): to is string =>
  typeof to === 'string';

export const toTarget = (to: string | RedirectTarget): RedirectTarget =>
  isStateName(to) ? { state: to } : to;

/**
 * Merges a request's search into a redirect `location` — the correct-by-
 * default replacement for `location + url.search`, which yields `?a=1?b=2`.
 * Params the redirect target declared win; remaining request params are
 * appended (all values of multi-value keys). Accepts the incoming search
 * with or without the leading '?'. Operates on `pathname?search#fragment`
 * strings as produced in redirect verdicts: a fragment (which
 * {@link url-matcher!format | format} emits for a `'#'` param value) is detached
 * before the merge and re-appended after it, so the query keeps its place
 * ahead of the fragment.
 */
export function mergeSearch(location: string, incoming: string): string {
  const query = incoming.startsWith('?') ? incoming.substring(1) : incoming;

  if (!query) return location;
  // The fragment ends the url, so the merged query goes before it.
  const { path: pathname, search, hash: fragment } = splitUrl(location);
  const target = new URLSearchParams(search.substring(1));
  const request = new URLSearchParams(query);
  const keys = new Set<string>();
  request.forEach((_value, key) => keys.add(key));

  for (const key of keys) {
    if (target.has(key)) continue;

    for (const value of request.getAll(key)) target.append(key, value);
  }

  const merged = target.toString();

  return merged ? `${pathname}?${merged}${fragment}` : `${pathname}${fragment}`;
}

// --- Mount compilation (construction-time, strategy-independent) ---------

const normalizeBase = (base: string): string => {
  if (!base.startsWith('/'))
    throw new Error(`Mount '${base}' must start with '/'`);

  return base !== '/' && base.endsWith('/') ? base.slice(0, -1) : base;
};

// The otherwise target must be a declared, URL-LESS state: a url-full
// target would move the client's address bar, and the honest projection of
// that is a redirect, not a shell-404 at the retained path.
const validateOtherwise = (base: string, config: MountConfig): void => {
  if (!config.otherwise) return;

  const state = config.routes.find(
    (route) => route.name === config.otherwise?.state,
  );

  if (!state)
    throw new Error(
      `Mount '${base}': otherwise state '${config.otherwise.state}' is not declared`,
    );

  if (state.url !== undefined)
    throw new Error(
      `Mount '${base}': otherwise state '${config.otherwise.state}' must be url-less (the unmatched url stays in the address bar)`,
    );

  if (state.abstract)
    throw new Error(
      `Mount '${base}': otherwise state '${config.otherwise.state}' must not be abstract`,
    );
};

const MALFORMED_URL_KINDS: ReadonlySet<string> = new Set([
  'shell',
  'notFound',
  'redirect',
]);

const NULL_BODY_STATUSES: ReadonlySet<number> = new Set([204, 205, 304]);

const isShellStatus = (status: number): boolean =>
  Number.isInteger(status) &&
  status >= 200 &&
  status <= 599 &&
  !NULL_BODY_STATUSES.has(status);

// Data a JS caller may get wrong; the adapters would throw on it per request instead.
const validateMalformedUrl = (base: string, config: MountConfig): void => {
  const outcome = config.malformedUrl;

  if (outcome === undefined) return;

  if (!MALFORMED_URL_KINDS.has(outcome.kind))
    throw new Error(
      `Mount '${base}': malformedUrl kind must be 'shell', 'notFound' or 'redirect'`,
    );

  if (outcome.kind === 'redirect' && !outcome.location)
    throw new Error(
      `Mount '${base}': a malformedUrl redirect needs a location`,
    );

  if (
    outcome.kind === 'redirect' &&
    outcome.status !== undefined &&
    !REDIRECT_STATUS_CODES.includes(outcome.status)
  )
    throw new Error(
      `Mount '${base}': a malformedUrl redirect status must be one of ${REDIRECT_STATUS_CODES.join(', ')}`,
    );

  // A Response throws outside 200-599, and a status'd shell relabels the shell's body, which a null-body status cannot carry.
  if (
    outcome.kind === 'shell' &&
    outcome.status !== undefined &&
    !isShellStatus(outcome.status)
  )
    throw new Error(
      `Mount '${base}': a malformedUrl shell status must be an integer from 200 to 599 that carries a body`,
    );
};

// A denied state is landed on with the url unmoved, so it must be a page a transition can enter.
const validateDenied = (base: string, config: MountConfig): void => {
  if (!config.denied) return;
  const name = config.denied.state;

  if (config.strategy !== 'simulate')
    throw new Error(`Mount '${base}': denied needs the 'simulate' strategy`);

  const state = config.routes.find((route) => route.name === name);

  if (!state)
    throw new Error(`Mount '${base}': denied state '${name}' is not declared`);

  if (state.abstract)
    throw new Error(
      `Mount '${base}': denied state '${name}' must not be abstract`,
    );

  if (state.delegate !== undefined || state.response)
    throw new Error(
      `Mount '${base}': denied state '${name}' must be a page, not a delegate or response state`,
    );

  if (name === config.otherwise?.state)
    throw new Error(
      `Mount '${base}': denied state '${name}' is also the otherwise state`,
    );

  const { status } = config.denied;

  if (status !== undefined && status !== 403 && status !== 404)
    throw new Error(
      `Mount '${base}': denied status ${String(status)} must be 403 or 404`,
    );

  if (status === 404) validateHidden(base, config);
};

// A denied 404 hides an area only while every answer that could name it matches an unknown url's.
const validateHidden = (base: string, config: MountConfig): void => {
  if (!config.otherwise)
    throw new Error(
      `Mount '${base}': denied status 404 needs otherwise; without it an unknown url gets the host's not-found while a hidden url gets the 404 shell, so the area isn't hidden`,
    );

  const malformed = config.malformedUrl;

  if (
    malformed !== undefined &&
    (malformed.kind !== 'shell' || malformed.status !== 404)
  )
    throw new Error(
      `Mount '${base}': denied status 404 answers a url its route cannot decode with the 404 shell, as an unknown url's malformed escape gets; leave malformedUrl unset or set it to { kind: 'shell', status: 404 }, since any other answer shows the hidden url exists`,
    );
};

// Core registers a row's own state hooks at construction, ahead of the tracking that marks setup's redirects.
const ROW_HOOKS: ReadonlySet<string> = new Set([
  'onEnter',
  'onExit',
  'onRetain',
]);

const validateRowHooks = (base: string, config: MountConfig): void => {
  if (config.setup === undefined) return;

  for (const route of config.routes) {
    const hooked = Object.entries(route).find(
      ([key, value]) => ROW_HOOKS.has(key) && value !== undefined,
    );

    if (hooked)
      throw new Error(
        `Mount '${base}': state '${route.name}' declares ${hooked[0]}; on a mount with setup, register state hooks in setup, where a redirect they return is tracked`,
      );
  }
};

const validateSetup = (base: string, config: MountConfig): void => {
  if (config.setup !== undefined && config.strategy !== 'simulate')
    throw new Error(`Mount '${base}': setup needs the 'simulate' strategy`);
};

// A JS caller can pass any value; only a boolean picks an order.
const AFTER_GUARD_VALUES: readonly unknown[] = [true, false];

const validateAfterGuard = (base: string, config: MountConfig): void => {
  const afterGuard = config.config?.trailingSlash?.afterGuard;

  if (afterGuard === undefined) return;

  if (!AFTER_GUARD_VALUES.includes(afterGuard))
    throw new Error(
      `Mount '${base}': trailingSlash.afterGuard must be true or false`,
    );

  if (config.strategy !== 'simulate' || config.setup === undefined)
    throw new Error(
      `Mount '${base}': trailingSlash.afterGuard needs a 'simulate' mount with setup`,
    );
};

// The index's own message names the route and reason; the mount is added here.
const mountIndex = (
  base: string,
  config: MountConfig,
): RouteIndex | undefined => {
  const index = config.routeIndex;

  if (index === undefined) return undefined;

  if (config.strategy === 'simulate')
    throw new Error(`Mount '${base}': routeIndex needs the 'matcher' strategy`);

  return (routes) => {
    try {
      return index(routes);
    } catch (error) {
      throw new Error(
        `Mount '${base}': ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  };
};

const validateTypes = (base: string, config: MountConfig): void => {
  if (config.strategy === 'simulate' && config.config?.types !== undefined)
    throw new Error(
      `Mount '${base}': config.types needs the 'matcher' strategy; it isn't forwarded to a 'simulate' mount's core router yet`,
    );
};

const validatePrewarm = (base: string, config: MountConfig): number => {
  const prewarm = config.prewarm ?? 0;

  if (!Number.isInteger(prewarm) || prewarm < 0 || prewarm > PREWARM_MAX)
    throw new Error(
      `Mount '${base}': prewarm must be an integer from 0 to ${PREWARM_MAX}`,
    );

  if (prewarm > 0 && config.strategy !== 'simulate')
    throw new Error(`Mount '${base}': prewarm needs the 'simulate' strategy`);

  return prewarm;
};

const validateUrlPattern = (base: string, config: MountConfig): void => {
  if (
    config.strategy === 'simulate' &&
    config.urlPattern &&
    !('plugin' in config.urlPattern)
  )
    throw new Error(
      `Mount '${base}': a 'simulate' mount needs urlPattern: urlPatternCompiler; urlPatternMatcherCompiler carries no client plugin`,
    );
};

// A record, so adding a kind to the union fails to compile until it is listed here.
const DIAGNOSTIC_KINDS: Record<MountDiagnosticKind, true> = {
  bareBaseNotFound: true,
};

const validateIgnoreDiagnostics = (base: string, config: MountConfig): void => {
  for (const kind of config.ignoreDiagnostics ?? []) {
    if (!Object.hasOwn(DIAGNOSTIC_KINDS, kind))
      throw new Error(
        `Mount '${base}': ignoreDiagnostics names unknown kind '${kind}' (known: ${Object.keys(DIAGNOSTIC_KINDS).join(', ')})`,
      );
  }
};

// A redirect answers navigations only, so a POST redirected onto a delegating state would never reach its handler.
const rejectRedirectsToDelegates = (
  base: string,
  config: MountConfig,
  delegates: Map<string, string>,
): void => {
  const sources = [
    ...config.routes.map((route) => ({
      to: route.redirectTo,
      from: `state '${route.name}'`,
    })),
    ...(config.redirects ?? []).map((rule) => ({
      to: rule.to,
      from: `rule '${String(rule.pattern)}'`,
    })),
  ];

  for (const { to, from } of sources) {
    if (to === undefined) continue;
    const { state } = toTarget(to);

    if (delegates.has(state))
      throw new Error(
        `Mount '${base}': ${from} redirects to delegating state '${state}'`,
      );
  }
};

// State name -> delegate key. A delegating state is answered by its handler,
// so it must be url-addressable and must not also redirect.
const compileDelegates = (
  base: string,
  config: MountConfig,
): Map<string, string> => {
  const delegates = new Map<string, string>();

  for (const route of config.routes) {
    if (route.delegate === undefined) continue;

    if (route.delegate === '')
      throw new Error(
        `Mount '${base}': state '${route.name}' delegate must not be empty`,
      );

    if (route.url === undefined)
      throw new Error(
        `Mount '${base}': delegating state '${route.name}' must declare a url`,
      );

    if (route.abstract)
      throw new Error(
        `Mount '${base}': delegating state '${route.name}' cannot be abstract`,
      );

    if (route.redirectTo !== undefined)
      throw new Error(
        `Mount '${base}': delegating state '${route.name}' cannot also declare redirectTo`,
      );
    delegates.set(route.name, route.delegate);
  }

  rejectRedirectsToDelegates(base, config, delegates);

  return delegates;
};

// A response state is answered by its handler, so it must be url-addressable, must not also redirect, and is never a delegate.
const compileResponses = (base: string, config: MountConfig): Set<string> => {
  const responses = new Set<string>();

  for (const route of config.routes) {
    if (!route.response) continue;

    if (route.delegate !== undefined)
      throw new Error(
        `Mount '${base}': response state '${route.name}' cannot also delegate`,
      );

    if (route.url === undefined)
      throw new Error(
        `Mount '${base}': response state '${route.name}' must declare a url`,
      );

    if (route.abstract)
      throw new Error(
        `Mount '${base}': response state '${route.name}' cannot be abstract`,
      );

    if (route.redirectTo !== undefined)
      throw new Error(
        `Mount '${base}': response state '${route.name}' cannot also declare redirectTo`,
      );
    responses.add(route.name);
  }

  return responses;
};

const compileMount = ([base, config]: [string, MountConfig]): Mount => {
  validateOtherwise(base, config);
  validateMalformedUrl(base, config);
  validateSetup(base, config);
  validateDenied(base, config);
  validateAfterGuard(base, config);
  validateRowHooks(base, config);
  validateIgnoreDiagnostics(base, config);
  validateTypes(base, config);
  validateUrlPattern(base, config);
  const prewarm = validatePrewarm(base, config);
  const responses = compileResponses(base, config);
  const delegates = compileDelegates(base, config);
  const strategy = config.strategy ?? 'matcher';

  return {
    base: normalizeBase(base),
    config,
    strategy,
    prewarm,
    delegates,
    responses,
    // Simulate mounts accept the same declaration subset, so the
    // dependency-free compilation doubles as their construction-time
    // validation (their resolve path never consults it).
    compiled: compileResolver(
      {
        routes: config.routes,
        rules: config.redirects,
        urlPattern: config.urlPattern,
        // Core always decodes, so a simulate mount's projection does too.
        config:
          strategy === 'simulate'
            ? { ...config.config, decodeParams: true }
            : config.config,
      },
      mountIndex(base, config),
    ),
  };
};

// Declaration order, so diagnostics read in the order the table was written.
const compileMounts = (record: Record<string, MountConfig>): Mount[] => {
  const mounts = Object.entries(record).map(compileMount);

  if (new Set(mounts.map((mount) => mount.base)).size !== mounts.length)
    throw new Error('Mount bases must be unique');

  return mounts;
};

// The longest matching base owns a pathname outright.
const byLongestBase = (mounts: Mount[]): Mount[] =>
  [...mounts].sort((a, b) => b.base.length - a.base.length);

// --- The simulate tier, injected -------------------------------------------

/**
 * One router's simulate tier, built by the strategy the caller's loader
 * imports.
 *
 * @internal
 */
export interface SimulateTier {
  /** Called once at construction when a simulate mount exists: starts loading core and prewarms. */
  start(mounts: Mount[]): void;
  /** The verdict for a navigation to `subpath` on a simulate mount, its hooks reading `locals`. */
  verdict(
    mount: Mount,
    subpath: string,
    locals?: ResolveOptions['locals'],
  ): Promise<Verdict>;
  /** The delegate or response verdict url matching alone gives `subpath`, else null. */
  marked(
    mount: Mount,
    subpath: string,
  ): Promise<DelegateVerdict | ResponseVerdict | null>;
}

/**
 * Brands a strategy from `ui-router-server/strategies/simulate` or
 * `ui-router-server/strategies/simulate-router`; registered, so a second
 * copy of the package still recognises it.
 *
 * @internal
 */
export const simulateStrategyBrand: unique symbol = Symbol.for(
  'ui-router-server/strategies/simulate',
);

/**
 * The 'simulate' strategy: `ui-router-server/strategies/simulate` exports one
 * on `@uirouter/core`, `ui-router-server/strategies/simulate-runtime` one on
 * `ui-router-runtime`, and `createSimulateStrategy` from
 * `ui-router-server/strategies/simulate-router` makes one on routers you
 * build. Opaque: resolve `createServerRouter`'s `simulate` loader to it.
 */
export interface SimulateStrategy {
  /** @internal */
  readonly [simulateStrategyBrand]: true;
  /** @internal */
  readonly createSimulateTier: () => SimulateTier;
}

/**
 * Imports the 'simulate' strategy:
 * `() => import('ui-router-server/strategies/simulate')`. `createServerRouter`
 * calls it once, at construction, when a mount is 'simulate'. The import is
 * yours, so a config without one never bundles `@uirouter/core`. To leave
 * core out of a 'simulate' mount too, import
 * `ui-router-server/strategies/simulate-runtime`, or resolve it to a
 * `simulateStrategy` from `ui-router-server/strategies/simulate-router`'s
 * `createSimulateStrategy`.
 */
export type SimulateLoader = () => Promise<{
  /** The strategy, under the name `ui-router-server/strategies/simulate` exports it. */
  readonly simulateStrategy: SimulateStrategy;
}>;

const LOADER_FIX =
  "simulate: () => import('ui-router-server/strategies/simulate')";

// A JS caller's loader can resolve to any module; only a branded strategy builds a tier.
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- whatever a JS caller's loader resolved to; the brand check decides
const branded = (module: unknown): SimulateStrategy => {
  // SAFETY: read-only probe of an untyped module; the brand check below decides.
  const loaded = module as {
    simulateStrategy?: Partial<SimulateStrategy>;
    createSimulateStrategy?: unknown;
  } | null;

  const strategy = loaded?.simulateStrategy;

  if (
    strategy?.[simulateStrategyBrand] !== true &&
    loaded?.createSimulateStrategy
  )
    throw new TypeError(
      'createServerRouter: the simulate loader resolved to ui-router-server/strategies/simulate-router itself; resolve it to { simulateStrategy: createSimulateStrategy(createRouter) }',
    );

  if (strategy?.[simulateStrategyBrand] !== true)
    throw new TypeError(
      `createServerRouter: the simulate loader resolved to a module without ui-router-server/strategies/simulate's simulateStrategy: ${LOADER_FIX}`,
    );

  // SAFETY: only the strategies/* entries' strategies carry the brand.
  return strategy as SimulateStrategy;
};

// Starts the loader at construction's start(); requests await the same promise.
const lazySimulateTier = (load: SimulateLoader): SimulateTier => {
  let tier: Promise<SimulateTier> | null = null;

  const loaded = (): Promise<SimulateTier> =>
    (tier ??= load().then((module) => branded(module).createSimulateTier()));

  return {
    // Prewarm chains first, so its routers are ready before any request's
    // check-out. The stray rejection is silenced here; a request awaits the
    // same cached promise and rethrows.
    start(mounts) {
      void loaded()
        .then((simulate) => simulate.start(mounts))
        .catch(() => {});
    },
    verdict: async (mount, subpath, locals) =>
      (await loaded()).verdict(mount, subpath, locals),
    marked: async (mount, subpath) => (await loaded()).marked(mount, subpath),
  };
};

// --- Verdict construction --------------------------------------------------

export const shellVerdict = (mount: Mount): Verdict => ({
  kind: 'shell',
  mount: mount.base,
});

/** The verdict a mount answers a url its route cannot decode with when its `malformedUrl` is unset. */
const DEFAULT_MALFORMED_URL: MalformedUrlVerdict = {
  kind: 'shell',
  status: 400,
};

// A denied 404 mount answers a malformed escape as an unknown url's: otherwise's 404 shell.
const HIDDEN_MALFORMED_URL: MalformedUrlVerdict = {
  kind: 'shell',
  status: 404,
};

export const malformedUrlVerdict = (mount: Mount): Verdict => {
  const outcome =
    mount.config.malformedUrl ??
    (mount.config.denied?.status === 404
      ? HIDDEN_MALFORMED_URL
      : DEFAULT_MALFORMED_URL);

  return outcome.kind === 'redirect'
    ? { ...outcome, status: outcome.status ?? 302, mount: mount.base }
    : { ...outcome, mount: mount.base };
};

export const redirectVerdict = (
  mount: Mount,
  path: string,
  status: RedirectStatusCode = 302,
): Verdict => ({
  kind: 'redirect',
  mount: mount.base,
  location: onOrigin(join(mount.base, path)),
  status,
});

export const notFoundVerdict = (mount: Mount): Verdict => ({
  kind: 'notFound',
  mount: mount.base,
});

const delegateVerdict = (
  mount: Mount,
  subpath: string,
  delegate: string,
  match: RouteMatch,
): DelegateVerdict => ({
  kind: 'delegate',
  mount: mount.base,
  subpath,
  delegate,
  state: match.state,
  params: match.params,
});

const responseVerdict = (
  mount: Mount,
  subpath: string,
  match: RouteMatch,
): ResponseVerdict => ({
  kind: 'response',
  mount: mount.base,
  subpath,
  state: match.state,
  params: match.params,
});

// The verdict a marked state answers with by url matching alone, or null for a page.
export const markedVerdict = (
  mount: Mount,
  subpath: string,
  match: RouteMatch,
): DelegateVerdict | ResponseVerdict | null => {
  if (mount.responses.has(match.state))
    return responseVerdict(mount, subpath, match);
  const delegate = mount.delegates.get(match.state);

  return delegate === undefined
    ? null
    : delegateVerdict(mount, subpath, delegate, match);
};

// A matched route answers with the shell, its delegate's handler, or its response handler.
const routeVerdict = (
  mount: Mount,
  subpath: string,
  match: RouteMatch,
): Verdict => markedVerdict(mount, subpath, match) ?? shellVerdict(mount);

// The otherwise projection: the shell is the error page, at an honest 404 —
// never 200, the resource genuinely doesn't exist.
export const otherwiseVerdict = (mount: Mount): Verdict => ({
  kind: 'shell',
  mount: mount.base,
  status: 404,
});

// --- Per-strategy resolution -----------------------------------------------

// The 308 to the canonical spelling of the matched state's url, or null when the request already used it.
export const respelledVerdict = (
  mount: Mount,
  subpath: string,
  state: string,
): Verdict | null => {
  const canonical = respell(subpath, mount.compiled.slashOf(state));

  return join(mount.base, canonical) === join(mount.base, subpath)
    ? null
    : redirectVerdict(mount, canonical, 308);
};

// Navigations only are respelled; a marked state answers a non-navigation at either spelling.
const matchedRouteVerdict = (
  mount: Mount,
  subpath: string,
  respelled: boolean,
): Verdict => {
  const resolution = mount.compiled.resolve(subpath);

  if (resolution.redirect !== null)
    return redirectVerdict(mount, resolution.redirect, resolution.status);

  // A when()-rule that lands where it started never reached route matching.
  const match =
    resolution.match === undefined
      ? mount.compiled.match(subpath)
      : resolution.match;

  if (match !== null)
    return (
      (respelled ? respelledVerdict(mount, subpath, match.state) : null) ??
      routeVerdict(mount, subpath, match)
    );

  return mount.config.otherwise
    ? otherwiseVerdict(mount)
    : notFoundVerdict(mount);
};

// Any URIError is a url the route cannot decode, a caller's own included, as on a simulate mount.
const matcherVerdict = (
  mount: Mount,
  subpath: string,
  respelled = true,
): Verdict => {
  const decoded = decodeUrl(() =>
    matchedRouteVerdict(mount, subpath, respelled),
  );

  return 'malformed' in decoded ? malformedUrlVerdict(mount) : decoded.value;
};

// The matcher projection stands in for both strategies: they consume the same declaration subset.
const bareBaseDiagnostic = (mount: Mount): MountDiagnostic | null => {
  if (mount.base === '/') return null;

  let verdict: Verdict;

  try {
    verdict = matcherVerdict(mount, '');
  } catch {
    // A user param callback threw: no finding, so diagnostics never break construction; requests surface any throw but a URIError.
    return null;
  }

  if (
    verdict.kind === 'redirect' ||
    verdict.kind === 'delegate' ||
    verdict.kind === 'response' ||
    (verdict.kind === 'shell' && verdict.status === undefined)
  )
    return null;

  return {
    kind: 'bareBaseNotFound',
    mount: mount.base,
    message:
      `mount '${mount.base}' answers its bare base ('${mount.base}') with a 404. ` +
      `Give it a url: '' route, or a redirect rule matching the empty subpath such as { pattern: /^\\/?$/, to: '<state>' }.`,
  };
};

// One mount's findings, less the kinds its ignoreDiagnostics turns off.
const diagnosticsOf = (mount: Mount): MountDiagnostic[] => {
  const ignored = mount.config.ignoreDiagnostics ?? [];

  return [bareBaseDiagnostic(mount)].filter(
    (finding): finding is MountDiagnostic =>
      finding !== null && !ignored.includes(finding.kind),
  );
};

// Each createServerRouter router's mounts in declaration order, for diagnoseMounts.
const compiledMounts = new WeakMap<ServerRouter, Mount[]>();

// --- Construction ------------------------------------------------------------

const rejectSimulateMounts = (mounts: Record<string, MountConfig>): void => {
  for (const [base, config] of Object.entries(mounts)) {
    if (config.strategy === 'simulate')
      throw new Error(
        `Mount '${base}': the 'simulate' strategy needs a loader: createServerRouter({ mounts, ${LOADER_FIX} })`,
      );
  }
};

/**
 * The body of `createServerRouter`. Without `config.simulate`, a 'simulate'
 * mount throws here.
 */
export function createRouter(config: {
  /** As `createServerRouter`'s `base`. */
  base?: string;
  /** As `createServerRouter`'s `mounts`. */
  mounts: Record<string, MountConfig>;
  /** As `createServerRouter`'s `simulate`. */
  simulate?: SimulateLoader;
}): ServerRouter {
  const base =
    config.base === undefined
      ? undefined
      : siteBase(config.base, 'createServerRouter');

  // Keyed by the base-stripped path every mount check names.
  const record =
    base === undefined
      ? config.mounts
      : mountsUnder<MountConfig>(base, config.mounts, 'createServerRouter');

  if (
    config.simulate !== undefined &&
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a JS caller can pass the strategy module instead of its loader
    typeof config.simulate !== 'function'
  )
    throw new TypeError(
      `createServerRouter: simulate must be a loader function: ${LOADER_FIX}`,
    );

  const simulate =
    config.simulate === undefined
      ? undefined
      : lazySimulateTier(config.simulate);

  if (simulate === undefined) rejectSimulateMounts(record);

  const declared = compileMounts(record);

  const mounts = byLongestBase(declared);

  if (
    simulate !== undefined &&
    mounts.some((mount) => mount.strategy === 'simulate')
  )
    simulate.start(mounts);

  const verdictFor = async (
    pathname: string,
    options?: ResolveOptions,
  ): Promise<Verdict> => {
    for (const mount of mounts) {
      const subpath = subpathIn(mount.base, pathname);

      if (subpath === null) continue;

      const collapsed = onOrigin(subpath);

      if (collapsed !== subpath)
        return collapsedVerdict(mount, collapsed, options);

      if (mount.strategy === 'simulate' && simulate !== undefined)
        return simulate.verdict(mount, subpath, options?.locals);

      return matcherVerdict(mount, subpath);
    }

    return { kind: 'notFound' };
  };

  // A subpath that begins with '//' is answered from its collapsed spelling, so no state matches it with an empty leading param.
  const collapsedVerdict = async (
    mount: Mount,
    collapsed: string,
    options?: ResolveOptions,
  ): Promise<Verdict> => {
    const verdict = await verdictFor(join(mount.base, collapsed), options);

    if (verdict.kind === 'notFound') return notFoundVerdict(mount);

    if (verdict.kind !== 'redirect')
      return redirectVerdict(mount, collapsed, 302);
    const owned = { ...verdict, mount: mount.base };

    return isGuardedVerdict(verdict) ? markGuarded(owned) : owned;
  };

  const routing: ServerRouter = {
    resolve: (pathnameOrUrl, options) =>
      verdictFor(pathnameOf(pathnameOrUrl), options),
  };

  const router: ServerRouter =
    base === undefined ? routing : { base, resolve: routing.resolve };

  compiledMounts.set(router, declared);
  registerMountPolicies(
    router,
    new Map(
      declared.map((mount) => [mount.base, mount.config.config?.trailingSlash]),
    ),
  );
  registerDelegates(router, {
    keys: new Set(declared.flatMap((mount) => [...mount.delegates.values()])),
    responses: new Set(declared.flatMap((mount) => [...mount.responses])),
    guarded: new Set(
      declared
        .filter((mount) => mount.config.setup !== undefined)
        .map((mount) => mount.base),
    ),
    async markedFor(pathnameOrUrl) {
      const pathname = pathnameOf(pathnameOrUrl);

      for (const mount of mounts) {
        const subpath = subpathIn(mount.base, pathname);

        if (subpath === null) continue;

        if (mount.delegates.size === 0 && mount.responses.size === 0)
          return null;

        if (mount.strategy === 'simulate' && simulate !== undefined)
          return simulate.marked(mount, subpath);
        const verdict = matcherVerdict(mount, subpath, false);

        return verdict.kind === 'delegate' || verdict.kind === 'response'
          ? verdict
          : null;
      }

      return null;
    },
    undecodable(pathnameOrUrl) {
      const pathname = pathnameOf(pathnameOrUrl);

      for (const mount of mounts) {
        const subpath = subpathIn(mount.base, pathname);

        if (subpath === null) continue;

        const decoded = decodeUrl(() =>
          matchedRouteVerdict(mount, onOrigin(subpath), false),
        );

        return 'malformed' in decoded ? decoded.malformed : null;
      }

      return null;
    },
  });

  // Folded out of dist/*.js, so a bundle that never calls diagnoseMounts drops it.
  if (import.meta.env?.DEV) warnMountDiagnostics(router, diagnoseMounts);

  return router;
}

/**
 * Checks the mounts a router was built with for configurations that compile
 * but misroute, without logging: the findings the development build of
 * {@link createServerRouter} warns about, returned in every build.
 * It reports `'bareBaseNotFound'` for a mount other than '/' whose bare base
 * (`/app`) answers 404 — `notFound`, or the shell-404 of an `otherwise`
 * projection. Findings follow the table's declaration order. Assert the
 * result is empty in a test to catch them in CI.
 *
 * @param router - a router from this copy of the package's `createServerRouter`
 * @throws for any other object, such as a structural fake or a router from a
 * second copy of the package
 *
 * @example
 * ```ts
 * import assert from 'node:assert/strict';
 * import { test } from 'node:test';
 * import { createServerRouter, diagnoseMounts } from 'ui-router-server';
 *
 * // The table the server passes to createServerRouter.
 * const mounts = { '/app': { routes: [{ name: 'home', url: '' }] } };
 *
 * test('every mount serves its bare base', () => {
 *   assert.deepEqual(diagnoseMounts(createServerRouter({ mounts })), []);
 * });
 * ```
 */
export function diagnoseMounts(router: ServerRouter): MountDiagnostic[] {
  const mounts = compiledMounts.get(router);

  if (mounts === undefined)
    throw new TypeError(
      'diagnoseMounts: expected a router from createServerRouter in this copy of ui-router-server',
    );

  return mounts.flatMap(diagnosticsOf);
}
