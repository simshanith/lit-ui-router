/**
 * Format-only URL pattern compiler and formatter shared by `url-matcher` and
 * `ui-router-runtime`'s location plugins (#2636): pattern parsing, built-in
 * param types, and `formatParts` / `formatPattern`, without pulling regexp
 * building, `exec`, `decodeCaptures`, or `compare` into a format-only bundle.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- param values are core's untyped (`any`) values; this port keeps them unknown */
// Derived from @uirouter/core (MIT, Copyright (c) 2013-2015 The AngularUI Team, Karsten Sperling) — UrlMatcher/Param/ParamTypes, https://github.com/ui-router/core

import {
  ARRAY_NORMALIZE,
  getReplace,
  getSquashPolicy,
  paramValidates,
  paramValue,
  scalarNormalize,
  typeEncode,
  typeEquals,
} from './compiled-param.ts';
import type {
  ArrayParamType,
  CompiledParam,
  ParamType,
  Replace,
} from './compiled-param.ts';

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

// SAFETY: as core's makeDefaultType encode, which calls toString() on any non-nullish value.
const valToString = (val: unknown): string | null | undefined =>
  val === null || val === undefined
    ? val
    : (val as number | string | boolean).toString();

/** @internal Type guard for strings. */
export const isString = <T>(val: T): val is T & string =>
  typeof val === 'string';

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

/** A name-keyed set of param types: the built-ins, plus a compiler's {@link UrlMatcherCompilerConfig.types}. */
export type ParamTypes = Readonly<Record<string, ParamType>>;

/**
 * The ui-router built-in types, minus json/hash/any (rejected at compile).
 * Frozen: every compiled matcher shares these singletons.
 *
 * @internal
 */
// shared-source-allow -- read-only singletons; each inlined copy has its own, and no code compares them across copies
export const builtinTypes: Readonly<
  Record<'string' | 'path' | 'query' | 'int' | 'bool' | 'date', ParamType>
> = {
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
};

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

/** Per-pattern options for a compiler's `compile`. */
export interface UrlMatcherCompileOptions<M = undefined> extends Pick<
  UrlCompileConfig,
  'strict' | 'caseInsensitive'
> {
  /** Relaxation vs core: `state.params` flattened to `params` (no StateDeclaration here) — a {@link ParamDeclaration} or a shorthand static default per name. */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- published; a shorthand default is any value, as core's state.params
  params?: Record<string, unknown>;
  /** Passenger field: rides the compiled matcher as `meta`, untouched by compilation. */
  meta?: M;
}

/**
 * Compiler-wide defaults for `urlMatcherFactory`, shared by every
 * pattern it compiles: the router-wide {@link UrlCompileConfig} options plus
 * `decodeParams`, which core keeps off its public setters.
 */
export interface UrlMatcherCompilerConfig extends UrlCompileConfig {
  /** Whether `exec` percent-decodes captured values (default true), as core's `UrlMatcherCompileConfig.decodeParams`. */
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

  return Object.freeze<CompiledParam>({
    id,
    type,
    raw: declared.raw === undefined ? !!scalarType.raw : !!declared.raw,
    isSearch,
    isOptional,
    squash,
    replace: Object.freeze(getReplace(isOptional, squash)),
    defaultValue: declared.value,
  });
};

/**
 * The pieces of a compiled pattern that sorting and url building read.
 *
 * @internal
 */
export interface MatcherParts {
  /** The raw static segments between path params (length: path params + 1). */
  readonly segments: readonly string[];
  /** The path placeholders, in pattern order. */
  readonly pathParams: readonly CompiledParam[];
  /** The search placeholders. */
  readonly searchParams: readonly CompiledParam[];
}

/**
 * A parsed url pattern without its compiled matching RegExp: enough to format
 * urls, validate params, and later compile a matching RegExp if needed.
 *
 * @internal
 */
export interface CompiledPattern<M = undefined> extends MatcherParts {
  /** The pattern that was compiled. */
  readonly pattern: string;
  /** Whether a trailing slash must match exactly. */
  readonly strict: boolean;
  /** Whether matching ignores case. */
  readonly caseInsensitive: boolean;
  /** Whether `exec` percent-decodes captured values. */
  readonly decodeParams: boolean;
  /** Compile-time data riding the pattern. */
  readonly meta: M;
}

const nameValidator = /^\w+([-.]+\w+)*(?:\[\])?$/;

/**
 * Parses a pattern into segments and compiled params without building a
 * matching RegExp.
 *
 * @internal
 */
export const compilePattern = <M>(
  pattern: string,
  config: ResolvedConfig,
  meta: M,
): CompiledPattern<M> => {
  // Placeholder syntax (regexps identical to @uirouter/core): ':name',
  // '*name' (catch-all), '{name}', '{name:regexp-or-type}' with balanced or
  // escaped inner braces; search params additionally allow '.' and '-' in
  // names. The (?=(\s*))\4 backreference makes the regexp-body atom atomic.
  const placeholder =
    /([:*])([\w[\]]+)|\{([\w[\]]+)(?::(?=(\s*))\4((?:[^{}\\]|\\.|\{(?:[^{}\\]|\\.)*\})+))?\}/g;

  const searchPlaceholder =
    /([:]?)([\w[\].-]+)|\{([\w[\].-]+)(?::(?=(\s*))\4((?:[^{}\\]|\\.|\{(?:[^{}\\]|\\.)*\})+))?\}/g;

  const params: CompiledParam[] = [];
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
    params.push(paramFromMatch(match, false));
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

  segments.push(segment);

  return Object.freeze({
    pattern,
    segments: Object.freeze(segments),
    pathParams: Object.freeze(params.filter((param) => !param.isSearch)),
    searchParams: Object.freeze(params.filter((param) => param.isSearch)),
    strict: config.strict,
    caseInsensitive: config.caseInsensitive,
    decodeParams: config.decodeParams,
    meta,
  });
};

/** True when the typed value equals the param's default (core's Param.isDefaultValue). */
const paramIsDefault = (param: CompiledParam, input: unknown): boolean => {
  if (!param.isOptional) return false;

  return typeEquals(param.type, paramValue(param, undefined), input);
};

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
 * Formats any {@link MatcherParts} into its url pieces, returning null when any
 * value fails its param's validation.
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
 * Formats any {@link MatcherParts} into a url string, or null when any value
 * fails its param's validation.
 *
 * @internal
 */
export function formatPattern(
  matcher: MatcherParts,
  values: RawParams = {},
): string | null {
  const parts = formatParts(matcher, values);

  return parts === null ? null : parts.path + parts.query + parts.fragment;
}
