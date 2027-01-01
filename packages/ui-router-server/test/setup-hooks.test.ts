import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';

import type {
  HookResult,
  StateObject,
  Transition,
  UIRouter,
} from '@uirouter/core';
import { Hono } from 'hono';

import { locals } from '../src/index.ts';
import type {
  MountConfig,
  RouteDeclaration,
  ServerRouter,
  Verdict,
} from '../src/index.ts';
import { createConnectMiddleware } from '../src/connect.ts';
import type { ConnectRequest } from '../src/connect.ts';
import { createFetchHandler } from '../src/fetch.ts';
import { serverRouterHono } from '../src/hono.ts';
import { isGuardedVerdict } from '../src/guard-marks.ts';
import { prerender } from '../src/prerender.ts';
import { routerKind, routerPrototypes } from './router-kind.ts';
import { createServerRouter, simulate } from './server-router.ts';

declare module '../src/index.ts' {
  interface Locals {
    authenticated?: boolean;
  }
}

// The sample apps' shape: requiresAuth rides on the rows as data, and children inherit it.
const routes = [
  { name: 'welcome', url: '/welcome' },
  { name: 'login', url: '/login' },
  { name: 'contacts', url: '/contacts', data: { requiresAuth: true } },
  { name: 'contacts.contact', url: '/:contactId' },
  {
    name: 'mymessages',
    url: '/mymessages',
    data: { requiresAuth: true },
    redirectTo: 'contacts',
  },
  { name: 'modal' },
  { name: 'notFound' },
] as const satisfies readonly RouteDeclaration[];

// The client's requiresAuth hook, typed against core, with AuthService swapped for the request's locals.
const requiresAuth = {
  criteria: {
    to: (state: StateObject | undefined) =>
      // SAFETY: StateObject.data is `any`; the rows set requiresAuth as a boolean
      Boolean(
        (state?.data as { requiresAuth?: boolean } | undefined)?.requiresAuth,
      ),
  },
  callback: (transition: Transition) =>
    locals(transition)?.authenticated
      ? undefined
      : transition.router.stateService.target('login', undefined, {
          location: false,
        }),
};

interface Built {
  router: ServerRouter;
  builds: () => number;
}

const build = (extra: Partial<MountConfig> = {}): Built => {
  let builds = 0;

  const mount: MountConfig = {
    routes,
    redirects: [{ pattern: /^\/?$/, to: 'welcome' }],
    otherwise: { state: 'notFound' },
    strategy: 'simulate',
    setup(router) {
      builds += 1;
      router.transitionService.onBefore(
        requiresAuth.criteria,
        requiresAuth.callback,
        { priority: 10 },
      );
    },
    ...extra,
  };

  return {
    router: createServerRouter({ mounts: { '/app': mount } }),
    builds: () => builds,
  };
};

const signedIn = { locals: () => ({ authenticated: true }) };

const signedOut = { locals: () => ({ authenticated: false }) };

const shell: Verdict = { kind: 'shell', mount: '/app' };

const forbidden: Verdict = { kind: 'shell', mount: '/app', status: 403 };

const notFound: Verdict = { kind: 'shell', mount: '/app', status: 404 };

const toLogin: Verdict = {
  kind: 'redirect',
  mount: '/app',
  location: '/app/login',
  status: 302,
};

