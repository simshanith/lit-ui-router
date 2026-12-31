/** @module url-pattern/server */

/**
 * The server half of URLPattern urls: {@link urlPatternCompiler} compiles
 * {@link url-pattern!urlPattern | urlPattern} routes for both server
 * strategies, and {@link urlPatternMatcherCompiler} for 'matcher' mounts
 * only, without the client plugin's bytes. The platform `URLPattern` matches a route, as the client
 * plugin's matcher does, while the matcher tier's params type, decode and
 * format its groups. Hand it to a mount's
 * {@link index!MountConfig.urlPattern | `urlPattern`} option, or to
 * {@link redirects!compileRoutes | compileRoutes}; a table of string urls
 * needs none of it.
 *
 * Node 22 needs `urlpattern-polyfill` loaded first; compiling a URLPattern
 * route without a global `URLPattern` throws.
 *
 * Experimental: names and shape may change.
 */

import type { RouterParams } from '@repo/router-types';

import type {
  CompiledUrlPattern,
  RouteDeclaration,
  UrlPatternCompiler,
  UrlPatternMatcherCompiler,
} from './redirects.ts';
import { mayMatchSlash } from './regexp-slash.ts';
import type { InexpressibleRoute } from './route-trie.ts';
import { builtinTypes } from '@repo/router-url/url-format';
import {
  compileParam,
  decodeCaptures,
  formatParts,
  paramValidates,
} from '@repo/router-url/url-matcher';
import type {
  CompiledParam,
  ResolvedConfig,
  UrlMatcherCompilerConfig,
} from '@repo/router-url/url-matcher';
import { urlPatternPlugin } from './url-pattern-client.ts';
import {
  isRewrittenPath,
  parsedUrlPattern,
  requireUrlPattern,
  typedGroupReader,
} from './url-pattern.ts';
import type { ParsedUrlPattern } from './url-pattern.ts';

const isString = (value: unknown): value is string => typeof value === 'string';

