/** @module url-pattern/client */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- param values are core's untyped (`any`) values */

/**
 * The client half of URLPattern urls: {@link urlPatternPlugin} teaches a
 * `@uirouter/core` or `ui-router-runtime` router to match
 * {@link url-pattern!urlPattern | urlPattern} urls with the platform's
 * `URLPattern`. It carries no server code and imports neither router: its
 * types name the members it reads. The server strategies take the compiler in
 * `ui-router-server/url-pattern/server`.
 *
 * Node 22 and older browsers need `urlpattern-polyfill` loaded first;
 * registering a URLPattern state without a global `URLPattern` throws.
 *
 * Experimental: names and shape may change.
 */

import { slashPolicies } from './slash-policies.ts';
import { slashOf } from './trailing-slash.ts';
import type { TrailingSlash } from './trailing-slash.ts';
import {
  isRewrittenPath,
  parsedUrlPattern,
  requireUrlPattern,
  typedGroupReader,
} from './url-pattern.ts';
import type { ParsedUrlPattern, UrlPatternToken } from './url-pattern.ts';

type Token = UrlPatternToken;

type Parsed = ParsedUrlPattern;

const isString = (value: unknown): value is string => typeof value === 'string';

/* oxlint-disable typescript/no-explicit-any -- param values are untyped on both routers, as core's `any` */
/** Param values by name: both routers' `RawParams`. */
// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- as core's RawParams
export type UrlPatternRawParams = Record<string, any>;

/**
 * A url's param as the matcher reads it: the members `@uirouter/core`'s
 * `Param` and a `ui-router-runtime` param factory's param share.
 */
export interface UrlPatternParam {
  /** The param's name. */
  readonly id: string;
  /** The param's type. */
  readonly type: {
    /** The type's name; a group with no declared type has `'path'`. */
    readonly name: string;
    /** Whether a url holds the type's values unencoded. */
    readonly raw?: boolean;
    /** The pattern a group's url text, still percent-encoded, must match in full; its flags are not applied. */
    readonly pattern: RegExp;
    /** The value as a url holds it. Optional as `ui-router-runtime` declares a type; a registered type always has it. */
    encode?(value: any): string | string[] | null | undefined;
    /** The value a url's text stands for. */
    decode(value: any): any;
  };
  /** Whether a url holds the value unencoded. */
  readonly raw: boolean;
  /** The array mode; a param that is no array has `false`. */
  readonly array: boolean;
  /** Whether the param has a default value. */
  readonly isOptional: boolean;
  /** How a default value is left out of a url. */
  readonly squash: boolean | string;
  /** The input values the param reads as another. */
  readonly replace: readonly {
    /** The value read. */
    readonly from?: any;
    /** The value it stands for. */
    readonly to?: any;
  }[];
  /** Whether the param is a search param. */
  isSearch(): boolean;
  /** The value, or the default for an absent one. */
  value(value?: any): any;
  /** Whether the value passes the param's validation. */
  validates(value: any): boolean;
  /** Whether the value is the param's default. */
  isDefaultValue(value: any): boolean;
}
/* oxlint-enable typescript/no-explicit-any */

// A state's url as the builder reads it: a matcher, which says its pattern.
interface PatternUrl {
  toString(): string;
}

// A state as the url builder reads it, on either router.
interface PatternState {
  readonly name: string;
  // The declaration: its url, and the markers a trailing-slash policy reads (SlashKind, restated so this entry's types reach no server module).
  readonly self: {
    readonly url?: unknown;
    readonly response?: true;
    readonly delegate?: string;
  };
  readonly parent?: { readonly navigable?: { readonly url?: unknown } | null };
}

type UrlBuilder = (
  state: PatternState,
  parent?: (state: never) => unknown,
) => unknown;

// Either router's param factory; each types the url type and the declaration as its own.
interface PatternParamFactory {
  fromPath(id: string, type: never, state: never): UrlPatternParam;
  fromSearch(id: string, type: never, state: never): UrlPatternParam;
}