describe('setup hooks, redirect mode (the default)', () => {
  const { router } = build();

  it('redirects a signed-out request to the guard target', async () => {
    assert.deepEqual(await router.resolve('/app/contacts', signedOut), toLogin);
  });

  it('serves the shell to a signed-in request', async () => {
    assert.deepEqual(await router.resolve('/app/contacts', signedIn), shell);
  });

  it('treats a request with no locals as signed out', async () => {
    assert.deepEqual(await router.resolve('/app/contacts'), toLogin);
  });

  it('guards a child through the data it inherits', async () => {
    assert.deepEqual(
      await router.resolve('/app/contacts/7', signedOut),
      toLogin,
    );
    assert.deepEqual(await router.resolve('/app/contacts/7', signedIn), shell);
  });

  it('serves the guard target itself as a page', async () => {
    assert.deepEqual(await router.resolve('/app/login', signedOut), shell);
  });

  it('runs the onBefore guard ahead of a data redirectTo', async () => {
    assert.deepEqual(
      await router.resolve('/app/mymessages', signedOut),
      toLogin,
    );
    assert.deepEqual(await router.resolve('/app/mymessages', signedIn), {
      kind: 'redirect',
      mount: '/app',
      location: '/app/contacts',
      status: 302,
    });
  });

  it('answers an unknown path with otherwise, signed in or not', async () => {
    assert.deepEqual(await router.resolve('/app/nope', signedOut), notFound);
    assert.deepEqual(await router.resolve('/app/nope', signedIn), notFound);
  });

  it('keeps pattern rules ahead of the transition', async () => {
    assert.deepEqual(await router.resolve('/app', signedOut), {
      kind: 'redirect',
      mount: '/app',
      location: '/app/welcome',
      status: 302,
    });
  });

  it("answers 302 whatever the requested state's redirectStatusCode", async () => {
    const { router: permanent } = build({
      routes: routes.map((route) =>
        route.name === 'contacts'
          ? { ...route, redirectStatusCode: 308 as const }
          : route,
      ),
    });

    assert.deepEqual(
      await permanent.resolve('/app/contacts', signedOut),
      toLogin,
    );
  });

  it('serves the shell when the guard lands on a url-less state', async () => {
    const { router: modal } = build({
      setup(built) {
        built.transitionService.onBefore(requiresAuth.criteria, (transition) =>
          transition.router.stateService.target('modal', undefined, {
            location: false,
          }),
        );
      },
    });

    const verdict = await modal.resolve('/app/contacts', signedOut);

    assert.deepEqual(verdict, shell);
    assert.equal(isGuardedVerdict(verdict), true);
  });

  it('marks a redirect from a hook a guard registers on its transition', async () => {
    const { router: local } = build({
      setup(built) {
        built.transitionService.onBefore(
          requiresAuth.criteria,
          // Typed against core, whose transitions take their own hooks.
          (transition: Transition) => {
            transition.onStart({}, () =>
              transition.router.stateService.target('login'),
            );
          },
        );
      },
    });

    const verdict = await local.resolve('/app/contacts', signedOut);

    assert.deepEqual(verdict, toLogin);
    assert.equal(isGuardedVerdict(verdict), true);
  });

  it('marks the 404 of a guard that lands on the otherwise state', async () => {
    const { router: hidden } = build({
      setup(built) {
        built.transitionService.onBefore(requiresAuth.criteria, (transition) =>
          locals(transition)?.authenticated
            ? undefined
            : transition.router.stateService.target('notFound', undefined, {
                location: false,
              }),
        );
      },
    });

    const verdict = await hidden.resolve('/app/contacts', signedOut);

    assert.deepEqual(verdict, notFound);
    assert.equal(isGuardedVerdict(verdict), true);
    assert.equal(
      isGuardedVerdict(await hidden.resolve('/app/nope', signedOut)),
      false,
    );
    assert.deepEqual(await hidden.resolve('/app/contacts', signedIn), shell);
  });

  it("answers a pattern rule into a guarded state with the guard, not the landing's slash", async () => {
    const { router: legacy } = build({
      redirects: [
        { pattern: /^\/?$/, to: 'welcome' },
        { pattern: '/old', to: 'contacts' },
      ],
      config: { strict: false, trailingSlash: { pages: 'always' } },
    });

    const verdict = await legacy.resolve('/app/old', signedOut);

    assert.equal(verdict.kind, 'redirect');
    assert.equal(isGuardedVerdict(verdict), true);
    assert.deepEqual(await legacy.resolve('/app/old', signedIn), {
      kind: 'redirect',
      mount: '/app',
      location: '/app/contacts/',
      status: 302,
    });
  });

  it('redirects a signed-out unknown path under a guard that matches the otherwise state', async () => {
    const { router: blanket } = build({
      setup(built) {
        built.transitionService.onBefore(
          { to: (state) => state?.name !== 'login' },
          requiresAuth.callback,
        );
      },
    });

    const verdict = await blanket.resolve('/app/nope', signedOut);

    assert.deepEqual(verdict, toLogin);
    assert.equal(isGuardedVerdict(verdict), true);
    assert.deepEqual(await blanket.resolve('/app/nope', signedIn), notFound);
  });

  it('serves the shell when a setup url rule lands on a url-less state', async () => {
    const { router: legacy } = build({
      setup(built) {
        // SAFETY: setup gets the mount's core router; SimulateRouter leaves out urlService.
        const core = built as UIRouter;

        core.urlService.rules.when('/legacy', () =>
          core.stateService.target('modal'),
        );
      },
    });

    assert.deepEqual(await legacy.resolve('/app/legacy', signedOut), shell);
  });

  it("answers a guard's redirect when its hook removes the requested state, so nothing matches the url", async () => {
    const { router } = build({
      routes: [
        { name: 'retired', url: '/retired' },
        { name: 'home', url: '/home' },
      ],
      redirects: [],
      otherwise: undefined,
      setup(built) {
        // SAFETY: a mount's router is a whole router, whose registry the setup type leaves out.
        const { stateRegistry } = built as UIRouter;

        built.transitionService.onBefore({ to: 'retired' }, () => {
          stateRegistry.deregister('retired');

          return built.stateService.target('home');
        });
      },
    });

    const verdict = await router.resolve('/app/retired');
    assert.deepEqual(verdict, {
      kind: 'redirect',
      mount: '/app',
      location: '/app/home',
      status: 302,
    });
    assert.equal(isGuardedVerdict(verdict), true);
  });

  it('degrades an aborting guard to the plain shell', async () => {
    const { router: aborting } = build({
      setup(built) {
        built.transitionService.onBefore(requiresAuth.criteria, () => false);
      },
    });

    assert.deepEqual(await aborting.resolve('/app/contacts', signedOut), shell);
  });

  it('respells a trailing slash before the guard answers', async () => {
    const { router: slashed } = build({
      config: { strict: false, trailingSlash: { pages: 'never' } },
    });

    assert.deepEqual(await slashed.resolve('/app/contacts/', signedOut), {
      kind: 'redirect',
      mount: '/app',
      location: '/app/contacts',
      status: 308,
    });
    assert.deepEqual(
      await slashed.resolve('/app/contacts', signedOut),
      toLogin,
    );
  });
});

describe('setup hooks, denied mode (the 403 shell)', () => {
  const { router } = build({ denied: { state: 'login' } });

  it('answers a signed-out request with the 403 shell', async () => {
    assert.deepEqual(
      await router.resolve('/app/contacts', signedOut),
      forbidden,
    );
    assert.deepEqual(
      await router.resolve('/app/contacts/7', signedOut),
      forbidden,
    );
  });

  it('serves the shell to a signed-in request', async () => {
    assert.deepEqual(await router.resolve('/app/contacts', signedIn), shell);
  });

  it('serves a direct request for the denied state as a page', async () => {
    assert.deepEqual(await router.resolve('/app/login', signedOut), shell);
  });

  it('runs the guard ahead of a data redirectTo', async () => {
    assert.deepEqual(
      await router.resolve('/app/mymessages', signedOut),
      forbidden,
    );
  });

  it('answers an unknown path with otherwise, signed in or not', async () => {
    assert.deepEqual(await router.resolve('/app/nope', signedOut), notFound);
    assert.deepEqual(await router.resolve('/app/nope', signedIn), notFound);
  });

  it('respells a trailing slash before the 403', async () => {
    const { router: slashed } = build({
      denied: { state: 'login' },
      config: { strict: false, trailingSlash: { pages: 'never' } },
    });

    assert.deepEqual(await slashed.resolve('/app/contacts/', signedOut), {
      kind: 'redirect',
      mount: '/app',
      location: '/app/contacts',
      status: 308,
    });
    assert.deepEqual(
      await slashed.resolve('/app/contacts', signedOut),
      forbidden,
    );
  });

  it('answers the 404 shell under denied status 404, marked as guarded', async () => {
    const { router: hidden } = build({
      denied: { state: 'login', status: 404 },
    });

    const verdict = await hidden.resolve('/app/contacts', signedOut);

    assert.deepEqual(verdict, notFound);
    assert.equal(isGuardedVerdict(verdict), true);
    assert.equal(
      isGuardedVerdict(await hidden.resolve('/app/nope', signedOut)),
      false,
    );
    assert.deepEqual(await hidden.resolve('/app/contacts', signedIn), shell);
  });

  it('answers a hook re-targeting the denied state at its own url as a mount without denied does', async () => {
    const own = (denied?: { state: string; status?: 403 | 404 }) =>
      build({
        routes: routes.map((route) =>
          route.name === 'login' ? { ...route, url: '/login?returnTo' } : route,
        ),
        ...(denied && { denied }),
        setup(built) {
          built.transitionService.onBefore({ to: 'login' }, (transition) =>
            transition.params().returnTo === 'home'
              ? undefined
              : transition.router.stateService.target(
                  'login',
                  { returnTo: 'home' },
                  { location: false },
                ),
          );
        },
      }).router.resolve('/app/login', signedOut);

    const plain = await own();

    assert.deepEqual(plain, {
      kind: 'redirect',
      mount: '/app',
      location: '/app/login?returnTo=home',
      status: 302,
    });
    assert.deepEqual(await own({ state: 'login' }), plain);
    assert.deepEqual(await own({ state: 'login', status: 404 }), plain);
  });

  it('still redirects a guard that lands somewhere else', async () => {
    const { router: elsewhere } = build({
      denied: { state: 'login' },
      setup(built) {
        built.transitionService.onBefore(requiresAuth.criteria, (transition) =>
          transition.router.stateService.target('welcome', undefined, {
            location: false,
          }),
        );
      },
    });

    assert.deepEqual(await elsewhere.resolve('/app/contacts', signedOut), {
      kind: 'redirect',
      mount: '/app',
      location: '/app/welcome',
      status: 302,
    });
  });
});

