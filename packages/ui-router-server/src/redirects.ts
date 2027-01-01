/**
 * Declarative redirects: a redirect table plus compiled routes, evaluated
 * against a pathname with no router instance — target paths are built by the
 * matcher tier's format().
 *
 * Boundary: redirects expressible as DATA belong here — when()-style pattern
 * rules and per-state redirectTo entries. Anything that needs hooks,
 * resolves, or injected services to decide belongs to the simulate tier.
 */

import type { RouterParams } from '@repo/router-types';

import type { InexpressibleRoute } from './route-trie.ts';

import {
  appendUrl,
  dottedParent,
  isPatternUrl,
} from '@repo/router-url/state-url';
import {
  assertRespellable,
  onOrigin,
  respell,
  slashOf,
} from './trailing-slash.ts';
import type { TrailingSlash } from './trailing-slash.ts';
import type { RouterUrlConfig } from './url-config.ts';
// oxlint-disable-next-line no-restricted-imports -- types only, so no bundle reaches the client plugin
import type { UrlPatternRouter } from './url-pattern-client.ts';
import {
  compareParts,
  exec,
  format,
  resolveCompilerConfig,
  urlMatcherFactory,
} from '@repo/router-url/url-matcher';
import type {
  CompiledMatcher,
  CompiledParam,
  UrlMatcherCompilerConfig,
} from '@repo/router-url/url-matcher';

/**
 * A route table's url options: the matcher compiler's, plus the
 * {@link url-config!RouterUrlConfig.trailingSlash | `trailingSlash`} policy,
 * which reads each state's kind.
 */
export interface RouteTableConfig
  extends UrlMatcherCompilerConfig, Pick<RouterUrlConfig, 'trailingSlash'> {}

/**
 * The status a redirect answers with: temporary (`302`, `303`, `307`) or
 * permanent (`301`, `308`).
 */
export type RedirectStatusCode = 301 | 302 | 303 | 307 | 308;

/**
 * The {@link RedirectStatusCode}s, for a construction check.
 *
 * @internal
 */
export const REDIRECT_STATUS_CODES: readonly number[] = [
  301, 302, 303, 307, 308,
];

/** A state's contribution to the url-addressable route set. */
export interface RouteDeclaration {
  /** The state name; dotted names nest under their parent, as in ui-router. */
  name: string;
  /**
   * The parent state's name, as core's `StateDeclaration.parent`: the state
   * nests under it instead of under its dotted prefix. A dotted name with a
   * `parent` is rejected at compile, as core rejects it at registration.
   */
  parent?: string;
  /**
   * Url segment appended to the ancestors' segments; a url-less state is
   * structural only (never matched, never a redirect target). A
   * {@link url-pattern!urlPattern | urlPattern} url is matched by the
   * platform `URLPattern` and needs the table's
   * {@link CompileRoutesOptions.urlPattern | `urlPattern`} compiler; it
   * extends only urlPattern() ancestors, and a string url can't extend it.
   */
  url?: string;
  /**
   * Marks an abstract state, as core's `StateDeclaration.abstract`: its url
   * and params still prefix its descendants' patterns, and it is never
   * matched and never a redirect or `otherwise` target itself.
   */
  abstract?: boolean;
  /** Param declarations for this state's own placeholders (shorthand defaults or {@link url-matcher!ParamDeclaration | ParamDeclaration}s). */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- published; a shorthand default is any value, as core's state.params
  params?: Record<string, unknown>;
  /**
   * Data redirect, mirroring ui-router's redirectTo subset: a url landing on
   * this state goes to the target state instead. A string target keeps the
   * matched params; a {@link RedirectTarget} with `params` replaces them
   * (core's `result.params || trans.params()`). Chains are followed;
   * cycles are rejected at compile.
   */
  redirectTo?: string | RedirectTarget;
  /**
   * The status this state's `redirectTo` answers with, data or function,
   * when a url lands on it: in the verdict for a data `redirectTo`, and in
   * {@link ssr!redirectedTo | `redirectedTo`} after `settle`. Defaults to
   * `302`, since a permanent redirect is cached by browsers with no expiry;
   * a redirect that never changes declares `308`. A pattern rule's redirect
   * stays `302`.
   */
  redirectStatusCode?: RedirectStatusCode;
  /**
   * Names the host handler that answers this state's url, for any method and
   * any Accept: the verdict is `delegate` instead of `shell`. The state tree
   * stays isomorphic because it carries only the key; the adapter's
   * `delegates` option maps the key to a handler. A delegating state needs a
   * url and no `redirectTo`, and no redirect may target it. Child states
   * don't inherit it.
   */
  delegate?: string;
  /**
   * Marks a response state: its url answers with the `Response` a handler
   * bound to the state's name builds from its resolves (a redirect, JSON, a
   * badge) instead of a page, and the verdict is `response` instead of
   * `shell`. The tree carries only the marker, so client bundles never import
   * the handler. A response state needs a url and no `redirectTo`, and can't
   * also delegate. Child states don't inherit it.
   */
  response?: true;
  /**
   * The state's data, as core's `StateDeclaration.data`: inert to routing,
   * so the matcher ignores it, and a 'simulate' mount registers it, children
   * inheriting their ancestors' keys as core merges them. A
   * {@link index!MountConfig.setup | setup} hook's criteria read it, so a
   * client predicate such as `state.data.requiresAuth` runs unchanged on the
   * server.
   */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- published; any value, as core's state.data
  data?: Record<string, unknown>;
}

