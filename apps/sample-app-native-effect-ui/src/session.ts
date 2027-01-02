import { Context } from 'effect';
import type { MemoryHistory } from 'ui-router-runtime/location/memory-history';

import { type AppRouter, START_URL } from './router.ts';

/** What the app saves between launches, as JSON. */
export interface SavedSession {
  readonly history: MemoryHistory;
  /** The link that launched the saved session: the system reports it again when it recreates the app. */
  readonly launchUrl: string | null;
}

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

/** The router url of a deep link such as `hellogalaxy://galaxy/stars/vega`, or `null` when no state has it. */
export const linkedUrl = (router: AppRouter, link: string): string | null => {
  if (!link.startsWith(`${SCHEME}/`)) return null;

  const url = link.slice(SCHEME.length);
  const [path] = url.split(/[?#]/);

  // `otherwise` matches every url, so ask for a state's own rule.
  return router.urlService.match({ path })?.rule.type === 'STATE' ? url : null;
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
