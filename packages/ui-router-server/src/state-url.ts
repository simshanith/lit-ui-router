/**
 * Per-state url composition shared by the redirect table and the runtime
 * state registry: a state's string url appended to its parent's, as core's
 * `UrlMatcher.append`.
 *
 * @internal
 * @module
 */

/** A url's path part and its search part, without the '?'. */
export const splitSearch = (url: string): [path: string, search: string] => {
  const index = url.indexOf('?');

  return index < 0 ? [url, ''] : [url.slice(0, index), url.slice(index + 1)];
};

/** Whether a url is a urlPattern() declaration: a frozen object behind its string type. */
export const isPatternUrl = (url: string | null | undefined): boolean =>
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a declared url is a string or a urlPattern() object
  url != null && typeof url !== 'string';

/** A parent's full pattern with a child's url appended: paths join, search parts all apply. */
export const appendUrl = (base: string, url: string): string => {
  const [basePath, baseSearch] = splitSearch(base);
  const [path, search] = splitSearch(url);
  const searches = [baseSearch, search].filter(Boolean).join('&');

  return searches ? `${basePath}${path}?${searches}` : `${basePath}${path}`;
};

/**
 * Core's `StateBuilder.parentName` for a dotted name: its dotted prefix, or
 * `undefined` for an undotted one. A `**` future-state suffix is not stripped.
 */
export const dottedParent = (name: string): string | undefined => {
  const dot = name.lastIndexOf('.');

  return dot === -1 ? undefined : name.slice(0, dot);
};
