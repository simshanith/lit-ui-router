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
  isString,
  paramValidates,
  paramValue,
  scalarNormalize,
  typeEncode,
  typeEquals,
  unwrapShorthand,
  valToString,
} from './compiled-param.ts';
import type {
  ArrayParamType,
  CompiledParam,
  ParamType,
  RawParamDeclaration,
  SplitParam,
} from './compiled-param.ts';

// Full messages, except in ui-router-runtime's production emit (oxc-emit --error-codes), which throws short codes its README lists.
// shared-source-allow -- a build-time constant: oxc-emit folds it in each consumer's emit, and nothing writes it
const MESSAGES = !import.meta.env?.ERROR_CODES;

export { isString };

// shared-source-allow -- pure built-in method aliases, no mutable state
const { freeze, hasOwn } = Object;

// shared-source-allow -- pure built-in method alias, no mutable state
const { isArray } = Array;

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

// shared-source-allow -- a read-only table: nothing writes it
const stringBase = {
  is: isString,
  // Stringly, like core's makeDefaultType: format()/validates() normalize
  // non-string inputs (numbers, booleans) through decode, not just url text.
  decode: valToString,
  encode: valToString,
};

const stringType = (name: string, pattern: RegExp): ParamType =>
  freeze({ ...stringBase, name, pattern });

const decodeInt = (val: string) => parseInt(val, 10);