/**
 * The state fields this package adds. Intersect it with the
 * `StateDeclaration` of `@uirouter/core` or `ui-router-runtime` to type a
 * table, or a declaration read back off the router. Importing
 * `ui-router-server` also adds the fields to core's `StateDeclaration`; that
 * augmentation is deprecated, and a later breaking release removes it.
 *
 * @example
 * ```ts
 * import type { StateDeclaration } from 'ui-router-runtime';
 * import type { ServerStateFields } from 'ui-router-server';
 *
 * type AppState = StateDeclaration & ServerStateFields;
 *
 * export const states = [
 *   { name: 'home', url: '/' },
 *   { name: 'badge', url: '/badge.svg', response: true },
 * ] as const satisfies readonly AppState[];
 * ```
 */
export interface ServerStateFields extends Pick<
  RouteDeclaration,
  'delegate' | 'response' | 'redirectStatusCode'
> {}

/**
 * A redirect target in state terms; the matcher tier formats it back into a
 * path. `S` is the state names it may target: a mount's url-full,
 * non-abstract names when its routes are `as const`, `string` otherwise.
 */
export interface RedirectTarget<S extends string = string> {
  /** Name of the url-addressable state to redirect to. */
  state: S;
  /** Params for the target's pattern; when present they replace the matched ones. */
  params?: RouterParams;
}

/**
 * A when()-style rule: pathnames matching `pattern` redirect to `to`. Rules
 * evaluate before state redirects, in declaration order. A string pattern
 * compiles as a matcher pattern and its extracted params carry into the
 * target (explicit target params win); a RegExp contributes no params.
 * `S` is the state names `to` may name (see {@link RedirectTarget}).
 *
 * Server redirects assume path-location clients. Hash-location apps keep
 * route state in the fragment the server never sees, so a mount-root rule
 * would rewrite the visible path on every entry — serve the shell at the
 * mount root instead.
 */
export interface RedirectRule<S extends string = string> {
  /** Pathnames to redirect: a matcher pattern (whose params carry into the target) or a RegExp. */
  pattern: RegExp | string;
  /** Where matching pathnames go — a state name, or a {@link RedirectTarget} with params. */
  to: S | RedirectTarget<S>;
}

/** The input to {@link compileRedirects}: the route set plus the rules evaluated over it. */
export interface RedirectTable {
  /** The states whose urls the table redirects between (see {@link RouteDeclaration}). */
  routes: readonly RouteDeclaration[];
  /** when()-style rules, evaluated in declaration order before per-state redirectTo entries. */
  rules?: RedirectRule[];
  /** Url options (defaults: strict, case-sensitive, slashes as requested). */
  config?: RouteTableConfig;
  /** The compiler for the table's urlPattern() urls (see {@link CompileRoutesOptions.urlPattern}). */
  urlPattern?: UrlPatternMatcherCompiler;
}

