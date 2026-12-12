// Tiny runtime type predicates replacing `@uirouter/core`'s `isFunction`/`isString`/`isNumber` without pulling in `@uirouter/core`.
/* oxlint-disable anti-slop/no-runtime-typeof, anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- foundational JS type predicates */

/** @internal */
export const isFunction = (
  value: unknown,
): value is (...args: never[]) => unknown => typeof value === 'function';

/** @internal */
export const isString = (value: unknown): value is string =>
  typeof value === 'string';

/** @internal */
export const isNumber = (value: unknown): value is number =>
  typeof value === 'number';
