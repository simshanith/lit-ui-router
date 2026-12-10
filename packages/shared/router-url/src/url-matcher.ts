/** @module url-matcher */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- param values are core's untyped (`any`) values; this port keeps them unknown */
// Derived from @uirouter/core (MIT, Copyright (c) 2013-2015 The AngularUI Team, Karsten Sperling) — UrlMatcher/Param/ParamTypes, https://github.com/ui-router/core

/**
 * Standalone URL path matching: compiles ui-router URL patterns
 * (`/users/:id`, `/files/*rest`, `/order/{id:int}`, `/inbox?flag`) and
 * matches pathnames with ui-router's exact semantics — but with no router
 * instance and no `$injector` (static param defaults are applied directly,
 * where upstream routes them through a service locator).
 *
 * In scope: pattern parsing, path/search placeholders, inline regexps, the
 * built-in `string`/`path`/`query`/`int`/`bool`/`date` types and a
 * compiler's own `types` (custom or replacing a built-in), strict and
 * case-insensitive modes, static defaults and squash policies, search params'
 * `'auto'` array mode (array defaults, repeated query keys), `exec`, and
 * `format` (the inverse: params in, url out, with core's squash/encode
 * semantics). Out of scope (compile errors, never silent divergence):
 * array params (core's `array: true` mode, which a `name[]` id gets unless
 * its config sets `array`), `replace` configs, function (injected) defaults, and the
 * `json`/`hash`/`any` types unless `types` registers them — erroring beats compiling `{x:json}` into the
 * literal regexp /json/, which is what an unregistered name means to the
 * parser. Search params parse but never affect path matching; `exec`
 * reads them from the search values it is given, as core's does.
 *
 * The public surface names no `@uirouter/core` type, so a package that
 * inlines it ships declarations free of core. Its types restate core's
 * member signatures, each deliberate relaxation noted where it is declared;
 * a type test beside this source pins them to core's, so drift fails typecheck.
 */

/** Param values by name, as core's `RawParams` holds them: untyped. */
export interface RawParams {
  // oxlint-disable-next-line typescript/no-explicit-any, anti-slop/no-unsafe-dictionary-type -- core's RawParams values are `any`; unknown would narrow exec()'s public result
  [key: string]: any;
}

/**
 * The url options a router compiles every url with: the core-free half of
 * `@uirouter/core`'s url config. An option left undefined keeps core's
 * default: strict, case-sensitive, no squash.
 */
export interface UrlCompileConfig {
  /** Whether a trailing slash must match exactly (default true), as core's `UrlConfig.strictMode`. */
  strict?: boolean;
  /** Whether matching ignores case (default false), as core's `UrlConfig.caseInsensitive`. */
  caseInsensitive?: boolean;
  /** Squash policy for defaulted params that don't declare one (default false), as core's `UrlConfig.defaultSquashPolicy`. */
  defaultSquashPolicy?: boolean | string;
}

/**
 * The pieces of a ui-router ParamType that path matching and url formatting
 * exercise, with core's member signatures. Relaxation vs core: a plain
 * object suffices (core wants its ParamType class), `pattern` is required,
 * and `name` is carried here (the class holds it upstream). `encode` and
 * `equals`, when omitted, fall back to core's ParamType class defaults
 * (identity encode, loose equality).
 */
export interface ParamType {
  /** The type's name — a built-in (`int`, `bool`, …) or a custom one. */
  readonly name: string;
  /** The regexp a url value must match; required here, optional in core. */
  readonly pattern: RegExp;
  // Methods, as core's ParamTypeDefinition: bivariant, so a narrower callback is assignable.
  /** Whether a decoded value belongs to this type. */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's ParamTypeDefinition.is takes `any`
  is(val: any, key?: string): boolean;
  /** Turns url text into the param's value. */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's ParamTypeDefinition.decode returns `any`
  decode(val: string, key?: string): any;
  /** Whether the encoded value skips url encoding, as core's `raw`. */
  readonly raw?: boolean;
  /**
   * Relaxation vs core: may return null/undefined, which format() renders as an absent value (core's built-ins do the same at runtime).
   * A `string[]` for a path param formats dash-joined, with each element's dashes escaped and `raw` ignored, as core does.
   */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's ParamTypeDefinition.encode takes `any`
  encode?(val: any, key?: string): string | string[] | null | undefined;
  /** Relaxation vs core: optional here (core's class always carries one). */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's ParamTypeDefinition.equals takes `any`
  equals?(a: any, b: any): boolean;
}

// SAFETY: as core's makeDefaultType encode, which calls toString() on any non-nullish value.
const valToString = (val: unknown): string | null | undefined =>
  val === null || val === undefined
    ? val
    : (val as number | string | boolean).toString();

// Core's ParamType class defaults, for custom types that omit the members.
// SAFETY: core's default encode is identity; format() stringifies whatever it returns.
const typeEncode = (
  type: ParamType,
  val: unknown,
): string | string[] | null | undefined =>
  type.encode ? type.encode(val) : (val as string | null | undefined);

