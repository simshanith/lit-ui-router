/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-object-parameters, anti-slop/no-unknown-returns, anti-slop/no-known-value-widening -- prints a thrown value, which may be anything */
// Derived from @uirouter/core (MIT, Copyright (c) 2013-2015 The AngularUI Team, Karsten Sperling) — stringify/functionToString/isInjectable, https://github.com/ui-router/core
// `@uirouter/core`'s `stringify`, so a trace line reads the same without core's value import.
import { isFunction, isObject, isString } from './predicates.js';

const isInjectableArray = (value: readonly unknown[]): boolean =>
  isFunction(value.at(-1)) && value.slice(0, -1).every(isString);

/** Core's `functionToString`: the `function name(args)` head when the source has one, else the source. */
const functionToString = (fn: unknown, name: string): string => {
  const source = String(fn);
  const text = /^(function [^ ]+\([^)]*\))/.exec(source)?.[1] ?? source;

  return name && text.includes('function (')
    ? `function ${name}${text.slice(9)}`
    : text;
};

const formatObject = (value: object): unknown => {
  if ('then' in value && isFunction(value.then)) return '[Promise]';

  if (Array.isArray(value))
    return isInjectableArray(value)
      ? functionToString(value.at(-1), '')
      : value;

  return value.constructor !== Object && isFunction(value.toString)
    ? // oxlint-disable-next-line typescript/no-base-to-string -- as core, which prints any instance through its toString
      value.toString()
    : value;
};

const format = (value: unknown, seen: Set<object>): unknown => {
  if (value === undefined) return 'undefined';

  if (value === null) return 'null';

  if (isFunction(value)) return functionToString(value, value.name);

  if (!isObject(value)) return value;

  if (seen.has(value)) return '[circular ref]';

  seen.add(value);

  return formatObject(value);
};

/**
 * `value` as core's `stringify` prints it.
 *
 * @internal
 */
export const stringify = (value: unknown): string => {
  const seen = new Set<object>();

  return value === undefined
    ? 'undefined'
    : JSON.stringify(value, (_key, nested) => format(nested, seen)).replaceAll(
        '\\"',
        '"',
      );
};
