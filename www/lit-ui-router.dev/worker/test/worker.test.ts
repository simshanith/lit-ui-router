import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { SECURITY_HEADERS } from '../../catalog/security-headers.ts';
import worker from '../index.ts';
import { fixtureLedger } from './ledger-stub/rows.ts';
import { memoryEdge } from './memory-cache.ts';
import { FIXTURE_NOTES } from './notes-stub.ts';

// The docs worker's HTTP contract, exercised on the production code path: the
// real module (real sample-app-routes mounts, real ui-router-server fetch
// adapter, the worker's own shell aliasing / noindex / 404-page policy) with
// only the assets binding mocked. Which ASSET PATH the worker fetches is the
// assertion that replaces the old e2e body-title checks — the built
// bodies themselves stay covered by the docs suite's page-load smokes.
const ORIGIN = 'http://docs.test';

// Stand-ins for dist/: the six shell builds, the flagship 404 pages,
// and a default that plays the binding's own 404.html handling.
interface Asset {
  body: string;
  headers: HeadersInit;
}

const ASSET_TABLE = {
  '/app': { body: 'vanilla-shell', headers: { 'Content-Type': 'text/html' } },
  '/app-mobx': { body: 'mobx-shell', headers: { 'Content-Type': 'text/html' } },
  '/app-effect': {
    body: 'effect-shell',
    headers: { 'Content-Type': 'text/html' },
  },
  '/app-signals': {
    body: 'signals-shell',
    headers: { 'Content-Type': 'text/html' },
  },
  '/app-hash': { body: 'hash-shell', headers: { 'Content-Type': 'text/html' } },
  '/full-stack-app': {
    body: 'full-stack-shell',
    headers: {
      'Content-Type': 'text/html',
      'Cache-Control': 'public, max-age=0, must-revalidate',
    },
  },
  '/app/404.html': {
    body: 'vanilla-404-page',
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  },
  '/app-mobx/404.html': {
    body: 'mobx-404-page',
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  },
  '/app-effect/404.html': {
    body: 'effect-404-page',
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  },
  '/app-signals/404.html': {
    body: 'signals-404-page',
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  },
  '/releases/_notes/lit-ui-router.json': {
    body: JSON.stringify(FIXTURE_NOTES['lit-ui-router']),
    headers: { 'Content-Type': 'application/json' },
  },
} satisfies Record<string, Asset>;

const assetsByPath = new Map<string, Asset>(Object.entries(ASSET_TABLE));

const assetAt = (pathname: string): Asset | undefined =>
  assetsByPath.get(pathname);

// Every binding call is a Request built from the original — shell,
// pass-through, and the 404-page probe alike — but stay tolerant of a bare
// URL so a regression shows up as a method assertion, not a crash.
const pathnameOf = (input: Request | URL | string): string =>
  new URL(input instanceof Request ? input.url : String(input)).pathname;

const methodOf = (input: Request | URL | string): string =>
  input instanceof Request ? input.method : 'GET';

let assetCalls: string[] = [];

let assetMethods: string[] = [];

let memory = memoryEdge();

Object.defineProperty(globalThis, 'caches', {
  configurable: true,
  value: {
    get default() {
      return memory.edge.cache;
    },
  },
});

// SAFETY: the worker calls only waitUntil on its context.
// oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a plain object shares too few members with ExecutionContext for one assertion
const ctx = {
  waitUntil: (promise: Promise<unknown>) => memory.edge.waitUntil(promise),
} as unknown as ExecutionContext;

beforeEach(() => {
  assetCalls = [];
  assetMethods = [];
  memory = memoryEdge();
});

