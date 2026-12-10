/**
 * Core's state `Param`s for the modular runtime (#2636): the params a state
 * owns, their values, defaults and equality, which transitions compare to
 * build tree changes. Headless states build config params only; a url plugin
 * installs url compilation to add path and search params.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- param values are core's untyped (`any`) values */

import type { StateDeclaration, StateObject } from './state-tree.ts';
import type { RawParams } from './target-state.ts';
import {
  getReplace,
  getSquashPolicy,
  paramValidates,
  paramValue,
} from '@repo/router-url/compiled-param';
import type { CompiledParam, ParamType } from '@repo/router-url/compiled-param';

/** Where a param is declared: core's `DefType`. */
export type ParamLocation = 'path' | 'search' | 'config';

/** A param type, plus the transition flags core's `ParamType` carries. */
export interface StateParamType extends ParamType {
  readonly inherit?: boolean;
  readonly dynamic?: boolean;
}

/** @internal Normalized per-param declaration fields. */
export interface ParamDeclaration {
  value?: unknown;
  type?: string | StateParamType;
  array?: unknown;
  dynamic?: boolean | null;
  inherit?: boolean | null;
  replace?: unknown;
  squash?: unknown;
}

const LONGHAND_KEYS = ['value', 'type', 'squash', 'array', 'dynamic'];

/** @internal Core's unwrapShorthand: an object without a longhand key is a default value. */
export const unwrapShorthand = (config: unknown): ParamDeclaration =>
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's shorthand is any value
  typeof config === 'object' &&
  config !== null &&
  LONGHAND_KEYS.some((key) => Object.hasOwn(config, key))
    ? config
    : { value: config };

export const isString = <T>(value: T): value is T & string =>
  typeof value === 'string';

const identity = (value: unknown): unknown => value;

const valToString = (value: unknown): unknown =>
  // oxlint-disable-next-line typescript/no-base-to-string -- core's valToString calls any value's toString
  value == null ? value : String(value);

// Core's for-in comparison, inherited enumerable keys included.
// oxlint-disable-next-line anti-slop/no-object-parameters -- core's equals compares any two objects
const equalKeys = (left: object, right: object): boolean => {
  // SAFETY: two non-null objects, compared key by key as core's for-in does.
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- core reads any object's keys
  const one = left as Record<string, unknown>;
  // SAFETY: as above.
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- as above
  const two = right as Record<string, unknown>;
  const keys = new Set<string>();

  // oxlint-disable-next-line guard-for-in -- core compares inherited enumerable keys too
  for (const key in one) {
    if (!deepEquals(one[key], two[key])) return false;
    keys.add(key);
  }

  // oxlint-disable-next-line guard-for-in -- as above
  for (const key in two) if (!keys.has(key)) return false;

  return true;
};

// oxlint-disable-next-line anti-slop/no-object-parameters -- as above
const equalObjects = (left: object, right: object): boolean => {
  if (Array.isArray(left) || Array.isArray(right))
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      // Indexed, not every(): core compares holes as undefined.
      Array.from(left).every((each, index) => deepEquals(each, right[index]))
    );

  if (left instanceof Date || right instanceof Date)
    return (
      left instanceof Date &&
      right instanceof Date &&
      left.getTime() === right.getTime()
    );

  if (left instanceof RegExp || right instanceof RegExp)
    return (
      left instanceof RegExp &&
      right instanceof RegExp &&
      String(left) === String(right)
    );

  return equalKeys(left, right);
};

/** Core's `equals`: deep equality over arrays, dates, regexps and plain objects. */
export const deepEquals = (left: unknown, right: unknown): boolean => {
  if (left === right) return true;

  if (left === null || right === null) return false;

  // NaN equals NaN.
  if (Number.isNaN(left) && Number.isNaN(right)) return true;

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's equals compares any two values
  if (typeof left !== 'object' || typeof right !== 'object') return false;

  return equalObjects(left, right);
};