const typeEquals = (type: ParamType, a: unknown, b: unknown): boolean =>
  // core's default equals coerces (null/undefined/'' and string/number pairs compare loosely)
  type.equals ? type.equals(a, b) : a == b;

const isString = <T>(val: T): val is T & string => typeof val === 'string';

const isParamTypeObject = (
  declared: string | ParamType | undefined,
): declared is ParamType => typeof declared === 'object';

const isNumber = (val: unknown): val is number => typeof val === 'number';

const isBoolean = (val: unknown): val is boolean => typeof val === 'boolean';

const isFunction = (val: unknown): val is (...args: never[]) => void =>
  typeof val === 'function';

// shared-source-allow -- a read-only table: nothing writes it
const stringBase = {
  is: (val: unknown): boolean => isString(val),
  // Stringly, like core's makeDefaultType: format()/validates() normalize
  // non-string inputs (numbers, booleans) through decode, not just url text.
  decode: valToString,
  encode: valToString,
};

const decodeInt = (val: string) => parseInt(val, 10);

const dateCapture = /([0-9]{4})-(0[1-9]|1[0-2])-(0[1-9]|[1-2][0-9]|3[0-1])/;

const isDate = (val: unknown): val is Date =>
  val instanceof Date && !Number.isNaN(val.valueOf());

/**
 * The ui-router built-in types, minus json/hash/any (rejected at compile).
 * Frozen: every compiled matcher shares these singletons.
 */
// shared-source-allow -- read-only singletons; each inlined copy has its own, and no code compares them across copies
const builtinTypes = {
  string: Object.freeze({ ...stringBase, name: 'string', pattern: /.*/ }),
  path: Object.freeze({ ...stringBase, name: 'path', pattern: /[^/]*/ }),
  query: Object.freeze({ ...stringBase, name: 'query', pattern: /.*/ }),
  int: Object.freeze({
    name: 'int',
    pattern: /-?\d+/,
    // Only a number can strict-equal parseInt of its own string form.
    is: (val: unknown) => isNumber(val) && decodeInt(val.toString()) === val,
    decode: decodeInt,
    encode: valToString,
  }),
  bool: Object.freeze({
    name: 'bool',
    pattern: /0|1/,
    is: (val: unknown) => isBoolean(val),
    decode: (val: string) => decodeInt(val) !== 0,
    // Truthiness, as upstream ((val && 1) || 0) — undefined encodes to '0'.
    encode: (val: unknown) => (val ? '1' : '0'),
  }),
  date: Object.freeze({
    name: 'date',
    pattern: /[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[1-2][0-9]|3[0-1])/,
    is: isDate,
    decode: (val: string) => {
      const match = dateCapture.exec(val);

      return match ? new Date(+match[1], +match[2] - 1, +match[3]) : undefined;
    },
    encode: (val: unknown) =>
      isDate(val)
        ? [
            val.getFullYear(),
            `0${val.getMonth() + 1}`.slice(-2),
            `0${val.getDate()}`.slice(-2),
          ].join('-')
        : undefined,
    // Calendar-day equality, as upstream: throws on non-dates, core does too.
    equals: (l: Date, r: Date) =>
      (['getFullYear', 'getMonth', 'getDate'] as const).every(
        (fn) => l[fn]() === r[fn](),
      ),
  }),
} satisfies Record<string, ParamType>;

/** A name-keyed set of param types: the built-ins, plus a compiler's {@link UrlMatcherCompilerConfig.types}. */
export type ParamTypes = Readonly<Record<string, ParamType>>;

/** The type a name spells, from own keys only: never an Object.prototype member. */
const typeNamed = (types: ParamTypes, name: string): ParamType | undefined =>
  Object.hasOwn(types, name) ? types[name] : undefined;

// The positional default: 'query' for a search param, 'path' for a path param.
const defaultType = (types: ParamTypes, isSearch: boolean): ParamType =>
  types[isSearch ? 'query' : 'path'];

// Upstream registers these, but they only mean something with url building
// or search-value handling; rejected at compile (see the module docblock).
const isUnsupportedType = (name: string): boolean =>
  name === 'hash' || name === 'json' || name === 'any';

/**
 * A per-param configuration: core's ParamDeclaration members that matching
 * honors, plus `dynamic` and `inherit`, which only shape transitions and
 * matching ignores, so one declaration serves a client router too.
 * Relaxation vs core: `type` also accepts a plain-object
 * {@link ParamType}, and `value` must be static (functions are rejected).
 *
 * A string `squash` is regexp source, as in core: it is spliced into the
 * url regexp unescaped, so regexp metacharacters change what the route
 * matches, while `format` emits it verbatim.
 */
export interface ParamDeclaration {
  /** The default value; static only. */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's ParamDeclaration.value is `any`
  value?: any;
  /** How a defaulted value renders: `true` drops it, a string replaces it, `false` keeps it. */
  squash?: boolean | string;
  /** Whether a change to the param skips a state reload; matching ignores it. */
  dynamic?: boolean;
  /** Whether a transition inherits the param's current value; matching ignores it. */
  inherit?: boolean;
  /** Type for params not already typed inline (`{id:int}`) — a built-in name, a name registered in {@link UrlMatcherCompilerConfig.types | `config.types`}, or a {@link ParamType}. */
  type?: string | ParamType;
}

