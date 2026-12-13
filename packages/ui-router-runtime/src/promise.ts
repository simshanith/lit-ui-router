/**
 * Core's vanilla `$q`, with no runtime dependencies (#2636). Each helper
 * builds the same promise shape as core's, so a transition takes the same
 * number of microtasks per step and overlapping transitions interleave as
 * core's do.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters -- a rejection reason is core's untyped (`any`) value */

/** `$q.when`: a new promise resolved with the value, so a thenable adopts after two more ticks. */
export const when = <T>(value: T | PromiseLike<T>): Promise<T> =>
  // oxlint-disable-next-line promise/avoid-new -- core's executor form: Promise.resolve would return a promise as is
  new Promise((resolve) => resolve(value));

/** `$q.reject`: a new promise rejected with the reason. */
export const rejectWith = (reason: unknown): Promise<never> =>
  // oxlint-disable-next-line promise/avoid-new, typescript/prefer-promise-reject-errors -- core rejects with Rejections and strings
  new Promise((_resolve, reject) => reject(reason));

export interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(reason: unknown): void;
}

/** `$q.defer`. */
export const defer = <T>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;

  // oxlint-disable-next-line promise/avoid-new -- a deferred exposes its executor's functions
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });

  return { promise, resolve, reject };
};

/** Core's `isPromise`: an object with a `then` method. */
export const isPromise = (value: unknown): value is PromiseLike<unknown> =>
  typeof value === 'object' &&
  value !== null &&
  'then' in value &&
  typeof value.then === 'function';

/** Core's `silenceUncaughtInPromise`: handles the rejection, and returns the promise as is. */
export const silenceUncaught = <T>(promise: Promise<T>): Promise<T> => {
  promise.catch(() => 0);

  return promise;
};

/** Core's `silentRejection`: a rejected promise that never reports unhandled. */
export const silentRejection = (reason: unknown): Promise<never> =>
  silenceUncaught(rejectWith(reason));
