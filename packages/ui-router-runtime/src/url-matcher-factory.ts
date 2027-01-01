/**
 * Core's `UrlMatcherFactory` and `UrlMatcher` for the modular runtime
 * (#2636): the router's param types and url settings, which every state's
 * url compiles through, as a thin layer over `url-matcher`. Only
 * `urlRulesPlugin` installs it; the headless core and location plugins
 * don't import it.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters -- param values are core's untyped (`any`) values */

import {
  configParam,
  declaredParamsOf,
  extraTypes,
  isString,
  Param,
  unwrapShorthand,
} from './params.ts';
import type { StateParamType } from './params.ts';
import type { StateDeclaration, StateObject } from './state-tree.ts';
import type { RawParams } from './target-state.ts';
import { getReplace } from '@repo/router-url/compiled-param';
import type { CompiledParam } from '@repo/router-url/compiled-param';
import { appendUrl } from '@repo/router-url/state-url';
import {
  arrayType,
  builtinTypes,
  compilePattern,
  formatPattern,
  getArrayMode,
} from '@repo/router-url/url-format';
import type { ArrayConfig, CompiledPattern } from '@repo/router-url/url-format';
import { compileRegExp, exec } from '@repo/router-url/url-matcher';
import type { CompiledMatcher } from '@repo/router-url/url-matcher';

// Core's full message, except in dist/ (production), which throws a short code: see the README's error codes.
const DEV = import.meta.env?.DEV !== false;

const { freeze } = Object;

const identity = (value: unknown) => value;

// Core's decodePathArray: split on '-', where '\-' is a dash inside an item.
const splitArray = (captured: string): string[] => {
  const items: string[] = [];

  for (const piece of captured.split('-')) {
    const last = items.at(-1);

    if (last?.endsWith('\\'))
      items[items.length - 1] = `${last.slice(0, -1)}-${piece}`;
    else items.push(piece);
  }

  return items;
};

/** What `type(name, definition)` takes: core's `ParamTypeDefinition`, every member optional. */
export type ParamTypeDefinition = Partial<Omit<StateParamType, 'name'>>;

/** Per-pattern options for `compile`: core's `UrlMatcherCompileConfig` slice. */
export interface UrlMatcherCompileConfig {
  strict?: boolean;
  caseInsensitive?: boolean;
  /** The pattern's param declarations, by id. */
  params?: RawParams;
  /** Core's form: the declarations as a state's `params`. */
  state?: { params?: RawParams };
}

// The outer spread copies to the exact length; concat and slice are slow on a frozen list.
const join = <T>(first: readonly T[], second: readonly T[]): T[] => [
  ...[...first, ...second],
];

// As core's appended matcher: the two patterns' pieces under the second's settings.
const joinPatterns = (
  base: CompiledPattern,
  leaf: CompiledPattern,
): CompiledPattern => {
  const segments = [...base.segments];
  const rest = [...leaf.segments];

  rest[0] = segments.pop()! + rest[0];

  return {
    ...leaf,
    segments: join(segments, rest),
    pathParams: join(base.pathParams, leaf.pathParams),
    searchParams: join(base.searchParams, leaf.searchParams),
  };
};

// Copies, as the compiler grows its lists by push, which keeps room for some 17 items in each.
const exactParams = (params: readonly CompiledParam[]) =>
  params.length > 0
    ? freeze(
        params.map((param) =>
          freeze({ ...param, replace: freeze([...param.replace]) }),
        ),
      )
    : params;

/* oxlint-disable anti-slop/no-unknown-returns -- a `'url'` builder returns core's untyped value */
/** @internal Runs the `'url'` decorators over url compilation's built-in builder; `viewsPlugin` supplies it. */
export type UrlDecorator = (
  state: StateObject,
  builtIn: (state: StateObject) => unknown,
) => unknown;
/* oxlint-enable anti-slop/no-unknown-returns */

/**
 * @internal What the runtime calls on a state's url. A matcher of another
 * kind is any object with these functions, as core's `isMatcher` takes one
 * with every function of its `UrlMatcher`.
 */
const MATCHER_FUNCTIONS = [
  'exec',
  'format',
  'validates',
  'parameters',
  'append',
] as const;

/** @internal Core's `isMatcher`, over the functions the runtime calls. */
export const isMatcher = (value: unknown): value is UrlMatcher =>
  value instanceof Object &&
  MATCHER_FUNCTIONS.every(
    // SAFETY: any object; a missing member reads undefined.
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- any state url value, as core's isMatcher tests one
    (key) => typeof (value as Partial<UrlMatcher>)[key] === 'function',
  );

/** A compiled url pattern: core's `UrlMatcher`, over a `url-matcher` pattern. */
export class UrlMatcher {
  /** This matcher's own pattern, without its parents'. */
  readonly pattern: string;
  /** @internal The parents' levels, without empty patterns, then this matcher's own. */
  readonly _levels: readonly CompiledPattern[];
  /** @internal The whole chain as one compiled pattern. */
  readonly _parts: CompiledPattern;
  readonly #own: readonly Param[];
  readonly #parent: UrlMatcher | undefined;
  #matcher?: CompiledMatcher;