/** @internal Core's types url-matcher leaves out: config params default to `any`, root uses `hash`. */
export const extraTypes: Readonly<
  Record<'any' | 'hash' | 'json', StateParamType>
> = {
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
};

const lookupHeadlessType = (name: string): StateParamType | undefined =>
  Object.hasOwn(extraTypes, name)
    ? // SAFETY: Object.hasOwn narrowed name to an own key of extraTypes.
      extraTypes[name as keyof typeof extraTypes]
    : undefined;

const paramType = (
  lookupType: (name: string) => StateParamType | undefined,
  id: string,
  declared: string | StateParamType,
): StateParamType => {
  if (declared instanceof Object) return declared;

  const type = lookupType(declared);

  if (!type) throw new Error(`Unknown type '${declared}' for '${id}'`);

  return type;
};

const ROOT_PARAMS: RawParams = {
  '#': { value: null, type: 'hash', dynamic: true },
};

/** @internal The raw params declared on a state, with root's `#` param fallback. */
export const declaredParamsOf = (state: StateObject): RawParams =>
  state.self.params ?? (state.parent === null ? ROOT_PARAMS : undefined) ?? {};

/** A state's param: core's `Param`. */
export class Param {
  /** The param name. */
  readonly id: string;
  /** The param type that encodes, decodes and compares values. */
  readonly type: StateParamType;
  /** Where the value lives: the url path, the search, or neither. */
  readonly location: ParamLocation;
  /** Whether the param has a default value. */
  readonly isOptional: boolean;
  /** Whether a change to the value retains the state instead of reloading it. */
  readonly dynamic: boolean;
  /** Whether a relative transition inherits the current value. */
  readonly inherit: boolean;
  readonly #compiled: CompiledParam;

  constructor(
    compiled: CompiledParam,
    location: ParamLocation,
    declaration: ParamDeclaration,
    owner: StateDeclaration,
  ) {
    this.#compiled = compiled;
    this.id = compiled.id;
    this.type = compiled.type;
    this.location = location;
    this.isOptional = compiled.isOptional;

    // Core's isDefined counts null as set; its find keeps looking past a falsy match.
    let ownerDynamic: boolean | null | undefined;

    for (const value of [
      owner.dynamic,
      owner.reloadOnSearch === false && location === 'search'
        ? true
        : undefined,
    ])
      if (!ownerDynamic && value !== undefined) ownerDynamic = value;

    // The declaration's own key, even undefined, replaces the owner's default.
    const dynamic = Object.hasOwn(declaration, 'dynamic')
      ? declaration.dynamic
      : ownerDynamic;

    this.dynamic =
      dynamic === undefined ? Boolean(this.type.dynamic) : Boolean(dynamic);

    this.inherit =
      declaration.inherit === undefined
        ? (this.type.inherit ?? true)
        : Boolean(declaration.inherit);
  }

  /** The params whose values differ between the two sets. */
  static changed(
    params: readonly Param[],
    values1: RawParams = {},
    values2: RawParams = {},
  ): Param[] {
    return params.filter(
      (param) => !param.equals(values1[param.id], values2[param.id]),
    );
  }

  /** Whether no param's value differs between the two sets. */
  static equals(
    params: readonly Param[],
    values1?: RawParams,
    values2?: RawParams,
  ): boolean {
    return Param.changed(params, values1, values2).length === 0;
  }

  /** Each param's typed value, or its default. */
  static values(params: readonly Param[], values: RawParams = {}): RawParams {
    const result: RawParams = {};

    for (const param of params)
      result[param.id] = param.value(values[param.id]);

    return result;
  }

