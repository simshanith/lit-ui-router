/** Core's `isFunction`. */
export const isFunction = (
  value: unknown,
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- narrows to any callable
): value is (...args: never[]) => unknown => typeof value === 'function';

/** Core's `isString`. */
export const isString = (value: unknown): value is string =>
  typeof value === 'string';

/**
 * The text of a string or a `String` object, such as `hono/html` returns.
 * @throws an `Error` for a `String` object with non-empty `callbacks`: its text lacks the content they add.
 */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a predicate over any value, as its neighbours are
export const stringOf = (value: unknown): string | undefined => {
  if (isString(value)) return value;

  if (!(value instanceof String)) return undefined;

  if (
    'callbacks' in value &&
    Array.isArray(value.callbacks) &&
    value.callbacks.length > 0
  )
    throw new Error(
      'lit-ui-router-ssr: a `String` object has unresolved content in its `callbacks`; resolve it before returning it',
    );

  return value.toString();
};

/** Core's `isObject`: anything `typeof` calls an object, but null. */
export const isObject = (value: unknown): value is object =>
  value !== null && typeof value === 'object';

/** Core's `isPromise`: anything with a `then` to call. */
export const isPromise = (value: unknown): value is PromiseLike<unknown> =>
  isObject(value) && 'then' in value && isFunction(value.then);