  /** `own` are the params of the patterns `parent` doesn't hold. */
  constructor(
    levels: readonly CompiledPattern[],
    own: readonly Param[],
    parent?: UrlMatcher,
  ) {
    this._levels = levels;
    this._parts = levels.reduce(joinPatterns);
    this.pattern = this._parts.pattern;
    this.#own = own;
    this.#parent = parent;
  }

  /**
   * Core's `append()`: a new matcher for this one's patterns, then `url`'s. A
   * matcher of another kind comes back as it is.
   */
  append(url: UrlMatcher): UrlMatcher {
    // SAFETY: only the runtime's own matchers carry levels.
    const levels = (url as Partial<UrlMatcher>)._levels;

    return levels
      ? new UrlMatcher(
          // An empty pattern adds nothing to the chain.
          join(
            this._levels.filter((level) => level.pattern),
            levels,
          ),
          url.parameters(),
          this,
        )
      : url;
  }

  /** The param values for a url that matches, else null. */
  exec(path: string, search?: RawParams, hash?: string): RawParams | null {
    const parts = this._parts;

    this.#matcher ??= {
      ...parts,
      regexp: compileRegExp(this._levels, parts.strict, parts.caseInsensitive),
    };

    return exec(this.#matcher, path, search, hash);
  }

  /** The url for the values, or null when a value fails its param's validation. */
  format(values?: RawParams): string | null {
    return formatPattern(this._parts, values);
  }

  /**
   * Each pattern's params in the chain, parents first, as each pattern lists
   * them; with `inherit: false`, only the params of the patterns appended last.
   */
  parameters(opts: { inherit?: boolean } = {}): Param[] {
    const inherited =
      opts.inherit === false ? undefined : this.#parent?.parameters();

    return join(inherited ?? [], this.#own);
  }

  /** Whether every given value passes its param's validation. */
  validates(params: RawParams = {}): boolean {
    return this.parameters().every(
      (param) =>
        !Object.hasOwn(params, param.id) || param.validates(params[param.id]),
    );
  }

  /** The url pattern. */
  toString(): string {
    return this.pattern;
  }
}

/**
 * The router's url settings and param types: core's `UrlMatcherFactory`,
 * with the setters core keeps on `urlService.config`, which delegates here.
 */
export class UrlMatcherFactory {
  // Null-prototype, as a type name like `constructor` is a key.
  // SAFETY: an empty object filled with the built-ins.
  readonly #types = Object.assign(
    Object.create(null) as Record<string, StateParamType>,
    builtinTypes,
    extraTypes,
  );

  // The names type() registered: a built-in may be replaced once, as core keeps built-ins on its registry's prototype.
  readonly #registered = new Set<string>();
  #strict = true;
  #caseInsensitive = false;
  #squash: boolean | string = false;

  /** Gets, or sets, whether matching ignores case. */
  caseInsensitive(value?: boolean): boolean {
    if (value !== undefined) this.#caseInsensitive = value;

    return this.#caseInsensitive;
  }

  /** Gets, or sets, whether a trailing slash must match exactly. */
  strictMode(value?: boolean): boolean {
    if (value !== undefined) this.#strict = value;

    return this.#strict;
  }

  /** Gets, or sets, the squash policy of a param that declares none. */
  defaultSquashPolicy(value?: boolean | string): boolean | string {
    if (value !== undefined) {
      if (value !== true && value !== false && !isString(value))
        throw new Error(
          `Invalid squash policy: ${String(value)}. Valid policies: false, true, arbitrary-string`,
        );

      this.#squash = value;
    }

    return this.#squash;
  }

  /** The registered type by name. */
  type(name: string): StateParamType | undefined;
  /** Registers a type, or replaces a built-in; throws for a name registered before. */
  type(name: string, definition: ParamTypeDefinition): this;
  type(
    name: string,
    definition?: ParamTypeDefinition,
    definitionFn?: unknown,
  ): StateParamType | undefined | this {
    if (definition === undefined) return this.#types[name];

    if (this.#registered.has(name))
      throw new Error(`A type named '${name}' has already been defined.`);

    // As core: any falsy value is no definition function.
    if (definitionFn)
      throw new Error(
        DEV
          ? `Injected type definitions are not supported by the runtime: pass the finished definition as the second argument (type '${name}')`
          : `UIR51 ${name}`,
      );

    // Core's ParamType defaults.
    this.#registered.add(name);
    this.#types[name] = {
      pattern: /.*/,
      is: () => true,
      decode: identity,
      ...definition,
      name,
    };

    return this;
  }

  /** Compiles a pattern with the router's settings and types. */
  compile(pattern: string, config: UrlMatcherCompileConfig = {}): UrlMatcher {
    return this._matcher(
      pattern,
      (config.state ?? config).params ?? {},
      config.state ?? {},
      config,
    );
  }

  /** @internal Whether a state's url can be the value: `./compat` takes a matcher of another kind too. */
  _isMatcher(value: unknown): value is UrlMatcher {
    return value instanceof UrlMatcher;
  }