/**
 * A {@link url-pattern!urlPattern | urlPattern} route chain compiled for the
 * server strategies: the platform `URLPattern` matches it, as the client
 * plugin does, and the matcher tier's params type, decode and format its
 * groups.
 *
 * @internal
 */
export interface CompiledUrlPattern {
  /** The full pattern: the joined pathname, then `?` and the query names. */
  readonly pattern: string;
  /** The pathname pattern the engine compiled, in URLPattern syntax. */
  readonly urlPattern: string;
  /** The literal text between path groups (length: path params + 1). */
  readonly segments: readonly string[];
  /** The path groups' params, in pattern order. */
  readonly pathParams: readonly CompiledParam[];
  /** The query params; they never affect path matching. */
  readonly searchParams: readonly CompiledParam[];
  /** Each path group's regexp, or null for URLPattern's segment wildcard. */
  readonly groupPatterns: readonly (string | null)[];
  /** False when the engine also accepts one trailing `/`. */
  readonly strict: boolean;
  /** Whether the engine ignores case. */
  readonly caseInsensitive: boolean;
  /** Whether matched values are percent-decoded. */
  readonly decodeParams: boolean;
  /** Why the route trie can't express it, or null when it can. */
  readonly inexpressible: Omit<InexpressibleRoute, 'route'> | null;
  /** Matches a path: the typed params, or null when the engine or a param rejects it. */
  readonly exec: (path: string) => RouterParams | null;
  /** Builds a url, or null when a value is invalid or the engine rejects the path. */
  readonly format: (values?: RouterParams) => string | null;
}

/**
 * Compiles {@link url-pattern!urlPattern | urlPattern} urls for 'matcher'
 * mounts and route tables only. Its one value is
 * {@link url-pattern/server!urlPatternMatcherCompiler | `urlPatternMatcherCompiler`},
 * which carries no client plugin; a 'simulate' mount needs
 * {@link UrlPatternCompiler}.
 */
export interface UrlPatternMatcherCompiler {
  /**
   * Compiles a route's chain, root first; `name` is the route's.
   *
   * @internal
   */
  readonly compile: (
    chain: readonly RouteDeclaration[],
    config: Required<UrlMatcherCompilerConfig>,
    name: string,
  ) => CompiledUrlPattern;
}

/**
 * Compiles {@link url-pattern!urlPattern | urlPattern} urls for the server
 * strategies. The one value of this type is
 * {@link url-pattern/server!urlPatternCompiler | `urlPatternCompiler`}; a
 * table hands it over explicitly, so a table of string urls loads no
 * URLPattern code.
 */
export interface UrlPatternCompiler extends UrlPatternMatcherCompiler {
  /**
   * The plugin a headless router applies before registering these urls.
   *
   * @internal
   */
  // Methods, and a dispose that is handed the router, so a plugin typed against either router's own class fits, `UIRouterPluginBase` subclasses included.
  plugin(router: UrlPatternRouter): {
    readonly name: string;
    dispose(router?: UrlPatternRouter): void;
  };
}

/** Options for {@link compileRoutes}, beside the url config. */
export interface CompileRoutesOptions {
  /**
   * The compiler for {@link url-pattern!urlPattern | urlPattern} urls:
   * {@link url-pattern/server!urlPatternCompiler | `urlPatternCompiler`}, or
   * {@link url-pattern/server!urlPatternMatcherCompiler | `urlPatternMatcherCompiler`}
   * without the client plugin. Compiling a urlPattern() url without it throws.
   */
  urlPattern?: UrlPatternMatcherCompiler;
}

/**
 * One url-addressable state, compiled by {@link compileRoutes}. Match it with
 * {@link execRoute} and build its urls with {@link formatRoute}.
 */
export interface CompiledRoute {
  /** The state name the pattern came from. */
  name: string;
  /** The full pattern: this state's url appended to its ancestors'. */
  pattern: string;
  /**
   * The compiled pattern, of either url kind.
   *
   * @internal
   */
  matcher: CompiledMatcher | CompiledUrlPattern;
  /** The state's declared redirect, carried through unresolved (see {@link RouteDeclaration.redirectTo}). */
  redirectTo?: string | RedirectTarget;
  /** The state's declared redirect status (see {@link RouteDeclaration.redirectStatusCode}). */
  redirectStatusCode?: RedirectStatusCode;
}

