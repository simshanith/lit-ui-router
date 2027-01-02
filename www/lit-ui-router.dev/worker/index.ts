import './dom-shim.ts';

import { mounts } from 'sample-app-routes';
import { hasAuthCookie } from 'sample-app-routes/auth-cookie';
import { createServerRouter } from 'ui-router-server';
import { createFetchHandler } from 'ui-router-server/fetch';

import { serveDocsPage } from './docs-page.ts';
import type { ReleaseDiffs } from './releases/diff-data.ts';
import { isMainAliasPath, redirectMainAlias } from './main-alias.ts';
import type { LedgerReader } from './releases/ledger.ts';
import { assetNotes } from './releases/notes.ts';
import { serveReleases } from './releases/serve.ts';
import { withSecurityHeaders } from './security-headers.ts';
import { isSnapshotPath, serveSnapshot } from './snapshot.ts';

// All routing intelligence lives in ui-router-server; the ./fetch adapter
// turns a verdict into an HTTP Response. Module scope: the mount tables
// compile once per isolate.
const router = createServerRouter({
  mounts,
  simulate: () => import('ui-router-server/strategies/simulate'),
});

// Mount-agnostic shell: ONE vanilla build serves every vanilla pushState mount.
// The shell derives its <base href> from location.pathname at boot (see
// sample-app-shared's configureRouter + sample-app-routes' shellMounts), so
// /app.html renders real routes under /not-found-spa and /simulated-routing
// too — no per-prefix builds, no HTML templating. shellPath points those
// mounts at the single shell; /app-mobx, /app-effect, /app-signals, /app-hash
// and /full-stack-app keep their own builds (different bindings / location
// mode / auth cookie) and serve their own shells at the default mount -> mount path.
const VANILLA_SHELL = '/app';

const VANILLA_SHELL_MOUNTS = new Set([
  '/app',
  '/not-found-spa',
  '/simulated-routing',
]);

// Every exhibit response carries noindex: the naive rung deliberately serves
// soft-404s, and the site must not be penalized by its own teaching material.
// The generic adapter owns verdict -> HTTP; SEO policy stays the site's,
// layered on the adapter's OUTPUT — a redirect Response the adapter builds has
// no host hook, so noindex rides the request path, not a per-verdict callback.
const EXHIBITS = [
  '/not-found-naive',
  '/not-found-spa',
  '/simulated-routing',
  '/full-stack-app',
];

// Mounts with setup hooks: their answers vary by the auth cookie, per user.
const GUARDED_MOUNTS = new Set(
  Object.entries(mounts)
    .filter(([, config]) => config.setup !== undefined)
    .map(([mount]) => mount),
);

const withPrivateCache = (response: Response): Response => {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'private, max-age=0, must-revalidate');

  return new Response(response.body, { status: response.status, headers });
};

const isExhibit = (pathname: string): boolean =>
  EXHIBITS.some((m) => pathname === m || pathname.startsWith(`${m}/`));

const withNoindex = (response: Response): Response => {
  const headers = new Headers(response.headers);
  headers.set('X-Robots-Tag', 'noindex');

  return new Response(response.body, { status: response.status, headers });
};

// The not-found-naive exhibit: the classic SPA-host fallback — every path
// serves the shell at 200, no route matching at all (the soft-404 anti-pattern
// baseline, and what this site shipped before this stack). It has no mounts
// entry BY DESIGN: the rung demonstrates the ABSENCE of server routing, so it
// bypasses the router entirely rather than riding a verdict.
const NAIVE_MOUNT = '/not-found-naive';

