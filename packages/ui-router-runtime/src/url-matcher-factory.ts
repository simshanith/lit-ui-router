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
import type { ParamLocation, StateParamType } from './params.ts';
import type { StateObject } from './state-tree.ts';
import type { RawParams } from './target-state.ts';
import { getReplace, paramValidates } from '@repo/router-url/compiled-param';
import type { CompiledParam } from '@repo/router-url/compiled-param';
import { appendUrl } from '@repo/router-url/state-url';
import {
  arrayType,
  builtinTypes,
  compilePattern,
  formatPattern,
  getArrayMode,
} from '@repo/router-url/url-format';
import type { CompiledPattern } from '@repo/router-url/url-format';
import { compileRegExp, exec } from '@repo/router-url/url-matcher';
import type { CompiledMatcher } from '@repo/router-url/url-matcher';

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

// As core's appended matcher: the chain's pieces under the last pattern's settings.
const chainPattern = (levels: readonly CompiledPattern[]): CompiledPattern => {
  if (levels.length === 1) return levels[0];

  // SAFETY: a matcher always has its own level.
  const leaf = levels.at(-1)!;
  const segments: string[] = [];

  for (const level of levels) {
    const [first = '', ...rest] = level.segments;

    segments.push(`${segments.pop() ?? ''}${first}`, ...rest);
  }

  return {
    ...leaf,
    segments,
    pathParams: levels.flatMap((level) => level.pathParams),
    searchParams: levels.flatMap((level) => level.searchParams),
  };
};

/** A compiled url pattern: core's `UrlMatcher`, over a `url-matcher` pattern. */
export class UrlMatcher {
  /** This matcher's own pattern, without its parents'. */
  readonly pattern: string;
  /** @internal The parents' levels, then this matcher's own. */
  readonly _levels: readonly CompiledPattern[];
  /** @internal The whole chain as one compiled pattern. */
  readonly _compiled: CompiledPattern;
  #matcher?: CompiledMatcher;

  constructor(levels: readonly CompiledPattern[]) {
    this._levels = levels;
    this._compiled = chainPattern(levels);
    this.pattern = this._compiled.pattern;
  }

  /** The param values for a url that matches, else null. */
  exec(path: string, search?: RawParams, hash?: string): RawParams | null {
    if (!this.#matcher) {
      const { strict, caseInsensitive, ...rest } = this._compiled;

      this.#matcher = {
        ...rest,
        regexp: compileRegExp(this._levels, strict, caseInsensitive),
      };
    }

    return exec(this.#matcher, path, search, hash);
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
    return this.parameters().every(
      (param) =>
        !Object.hasOwn(params, param.id) ||
        paramValidates(param, params[param.id]),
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
    return new UrlMatcher([this._level(pattern, config)]);
  }

  /** @internal Compiles one pattern of a chain under the current settings. */
  _level(
    pattern: string,
    config: UrlMatcherCompileConfig = {},
  ): CompiledPattern {
    return compilePattern(
      pattern,
      {
        strict: config.strict ?? this.#strict,
        caseInsensitive: config.caseInsensitive ?? this.#caseInsensitive,
        decodeParams: true,
        defaultSquashPolicy: this.#squash,
        types: this.#types,
        params: (config.state ?? config).params ?? {},
        splitArray,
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
  const params = new Map<string, Param>();

  const add = (compiled: CompiledParam, location: ParamLocation) => {
    params.set(
      compiled.id,
      new Param(
        compiled,
        location,
        unwrapShorthand(declared[compiled.id]),
        self,
      ),
    );
  };

  for (const param of level.pathParams) add(param, 'path');

  for (const param of level.searchParams) add(param, 'search');

  const lookupType = (name: string) => factory.type(name);
  const defaultSquash = factory.defaultSquashPolicy();

  for (const [id, raw] of Object.entries(declared)) {
    if (params.has(id)) continue;
    const config = unwrapShorthand(raw);
    const mode = getArrayMode(id, false, config);
    let compiled = configParam(lookupType, defaultSquash, id, config);

    if (mode)
      compiled = {
        ...compiled,
        type: arrayType(compiled.type, mode),
        // As core, an array param's empty value is absent.
        replace: getReplace(true, compiled.squash),
      };

    params.set(id, new Param(compiled, 'config', config, self));
  }

  return Object.fromEntries(params);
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
  let rawUrl = self.url;

  // As core: a future state's url matches every path it prefixes.
  if (rawUrl && state.name.endsWith('.**')) rawUrl += '{remainder:any}';
  // The root's url is '^'.
  const ownUrl = (rawUrl ?? '').replace(/^\^/, '');
  const level = factory._level(ownUrl, { params: declared });

  state.params = buildUrlParams(state, factory, level, declared);

  if (rawUrl == null) {
    state.urlPattern = state.url = null;

    return;
  }

  const base = parent?.navigable ?? state.path[0];
  const absolute = ownUrl !== rawUrl;

  state.urlPattern = absolute ? ownUrl : appendUrl(base.urlPattern!, ownUrl);

  state.url = new UrlMatcher(
    absolute ? [level] : [...base.url!._levels, level],
  );
};
