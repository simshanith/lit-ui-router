// A url split as written, with string ops in place of a URL global (runtime-neutral).

/** A url's three parts as written. */
export interface UrlParts {
  /** Everything before the first `?` or `#`, origin included. */
  readonly path: string;
  /** From the first `?` before any `#`, `?` included; `''` without one. */
  readonly search: string;
  /** From the first `#` to the end, `#` included; `''` without one. */
  readonly hash: string;
}

/**
 * Splits a url into path, search and hash, so `path + search + hash` is the
 * url. The first `#` ends the url's search, so a `?` after it is hash text.
 */
export const splitUrl = (url: string): UrlParts => {
  const mark = url.indexOf('#');
  const hash = mark === -1 ? '' : url.slice(mark);
  const head = mark === -1 ? url : url.slice(0, mark);
  const cut = head.indexOf('?');

  return cut === -1
    ? { path: head, search: '', hash }
    : { path: head.slice(0, cut), search: head.slice(cut), hash };
};