// The printable ASCII a URL path keeps as written; URLPattern encodes any other literal.
const pathSafe = /^[\w\-.~!$&'()*+,;=:@/%[\]|]*$/;

// Why the route trie can't express the pattern, if it can't.
const inexpressibleOf = (
  config: Required<UrlMatcherCompilerConfig>,
  segments: readonly string[],
  pathParams: readonly CompiledParam[],
  groupPatterns: readonly (string | null)[],
): Omit<InexpressibleRoute, 'route'> | null => {
  if (config.caseInsensitive) return { reason: 'case-insensitive' };

  if (!segments.every((text) => pathSafe.test(text)))
    return { reason: 'encoded-literal' };

  // URLPattern's segment wildcard never spans a '/'; a regexp group may.
  const param = pathParams.find((_param, index) => {
    const regexp = groupPatterns[index];

    return regexp !== null && mayMatchSlash(regexp);
  });

  return param ? { reason: 'slash-spanning-param', param: param.id } : null;
};

const groupParam = (
  name: string,
  regexp: string | undefined,
  config: ResolvedConfig,
  where: string,
): CompiledParam => {
  const param = compileParam(name, null, false, config, where);

  if (regexp !== undefined && param.type.name !== 'path')
    throw new Error(
      `${where}: URLPattern group ':${name}' takes a regexp or a declared type, not both`,
    );

  if (param.isOptional)
    throw new Error(
      `${where}: URLPattern group ':${name}' is required, so it can't declare a default`,
    );

  return param;
};

// One url of a chain and the params of the state that declares it.
interface OwnedUrl {
  readonly url: ParsedUrlPattern;
  readonly params: ResolvedConfig['params'];
}

// A urlPattern() chain, root first; throws without a global URLPattern.
function compileUrlPattern(
  chain: readonly OwnedUrl[],
  config: Required<UrlMatcherCompilerConfig>,
  where: string,
): CompiledUrlPattern {
  requireUrlPattern();
  const pathname = chain.map(({ url }) => url.pathname).join('');
  const query = chain.flatMap(({ url }) => url.query);
  const segments = [''];
  const pathParams: CompiledParam[] = [];
  const groupPatterns: (string | null)[] = [];
  const searchParams: CompiledParam[] = [];

  // As core: a state's own url params take their config from that state's params.
  for (const { url, params } of chain) {
    const resolved = { ...config, params };

    for (const token of url.tokens) {
      if (token.kind === 'text') {
        segments[segments.length - 1] += token.text;
        continue;
      }

      pathParams.push(groupParam(token.name, token.regexp, resolved, where));
      groupPatterns.push(token.regexp ?? null);
      segments.push('');
    }

    for (const name of url.query)
      searchParams.push(compileParam(name, null, true, resolved, where));
  }

  const ids = [...pathParams.map((param) => param.id), ...query];
  const repeated = ids.find((id, index) => ids.indexOf(id) !== index);

  if (repeated !== undefined)
    throw new Error(
      `${where}: duplicate parameter name '${repeated}' in URLPattern url '${pathname}'`,
    );

  let engine: URLPattern;
  let read: ReturnType<typeof typedGroupReader>;

  try {
    engine = new URLPattern(
      { pathname: config.strict ? pathname : `${pathname}{/}?` },
      { ignoreCase: config.caseInsensitive },
    );
    read = typedGroupReader(
      chain.flatMap(({ url }) => url.tokens),
      (group) => pathParams.find((param) => param.id === group)!.type,
      (type) => type === builtinTypes.bool,
      config.caseInsensitive,
    );
  } catch (error) {
    // SAFETY: the URLPattern and RegExp constructors throw only Errors.
    throw new Error(`${where}: ${(error as Error).message}`, { cause: error });
  }

  const parts = {
    segments: Object.freeze(segments),
    pathParams: Object.freeze(pathParams),
    searchParams: Object.freeze(searchParams),
    decodeParams: config.decodeParams,
  };

  // As core's url rule: the engine and the types' patterns match, then every value must validate.
  const exec = (path: string): RouterParams | null => {
    // urlpattern-polyfill reads a raw '\' as '/'; native engines keep it.
    if (path.includes('\\')) return null;
    const match = engine.exec({ pathname: path });

    // The engine rewrites a non-canonical path before matching; a string url never does, nor the trie.
    if (match === null || match.pathname.input !== path) return null;
    const groups = read(match.pathname.groups);

    if (groups === null) return null;

    const values = decodeCaptures(
      parts,
      pathParams.map((param) => groups[param.id]),
    );

    return pathParams.every((param) => paramValidates(param, values[param.id]))
      ? values
      : null;
  };

  // The port's url building, then the engine must match the built path.
  const format = (values: RouterParams = {}): string | null => {
    const built = formatParts(parts, values);

    if (
      built === null ||
      // A value that spells a dot segment or a raw '\' would format a path meaning another value.
      isRewrittenPath(built.path) ||
      built.encodedPath.some((encoded) => !isString(encoded) || encoded === '')
    )
      return null;

    // The engine's own spelling of the path, so exec accepts what format builds.
    const canonical = engine.exec({ pathname: built.path })?.pathname.input;

    return canonical === undefined
      ? null
      : canonical + built.query + built.fragment;
  };

  return Object.freeze({
    ...parts,
    pattern: query.length ? `${pathname}?${query.join('&')}` : pathname,
    urlPattern: pathname,
    groupPatterns: Object.freeze(groupPatterns),
    strict: config.strict,
    caseInsensitive: config.caseInsensitive,
    inexpressible: inexpressibleOf(config, segments, pathParams, groupPatterns),
    exec,
    format,
  });
}

const mixedChain = (
  child: RouteDeclaration,
  parent: RouteDeclaration,
): Error => {
  const declared = parsedUrlPattern(child.url);

  return declared
    ? new Error(
        `Route '${child.name}': URLPattern url '${declared.pathname}' can't extend string url '${parent.url}'; declare the parent with urlPattern() too`,
      )
    : new Error(
        `Route '${child.name}': string url '${child.url}' can't extend URLPattern url '${parsedUrlPattern(parent.url)!.pathname}'; declare the child with urlPattern()`,
      );
};

// A route's chain, root first: every url-bearing route in it must be a urlPattern() url, as the client plugin requires.
const compileRouteChain: UrlPatternMatcherCompiler['compile'] = (
  chain,
  config,
  name,
) => {
  const urls: OwnedUrl[] = [];
  let nearest: RouteDeclaration | null = null;

  for (const ancestor of chain) {
    const parsed = parsedUrlPattern(ancestor.url);
    const declared: unknown = ancestor.url;

    if (parsed === undefined && declared instanceof Object)
      throw new Error(
        `Route '${ancestor.name}': its url is an object urlPattern() did not build`,
      );

    if (
      nearest !== null &&
      ancestor.url !== undefined &&
      (parsed !== undefined) !== (parsedUrlPattern(nearest.url) !== undefined)
    )
      throw mixedChain(ancestor, nearest);

    if (parsed) urls.push({ url: parsed, params: ancestor.params ?? {} });

    if (parsed || ancestor.url) nearest = ancestor;
  }

  return compileUrlPattern(urls, config, `Route '${name}'`);
};

// Plain literals: bundlers keep an Object.freeze call, and the plugin with it, even when unused.

/**
 * Compiles {@link url-pattern!urlPattern | urlPattern} routes for the
 * server strategies: a 'matcher' mount matches them with the platform
 * `URLPattern`, and a 'simulate' mount's headless router applies the client
 * plugin.
 *
 * @example
 * ```ts
 * import { createServerRouter } from 'ui-router-server';
 * import { urlPattern } from 'ui-router-server/url-pattern';
 * import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';
 *
 * const router = createServerRouter({
 *   mounts: {
 *     '/': {
 *       routes: [{ name: 'user', url: urlPattern('/users/:id') }],
 *       urlPattern: urlPatternCompiler,
 *     },
 *   },
 * });
 * ```
 */
export const urlPatternCompiler: UrlPatternCompiler = {
  compile: compileRouteChain,
  plugin: urlPatternPlugin,
};

/**
 * {@link urlPatternCompiler} without the client plugin, for 'matcher' mounts
 * and route tables only: an app that imports only this leaves
 * `ui-router-server/url-pattern/client` out of its bundle. A 'simulate'
 * mount, `createHeadlessRouter` or `installServerLocation` given it throws
 * at construction.
 *
 * @example
 * ```ts
 * import { createServerRouter } from 'ui-router-server';
 * import { urlPattern } from 'ui-router-server/url-pattern';
 * import { urlPatternMatcherCompiler } from 'ui-router-server/url-pattern/server';
 *
 * const router = createServerRouter({
 *   mounts: {
 *     '/': {
 *       routes: [{ name: 'user', url: urlPattern('/users/:id') }],
 *       urlPattern: urlPatternMatcherCompiler,
 *     },
 *   },
 * });
 * ```
 */
export const urlPatternMatcherCompiler: UrlPatternMatcherCompiler = {
  compile: compileRouteChain,
};