describe('guard answers and the trailing-slash 308', () => {
  const respelled = (location: string): Verdict => ({
    kind: 'redirect',
    mount: '/app',
    location,
    status: 308,
  });

  for (const pages of ['never', 'always'] as const) {
    it(`answers a denied 404 before the 308, with pages: '${pages}'`, async () => {
      const { router } = build({
        denied: { state: 'login', status: 404 },
        config: { strict: false, trailingSlash: { pages } },
      });

      const [other, canonical] =
        pages === 'never'
          ? ['/app/contacts/', '/app/contacts']
          : ['/app/contacts', '/app/contacts/'];

      const verdict = await router.resolve(other, signedOut);

      assert.deepEqual(verdict, notFound);
      assert.equal(isGuardedVerdict(verdict), true);
      assert.deepEqual(
        await router.resolve(
          pages === 'never' ? '/app/nope/' : '/app/nope',
          signedOut,
        ),
        notFound,
      );
      assert.deepEqual(
        await router.resolve(other, signedIn),
        respelled(canonical),
      );
    });
  }

  it('answers a 403 before the 308 under afterGuard', async () => {
    const { router } = build({
      denied: { state: 'login' },
      config: {
        strict: false,
        trailingSlash: { pages: 'never', afterGuard: true },
      },
    });

    assert.deepEqual(
      await router.resolve('/app/contacts/', signedOut),
      forbidden,
    );
    assert.deepEqual(
      await router.resolve('/app/contacts/', signedIn),
      respelled('/app/contacts'),
    );
  });

  it("answers a guard's redirect before the 308 under afterGuard", async () => {
    const { router } = build({
      config: {
        strict: false,
        trailingSlash: { pages: 'never', afterGuard: true },
      },
    });

    const verdict = await router.resolve('/app/contacts/', signedOut);

    assert.deepEqual(verdict, toLogin);
    assert.equal(isGuardedVerdict(verdict), true);
    assert.deepEqual(
      await router.resolve('/app/contacts/', signedIn),
      respelled('/app/contacts'),
    );
  });

  it('keeps the 308 ahead of a guard and a 403 without afterGuard', async () => {
    for (const denied of [undefined, { state: 'login' }]) {
      const { router } = build({
        ...(denied && { denied }),
        config: {
          strict: false,
          trailingSlash: { pages: 'never', afterGuard: false },
        },
      });

      assert.deepEqual(
        await router.resolve('/app/contacts/', signedOut),
        respelled('/app/contacts'),
      );
    }
  });

  it('answers a denied 404 before the 308 whatever afterGuard says', async () => {
    const { router } = build({
      denied: { state: 'login', status: 404 },
      config: {
        strict: false,
        trailingSlash: { pages: 'never', afterGuard: false },
      },
    });

    assert.deepEqual(
      await router.resolve('/app/contacts/', signedOut),
      notFound,
    );
  });

  it('answers a signed-out hidden url as an unknown one, through the // collapse too', async () => {
    const { router } = build({ denied: { state: 'login', status: 404 } });

    for (const [hidden, unknown] of [
      ['/app/contacts', '/app/nope'],
      ['/app/contacts/7', '/app/nope/7'],
    ])
      assert.deepEqual(
        await router.resolve(hidden, signedOut),
        await router.resolve(unknown, signedOut),
      );

    // The collapse answers each path with the same redirect to its single-slash spelling.
    for (const path of ['/app/contacts', '/app/nope'])
      assert.deepEqual(
        await router.resolve(path.replace('/app/', '/app//'), signedOut),
        { kind: 'redirect', mount: '/app', location: path, status: 302 },
      );
  });

  for (const pages of [undefined, 'never', 'always'] as const)
    it(`answers a malformed escape on a hidden url as on an unknown one, with pages: ${String(pages)}`, async () => {
      const serve = viaFetch(
        build({
          denied: { state: 'login', status: 404 },
          ...(pages && { config: { strict: false, trailingSlash: { pages } } }),
        }).router,
      );

      const unknown = await serve('/app/nope/100%');

      assert.equal(unknown.status, 404);
      assert.deepEqual(await serve('/app/contacts/100%'), unknown);
      assert.deepEqual(await serve('/app/contacts/100%', 'session=1'), unknown);
    });

  it('answers a denied 404 before the 308 through an adapter', async () => {
    const serve = viaFetch(
      build({
        denied: { state: 'login', status: 404 },
        config: { strict: false, trailingSlash: { pages: 'never' } },
      }).router,
    );

    assert.deepEqual(await serve('/app/contacts/'), await serve('/app/nope/'));
    assert.deepEqual(await serve('/app/contacts/'), {
      status: 404,
      location: null,
      link: null,
      vary: 'Accept-Encoding, Cookie',
    });
    assert.deepEqual(await serve('/app/contacts/', 'session=1'), {
      status: 308,
      location: '/app/contacts',
      link: null,
      vary: 'Cookie',
    });
  });
});