  /** The typed value for a raw input, or the default when absent. */
  value(input?: unknown): unknown {
    return paramValue(this.#compiled, input);
  }

  /** Whether a value is valid for the param type, defaults applied. */
  validates(value: unknown): boolean {
    return paramValidates(this.#compiled, value);
  }

  /** The type's equality; core's loose `==` when the type has none. */
  equals(left: unknown, right: unknown): boolean {
    // oxlint-disable-next-line eqeqeq -- core's default equals coerces null, undefined and ''
    return this.type.equals ? this.type.equals(left, right) : left == right;
  }

  /** Whether a value equals the default of an optional param. */
  isDefaultValue(value: unknown): boolean {
    return this.isOptional && this.equals(this.value(), value);
  }

  /** Whether the param lives in the url search. */
  isSearch(): boolean {
    return this.location === 'search';
  }

  /** Core's debug string for the param. */
  toString(): string {
    // Core wraps a search param's type in an array type, which has no toString of its own.
    const type = this.isSearch()
      ? '[object Object]'
      : `{ParamType:${this.type.name}}`;

    return `{Param:${this.id} ${type} squash: '${String(this.#compiled.squash)}' optional: ${String(this.isOptional)}}`;
  }
}

const unsupported = (id: string, what: string) =>
  new Error(`${what} are not supported by the runtime (param '${id}')`);

/** @internal A config param, typed `any` unless declared: core's DefType.CONFIG. */
export const configParam = (
  lookupType: (name: string) => StateParamType | undefined,
  defaultSquashPolicy: boolean | string,
  id: string,
  config: ParamDeclaration,
): CompiledParam => {
  const array = config.array ?? id.endsWith('[]');

  if (array) throw unsupported(id, 'Array parameters');

  if (config.replace !== undefined) throw unsupported(id, "'replace' configs");

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core injects a function default; the runtime has no injector
  if (typeof config.value === 'function')
    throw unsupported(id, 'Function (injected) defaults');

  const { type: declared = 'any' } = config;
  const type = paramType(lookupType, id, declared);

  const isOptional = config.value !== undefined;

  const squash = getSquashPolicy(
    config.squash,
    isOptional,
    defaultSquashPolicy,
  );

  return {
    id,
    type,
    isSearch: false,
    isOptional,
    squash,
    replace: getReplace(isOptional, squash),
    defaultValue: config.value,
  };
};

/** @internal Builds config-only params for a headless state without compiling its url. */
export const buildConfigParams = (state: StateObject): void => {
  const { self } = state;
  const declared = declaredParamsOf(state);
  const params: [string, Param][] = [];

  for (const [id, raw] of Object.entries(declared)) {
    const config = unwrapShorthand(raw);
    params.push([
      id,
      new Param(
        configParam(lookupHeadlessType, false, id, config),
        'config',
        config,
        self,
      ),
    ]);
  }

  state.params = Object.fromEntries(params);
};

/**
 * The state's own params in core's `values(state.params)` order, after its
 * ancestors' when `inherit` (the default) is set. A router's registry
 * builds them as each state registers; a bare state tree has none.
 */
export const parametersOf = (
  state: StateObject,
  { inherit = true }: { inherit?: boolean } = {},
): readonly Param[] => {
  // Object.values orders integer-like ids first, as core's values() does.
  const own = Object.values(state.params);

  if (!inherit || !state.parent) return own;

  return [...parametersOf(state.parent), ...own];
};

// Core's UrlMatcher.parameter: the url's own level, then, unless `inherit` is false, the levels it appends to.
const urlParameter = (
  state: StateObject,
  id: string,
  inherit: boolean,
): Param | undefined => {
  if (!state.url) return undefined;

  const own = parametersOf(state, { inherit: false }).find(
    (param) => param.id === id && param.location !== 'config',
  );

  if (own || !inherit || !state.parent || state.self.url?.startsWith('^'))
    return own;

  return urlParameter(state.parent.navigable ?? state.path[0], id, inherit);
};

/**
 * Core's `StateObject.parameter()`: param `id` from the state's url (its
 * ancestors' url params included), then its own params, then, with
 * `inherit`, its parent's `parameter(id)`.
 */
export const parameterOf = (
  state: StateObject,
  id: string,
  opts: { inherit?: boolean } = {},
): Param | undefined =>
  urlParameter(state, id, opts.inherit !== false) ??
  parametersOf(state, { inherit: false }).find((param) => param.id === id) ??
  (opts.inherit ? state.parent?.parameter(id) : undefined);
