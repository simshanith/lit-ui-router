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
  exec,
  format,
  resolveCompilerConfig,
  urlMatcherFactory,
} from '@repo/router-url/url-matcher';
import type { CompiledMatcher } from '@repo/router-url/url-matcher';

const identity = (value: unknown) => value;

const OPTIONAL_SLASH = new RegExp('/?').source;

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

/** @internal One pattern of a matcher's chain, with the settings it compiled under. */
export interface UrlLevel {
  readonly compiled: CompiledMatcher;
  /** The regexp between `^` and the optional slash: core's `_compiled` pieces, joined. */
  readonly body: string;
  readonly strict: boolean;
  readonly caseInsensitive: boolean;
}

// As core's appended matcher: the chain's pieces under the last pattern's settings.
const chainMatcher = (levels: readonly UrlLevel[]): CompiledMatcher => {
  // SAFETY: a matcher always has its own level.
  const leaf = levels.at(-1)!;
  const segments: string[] = [];

  for (const { compiled } of levels) {
    const [first = '', ...rest] = compiled.segments;

    segments.push(`${segments.pop() ?? ''}${first}`, ...rest);
  }

  return {
    pattern: leaf.compiled.pattern,
    regexp: new RegExp(
      `^${levels.map(({ body }) => body).join('')}${leaf.strict ? '' : '/?'}$`,
      leaf.caseInsensitive ? 'i' : undefined,
    ),
    segments,
    pathParams: levels.flatMap(({ compiled }) => compiled.pathParams),
    searchParams: levels.flatMap(({ compiled }) => compiled.searchParams),
    decodeParams: leaf.compiled.decodeParams,
    meta: undefined,
  };
};

/** A compiled url pattern: core's `UrlMatcher`, over a `url-matcher` matcher. */
export class UrlMatcher {
  /** This matcher's own pattern, without its parents'. */
  readonly pattern: string;
  /** @internal The parents' levels, then this matcher's own. */
  readonly _levels: readonly UrlLevel[];
  /** @internal The whole chain as one `url-matcher` matcher. */
  readonly _compiled: CompiledMatcher;

  constructor(levels: readonly UrlLevel[]) {
    this._levels = levels;
    this._compiled = chainMatcher(levels);
    this.pattern = this._compiled.pattern;
  }

  /** The param values for a url that matches, else null. */
  exec(path: string, search?: RawParams, hash?: string): RawParams | null {
    return exec(this._compiled, path, search, hash);
  }

  /** The url for the values, or null when a value fails its param's validation. */
  format(values?: RawParams): string | null {
    return format(this._compiled, values);
  }

  /** Each pattern's params in the chain, parents first, as each pattern lists them. */
  parameters(): readonly CompiledParam[] {
    return this._levels.flatMap(({ compiled }) => [
      ...compiled.pathParams,
      ...compiled.searchParams,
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
  // Null-prototype, as a type name like `constructor` is a key.
  // SAFETY: an empty object filled with the built-ins.
  readonly #types = Object.assign(
    Object.create(null) as Record<string, StateParamType>,
    resolveCompilerConfig().types,
    extraTypes,
  );

  // The names type() registered: a built-in may be replaced once, as core keeps built-ins on its registry's prototype.
  readonly #registered = new Set<string>();
  #strict = true;
  #caseInsensitive = false;
  #squash: boolean | string = false;
  #compiler: ReturnType<typeof urlMatcherFactory> | undefined;

  /** Gets, or sets, whether matching ignores case. */
  caseInsensitive(value?: boolean): boolean {
    if (value !== undefined) {
      this.#caseInsensitive = value;
      this.#compiler = undefined;
    }

    return this.#caseInsensitive;
  }

  /** Gets, or sets, whether a trailing slash must match exactly. */
  strictMode(value?: boolean): boolean {
    if (value !== undefined) {
      this.#strict = value;
      this.#compiler = undefined;
    }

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

    if (value !== undefined) {
      this.#squash = value;
      this.#compiler = undefined;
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
    this.#compiler = undefined;

    return this;
  }

  /** Compiles a pattern with the router's settings and types. */
  compile(pattern: string, config: UrlMatcherCompileConfig = {}): UrlMatcher {
    return new UrlMatcher([this._level(pattern, config)]);
  }

  /** @internal A matcher over the levels, as core's `append` builds. */
  _chain(levels: readonly UrlLevel[]): UrlMatcher {
    return new UrlMatcher(levels);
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
  ): UrlLevel {
    this.#compiler ??= urlMatcherFactory({
      strict: this.#strict,
      caseInsensitive: this.#caseInsensitive,
      defaultSquashPolicy: this.#squash,
      types: this.#types,
    });

    const compiled = this.#compiler.compile(pattern, {
      strict,
      caseInsensitive,
      params: (state ? state.params : params) ?? {},
    });

    // The regexp is `^body$`, with `/?` before the `$` when not strict; a source escapes its slashes.
    const { source } = compiled.regexp;
    const tail = strict ? '$' : `${OPTIONAL_SLASH}$`;
    const body = source.slice(1, source.length - tail.length);

    return { compiled, body, strict, caseInsensitive };
  }
}

const buildUrlParams = (
  state: StateObject,
  factory: UrlMatcherFactory,
  level: UrlLevel,
  declared: RawParams,
): Record<string, Param> => {
  const { self } = state;
  const matcher = level.compiled;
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
    ...matcher.pathParams.map((param) => fromUrl(param, 'path')),
    ...matcher.searchParams.map((param) => fromUrl(param, 'search')),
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