describe('locals', () => {
  it('builds a router for each request', async () => {
    const { router, builds } = build({ denied: { state: 'login' } });

    for (const options of [signedOut, signedIn, undefined])
      await router.resolve('/app/contacts', options);

    assert.equal(builds(), 3);
  });

  it("keeps concurrent requests' locals apart", async () => {
    const count = 8;
    let holding = false;
    let started = 0;
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));

    const { router } = build({
      // One more, as the request that waits for the builds takes the first.
      prewarm: count + 1,
      setup(built) {
        built.transitionService.onBefore(
          requiresAuth.criteria,
          requiresAuth.callback,
          { priority: 10 },
        );
        // Holds every transition until all have started, so they overlap in flight.
        built.transitionService.onStart({}, () => {
          if (!holding) return undefined;
          started += 1;

          if (started === count) open();

          return gate;
        });
      },
    });

    // Waits for the prewarmed routers before any timer starts, so no build delays a held transition.
    await router.resolve('/app/welcome');
    holding = true;

    const releases: (() => void)[] = [];
    let called!: () => void;
    const allCalled = new Promise<void>((resolve) => (called = resolve));

    const requests = Array.from({ length: count }, (_, index) => ({
      authenticated: index % 2 === 0,
      index,
    }));

    const pending = Promise.all(
      requests.map(({ authenticated, index }) =>
        router.resolve('/app/contacts', {
          locals: () =>
            new Promise((resolve) => {
              releases[index] = () => resolve({ authenticated });

              if (releases.filter(Boolean).length === count) called();
            }),
        }),
      ),
    );

    await allCalled;

    // Later requests' locals settle first.
    for (const release of [...releases].reverse()) release();

    assert.deepEqual(
      await pending,
      requests.map(({ authenticated }) => (authenticated ? shell : toLogin)),
    );
    holding = false;

    // A later request reads only its own locals.
    for (const { authenticated } of requests)
      assert.deepEqual(
        await router.resolve('/app/contacts', {
          locals: () => ({ authenticated }),
        }),
        authenticated ? shell : toLogin,
      );
  });

  it('binds and tracks a transition for an onCreate hook of any priority', async () => {
    const seen: unknown[] = [];

    const { router } = build({
      setup(built) {
        built.transitionService.onCreate(
          { to: 'contacts' },
          // Typed against core, whose transitions take their own hooks.
          (transition: Transition) => {
            seen.push(locals(transition)?.authenticated);
            transition.onStart({}, () =>
              locals(transition)?.authenticated
                ? undefined
                : transition.router.stateService.target('login'),
            );
          },
          { priority: Infinity },
        );
      },
    });

    const verdict = await router.resolve('/app/contacts', signedOut);

    assert.deepEqual(verdict, toLogin);
    assert.equal(isGuardedVerdict(verdict), true);
    assert.deepEqual(await router.resolve('/app/contacts', signedIn), shell);
    assert.deepEqual(seen, [false, true]);
  });

  it("calls a tracked hook with its options' bind", async () => {
    const receivers: unknown[] = [];
    const guard = { target: 'login' };

    const { router } = build({
      setup(built) {
        // SAFETY: setup gets the mount's core router, whose hook options take bind.
        (built as UIRouter).transitionService.onBefore(
          requiresAuth.criteria,
          function (this: typeof guard, transition) {
            receivers.push(this);

            return transition.router.stateService.target(this.target);
          },
          { bind: guard },
        );
      },
    });

    assert.deepEqual(await router.resolve('/app/contacts', signedOut), toLogin);
    assert.deepEqual(receivers, [guard]);
  });

  it('binds locals ahead of an onCreate hook setup registers', async () => {
    const seen: unknown[] = [];

    const { router } = build({
      setup(built) {
        built.transitionService.onCreate(
          {},
          (transition) => {
            seen.push(locals(transition)?.authenticated);
          },
          { priority: 1000 },
        );
      },
    });

    await router.resolve('/app/contacts', signedIn);
    assert.deepEqual(seen, [true]);
  });

  it('keeps the guard mark through the leading-slash collapse', async () => {
    const { router } = build();
    const verdict = await router.resolve('/app//contacts', signedOut);

    assert.deepEqual(verdict, toLogin);
    assert.ok(isGuardedVerdict(verdict));
  });

  it("reads the original transition's locals after a redirect", async () => {
    const { router } = build({
      routes: [
        ...routes,
        { name: 'legacy', url: '/legacy', redirectTo: 'contacts' },
      ],
    });

    assert.deepEqual(await router.resolve('/app/legacy', signedIn), {
      kind: 'redirect',
      mount: '/app',
      location: '/app/contacts',
      status: 302,
    });
    assert.deepEqual(await router.resolve('/app/legacy', signedOut), toLogin);
  });

  it('only reads locals on a simulate mount with setup', async () => {
    let reads = 0;

    const counted = {
      locals: () => {
        reads += 1;

        return { authenticated: true };
      },
    };

    const plain = createServerRouter({
      mounts: {
        '/matcher': { routes },
        '/simulate': { routes, strategy: 'simulate' },
      },
    });

    await plain.resolve('/matcher/contacts', counted);
    await plain.resolve('/simulate/contacts', counted);
    assert.equal(reads, 0);

    await build().router.resolve('/app/contacts', counted);
    assert.equal(reads, 1);
  });

  it('calls locals only for a url that needs a transition', async () => {
    const { router } = build({
      routes: [
        ...routes,
        { name: 'claims', url: '/claims', delegate: 'ledger' },
        { name: 'badge', url: '/badge.svg', response: true },
      ],
    });

    let calls = 0;

    const counted = {
      locals: () => {
        calls += 1;

        return { authenticated: false };
      },
    };

    assert.equal(
      (await router.resolve('/app/claims', counted)).kind,
      'delegate',
    );
    assert.equal(
      (await router.resolve('/app/badge.svg', counted)).kind,
      'response',
    );
    assert.equal(calls, 0);
    assert.deepEqual(await router.resolve('/app/contacts', counted), toLogin);
    assert.equal(calls, 1);
  });

  it('answers a url its route cannot decode at 400 without calling locals', async () => {
    const { router } = build();

    let calls = 0;

    const counted = {
      locals: () => {
        calls += 1;

        return { authenticated: false };
      },
    };

    const verdict = await router.resolve('/app/contacts/100%', counted);

    assert.deepEqual(verdict, { kind: 'shell', mount: '/app', status: 400 });
    assert.equal(isGuardedVerdict(verdict), false);
    assert.equal(calls, 0);
  });

  it('answers a throwing setup without calling locals: the shell on core, a rejection on the runtime', async () => {
    const { router } = build({
      setup() {
        throw new Error('setup failed');
      },
    });

    let calls = 0;

    const verdict = router.resolve('/app/contacts', {
      locals: () => {
        calls += 1;

        return { authenticated: false };
      },
    });

    if (routerKind() === 'ui-router-runtime')
      await assert.rejects(verdict, { cause: new Error('setup failed') });
    else assert.deepEqual(await verdict, shell);

    assert.equal(calls, 0);
  });

  it('degrades a throw while matching to the shell without calling locals', async (t) => {
    t.mock.method(routerPrototypes().urlService, 'match', () => {
      throw new Error('match failed');
    });

    const { router } = build();
    let calls = 0;

    const verdict = await router.resolve('/app/contacts', {
      locals: () => {
        calls += 1;

        return { authenticated: false };
      },
    });

    assert.deepEqual(verdict, shell);
    assert.equal(calls, 0);
    // Without locals the replay itself meets the throw.
    assert.deepEqual(await router.resolve('/app/contacts'), shell);
  });

  it('rejects with the error a locals thunk throws', async () => {
    const { router } = build();

    await assert.rejects(
      router.resolve('/app/contacts', {
        locals: () => Promise.reject(new Error('session store down')),
      }),
      /session store down/,
    );
  });

  it('gives the same verdicts on both strategies for a mount without setup', async () => {
    const paths = ['/app', '/app/contacts', '/app/contacts/7', '/app/nope'];

    const verdicts = (strategy: 'matcher' | 'simulate') =>
      createServerRouter({
        mounts: {
          '/app': {
            routes,
            redirects: [{ pattern: /^\/?$/, to: 'welcome' }],
            otherwise: { state: 'notFound' },
            strategy,
          },
        },
      });

    for (const path of paths)
      assert.deepEqual(
        await verdicts('simulate').resolve(path, signedOut),
        await verdicts('matcher').resolve(path, signedOut),
      );
  });
});