// Core's StateBuilder.parentName: the `parent`, else the dotted prefix.
const parentName = (route: RouteDeclaration): string => {
  const dotted = dottedParent(route.name);

  if (dotted === undefined) return route.parent ?? '';

  if (route.parent)
    throw new Error(
      `Route '${route.name}': a route with 'parent' cannot have a '.' in its name`,
    );

  return dotted;
};

/**
 * True for a route matcher a {@link UrlPatternCompiler} built.
 *
 * @internal
 */
export const isCompiledUrlPattern = (
  matcher: CompiledMatcher | CompiledUrlPattern,
): matcher is CompiledUrlPattern => 'urlPattern' in matcher;

type RouteParams = NonNullable<RouteDeclaration['params']>;

// Whether a state's `params` names a placeholder another state's url may
// declare. A substring test: a false positive only costs the name lookup.
const sharesParamName = (chain: RouteDeclaration[]): boolean =>
  chain.some(
    (state) =>
      state.params !== undefined &&
      Object.keys(state.params).some((key) =>
        chain.some((other) => other !== state && other.url?.includes(key)),
      ),
  );

// Core compiles each state's url against that state's own `params`, so a
// placeholder is configured by the state whose url declares it.
const ownedParams = (
  chain: RouteDeclaration[],
  namesOf: (route: RouteDeclaration) => readonly string[],
): RouteParams => {
  const params: RouteParams = {};

  // A name two urls declare never gets here to matter: the full pattern throws.
  for (const state of chain) {
    for (const name of namesOf(state)) {
      if (state.params && Object.hasOwn(state.params, name))
        params[name] = state.params[name];
    }
  }

  return params;
};

// A leaf-first chain's full string pattern, each url appended to its ancestors'.
const composePattern = (chain: RouteDeclaration[]): string => {
  let pattern = '';

  for (let depth = chain.length - 1; depth >= 0; depth--) {
    const { url } = chain[depth];

    if (url && !isPatternUrl(url)) pattern = appendUrl(pattern, url);
  }

  return pattern;
};

/**
 * Compiles the url-addressable routes of a declaration set: each state's url
 * appended to its ancestors' (a state's parent is its `parent`, else its
 * dotted prefix, as in ui-router), each url param configured by the `params`
 * of the state whose url declares it. Url-less states contribute nothing and
 * match nothing, and an abstract state contributes its url and params to its
 * descendants and matches nothing, as in ui-router. A chain holding a
 * {@link url-pattern!urlPattern | urlPattern} url compiles through
 * {@link CompileRoutesOptions.urlPattern | `options.urlPattern`}.
 */
