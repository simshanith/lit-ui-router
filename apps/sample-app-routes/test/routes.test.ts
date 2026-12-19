import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createServerRouter, diagnoseMounts } from 'ui-router-server';
import { urlPatternOf } from 'ui-router-server/url-pattern';
import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';

import { authCookie, hasAuthCookie } from '../src/authCookie.ts';
import { requiresAuth } from '../src/requiresAuth.ts';
import { mounts, routes } from '../src/routes.ts';
import { shellMounts } from '../src/shellMounts.ts';
import { stateTable } from '../src/stateTable/index.ts';

// The app's contract tests: its own tables, resolved through the package
// API, produce the verdicts the worker will serve. Matching mechanics are
// the package's tests' job; these pin the tables.
const router = createServerRouter({
  mounts,
  simulate: () => import('ui-router-server/strategies/simulate'),
});

for (const mount of ['/app', '/app-mobx', '/app-effect', '/app-signals']) {
  describe(`${mount} verdicts`, () => {
    it('serves the shell for static and parameterized routes', async () => {
      for (const path of [
        '/welcome',
        '/home',
        '/login',
        '/prefs',
        '/contacts',
        '/contacts/3',
        '/contacts/3/edit',
        '/contacts/new',
        '/mymessages',
        '/mymessages/compose',
        '/mymessages/inbox',
        '/mymessages/inbox/5',
        '/messages/5648b50bb5f3a0c45252f64a',
      ]) {
        assert.deepEqual(
          await router.resolve(`${mount}${path}`),
          { kind: 'shell', mount },
          `${mount}${path}`,
        );
      }
    });

    it('reports notFound for paths no state url matches', async () => {
      // Deliberately NOT the shell-404 projection: flagship 404s stay static
      // pages — byte-identical 404/200 shell bodies read as soft-404s to
      // crawlers, and an SPA booting on missing pages muddies entrance
      // analytics. The /not-found-spa exhibit below demonstrates the other
      // pattern.
      for (const path of [
        '/definitely-not-a-route',
        '/welcome/nope',
        '/welcome/',
        '/welcomeextra',
        '/contacts/3/edit/extra',
        '/mymessages/inbox/5/extra',
        '/messages',
        '/messages/',
        '/messages/5/extra',
      ]) {
        assert.deepEqual(
          await router.resolve(`${mount}${path}`),
          { kind: 'notFound', mount },
          `${mount}${path}`,
        );
      }
    });

    // The slashless pin is counterfactual in production: run_worker_first
    // deliberately excludes bare /app — every docs link uses it, and routing
    // it through the worker would make each one pay a 302 and rewrite
    // hash-mode entries. The verdict is pinned so the exclusion stays a
    // wrangler.jsonc choice, not a package behavior.
    it('redirects the app root to welcome, with and without the slash', async () => {
      for (const path of ['', '/']) {
        assert.deepEqual(
          await router.resolve(`${mount}${path}`),
          {
            kind: 'redirect',
            mount,
            location: `${mount}/welcome`,
            status: 302,
          },
          `${mount}${path}`,
        );
      }
    });

    it('never redirects the redirect target (no self-redirect)', async () => {
      assert.equal((await router.resolve(`${mount}/welcome`)).kind, 'shell');
    });

    it('does not preempt client-conditional redirects (mymessages DSR)', async () => {
      // The client's DSR default and requiresAuth hook compete based on
      // client-side auth state, so the server must not pick a winner.
      assert.deepEqual(await router.resolve(`${mount}/mymessages`), {
        kind: 'shell',
        mount,
      });
    });
  });
}

describe('/app-hash verdicts (the hash-location demo)', () => {
  it('serves the shell at the mount root, with and without the slash', async () => {
    // A hash client keeps the whole route in the fragment, so the server only
    // ever sees the bare mount and must serve the shell there with NO redirect
    // (a 302 would strip the fragment's route on entry — the reason hash mode
    // is not first-class at the flagship mounts). strict:false pins the
    // trailing-slash form to the same shell verdict.
    for (const path of ['', '/']) {
      assert.deepEqual(
        await router.resolve(`/app-hash${path}`),
        { kind: 'shell', mount: '/app-hash' },
        `/app-hash${path}`,
      );
    }
  });

  it('reports notFound for deep paths (a hash client never produces them)', async () => {
    for (const path of ['/welcome', '/contacts/3', '/no/such/route']) {
      assert.deepEqual(
        await router.resolve(`/app-hash${path}`),
        { kind: 'notFound', mount: '/app-hash' },
        `/app-hash${path}`,
      );
    }
  });
});