const env: Env = {
  VITE_GOOGLE_ANALYTICS_TRACKING_ID: '',
  VITE_TRACE: '',
  // SAFETY: the worker calls only the LedgerReader methods the fixture implements.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the fixture is a plain object, not a Service
  LEDGER: fixtureLedger as unknown as Env['LEDGER'],
  // SAFETY: these mounts never reach the release diffs; a call would throw on the missing method.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- an empty object shares no members with the binding
  RELEASE_DIFFS: {} as unknown as Env['RELEASE_DIFFS'],
  // SAFETY: these mounts never reach the snapshot bucket; a call would throw on the missing method.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- an empty object shares no members with the binding
  DOCS_SNAPSHOTS: {} as unknown as Env['DOCS_SNAPSHOTS'],
  ASSETS: {
    connect: () => {
      throw new Error('the assets binding has no sockets');
    },
    fetch: (input: Request | URL | string) => {
      const pathname = pathnameOf(input);
      const method = methodOf(input);
      assetCalls.push(pathname);
      assetMethods.push(method);
      const asset = assetAt(pathname);
      // Like the real binding: a HEAD answers with the headers and no body.
      const bodyOf = (body: string) => (method === 'HEAD' ? null : body);

      return Promise.resolve(
        asset
          ? new Response(bodyOf(asset.body), {
              status: 200,
              headers: asset.headers,
            })
          : new Response(bodyOf('binding-404-page'), {
              status: 404,
              headers: { 'Content-Type': 'text/html' },
            }),
      );
    },
  },
};

// Plain GETs, like the e2e requests these tests replace; the
// worker judges every request it receives (shouldHandle: () => true — it only
// runs for the run_worker_first prefixes).
// The cf type parameter is the incoming one: a bare `RequestInit` would
// narrow the Request the handler receives to the outgoing shape.
const dispatch = (
  path: string,
  init?: RequestInit<IncomingRequestCfProperties>,
) => worker.fetch(new Request(`${ORIGIN}${path}`, init), env, ctx);

const FLAGSHIPS = ['/app', '/app-mobx', '/app-effect', '/app-signals'] as const;

describe('flagship mounts (/app, /app-mobx, /app-effect, /app-signals)', () => {
  it('serves each mount its own shell at 200 for real routes, indexable', async () => {
    for (const mount of FLAGSHIPS) {
      for (const path of ['/welcome', '/contacts/1/edit']) {
        assetCalls = [];
        const res = await dispatch(`${mount}${path}`);
        assert.equal(res.status, 200, `${mount}${path}`);
        // The flagship serves its OWN build (the bindings differ) — the old
        // cy title check ("(MobX)" suffix) becomes the shell asset path.
        assert.deepEqual(assetCalls, [mount], `${mount}${path}`);
        assert.equal(await res.text(), ASSET_TABLE[mount].body);
        // A matched route names its own path canonical; flagships are indexable.
        assert.equal(
          res.headers.get('Link'),
          `<${mount}${path}>; rel="canonical"`,
        );
        assert.equal(res.headers.get('X-Robots-Tag'), null, `${mount}${path}`);
      }
    }
  });

  it('302s the mount root to /welcome — hash mode is not first-class there', async () => {
    for (const mount of FLAGSHIPS) {
      const res = await dispatch(mount);
      assert.equal(res.status, 302, mount);
      assert.equal(res.headers.get('Location'), `${mount}/welcome`, mount);
      assert.equal(res.headers.get('X-Robots-Tag'), null, mount);
    }
  });

  it('serves the per-app 404 page, re-wrapped at an honest 404', async () => {
    for (const mount of FLAGSHIPS) {
      for (const path of [
        '/definitely-not-a-route',
        '/contacts/1/edit/extra',
      ]) {
        assetCalls = [];
        const res = await dispatch(`${mount}${path}`);
        assert.equal(res.status, 404, `${mount}${path}`);
        // The miss is mount-owned: the worker asked for that app's 404 page.
        assert.deepEqual(assetCalls, [`${mount}/404.html`]);
        assert.equal(await res.text(), ASSET_TABLE[`${mount}/404.html`].body);
        // The page's own headers ride along (content-type included) …
        assert.match(
          res.headers.get('Content-Type') ?? '',
          /text\/html/,
          `${mount}${path}`,
        );
        // … but not a route, so no canonical Link, and still indexable.
        assert.equal(res.headers.get('Link'), null, `${mount}${path}`);
        assert.equal(res.headers.get('X-Robots-Tag'), null, `${mount}${path}`);
      }
    }
  });

  it('carries the request method into the 404-page fetch', async () => {
    // The page probe is built from the original request, so a HEAD miss stays
    // a HEAD at the binding: 404 headers, no body. A bare-URL fetch would
    // silently promote it to GET and hand back the whole page.
    for (const mount of ['/app', '/app-mobx']) {
      assetCalls = [];
      assetMethods = [];

      const res = await dispatch(`${mount}/definitely-not-a-route`, {
        method: 'HEAD',
      });

      assert.equal(res.status, 404, mount);
      assert.deepEqual(assetCalls, [`${mount}/404.html`], mount);
      assert.deepEqual(assetMethods, ['HEAD'], mount);
      assert.equal(res.body, null, mount);
      assert.match(res.headers.get('Content-Type') ?? '', /text\/html/, mount);
    }
  });

  it('still serves the full 404 page body on GET', async () => {
    const res = await dispatch('/app/definitely-not-a-route');
    assert.equal(res.status, 404);
    assert.deepEqual(assetMethods, ['GET']);
    assert.equal(await res.text(), ASSET_TABLE['/app/404.html'].body);
  });
});

