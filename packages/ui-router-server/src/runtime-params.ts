/**
 * Core's state `Param`s for the modular runtime (#2636): the params a state
 * owns, their values, defaults and equality, which transitions compare to
 * build tree changes. Url params compile through `url-matcher` with its
 * default config; custom param types arrive with R3's `urlService.config`.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- param values are core's untyped (`any`) values */

import type { StateDeclaration, StateObject } from './runtime-state-tree.ts';
import type { RawParams } from './runtime-target-state.ts';
import {
  getReplace,
  getSquashPolicy,
  paramValidates,
  paramValue,
  resolveCompilerConfig,
  urlMatcherFactory,
} from './url-matcher.ts';
import type { CompiledParam, ParamType } from './url-matcher.ts';

/** Where a param is declared: core's `DefType`. */
export type ParamLocation = 'path' | 'search' | 'config';

/** A param type, plus the transition flags core's `ParamType` carries. */
export interface StateParamType extends ParamType {
  readonly inherit?: boolean;
  readonly dynamic?: boolean;
}

/** The state declaration fields params read. */
export interface ParamsDeclaration {
  /** Per param: a declaration object, or a shorthand default value. */
  params?: RawParams;
  /** The default `dynamic` for the state's params. */
  dynamic?: boolean | null;
  /** `false` makes the state's search params dynamic. */
  reloadOnSearch?: boolean;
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

const identity = (value: unknown) => value;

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

// oxlint-disable-next-line anti-slop/no-known-value-widening -- looked up by any declared type name
const TYPES: Readonly<Record<string, StateParamType>> = {
  ...resolveCompilerConfig().types,
  ...extraTypes,
};

const paramType = (
  id: string,
  declared: string | StateParamType,
): StateParamType => {
  if (declared instanceof Object) return declared;

  const type = TYPES[declared];

  if (!type) throw new Error(`Unknown type '${declared}' for '${id}'`);

  return type;
};

const ROOT_PARAMS: RawParams = {
  '#': { value: null, type: 'hash', dynamic: true },
};

/** A state's param: core's `Param`. */
export class Param {
  readonly id: string;
  readonly type: StateParamType;
  readonly location: ParamLocation;
  readonly isOptional: boolean;
  readonly dynamic: boolean;
  readonly inherit: boolean;
  readonly #compiled: CompiledParam;

  constructor(
    compiled: CompiledParam,
    location: ParamLocation,
    declaration: Declaration,
    owner: ParamsDeclaration,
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

  validates(value: unknown): boolean {
    return paramValidates(this.#compiled, value);
  }

  /** The type's equality; core's loose `==` when the type has none. */
  equals(left: unknown, right: unknown): boolean {
    // oxlint-disable-next-line eqeqeq -- core's default equals coerces null, undefined and ''
    return this.type.equals ? this.type.equals(left, right) : left == right;
  }

  isDefaultValue(value: unknown): boolean {
    return this.isOptional && this.equals(this.value(), value);
  }

  isSearch(): boolean {
    return this.location === 'search';
  }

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
const configParam = (id: string, config: Declaration): CompiledParam => {
  const array = config.array ?? id.endsWith('[]');

  if (array) throw unsupported(id, 'Array parameters');

  if (config.replace !== undefined) throw unsupported(id, "'replace' configs");

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core injects a function default; the runtime has no injector
  if (typeof config.value === 'function')
    throw unsupported(id, 'Function (injected) defaults');

  const { type: declared = 'any' } = config;
  const type = paramType(id, declared);

  const isOptional = config.value !== undefined;
  // TODO(R3): default to the router's urlService defaultSquashPolicy.
  const squash = getSquashPolicy(config.squash, isOptional, false);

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

// TODO(R3): compile through the router's urlService config, so its config.type() registrations apply.
const compiler = urlMatcherFactory({ types: extraTypes });

const owned = new WeakMap<StateObject, readonly Param[]>();

const ownParams = (state: StateObject): readonly Param[] => {
  // SAFETY: a declaration carries core's param fields beside the tree's.
  const self = state.self as StateDeclaration & ParamsDeclaration;

  // The tree's root declaration omits core's `#` param.
  const declared =
    self.params ?? (state.parent === null ? ROOT_PARAMS : undefined) ?? {};

  const ownUrl =
    state.parent === null ? '' : (self.url ?? '').replace(/^\^/, '');

  const matcher = compiler.compile(ownUrl, { params: declared });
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
    params.push(new Param(configParam(id, config), 'config', config, self));
  }

  return params;
};

/** Compiles the state's own params as it registers, so a bad config throws there, as core's state builder does. */
export const buildParams = (state: StateObject): void => {
  owned.set(state, ownParams(state));
};

/**
 * Core's `StateObject.parameters()`: the state's own params, after its
 * ancestors' when `inherit` (the default) is set. The state must have
 * registered through a router's registry, which builds them.
 */
export const parametersOf = (
  state: StateObject,
  { inherit = true }: { inherit?: boolean } = {},
): readonly Param[] => {
  // SAFETY: the router's registry runs buildParams on every state, the root included, before it is found.
  const own = owned.get(state)!;

  if (!inherit || !state.parent) return own;

  return [...parametersOf(state.parent), ...own];
};