// Keys that mark a declaration as longhand (ui-router's isShorthand set);
// anything else — including objects — is treated as a shorthand default value.
// shared-source-allow -- a read-only list: nothing writes it
const declarationKeys = ['value', 'type', 'squash', 'array', 'dynamic'];

interface FullDeclaration extends ParamDeclaration {
  array?: boolean;
  replace?: Replace[];
  // Unvalidated input: core coerces a defined raw with !!.
  raw?: unknown;
}

const isLonghandDeclaration = (config: unknown): config is FullDeclaration =>
  config !== null &&
  typeof config === 'object' &&
  declarationKeys.some((key) => Object.hasOwn(config, key));

const unwrapShorthand = (config: unknown): FullDeclaration =>
  isLonghandDeclaration(config) ? config : { value: config };

const assertSupported = (types: ParamTypes, name: string): void => {
  if (isUnsupportedType(name) && !Object.hasOwn(types, name))
    throw new Error(
      `Param type '${name}' is not supported by the standalone matcher`,
    );
};

const resolveType = (
  types: ParamTypes,
  declared: string | ParamType | undefined,
  urlType: ParamType | null,
  isSearch: boolean,
  id: string,
): ParamType => {
  if (declared && urlType && urlType.name !== 'string')
    throw new Error(`Param '${id}' has two type configurations.`);

  if (isString(declared)) assertSupported(types, declared);

  const declaredNamed = isString(declared)
    ? typeNamed(types, declared)
    : undefined;

  if (urlType && declaredNamed) return declaredNamed;

  if (urlType) return urlType;

  if (!declared) return defaultType(types, isSearch);

  if (isParamTypeObject(declared)) return declared;

  if (!declaredNamed)
    throw new Error(
      `Unknown type '${declared}' for param '${id}'; known types: ${Object.keys(types).join(', ')}`,
    );

  return declaredNamed;
};

const withPattern = (base: ParamType, pattern: RegExp): ParamType =>
  // SAFETY: Object.create returns any; the prototype supplies every ParamType member but pattern.
  Object.create(base, {
    pattern: { value: pattern, enumerable: true },
  }) as ParamType;

// An inline '{name:...}' body: a known type name, or a raw regexp that
// inherits the positional default type (core's inherit, so a class instance keeps its methods).
const resolveInlineType = (
  types: ParamTypes,
  inline: string,
  isSearch: boolean,
  caseInsensitive: boolean,
): ParamType => {
  assertSupported(types, inline);

  return (
    typeNamed(types, inline) ??
    withPattern(
      defaultType(types, isSearch),
      new RegExp(inline, caseInsensitive ? 'i' : undefined),
    )
  );
};

/**
 * false, true, or the placeholder string: the param's url squash policy.
 *
 * @internal
 */
export const getSquashPolicy = (
  declared: unknown,
  isOptional: boolean,
  defaultPolicy: boolean | string,
): boolean | string => {
  if (!isOptional || declared === false) return false;

  if (declared === undefined || declared === null) return defaultPolicy;

  if (declared === true || isString(declared)) return declared;
  throw new Error(
    `Invalid squash policy: '${JSON.stringify(declared)}'. Valid policies: false, true, or arbitrary string`,
  );
};

/** An input rewrite applied before typing (absent/empty/squash handling). */
export interface Replace {
  /** The raw input value to rewrite. */
  from: unknown;
  /** What it becomes (`undefined` triggers the param's default). */
  to: unknown;
}

/**
 * Empty/absent matches map to undefined for optional params (triggering the
 * default), '' otherwise; a string squash placeholder also means "absent".
 *
 * @internal
 */
export const getReplace = (
  isOptional: boolean,
  squash: boolean | string,
): Replace[] => {
  const fromSquash: Replace[] = isString(squash)
    ? [{ from: squash, to: undefined }]
    : [];

  const defaults: Replace[] = [
    { from: '', to: isOptional ? undefined : '' },
    { from: null, to: isOptional ? undefined : '' },
  ].filter((item) => !fromSquash.some((r) => r.from === item.from));

  return [...defaults, ...fromSquash];
};

/** A compiled parameter: inert data for one placeholder of a pattern. */
export interface CompiledParam {
  /** The placeholder's name, as written in the pattern. */
  readonly id: string;
  /** The {@link ParamType} that decodes, encodes and validates its values. */
  readonly type: ParamType;
  /** Whether format writes the value unencoded: the declaration's `raw`, else the type's (core's Param.raw); absent reads the type's. */
  readonly raw?: boolean;
  /** Whether the placeholder came from the pattern's search part (`?flag`). */
  readonly isSearch: boolean;
  /** Whether the param may be absent — it has a static default, or it is a search param. */
  readonly isOptional: boolean;
  /** The url squash policy: false, true, or the placeholder string. */
  readonly squash: boolean | string;
  /** Input rewrites applied before typing (see {@link Replace}). */
  readonly replace: readonly Replace[];
  /** The static default value, applied directly (see the module docblock). */
  readonly defaultValue: unknown;
}