describe('/app-hash (the hash-location demo)', () => {
  it('serves its own shell at 200 at the root, with no redirect', async () => {
    // The fragment carries the route: a 302 at the bare mount would strip it
    // on entry, so both root forms must answer 200 with the hash shell.
    for (const path of ['/app-hash', '/app-hash/']) {
      assetCalls = [];
      const res = await dispatch(path);
      assert.equal(res.status, 200, path);
      assert.deepEqual(assetCalls, ['/app-hash'], path);
      assert.equal(await res.text(), ASSET_TABLE['/app-hash'].body);
      assert.equal(res.headers.get('Location'), null, path);
      assert.equal(res.headers.get('X-Robots-Tag'), null, path);
    }
  });

  it('answers an honest 404 for deep paths a hash client never produces', async () => {
    const res = await dispatch('/app-hash/no/such/route');
    assert.equal(res.status, 404);
  });
});

describe('/not-found-naive (the soft-404 exhibit)', () => {
  it('serves the vanilla shell at 200 for everything, noindexed', async () => {
    // No routing at all — the classic SPA-host fallback, bypassing the
    // router. Every response is the aliased vanilla shell at a lying 200;
    // noindex quarantines the anti-pattern from crawlers.
    for (const path of [
      '/not-found-naive',
      '/not-found-naive/anything/at/all',
      '/not-found-naive/definitely-not-a-route',
    ]) {
      assetCalls = [];
      const res = await dispatch(path);
      assert.equal(res.status, 200, path);
      assert.deepEqual(assetCalls, ['/app'], path);
      assert.equal(await res.text(), ASSET_TABLE['/app'].body);
      assert.equal(res.headers.get('X-Robots-Tag'), 'noindex', path);
    }
  });
});