export function compileRoutes(
  routes: readonly RouteDeclaration[],
  config: UrlMatcherCompilerConfig = {},
  options: CompileRoutesOptions = {},
): CompiledRoute[] {
  const { compile } = urlMatcherFactory(config);

  // The route's chain, leaf first, through the urlPattern compiler.
  const compilePattern = (
    route: RouteDeclaration,
    chain: RouteDeclaration[],
  ): CompiledUrlPattern => {
    if (!options.urlPattern)
      throw new Error(
        `Route '${route.name}': a urlPattern() url needs the server compiler; pass urlPattern: urlPatternCompiler from 'ui-router-server/url-pattern/server'`,
      );

    return options.urlPattern.compile(
      chain.reverse(),
      resolveCompilerConfig(config),
      route.name,
    );
  };

  const byName = new Map<string, RouteDeclaration>();
  const parents = new Map<RouteDeclaration, string>();

  for (const route of routes) {
    if (byName.has(route.name))
      throw new Error(`Duplicate route '${route.name}'`);

    // Naive appending turns '/parent' + 'edit' into '/parentedit'; a url
    // must contribute a path segment ('/...') or a search part ('?...').
    if (
      route.url &&
      !isPatternUrl(route.url) &&
      !route.url.startsWith('/') &&
      !route.url.startsWith('?')
    )
      throw new Error(
        `Route '${route.name}': url '${route.url}' must start with '/' or '?'`,
      );

    if (
      route.redirectStatusCode !== undefined &&
      !REDIRECT_STATUS_CODES.includes(route.redirectStatusCode)
    )
      throw new Error(
        `Route '${route.name}': redirectStatusCode must be one of ${REDIRECT_STATUS_CODES.join(', ')}`,
      );
    byName.set(route.name, route);
    parents.set(route, parentName(route));
  }

  // The route and its ancestors, leaf first.
  const chainOf = (route: RouteDeclaration): RouteDeclaration[] => {
    const chain = [route];
    let step = route;
    let name = parents.get(step)!;

    while (name) {
      const ancestor = byName.get(name);

      if (!ancestor)
        throw new Error(
          step.parent
            ? `Route '${step.name}' has unknown parent '${name}'`
            : `Route '${route.name}' has no ancestor '${name}'`,
        );

      if (chain.includes(ancestor))
        throw new Error(
          `Route '${route.name}': parent cycle through '${ancestor.name}'`,
        );
      chain.push(ancestor);
      step = ancestor;
      name = parents.get(step)!;
    }

    return chain;
  };

  const ownNames = new Map<RouteDeclaration, readonly string[]>();

  // The placeholders a state's own url declares, read off a compile of it.
  const namesOf = (state: RouteDeclaration): readonly string[] => {
    let names = ownNames.get(state);

    if (!names) {
      const own = state.url ? compile(state.url) : null;

      names = own
        ? [...own.pathParams, ...own.searchParams].map((param) => param.id)
        : [];
      ownNames.set(state, names);
    }

    return names;
  };

  // The names are only needed where a declaration could reach another state's url.
  const paramsOf = (chain: RouteDeclaration[]): RouteParams => {
    if (sharesParamName(chain)) return ownedParams(chain, namesOf);
    const params: RouteParams = {};

    for (const state of chain) Object.assign(params, state.params);

    return params;
  };

  const compiled: CompiledRoute[] = [];

  for (const route of routes) {
    if (route.url === undefined || route.abstract) continue;
    const chain = chainOf(route);

    const matcher = chain.some((ancestor) => isPatternUrl(ancestor.url))
      ? compilePattern(route, chain)
      : compile(composePattern(chain), { params: paramsOf(chain) });

    compiled.push({
      name: route.name,
      pattern: matcher.pattern,
      matcher,
      redirectTo: route.redirectTo,
      redirectStatusCode: route.redirectStatusCode,
    });
  }

  return compiled;
}

/**
 * Matches a path against a compiled route's full pattern: the extracted
 * params, typed and defaulted, or null when the path doesn't match or a
 * value fails its param's validation. Works for either url kind; a string
 * pattern compiled on its own goes through {@link url-matcher!exec | exec}.
 *
 * @example
 * ```ts
 * import { compileRoutes, execRoute } from 'ui-router-server/redirects';
 *
 * const [user] = compileRoutes([{ name: 'user', url: '/users/:id' }]);
 * execRoute(user, '/users/42'); // { id: '42' }
 * ```
 */
export function execRoute(
  route: CompiledRoute,
  path: string,
): RouterParams | null {
  const { matcher } = route;

  return isCompiledUrlPattern(matcher)
    ? matcher.exec(path)
    : exec(matcher, path);
}

/**
 * Builds a url from a compiled route's full pattern, or null when a value is
 * invalid (or, for a URLPattern route, the built path doesn't match). Works
 * for either url kind; a string pattern compiled on its own goes through
 * {@link url-matcher!format | format}.
 *
 * @example
 * ```ts
 * import { compileRoutes, formatRoute } from 'ui-router-server/redirects';
 *
 * const [user] = compileRoutes([{ name: 'user', url: '/users/:id' }]);
 * formatRoute(user, { id: 42 }); // '/users/42'
 * ```
 */
export function formatRoute(
  route: CompiledRoute,
  params: RouterParams = {},
): string | null {
  const { matcher } = route;

  return isCompiledUrlPattern(matcher)
    ? matcher.format(params)
    : format(matcher, params);
}