const datePattern = /[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[1-2][0-9]|3[0-1])/;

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
  string: stringType('string', /.*/),
  path: stringType('path', /[^/]*/),
  query: stringType('query', /.*/),
  int: freeze({
    name: 'int',
    pattern: /-?\d+/,
    // Only a number can strict-equal parseInt of its own string form.
    is: (val: unknown) =>
      // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's int.is checks unknown param values
      typeof val === 'number' && decodeInt(val.toString()) === val,
    decode: decodeInt,
    encode: valToString,
  }),
  bool: freeze({
    name: 'bool',
    pattern: /0|1/,
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's bool.is checks unknown param values
    is: (val: unknown) => typeof val === 'boolean',
    decode: (val: string) => decodeInt(val) !== 0,
    // Truthiness, as upstream ((val && 1) || 0) — undefined encodes to '0'.
    encode: (val: unknown) => (val ? '1' : '0'),
  }),
  date: freeze({
    name: 'date',
    pattern: datePattern,
    is: isDate,
    decode: (val: string) => {
      const match = datePattern.exec(val);

      if (!match) return undefined;

      const [year, month, day] = match[0].split('-');

      return new Date(+year, +month - 1, +day);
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
  hasOwn(types, name) ? types[name] : undefined;

// The positional default: 'query' for a search param, 'path' for a path param.
const defaultType = (types: ParamTypes, isSearch: boolean): ParamType =>
  types[isSearch ? 'query' : 'path'];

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

const assertSupported = (types: ParamTypes, name: string): void => {
  if (
    (name === 'hash' || name === 'json' || name === 'any') &&
    !hasOwn(types, name)
  )
    throw new Error(
      MESSAGES
        ? `Param type '${name}' is not supported by the standalone matcher`
        : `UIR32 ${name}`,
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
    throw new Error(
      MESSAGES ? `Param '${id}' has two type configurations.` : `UIR33 ${id}`,
    );

  if (isString(declared)) assertSupported(types, declared);

  const declaredNamed = isString(declared)
    ? typeNamed(types, declared)
    : undefined;

  if (urlType) return declaredNamed ?? urlType;

  if (!declared) return defaultType(types, isSearch);

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- declared is string | ParamType
  if (typeof declared === 'object') return declared;

  if (!declaredNamed)
    throw new Error(
      MESSAGES
        ? `Unknown type '${declared}' for param '${id}'; known types: ${Object.keys(types).join(', ')}`
        : `UIR34 ${declared} ${id}`,
    );

  return declaredNamed;
};

// An inline '{name:...}' body: a known type name, or a raw regexp that
// inherits the positional default type (core's inherit, so a class instance keeps its methods).
const resolveInlineType = (
  types: ParamTypes,
  inline: string,
  isSearch: boolean,
  caseInsensitive: boolean,
): ParamType => {
  assertSupported(types, inline);

  // SAFETY: Object.create returns any; the prototype supplies every ParamType member but pattern.
  return (
    typeNamed(types, inline) ??
    (Object.create(defaultType(types, isSearch), {
      pattern: {
        value: new RegExp(inline, caseInsensitive ? 'i' : undefined),
        enumerable: true,
      },
    }) as ParamType)
  );
};

const arrayWrap = (val: unknown): unknown[] =>
  isArray(val) ? val : val === undefined ? [] : [val];

// Core's arrayHandler: an empty array passes through, and 'auto' unwraps one item to a scalar.
const eachValue =
  (mode: unknown, fn: (val: unknown) => unknown) =>
  (val: unknown): unknown => {
    if (isArray(val) && val.length === 0) return val;

    const vals = arrayWrap(val).map(fn);

    return vals.length > (mode === 'auto' ? 1 : 0) ? vals : vals[0];
  };

/**
 * Wraps a type to hold an array of its values, as core's `$asArray`. 'auto',
 * a search param's default mode, keeps a single value unwrapped; a falsy mode
 * keeps the type.
 *
 * @internal
 */
export const arrayType = (
  type: ParamType,
  mode: unknown,
  isSearch?: boolean,
): ParamType => {
  if (!mode) return type;

  if (mode === 'auto' && !isSearch)
    throw new Error(
      MESSAGES ? "'auto' array mode is for query parameters only" : 'UIR49',
    );

  // SAFETY: a router's types may carry core's transition flags; the matcher never reads them.
  const { inherit, dynamic, name, pattern, raw } = type as ParamType & {
    inherit?: boolean;
    dynamic?: boolean;
  };

  return freeze<ArrayParamType>({
    // Core's ArrayType keeps the flags for the router's params.
    inherit,
    dynamic,
    name,
    pattern,
    raw,
    $arrayMode: mode,
    is: (val: unknown) => arrayWrap(val).every((item) => type.is(item)),
    // SAFETY: core's wrapper hands each element to the scalar decode as-is.
    decode: eachValue(mode, (val) => type.decode(val as string)),
    // SAFETY: core's encode returns the scalar encodings, unwrapped.
    encode: eachValue(mode, (val) =>
      typeEncode(type, val),
    ) as ParamType['encode'],
    equals: (a: unknown, b: unknown) => {
      const left = arrayWrap(a);
      const right = arrayWrap(b);

      return (
        left.length === right.length &&
        left.every((item, index) => typeEquals(type, item, right[index]))
      );
    },
    [ARRAY_NORMALIZE]: eachValue(mode, (val) => scalarNormalize(type, val)),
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

/** @internal The config of a compiler that may accept array params, off the public shape. */
export interface ArrayConfig extends ResolvedConfig {
  /** Splits an array path param's captured text; without it, array params are compile errors. */
  splitArray?: SplitParam['split'];
}

/**
 * Core's getArrayMode: an own `array` key outranks the `[]` suffix.
 *
 * @internal
 */
export const getArrayMode = (
  id: string,
  isSearch: boolean,
  declared: RawParamDeclaration,
): unknown =>
  hasOwn(declared, 'array')
    ? declared.array
    : id.endsWith('[]') || (isSearch && 'auto');

/**
 * Compiles one param of `pattern` from its declaration in `config.params`.
 *
 * @internal
 */
export const compileParam: (
  id: string,
  urlType: ParamType | null,
  isSearch: boolean,
  config: ResolvedConfig,
  pattern: string,
) => CompiledParam = (id, urlType, isSearch, config: ArrayConfig, pattern) => {
  const declared = unwrapShorthand(config.params[id]);

  // In the runtime's production emit, `what` is the code.
  const unsupported = (what: string, tail = '') =>
    new Error(
      MESSAGES
        ? `${what} not supported by the standalone matcher (param '${id}' in pattern '${pattern}')${tail}`
        : `${what} ${id}`,
    );

  const arrayMode = getArrayMode(id, isSearch, declared);

  if (!config.splitArray && (arrayMode === 'auto' ? !isSearch : arrayMode))
    throw unsupported(MESSAGES ? 'Array parameters are' : 'UIR35');

  if (hasOwn(declared, 'replace'))
    throw unsupported(MESSAGES ? "'replace' is" : 'UIR36');

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- reject injected function defaults
  if (typeof declared.value === 'function')
    throw unsupported(
      MESSAGES ? 'Function (injected) defaults are' : 'UIR37',
      MESSAGES ? '; use a static value' : '',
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

  return freeze<SplitParam>({
    id,
    type: arrayType(scalarType, arrayMode, isSearch),
    raw: declared.raw === undefined ? !!scalarType.raw : !!declared.raw,
    isSearch,
    isOptional,
    squash,
    replace: freeze(getReplace(isOptional || !!arrayMode, squash)),
    defaultValue: declared.value,
    // As core: any other truthy mode wraps the value without splitting it.
    split: arrayMode === true && !isSearch ? config.splitArray : undefined,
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

// Placeholder syntax (regexps identical to @uirouter/core): ':name', '*name',
// '{name}', '{name:regexp-or-type}' with balanced or escaped inner braces;
// the (?=(\s*))\4 backreference makes the regexp-body atom atomic.
const placeholderBody =
  '(?::(?=(\\s*))\\4((?:[^{}\\\\]|\\\\.|\\{(?:[^{}\\\\]|\\\\.)*\\})+))?\\}';

const makePlaceholder = (prefix: string, chars: string) =>
  new RegExp(
    `(${prefix})([${chars}]+)|\\{([${chars}]+)${placeholderBody}`,
    'g',
  );

/**
 * Parses a pattern into segments and compiled params without building a
 * matching RegExp.
 *
 * @internal
 */
export const compilePattern = <M>(
  pattern: string,
  config: ArrayConfig,
  meta: M,
): CompiledPattern<M> => {
  const placeholder = makePlaceholder('[:*]', String.raw`\w[\]`);
  const searchPlaceholder = makePlaceholder(':?', String.raw`\w[\].-`);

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

    // In the runtime's production emit, `kind` is the code.
    const badParam = (kind: string) =>
      new Error(
        MESSAGES
          ? `${kind} parameter name '${id}' in pattern '${pattern}'`
          : `${kind} ${id}`,
      );

    if (!nameValidator.test(id)) throw badParam(MESSAGES ? 'Invalid' : 'UIR38');

    if (params.some((p) => p.id === id))
      throw badParam(MESSAGES ? 'Duplicate' : 'UIR39');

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

    while ((match = searchPlaceholder.exec(search)) !== null)
      params.push(paramFromMatch(match, true));
  }

  segments.push(segment);

  return freeze({
    pattern,
    segments: freeze(segments),
    pathParams: freeze(params.filter((param) => !param.isSearch)),
    searchParams: freeze(params.filter((param) => param.isSearch)),
    strict: config.strict,
    caseInsensitive: config.caseInsensitive,
    decodeParams: config.decodeParams,
    meta,
  });
};

const encodeVal = (param: CompiledParam, val: string) =>
  (param.raw ?? param.type.raw) ? val : encodeURIComponent(val);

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
  const resolve = (param: CompiledParam) => {
    const value = paramValue(param, values[param.id]);
    const isValid = paramValidates(param, value);

    // Core evaluates default-equality and encoding for every param before failing validity.
    const squash =
      param.isOptional &&
      typeEquals(param.type, paramValue(param, undefined), value)
        ? param.squash
        : false;

    const encoded = typeEncode(param.type, value);

    return isValid ? { param, squash, encoded } : null;
  };

  const path = matcher.pathParams.map(resolve);
  const search = matcher.searchParams.map(resolve);

  if (path.includes(null) || search.includes(null)) return null;

  let result = '';
  matcher.segments.forEach((segment, index) => {
    result += segment;
    const detail = path[index];

    if (!detail) return;
    const { squash, encoded, param } = detail;

    if (squash === true) {
      if (result.endsWith('/')) result = result.slice(0, -1);

      return;
    }

    if (isString(squash)) {
      result += squash;

      return;
    }

    if (encoded == null) return;

    // As core's encodeDashes: each value encoded, its dashes escaped, joined by dashes.
    result += isArray(encoded)
      ? encoded
          .map((each) => encodeURIComponent(each).replace(/-/g, '%5C%2D'))
          .join('-')
      : encodeVal(param, encoded);
  });

  const query = search
    .flatMap((detail) => {
      const { param, squash, encoded } = detail!;

      if (encoded == null || squash !== false) return [];

      return (isArray(encoded) ? encoded : [encoded]).map(
        (val) => `${param.id}=${encodeVal(param, val)}`,
      );
    })
    .join('&');

  return {
    path: result,
    query: query ? `?${query}` : '',
    fragment: values['#'] ? `#${String(values['#'])}` : '',
    encodedPath: path.map((detail) => detail!.encoded),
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