// Core's ParamType.$normalize: a value the type accepts as-is, else its decoding.
const scalarNormalize = (type: ParamType, val: unknown): unknown =>
  // SAFETY: as core's Param, a value the type rejects goes to decode as-is.
  type.is(val) ? val : type.decode(val as string);

// Array wrappers carry their own $normalize under a registry symbol, so every inlined copy reads it.
const ARRAY_NORMALIZE = Symbol.for('@repo/router-url/array-normalize');

/** An 'auto' array wrapper: a ParamType plus its per-element normalize, off the public shape. */
interface ArrayParamType extends ParamType {
  readonly [ARRAY_NORMALIZE]: (val: unknown) => unknown;
}

const normalize = (type: ParamType, val: unknown): unknown => {
  // SAFETY: only autoArrayType's wrappers set the key; any other type reads undefined.
  const arrayNormalize = (type as Partial<ArrayParamType>)[ARRAY_NORMALIZE];

  return arrayNormalize ? arrayNormalize(val) : scalarNormalize(type, val);
};

const arrayWrap = (val: unknown): unknown[] =>
  Array.isArray(val) ? val : val === undefined ? [] : [val];

// 'auto' mode: no values read as absent, one as a scalar, several as an array.
const autoUnwrap = (vals: unknown[]): unknown =>
  vals.length > 1 ? vals : vals[0];

// Core's arrayHandler: an empty array passes through, anything else maps per element.
const eachValue =
  (fn: (val: unknown) => unknown) =>
  (val: unknown): unknown =>
    Array.isArray(val) && val.length === 0
      ? val
      : autoUnwrap(arrayWrap(val).map(fn));

/** A search param's type in core's 'auto' array mode (core's ArrayType). */
const autoArrayType = (type: ParamType): ParamType => {
  // SAFETY: a router's types may carry core's transition flags; the matcher never reads them.
  const { inherit, dynamic } = type as { inherit?: boolean; dynamic?: boolean };

  return Object.freeze<ArrayParamType>({
    // Core's ArrayType keeps the flags for the router's params.
    ...{ inherit, dynamic },
    name: type.name,
    pattern: type.pattern,
    raw: type.raw,
    is: (val: unknown) => arrayWrap(val).every((item) => type.is(item)),
    // SAFETY: core's wrapper hands each element to the scalar decode as-is.
    decode: eachValue((val) => type.decode(val as string)),
    // SAFETY: core's encode returns the scalar encodings, unwrapped.
    encode: eachValue((val) => typeEncode(type, val)) as ParamType['encode'],
    equals: (a: unknown, b: unknown) => {
      const left = arrayWrap(a);
      const right = arrayWrap(b);

      return (
        left.length === right.length &&
        left.every((item, index) => typeEquals(type, item, right[index]))
      );
    },
    [ARRAY_NORMALIZE]: eachValue((val) => scalarNormalize(type, val)),
  });
};

/**
 * Compiles one param of `pattern` from its declaration in `config.params`.
 *
 * @internal
 */
export const compileParam = (
  id: string,
  urlType: ParamType | null,
  isSearch: boolean,
  config: ResolvedConfig,
  pattern: string,
): CompiledParam => {
  const declared = unwrapShorthand(config.params[id]);
  const where = `param '${id}' in pattern '${pattern}'`;

  // As core's getArrayMode: an own `array` key outranks the `[]` suffix.
  const arrayMode = Object.hasOwn(declared, 'array')
    ? declared.array
    : id.endsWith('[]') || (isSearch && 'auto');

  if (arrayMode === 'auto' ? !isSearch : arrayMode)
    throw new Error(
      `Array parameters are not supported by the standalone matcher (${where})`,
    );

  if (Object.hasOwn(declared, 'replace'))
    throw new Error(
      `'replace' is not supported by the standalone matcher (${where})`,
    );

  if (isFunction(declared.value))
    throw new Error(
      `Function (injected) defaults are not supported by the standalone matcher (${where}); use a static value`,
    );

  const isOptional = declared.value !== undefined || isSearch;

  const squash = getSquashPolicy(
    declared.squash,
    isOptional,
    config.defaultSquashPolicy,
  );

  const scalarType = resolveType(
    config.types,
    declared.type,
    urlType,
    isSearch,
    id,
  );

  const type = arrayMode === 'auto' ? autoArrayType(scalarType) : scalarType;

  const param = Object.freeze<CompiledParam>({
    id,
    type,
    raw: declared.raw === undefined ? !!scalarType.raw : !!declared.raw,
    isSearch,
    isOptional,
    squash,
    replace: Object.freeze(getReplace(isOptional, squash)),
    defaultValue: declared.value,
  });

  return param;
};

/**
 * The typed value for a decoded input, or the static default when absent (core's Param.value).
 *
 * @internal
 */