describe('/not-found-spa (the honest-404 SPA exhibit)', () => {
  it('302s the mount root to its welcome, noindexed', async () => {
    const res = await dispatch('/not-found-spa');
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('Location'), '/not-found-spa/welcome');
    assert.equal(res.headers.get('X-Robots-Tag'), 'noindex');
  });

  it('serves the aliased vanilla shell at 200 for real routes', async () => {
    for (const path of ['/welcome', '/contacts/1/edit']) {
      assetCalls = [];
      const res = await dispatch(`/not-found-spa${path}`);
      assert.equal(res.status, 200, path);
      // The exhibit has no build of its own: the mount-agnostic vanilla
      // shell serves here (shellPath aliasing), deriving its base at boot.
      assert.deepEqual(assetCalls, ['/app'], path);
      assert.equal(await res.text(), ASSET_TABLE['/app'].body);
      assert.equal(res.headers.get('X-Robots-Tag'), 'noindex', path);
    }
  });

  it('serves the shell at an honest 404 for genuine misses', async () => {
    for (const path of ['/not-found-spa/any/path', '/not-found-spa/nope']) {
      assetCalls = [];
      const res = await dispatch(path);
      assert.equal(res.status, 404, path);
      // The body IS the app shell (the `otherwise` projection — a status'd
      // shell), not a static 404 page; a 404 carries no canonical Link.
      assert.deepEqual(assetCalls, ['/app'], path);
      assert.equal(await res.text(), ASSET_TABLE['/app'].body);
      assert.equal(res.headers.get('Link'), null, path);
      assert.equal(res.headers.get('X-Robots-Tag'), 'noindex', path);
    }
  });
});

describe('/simulated-routing (the simulate-strategy exhibit)', () => {
  it('302s the root with the request search merged into the Location', async () => {
    const res = await dispatch('/simulated-routing/?flag=1');
    assert.equal(res.status, 302);
    assert.equal(
      res.headers.get('Location'),
      '/simulated-routing/welcome?flag=1',
    );
    assert.equal(res.headers.get('X-Robots-Tag'), 'noindex');
  });

  it('serves the aliased vanilla shell at 200 for a computed match', async () => {
    const res = await dispatch('/simulated-routing/welcome');
    assert.equal(res.status, 200);
    assert.deepEqual(assetCalls, ['/app']);
    assert.equal(await res.text(), ASSET_TABLE['/app'].body);
    assert.equal(res.headers.get('X-Robots-Tag'), 'noindex');
  });

  it('serves the shell at an honest 404 for a computed miss', async () => {
    const res = await dispatch('/simulated-routing/garbage');
    assert.equal(res.status, 404);
    assert.deepEqual(assetCalls, ['/app']);
    assert.equal(await res.text(), ASSET_TABLE['/app'].body);
    assert.equal(res.headers.get('X-Robots-Tag'), 'noindex');
  });
});