/**
 * The router {@link urlPatternPlugin} installs on: the members it reads off a
 * `@uirouter/core` `UIRouter` or a `ui-router-runtime` one. On the runtime,
 * `viewsPlugin` supplies `stateRegistry.decorator()` and
 * `customUrlMatchersPlugin` (or a `./compat` location plugin) supplies
 * `urlMatcherFactory.paramFactory` and `urlService.config._decodeParams`.
 */
export interface UrlPatternRouter {
  /** The state registry: its `'url'` decorator and root state. */
  readonly stateRegistry: {
    /** Registers a builder for a state property; each router types the builder as its own. */
    decorator?(name: string, builder: never): unknown;
    /** The implicit root state. */
    root(): {
      /** The root's url, a matcher. */
      readonly url?: unknown;
    };
  };
  /** The matcher factory, for its `paramFactory`: core's own, or the one `customUrlMatchersPlugin` adds. */
  readonly urlMatcherFactory?: object;
  /** The url service, for its matching config. */
  readonly urlService?: {
    /** The url settings. */
    readonly config: {
      /** Whether a trailing slash matters. */
      strictMode(): boolean;
      /** Whether matching ignores case. */
      caseInsensitive(): boolean;
      /** Core's internal flag: `false` hands the matcher a decoded path. */
      readonly _decodeParams?: boolean;
    };
  };
}

/** What {@link urlPatternPlugin} returns: a plugin on either router. */
export interface UrlPatternPlugin {
  /** `'urlPattern'`. */
  readonly name: string;
  /** Removes the plugin's `'url'` builder. */
  dispose(): void;
}

type Param = UrlPatternParam;

// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- as core's RawParams
type RawParams = UrlPatternRawParams;

interface Chain {
  readonly pathname: string;
  readonly tokens: readonly Token[];
}

interface MatcherCache {
  readonly path: readonly object[];
  readonly parent: object;
  readonly pattern: null;
  // Precomputed so core's UrlMatcher.compare never reads matcher internals.
  readonly weights: readonly number[];
}

// UrlMatcher.compare's weights: '/' 1, static text 2, a param 3.
const weightsOf = (tokens: readonly Token[]): number[] =>
  tokens.flatMap((token) =>
    token.kind === 'group'
      ? [3]
      : token.text
          .split(/(\/)/)
          .filter(Boolean)
          .map((part) => (part === '/' ? 1 : 2)),
  );

const applyReplace = (param: Param, value: unknown): unknown => {
  for (const { from, to } of param.replace) if (from === value) return to;

  return value;
};

type Groups = Record<string, string | undefined>;

const escapeChar = (char: string): string => encodeURIComponent(char);

const decodeOrNull = (value: string): string | null => {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
};

interface Detail {
  readonly param: Param;
  readonly isValid: boolean;
  readonly isDefaultValue: boolean;
  readonly encoded: string | string[] | null | undefined;
}

const detailOf = (param: Param, values: RawParams): Detail => {
  const value: unknown = param.value(values[param.id]);

  return {
    param,
    isValid: param.validates(value),
    isDefaultValue: param.isDefaultValue(value),
    // Both routers give a registered type an encode; the runtime's declaration type alone leaves it optional.
    encoded: param.type.encode!(value),
  };
};

// Core's query encoding: squashed defaults drop, arrays repeat the key.
const queryPart = ({ param, isDefaultValue, encoded }: Detail): string[] => {
  if (encoded == null || (isDefaultValue && param.squash !== false)) return [];
  const list = (Array.isArray(encoded) ? encoded : [encoded]).map(String);

  return list.map(
    (value) => `${param.id}=${param.raw ? value : encodeURIComponent(value)}`,
  );
};

/**
 * A duck-typed `UrlMatcher` over a URLPattern: core's `isMatcher` accepts it,
 * so it sits on a state's `url` with no fork of core. Built by
 * {@link urlPatternPlugin}'s url builder, which knows the state and its
 * parent; never construct one directly.
 *
 * @internal
 */