export const paramValue = (param: CompiledParam, input: unknown): unknown => {
  for (const { from, to } of param.replace) {
    if (from === input) {
      input = to;
      break;
    }
  }

  if (input === undefined) {
    // Static value, applied directly: upstream invokes even non-function
    // defaults through services.$injector and throws when none exists.
    const value = param.defaultValue;

    if (value !== null && value !== undefined && !param.type.is(value))
      throw new Error(
        `Default value (${JSON.stringify(value)}) for parameter '${param.id}' is not an instance of ParamType (${param.type.name})`,
      );

    return value;
  }

  return normalize(param.type, input);
};

/** True when the typed value equals the param's default (core's Param.isDefaultValue). */
const paramIsDefault = (param: CompiledParam, input: unknown): boolean => {
  if (!param.isOptional) return false;

  return typeEquals(param.type, paramValue(param, undefined), input);
};

/**
 * Whether a typed value can appear in a built url (core's Param.validates).
 *
 * @internal
 */
export const paramValidates = (
  param: CompiledParam,
  input: unknown,
): boolean => {
  // No value, but the param is optional.
  if ((input === undefined || input === null) && param.isOptional) return true;

  const normalized = normalize(param.type, input);

  if (!param.type.is(normalized)) return false;
  // Of the right type, but its encoded form escapes the type's pattern.
  const encoded = typeEncode(param.type, normalized);

  return !(isString(encoded) && !param.type.pattern.exec(encoded));
};

/** Escapes a static segment; with a param, appends its capture group per squash policy. */
const quoteRegExp = (segment: string, param?: CompiledParam): string => {
  let result = segment.replace(/[\\[\]^$*+?.()|{}]/g, '\\$&');

  if (!param) return result;
  let surround: [string, string];

  switch (param.squash) {
    case false:
      surround = ['(', param.isOptional ? ')?' : ')'];
      break;
    case true:
      result = result.replace(/\/$/, '');
      surround = ['(?:/(', ')|/)?'];
      break;
    default:
      surround = [`(${param.squash}|`, ')?'];
      break;
  }

  return result + surround[0] + param.type.pattern.source + surround[1];
};

/** Per-pattern options for a compiler's `compile` (see {@link urlMatcherFactory}). */
export interface UrlMatcherCompileOptions<M = undefined> extends Pick<
  UrlCompileConfig,
  'strict' | 'caseInsensitive'
> {
  /** Relaxation vs core: `state.params` flattened to `params` (no StateDeclaration here) — a {@link ParamDeclaration} or a shorthand static default per name. */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- published; a shorthand default is any value, as core's state.params
  params?: Record<string, unknown>;
  /** Passenger field: rides the compiled matcher as {@link CompiledMatcher.meta}, untouched by compilation. */
  meta?: M;
}

/**
 * Compiler-wide defaults for {@link urlMatcherFactory}, shared by every
 * pattern it compiles: the router-wide {@link UrlCompileConfig} options plus
 * `decodeParams`, which core keeps off its public setters.
 */
export interface UrlMatcherCompilerConfig extends UrlCompileConfig {
  /** Whether {@link exec} percent-decodes captured values (default true), as core's `UrlMatcherCompileConfig.decodeParams`. */
  decodeParams?: boolean;
  /**
   * Param types by name, beside the built-ins: a custom type for `{id:name}`
   * and `type: 'name'`, or a built-in name to replace that type, as core's
   * `urlService.config.type()` registers one and a client router may patch
   * one. Replacing `path` or `query` changes every untyped param in that
   * position and every inline regexp's base type. Each type's `name` must be
   * its key. Register the same types on the client router.
   *
   * @example
   * ```ts
   * // @uirouter/angularjs's path type: '/' as ~2F, '~' as ~~. Pass the config
   * // to urlMatcherFactory from the url-matcher entry you import.
   * export const config = {
   *   types: {
   *     path: {
   *       name: 'path',
   *       pattern: new RegExp('[^/]*'),
   *       is: (value: unknown) => typeof value === 'string',
   *       encode: (value: unknown) =>
   *         String(value).replace(/~|\//g, (m) => (m === '~' ? '~~' : '~2F')),
   *       decode: (value: string) =>
   *         value.replace(/~~|~2F/g, (m) => (m === '~~' ? '~' : '/')),
   *     },
   *   },
   * };
   * ```
   */
  types?: ParamTypes;
}

/**
 * A compiler config with its defaults applied, plus one pattern's params.
 *
 * @internal
 */
export interface ResolvedConfig extends Required<UrlMatcherCompilerConfig> {
  /** The pattern's param declarations. */
  params: NonNullable<UrlMatcherCompileOptions['params']>;
}

/**
 * A compiled url pattern: inert data produced by {@link urlMatcherFactory}'s
 * `compile` and consumed by {@link exec}, {@link format}, and {@link compare}.
 * Frozen — treat as immutable: {@link compare} memoizes per object identity,
 * and the functions/regexps inside make it not structuredClone-able.
 * Two data channels: compile's `options.meta` rides compile-time data on
 * the matcher, and a consumer-owned identity-keyed WeakMap (frozen keys
 * are fine) covers external or mutable association.
 */