describe('/full-stack-app (the auth-tier exhibit)', () => {
  const SIGNED_IN = { headers: { Cookie: 'theme=dark; sample-app-auth=1' } };

  const PROTECTED = [
    '/prefs',
    '/contacts',
    '/contacts/3/edit',
    '/mymessages',
    '/mymessages/inbox/5',
    '/messages/5648b50bb5f3a0c45252f64a',
  ];

  // Every answer from the guarded mount varies by the cookie and stays out of the index.
  const assertExhibit = (res: Response, path: string) => {
    assert.equal(res.headers.get('Vary'), 'Cookie', path);
    assert.equal(res.headers.get('X-Robots-Tag'), 'noindex', path);
  };

  it('302s the mount root to its welcome for everyone', async () => {
    for (const init of [undefined, SIGNED_IN]) {
      const res = await dispatch('/full-stack-app', init);
      assert.equal(res.status, 302);
      assert.equal(res.headers.get('Location'), '/full-stack-app/welcome');
      assertExhibit(res, '/full-stack-app');
    }
  });

  it('serves its own shell at 403 for a protected url, signed out', async () => {
    for (const path of PROTECTED) {
      assetCalls = [];
      const res = await dispatch(`/full-stack-app${path}`);
      assert.equal(res.status, 403, path);
      // The cookie-mirroring build, at the requested url: no redirect, no canonical.
      assert.deepEqual(assetCalls, ['/full-stack-app'], path);
      assert.equal(await res.text(), ASSET_TABLE['/full-stack-app'].body);
      assert.equal(res.headers.get('Location'), null, path);
      assert.equal(res.headers.get('Link'), null, path);
      assert.equal(
        res.headers.get('Cache-Control'),
        'private, max-age=0, must-revalidate',
        path,
      );
      assertExhibit(res, path);
    }
  });

  it('serves the shell at 200 for a protected url with the auth cookie', async () => {
    for (const path of PROTECTED) {
      assetCalls = [];
      const res = await dispatch(`/full-stack-app${path}`, SIGNED_IN);
      assert.equal(res.status, 200, path);
      assert.deepEqual(assetCalls, ['/full-stack-app'], path);
      assert.equal(await res.text(), ASSET_TABLE['/full-stack-app'].body);
      assert.equal(
        res.headers.get('Link'),
        `</full-stack-app${path}>; rel="canonical"`,
      );
      assert.equal(
        res.headers.get('Cache-Control'),
        'private, max-age=0, must-revalidate',
        path,
      );
      assertExhibit(res, path);
    }
  });

  it('reads only its own cookie flag', async () => {
    for (const Cookie of [
      'sample-app-auth=0',
      'xsample-app-auth=1',
      'sample-app-auth=1x',
    ]) {
      const res = await dispatch('/full-stack-app/contacts', {
        headers: { Cookie },
      });

      assert.equal(res.status, 403, Cookie);
    }
  });

  it('serves public urls at 200 and unknown urls at 404, signed in or out', async () => {
    for (const init of [undefined, SIGNED_IN]) {
      for (const [path, status] of [
        ['/welcome', 200],
        ['/home', 200],
        ['/login', 200],
        ['/garbage', 404],
        ['/contacts/3/edit/extra', 404],
      ] as const) {
        assetCalls = [];
        const res = await dispatch(`/full-stack-app${path}`, init);
        assert.equal(res.status, status, path);
        assert.deepEqual(assetCalls, ['/full-stack-app'], path);
        assertExhibit(res, path);
      }
    }
  });

  it('leaves the cookie out of the other mounts', async () => {
    for (const path of ['/simulated-routing/contacts', '/app/contacts']) {
      const res = await dispatch(path);
      assert.equal(res.status, 200, path);
      assert.equal(res.headers.get('Vary'), null, path);
      assert.doesNotMatch(
        res.headers.get('Cache-Control') ?? '',
        /private/,
        path,
      );
    }
  });
});

describe('/releases (the release pages)', () => {
  it('renders the pages from the ledger, reading only the prebuilt notes from the assets binding', async () => {
    const res = await dispatch('/releases/lit-ui-router/');
    assert.equal(res.status, 200);
    assert.deepEqual(assetCalls, ['/releases/_notes/lit-ui-router.json']);
    assert.deepEqual(assetMethods, ['GET']);
    assert.match(await res.text(), /<h3 id="v1\.10\.0">/);
    assert.match(res.headers.get('Content-Type') ?? '', /text\/html/);
    assert.equal(res.headers.get('X-Robots-Tag'), null);
  });

  it('reads no notes for a package outside the catalog', async () => {
    const res = await dispatch('/releases/a-new-package/');
    assert.equal(res.status, 404);
    assert.deepEqual(assetCalls, []);
  });

  it('answers 503 when a cataloged package has no notes file', async () => {
    const res = await dispatch('/releases/ui-router-server/');
    assert.equal(res.status, 503);
    assert.deepEqual(assetCalls, ['/releases/_notes/ui-router-server.json']);
  });
});

describe('/gh (the GitHub release redirects)', () => {
  it('caches the redirect in caches.default through ctx.waitUntil', async () => {
    const path = '/gh/releases/lit-ui-router/latest';
    const first = await dispatch(path);
    await memory.settled();
    const second = await dispatch(path);

    assert.equal(first.status, 302);
    assert.equal(second.status, 302);
    assert.equal(second.headers.get('Location'), first.headers.get('Location'));
    assert.deepEqual(memory.calls, [
      `match GET ${ORIGIN}${path}`,
      `put GET ${ORIGIN}${path}`,
      `match GET ${ORIGIN}${path}`,
    ]);
    assert.deepEqual(assetCalls, []);
  });
});