  /** @internal A matcher for one pattern, its params owned by `owner`. */
  _matcher(
    pattern: string,
    params: RawParams,
    owner: StateDeclaration,
    config?: UrlMatcherCompileConfig,
  ): UrlMatcher {
    const compiled = compilePattern(
      pattern,
      this._config(params, config),
      undefined,
    );

    const level = freeze({
      ...compiled,
      segments: freeze([...compiled.segments]),
      pathParams: exactParams(compiled.pathParams),
      searchParams: exactParams(compiled.searchParams),
    });

    const own = [...level.pathParams, ...level.searchParams].map(
      (param) =>
        new Param(
          param,
          param.isSearch ? 'search' : 'path',
          unwrapShorthand(params[param.id]),
          owner,
        ),
    );

    return new UrlMatcher([level], own);
  }

  /** @internal The compiler's config for one pattern, under the current settings. */
  _config(
    params: RawParams,
    config: UrlMatcherCompileConfig = {},
  ): ArrayConfig {
    return {
      strict: config.strict ?? this.#strict,
      caseInsensitive: config.caseInsensitive ?? this.#caseInsensitive,
      decodeParams: true,
      defaultSquashPolicy: this.#squash,
      types: this.#types,
      params,
      splitArray,
    };
  }
}

// Core's message, and what a matcher of another kind needs: the rule sort reads a runtime matcher's compiled pattern.
const invalidUrl = (url: unknown, state: StateObject) =>
  new Error(
    DEV
      ? `Invalid url '${String(url)}' in state '${String(state)}'${isMatcher(url) ? ': a matcher of another kind needs customUrlMatchersPlugin from ui-router-runtime/custom-url-matchers' : ''}`
      : `UIR5 ${String(state)}`,
  );

/**
 * @internal Compiles a state's url params, full url pattern and chained
 * `UrlMatcher`, appending to its navigable parent (or root) unless the url
 * starts with `^`. As core's url builder, a url that is a matcher appends as
 * it is, and `decorate` runs the `'url'` decorators over the built-in builder.
 */
// eslint-disable-next-line complexity -- one pass builds a state's url, params and navigable; a split costs every url rules bundle bytes
export const compileStateUrl = (
  state: StateObject,
  factory: UrlMatcherFactory,
  decorate?: UrlDecorator,
): void => {
  const { self, parent } = state;
  const declared = declaredParamsOf(state);
  let urlPattern: string | undefined;
  let built: unknown;

  const builtIn = (): UrlMatcher | null => {
    // SAFETY: typed a string, as core's; a matcher is accepted, as core's builder does.
    let rawUrl = self.url as string | UrlMatcher | null | undefined;

    // As core: any other falsy url is no url.
    if (!rawUrl && rawUrl !== '') return null;

    const base = parent?.navigable ?? state.path[0];

    if (!isString(rawUrl)) {
      if (!factory._isMatcher(rawUrl)) throw invalidUrl(rawUrl, state);

      urlPattern = appendUrl(base.urlPattern!, String(rawUrl));

      return (built = base.url!.append(rawUrl));
    }

    // As core: a future state's url matches every path it prefixes.
    if (rawUrl && state.name.endsWith('.**')) rawUrl += '{remainder:any}';
    // The root's url is '^'.
    const ownUrl = rawUrl.replace(/^\^/, '');
    const matcher = factory._matcher(ownUrl, declared, self);
    const absolute = ownUrl !== rawUrl;

    urlPattern = absolute ? ownUrl : appendUrl(base.urlPattern!, ownUrl);

    return (built = absolute ? matcher : base.url!.append(matcher));
  };

  // SAFETY: as core, what a 'url' decorator returns is the state's url, unchecked.
  // The root's url is built in: core registers it before any decorator.
  const url = ((decorate && parent ? decorate(state, builtIn) : builtIn()) ||
    null) as UrlMatcher | null;

  // Core leaves a builder's url unchecked; a value the router can't match fails here, by name.
  if (url && !factory._isMatcher(url)) throw invalidUrl(url, state);

  const params = new Map<string, Param>();

  if (url)
    for (const param of url.parameters({ inherit: false }))
      params.set(param.id, param);

  for (const [id, raw] of Object.entries(declared)) {
    if (params.has(id)) continue;
    const config = unwrapShorthand(raw);
    const mode = getArrayMode(id, false, config);

    let compiled = configParam(
      (name) => factory.type(name),
      factory.defaultSquashPolicy(),
      id,
      config,
    );

    if (mode)
      compiled = {
        ...compiled,
        type: arrayType(compiled.type, mode),
        // As core, an array param's empty value is absent.
        replace: getReplace(true, compiled.squash),
      };

    params.set(id, new Param(compiled, 'config', config, self));
  }

  state.params = Object.fromEntries(params);
  state.url = url;
  // SAFETY: built and urlPattern are set together.
  state.urlPattern = url && (url === built ? urlPattern! : String(url));
  // As core's navigable builder: the state when it has a url.
  state.navigable = parent && url ? state : (parent?.navigable ?? null);
};