export interface CompiledMatcher<M = undefined> {
  /** The pattern that was compiled. */
  readonly pattern: string;
  /** The whole-path regexp the pattern compiled to. */
  readonly regexp: RegExp;
  /** The raw static segments between path params (length: path params + 1). */
  readonly segments: readonly string[];
  /** The path placeholders, in pattern order — what {@link exec} reads out of the regexp captures. */
  readonly pathParams: readonly CompiledParam[];
  /** The search placeholders; they never affect path matching, and {@link exec} reads them from its search values. */
  readonly searchParams: readonly CompiledParam[];
  /** Whether {@link exec} percent-decodes captured values (the factory's decodeParams). */
  readonly decodeParams: boolean;
  /** Compile-time data riding the matcher (e.g. a build-time route id); the reference is frozen in, the object stays consumer-owned. */
  readonly meta: M;
}

const nameValidator = /^\w+([-.]+\w+)*(?:\[\])?$/;

const compileMatcher = <M>(
  pattern: string,
  config: ResolvedConfig,
  meta: M,
): CompiledMatcher<M> => {
  // Placeholder syntax (regexps identical to @uirouter/core): ':name',
  // '*name' (catch-all), '{name}', '{name:regexp-or-type}' with balanced or
  // escaped inner braces; search params additionally allow '.' and '-' in
  // names. The (?=(\s*))\4 backreference makes the regexp-body atom atomic.
  const placeholder =
    /([:*])([\w[\]]+)|\{([\w[\]]+)(?::(?=(\s*))\4((?:[^{}\\]|\\.|\{(?:[^{}\\]|\\.)*\})+))?\}/g;

  const searchPlaceholder =
    /([:]?)([\w[\].-]+)|\{([\w[\].-]+)(?::(?=(\s*))\4((?:[^{}\\]|\\.|\{(?:[^{}\\]|\\.)*\})+))?\}/g;

  const params: CompiledParam[] = [];
  const compiled: string[] = [];
  const segments: string[] = [];

  const paramFromMatch = (
    m: RegExpExecArray,
    isSearch: boolean,
  ): CompiledParam => {
    const id = m[2] || m[3];

    // Inline regexp or type name from '{name:...}'; '*name' matches everything.
    const inline = isSearch
      ? m[5]
      : m[5] || (m[1] === '*' ? '[\\s\\S]*' : null);

    if (!nameValidator.test(id))
      throw new Error(`Invalid parameter name '${id}' in pattern '${pattern}'`);

    if (params.some((p) => p.id === id))
      throw new Error(
        `Duplicate parameter name '${id}' in pattern '${pattern}'`,
      );

    const urlType = inline
      ? resolveInlineType(
          config.types,
          inline,
          isSearch,
          config.caseInsensitive,
        )
      : null;

    return compileParam(id, urlType, isSearch, config, pattern);
  };

  // Split the path part into static segments separated by param placeholders.
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = placeholder.exec(pattern)) !== null) {
    const segment = pattern.substring(last, match.index);

    if (segment.includes('?')) break; // we're into the search part
    const param = paramFromMatch(match, false);
    params.push(param);
    compiled.push(quoteRegExp(segment, param));
    segments.push(segment);
    last = placeholder.lastIndex;
  }

  let segment = pattern.substring(last);

  // Search params live after '?'; they parse (and must be valid) but never
  // affect whether a path matches.
  const searchIndex = segment.indexOf('?');

  if (searchIndex >= 0) {
    const search = segment.substring(searchIndex + 1);
    segment = segment.substring(0, searchIndex);

    while ((match = searchPlaceholder.exec(search)) !== null) {
      params.push(paramFromMatch(match, true));
    }
  }

  compiled.push(quoteRegExp(segment));
  segments.push(segment);

  return Object.freeze({
    pattern,
    regexp: new RegExp(
      `^${compiled.join('')}${config.strict ? '' : '/?'}$`,
      config.caseInsensitive ? 'i' : undefined,
    ),
    segments: Object.freeze(segments),
    pathParams: Object.freeze(params.filter((param) => !param.isSearch)),
    searchParams: Object.freeze(params.filter((param) => param.isSearch)),
    decodeParams: config.decodeParams,
    meta,
  });
};

/**
 * The pieces of a compiled pattern that sorting and url building read.
 *
 * @internal
 */
export type MatcherParts = Pick<
  CompiledMatcher<unknown>,
  'segments' | 'pathParams' | 'searchParams'
>;

// Core's sort weights: slash → 1, static text → 2, param → 3; search
// params carry no weight. Memoized as in core; the WeakMap keeps the
// cache off the matcher's inert data.
// shared-source-allow -- a cache keyed by matcher identity: a split copy only recomputes
const weightsCache = new WeakMap<MatcherParts, number[]>();