describe('/not-found-spa verdicts (the not-found-spa exhibit)', () => {
  // The flagship shape plus one difference — the miss. Real routes and the
  // root redirect earn a shell-200 (the mount-agnostic shell derives its base
  // at boot, so the client matches deep links here from the shared build);
  // only a genuine miss serves the app shell at an honest 404 (the `otherwise`
  // projection — a status'd shell), where the client renders its in-app 404.
  it('redirects the mount root to welcome, with and without the slash', async () => {
    for (const path of ['', '/']) {
      assert.deepEqual(
        await router.resolve(`/not-found-spa${path}`),
        {
          kind: 'redirect',
          mount: '/not-found-spa',
          location: '/not-found-spa/welcome',
          status: 302,
        },
        `/not-found-spa${path}`,
      );
    }
  });

  it('serves the shell at 200 for real routes', async () => {
    for (const path of ['/welcome', '/contacts/3', '/contacts/3/edit']) {
      assert.deepEqual(
        await router.resolve(`/not-found-spa${path}`),
        { kind: 'shell', mount: '/not-found-spa' },
        `/not-found-spa${path}`,
      );
    }
  });

  it('serves the shell at an honest 404 for genuine misses', async () => {
    for (const path of ['/garbage', '/welcome/nope', '/contacts/3/edit/x']) {
      assert.deepEqual(
        await router.resolve(`/not-found-spa${path}`),
        { kind: 'shell', mount: '/not-found-spa', status: 404 },
        `/not-found-spa${path}`,
      );
    }
  });
});

describe('/simulated-routing verdicts (the simulate-strategy exhibit)', () => {
  it('is configured to compute verdicts by transition simulation, prewarmed', () => {
    assert.equal(mounts['/simulated-routing'].strategy, 'simulate');
    assert.equal(mounts['/simulated-routing'].prewarm, 1);
  });

  it('computes the same table-driven verdicts through a headless router', async () => {
    // Same tables as the flagships, replayed through @uirouter/core: the
    // root redirect comes from a real when() rule firing in a transition,
    // the 404 from a real otherwise() settling on the notFound state.
    assert.deepEqual(await router.resolve('/simulated-routing/'), {
      kind: 'redirect',
      mount: '/simulated-routing',
      location: '/simulated-routing/welcome',
      status: 302,
    });
    assert.deepEqual(await router.resolve('/simulated-routing/welcome'), {
      kind: 'shell',
      mount: '/simulated-routing',
    });
    assert.deepEqual(await router.resolve('/simulated-routing/contacts/3'), {
      kind: 'shell',
      mount: '/simulated-routing',
    });
    assert.deepEqual(await router.resolve('/simulated-routing/messages/5'), {
      kind: 'shell',
      mount: '/simulated-routing',
    });
    assert.deepEqual(await router.resolve('/simulated-routing/garbage'), {
      kind: 'shell',
      mount: '/simulated-routing',
      status: 404,
    });
  });
});

describe('/full-stack-app verdicts (the auth-tier exhibit)', () => {
  const as = (authenticated: boolean) => ({
    locals: () => ({ authenticated }),
  });

  const verdicts = async (authenticated: boolean, paths: string[]) =>
    Promise.all(
      paths.map(
        async (path) =>
          [
            path,
            await router.resolve(`/full-stack-app${path}`, as(authenticated)),
          ] as const,
      ),
    );

  const PROTECTED = [
    '/prefs',
    '/contacts',
    '/contacts/3',
    '/contacts/3/edit',
    '/contacts/new',
    '/mymessages',
    '/mymessages/compose',
    '/mymessages/inbox/5',
    '/messages/5648b50bb5f3a0c45252f64a',
  ];

  it('is the simulated-routing mount plus a guard and a denied state', () => {
    const { setup, denied, ...rest } = mounts['/full-stack-app'];

    assert.deepEqual(rest, mounts['/simulated-routing']);
    assert.deepEqual(denied, { state: 'login' });
    assert.ok(setup);
  });

  it('answers a protected url signed out with the shell at 403, in place', async () => {
    for (const [path, verdict] of await verdicts(false, PROTECTED)) {
      assert.deepEqual(
        verdict,
        { kind: 'shell', mount: '/full-stack-app', status: 403 },
        path,
      );
    }
  });

  it('answers a protected url signed in with the shell at 200', async () => {
    for (const [path, verdict] of await verdicts(true, PROTECTED)) {
      assert.deepEqual(
        verdict,
        { kind: 'shell', mount: '/full-stack-app' },
        path,
      );
    }
  });

  it('answers public and unknown urls alike, signed in or out', async () => {
    for (const authenticated of [false, true]) {
      assert.deepEqual(
        Object.fromEntries(
          await verdicts(authenticated, ['', '/welcome', '/login', '/garbage']),
        ),
        {
          '': {
            kind: 'redirect',
            mount: '/full-stack-app',
            location: '/full-stack-app/welcome',
            status: 302,
          },
          '/welcome': { kind: 'shell', mount: '/full-stack-app' },
          '/login': { kind: 'shell', mount: '/full-stack-app' },
          '/garbage': { kind: 'shell', mount: '/full-stack-app', status: 404 },
        },
        `authenticated: ${authenticated}`,
      );
    }
  });

  it('flags the module roots the client guards; their children inherit it', () => {
    const guarded = routes
      .filter((row) => requiresAuth.to('data' in row ? row : undefined))
      .map((row) => row.name);

    assert.deepEqual(guarded, [
      'messagePermalink',
      'contacts',
      'mymessages',
      'prefs',
    ]);
  });
});