describe('redirect provenance', () => {
  const provenanceRoutes = [
    ...routes,
    { name: 'item', url: '/item/:id' },
    {
      name: 'featured',
      url: '/item/5',
      redirectTo: { state: 'item', params: { id: '5' } },
    },
    {
      name: 'legacy',
      url: '/legacy',
      redirectTo: 'login',
      redirectStatusCode: 301,
    },
    {
      name: 'vault',
      url: '/vault',
      data: { requiresAuth: true },
      redirectTo: 'login',
    },
  ] as const satisfies readonly RouteDeclaration[];

  const mounted = (extra: Partial<MountConfig>) =>
    createServerRouter({
      mounts: {
        '/app': {
          routes: provenanceRoutes,
          otherwise: { state: 'notFound' },
          ...extra,
        },
      },
    });

  const guarded: Partial<MountConfig> = {
    strategy: 'simulate',
    setup(router) {
      router.transitionService.onBefore(
        requiresAuth.criteria,
        requiresAuth.callback,
        { priority: 10 },
      );
    },
  };

  it('serves a data redirect that lands on its own url as the shell', async () => {
    const mounts: Partial<MountConfig>[] = [
      { strategy: 'matcher' },
      { strategy: 'simulate' },
      guarded,
      { ...guarded, denied: { state: 'login' } },
    ];

    for (const extra of mounts) {
      const verdict = await mounted(extra).resolve('/app/item/5', signedOut);

      assert.deepEqual(verdict, shell);
      assert.equal(isGuardedVerdict(verdict), false);
    }
  });

  it("tells a guard's redirect from a data redirectTo naming the same state", async () => {
    const redirecting = await mounted(guarded).resolve('/app/vault', signedOut);

    assert.deepEqual(redirecting, toLogin);
    assert.equal(isGuardedVerdict(redirecting), true);

    const denying = await mounted({
      ...guarded,
      denied: { state: 'login' },
    }).resolve('/app/vault', signedOut);

    assert.deepEqual(denying, forbidden);
    assert.equal(isGuardedVerdict(denying), true);

    const signedInVerdict = await mounted(guarded).resolve(
      '/app/vault',
      signedIn,
    );

    assert.deepEqual(signedInVerdict, toLogin);
    assert.equal(isGuardedVerdict(signedInVerdict), false);
  });

  it("marks a guard's redirect returned through another realm's promise", async () => {
    // SAFETY: vm hands back that context's Promise constructor.
    const ForeignPromise = runInNewContext('Promise') as PromiseConstructor;

    const verdict = await mounted({
      strategy: 'simulate',
      setup(router) {
        router.transitionService.onBefore(
          requiresAuth.criteria,
          (transition: Transition) =>
            ForeignPromise.resolve(requiresAuth.callback(transition)),
          { priority: 10 },
        );
      },
    }).resolve('/app/vault', signedOut);

    assert.deepEqual(verdict, toLogin);
    assert.equal(isGuardedVerdict(verdict), true);
  });

  it("keeps a data redirect's status where a pattern rule overlaps its url", async () => {
    const verdict = await mounted({
      ...guarded,
      redirects: [{ pattern: '/legacy', to: 'welcome' }],
    }).resolve('/app/legacy', signedOut);

    assert.deepEqual(verdict, {
      kind: 'redirect',
      mount: '/app',
      location: '/app/login',
      status: 301,
    });
    assert.equal(isGuardedVerdict(verdict), false);
  });
});