const segmentWeights = (matcher: MatcherParts): number[] => {
  const cached = weightsCache.get(matcher);

  if (cached) return cached;
  const weights: number[] = [];
  matcher.segments.forEach((segment, index) => {
    for (const piece of segment.split(/(\/)/)) {
      if (piece === '') continue;
      weights.push(piece === '/' ? 1 : 2);
    }

    if (matcher.pathParams[index]) weights.push(3);
  });
  weightsCache.set(matcher, weights);

  return weights;
};

/**
 * Sorts two compiled matchers by static specificity, as core's
 * UrlMatcher.compare: path tokens compared position-by-position, slash
 * before static text before a param. Negative means `a` is more specific
 * than `b`. Single-matcher only: matchers here never `append`.
 */
export function compare(
  a: CompiledMatcher<unknown>,
  b: CompiledMatcher<unknown>,
): number {
  return compareParts(a, b);
}

/**
 * {@link compare} over any {@link MatcherParts}.
 *
 * @internal
 */
export function compareParts(a: MatcherParts, b: MatcherParts): number {
  const weightsA = segmentWeights(a);
  const weightsB = segmentWeights(b);
  const length = Math.max(weightsA.length, weightsB.length);

  for (let i = 0; i < length; i++) {
    const cmp = (weightsA[i] ?? 0) - (weightsB[i] ?? 0);

    if (cmp !== 0) return cmp;
  }

  return 0;
}

/**
 * Tests a url against a compiled matcher, as core's `UrlMatcher.exec`.
 *
 * Returns the parameter values when the path matches the pattern, or null
 * when it does not. Each search param reads its value from `search`, keyed
 * by its id (a repeated query key as an array), and falls back to its
 * static default (undefined when none is declared). A non-empty `hash`
 * appears as `values['#']`.
 *
 * @param matcher - the compiled pattern
 * @param path - the url's path, without its query or fragment
 * @param search - the query's values by key, not yet percent-decoded, read by
 *   own key: an inherited key (a prototype getter included) or one only a
 *   Proxy's `get` trap answers reads as absent, unlike core
 * @param hash - the fragment, without its `#`
 */
export function exec(
  matcher: CompiledMatcher<unknown>,
  path: string,
  search: RawParams = {},
  hash?: string,
): RawParams | null {
  const match = matcher.regexp.exec(path);

  if (!match) return null;

  // A custom inline regexp with its own capture group would misalign values.
  if (match.length - 1 !== matcher.pathParams.length)
    throw new Error(`Unbalanced capture group in route '${matcher.pattern}'`);

  return decodeCaptures(matcher, match.slice(1), search, hash);
}

// Core's _getDecodedParamValue: replaced, percent-decoded per element, typed, then defaulted.
const decodeValue = (
  decodeParams: boolean,
  param: CompiledParam,
  input: unknown,
): unknown => {
  let value = input;

  for (const { from, to } of param.replace) {
    if (from === value) value = to;
  }

  if (value !== undefined) {
    // SAFETY: as core, a defined value is the url's string, or an array of them for a repeated key.
    const decode = (each: unknown) => decodeURIComponent(each as string);

    if (decodeParams && !param.type.raw)
      value = Array.isArray(value) ? value.map(decode) : decode(value);

    // SAFETY: as above.
    value = param.type.decode(value as string);
  }

  return paramValue(param, value);
};

/**
 * {@link exec}'s values from the captured path strings, in path-param order,
 * then the search params' from `search`: each replaced, percent-decoded,
 * typed and defaulted.
 *
 * @internal
 */
export function decodeCaptures(
  matcher: MatcherParts & Pick<CompiledMatcher<unknown>, 'decodeParams'>,
  captures: readonly (string | undefined)[],
  search: RawParams = {},
  hash?: string,
): RawParams {
  const values: RawParams = {};
  matcher.pathParams.forEach((param, index) => {
    values[param.id] = decodeValue(
      matcher.decodeParams,
      param,
      captures[index],
    );
  });

  for (const param of matcher.searchParams) {
    // Own keys only: an absent key must not read Object.prototype.
    const value: unknown = Object.hasOwn(search, param.id)
      ? search[param.id]
      : undefined;

    values[param.id] = decodeValue(matcher.decodeParams, param, value);
  }

  if (hash) values['#'] = hash;

  return values;
}

/**
 * Builds a url from a compiled matcher by substituting parameter values —
 * the inverse of {@link exec}, mirroring core's UrlMatcher.format for the
 * supported subset (no parent-matcher composition: matchers here never
 * append). Default values honor the squash policy, search params render
 * as a query string, and `values['#']` appends a hash fragment.
 *
 * Returns null when any value fails its param's validation.
 */
export function format(
  matcher: CompiledMatcher<unknown>,
  values: RawParams = {},
): string | null {
  const parts = formatParts(matcher, values);

  return parts === null ? null : parts.path + parts.query + parts.fragment;
}

/**
 * A built url's pieces, as {@link formatParts} returns them.
 *
 * @internal
 */
