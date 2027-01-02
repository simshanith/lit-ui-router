import { Context, Option, Schema } from 'effect';
import type { RawParams } from 'ui-router-runtime';
import type { MemoryHistory } from 'ui-router-runtime/location/memory-history';

import { type AppRouter, START_STATE, START_URL } from './router.ts';

/** What the app saves between launches, as JSON. */
const SavedSession = Schema.Struct({
  history: Schema.Struct({
    entries: Schema.Array(Schema.Struct({ url: Schema.String })),
    index: Schema.Int,
  }).check(Schema.makeFilter(({ entries, index }) => index in entries)),
  /** The link that launched the saved session: the system reports it again when it recreates the app. */
  launchUrl: Schema.NullOr(Schema.String),
});

export type SavedSession = typeof SavedSession.Type;

/** Where the app keeps its session; a device app backs it with its own storage. */
export class SessionStorage extends Context.Service<
  SessionStorage,
  {
    readonly read: () => string | null;
    readonly write: (session: string) => void;
    readonly clear: () => void;
  }
>()('hellogalaxy/SessionStorage') {}

const SCHEME = 'hellogalaxy:/';

// `null` only for a malformed escape, such as `%E0%A4%A`, which `match()` throws for: `otherwise` matches the rest.
const match = (router: AppRouter, url: string) => {
  const [path] = url.split(/[?#]/);

  try {
    // The states' urls end without a slash.
    return router.urlService.match({ path: path.replace(/\/$/, '') });
  } catch {
    return null;
  }
};

/** The saved session, or `null` when there is none or the router can't read it: a damaged save must not stop the launch. */
export const readSession = (
  router: AppRouter,
  text: string | null,
): SavedSession | null =>
  Schema.decodeUnknownOption(Schema.fromJsonString(SavedSession))(text).pipe(
    Option.filter(({ history }) =>
      history.entries.every(({ url }) => match(router, url) !== null),
    ),
    Option.getOrNull,
  );

/**
 * The router url of a deep link such as `hellogalaxy://galaxy/stars/vega`, or
 * `null` when no state has it. Written as the router writes it, so every link
 * to the start screen gives `START_URL`, as does one to the parent that
 * redirects there.
 */
export const linkedUrl = (router: AppRouter, link: string): string | null => {
  if (!link.startsWith(`${SCHEME}/`)) return null;

  const found = match(router, link.slice(SCHEME.length));

  // `otherwise` matches every url, so ask for a state's own rule.
  if (found?.rule.type !== 'STATE') return null;

  const { state, urlMatcher } = found.rule;

  if ((state?.self.redirectTo ?? state?.name) === START_STATE) return START_URL;

  // SAFETY: a state rule's match is the params its url matcher returned.
  return urlMatcher?.format(found.match as RawParams) ?? null;
};

// Back from a screen opened cold goes to the start screen, as if the user had come that way.
const seed = (url: string): MemoryHistory =>
  url === START_URL
    ? { entries: [{ url }], index: 0 }
    : { entries: [{ url: START_URL }, { url }], index: 1 };

/** The history a launch starts with: a new link's, else the saved one, else none. */
export const launchHistory = (
  router: AppRouter,
  launchUrl: string | null,
  saved: SavedSession | null,
): MemoryHistory | undefined => {
  const isNewLink = launchUrl !== null && launchUrl !== saved?.launchUrl;
  const url = isNewLink ? linkedUrl(router, launchUrl) : null;

  return url === null ? saved?.history : seed(url);
};
