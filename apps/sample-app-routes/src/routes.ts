/**
 * The sample apps' server-routing projection: route table, redirect table,
 * and the mount config feeding ui-router-server's createServerRouter. Data,
 * plus the one guard /full-stack-app's setup registers — every matching and
 * redirect decision lives in the package.
 */
import { locals } from 'ui-router-server';
import type {
  MountConfig,
  RedirectRule,
  RouteDeclaration,
} from 'ui-router-server';
import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';

import { requiresAuth } from './requiresAuth.ts';
import { stateTable } from './stateTable/index.ts';

declare module 'ui-router-server' {
  interface Locals {
    /** The /full-stack-app build's auth cookie, as the worker read it. */
    authenticated: boolean;
  }
}

type Row = (typeof stateTable)[number];

// MountConfig takes any string; these narrow the mounts' targets to table states.
type StateName = Exclude<Row['name'], `${string}.**`>;

// The client's own state table, less the future states its modules replace.
export const routes: RouteDeclaration[] = stateTable.filter(
  (row): row is Extract<Row, { name: StateName }> => !row.name.endsWith('.**'),
);

const notFound = { state: 'notFound' } as const satisfies { state: StateName };

// Mirrors router.config.ts: the app root has no state url; a when(/^\/?$/)
// rule routes it to welcome. Its otherwise() -> notFound rule is deliberately
// NOT projected for the flagship mounts: unknown paths stay notFound verdicts
// (the not-found-static pattern) — 404 views stay out of entrance analytics
// and scanners get a few bytes; shell-at-404 is the /not-found-spa exhibit.
export const redirects: (RedirectRule & { to: StateName })[] = [
  { pattern: /^\/?$/, to: 'welcome' },
];

// 'matcher': the tables above are pure data, so the dependency-free tier
// suffices. Routing the client decides conditionally (mymessages' DSR
// default, requiresAuth) is deliberately absent — the server must not pick a
// winner. A rule that needs hooks moves to a 'simulate' mount's setup, as
// /full-stack-app's requiresAuth does; resolves don't run there yet.
const app: MountConfig = {
  routes,
  redirects,
  strategy: 'matcher',
  urlPattern: urlPatternCompiler,
};

// The not-found-spa exhibit: an honest-404 SPA. It is the flagship mount plus
// one difference — the miss. Real routes and the root redirect earn a shell-200
// (the shell derives its base from location.pathname at boot — see shellMounts
// and sample-app-shared's configureRouter — so ONE vanilla build matches deep
// links here), while the `otherwise` projection serves the app shell at an
// honest 404 for genuine misses; the client boots at the retained url and
// renders the rich in-app notFound state. The flagship carries no `otherwise`,
// so its miss is a static 404 page instead (see the fetch adapter's verdict
// mapping: an `otherwise` state is a status'd shell).
const notFoundSpaDemo: MountConfig = {
  ...app,
  otherwise: notFound,
};

// The simulated-routing exhibit: full router semantics server-side — the
// same tables, but every verdict computed by replaying the url through a
// headless @uirouter/core router (redirect rules and otherwise ride; setup
// hooks would too, and resolves don't yet). The shell derives its base from location.pathname
// at boot (see shellMounts), so the same vanilla build renders the very route
// the server computed; noindex (worker) still quarantines it from crawlers.
const simulatedRoutingDemo: MountConfig = {
  routes,
  redirects,
  strategy: 'simulate',
  urlPattern: urlPatternCompiler,
  otherwise: notFound,
  prewarm: 1,
};

// The full-stack-app exhibit: the simulated-routing mount plus the client's
// own requiresAuth hook, reading the request's auth cookie through locals
// instead of sessionStorage. A signed-out request for a protected state lands
// on login with the url unmoved, so `denied` answers the shell at 403 there;
// the client's hook then shows the login view at that url.
const fullStackAppDemo: MountConfig = {
  ...simulatedRoutingDemo,
  denied: { state: 'login' } satisfies { state: StateName },
  setup(router) {
    router.transitionService.onBefore(
      requiresAuth,
      (transition) =>
        locals(transition)?.authenticated
          ? undefined
          : transition.router.stateService.target('login', undefined, {
              location: false,
            }),
      { priority: 10 },
    );
  },
};

// The hash-location demo: a hash client keeps the whole route in the fragment,
// so the server only ever sees the bare mount — and it MUST serve the shell at
// 200 there. A redirect at the root (the flagship's `/` -> welcome rule) would
// 302 the mount, and a 302 sends the browser to a new path, stripping the
// route the hash client entered with; that is exactly why hash mode is not
// first-class at the flagship mounts. A single url-less-prefix root route
// (`url: ''`) matches the empty subpath to a shell verdict with no redirect;
// `strict: false` extends it to the trailing-slash form (`/app-hash/`). Deep
// paths never occur under a hash client, so they stay honest 404s.
const hashDemo: MountConfig = {
  routes: [{ name: 'root', url: '' }],
  config: { strict: false },
};

/**
 * All four sample apps run the same route tree, each under its own mount
 * (not-found-static); the demo mounts exhibit the not-found-spa,
 * simulated-routing and full-stack-app rungs (not-found-naive lives worker-side — it is the
 * absence of routing config), and /app-hash the hash-location shape (shell at
 * the root, no redirect, so the fragment survives entry).
 */
export const mounts = {
  '/app': app,
  '/app-mobx': app,
  '/app-effect': app,
  '/app-signals': app,
  '/app-hash': hashDemo,
  '/not-found-spa': notFoundSpaDemo,
  '/simulated-routing': simulatedRoutingDemo,
  '/full-stack-app': fullStackAppDemo,
} satisfies Record<string, MountConfig>;

// The prefixes the mount-agnostic shell derives its base from live in
// ./shellMounts.ts (a dependency-free `./shell-mounts` subpath, so the client
// can import them without this module's ui-router-server types). The routes
// test pins that list as an exact mirror of these keys plus /not-found-naive.
