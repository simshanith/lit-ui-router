/**
 * Core's `UrlMatcherFactory` and `UrlMatcher` for the modular runtime
 * (#2636): the router's param types and url settings, which every state's
 * url compiles through, as a thin layer over `url-matcher`. It belongs to
 * the headless core because state params need it; the url rules and the
 * location services are plugins.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- param values are core's untyped (`any`) values */

import { deepEquals, isString } from './params.ts';
import type { StateParamType } from './params.ts';
import type { RawParams } from './target-state.ts';
import {
  exec,
  format,
  paramValidates,
  resolveCompilerConfig,
  urlMatcherFactory,
} from '@repo/router-url/url-matcher';
import type {
  CompiledMatcher,
  CompiledParam,
} from '@repo/router-url/url-matcher';

const identity = (value: unknown) => value;

const OPTIONAL_SLASH = new RegExp('/?').source;

const valToString = (value: unknown): unknown =>
  // oxlint-disable-next-line typescript/no-base-to-string -- core's valToString calls any value's toString
  value == null ? value : String(value);

// Core's types url-matcher leaves out: config params default to `any`.
const extraTypes = {
  any: {
    name: 'any',
    pattern: /.*/,
    is: () => true,
    decode: identity,
    // SAFETY: core's `any` encodes values as they are.
    encode: identity as StateParamType['encode'],
    equals: deepEquals,
  },
  hash: {
    name: 'hash',
    pattern: /.*/,
    is: isString,
    // SAFETY: valToString stringifies as url-matcher's built-in decode does.
    decode: valToString as StateParamType['decode'],
    // SAFETY: as above.
    encode: valToString as StateParamType['encode'],
    inherit: false,
  },
  json: {
    name: 'json',
    pattern: /[^/]*/,
    is: (value: unknown) => value instanceof Object,
    // SAFETY: core decodes json from the url's string.
    decode: (value: unknown) => JSON.parse(value as string) as unknown,
    encode: (value: unknown) => JSON.stringify(value),
    equals: deepEquals,
  },
} satisfies Readonly<Record<string, StateParamType>>;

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
