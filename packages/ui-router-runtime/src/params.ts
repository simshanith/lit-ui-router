/**
 * Core's state `Param`s for the modular runtime (#2636): the params a state
 * owns, their values, defaults and equality, which transitions compare to
 * build tree changes. Url params compile through the router's
 * `UrlMatcherFactory`, so its settings and registered types apply.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- param values are core's untyped (`any`) values */

import type { StateDeclaration, StateObject } from './state-tree.ts';
import type { RawParams } from './target-state.ts';
import type {
  UrlLevel,
  UrlMatcher,
  UrlMatcherFactory,
} from './url-matcher-factory.ts';
import {
  getReplace,
  getSquashPolicy,
  paramValidates,
  paramValue,
} from '@repo/router-url/url-matcher';
import type { CompiledParam, ParamType } from '@repo/router-url/url-matcher';

/** Where a param is declared: core's `DefType`. */
export type ParamLocation = 'path' | 'search' | 'config';

/** A param type, plus the transition flags core's `ParamType` carries. */
export interface StateParamType extends ParamType {
  readonly inherit?: boolean;
  readonly dynamic?: boolean;
}

interface Declaration {
  value?: unknown;
  type?: string | StateParamType;
  array?: unknown;
  dynamic?: boolean | null;
  inherit?: boolean | null;
  replace?: unknown;
  squash?: unknown;
}

const LONGHAND_KEYS = ['value', 'type', 'squash', 'array', 'dynamic'];

// Core's unwrapShorthand: an object without a longhand key is a default value.
const unwrapShorthand = (config: unknown): Declaration =>
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's shorthand is any value
  typeof config === 'object' &&
  config !== null &&
  LONGHAND_KEYS.some((key) => Object.hasOwn(config, key))
    ? config
    : { value: config };

export const isString = (value: unknown): value is string =>
  typeof value === 'string';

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

const paramType = (
  factory: UrlMatcherFactory,
  id: string,
  declared: string | StateParamType,
): StateParamType => {
  if (declared instanceof Object) return declared;

  const type = factory.type(declared);

  if (!type) throw new Error(`Unknown type '${declared}' for '${id}'`);

  return type;
};

const ROOT_PARAMS: RawParams = {
  '#': { value: null, type: 'hash', dynamic: true },
};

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
    declaration: Declaration,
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

// A config param, typed `any` unless declared: core's DefType.CONFIG.
const configParam = (
  factory: UrlMatcherFactory,
  id: string,
  config: Declaration,
): CompiledParam => {
  const array = config.array ?? id.endsWith('[]');

  if (array) throw unsupported(id, 'Array parameters');

  if (config.replace !== undefined) throw unsupported(id, "'replace' configs");

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core injects a function default; the runtime has no injector
  if (typeof config.value === 'function')
    throw unsupported(id, 'Function (injected) defaults');

  const { type: declared = 'any' } = config;
  const type = paramType(factory, id, declared);

  const isOptional = config.value !== undefined;

  const squash = getSquashPolicy(
    config.squash,
    isOptional,
    factory.defaultSquashPolicy(),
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

const ownLevels = new WeakMap<StateObject, UrlLevel>();

const ownParams = (
  state: StateObject,
  factory: UrlMatcherFactory,
): readonly Param[] => {
  const { self } = state;

  // The tree's root declaration omits core's `#` param.
  const declared =
    self.params ?? (state.parent === null ? ROOT_PARAMS : undefined) ?? {};

  const ownUrl =
    state.parent === null ? '' : (self.url ?? '').replace(/^\^/, '');

  const level = factory._level(ownUrl, { params: declared });
  const matcher = level.compiled;

  ownLevels.set(state, level);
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

  for (const [id, raw] of Object.entries(declared)) {
    if (urlIds.has(id)) continue;
    const config = unwrapShorthand(raw);
    params.push(
      new Param(configParam(factory, id, config), 'config', config, self),
    );
  }

  return params;
};

/** Compiles the state's own params as it registers, so a bad config throws there, as core's state builder does. */
export const buildParams = (
  state: StateObject,
  factory: UrlMatcherFactory,
): void => {
  const params = ownParams(state, factory);

  state.params = Object.fromEntries(params.map((param) => [param.id, param]));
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

/**
 * As core's url builder: the state's own url matcher, appended to its
 * navigable parent's (the root's when none) unless the url starts with
 * `^`; null without a url. The state's params must be built first.
 */
export const stateUrlMatcher = (
  state: StateObject,
  factory: UrlMatcherFactory,
): UrlMatcher | null => {
  const { parent } = state;

  if (parent !== null && state.self.url == null) return null;

  // SAFETY: buildParams ran on the state first.
  const own = ownLevels.get(state)!;

  if (parent === null || state.self.url?.startsWith('^'))
    return factory._chain([own]);

  // SAFETY: the root has a url, and so does every navigable state.
  const base = (parent.navigable ?? state.path[0]).url!;

  return factory._chain([...base._levels, own]);
};