describe('setup and denied validation', () => {
  const mounted = (config: Partial<MountConfig>) => () =>
    createServerRouter({ mounts: { '/app': { routes, ...config } } });

  it('rejects a denied status other than 403 or 404', () => {
    assert.throws(
      mounted({
        strategy: 'simulate',
        // @ts-expect-error -- denied answers 403 or 404 only
        denied: { state: 'login', status: 401 },
      }),
      /denied status 401 must be 403 or 404/,
    );
  });

  it('rejects a denied status 404 with a malformedUrl other than the 404 shell', () => {
    const hidden = {
      strategy: 'simulate' as const,
      otherwise: { state: 'notFound' },
      denied: { state: 'login', status: 404 as const },
    };

    for (const malformedUrl of [
      { kind: 'shell' as const, status: 400 },
      { kind: 'notFound' as const },
      { kind: 'redirect' as const, location: '/' },
    ])
      assert.throws(
        mounted({ ...hidden, malformedUrl }),
        /Mount '\/app': denied status 404 answers a url its route cannot decode with the 404 shell/,
      );

    assert.doesNotThrow(
      mounted({ ...hidden, malformedUrl: { kind: 'shell', status: 404 } }),
    );
  });

  it('rejects a row state hook on a mount with setup', () => {
    // Spread from a variable, as a client state list carries the hook past the row type.
    const hooked = { name: 'audit', url: '/audit', onEnter: () => {} };

    assert.throws(
      mounted({
        strategy: 'simulate',
        routes: [...routes, hooked],
        setup: () => {},
      }),
      /Mount '\/app': state 'audit' declares onEnter; on a mount with setup, register state hooks in setup/,
    );
    assert.doesNotThrow(
      mounted({ strategy: 'simulate', routes: [...routes, hooked] }),
    );
  });

  it('rejects a denied status 404 without otherwise', () => {
    assert.throws(
      mounted({
        strategy: 'simulate',
        denied: { state: 'login', status: 404 },
      }),
      /Mount '\/app': denied status 404 needs otherwise; without it an unknown url gets the host's not-found while a hidden url gets the 404 shell/,
    );
    assert.doesNotThrow(
      mounted({
        strategy: 'simulate',
        otherwise: { state: 'notFound' },
        denied: { state: 'login', status: 404 },
      }),
    );
  });

  it('rejects setup on a matcher mount', () => {
    assert.throws(
      mounted({ setup: () => {} }),
      /Mount '\/app': setup needs the 'simulate' strategy/,
    );
  });

  it('rejects denied on a matcher mount', () => {
    assert.throws(
      mounted({ denied: { state: 'login' } }),
      /Mount '\/app': denied needs the 'simulate' strategy/,
    );
  });

  it('rejects a denied state the mount does not declare', () => {
    assert.throws(
      mounted({ strategy: 'simulate', denied: { state: 'signin' } }),
      /denied state 'signin' is not declared/,
    );
  });

  it('rejects an abstract, marked or otherwise denied state', () => {
    const extra = [
      { name: 'gate', abstract: true },
      { name: 'api', url: '/api', delegate: 'api' },
    ];

    assert.throws(
      () =>
        createServerRouter({
          mounts: {
            '/app': {
              routes: [...routes, ...extra],
              strategy: 'simulate',
              denied: { state: 'gate' },
            },
          },
        }),
      /denied state 'gate' must not be abstract/,
    );
    assert.throws(
      () =>
        createServerRouter({
          mounts: {
            '/app': {
              routes: [...routes, ...extra],
              strategy: 'simulate',
              denied: { state: 'api' },
            },
          },
        }),
      /denied state 'api' must be a page/,
    );
    assert.throws(
      mounted({
        strategy: 'simulate',
        otherwise: { state: 'notFound' },
        denied: { state: 'notFound' },
      }),
      /denied state 'notFound' is also the otherwise state/,
    );
  });

  it('rejects an afterGuard that is not a boolean', () => {
    assert.throws(
      mounted({
        strategy: 'simulate',
        setup: () => {},
        config: {
          strict: false,
          // @ts-expect-error -- afterGuard is true or false
          trailingSlash: { pages: 'never', afterGuard: 'yes' },
        },
      }),
      /Mount '\/app': trailingSlash.afterGuard must be true or false/,
    );
  });

  it('rejects afterGuard without a simulate mount that has setup', () => {
    for (const afterGuard of [true, false])
      for (const extra of [{}, { strategy: 'simulate' as const }])
        assert.throws(
          mounted({
            ...extra,
            config: {
              strict: false,
              trailingSlash: { pages: 'never', afterGuard },
            },
          }),
          /Mount '\/app': trailingSlash.afterGuard needs a 'simulate' mount with setup/,
        );
  });
});

