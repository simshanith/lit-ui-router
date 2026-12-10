// @uirouter/core's string helpers, copied so the plugin runs on either core (#2667).

// Core's beforeAfterSubstr: splits at the first `char`, which neither half keeps.
const splitAt =
  (char: string) =>
  (str: string): [string, string] => {
    if (!str) return ['', ''];

    const index = str.indexOf(char);

    return index === -1
      ? [str, '']
      : [str.slice(0, index), str.slice(index + 1)];
  };

/** Core's `splitHash`: the part before the first `#`, and the part after it. @internal */
export const splitHash: (str: string) => [string, string] = splitAt('#');

/** Core's `splitQuery`: the part before the first `?`, and the part after it. @internal */
export const splitQuery: (str: string) => [string, string] = splitAt('?');

const splitEqual = splitAt('=');

/** Core's `stripLastPathElement`: drops the last `/` and whatever follows it. @internal */
export const stripLastPathElement = (str: string): string =>
  str.replace(/\/[^/]*$/, '');

/** A router url's parts, without their delimiters. @internal */
export interface UrlParts {
  path: string;
  search: string;
  hash: string;
}

/** Query parameters by name; a repeated name collects its values in order. @internal */
export type QueryValues = Record<string, string | string[]>;

/** Core's `parseUrl`: a router url's path, search and hash, without their delimiters. @internal */
export const parseUrl = (url: string): UrlParts => {
  const [beforeHash, hash] = splitHash(url);
  const [path, search] = splitQuery(beforeHash);

  return { path, search, hash };
};

/** Core's `getParams`: `a=1&a=2&b` to `{ a: ['1', '2'], b: '' }`, values left encoded. @internal */
export const getParams = (query: string): QueryValues => {
  const values: QueryValues = {};

  for (const pair of query.split('&')) {
    if (!pair) continue;

    const [key, value] = splitEqual(pair);
    const prior = Object.hasOwn(values, key) ? values[key] : undefined;

    values[key] =
      prior === undefined
        ? value
        : Array.isArray(prior)
          ? [...prior, value]
          : [prior, value];
  }

  // oxlint-disable-next-line anti-slop/no-known-value-widening -- a query's names are known only once parsed
  return values;
};
