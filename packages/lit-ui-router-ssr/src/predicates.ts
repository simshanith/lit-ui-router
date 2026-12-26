/** Core's `isFunction`. */
export const isFunction = (
  value: unknown,
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- narrows to any callable
): value is (...args: never[]) => unknown => typeof value === 'function';

/** Core's `isString`. */
export const isString = (value: unknown): value is string =>
  typeof value === 'string';

/** Core's `isObject`: anything `typeof` calls an object, but null. */
export const isObject = (value: unknown): value is object =>
  value !== null && typeof value === 'object';
