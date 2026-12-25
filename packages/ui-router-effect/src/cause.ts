import type { Cause } from 'effect';

// Beside the value, not on it, so a failure's `detail` stays the value the Effect failed with.
const causes = new WeakMap<object, Cause.Cause<unknown>>();

/** Keeps `cause` for {@link causeOf}; a primitive can't key a `WeakMap`, so it keeps none. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- the value an Effect failed or died with
export function recordCause(value: unknown, cause: Cause.Cause<unknown>): void {
  if (Object(value) === value) {
    // SAFETY: `Object(value) === value` holds only for objects and functions.
    causes.set(value as object, cause);
  }
}

/**
 * The Effect `Cause` behind a value an Effect hook or resolve failed with.
 *
 * A failed {@link onBefore} (or any other Effect hook) and a failed
 * {@link resolve} reject with the value itself: it is the transition
 * rejection's `detail`, what `injector.getAsync(token)` rejects with, and
 * `TransitionError.cause` under {@link go}. The `Cause` the Effect exited
 * with is kept beside that value and read back here, with its defects,
 * interruptions and parallel failures.
 *
 * Returns `undefined` for a value no Effect hook or resolve failed with, and
 * for a primitive, such as the `'denied'` of `Effect.fail('denied')`: the
 * `Cause` is held in a `WeakMap`, which only an object or a function can key.
 * When one object fails more than once, its latest `Cause` is the one kept.
 *
 * @example
 * ```ts
 * import { Cause, Effect } from 'effect';
 * import { causeOf, go, type GoRouter } from 'ui-router-effect';
 *
 * declare const router: GoRouter;
 *
 * const navigate = go(router, 'inbox').pipe(
 *   Effect.catchTag('TransitionError', (error) => {
 *     const cause = causeOf(error.cause);
 *
 *     return Effect.logError(cause ? Cause.pretty(cause) : error.message);
 *   }),
 * );
 *
 * Effect.runFork(navigate);
 * ```
 */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection's `detail`, which both cores type loosely
export function causeOf(value: unknown): Cause.Cause<unknown> | undefined {
  // SAFETY: `WeakMap.get` answers `undefined` for a key it can't hold.
  return causes.get(value as object);
}