export class UrlPatternMatcher {
  /** The full pattern: pathname, then `?` and the query names. */
  readonly pattern: string;
  /** Core's matcher cache; `weights` is precomputed. */
  _cache: MatcherCache;
  /** The pathname and tokens from the root down, this state's included. */
  readonly chain: Chain;
  readonly #engine: URLPattern;
  readonly #read: (groups: Groups) => Groups | null;
  readonly #own: readonly Param[];
  readonly #parent: UrlPatternMatcher | null;
  readonly #decodeParams: boolean;

  constructor(
    chain: Chain,
    own: readonly Param[],
    parent: PatternUrl,
    config: {
      readonly strict: boolean;
      readonly caseInsensitive: boolean;
      readonly decodeParams: boolean;
      readonly isBuiltInBool: (type: Param['type']) => boolean;
    },
  ) {
    this.chain = chain;
    this.#own = own;
    this.#parent = parent instanceof UrlPatternMatcher ? parent : null;
    this.#decodeParams = config.decodeParams;
    requireUrlPattern();
    this.#engine = new URLPattern(
      { pathname: config.strict ? chain.pathname : `${chain.pathname}{/}?` },
      { ignoreCase: config.caseInsensitive },
    );

    this.#read = typedGroupReader(
      chain.tokens,
      (name) => this.parameter(name)!.type,
      config.isBuiltInBool,
      config.caseInsensitive,
    );

    const query = this.parameters()
      .filter((param) => param.isSearch())
      .map((param) => param.id);

    this.pattern = query.length
      ? `${chain.pathname}?${query.join('&')}`
      : chain.pathname;

    // A core parent's own path is private; the precomputed weights leave it unread.
    const parentPath =
      parent instanceof UrlPatternMatcher ? parent._cache.path : [parent];

    this._cache = {
      path: [...parentPath, this],
      parent,
      pattern: null,
      weights: weightsOf(chain.tokens),
    };
  }

  /** Throws: a string url can't extend a URLPattern url (a URLPattern child is joined by the plugin's builder). */
  append(url: unknown): never {
    throw new Error(
      `String url '${String(url)}' can't extend URLPattern url '${this.pattern}'; declare the child with urlPattern()`,
    );
  }

  /** Always false: a URLPattern url never belongs to the root state. */
  isRoot(): boolean {
    return false;
  }

  /** The full pattern. */
  toString(): string {
    return this.pattern;
  }

  /** Core's decoding: percent-decoding unless the type is raw, then the type's decode and default. */
  _getDecodedParamValue(value: unknown, param: Param): unknown {
    if (value === undefined) return param.value(value);
    const decode = this.#decodeParams && !param.type.raw;

    const decodeItem = (item: unknown): unknown =>
      decode && isString(item) ? decodeURIComponent(item) : item;

    const decoded = Array.isArray(value)
      ? value.map(decodeItem)
      : decodeItem(value);

    // Array types take the decoded list, as core passes it.
    return param.value(param.type.decode(decoded));
  }

  /**
   * Matches `path` with URLPattern; search params read `search` as core's do.
   * With `decodeParams` off (`@uirouter/angularjs`), `path` arrives
   * decoded: it matches in the engine's encoding and its groups decode back.
   */
  exec(path: string, search: RawParams = {}, hash?: string): RawParams | null {
    const captured = this.#decodeParams
      ? this.#encodedGroups(path)
      : this.#decodedGroups(path);

    const groups = captured && this.#read(captured);

    if (groups === null) return null;
    const values: RawParams = {};

    for (const param of this.parameters()) {
      const raw = param.isSearch()
        ? applyReplace(param, search[param.id])
        : groups[param.id];

      values[param.id] = this._getDecodedParamValue(raw, param);
    }

    if (hash) values['#'] = hash;

    return values;
  }

  #encodedGroups(path: string): Groups | null {
    // urlpattern-polyfill reads a raw '\' as '/'; native engines keep it.
    if (path.includes('\\')) return null;
    const match = this.#engine.exec({ pathname: path });

    // The engine rewrites a non-canonical path before matching; a string url never does.
    return match === null || match.pathname.input !== path
      ? null
      : match.pathname.groups;
  }

  #decodedGroups(path: string): Groups | null {
    // Spaces, controls and '\' go in escaped: urlpattern-polyfill trims trailing spaces and reads '\' as '/', and both engines drop tabs and newlines.
    const match = this.#engine.exec({
      pathname: path.replace(/[%?# \\\p{Cc}]/gu, escapeChar),
    });

    // Canonical only if the engine just percent-encoded: decoding its input gives `path` back.
    if (match === null || decodeOrNull(match.pathname.input) !== path)
      return null;
    const groups: Groups = {};

    for (const [id, value] of Object.entries(match.pathname.groups)) {
      const decoded = value === undefined ? undefined : decodeOrNull(value);

      // A regexp group that ends inside an escape can't spell a decoded value.
      if (decoded === null) return null;
      groups[id] = decoded;
    }

    return groups;
  }

  /** This url's params, or with `inherit: false` only the ones its own state declares. */
  parameters(opts: { inherit?: boolean } = {}): Param[] {
    if (opts.inherit === false || this.#parent === null) return [...this.#own];

    return [...this.#parent.parameters(), ...this.#own];
  }

  /** One param by id, searching ancestors unless `inherit: false`. */
  parameter(id: string, opts: { inherit?: boolean } = {}): Param | null {
    return (
      this.#own.find((param) => param.id === id) ??
      (opts.inherit !== false ? this.#parent?.parameter(id, opts) : null) ??
      null
    );
  }

  /** Core's check: every given value validates against its param. */
  validates(params?: RawParams | null): boolean {
    const values = params ?? {};

    return this.parameters()
      .filter((param) => Object.hasOwn(values, param.id))
      .every((param) => param.validates(values[param.id]));
  }

  /**
   * Builds the url for `values`, or null when a value is invalid or the
   * result doesn't match the pattern (a regexp group the value fails).
   */
  format(values: RawParams = {}): string | null {
    const details = new Map(
      this.parameters().map((param) => [param.id, detailOf(param, values)]),
    );

    if ([...details.values()].some((detail) => !detail.isValid)) return null;
    let path = '';

    for (const token of this.chain.tokens) {
      if (token.kind === 'text') {
        path += token.text;
        continue;
      }

      const { param, encoded } = details.get(token.name)!;

      if (!isString(encoded) || encoded === '') return null;
      path += param.raw ? encoded : encodeURIComponent(encoded);
    }

    // A value that spells a dot segment or a raw '\' would format a path meaning another value.
    if (isRewrittenPath(path)) return null;

    // The engine's own spelling of the path, so exec accepts what format builds.
    const canonical = this.#engine.exec({ pathname: path })?.pathname.input;

    if (canonical === undefined) return null;

    const query = [...details.values()]
      .filter((detail) => detail.param.isSearch())
      .flatMap(queryPart)
      .join('&');

    const hash = values['#'] ? `#${String(values['#'])}` : '';

    return `${canonical}${query ? `?${query}` : ''}${hash}`;
  }
}

// A state's url is typed UrlMatcher; the plugin's builder may have set a UrlPatternMatcher there.
const patternMatcherOf = (url: unknown): UrlPatternMatcher | null =>
  url instanceof UrlPatternMatcher ? url : null;

// Before any url check: a router without the factory may have no root url either, and that error would name the wrong fix.
const paramFactoryOf = (
  router: UrlPatternRouter,
  state: PatternState,
): PatternParamFactory => {
  // A ui-router-runtime factory has paramFactory only once customUrlMatchersPlugin or compat adds it, so the router's type can't promise it.
  const matchers: { readonly paramFactory?: PatternParamFactory } | undefined =
    router.urlMatcherFactory;

  const factory = matchers?.paramFactory;

  if (!factory)
    throw new Error(
      `State '${state.name}': urlPatternPlugin needs the router's param factory; on a ui-router-runtime router install customUrlMatchersPlugin from ui-router-runtime/custom-url-matchers first`,
    );

  return factory;
};

const ownParams = (
  factory: PatternParamFactory,
  state: PatternState,
  parsed: Parsed,
): Param[] => {
  // Either router's own url builder passes a null url type; the factory then reads the state's params config.
  // SAFETY: the factory reads the declaration, which each router types as its own.
  const self = state.self as never;
  // SAFETY: either router's own builder passes a null url type, which core's types leave out.
  const noType = null as never;

  const groups = parsed.tokens.filter(
    (token): token is Extract<Token, { kind: 'group' }> =>
      token.kind === 'group',
  );

  const path = groups.map((group) =>
    factory.fromPath(group.name, noType, self),
  );

  for (const [index, param] of path.entries()) {
    if (groups[index].regexp !== undefined && param.type.name !== 'path')
      throw new Error(
        `State '${state.name}': URLPattern group ':${param.id}' takes a regexp or a declared type, not both`,
      );

    if (param.isOptional)
      throw new Error(
        `State '${state.name}': URLPattern group ':${param.id}' is required, so it can't declare a default`,
      );

    if (param.array)
      throw new Error(
        `State '${state.name}': URLPattern group ':${param.id}' can't be an array param`,
      );
  }

  const search = parsed.query.map((name) =>
    factory.fromSearch(name, noType, self),
  );

  return [...path, ...search];
};

// Tells a router's built-in `bool` from one the app registered or declares inline.
const builtInBoolOf = (
  config: NonNullable<UrlPatternRouter['urlService']>['config'],
): ((type: Param['type']) => boolean) => {
  // Core marks the registry internal: its prototype holds the built-in types, and the registry the app's own.
  // SAFETY: only core's url config has paramTypes.
  const { paramTypes } = config as typeof config & {
    readonly paramTypes?: { readonly types: object };
  };

  if (paramTypes) {
    // SAFETY: core creates the registry from a map of its built-in types.
    const { bool } = Object.getPrototypeOf(paramTypes.types) as {
      readonly bool?: Param['type'];
    };

    return (type) => type === bool;
  }

  // SAFETY: the runtime's url config looks a type up by name; UrlPatternRouter doesn't ask for it.
  const bool = (
    config as typeof config & {
      type?(name: string): Param['type'] | undefined;
    }
  ).type?.('bool');

  // The runtime's built-in types are frozen, and one registered on it is an unfrozen copy.
  return (type) => type === bool && Object.isFrozen(type);
};

const buildMatcher = (
  router: UrlPatternRouter,
  state: PatternState,
  parsed: Parsed,
): UrlPatternMatcher => {
  const factory = paramFactoryOf(router, state);

  // SAFETY: on a router with a param factory, a navigable state and the root each have a url, a matcher object.
  const base = (state.parent?.navigable ?? router.stateRegistry.root())
    .url as PatternUrl;

  const parent = patternMatcherOf(base);

  if (parent === null && String(base) !== '')
    throw new Error(
      `State '${state.name}': URLPattern url '${parsed.pathname}' can't extend string url '${String(base)}'; declare the parent with urlPattern() too`,
    );

  const chain: Chain = parent
    ? {
        pathname: `${parent.chain.pathname}${parsed.pathname}`,
        tokens: [...parent.chain.tokens, ...parsed.tokens],
      }
    : parsed;

  const own = ownParams(factory, state, parsed);
  const inherited = new Set(parent?.parameters().map((param) => param.id));
  const repeated = own.find((param) => inherited.has(param.id));

  if (repeated)
    throw new Error(
      `State '${state.name}': duplicate parameter name '${repeated.id}' in URLPattern url '${chain.pathname}'`,
    );
  // A url builder runs only on a router with a url service.
  const config = router.urlService!.config;

  try {
    return new UrlPatternMatcher(chain, own, base, {
      strict: config.strictMode(),
      caseInsensitive: config.caseInsensitive(),
      // Core marks it internal; its own matcher factory reads the same field.
      decodeParams: config._decodeParams !== false,
      isBuiltInBool: builtInBoolOf(config),
    });
  } catch (error) {
    // SAFETY: requireUrlPattern and the URLPattern and RegExp constructors throw only Errors.
    throw new Error(`State '${state.name}': ${(error as Error).message}`, {
      cause: error,
    });
  }
};

// Whether `slash` changes the urls the matcher formats, whose path ends as its pattern does.
const loseRespelling = (
  matcher: UrlPatternMatcher,
  slash: TrailingSlash,
): boolean => {
  if (slash === 'as-requested') return false;
  const last = matcher.chain.tokens.at(-1);

  // An encoded value never ends in '/'; a raw one may end either way.
  if (last?.kind === 'group')
    return slash === 'always' && !matcher.parameter(last.name)?.raw;

  return matcher.chain.pathname.endsWith('/') === (slash === 'never');
};

// Core's getPlugin keeps a disposed plugin; this holds only live ones.
const applied = new WeakMap<UrlPatternRouter, UrlPatternPlugin>();

/**
 * Teaches a router's state builder {@link url-pattern!urlPattern | urlPattern} urls: a `url` built by
 * `urlPattern()` becomes a duck-typed `UrlMatcher`, every other `url`
 * goes to the router's own builder. The router is `@uirouter/core`'s or
 * `ui-router-runtime`'s; on the runtime, install `viewsPlugin` and
 * `customUrlMatchersPlugin` first (see {@link UrlPatternRouter}), or the
 * plugin throws naming the one that is missing. Apply it before registering states, and before
 * {@link url-config!applyUrlConfig | applyUrlConfig} so a trailing-slash
 * policy formats these urls too: applied after a policy, it throws when it
 * builds a url the policy respells. Applying it again to the same router
 * returns the plugin already applied. A URLPattern
 * url extends a URLPattern parent's url or the root; a string url can't
 * extend a URLPattern one, nor the reverse.
 *
 * @example
 * ```ts
 * import { UIRouter } from '@uirouter/core';
 * import { urlPattern } from 'ui-router-server/url-pattern';
 * import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';
 *
 * const router = new UIRouter();
 * router.plugin(urlPatternPlugin);
 * router.stateRegistry.register({
 *   name: 'user',
 *   url: urlPattern('/users/:id'),
 * });
 * ```
 */
export function urlPatternPlugin(router: UrlPatternRouter): UrlPatternPlugin {
  const live = applied.get(router);

  // A second decorator would wrap the first; a repeat application hands back the live plugin.
  if (live) return live;

  // applyUrlConfig's href decorator, installed first, sits beneath this builder and never sees a URLPattern url.
  const respellBeneath = slashPolicies.has(router);

  const builder: UrlBuilder = (state, parent) => {
    const parsed = parsedUrlPattern(state.self.url);

    // Core widens a future state's url with a wildcard group, which a URLPattern url can't format.
    if (parsed && state.name.endsWith('.**'))
      throw new Error(
        `State '${state.name}': a future state's url can't be a URLPattern url; declare it as a string url and its loaded states with urlPattern()`,
      );

    if (!parsed)
      // SAFETY: the router's own builder chain takes the state it passed in.
      return parent?.(state as never);

    const matcher = buildMatcher(router, state, parsed);

    if (
      respellBeneath &&
      loseRespelling(matcher, slashOf(state.self, slashPolicies.get(router)))
    )
      throw new Error(
        `State '${state.name}': urlPatternPlugin was applied after applyUrlConfig's trailingSlash policy, which then can't respell this url; apply the plugin first, or pass it to installServerLocation as urlPattern beside urlConfig`,
      );

    return matcher;
  };

  if (!router.stateRegistry.decorator)
    throw new Error(
      "urlPatternPlugin needs the state registry's decorator(); on a ui-router-runtime router install viewsPlugin from ui-router-runtime/views first",
    );

  // SAFETY: decorator returns the deregistration function, which core types only as Function.
  const deregister = router.stateRegistry.decorator(
    'url',
    // SAFETY: each router types a builder's state as its own class; the builder reads only the members both have.
    builder as never,
  ) as () => void;

  const plugin: UrlPatternPlugin = {
    name: 'urlPattern',
    dispose: () => {
      deregister();

      if (applied.get(router) === plugin) applied.delete(router);
    },
  };

  applied.set(router, plugin);

  return plugin;
}