const site = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (isSnapshotPath(url.pathname))
      return serveSnapshot(request, env.DOCS_SNAPSHOTS);

    if (isMainAliasPath(url.pathname)) return redirectMainAlias(url);

    // SAFETY: wrangler types the binding as an untyped Service; LedgerReader names the entrypoint's methods.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- an untyped Service shares no members with the RPC methods, so one assertion can't reach them
    const ledger = env.LEDGER as unknown as LedgerReader;

    // SAFETY: wrangler types the binding as an untyped Service; ReleaseDiffs names the release-diffs entrypoint's methods.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- an untyped Service shares no members with the RPC methods, so one assertion can't reach them
    const diffs = env.RELEASE_DIFFS as unknown as ReleaseDiffs;

    const notes = assetNotes(env.ASSETS, url.origin);

    const releases = await serveReleases(request, ledger, diffs, notes, {
      cache: caches.default,
      waitUntil: (promise) => ctx.waitUntil(promise),
      now: Date.now,
    });

    if (releases !== null) return releases;

    if (
      url.pathname === NAIVE_MOUNT ||
      url.pathname.startsWith(`${NAIVE_MOUNT}/`)
    ) {
      // Construct the shell request from the original so its conditional
      // headers ride along and a repeat load can still 304. The one vanilla
      // shell renders here too: at /not-found-naive its client derives the
      // matching base and shows the in-app 404 on the paths the server lied
      // 200 about — the soft-404 anti-pattern, made visible.
      const shell = await env.ASSETS.fetch(
        new Request(new URL(VANILLA_SHELL, request.url), request),
      );

      return withNoindex(shell);
    }

    // The fetch adapter fronts every routed mount: it owns status mapping,
    // mergeSearch on redirect Locations, validator stripping + status relabel
    // on status'd shells, and the canonical Link header. The host supplies the
    // asset IO (env.ASSETS), the one policy the adapter can't know (the real
    // 404 page), and — for the vanilla pushState family — the shell aliasing:
    // those mounts share one base-agnostic build, so they all resolve to it.
    const handler = createFetchHandler(router, {
      // Vanilla pushState mounts share the single base-agnostic build; the rest
      // keep the default mount -> mount (their own shell at <mount>.html).
      shellPath: (mount) =>
        VANILLA_SHELL_MOUNTS.has(mount) ? VANILLA_SHELL : mount,
      // The adapter hands over a shell Request already rewritten to shellPath
      // and (for a status'd shell) stripped of validators — the host's job is
      // the raw asset fetch; the adapter owns the relabel and Link on the way
      // out. Deep-link revalidations still 304: a non-status'd shell request
      // carries the conditional headers along from the original.
      serveShell: async (mount, shellRequest) => {
        const shell = await env.ASSETS.fetch(shellRequest);

        return GUARDED_MOUNTS.has(mount) ? withPrivateCache(shell) : shell;
      },
      // Read only for the mount with setup (/full-stack-app): the cookie its
      // build mirrors sign-in into, since sessionStorage never reaches a GET.
      locals: (req) => ({
        authenticated: hasAuthCookie(req.headers.get('Cookie')),
      }),
      vary: ['Cookie'],
      // Mount-owned miss: serve that app's 404 page re-wrapped at an honest
      // 404; anything but the page itself (or an asset with no 404.html) falls
      // through to the assets binding's own 404.html handling.
      serveNotFound: async (mount, req) => {
        // Built from the original request, like the naive branch above: a bare
        // URL would make the binding a fresh GET, so a HEAD miss came back
        // with a full body and conditional headers never reached the binding.
        const page = await env.ASSETS.fetch(
          new Request(new URL(`${mount}/404.html`, req.url), req),
        );

        return page.status === 200
          ? new Response(page.body, {
              status: 404,
              headers: new Headers(page.headers),
            })
          : env.ASSETS.fetch(request);
      },
      // The worker runs FIRST for the mount prefixes (wrangler
      // run_worker_first) and real assets live at /assets, never under a
      // mount — so it judges every request that reaches it, not just
      // navigations.
      shouldHandle: () => true,
    });

    const response = await handler(request);

    // null is the adapter's pass-through: a notFound without a mount (the path
    // isn't this router's), which leaves the docs pages.
    if (response === null) return serveDocsPage(request, env.ASSETS);

    // Quarantine the teaching exhibits from crawlers, layered on the adapter's
    // output (the redirect Response it builds has no host hook of its own).
    return isExhibit(url.pathname) ? withNoindex(response) : response;
  },
} satisfies ExportedHandler<Env>;

export default {
  // Added on the way out, after the edge cache: a stored entry never pins an old header set.
  fetch: async (request, env, ctx) =>
    withSecurityHeaders(await site.fetch(request, env, ctx)),
} satisfies ExportedHandler<Env>;
