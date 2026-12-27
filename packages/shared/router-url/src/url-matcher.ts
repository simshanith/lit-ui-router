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

import {
  getReplace,
  getSquashPolicy,
  paramValidates,
  paramValue,
} from './compiled-param.ts';
import type {
  CompiledParam,
  ParamType,
  Replace,
  SplitParam,
} from './compiled-param.ts';
import {
  builtinTypes,
  compileParam,
  compilePattern,
  formatParts,
  formatPattern,
  isString,
} from './url-format.ts';
import type {
  FormattedParts,
  MatcherParts,
  ParamDeclaration,
  ParamTypes,
  RawParams,
  ResolvedConfig,
  UrlCompileConfig,
  UrlMatcherCompileOptions,
  UrlMatcherCompilerConfig,
} from './url-format.ts';

// Full messages, except in ui-router-runtime's production emit (oxc-emit --error-codes), which throws short codes its README lists.
// shared-source-allow -- a build-time constant: oxc-emit folds it in each consumer's emit, and nothing writes it
const MESSAGES = !import.meta.env?.ERROR_CODES;

export {
  compileParam,
  formatParts,
  getReplace,
  getSquashPolicy,
  paramValidates,
  paramValue,
};

export type {
  CompiledParam,
  FormattedParts,
  MatcherParts,
  ParamDeclaration,
  ParamType,
  ParamTypes,
  RawParams,
  Replace,
  ResolvedConfig,
  UrlCompileConfig,
  UrlMatcherCompileOptions,
  UrlMatcherCompilerConfig,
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

/**
 * Compiles one or more {@link MatcherParts} levels into a whole-path RegExp,
 * preserving per-level squash boundaries.
 *
 * @internal
 */
export function compileRegExp(
  levels: readonly MatcherParts[],
  strict: boolean,
  caseInsensitive: boolean,
): RegExp {
  const body = levels
    .map((level) =>
      level.segments
        .map((segment, index) => quoteRegExp(segment, level.pathParams[index]))
        .join(''),
    )
    .join('');

  return new RegExp(
    `^${body}${strict ? '' : '/?'}$`,
    caseInsensitive ? 'i' : undefined,
  );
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

const compileMatcher = <M>(
  pattern: string,
  config: ResolvedConfig,
  meta: M,
): CompiledMatcher<M> => {
  const { strict, caseInsensitive, ...rest } = compilePattern(
    pattern,
    config,
    meta,
  );

  return Object.freeze({
    ...rest,
    regexp: compileRegExp([rest], strict, caseInsensitive),
  });
};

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
    throw new Error(
      MESSAGES
        ? `Unbalanced capture group in route '${matcher.pattern}'`
        : 'UIR40',
    );

  return decodeCaptures(matcher, match.slice(1), search, hash);
}

// Core's _getDecodedParamValue: replaced, percent-decoded per element, typed, then defaulted.
const decodeValue = (
  decodeParams: boolean,
  param: SplitParam,
  input: unknown,
): unknown => {
  let value = input;

  for (const { from, to } of param.replace) {
    if (from === value) value = to;
  }

  if (value && param.split)
    // SAFETY: only a path param has `split`, and its value is captured text.
    value = param.split(value as string);

  if (value !== undefined) {
    // SAFETY: as core, a defined value is the url's string, or an array of them for a repeated key or a split path value.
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
  return formatPattern(matcher, values);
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
        MESSAGES
          ? `Param type '${name}' is registered with name '${type.name}'; a type's name must be its key`
          : `UIR41 ${name}`,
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
      MESSAGES
        ? `Invalid squash policy: ${String(defaultSquashPolicy)}. Valid policies: false, true, arbitrary-string`
        : 'UIR42',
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