describe('outside the mounts', () => {
  it('passes a mountless path straight through to the assets binding', async () => {
    // In production the worker never sees these (run_worker_first scopes it
    // to the mounts); if one ever reaches it, the binding still answers.
    const res = await dispatch('/guides/');
    assert.deepEqual(assetCalls, ['/guides/']);
    assert.equal(res.status, 404);
    assert.equal(res.headers.get('X-Robots-Tag'), null);
  });
});

describe('the security headers', () => {
  const carried = (res: Response) =>
    Object.fromEntries(
      Object.keys(SECURITY_HEADERS).map((name) => [
        name,
        res.headers.get(name),
      ]),
    );

  it('ride every worker-built response: a release page, redirects, 404s, the sitemap', async () => {
    const statuses = {
      '/releases/lit-ui-router/': 200,
      '/releases/sitemap.xml': 200,
      '/releases/lit-ui-router/latest': 302,
      '/gh/releases/lit-ui-router/latest': 302,
      '/app': 302,
      '/releases/no-such-package/': 404,
      '/app/definitely-not-a-route': 404,
      '/not-found-naive/anything': 200,
      '/releases/ui-router-server/': 503,
    };

    for (const [path, status] of Object.entries(statuses)) {
      const res = await dispatch(path);

      assert.equal(res.status, status, path);
      assert.deepEqual(carried(res), SECURITY_HEADERS, path);
    }
  });

  it('ride an edge-cached answer without being stored in it', async () => {
    const path = '/gh/releases/lit-ui-router/latest';

    await dispatch(path);
    await memory.settled();

    const hit = await memory.edge.cache.match(new Request(`${ORIGIN}${path}`));

    assert.ok(hit);
    assert.deepEqual(
      carried(hit),
      Object.fromEntries(
        Object.keys(SECURITY_HEADERS).map((name) => [name, null]),
      ),
    );
    assert.deepEqual(carried(await dispatch(path)), SECURITY_HEADERS);
  });

  it('ride a snapshot page read from the bucket', async () => {
    const withBucket = {
      ...env,
      // SAFETY: the route reads only head and get, and get only for this page.
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a two-method object shares too few members with the binding
      DOCS_SNAPSHOTS: {
        head: () => Promise.resolve(null),
        get: (key: string) =>
          Promise.resolve(
            key === 'v1/index.html'
              ? { httpEtag: '"a"', body: new Response('snapshot').body }
              : null,
          ),
      } as unknown as Env['DOCS_SNAPSHOTS'],
    };

    const page = await worker.fetch(
      new Request(`${ORIGIN}/v1/`),
      withBucket,
      ctx,
    );

    assert.equal(page.status, 200);
    assert.deepEqual(carried(page), SECURITY_HEADERS);
    assert.equal(await page.text(), 'snapshot');
  });

  // The assets binding answers with its own _headers output.
  it('fill in only what a passed-through response lacks, never a second value', async () => {
    const own = {
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "frame-ancestors 'none'",
    };

    const answers = {
      '/guides/': new Response('page', { headers: own }),
      '/assets/app.js': new Response(null, {
        status: 304,
        headers: { ...SECURITY_HEADERS, ETag: '"a"' },
      }),
    };

    const passing = {
      ...env,
      ASSETS: {
        ...env.ASSETS,
        fetch: (input: Request | URL | string) =>
          Promise.resolve(
            pathnameOf(input) === '/guides/'
              ? answers['/guides/']
              : answers['/assets/app.js'],
          ),
      },
    };

    const page = await worker.fetch(
      new Request(`${ORIGIN}/guides/`),
      passing,
      ctx,
    );

    assert.deepEqual(carried(page), { ...SECURITY_HEADERS, ...own });
    assert.equal(await page.text(), 'page');

    const unchanged = await worker.fetch(
      new Request(`${ORIGIN}/assets/app.js`),
      passing,
      ctx,
    );

    assert.equal(unchanged, answers['/assets/app.js']);
    assert.equal(unchanged.status, 304);
    assert.equal(unchanged.headers.get('ETag'), '"a"');
  });
});