describe('prerender of guarded paths', () => {
  const run = (
    paths: string[],
    denied?: { state: string; status?: 403 | 404 },
    location: boolean = false,
  ) =>
    prerender({
      mounts: {
        '/app': {
          routes: [
            ...routes,
            { name: 'legacy', url: '/legacy', redirectTo: 'welcome' },
          ],
          strategy: 'simulate',
          otherwise: { state: 'notFound' },
          ...(denied && { denied }),
          setup(router) {
            router.transitionService.onBefore(
              requiresAuth.criteria,
              (transition) =>
                transition.router.stateService.target('login', undefined, {
                  location,
                }),
              { priority: 10 },
            );
          },
        },
      },
      simulate,
      outDir: 'dist',
      paths,
      notFound: false,
      render: () => '<p>page</p>',
      write: () => Promise.resolve(),
    });

  it('prerenders unguarded paths', async () => {
    const result = await run(['/app/welcome', '/app/login']);

    assert.deepEqual(
      result.pages.map((page) => page.path),
      ['/app/welcome', '/app/login'],
    );
  });

  it('rejects a path a guard redirects', async () => {
    await assert.rejects(
      run(['/app/contacts']),
      /a setup hook guards '\/app\/contacts' \(a redirect its data alone does not give\)/,
    );
  });

  it('rejects a path a guard redirects with the url moved', async () => {
    await assert.rejects(
      run(['/app/contacts'], undefined, true),
      /a setup hook guards '\/app\/contacts' \(a redirect its data alone does not give\)/,
    );
  });

  it('writes a data redirect on a mount with setup', async () => {
    const result = await run(['/app/legacy']);

    assert.deepEqual(
      result.rules.filter((rule) => rule.from === '/app/legacy'),
      [{ from: '/app/legacy', to: '/app/welcome', status: 302 }],
    );
  });

  it('rejects a path a guard denies at 404', async () => {
    await assert.rejects(
      run(['/app/contacts'], { state: 'login', status: 404 }),
      /a setup hook guards '\/app\/contacts' \(the 404 shell\)/,
    );
  });

  it('rejects a path a guard denies', async () => {
    await assert.rejects(
      run(['/app/contacts'], { state: 'login' }),
      /a setup hook guards '\/app\/contacts' \(the 403 shell\)/,
    );
  });

  // A mount whose guard returns `target(transition)`, prerendered at paths.
  const runWith = (
    target: (transition: Transition) => HookResult,
    paths: string[],
    extra: Partial<MountConfig> = {},
    notFound: false | { probe?: string } = false,
  ) =>
    prerender({
      mounts: {
        '/app': {
          routes,
          strategy: 'simulate',
          otherwise: { state: 'notFound' },
          setup(router) {
            router.transitionService.onBefore(requiresAuth.criteria, target);
          },
          ...extra,
        },
      },
      simulate,
      outDir: 'dist',
      paths,
      notFound,
      render: () => '<p>page</p>',
      write: () => Promise.resolve(),
    });

  const landOn = (state: string) => (transition: Transition) =>
    transition.router.stateService.target(state, undefined, {
      location: false,
    });

  it("rejects a path a hook on the guard's transition redirects", async () => {
    await assert.rejects(
      runWith(
        (transition) => {
          transition.onStart({}, () =>
            transition.router.stateService.target('login'),
          );
        },
        ['/app/contacts'],
      ),
      /a setup hook guards '\/app\/contacts' \(a redirect its data alone does not give\)/,
    );
  });

  it('rejects a path a guard sends to the otherwise state', async () => {
    await assert.rejects(
      runWith(landOn('notFound'), ['/app/contacts']),
      /a setup hook guards '\/app\/contacts' \(the 404 shell\)/,
    );
  });

  it('rejects a path a guard sends to a url-less state', async () => {
    await assert.rejects(
      runWith(landOn('modal'), ['/app/contacts']),
      /a setup hook guards '\/app\/contacts' \(the 200 shell\)/,
    );
  });

  it('rejects a pattern rule into a guarded state', async () => {
    await assert.rejects(
      runWith(landOn('login'), ['/app/old'], {
        redirects: [{ pattern: '/old', to: 'contacts' }],
        config: { strict: false, trailingSlash: { pages: 'always' } },
      }),
      /a setup hook guards '\/app\/old' \(a redirect its data alone does not give\)/,
    );
  });

  it('rejects a 404 document a guard decides', async () => {
    await assert.rejects(
      runWith(
        landOn('login'),
        ['/app/login'],
        {
          setup(router) {
            router.transitionService.onBefore(
              { to: (state) => state?.name !== 'login' },
              landOn('login'),
            );
          },
          denied: { state: 'login', status: 404 },
        },
        {},
      ),
      /a setup hook guards '\/app\/__ui-router-server-probe__' \(the 404 shell\); its answer varies by request, so pass a notFound.probe/,
    );
  });
});

// --- Adapters ---------------------------------------------------------------

const hasSession = (cookie: string | null | undefined): boolean =>
  cookie?.includes('session=1') ?? false;

// The asset varies on its own header, which the adapter's vary list merges with.
const serveShell = () =>
  new Response('<!doctype html>', {
    status: 200,
    headers: { 'Content-Type': 'text/html', Vary: 'Accept-Encoding' },
  });

const vary = ['Cookie'];

const navigation = (path: string, cookie?: string): Request =>
  new Request(`https://example.test${path}`, {
    headers: { accept: 'text/html', ...(cookie && { cookie }) },
  });

interface Answer {
  status: number;
  location: string | null;
  link: string | null;
  vary: string | null;
}

const answerOf = (response: Response | null): Answer => {
  assert.ok(response);

  return {
    status: response.status,
    location: response.headers.get('Location'),
    link: response.headers.get('Link'),
    vary: response.headers.get('Vary'),
  };
};

type Adapter = (
  router: ServerRouter,
) => (path: string, cookie?: string) => Promise<Answer>;

const viaFetch: Adapter = (router) => {
  const handle = createFetchHandler(router, {
    serveShell,
    vary,
    locals: (request) => ({
      authenticated: hasSession(request.headers.get('cookie')),
    }),
  });

  return async (path, cookie) =>
    answerOf(await handle(navigation(path, cookie)));
};

const viaHono: Adapter = (router) => {
  type AppEnv = { Bindings: { SESSION: string } };

  const app = new Hono<AppEnv>();
  app.use(
    '*',
    serverRouterHono<ServerRouter, AppEnv>(router, {
      serveShell,
      vary,
      // Hono forwards env, so a session secret can come from a binding.
      locals: (request, env) => ({
        authenticated:
          env.SESSION === 'on' && hasSession(request.headers.get('cookie')),
      }),
    }),
  );

  return async (path, cookie) =>
    answerOf(await app.fetch(navigation(path, cookie), { SESSION: 'on' }));
};

const viaConnect: Adapter = (router) => {
  const middleware = createConnectMiddleware(router, {
    vary,
    locals: (req: ConnectRequest) => {
      return { authenticated: hasSession(String(req.headers.cookie ?? '')) };
    },
  });

  return (path, cookie) =>
    new Promise((resolve, reject) => {
      const answer: Answer = {
        status: 0,
        location: null,
        link: null,
        vary: null,
      };

      const headers: Record<string, string> = {};

      const res = {
        writeHead(status: number, ...rest: unknown[]) {
          answer.status = status;
          const [written] = rest;

          // SAFETY: the adapter writes a redirect's headers as a plain record.
          Object.assign(headers, written as Record<string, string> | undefined);
        },
        setHeader(name: string, value: string) {
          headers[name] = value;
        },
        end() {
          resolve({
            ...answer,
            location: headers.Location ?? null,
            link: headers.Link ?? null,
            vary: headers.Vary ?? null,
          });
        },
      };

      // The default serveShell passes on; the stand-in static layer answers 200.
      middleware(
        {
          url: path,
          method: 'GET',
          headers: { accept: 'text/html', ...(cookie && { cookie }) },
        },
        res,
        (error) => {
          if (error) {
            reject(new Error('next() failed', { cause: error }));

            return;
          }

          res.setHeader('Vary', 'Accept-Encoding');
          res.writeHead(200);
          res.end();
        },
      );
    });
};

