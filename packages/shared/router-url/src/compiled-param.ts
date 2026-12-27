/**
 * Compiled parameter helpers shared by `url-matcher` and `ui-router-runtime`'s
 * headless `Param` (#2636): squash policy, input rewrites, value normalization
 * and validation, without pulling the pattern compiler, `exec`, `format` or
 * `compare` into a headless bundle.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- param values are core's untyped (`any`) values; this port keeps them unknown */
// Derived from @uirouter/core (MIT, Copyright (c) 2013-2015 The AngularUI Team, Karsten Sperling) — UrlMatcher/Param/ParamTypes, https://github.com/ui-router/core

// Full messages, except in ui-router-runtime's production emit (oxc-emit --error-codes), which throws short codes its README lists.
// shared-source-allow -- a build-time constant: oxc-emit folds it in each consumer's emit, and nothing writes it
const MESSAGES = !import.meta.env?.ERROR_CODES;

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

/** An input rewrite applied before typing (absent/empty/squash handling). */
export interface Replace {
  /** The raw input value to rewrite. */
  from: unknown;
  /** What it becomes (`undefined` triggers the param's default). */
  to: unknown;
}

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

/** @internal A compiled param as the matcher reads it, off the public shape. */
export interface SplitParam extends CompiledParam {
  /** Splits an array path param's captured text into its items, before percent-decoding. */
  readonly split?: (captured: string) => string[];
}

/** @internal Registry symbol for an array wrapper's per-element normalize. */
// shared-source-allow -- global registry symbol; every inlined copy shares the same symbol
// SAFETY: Symbol.for returns a stable registry symbol; typed unique symbol so ArrayParamType can key on it.
export const ARRAY_NORMALIZE: unique symbol = Symbol.for(
  '@repo/router-url/array-normalize',
) as never;

/** @internal An array wrapper (core's ArrayType): a ParamType plus its per-element normalize, off the public shape. */
export interface ArrayParamType extends ParamType {
  /** The declared array mode, under core's name: 'auto' unwraps a single item. */
  readonly $arrayMode: unknown;
  readonly inherit?: boolean;
  readonly dynamic?: boolean;
  readonly [ARRAY_NORMALIZE]: (val: unknown) => unknown;
}

/** @internal Type guard for strings. */
export const isString = <T>(val: T): val is T & string =>
  typeof val === 'string';

// SAFETY: as core's makeDefaultType encode, which calls toString() on any non-nullish value.
/** @internal Stringifies non-nullish values, preserving null and undefined. */
export const valToString = (val: unknown): string | null | undefined =>
  val == null ? val : (val as number | string | boolean).toString();

/** @internal Normalized per-param declaration fields shared by url compilation and headless config params. */
export interface RawParamDeclaration {
  value?: unknown;
  type?: string | ParamType;
  array?: unknown;
  dynamic?: boolean | null;
  inherit?: boolean | null;
  replace?: unknown;
  squash?: unknown;
  raw?: unknown;
}

// Keys that mark a declaration as longhand (ui-router's isShorthand set);
// anything else — including objects — is treated as a shorthand default value.
// shared-source-allow -- a read-only list: nothing writes it
const declarationKeys = ['value', 'type', 'squash', 'array', 'dynamic'];

/** @internal Core's unwrapShorthand: an object without a longhand key is a default value. */
export const unwrapShorthand = (config: unknown): RawParamDeclaration =>
  config !== null &&
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's shorthand is any value
  typeof config === 'object' &&
  declarationKeys.some((key) => Object.hasOwn(config, key))
    ? config
    : { value: config };

/** @internal Core's ParamType class default encode: identity when omitted. */
export const typeEncode = (
  type: ParamType,
  val: unknown,
): string | string[] | null | undefined =>
  // SAFETY: core's default encode is identity; format() stringifies whatever it returns.
  type.encode ? type.encode(val) : (val as string | null | undefined);

/** @internal Core's ParamType class default equals: loose equality when omitted. */
export const typeEquals = (type: ParamType, a: unknown, b: unknown): boolean =>
  // core's default equals coerces (null/undefined/'' and string/number pairs compare loosely)
  type.equals ? type.equals(a, b) : a == b;

/** @internal Core's ParamType.$normalize: a value the type accepts as-is, else its decoding. */
export const scalarNormalize = (type: ParamType, val: unknown): unknown =>
  // SAFETY: as core's Param, a value the type rejects goes to decode as-is.
  type.is(val) ? val : type.decode(val as string);

/** @internal Normalizes a scalar or array param value. */
export const normalize = (type: ParamType, val: unknown): unknown => {
  // SAFETY: only arrayType's wrappers set the key; any other type reads undefined.
  const arrayNormalize = (type as Partial<ArrayParamType>)[ARRAY_NORMALIZE];

  return arrayNormalize ? arrayNormalize(val) : scalarNormalize(type, val);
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

  if (declared == null) return defaultPolicy;

  if (declared === true || isString(declared)) return declared;

  throw new Error(
    MESSAGES
      ? `Invalid squash policy: '${JSON.stringify(declared)}'. Valid policies: false, true, or arbitrary string`
      : 'UIR30',
  );
};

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
  const empty = isOptional ? undefined : '';
  const replace: Replace[] = [{ from: null, to: empty }];

  if (squash !== '') replace.unshift({ from: '', to: empty });

  if (isString(squash)) replace.push({ from: squash, to: undefined });

  return replace;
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

    if (value != null && !param.type.is(value))
      throw new Error(
        MESSAGES
          ? // oxlint-disable-next-line typescript/no-base-to-string -- core's message interpolates the value as given
            `Default value (${String(value)}) for parameter '${param.id}' is not an instance of ParamType (${param.type.name})`
          : `UIR31 ${param.id}`,
      );

    return value;
  }

  return normalize(param.type, input);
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
  if (input == null && param.isOptional) return true;

  const normalized = normalize(param.type, input);

  if (!param.type.is(normalized)) return false;

  // Of the right type, but its encoded form escapes the type's pattern.
  const encoded = typeEncode(param.type, normalized);

  return !(isString(encoded) && !param.type.pattern.exec(encoded));
};
