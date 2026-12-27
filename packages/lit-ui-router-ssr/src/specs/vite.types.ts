import type { HtmlEscapedString } from 'hono/utils/html';
import type { PrerenderEntry as SitePrerenderEntry } from 'ui-router-server/vite';

import type { PagePayload, PrerenderOptions } from '../prerender.js';
import type { PrerenderEntry, PrerenderScriptOptions } from '../vite.js';

// Type-level checks on definePrerender's entry: the compile is the assertion (package `typecheck`; the umbrella tsconfig covers src/specs), and nothing here runs.

/** A page in the entry's result reads its payload report without a cast. */
export const readsPayload = async (
  entry: PrerenderEntry,
  build: Parameters<PrerenderEntry>[0],
): Promise<PagePayload | undefined> => (await entry(build)).pages[0]?.payload;

/** The entry stays a default export the build step accepts. */
export const asSiteEntry = (entry: PrerenderEntry): SitePrerenderEntry => entry;

/** The result drops the root event target, which the worker can't post back. */
export const dropsRoot: 'root' extends keyof Awaited<ReturnType<PrerenderEntry>>
  ? never
  : true = true;

type Head = NonNullable<PrerenderScriptOptions['head']>;

/** `head` reads the page's context and the settled router without a cast. */
export const readsPage: Head = ({ path, file }, router) =>
  `<title>${path} ${file} ${router.globals.current.name}</title>`;

export const awaitsHead: Head = () => Promise.resolve('<title>page</title>');

/** What `hono/html`'s `html` is typed to return. */
export const returnsEscaped: (
  escaped: HtmlEscapedString | Promise<HtmlEscapedString>,
) => Head = (escaped) => () => escaped;

// @ts-expect-error `head` returns html, not a template or a number
export const rejectsNumber: Head = () => 7;

/** `head` belongs to the script: `prerender()` itself has no such option. */
export const scriptOnly: 'head' extends keyof PrerenderOptions ? never : true =
  true;