export interface FormattedParts {
  /** The path. */
  readonly path: string;
  /** The query string with its `?`, or empty. */
  readonly query: string;
  /** The fragment with its `#`, or empty. */
  readonly fragment: string;
  /** Each path param's encoded value, in path-param order. */
  readonly encodedPath: readonly unknown[];
}

/**
 * {@link format} over any {@link MatcherParts}, its pieces kept apart.
 *
 * @internal
 */
export function formatParts(
  matcher: MatcherParts,
  values: RawParams = {},
): FormattedParts | null {
  const details = (param: CompiledParam) => {
    const value = paramValue(param, values[param.id]);
    const isValid = paramValidates(param, value);
    const isDefaultValue = paramIsDefault(param, value);
    // Squashing only ever applies to a param sitting at its default.
    const squash = isDefaultValue ? param.squash : false;
    const encoded = typeEncode(param.type, value);

    return { param, isValid, isDefaultValue, squash, encoded };
  };

  const path = matcher.pathParams.map(details);
  const search = matcher.searchParams.map(details);

  if ([...path, ...search].some((d) => !d.isValid)) return null;

  let result = '';
  matcher.segments.forEach((segment, index) => {
    result += segment;
    const detail = path[index];

    if (!detail) return; // the final segment has no param after it
    const { squash, encoded, param } = detail;

    if (squash === true) {
      if (result.endsWith('/')) result = result.slice(0, -1);

      return;
    }

    if (isString(squash)) {
      result += squash;

      return;
    }

    if (encoded === null || encoded === undefined) return;

    // As core's encodeDashes: each value encoded, its dashes escaped, joined by dashes.
    if (Array.isArray(encoded)) {
      result += encoded
        .map((each) => encodeURIComponent(each).replace(/-/g, '%5C%2D'))
        .join('-');

      return;
    }

    result +=
      (param.raw ?? param.type.raw) ? encoded : encodeURIComponent(encoded);
  });

  const query = search
    .map(({ param, squash, encoded, isDefaultValue }) => {
      if (
        encoded === null ||
        encoded === undefined ||
        (isDefaultValue && squash !== false)
      )
        return null;
      const vals = Array.isArray(encoded) ? encoded : [encoded];

      if (vals.length === 0) return null;

      return vals
        .map(
          (val) =>
            `${param.id}=${(param.raw ?? param.type.raw) ? val : encodeURIComponent(val)}`,
        )
        .join('&');
    })
    .filter((pair) => pair !== null)
    .join('&');

  return {
    path: result,
    query: query ? `?${query}` : '',
    fragment: values['#'] ? `#${String(values['#'])}` : '',
    encodedPath: path.map(({ encoded }) => encoded),
  };
}

/**
 * A compiler config with core's defaults applied, its squash policy checked.
 *
 * @internal
 */
export function resolveCompilerConfig(
  config: UrlMatcherCompilerConfig = {},
): Required<UrlMatcherCompilerConfig> {
  const {
    strict = true,
    caseInsensitive = false,
    decodeParams = true,
    defaultSquashPolicy = false,
  } = config;

  for (const [name, type] of Object.entries(config.types ?? {})) {
    if (type.name !== name)
      throw new Error(
        `Param type '${name}' is registered with name '${type.name}'; a type's name must be its key`,
      );
  }

  const types = { ...builtinTypes, ...config.types };

  // Same validation and message as ui-router's UrlConfig.defaultSquashPolicy().
  if (
    defaultSquashPolicy !== true &&
    defaultSquashPolicy !== false &&
    !isString(defaultSquashPolicy)
  )
    throw new Error(
      `Invalid squash policy: ${String(defaultSquashPolicy)}. Valid policies: false, true, arbitrary-string`,
    );

  return { strict, caseInsensitive, decodeParams, defaultSquashPolicy, types };
}

/**
 * Creates a matcher compiler — named for core's UrlMatcherFactory, whose
 * defaults it keeps: strict trailing-slash matching, case-sensitive,
 * percent-decoding on, and a default squash policy of false.
 */
export function urlMatcherFactory(config: UrlMatcherCompilerConfig = {}): {
  /** Compiles one pattern into a {@link CompiledMatcher}, with per-pattern {@link UrlMatcherCompileOptions}. */
  compile: <M = undefined>(
    pattern: string,
    options?: UrlMatcherCompileOptions<M>,
  ) => CompiledMatcher<M>;
} {
  const { strict, caseInsensitive, decodeParams, defaultSquashPolicy, types } =
    resolveCompilerConfig(config);

  // oxlint-disable-next-line anti-slop/no-known-value-widening -- published return shape; naming it would add a matcher export
  return {
    compile: <M = undefined>(
      pattern: string,
      options: UrlMatcherCompileOptions<M> = {},
    ) =>
      compileMatcher(
        pattern,
        {
          strict: options.strict ?? strict,
          caseInsensitive: options.caseInsensitive ?? caseInsensitive,
          decodeParams,
          defaultSquashPolicy,
          types,
          params: options.params ?? {},
        },
        // SAFETY: omitted meta is the declared default: `compile(p)` → M = undefined.
        options.meta as M,
      ),
  };
}
