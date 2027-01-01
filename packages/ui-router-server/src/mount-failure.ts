// What a runtime simulate entry rejects a request with, for its tier; imports no router.

/* oxlint-disable anti-slop/no-unknown-parameters -- a build's or a hook's error is the caller's untyped value */

import type { Mount } from './server-router.ts';

/**
 * Makes the error a request rejects with when its mount's router fails to
 * build, or for a `setup` hook's throw that is no Error; `what` says which.
 *
 * @param entry - what the message opens with
 * @internal
 */
export const mountFailure =
  (entry: string) =>
  ({ base }: Mount, error: unknown, what: string): Error => {
    let thrown = 'an object';

    try {
      thrown = String(error);
    } catch {
      // One with no string form, such as Object.create(null).
    }

    return new Error(
      `${entry}: mount '${base}' ${what}: ${thrown}`,
      error === undefined ? undefined : { cause: error },
    );
  };
