// A url its route cannot decode, classified in one place, so every strategy, `settle` and a runtime url sync answer it alike.

import type { MalformedUrlVerdict, Mount, Verdict } from './server-router.ts';

/**
 * The verdict a mount answers a url its route cannot decode with when its
 * `malformedUrl` is unset: the shell at 400.
 *
 * @internal
 */
export const DEFAULT_MALFORMED_URL: MalformedUrlVerdict = {
  kind: 'shell',
  status: 400,
};

/**
 * A url's route matching, run so that the `URIError` a param's percent-decode
 * throws comes back as `{ malformed }` in place of a result. Any other throw
 * propagates.
 *
 * @internal
 */
export function decodeUrl<T>(match: () => T):
  | {
      /** The matching's result. */
      readonly value: T;
    }
  | {
      /** What the decode threw. */
      readonly malformed: URIError;
    } {
  try {
    return { value: match() };
  } catch (error) {
    if (error instanceof URIError) return { malformed: error };

    throw error;
  }
}

/**
 * The verdict `mount` answers a url its route cannot decode with.
 *
 * @internal
 */
export const malformedUrlVerdict = (mount: Mount): Verdict => ({
  ...(mount.config.malformedUrl ?? DEFAULT_MALFORMED_URL),
  mount: mount.base,
});

/**
 * The error a caller that cannot answer with a verdict rejects with: it names
 * the url, and its `cause` is the decode's `URIError`.
 *
 * @internal
 */
export const malformedUrlError = (
  caller: string,
  url: string,
  cause: URIError,
): Error =>
  new Error(
    `${caller}: '${url}' holds a malformed percent-escape, which its route cannot decode`,
    { cause },
  );
