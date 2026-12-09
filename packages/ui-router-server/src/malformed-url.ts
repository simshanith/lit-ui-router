// Classifies a url its route cannot decode; import-free, so any runtime that decodes urls can share it.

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
 * Whether `error` is the rejection `settle` or `prerender` gives a url its
 * route cannot decode: an `Error` named `MalformedUrlError`, its `cause` the
 * decode's `URIError`. It checks the name, so it holds for an error from
 * another copy of this package.
 *
 * @example
 * ```ts
 * import type { UIRouter } from '@uirouter/core';
 * import { isMalformedUrlError, settle } from 'ui-router-server/ssr';
 *
 * export async function statusOf(router: UIRouter, url: string): Promise<number> {
 *   try {
 *     await settle(router, url);
 *
 *     return 200;
 *   } catch (error) {
 *     if (isMalformedUrlError(error)) return 400;
 *
 *     throw error;
 *   }
 * }
 * ```
 */
export const isMalformedUrlError = (
  error: unknown,
): error is Error & {
  /** The name `settle` and `prerender` give a malformed-url rejection. */
  name: 'MalformedUrlError';
  /** The `URIError` the route's decode threw. */
  cause: URIError;
} =>
  error instanceof Error &&
  error.name === 'MalformedUrlError' &&
  error.cause instanceof URIError;

/**
 * The error a caller that cannot answer with a verdict rejects with: its
 * `name` is `MalformedUrlError`, its message names the url, and its `cause`
 * is the decode's `URIError`.
 *
 * @internal
 */
export const malformedUrlError = (
  caller: string,
  url: string,
  cause: URIError,
): Error =>
  Object.assign(
    new Error(
      `${caller}: '${url}' holds a malformed percent-escape, which its route cannot decode`,
      { cause },
    ),
    { name: 'MalformedUrlError' },
  );