/** What {@link matchRoute} reports for a matched pathname. */
export interface RouteMatch {
  /** The route (state) name whose full pattern matched. */
  state: string;
  /** The params extracted from the pathname, typed and defaulted. */
  params: RouterParams;
}

const execOrMalformed = (
  route: CompiledRoute,
  pathname: string,
): RouterParams | URIError | null => {
  try {
    return execRoute(route, pathname);
  } catch (error) {
    if (error instanceof URIError) return error;

    throw error;
  }
};

/**
 * Returns which route's pattern the pathname matched, with the extracted
 * params. The most specific match wins ({@link url-matcher!compare | compare}); ties go to
 * declaration order. A route whose pattern matches but whose params can't be
 * percent-decoded throws its `URIError` when it ranks with or above the
 * winning match, as core throws for any rule it checks up to the winner's
 * sort group.
 */
export function matchRoute(
  routes: CompiledRoute[],
  pathname: string,
): RouteMatch | null {
  let best: RouteMatch | null = null;
  let bestRoute: CompiledRoute | null = null;
  let malformed: { route: CompiledRoute; error: URIError } | null = null;

  for (const route of routes) {
    const params = execOrMalformed(route, pathname);

    if (params === null) continue;

    if (params instanceof URIError) {
      if (
        malformed === null ||
        compareParts(route.matcher, malformed.route.matcher) < 0
      )
        malformed = { route, error: params };

      continue;
    }

    // Strict < keeps the earlier declaration on ties.
    if (
      bestRoute === null ||
      compareParts(route.matcher, bestRoute.matcher) < 0
    ) {
      best = { state: route.name, params };
      bestRoute = route;
    }
  }

  if (
    malformed !== null &&
    (bestRoute === null ||
      compareParts(malformed.route.matcher, bestRoute.matcher) <= 0)
  )
    throw malformed.error;

  return best;
}

/**
 * Compiles a mount's routes into the lookup its 'matcher' strategy runs:
 * a pathname in, the {@link matchRoute} result over those routes out. It may
 * throw at compile for routes it can't serve. The default scans the routes
 * in order; {@link index!routeTrie | `routeTrie`} walks a segment trie.
 */
export type RouteIndex = (
  routes: CompiledRoute[],
) => (pathname: string) => RouteMatch | null;

const scanRoutes: RouteIndex = (routes) => (pathname) =>
  matchRoute(routes, pathname);

const isStateName = (to: string | RedirectTarget): to is string =>
  typeof to === 'string';

const toTarget = (to: string | RedirectTarget): RedirectTarget =>
  isStateName(to) ? { state: to } : to;

const isPathPattern = (pattern: string | RegExp): pattern is string =>
  typeof pattern === 'string';

/**
 * What a {@link compileResolver} evaluation reports: the redirect, plus the
 * route match whenever evaluation reached route matching.
 *
 * @internal
 */
export interface RedirectResolution {
  /** The redirected path, or null (see {@link compileRedirects}). */
  redirect: string | null;
  /** The matched state's declared redirect status; absent for a pattern rule's redirect. */
  status?: RedirectStatusCode;
  /** The route match; absent when a when()-rule decided before route matching ran. */
  match?: RouteMatch | null;
}

/**
 * {@link compileRedirects}, also reporting the compiled routes and each
 * evaluation's route match so a caller needs no second scan.
 *
 * @internal
 */
export interface CompiledResolver {
  /** The table's route lookup: the {@link RouteIndex} over its compiled routes. */
  match: (pathname: string) => RouteMatch | null;
  /** The trailing-slash spelling a matched state's url takes under the table's policy. */
  slashOf: (state: string) => TrailingSlash;
  /** Evaluates a pathname once: its redirect and, when reached, its route match. */
  resolve: (pathname: string) => RedirectResolution;
}

/**
 * Compiles a redirect table into a {@link CompiledResolver} whose route
 * matching runs through `index`.
 *
 * @internal
 */