describe('the auth cookie', () => {
  it('is read only as its exact name and value', () => {
    const flag = `${authCookie.name}=${authCookie.value}`;

    assert.equal(hasAuthCookie(flag), true);
    assert.equal(hasAuthCookie(`a=b; ${flag}`), true);
    assert.equal(hasAuthCookie(`a=b;${flag};c=d`), true);

    for (const header of [
      null,
      '',
      `${authCookie.name}=0`,
      `x${flag}`,
      `${flag}x`,
    ])
      assert.equal(hasAuthCookie(header), false, String(header));
  });

  it('is scoped to the mount that reads it', () => {
    assert.ok(mounts[authCookie.path].setup);
  });
});

describe('the shared state table', () => {
  it('is the flagship route table, less the future states', () => {
    assert.deepEqual(
      routes,
      stateTable.filter((row) => !row.name.endsWith('.**')),
    );
  });

  it("places each future state at its module root's url and parent", () => {
    const placement = (row: (typeof stateTable)[number]) => ({
      url: 'url' in row ? row.url : undefined,
      parent: 'parent' in row ? row.parent : undefined,
    });

    const futures = stateTable.filter((row) => row.name.endsWith('.**'));

    assert.notEqual(futures.length, 0);

    for (const future of futures) {
      const name = future.name.slice(0, -'.**'.length);
      const root = stateTable.find((row) => row.name === name);

      assert.ok(root, `${future.name}: no '${name}' row`);
      assert.deepEqual(placement(future), placement(root), future.name);
    }
  });
});

describe('the URLPattern state (messagePermalink)', () => {
  it('declares a urlPattern() url, matched by every mount that serves the table', () => {
    const row = routes.find((route) => route.name === 'messagePermalink');

    assert.deepEqual(urlPatternOf(row?.url), {
      pathname: '/messages/:messageId',
      query: [],
    });

    for (const [base, config] of Object.entries(mounts))
      if (config.routes.includes(row!))
        assert.equal(config.urlPattern, urlPatternCompiler, base);
  });
});

describe('mounts', () => {
  it('serve every bare base without a 404', () => {
    assert.deepEqual(diagnoseMounts(router), []);
  });

  it('cover all four sample apps with the shared route table, plus the exhibits', () => {
    assert.deepEqual(Object.keys(mounts), [
      '/app',
      '/app-mobx',
      '/app-effect',
      '/app-signals',
      '/app-hash',
      '/not-found-spa',
      '/simulated-routing',
      '/full-stack-app',
    ]);

    for (const mount of [
      '/app',
      '/app-mobx',
      '/app-effect',
      '/app-signals',
    ] as const) {
      assert.equal(mounts[mount].routes, routes);
    }
  });

  it('own nothing outside their bases', async () => {
    for (const path of ['/', '/guides/', '/appx', '/app-mob']) {
      assert.deepEqual(await router.resolve(path), { kind: 'notFound' }, path);
    }
  });

  it("'/app' does not shadow the sibling app mounts", async () => {
    for (const mount of ['/app-mobx', '/app-effect', '/app-signals']) {
      assert.deepEqual(await router.resolve(`${mount}/welcome`), {
        kind: 'shell',
        mount,
      });
    }
  });
});

describe('shellMounts (mount-agnostic shell base derivation)', () => {
  it('exactly mirrors the routed mounts plus the naive exhibit', () => {
    // The client derives its <base href> by matching location.pathname against
    // shellMounts, so it must list every routed mount (a shell served at a
    // prefix it doesn't know derives no base and 404s every deep link there)
    // and nothing stale. /not-found-naive has no MountConfig — the worker
    // serves it with routing OFF — so it is the one entry outside `mounts`.
    assert.deepEqual(
      [...shellMounts].sort(),
      [...Object.keys(mounts), '/not-found-naive'].sort(),
    );
    assert.equal(Object.hasOwn(mounts, '/not-found-naive'), false);
  });
});
