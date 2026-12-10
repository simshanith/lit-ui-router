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

import { deepEquals, isString } from './runtime-params.ts';
import type { StateParamType } from './runtime-params.ts';
import type { RawParams } from './runtime-target-state.ts';
import {
  exec,
  format,
  paramValidates,
  resolveCompilerConfig,
  urlMatcherFactory,
} from './url-matcher.ts';
import type { CompiledMatcher, CompiledParam } from './url-matcher.ts';

const identity = (value: unknown) => value;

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

/** A compiled url pattern: core's `UrlMatcher`, over a `url-matcher` matcher. */
export class UrlMatcher {
  readonly pattern: string;
  /** @internal The `url-matcher` matcher. */
  readonly _compiled: CompiledMatcher;

  constructor(compiled: CompiledMatcher) {
    this._compiled = compiled;
    this.pattern = compiled.pattern;
  }

  /** The param values for a url that matches, else null. */
  exec(path: string, search?: RawParams, hash?: string): RawParams | null {
    return exec(this._compiled, path, search, hash);
  }

  /** The url for the values, or null when a value fails its param's validation. */
  format(values?: RawParams): string | null {
    return format(this._compiled, values);
  }

  /** The path params, then the search params. */
  parameters(): readonly CompiledParam[] {
    return [...this._compiled.pathParams, ...this._compiled.searchParams];
  }

  /** Whether every given value passes its param's validation. */
  validates(params: RawParams): boolean {
    return this.parameters()
      .filter(({ id }) => Object.hasOwn(params, id))
      .every((param) => paramValidates(param, params[param.id]));
  }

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
    return new UrlMatcher(this._compile(pattern, config));
  }

  /** @internal Compiles to a `url-matcher` matcher. */
  _compile(
    pattern: string,
    { strict, caseInsensitive, params, state }: UrlMatcherCompileConfig = {},
  ): CompiledMatcher {
    this.#compiler ??= urlMatcherFactory({
      strict: this.#strict,
      caseInsensitive: this.#caseInsensitive,
      defaultSquashPolicy: this.#squash,
      types: this.#types,
    });

    return this.#compiler.compile(pattern, {
      strict,
      caseInsensitive,
      params: (state ? state.params : params) ?? {},
    });
  }
}
