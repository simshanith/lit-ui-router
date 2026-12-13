// On its own `./state-table/app` subpath, like each module's table; its one import is urlPattern's data-only entry.
import { urlPattern } from 'ui-router-server/url-pattern';
import type { StateData } from '../requiresAuth.ts';

/**
 * The eagerly registered states, plus a future state for each lazy module at
 * the url and parent its root row gives it.
 */
export const appTable = [
  { name: 'app', redirectTo: 'welcome' },
  { name: 'welcome', parent: 'app', url: '/welcome' },
  { name: 'home', parent: 'app', url: '/home' },
  { name: 'login', parent: 'app', url: '/login', resolves: ['returnTo'] },
  {
    name: 'notFound',
    parent: 'app',
    params: { attemptedPath: null },
    resolves: ['attemptedPath'],
  },
  // Not upstream: a folder-independent message link, matched by URLPattern on the client and the server.
  {
    name: 'messagePermalink',
    parent: 'app',
    url: urlPattern('/messages/:messageId'),
    data: { requiresAuth: true } satisfies StateData,
  },
  { name: 'contacts.**', parent: 'app', url: '/contacts' },
  { name: 'prefs.**', parent: 'app', url: '/prefs' },
  { name: 'mymessages.**', parent: 'app', url: '/mymessages' },
] as const;
