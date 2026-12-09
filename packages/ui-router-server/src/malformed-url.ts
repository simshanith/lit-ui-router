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
