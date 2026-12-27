/**
 * Hash (`#/path`) url reads and writes on the History and Navigation APIs
 * (#2824); its own module, so the path locations' bundles never see it.
 *
 * @internal
 * @module
 */

import type { BrowserLocation } from './browser-location.ts';

/** Reads the router-relative url from the fragment, as `HashLocationService` does. */
export const readHashUrl = (
  location: Pick<BrowserLocation, 'hash'>,
  prefix: string,
): string => {
  const url = location.hash.replace(/^#/, '');

  return prefix && url.startsWith(prefix) ? url.slice(prefix.length) : url;
};

/** Composes the browser url for a hash url on the page's own path, which `<base href>` can't redirect. */
export const composeHashUrl = (
  url: string,
  { pathname, search }: BrowserLocation,
  prefix: string,
): string =>
  // A page path starting `//` would read as another host.
  `${pathname.replace(/^\/{2,}/, '/')}${search}#${prefix}${url}`;
