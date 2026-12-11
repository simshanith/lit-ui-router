/**
 * Core's `UrlMatcherFactory` and `UrlMatcher` for the modular runtime
 * (#2636): the router's param types and url settings, which every state's
 * url compiles through, as a thin layer over `url-matcher`. A location or
 * url rules plugin installs it; the headless core doesn't import it.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- param values are core's untyped (`any`) values */

import {
  configParam,
  declaredParamsOf,
  extraTypes,
  isString,
  Param,
  unwrapShorthand,
} from './params.ts';
import type { ParamLocation, StateParamType } from './params.ts';
import type { StateObject } from './state-tree.ts';
import type { RawParams } from './target-state.ts';
import { paramValidates } from '@repo/router-url/compiled-param';
import type { CompiledParam } from '@repo/router-url/compiled-param';
import { appendUrl } from '@repo/router-url/state-url';
import {
  builtinTypes,
  compilePattern,
  formatPattern,
} from '@repo/router-url/url-format';
import type { CompiledPattern } from '@repo/router-url/url-format';

const identity = (value: unknown) => value;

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

/** @internal Hook installed by `urlRulesPlugin` to run `UrlMatcher.exec()`. */
export type UrlMatcherExec = (
  matcher: UrlMatcher,
  path: string,
  search?: RawParams,
  hash?: string,
) => RawParams | null;

// As core's appended matcher: the chain's pieces under the last pattern's settings.
const chainPattern = (levels: readonly CompiledPattern[]): CompiledPattern => {
  // SAFETY: a matcher always has its own level.
  const leaf = levels.at(-1)!;
  const segments: string[] = [];

  for (const level of levels) {
    const [first = '', ...rest] = level.segments;

    segments.push(`${segments.pop() ?? ''}${first}`, ...rest);
  }

  return {
    pattern: leaf.pattern,
    segments,
    pathParams: levels.flatMap((level) => level.pathParams),
    searchParams: levels.flatMap((level) => level.searchParams),
    strict: leaf.strict,
    caseInsensitive: leaf.caseInsensitive,
    decodeParams: leaf.decodeParams,
    meta: undefined,
  };
};

/** A compiled url pattern: core's `UrlMatcher`, over a `url-format` pattern. */
export class UrlMatcher {
  /** This matcher's own pattern, without its parents'. */
  readonly pattern: string;
  /** @internal The parents' levels, then this matcher's own. */
  readonly _levels: readonly CompiledPattern[];
  /** @internal The whole chain as one format-only compiled pattern. */
  readonly _compiled: CompiledPattern;
  readonly #factory: UrlMatcherFactory;

  constructor(levels: readonly CompiledPattern[], factory: UrlMatcherFactory) {
    this._levels = levels;
    this._compiled = chainPattern(levels);
    this.pattern = this._compiled.pattern;
    this.#factory = factory;
  }

  /** The param values for a url that matches, else null. Requires `urlRulesPlugin`. */
  exec(path: string, search?: RawParams, hash?: string): RawParams | null {
    const run = this.#factory._exec;

    if (!run) throw new Error('No url rules plugin is installed');

    return run(this, path, search, hash);
  }

  /** The url for the values, or null when a value fails its param's validation. */
  format(values?: RawParams): string | null {
    return formatPattern(this._compiled, values);
  }

  /** Each pattern's params in the chain, parents first, as each pattern lists them. */
  parameters(): readonly CompiledParam[] {
    return this._levels.flatMap((level) => [
      ...level.pathParams,
      ...level.searchParams,
    ]);
  }

  /** Whether every given value passes its param's validation. */
  validates(params: RawParams = {}): boolean {
    return this.parameters()
      .filter(({ id }) => Object.hasOwn(params, id))
      .every((param) => paramValidates(param, params[param.id]));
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
  /** @internal Installed by `urlRulesPlugin`; absent on a format-only router. */
  _exec?: UrlMatcherExec;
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
    if (
      value !== undefined &&
      value !== true &&
      value !== false &&
      !isString(value)
    )
      throw new Error(
        `Invalid squash policy: ${String(value)}. Valid policies: false, true, arbitrary-string`,
      );

    if (value !== undefined) this.#squash = value;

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

    if (definitionFn !== undefined)
      throw new Error(
        `Injected type definitions are not supported by the runtime (type '${name}')`,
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
    return new UrlMatcher([this._level(pattern, config)], this);
  }

  /** @internal A matcher over the levels, as core's `append` builds. */
  _chain(levels: readonly CompiledPattern[]): UrlMatcher {
    return new UrlMatcher(levels, this);
  }

  /** @internal Compiles one pattern of a chain under the current settings. */
  _level(
    pattern: string,
    {
      strict = this.#strict,
      caseInsensitive = this.#caseInsensitive,
      params,
      state,
    }: UrlMatcherCompileConfig = {},
  ): CompiledPattern {
    return compilePattern(
      pattern,
      {
        strict,
        caseInsensitive,
        decodeParams: true,
        defaultSquashPolicy: this.#squash,
        types: this.#types,
        params: (state ? state.params : params) ?? {},
      },
      undefined,
    );
  }
}

const buildUrlParams = (
  state: StateObject,
  factory: UrlMatcherFactory,
  level: CompiledPattern,
  declared: RawParams,
): Record<string, Param> => {
  const { self } = state;
  const urlIds = new Set<string>();

  const fromUrl = (compiled: CompiledParam, location: ParamLocation) => {
    urlIds.add(compiled.id);

    return new Param(
      compiled,
      location,
      unwrapShorthand(declared[compiled.id]),
      self,
    );
  };

  const params = [
    ...level.pathParams.map((param) => fromUrl(param, 'path')),
    ...level.searchParams.map((param) => fromUrl(param, 'search')),
  ];

  const lookupType = (name: string) => factory.type(name);
  const defaultSquash = factory.defaultSquashPolicy();

  for (const [id, raw] of Object.entries(declared)) {
    if (urlIds.has(id)) continue;
    const config = unwrapShorthand(raw);
    params.push(
      new Param(
        configParam(lookupType, defaultSquash, id, config),
        'config',
        config,
        self,
      ),
    );
  }

  return Object.fromEntries(params.map((param) => [param.id, param]));
};

/**
 * @internal Compiles a state's url params, full url pattern and chained
 * `UrlMatcher`, appending to its navigable parent (or root) unless the url
 * starts with `^`.
 */
export const compileStateUrl = (
  state: StateObject,
  factory: UrlMatcherFactory,
): void => {
  const { self, parent } = state;
  const declared = declaredParamsOf(state);
  const ownUrl = parent === null ? '' : (self.url ?? '').replace(/^\^/, '');
  const level = factory._level(ownUrl, { params: declared });

  state.params = buildUrlParams(state, factory, level, declared);

  if (parent !== null && self.url == null) {
    state.urlPattern = null;
    state.url = null;

    return;
  }

  const base = parent?.navigable ?? state.path[0];
  const absolute = parent === null || self.url!.startsWith('^');

  state.urlPattern = absolute
    ? self.url!.slice(1)
    : appendUrl(base.urlPattern!, self.url!);

  state.url = absolute
    ? factory._chain([level])
    : factory._chain([...base.url!._levels, level]);
};