const adapters = { fetch: viaFetch, hono: viaHono, connect: viaConnect };

const signedInShell: Answer = {
  status: 200,
  location: null,
  link: '</app/contacts>; rel="canonical"',
  vary: 'Accept-Encoding, Cookie',
};

for (const [name, adapter] of Object.entries(adapters)) {
  describe(`setup hooks through the ${name} adapter`, () => {
    it('redirects a signed-out navigation and serves a signed-in one', async () => {
      const serve = adapter(build().router);

      assert.deepEqual(await serve('/app/contacts?tab=1'), {
        status: 302,
        location: '/app/login?tab=1',
        link: null,
        vary: 'Cookie',
      });
      assert.deepEqual(
        await serve('/app/contacts', 'session=1'),
        signedInShell,
      );
    });

    for (const status of [403, 404] as const) {
      it(`answers the ${String(status)} shell under denied, without a canonical link`, async () => {
        const serve = adapter(
          build({
            denied: { state: 'login', ...(status === 404 && { status }) },
          }).router,
        );

        assert.deepEqual(await serve('/app/contacts'), {
          status,
          location: null,
          link: null,
          vary: 'Accept-Encoding, Cookie',
        });
        assert.deepEqual(
          await serve('/app/contacts', 'session=1'),
          signedInShell,
        );
      });
    }

    it('answers a url its guarded route cannot decode at 400, with vary', async () => {
      const serve = adapter(build().router);

      const malformed: Answer = {
        status: 400,
        location: null,
        link: null,
        vary: 'Accept-Encoding, Cookie',
      };

      assert.deepEqual(await serve('/app/contacts/100%'), malformed);
      assert.deepEqual(
        await serve('/app/contacts/100%', 'session=1'),
        malformed,
      );
    });

    it('merges vary into the otherwise 404 and a mount-owned not-found', async () => {
      assert.equal(
        (await adapter(build().router)('/app/nope')).vary,
        'Accept-Encoding, Cookie',
      );

      const unowned = adapter(build({ otherwise: undefined }).router);

      assert.deepEqual(await unowned('/app/nope'), {
        status: 404,
        location: null,
        link: null,
        vary: 'Cookie',
      });
    });

    it('leaves the answers of a mount without setup alone', async () => {
      const serve = adapter(build({ setup: undefined }).router);

      assert.deepEqual(await serve('/app'), {
        status: 302,
        location: '/app/welcome',
        link: null,
        vary: null,
      });
      assert.equal((await serve('/app/contacts')).vary, 'Accept-Encoding');
    });
  });
}

describe('vary through the connect adapter', () => {
  it('keeps a Vary an earlier middleware set, through a downstream write', async () => {
    const middleware = createConnectMiddleware(build().router, {
      vary,
      locals: (req: ConnectRequest) => ({
        authenticated: hasSession(String(req.headers.cookie ?? '')),
      }),
    });

    const answer = async (cookie?: string) => {
      const headers = new Map([['vary', 'Origin']]);

      const res = {
        writeHead() {},
        setHeader: (name: string, value: string) =>
          headers.set(name.toLowerCase(), value),
        getHeader: (name: string) => headers.get(name.toLowerCase()),
        end() {},
      };

      await new Promise<void>((resolve) => {
        res.end = () => resolve();
        middleware(
          {
            url: '/app/contacts',
            method: 'GET',
            headers: { accept: 'text/html', ...(cookie && { cookie }) },
          },
          res,
          () => {
            res.setHeader('Vary', 'Accept-Encoding');
            res.end();
          },
        );
      });

      return headers.get('vary');
    };

    assert.equal(await answer(), 'Origin, Cookie');
    assert.equal(await answer('session=1'), 'Origin, Cookie, Accept-Encoding');
  });

  // What the static layer's writeHead(200, ...downstream) reaches Node with.
  const writtenThrough = async (...downstream: unknown[]) => {
    const middleware = createConnectMiddleware(build().router, {
      vary,
      locals: (req: ConnectRequest) => ({
        authenticated: hasSession(String(req.headers.cookie ?? '')),
      }),
    });

    const written: unknown[] = [];

    await new Promise<void>((resolve, reject) => {
      const res = {
        writeHead(_status: number, ...rest: unknown[]) {
          written.push(...rest);
        },
        setHeader() {},
        end: () => resolve(),
      };

      middleware(
        {
          url: '/app/contacts',
          method: 'GET',
          headers: { accept: 'text/html', cookie: 'session=1' },
        },
        res,
        (error) => {
          if (error) {
            reject(new Error('next() failed', { cause: error }));

            return;
          }

          res.writeHead(200, ...downstream);
          res.end();
        },
      );
    });

    return written;
  };

  it('merges a Vary the static layer writes through writeHead, past a status message', async () => {
    assert.deepEqual(
      await writtenThrough('OK', {
        Vary: 'Accept-Encoding',
        'Content-Type': 'text/html',
      }),
      ['OK', { Vary: 'Accept-Encoding, Cookie', 'Content-Type': 'text/html' }],
    );
  });

  it("merges a Vary in writeHead's raw header list", async () => {
    assert.deepEqual(
      await writtenThrough(['Content-Type', 'text/html', 'vary', 'Origin']),
      [['Content-Type', 'text/html', 'vary', 'Origin, Cookie']],
    );
  });

  it('merges into the first of repeated raw Vary pairs only', async () => {
    assert.deepEqual(
      await writtenThrough(['Vary', 'Origin', 'Vary', 'Accept-Encoding']),
      [['Vary', 'Origin, Cookie', 'Vary', 'Accept-Encoding']],
    );
  });

  it('passes a list of header tuples through', async () => {
    const tuples = [
      ['Content-Type', 'text/html'],
      ['Vary', 'Origin'],
    ];

    assert.deepEqual(await writtenThrough(tuples), [tuples]);
  });
});
