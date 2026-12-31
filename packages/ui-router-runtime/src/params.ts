/**
 * Core's state `Param`s for the modular runtime (#2636): the params a state
 * owns, their values, defaults and equality, which transitions compare to
 * build tree changes. Headless states build config params only;
 * `urlRulesPlugin` installs url compilation to add path and search params.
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
  isString,
  paramValidates,
  paramValue,
  typeEquals,
  unwrapShorthand,
  valToString,
} from '@repo/router-url/compiled-param';
import type {
  CompiledParam,
  ParamType,
  RawParamDeclaration as ParamDeclaration,
} from '@repo/router-url/compiled-param';

// Core's full message, except in dist/ (production), which throws a short code: see the README's error codes.
const DEV = import.meta.env?.DEV !== false;

export { isString, unwrapShorthand };

export type { ParamDeclaration };

/** Where a param is declared: core's `DefType`. */
export type ParamLocation = 'path' | 'search' | 'config';

/** A param type, plus the transition flags core's `ParamType` carries. */
export interface StateParamType extends ParamType {
  /** Whether a relative transition inherits the current value of a param of this type; true when left out. A param's own `inherit` wins. */
  readonly inherit?: boolean;
  /** Whether a change to a param of this type retains the state instead of reloading it. A param's own `dynamic` wins, then its state's. */
  readonly dynamic?: boolean;
}

const { hasOwn } = Object;

const identity = (value: unknown): unknown => value;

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

  for (const key in one) {
    if (!deepEquals(one[key], two[key])) return false;
    keys.add(key);
  }

  for (const key in two) if (!keys.has(key)) return false;

  return true;
};

// oxlint-disable-next-line anti-slop/no-object-parameters -- as above
const equalObjects = (left: object, right: object): boolean => {
  if (Array.isArray(left))
    return (
      Array.isArray(right) &&
      left.length === right.length &&
      // Indexed, not every(): core compares holes as undefined.
      Array.from(left).every((each, index) => deepEquals(each, right[index]))
    );

  if (Array.isArray(right)) return false;

  if (left instanceof Date)
    return right instanceof Date && left.getTime() === right.getTime();

  if (right instanceof Date) return false;

  if (left instanceof RegExp)
    return right instanceof RegExp && String(left) === String(right);

  if (right instanceof RegExp) return false;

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
  hasOwn(extraTypes, name)
    ? // SAFETY: hasOwn narrowed name to an own key of extraTypes.
      extraTypes[name as keyof typeof extraTypes]
    : undefined;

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
  /** The url squash policy: false, true, or the placeholder string. */
  readonly squash: boolean | string;
  /** @internal What the param reads by, on a router with `./compat`. */
  declare readonly _compiled?: CompiledParam;
  readonly #compiled: CompiledParam;

  constructor(
    compiled: CompiledParam,
    location: ParamLocation,
    declaration: ParamDeclaration,
    owner: StateDeclaration,
  ) {
    this.id = compiled.id;
    this.#compiled = this._complete(compiled, declaration);
    this.type = compiled.type;
    this.location = location;
    this.isOptional = compiled.isOptional;
    this.squash = compiled.squash;

    // The declaration's own key, even undefined, replaces the owner's default.
    const dynamic = hasOwn(declaration, 'dynamic')
      ? declaration.dynamic
      : owner.dynamic ||
        (owner.reloadOnSearch === false && location === 'search') ||
        owner.dynamic;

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

  /** @internal Refuses what the shared compiler takes from no declaration; `./compat` replaces it with support for both. */
  _complete(
    compiled: CompiledParam,
    { replace, value }: ParamDeclaration,
  ): CompiledParam {
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core injects a function default; the runtime has no injector
    if (replace !== undefined || typeof value === 'function')
      throw new Error(
        DEV
          ? `Function defaults and 'replace' configs need ui-router-runtime/compat (param '${this.id}')`
          : `UIR19 ${this.id}`,
      );

    return compiled;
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
    return typeEquals(this.type, left, right);
  }

  /** Whether a value equals the default of an optional param. */
  isDefaultValue(value: unknown): boolean {
    return this.isOptional && this.equals(this.value(), value);
  }

  /** Whether the param lives in the url search. */
  isSearch(): boolean {
    return this.location === 'search';
  }
}

/** @internal A config param, typed `any` unless declared: core's DefType.CONFIG. */
export const configParam = (
  lookupType: (name: string) => StateParamType | undefined,
  defaultSquashPolicy: boolean | string,
  id: string,
  config: ParamDeclaration,
): CompiledParam => {
  const { type: declared = 'any' } = config;

  const type: StateParamType | undefined = isString(declared)
    ? lookupType(declared)
    : declared;

  if (!type) {
    // SAFETY: only a name can lack a type.
    const name = declared as string;

    throw new Error(
      DEV ? `Unknown type '${name}' for '${id}'` : `UIR21 ${name} ${id}`,
    );
  }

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

  state.params = Object.fromEntries(
    Object.entries(declaredParamsOf(state)).map(([id, raw]) => {
      const config = unwrapShorthand(raw);

      // As core's getArrayMode: an own `array` key, even undefined, outranks the `[]` suffix.
      if (hasOwn(config, 'array') ? config.array : id.endsWith('[]'))
        throw new Error(
          DEV
            ? `Array parameters need the url rules plugin (param '${id}')`
            : `UIR18 ${id}`,
        );

      return [
        id,
        new Param(
          configParam(lookupHeadlessType, false, id, config),
          'config',
          config,
          self,
        ),
      ];
    }),
  );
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

  const { url } = state.self;

  // A url that is a matcher appends to its parent's, as a string without `^`.
  if (
    own ||
    !inherit ||
    !state.parent ||
    (isString(url) && url.startsWith('^'))
  )
    return own;

  return urlParameter(state.parent.navigable ?? state.path[0], id, inherit);
};

/**
 * Core's `StateObject.parameters()`: the state's own params, after its
 * ancestors' unless `inherit` is false; with `matchingKeys`, only params whose
 * id is a key on it. `ui-router-runtime/compat` puts the method back on `StateObject`.
 */
export const stateParameters = (
  state: StateObject,
  opts: { inherit?: boolean; matchingKeys?: object | null } = {},
): Param[] => {
  // As core's defaults(): an own `inherit: undefined` key overrides the default.
  const inherit = 'inherit' in opts ? opts.inherit : true;
  const { matchingKeys } = opts;
  const params = parametersOf(state, { inherit: Boolean(inherit) });

  return matchingKeys
    ? params.filter(({ id }) => hasOwn(matchingKeys, id))
    : [...params];
};

/**
 * Core's `StateObject.parameter()`: param `id` from the state's url (its
 * ancestors' url params included), then its own params, then, with
 * `inherit`, its parent's. `ui-router-runtime/compat` puts the method back
 * on `StateObject`.
 */
export const stateParameter = (
  state: StateObject,
  id: string,
  opts: { inherit?: boolean } = {},
): Param | undefined =>
  urlParameter(state, id, opts.inherit !== false) ??
  parametersOf(state, { inherit: false }).find((param) => param.id === id) ??
  (opts.inherit && state.parent ? stateParameter(state.parent, id) : undefined);