export function compileResolver(
  table: RedirectTable,
  index: RouteIndex = scanRoutes,
): CompiledResolver {
  assertRespellable('Route table', table.config ?? {});

  const routes = compileRoutes(table.routes, table.config, {
    urlPattern: table.urlPattern,
  });

  const match = index(routes);
  const byName = new Map(routes.map((route) => [route.name, route]));
  const { compile } = urlMatcherFactory(table.config);

  const abstracts = new Set(
    table.routes.filter((route) => route.abstract).map((route) => route.name),
  );

  const slashes = new Map(
    table.routes.map((route) => [
      route.name,
      slashOf(route, table.config?.trailingSlash),
    ]),
  );

  const slashFor = (state: string): TrailingSlash =>
    slashes.get(state) ?? 'as-requested';

  const resolveTarget = (
    to: string | RedirectTarget,
    where: string,
  ): RedirectTarget => {
    const target = toTarget(to);

    if (abstracts.has(target.state))
      throw new Error(`${where} redirects to abstract state '${target.state}'`);

    if (!byName.has(target.state))
      throw new Error(
        `${where} redirects to unknown or url-less state '${target.state}'`,
      );

    return target;
  };

  const rules = (table.rules ?? []).map((rule) => ({
    matcher: isPathPattern(rule.pattern) ? compile(rule.pattern) : null,
    regexp: rule.pattern instanceof RegExp ? rule.pattern : null,
    to: resolveTarget(rule.to, `Rule '${String(rule.pattern)}'`),
  }));

  for (const route of routes) {
    // Validate targets and reject cycles while the table is being compiled.
    const seen = new Set([route.name]);
    let step = route;

    while (step.redirectTo !== undefined) {
      const next = resolveTarget(step.redirectTo, `State '${step.name}'`);

      if (seen.has(next.state))
        throw new Error(
          `Redirect cycle through '${next.state}' (from '${route.name}')`,
        );
      seen.add(next.state);
      step = byName.get(next.state)!;
    }
  }

  const follow = (
    stateName: string,
    initial: RouterParams,
    pathname: string,
  ): string | null => {
    let state = byName.get(stateName)!;
    let carried = initial;

    while (state.redirectTo !== undefined) {
      const next = toTarget(state.redirectTo);
      // Explicit target params replace the carried ones, as core's
      // redirectTo hook does (result.params || trans.params()).
      carried = next.params ?? carried;
      state = byName.get(next.state)!;
    }

    const formatted = formatRoute(state, carried);

    const path =
      formatted === null
        ? null
        : onOrigin(respell(formatted, slashFor(state.name)));

    // Invalid target params, or a redirect landing where it started: no-op.
    return path === null || path === pathname ? null : path;
  };

  const resolve = (pathname: string): RedirectResolution => {
    for (const rule of rules) {
      if (rule.regexp) {
        if (rule.regexp.test(pathname))
          return {
            redirect: follow(rule.to.state, rule.to.params ?? {}, pathname),
          };
        continue;
      }

      const params = exec(rule.matcher!, pathname);

      if (params !== null)
        return {
          redirect: follow(
            rule.to.state,
            { ...params, ...rule.to.params },
            pathname,
          ),
        };
    }

    const matched = match(pathname);

    if (matched === null) return { redirect: null, match: matched };
    const route = byName.get(matched.state)!;

    if (route.redirectTo === undefined)
      return { redirect: null, match: matched };
    const target = toTarget(route.redirectTo);

    return {
      redirect: follow(target.state, target.params ?? matched.params, pathname),
      match: matched,
      status: route.redirectStatusCode,
    };
  };

  return { match, resolve, slashOf: slashFor };
}

/**
 * Compiles a redirect table into an evaluator: pathname in, redirected path
 * out — or null when the pathname does not redirect (no rule or redirecting
 * state matched, target params were invalid, or the redirect lands where it
 * started). Unknown, abstract or url-less targets and redirect cycles are
 * configuration errors and throw here, not at evaluation.
 */
export function compileRedirects(
  table: RedirectTable,
): (pathname: string) => string | null {
  const { resolve } = compileResolver(table);

  return (pathname) => resolve(pathname).redirect;
}

/** One-shot convenience over {@link compileRedirects}. */
export function evaluateRedirects(
  table: RedirectTable,
  pathname: string,
): string | null {
  return compileRedirects(table)(pathname);
}
