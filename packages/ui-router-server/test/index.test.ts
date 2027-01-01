import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import type { TestContext } from 'node:test';

import { diagnoseMounts, mergeSearch, routeTrie } from '../src/index.ts';
import type { MountConfig, RedirectStatusCode } from '../src/index.ts';
import { registeredDelegates } from '../src/delegate-registry.ts';
import { warnMountDiagnostics } from '../src/dev-warn.ts';
import { stubDev } from './import-meta-env.ts';
import { routerKind, routerPrototypes } from './router-kind.ts';
import { createServerRouter } from './server-router.ts';

// 'trie' is the matcher strategy over routeTrie: every tier must reach the same verdicts.
type Tier = MountConfig['strategy'] | 'trie';

const TIERS = ['matcher', 'trie', 'simulate'] as const;

const tierConfig = (tier: Tier): Partial<MountConfig> =>
  tier === 'trie'
    ? { strategy: 'matcher', routeIndex: routeTrie }
    : { strategy: tier };

const appMount = (strategy: Tier): MountConfig => ({
  ...tierConfig(strategy),
  routes: [
    { name: 'welcome', url: '/welcome' },
    { name: 'contacts', url: '/contacts' },
    { name: 'contacts.detail', url: '/:contactId' },
    { name: 'legacy', url: '/legacy', redirectTo: 'contacts' },
    {
      name: 'first',
      url: '/first',
      // Non-string params (RawParams admits them) must survive both
      // strategies: format() decodes stringly, like the live router.
      redirectTo: { state: 'contacts.detail', params: { contactId: 1 } },
    },
    { name: 'inbox', url: '/inbox?page' },
  ],
  redirects: [
    { pattern: /^\/?$/, to: 'welcome' },
    { pattern: '/old-inbox', to: { state: 'inbox', params: { page: '2' } } },
  ],
});

// Every verdict below is asserted for BOTH strategies: the same mount config
// must resolve identically whether it's evaluated as data or replayed
// through a headless core router.
for (const strategy of TIERS) {
  describe(`verdicts (${strategy} strategy)`, () => {
    const router = createServerRouter({
      mounts: { '/app': appMount(strategy) },
    });

    it('serves the shell for plain routes, status absent (default handling)', async () => {
      const verdict = await router.resolve('/app/welcome');
      assert.deepEqual(verdict, { kind: 'shell', mount: '/app' });
      assert.ok(!('status' in verdict));
      assert.deepEqual(await router.resolve('/app/contacts/3'), {
        kind: 'shell',
        mount: '/app',
      });
    });

    it('redirects the mount root via the pattern rule', async () => {
      assert.deepEqual(await router.resolve('/app'), {
        kind: 'redirect',
        mount: '/app',
        location: '/app/welcome',
        status: 302,
      });
      assert.deepEqual(await router.resolve('/app/'), {
        kind: 'redirect',
        mount: '/app',
        location: '/app/welcome',
        status: 302,
      });
    });

    it('redirects via state redirectTo', async () => {
      assert.deepEqual(await router.resolve('/app/legacy'), {
        kind: 'redirect',
        mount: '/app',
        location: '/app/contacts',
        status: 302,
      });
    });

    it('formats non-string target params', async () => {
      assert.deepEqual(await router.resolve('/app/first'), {
        kind: 'redirect',
        mount: '/app',
        location: '/app/contacts/1',
        status: 302,
      });
    });

    it('reports notFound, carrying the owning mount when there is one', async () => {
      assert.deepEqual(await router.resolve('/app/nope'), {
        kind: 'notFound',
        mount: '/app',
      });
      assert.deepEqual(await router.resolve('/elsewhere'), {
        kind: 'notFound',
      });
    });

    it('serves the shell at 400 for a malformed percent-escape in a path param', async () => {
      for (const url of [
        '/app/contacts/100%',
        '/app/contacts/%E0%A4%A',
        '/app/contacts/100%?q=1',
      ])
        assert.deepEqual(
          await router.resolve(url),
          { kind: 'shell', mount: '/app', status: 400 },
          url,
        );
    });

    it('decodes no path that matches no route', async () => {
      assert.deepEqual(await router.resolve('/app/contacts/3/100%'), {
        kind: 'notFound',
        mount: '/app',
      });
    });

    it('resolves the pathname alone: a malformed declared search param keeps the plain shell', async () => {
      assert.deepEqual(await router.resolve('/app/inbox?page=100%'), {
        kind: 'shell',
        mount: '/app',
      });
    });

    it('may carry the target query string inside location', async () => {
      // The pin for the query contract: consumers merge params into this,
      // never concatenate the request's search onto it.
      assert.deepEqual(await router.resolve('/app/old-inbox'), {
        kind: 'redirect',
        mount: '/app',
        location: '/app/inbox?page=2',
        status: 302,
      });
    });

    it('accepts absolute urls and URL-shaped objects', async () => {
      assert.deepEqual(
        await router.resolve('https://example.test/app/legacy?q=1#frag'),
        {
          kind: 'redirect',
          mount: '/app',
          location: '/app/contacts',
          status: 302,
        },
      );
      assert.deepEqual(await router.resolve({ pathname: '/app/welcome' }), {
        kind: 'shell',
        mount: '/app',
      });
    });
  });
}

for (const strategy of TIERS) {
  describe(`redirectStatusCode (${strategy} strategy)`, () => {
    const router = createServerRouter({
      mounts: {
        '/app': {
          ...tierConfig(strategy),
          routes: [
            { name: 'home', url: '/home' },
            { name: 'item', url: '/items/:id' },
            {
              name: 'moved',
              url: '/moved',
              redirectTo: 'home',
              redirectStatusCode: 308,
            },
            {
              name: 'renamed',
              url: '/renamed/:id',
              redirectTo: 'item',
              redirectStatusCode: 301,
            },
            {
              name: 'hop',
              url: '/hop',
              redirectTo: 'moved',
              redirectStatusCode: 307,
            },
            { name: 'plain', url: '/plain', redirectTo: 'home' },
          ],
          redirects: [{ pattern: '/rule', to: 'moved' }],
        },
      },
    });

    const redirect = (location: string, status: number) => ({
      kind: 'redirect',
      mount: '/app',
      location,
      status,
    });

    it("answers a data redirectTo with its state's redirectStatusCode", async () => {
      assert.deepEqual(
        await router.resolve('/app/moved'),
        redirect('/app/home', 308),
      );
      assert.deepEqual(
        await router.resolve('/app/renamed/4'),
        redirect('/app/items/4', 301),
      );
    });

    it('takes the status of the state the url matched, not a later hop', async () => {
      assert.deepEqual(
        await router.resolve('/app/hop'),
        redirect('/app/home', 307),
      );
    });

    it('answers 302 for a state that declares none, and for a pattern rule', async () => {
      assert.deepEqual(
        await router.resolve('/app/plain'),
        redirect('/app/home', 302),
      );
      assert.deepEqual(
        await router.resolve('/app/rule'),
        redirect('/app/home', 302),
      );
    });
  });
}

describe('redirectStatusCode validation', () => {
  it('rejects a status outside the redirect codes at construction', () => {
    assert.throws(
      () =>
        createServerRouter({
          mounts: {
            '/': {
              routes: [
                { name: 'home', url: '/' },
                {
                  name: 'old',
                  url: '/old',
                  redirectTo: 'home',
                  // SAFETY: an untyped caller's value the union excludes.
                  redirectStatusCode: 304 as 301,
                },
              ],
            },
          },
        }),
      /Route 'old': redirectStatusCode must be one of 301, 302, 303, 307, 308/,
    );
  });
});

// The otherwise projection: the mount declares the client's otherwise()
// mapping (a url-less notFound state), and unknown paths become shell-404
// verdicts — the shell is the error page, at the retained path.
const appMountWith404 = (strategy: Tier): MountConfig => {
  const mount = appMount(strategy);

  return {
    ...mount,
    routes: [...mount.routes, { name: 'notFound' }],
    otherwise: { state: 'notFound' },
  };
};

for (const strategy of TIERS) {
  describe(`otherwise projection (${strategy} strategy)`, () => {
    const router = createServerRouter({
      mounts: { '/app': appMountWith404(strategy) },
    });

    it('serves the shell at 404 for unknown paths', async () => {
      assert.deepEqual(await router.resolve('/app/nope'), {
        kind: 'shell',
        mount: '/app',
        status: 404,
      });
      assert.deepEqual(await router.resolve('/app/contacts/3/nope'), {
        kind: 'shell',
        mount: '/app',
        status: 404,
      });
    });

    it('serves the shell at 400, not the 404, for a malformed percent-escape', async () => {
      assert.deepEqual(await router.resolve('/app/contacts/100%'), {
        kind: 'shell',
        mount: '/app',
        status: 400,
      });
      assert.deepEqual(await router.resolve('/app/contacts/3/100%'), {
        kind: 'shell',
        mount: '/app',
        status: 404,
      });
    });

    it('never outranks a route match or a redirect rule', async () => {
      // Precedence, as in the client: rules and matchers first, then 404.
      assert.deepEqual(await router.resolve('/app/welcome'), {
        kind: 'shell',
        mount: '/app',
      });
      assert.deepEqual(await router.resolve('/app'), {
        kind: 'redirect',
        mount: '/app',
        location: '/app/welcome',
        status: 302,
      });
      assert.deepEqual(await router.resolve('/app/legacy'), {
        kind: 'redirect',
        mount: '/app',
        location: '/app/contacts',
        status: 302,
      });
    });
  });
}

// A mount's malformedUrl verdict, answered alike by every tier.
for (const strategy of TIERS) {
  describe(`malformedUrl (${strategy} strategy)`, () => {
    const resolveWith = (malformedUrl: MountConfig['malformedUrl']) =>
      createServerRouter({
        mounts: { '/app': { ...appMountWith404(strategy), malformedUrl } },
      }).resolve('/app/contacts/100%');

    it('answers with the verdict it names, the mount added', async () => {
      assert.deepEqual(await resolveWith({ kind: 'notFound' }), {
        kind: 'notFound',
        mount: '/app',
      });
      assert.deepEqual(await resolveWith({ kind: 'shell', status: 404 }), {
        kind: 'shell',
        mount: '/app',
        status: 404,
      });
      assert.deepEqual(await resolveWith({ kind: 'shell' }), {
        kind: 'shell',
        mount: '/app',
      });
      assert.deepEqual(
        await resolveWith({
          kind: 'redirect',
          location: '/app/contacts',
          status: 302,
        }),
        {
          kind: 'redirect',
          mount: '/app',
          location: '/app/contacts',
          status: 302,
        },
      );
      assert.deepEqual(
        await resolveWith({ kind: 'redirect', location: '/app/contacts' }),
        {
          kind: 'redirect',
          mount: '/app',
          location: '/app/contacts',
          status: 302,
        },
        'a redirect status defaults to 302',
      );
    });

    it('ranks a route that cannot decode the path as core ranks it', async () => {
      const router = createServerRouter({
        mounts: {
          '/app': {
            ...(strategy === 'trie'
              ? { strategy: 'matcher', routeIndex: routeTrie }
              : { strategy }),
            routes: [
              { name: 'promo', url: '/promo/100%' },
              { name: 'code', url: '/promo/:code' },
            ],
          },
        },
      });

      assert.deepEqual(
        await router.resolve('/app/promo/100%'),
        { kind: 'shell', mount: '/app' },
        'the static route matches first, so the param route never decodes',
      );
      assert.deepEqual(await router.resolve('/app/promo/50%'), {
        kind: 'shell',
        mount: '/app',
        status: 400,
      });
      assert.equal(
        registeredDelegates(router)?.undecodable('/app/promo/100%'),
        null,
      );
    });

    it('leaves a path no route matches to otherwise', async () => {
      const router = createServerRouter({
        mounts: {
          '/app': {
            ...appMountWith404(strategy),
            malformedUrl: { kind: 'notFound' },
          },
        },
      });

      assert.deepEqual(await router.resolve('/app/contacts/3/100%'), {
        kind: 'shell',
        mount: '/app',
        status: 404,
      });
    });
  });
}

describe('malformedUrl construction checks', () => {
  it('throws for a kind it cannot answer with', () => {
    assert.throws(
      () =>
        createServerRouter({
          mounts: {
            // @ts-expect-error -- a delegate verdict needs a matched state
            '/app': { routes: [], malformedUrl: { kind: 'delegate' } },
          },
        }),
      /Mount '\/app': malformedUrl kind must be 'shell', 'notFound' or 'redirect'/,
    );
  });

  it('throws for a redirect without a location', () => {
    assert.throws(
      () =>
        createServerRouter({
          mounts: {
            '/app': {
              routes: [],
              malformedUrl: { kind: 'redirect', location: '', status: 302 },
            },
          },
        }),
      /Mount '\/app': a malformedUrl redirect needs a location/,
    );
  });

  for (const status of [304, 200])
    it(`throws for status ${status} on a redirect, as a JS caller may write it`, () => {
      assert.throws(
        () =>
          createServerRouter({
            mounts: {
              '/app': {
                routes: [],
                malformedUrl: {
                  kind: 'redirect',
                  location: '/app',
                  // SAFETY: a JS caller may pass any number; the construction check is under test.
                  status: status as RedirectStatusCode,
                },
              },
            },
          }),
        /a malformedUrl redirect status must be one of 301, 302, 303, 307, 308/,
      );
    });

  for (const status of [99, 400.5, 304, 204])
    it(`throws for status ${status} on a shell`, () => {
      assert.throws(
        () =>
          createServerRouter({
            mounts: {
              '/app': { routes: [], malformedUrl: { kind: 'shell', status } },
            },
          }),
        /a malformedUrl shell status must be an integer from 200 to 599 that carries a body/,
      );
    });
});

// The mount's config reaches both tiers: core compiles state urls at
// registration, so simulate must apply it before the routes register.
for (const strategy of TIERS) {
  describe(`url config (${strategy} strategy)`, () => {
    // An optional path param mid-url, and a redirect that formats it at its default.
    const squashMount = (config: MountConfig['config'] = {}): MountConfig => {
      const mount = appMount(strategy);

      return {
        ...mount,
        config,
        routes: [
          ...mount.routes,
          {
            name: 'docs',
            url: '/docs/:section/page',
            params: { section: { value: 'intro' } },
          },
          { name: 'manual', url: '/manual', redirectTo: 'docs' },
        ],
      };
    };

    const router = createServerRouter({
      mounts: {
        '/app': appMount(strategy),
        '/loose': { ...appMount(strategy), config: { strict: false } },
        // routeTrie can't express caseInsensitive, so the trie tier scans this one.
        '/nocase': {
          ...appMount(strategy === 'trie' ? 'matcher' : strategy),
          config: { caseInsensitive: true },
        },
        '/nosquash': squashMount(),
        '/squash': squashMount({ defaultSquashPolicy: true }),
        '/tilde': squashMount({ defaultSquashPolicy: '~' }),
      },
    });

    const shell = (mount: string) => ({ kind: 'shell', mount });

    const redirect = (mount: string, location: string) => ({
      kind: 'redirect',
      mount,
      location,
      status: 302,
    });

    it('keeps strict, case-sensitive matching by default', async () => {
      assert.deepEqual(await router.resolve('/app/welcome/'), {
        kind: 'notFound',
        mount: '/app',
      });
      assert.deepEqual(await router.resolve('/app/WELCOME'), {
        kind: 'notFound',
        mount: '/app',
      });
    });

    it('matches routes and redirects with a trailing slash under strict: false', async () => {
      // The second pass runs on pooled routers: reset() leaves url config alone.
      for (let pass = 0; pass < 2; pass++) {
        assert.deepEqual(
          await router.resolve('/loose/welcome'),
          shell('/loose'),
        );
        assert.deepEqual(
          await router.resolve('/loose/welcome/'),
          shell('/loose'),
        );
        assert.deepEqual(
          await router.resolve('/loose/contacts/3/'),
          shell('/loose'),
        );
        assert.deepEqual(
          await router.resolve('/loose/legacy/'),
          redirect('/loose', '/loose/contacts'),
        );
        assert.deepEqual(
          await router.resolve('/loose/old-inbox/'),
          redirect('/loose', '/loose/inbox?page=2'),
        );
      }
    });

    it('matches routes and redirects in any case under caseInsensitive: true', async () => {
      for (let pass = 0; pass < 2; pass++) {
        assert.deepEqual(
          await router.resolve('/nocase/WELCOME'),
          shell('/nocase'),
        );
        assert.deepEqual(
          await router.resolve('/nocase/Contacts/3'),
          shell('/nocase'),
        );
        assert.deepEqual(
          await router.resolve('/nocase/LEGACY'),
          redirect('/nocase', '/nocase/contacts'),
        );
        assert.deepEqual(
          await router.resolve('/nocase/Old-Inbox'),
          redirect('/nocase', '/nocase/inbox?page=2'),
        );
      }
    });

    it('writes defaulted params out by default', async () => {
      assert.deepEqual(await router.resolve('/nosquash/docs/page'), {
        kind: 'notFound',
        mount: '/nosquash',
      });
      assert.deepEqual(
        await router.resolve('/nosquash/docs/intro/page'),
        shell('/nosquash'),
      );
      assert.deepEqual(
        await router.resolve('/nosquash/manual'),
        redirect('/nosquash', '/nosquash/docs/intro/page'),
      );
    });

    it('drops defaulted params and a slash under defaultSquashPolicy: true', async () => {
      for (let pass = 0; pass < 2; pass++) {
        assert.deepEqual(
          await router.resolve('/squash/docs/page'),
          shell('/squash'),
        );
        assert.deepEqual(
          await router.resolve('/squash/docs/intro/page'),
          shell('/squash'),
        );
        assert.deepEqual(
          await router.resolve('/squash/docs/guide/page'),
          shell('/squash'),
        );
        assert.deepEqual(
          await router.resolve('/squash/manual'),
          redirect('/squash', '/squash/docs/page'),
        );
      }
    });

    it('spells defaulted params as the placeholder under a string defaultSquashPolicy', async () => {
      for (let pass = 0; pass < 2; pass++) {
        assert.deepEqual(
          await router.resolve('/tilde/docs/~/page'),
          shell('/tilde'),
        );
        assert.deepEqual(
          await router.resolve('/tilde/docs/intro/page'),
          shell('/tilde'),
        );
        assert.deepEqual(await router.resolve('/tilde/docs/page'), {
          kind: 'notFound',
          mount: '/tilde',
        });
        assert.deepEqual(
          await router.resolve('/tilde/manual'),
          redirect('/tilde', '/tilde/docs/~/page'),
        );
      }
    });
  });
}

const delegateMount = (strategy: Tier): MountConfig => ({
  ...tierConfig(strategy),
  routes: [
    { name: 'home', url: '' },
    { name: 'claims', url: '/claims', delegate: 'ledger' },
    // Not inherited: a child of a delegating state serves the shell.
    { name: 'claims.detail', url: '/:claimId' },
    { name: 'receipt', url: '/receipts/{receiptId:int}', delegate: 'ledger' },
    { name: 'search', url: '/search?q', delegate: 'ledger' },
    { name: 'old', url: '/old-claims', redirectTo: 'home' },
  ],
  redirects: [{ pattern: '/submit', to: 'home' }],
});

for (const strategy of TIERS) {
  describe(`delegate verdicts (${strategy} strategy)`, () => {
    const router = createServerRouter({
      mounts: { '/app': delegateMount(strategy) },
    });

    it('marks no state for a malformed percent-escape in a path param', async () => {
      assert.deepEqual(await router.resolve('/app/claims/100%'), {
        kind: 'shell',
        mount: '/app',
        status: 400,
      });
      assert.equal(
        await registeredDelegates(router)?.markedFor('/app/claims/100%'),
        null,
      );
    });

    it('delegates a delegating state with its key, state and params', async () => {
      assert.deepEqual(await router.resolve('/app/claims'), {
        kind: 'delegate',
        mount: '/app',
        subpath: '/claims',
        delegate: 'ledger',
        state: 'claims',
        params: {},
      });
      assert.deepEqual(await router.resolve('/app/receipts/7?x=1'), {
        kind: 'delegate',
        mount: '/app',
        subpath: '/receipts/7',
        delegate: 'ledger',
        state: 'receipt',
        params: { receiptId: 7 },
      });
    });

    it('resolves path params only: search params keep their defaults', async () => {
      const verdict = await router.resolve('/app/search?q=claims');
      assert.equal(verdict.kind, 'delegate');
      assert.equal(verdict.kind === 'delegate' && verdict.params.q, undefined);
    });

    it('matches delegates without a transition, agreeing with resolve', async () => {
      const registration = registeredDelegates(router);
      assert.ok(registration);

      for (const path of ['/app/claims', '/app/receipts/7', '/app/claims/3'])
        assert.deepEqual(
          await registration.markedFor(path),
          ((verdict) => (verdict.kind === 'delegate' ? verdict : null))(
            await router.resolve(path),
          ),
        );

      for (const path of ['/app/old-claims', '/app/submit', '/app', '/x'])
        assert.equal(await registration.markedFor(path), null);
    });

    it('serves the shell for a child of a delegating state', async () => {
      assert.deepEqual(await router.resolve('/app/claims/3'), {
        kind: 'shell',
        mount: '/app',
      });
    });

    // The matcher tier evaluates rules before routes; core's rule sort ranks an equally specific state url first.
    it('orders a redirect rule over a delegating url as the tier orders any rule', async () => {
      const shadowed = createServerRouter({
        mounts: {
          '/app': {
            ...delegateMount(strategy),
            redirects: [{ pattern: '/claims', to: 'home' }],
          },
        },
      });

      const verdict = await shadowed.resolve('/app/claims');
      assert.equal(
        verdict.kind,
        strategy === 'simulate' ? 'delegate' : 'redirect',
      );
      assert.deepEqual(
        await registeredDelegates(shadowed)?.markedFor('/app/claims'),
        verdict.kind === 'delegate' ? verdict : null,
      );
    });

    it('counts a delegating bare base as served', () => {
      const bare = createServerRouter({
        mounts: {
          '/api': {
            ...tierConfig(strategy),
            routes: [{ name: 'api', url: '', delegate: 'api' }],
          },
        },
      });

      assert.deepEqual(diagnoseMounts(bare), []);
    });
  });
}

for (const strategy of TIERS) {
  describe(`abstract states (${strategy} strategy)`, () => {
    const routes: MountConfig['routes'] = [
      { name: 'home', url: '' },
      { name: 'mission', url: '/mission', abstract: true },
      { name: 'mission.log', url: '/log' },
      { name: 'crew', url: '/crew/:id', abstract: true, params: { id: '1' } },
      { name: 'crew.bio', url: '/bio' },
      { name: 'notFound' },
    ];

    const router = createServerRouter({
      mounts: {
        '/app': { ...tierConfig(strategy), routes },
        '/with404': {
          ...tierConfig(strategy),
          routes,
          otherwise: { state: 'notFound' },
        },
        '/bare': {
          ...tierConfig(strategy),
          routes: [
            { name: 'root', url: '', abstract: true },
            { name: 'root.page', url: '/page' },
          ],
        },
      },
    });

    it('serves the shell for the children of an abstract state', async () => {
      for (const path of ['/app/mission/log', '/app/crew/3/bio'])
        assert.deepEqual(await router.resolve(path), {
          kind: 'shell',
          mount: '/app',
        });
    });

    it("leaves the abstract state's own url unmatched", async () => {
      for (const path of ['/app/mission', '/app/crew/3'])
        assert.deepEqual(await router.resolve(path), {
          kind: 'notFound',
          mount: '/app',
        });
      assert.deepEqual(await router.resolve('/with404/mission'), {
        kind: 'shell',
        mount: '/with404',
        status: 404,
      });
    });

    it('reports an abstract bare base as a 404', () => {
      assert.deepEqual(
        diagnoseMounts(router).map(({ kind, mount }) => [kind, mount]),
        [['bareBaseNotFound', '/bare']],
      );
    });
  });
}

describe('abstract state configuration', () => {
  const routes: MountConfig['routes'] = [
    { name: 'mission', url: '/mission', abstract: true },
    { name: 'mission.log', url: '/log' },
    { name: 'frame', abstract: true },
  ];

  const mountOf = (config: Partial<MountConfig>) => () =>
    createServerRouter({
      mounts: { '/app': { ...config, routes: config.routes ?? routes } },
    });

  for (const strategy of ['matcher', 'simulate'] as const)
    it(`rejects a redirect onto an abstract state at construction (${strategy} strategy)`, () => {
      assert.throws(
        mountOf({
          strategy,
          routes: [
            ...routes,
            { name: 'old', url: '/old', redirectTo: 'mission' },
          ],
        }),
        /State 'old' redirects to abstract state 'mission'/,
      );
      assert.throws(
        mountOf({
          strategy,
          redirects: [{ pattern: '/go', to: { state: 'frame' } }],
        }),
        /Rule '\/go' redirects to abstract state 'frame'/,
      );
    });

  it('rejects an abstract otherwise state at construction', () => {
    assert.throws(
      mountOf({ otherwise: { state: 'frame' } }),
      /otherwise state 'frame' must not be abstract/,
    );
  });

  it('rejects an abstract delegating or response state at construction', () => {
    assert.throws(
      mountOf({
        routes: [{ name: 'cmd', url: '/cmd', abstract: true, delegate: 'x' }],
      }),
      /delegating state 'cmd' cannot be abstract/,
    );
    assert.throws(
      mountOf({
        routes: [
          { name: 'feed', url: '/feed', abstract: true, response: true },
        ],
      }),
      /response state 'feed' cannot be abstract/,
    );
  });
});

describe('delegate configuration', () => {
  const mountOf = (routes: MountConfig['routes']) => ({
    mounts: { '/app': { routes } },
  });

  it('rejects a url-less, redirecting or empty delegate at construction', () => {
    assert.throws(
      () => createServerRouter(mountOf([{ name: 'cmd', delegate: 'ledger' }])),
      /delegating state 'cmd' must declare a url/,
    );
    assert.throws(
      () =>
        createServerRouter(
          mountOf([
            { name: 'home', url: '/' },
            { name: 'cmd', url: '/cmd', delegate: 'x', redirectTo: 'home' },
          ]),
        ),
      /delegating state 'cmd' cannot also declare redirectTo/,
    );
    assert.throws(
      () =>
        createServerRouter(
          mountOf([{ name: 'cmd', url: '/cmd', delegate: '' }]),
        ),
      /state 'cmd' delegate must not be empty/,
    );
  });

  it('rejects a redirect onto a delegating state at construction', () => {
    const routes = [
      { name: 'home', url: '' },
      { name: 'claims', url: '/claims', delegate: 'ledger' },
    ];

    assert.throws(
      () =>
        createServerRouter(
          mountOf([
            ...routes,
            { name: 'old', url: '/old', redirectTo: 'claims' },
          ]),
        ),
      /Mount '\/app': state 'old' redirects to delegating state 'claims'/,
    );
    assert.throws(
      () =>
        createServerRouter({
          mounts: {
            '/app': {
              routes,
              redirects: [{ pattern: '/submit', to: { state: 'claims' } }],
            },
          },
        }),
      /rule '\/submit' redirects to delegating state 'claims'/,
    );
  });

  it('reports the keys a router names, and nothing for a foreign router', () => {
    const router = createServerRouter({
      mounts: {
        '/app': delegateMount('matcher'),
        '/api': { routes: [{ name: 'api', url: '', delegate: 'api' }] },
      },
    });

    assert.deepEqual([...(registeredDelegates(router)?.keys ?? [])].sort(), [
      'api',
      'ledger',
    ]);
    assert.equal(
      registeredDelegates({ resolve: () => Promise.reject(new Error()) }),
      undefined,
    );
  });

  it('matches no delegate on a mount that names no keys', async () => {
    const router = createServerRouter({
      mounts: {
        '/app': delegateMount('simulate'),
        '/static': appMount('simulate'),
      },
    });

    const registration = registeredDelegates(router);
    assert.ok(registration);
    assert.equal(await registration.markedFor('/static/welcome'), null);
  });

  it('matches no delegate when the simulate router throws', async (t) => {
    const router = createServerRouter({
      mounts: { '/app': delegateMount('simulate') },
    });

    const registration = registeredDelegates(router);
    assert.ok(registration);
    t.mock.method(routerPrototypes().urlService, 'match', () => {
      throw new Error('tripped');
    });

    assert.equal(await registration.markedFor('/app/claims'), null);
  });
});

const responseMount = (strategy: Tier): MountConfig => ({
  ...tierConfig(strategy),
  routes: [
    { name: 'home', url: '' },
    { name: 'pkg', url: '/{pkg}' },
    { name: 'pkg.latest', url: '/latest', response: true },
    // Not inherited: a child of a response state serves the shell.
    { name: 'pkg.latest.notes', url: '/notes' },
    { name: 'badge', url: '/badge.svg', response: true },
    { name: 'claims', url: '/claims', delegate: 'ledger' },
    { name: 'old', url: '/old-badge', redirectTo: 'badge' },
  ],
});

for (const strategy of TIERS) {
  describe(`response verdicts (${strategy} strategy)`, () => {
    const router = createServerRouter({
      mounts: { '/app': responseMount(strategy) },
    });

    it('answers a response state with its name and params', async () => {
      assert.deepEqual(await router.resolve('/app/lit/latest'), {
        kind: 'response',
        mount: '/app',
        subpath: '/lit/latest',
        state: 'pkg.latest',
        params: { pkg: 'lit' },
      });
      assert.deepEqual(await router.resolve('/app/badge.svg?style=flat'), {
        kind: 'response',
        mount: '/app',
        subpath: '/badge.svg',
        state: 'badge',
        params: {},
      });
    });

    it('serves the shell for a page and for a child of a response state', async () => {
      assert.deepEqual(await router.resolve('/app/lit'), {
        kind: 'shell',
        mount: '/app',
      });
      assert.deepEqual(await router.resolve('/app/lit/latest/notes'), {
        kind: 'shell',
        mount: '/app',
      });
    });

    it('redirects onto a response state', async () => {
      assert.deepEqual(await router.resolve('/app/old-badge'), {
        kind: 'redirect',
        mount: '/app',
        location: '/app/badge.svg',
        status: 302,
      });
    });

    it('matches response states without a transition, agreeing with resolve', async () => {
      const registration = registeredDelegates(router);
      assert.ok(registration);
      assert.deepEqual([...registration.responses], ['pkg.latest', 'badge']);

      for (const path of ['/app/lit/latest', '/app/badge.svg', '/app/claims'])
        assert.deepEqual(
          await registration.markedFor(path),
          await router.resolve(path),
        );

      for (const path of ['/app/lit', '/app/lit/latest/notes', '/app'])
        assert.equal(await registration.markedFor(path), null);
    });

    it('counts a response state at the bare base as served', () => {
      const bare = createServerRouter({
        mounts: {
          '/feed': {
            ...tierConfig(strategy),
            routes: [{ name: 'feed', url: '', response: true }],
          },
        },
      });

      assert.deepEqual(diagnoseMounts(bare), []);
    });
  });
}

describe('response configuration', () => {
  const mountOf = (routes: MountConfig['routes']) => ({
    mounts: { '/app': { routes } },
  });

  it('rejects a url-less, redirecting or delegating response state at construction', () => {
    assert.throws(
      () => createServerRouter(mountOf([{ name: 'feed', response: true }])),
      /response state 'feed' must declare a url/,
    );
    assert.throws(
      () =>
        createServerRouter(
          mountOf([
            { name: 'home', url: '/' },
            { name: 'feed', url: '/feed', response: true, redirectTo: 'home' },
          ]),
        ),
      /response state 'feed' cannot also declare redirectTo/,
    );
    assert.throws(
      () =>
        createServerRouter(
          mountOf([
            { name: 'feed', url: '/feed', response: true, delegate: 'x' },
          ]),
        ),
      /response state 'feed' cannot also delegate/,
    );
  });
});

describe('otherwise configuration', () => {
  it('is per-mount: an undeclared mount keeps its notFound verdict', async () => {
    const router = createServerRouter({
      mounts: {
        '/app': appMountWith404('matcher'),
        '/other': appMount('matcher'),
      },
    });

    assert.deepEqual(await router.resolve('/app/nope'), {
      kind: 'shell',
      mount: '/app',
      status: 404,
    });
    assert.deepEqual(await router.resolve('/other/nope'), {
      kind: 'notFound',
      mount: '/other',
    });
    assert.deepEqual(await router.resolve('/elsewhere'), { kind: 'notFound' });
  });

  it('rejects undeclared and url-full otherwise states at construction', () => {
    assert.throws(
      () =>
        createServerRouter({
          mounts: {
            '/app': {
              routes: [{ name: 'a', url: '/a' }],
              otherwise: { state: 'missing' },
            },
          },
        }),
      /otherwise state 'missing' is not declared/,
    );
    assert.throws(
      () =>
        createServerRouter({
          mounts: {
            '/app': {
              routes: [{ name: 'a', url: '/a' }],
              otherwise: { state: 'a' },
            },
          },
        }),
      /must be url-less/,
    );
  });
});

describe('mount handling', () => {
  it('routes to the longest matching mount base', async () => {
    const router = createServerRouter({
      mounts: {
        '/': { routes: [{ name: 'root', url: '/root' }] },
        '/app': appMount('matcher'),
      },
    });

    assert.deepEqual(await router.resolve('/app/welcome'), {
      kind: 'shell',
      mount: '/app',
    });
    assert.deepEqual(await router.resolve('/root'), {
      kind: 'shell',
      mount: '/',
    });
    // The owning mount's verdict never falls through to a shorter base.
    assert.deepEqual(await router.resolve('/app/nope'), {
      kind: 'notFound',
      mount: '/app',
    });
  });

  it('joins redirect locations onto a root mount cleanly', async () => {
    const router = createServerRouter({
      mounts: { '/': appMount('matcher') },
    });

    assert.deepEqual(await router.resolve('/'), {
      kind: 'redirect',
      mount: '/',
      location: '/welcome',
      status: 302,
    });
  });

  it('rejects invalid and duplicate mounts, and bad matcher config, eagerly', () => {
    assert.throws(
      () => createServerRouter({ mounts: { app: appMount('matcher') } }),
      /must start with '\/'/,
    );
    assert.throws(
      () =>
        createServerRouter({
          mounts: { '/app': appMount('matcher'), '/app/': appMount('matcher') },
        }),
      /unique/,
    );
    assert.throws(
      () =>
        createServerRouter({
          mounts: {
            '/app': {
              routes: [{ name: 'a', url: '/a', redirectTo: 'missing' }],
            },
          },
        }),
      /unknown or url-less state 'missing'/,
    );
  });
});

describe('mount diagnostics', () => {
  const warnings = (t: TestContext, mounts: Record<string, MountConfig>) => {
    const messages: string[] = [];

    const warn = t.mock.method(console, 'warn', (message: string) => {
      messages.push(message);
    });

    createServerRouter({ mounts });
    warn.mock.restore();

    return messages;
  };

  const unserved = (strategy: Tier): MountConfig => ({
    ...tierConfig(strategy),
    routes: [{ name: 'a', url: '/a' }],
  });

  // A squashed param whose `is` throws: only resolving the bare base calls it.
  const trippedMount = {
    routes: [
      {
        name: 'item',
        url: '/:id',
        params: {
          id: {
            type: {
              name: 'tripped',
              pattern: /[^/]*/,
              is: (_value: unknown): _value is string => {
                throw new Error('tripped');
              },
              decode: (value: string) => value,
            },
            value: 'x',
            squash: true,
          },
        },
      },
    ],
  } satisfies MountConfig;

  const served = {
    '/app-hash': {
      routes: [{ name: 'root', url: '' }],
      config: { strict: false },
    },
    '/plain': { routes: [{ name: 'root', url: '' }] },
    '/plain-trie': {
      routes: [{ name: 'root', url: '' }],
      routeIndex: routeTrie,
    },
    '/rule': appMount('matcher'),
    '/rule-trie': appMount('trie'),
    '/': { routes: [{ name: 'a', url: '/a' }] },
  } satisfies Record<string, MountConfig>;

  // Built silently, so the findings come from diagnoseMounts alone.
  const diagnosed = (mounts: Record<string, MountConfig>) => {
    const restore = stubDev(false);

    try {
      return diagnoseMounts(createServerRouter({ mounts }));
    } finally {
      restore();
    }
  };

  for (const strategy of TIERS) {
    it(`reports each mount whose bare base 404s, in declaration order (${strategy} strategy)`, () => {
      const diagnostics = diagnosed({
        '/b/': unserved(strategy),
        '/served': appMount(strategy),
        '/a': unserved(strategy),
      });

      assert.deepEqual(
        diagnostics.map(({ kind, mount }) => ({ kind, mount })),
        [
          { kind: 'bareBaseNotFound', mount: '/b' },
          { kind: 'bareBaseNotFound', mount: '/a' },
        ],
      );
      const [{ message }] = diagnostics;
      assert.match(message, /mount '\/b' answers its bare base/);
      assert.match(message, /url: '' route/);
      assert.match(message, /\{ pattern: \/\^\\\/\?\$\/, to: '<state>' \}/);
    });
  }

  it('counts the otherwise shell-404 as a 404, a root redirect beside it as served', () => {
    assert.deepEqual(diagnosed({ '/app': appMountWith404('matcher') }), []);
    assert.deepEqual(
      diagnosed({
        '/app': {
          routes: [{ name: 'a', url: '/a' }, { name: 'notFound' }],
          otherwise: { state: 'notFound' },
        },
      }).map(({ mount }) => mount),
      ['/app'],
    );
  });

  it('skips a mount whose bare-base resolve throws, and still reports the others', (t) => {
    const warn = t.mock.method(console, 'warn', () => {});

    const table = {
      '/tripped': trippedMount,
      '/a': unserved('matcher'),
    } satisfies Record<string, MountConfig>;

    const router = createServerRouter({ mounts: table });

    assert.deepEqual(
      diagnoseMounts(router).map(({ mount }) => mount),
      ['/a'],
    );
    assert.equal(warn.mock.callCount(), 1);
    assert.deepEqual(
      diagnosed(table).map(({ mount }) => mount),
      ['/a'],
    );
  });

  it("finds nothing for a url: '' route, its strict: false slash form, the root rule, and the '/' mount", () => {
    // The CI usage: an empty result is the assertion.
    assert.deepEqual(diagnosed(served), []);
  });

  const mixed = {
    ...served,
    '/x': unserved('matcher'),
    '/y': unserved('simulate'),
  } satisfies Record<string, MountConfig>;

  const messages = () =>
    diagnosed(mixed).map(
      ({ message }) => `ui-router-server: createServerRouter: ${message}`,
    );

  it('warns at construction in development with exactly the diagnostics messages', (t) => {
    assert.equal(messages().length, 2);
    assert.deepEqual(warnings(t, mixed), messages());
    assert.deepEqual(warnings(t, served), []);
  });

  it('stays silent in production, where diagnoseMounts still reports', (t) => {
    t.after(stubDev(false));

    assert.deepEqual(warnings(t, mixed), []);
    assert.deepEqual(
      diagnosed(mixed).map(({ mount }) => mount),
      ['/x', '/y'],
    );
  });

  for (const [nodeEnv, warns] of [
    [undefined, true],
    ['development', true],
    ['test', true],
    ['production', false],
  ] as const) {
    it(`warns under node unless NODE_ENV is production (NODE_ENV=${nodeEnv})`, (t) => {
      const previous = process.env.NODE_ENV;

      t.after(() => {
        if (previous === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = previous;
      });

      if (nodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = nodeEnv;

      assert.deepEqual(warnings(t, mixed), warns ? messages() : []);
    });
  }

  it('never diagnoses in production, nor under node with NODE_ENV=production', (t) => {
    t.mock.method(console, 'warn', () => {});
    const router = createServerRouter({ mounts: mixed });
    const diagnose = t.mock.fn(diagnoseMounts);
    const previous = process.env.NODE_ENV;

    t.after(() => {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
    });

    const restoreDev = stubDev(false);
    warnMountDiagnostics(router, diagnose);
    restoreDev();

    process.env.NODE_ENV = 'production';
    warnMountDiagnostics(router, diagnose);

    assert.equal(diagnose.mock.callCount(), 0);
  });

  it('skips an ignored kind on its mount alone, in warnings and diagnoseMounts', (t) => {
    const table = {
      '/quiet': {
        ...unserved('matcher'),
        ignoreDiagnostics: ['bareBaseNotFound'],
      },
      '/loud': unserved('simulate'),
      '/served': {
        ...appMount('matcher'),
        ignoreDiagnostics: ['bareBaseNotFound'],
      },
    } satisfies Record<string, MountConfig>;

    const [finding, ...rest] = diagnosed(table);

    assert.deepEqual(rest, []);
    assert.equal(finding.mount, '/loud');
    assert.deepEqual(warnings(t, table), [
      `ui-router-server: createServerRouter: ${finding.message}`,
    ]);
  });

  it('throws at construction for an unknown ignoreDiagnostics kind', () => {
    // SAFETY: deliberately outside MountDiagnosticKind, as untyped JS could pass
    const config = JSON.parse(
      '{ "routes": [], "ignoreDiagnostics": ["bareBase"] }',
    ) as MountConfig;

    assert.throws(
      () => createServerRouter({ mounts: { '/app': config } }),
      /Mount '\/app': ignoreDiagnostics names unknown kind 'bareBase' \(known: bareBaseNotFound\)/,
    );
  });

  it('throws for a router createServerRouter did not build', () => {
    const fake = {
      resolve: () => Promise.resolve({ kind: 'notFound' as const }),
    };

    assert.throws(
      () => diagnoseMounts(fake),
      /diagnoseMounts: expected a router from createServerRouter in this copy of ui-router-server/,
    );
  });

  it('throws for an invalid table before it warns', (t) => {
    const warn = t.mock.method(console, 'warn', () => {});
    const duplicate = { '/app': { routes: [] }, '/app/': { routes: [] } };

    assert.throws(() => createServerRouter({ mounts: duplicate }), /unique/);
    assert.equal(warn.mock.callCount(), 0);
  });
});

describe('simulate strategy isolation', () => {
  it('resolves concurrent requests independently', async () => {
    const router = createServerRouter({
      mounts: { '/app': appMount('simulate') },
    });

    const verdicts = await Promise.all([
      router.resolve('/app'),
      router.resolve('/app/welcome'),
      router.resolve('/app/legacy'),
      router.resolve('/app'),
    ]);

    assert.deepEqual(
      verdicts.map((verdict) =>
        verdict.kind === 'redirect' ? verdict.location : verdict.kind,
      ),
      ['/app/welcome', 'shell', '/app/contacts', '/app/welcome'],
    );
  });

  it('leaves no timer pending once a verdict resolves', async () => {
    const router = createServerRouter({
      mounts: { '/app': appMount('simulate') },
    });

    const pendingTimers = () =>
      process.getActiveResourcesInfo().filter((name) => name === 'Timeout')
        .length;

    const before = pendingTimers();
    await router.resolve('/app/legacy');

    assert.equal(pendingTimers(), before);
  });

  // Shell, redirect and 404 verdicts, plus the param-carrying states a reused
  // router could leak into the next request through inherited params.
  const probes = [
    '/app',
    '/app/welcome',
    '/app/legacy',
    '/app/first',
    '/app/contacts',
    '/app/contacts/3',
    '/app/contacts/4',
    '/app/inbox',
    '/app/old-inbox',
    '/app/nope',
  ];

  const freshVerdict = (path: string) =>
    createServerRouter({
      mounts: { '/app': appMountWith404('simulate') },
    }).resolve(path);

  it('resolves interleaved requests on one mount to distinct verdicts', async () => {
    const router = createServerRouter({
      mounts: { '/app': appMountWith404('simulate') },
    });

    const expected = await Promise.all(probes.map(freshVerdict));

    // Warm the pool, then interleave three rounds in a rotated order.
    await Promise.all(probes.map((path) => router.resolve(path)));

    const rounds = [0, 1, 2].map((round) => [
      ...probes.slice(round * 4),
      ...probes.slice(0, round * 4),
    ]);

    const verdicts = await Promise.all(
      rounds.flat().map((path) => router.resolve(path)),
    );

    assert.deepEqual(
      verdicts,
      rounds.flat().map((path) => expected[probes.indexOf(path)]),
    );
  });

  it('leaks no state from one request into the next', async () => {
    const router = createServerRouter({
      mounts: { '/app': appMountWith404('simulate') },
    });

    const expected = await Promise.all(probes.map(freshVerdict));

    // Sequential pairs run on the same pooled router, each after every other.
    for (const before of probes) {
      for (const [index, path] of probes.entries()) {
        await router.resolve(before);
        assert.deepEqual(
          await router.resolve(path),
          expected[index],
          `${path} after ${before}`,
        );
      }
    }
  });

  it('reuses a router after a redirect, an otherwise 404 and a timeout', async () => {
    let release = (): void => {};

    // Data-only declarations can't hang a transition; a core resolve can.
    const hang = {
      name: 'hang',
      url: '/hang',
      resolve: [
        {
          token: 'never',
          resolveFn: () =>
            new Promise<void>((resolve) => {
              release = resolve;
            }),
        },
      ],
    };

    const mount = appMountWith404('simulate');

    const router = createServerRouter({
      mounts: { '/app': { ...mount, routes: [...mount.routes, hang] } },
    });

    const redirect = {
      kind: 'redirect',
      mount: '/app',
      location: '/app/contacts',
      status: 302,
    };

    const notFound = { kind: 'shell', mount: '/app', status: 404 };

    assert.deepEqual(await router.resolve('/app/legacy'), redirect);
    assert.deepEqual(await router.resolve('/app/legacy'), redirect);
    assert.deepEqual(await router.resolve('/app/nope'), notFound);
    assert.deepEqual(await router.resolve('/app/nope'), notFound);
    assert.deepEqual(await router.resolve('/app/old-inbox'), {
      kind: 'redirect',
      mount: '/app',
      location: '/app/inbox?page=2',
      status: 302,
    });
    assert.deepEqual(await router.resolve('/app/inbox'), {
      kind: 'shell',
      mount: '/app',
    });

    const pendingTimers = () =>
      process.getActiveResourcesInfo().filter((name) => name === 'Timeout')
        .length;

    const timers = pendingTimers();

    // The timed-out router is still mid-transition; it must never serve again.
    assert.deepEqual(await router.resolve('/app/hang'), {
      kind: 'shell',
      mount: '/app',
    });
    assert.equal(pendingTimers(), timers);
    const pending = router.resolve('/app/legacy');
    release();
    assert.deepEqual(await pending, redirect);
    assert.deepEqual(await router.resolve('/app/nope'), notFound);
  });
});

describe('simulate prewarm', () => {
  // A headless router registers its states into its own registry, so distinct registries are builds.
  const countBuilds = () => {
    const register = mock.method(routerPrototypes().stateRegistry, 'register');

    return {
      register,
      builds: () => new Set(register.mock.calls.map((call) => call.this)).size,
    };
  };

  const prewarmed = (prewarm?: number, setup?: MountConfig['setup']) =>
    createServerRouter({
      mounts: {
        '/app': { ...appMount('simulate'), prewarm, setup },
        '/static': appMount('matcher'),
      },
    });

  it('builds the prewarm count before the first request, which builds none', async (t) => {
    const { register, builds } = countBuilds();
    t.after(() => register.mock.restore());
    const router = prewarmed(3);

    assert.deepEqual(await router.resolve('/app/welcome'), {
      kind: 'shell',
      mount: '/app',
    });
    assert.equal(builds(), 3);
  });

  it('serves as many concurrent requests as it prewarmed without a build', async (t) => {
    const { register, builds } = countBuilds();
    t.after(() => register.mock.restore());
    const router = prewarmed(3);
    const paths = ['/app/welcome', '/app/legacy', '/app'];

    await Promise.all(paths.map((path) => router.resolve(path)));
    assert.equal(builds(), 3);

    await Promise.all([...paths, '/app'].map((path) => router.resolve(path)));
    assert.equal(builds(), 4);
  });

  it('spends each prewarmed router on one request on a mount with setup', async (t) => {
    const { register, builds } = countBuilds();
    t.after(() => register.mock.restore());
    const router = prewarmed(2, () => {});

    for (const built of [2, 2, 3, 4]) {
      await router.resolve('/app/welcome');
      assert.equal(builds(), built);
    }
  });

  it('builds nothing at construction by default', async (t) => {
    const { register, builds } = countBuilds();
    t.after(() => register.mock.restore());

    for (const prewarm of [undefined, 0]) {
      const router = prewarmed(prewarm);
      await router.resolve('/static/welcome');
      await router.resolve('/elsewhere');
    }

    assert.equal(builds(), 0);
  });

  it('rejects an invalid count, or a positive count on a matcher mount, at construction', async () => {
    for (const prewarm of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 17])
      assert.throws(
        () => prewarmed(prewarm),
        /Mount '\/app': prewarm must be an integer from 0 to 16/,
        `${prewarm}`,
      );

    assert.throws(
      () =>
        createServerRouter({
          mounts: { '/app': { ...appMount('matcher'), prewarm: 1 } },
        }),
      /Mount '\/app': prewarm needs the 'simulate' strategy/,
    );

    const router = createServerRouter({
      mounts: {
        '/app': { ...appMount(undefined), prewarm: 0 },
        '/max': { ...appMount('simulate'), prewarm: 16 },
      },
    });

    // Settles the prewarm here, not in a later test's spy.
    assert.deepEqual(await router.resolve('/max/welcome'), {
      kind: 'shell',
      mount: '/max',
    });
  });

  it('drops a failed prewarm build and builds on demand', async (t) => {
    const { register, builds } = countBuilds();
    t.after(() => register.mock.restore());
    register.mock.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    const router = prewarmed(2);

    assert.deepEqual(await router.resolve('/app/legacy'), {
      kind: 'redirect',
      mount: '/app',
      location: '/app/contacts',
      status: 302,
    });
    // The failed build stops the prewarm; the request built its own router.
    assert.equal(builds(), 2);
  });
});

describe('simulate mounts whose router throws as it builds', () => {
  it('answers the plain shell on core, and rejects on the runtime', async (t) => {
    const register = mock.method(
      routerPrototypes().stateRegistry,
      'register',
      () => {
        throw new Error('boom');
      },
    );

    t.after(() => register.mock.restore());

    const router = createServerRouter({
      mounts: { '/app': appMount('simulate') },
    });

    const verdict = router.resolve('/app/contacts/100%');

    if (routerKind() === 'ui-router-runtime')
      await assert.rejects(verdict, { cause: new Error('boom') });
    else assert.deepEqual(await verdict, { kind: 'shell', mount: '/app' });
  });

  it('matches no marked state on core, and rejects the match on the runtime', async () => {
    const router = createServerRouter({
      mounts: {
        '/app': {
          routes: [{ name: 'claims', url: '/claims', delegate: 'ledger' }],
          strategy: 'simulate',
          setup() {
            throw new Error('boom');
          },
        },
      },
    });

    const marked = registeredDelegates(router)?.markedFor('/app/claims');
    assert.ok(marked);

    if (routerKind() === 'ui-router-runtime')
      await assert.rejects(marked, { cause: new Error('boom') });
    else assert.equal(await marked, null);
  });
});

describe('routeTrie mounts', () => {
  const build = (mount: MountConfig) =>
    createServerRouter({ mounts: { '/app': mount } });

  it('throws at construction for a case-insensitive mount, naming the mount, route and reason', () => {
    assert.throws(
      () => build({ ...appMount('trie'), config: { caseInsensitive: true } }),
      {
        message:
          /^Mount '\/app': routeTrie can't express route 'welcome' \('\/welcome'\): it compiles caseInsensitive; route 'contacts' /,
      },
    );
  });

  it('throws at construction for a param that may match a slash, naming it', () => {
    assert.throws(
      () =>
        build({
          routes: [
            { name: 'home', url: '' },
            { name: 'files', url: '/files/{path:.*}' },
          ],
          routeIndex: routeTrie,
        }),
      {
        message:
          "Mount '/app': routeTrie can't express route 'files' ('/files/{path:.*}'): its param 'path' may match a '/'",
      },
    );
  });

  it('builds the same routes on the default index', async () => {
    const router = build({
      routes: [{ name: 'files', url: '/files/{path:.*}' }],
    });

    assert.deepEqual(await router.resolve('/app/files/a/b'), {
      kind: 'shell',
      mount: '/app',
    });
  });

  it('throws on a simulate mount', () => {
    assert.throws(
      () => build({ ...appMount('simulate'), routeIndex: routeTrie }),
      { message: "Mount '/app': routeIndex needs the 'matcher' strategy" },
    );
  });

  it('rejects config.types on a simulate mount', () => {
    assert.throws(
      () => build({ ...appMount('simulate'), config: { types: {} } }),
      {
        message:
          "Mount '/app': config.types needs the 'matcher' strategy; it isn't forwarded to a 'simulate' mount's core router yet",
      },
    );
  });

  it('prefixes the mount to whatever a custom index throws', () => {
    const cause = 'not an Error';

    assert.throws(
      () =>
        build({
          routes: [{ name: 'home', url: '' }],
          routeIndex: () => {
            // oxlint-disable-next-line typescript/only-throw-error -- the non-Error branch under test
            throw cause;
          },
        }),
      { message: "Mount '/app': not an Error", cause },
    );
  });

  it('consults a custom index for every route match', async () => {
    const looked: string[] = [];

    const router = build({
      routes: [{ name: 'home', url: '/home' }],
      routeIndex: () => (pathname) => {
        looked.push(pathname);

        return null;
      },
      ignoreDiagnostics: ['bareBaseNotFound'],
    });

    looked.length = 0;

    assert.deepEqual(await router.resolve('/app/home'), {
      kind: 'notFound',
      mount: '/app',
    });
    assert.deepEqual(looked, ['/home']);
  });
});

for (const routeIndex of [undefined, routeTrie]) {
  describe(`matcher strategy route scans (${routeIndex ? 'routeTrie' : 'linear'})`, () => {
    // Each successful route match decodes the captured id exactly once.
    let decodes = 0;

    const counted = {
      name: 'counted',
      pattern: /[^/]+/,
      is: (val: unknown): val is string => typeof val === 'string',
      decode: (val: string) => {
        decodes++;

        return val;
      },
    };

    const router = createServerRouter({
      mounts: {
        '/app': {
          routeIndex,
          routes: [
            { name: 'home', url: '' },
            {
              name: 'item',
              url: '/items/:id',
              params: { id: { type: counted } },
            },
          ],
          redirects: [
            { pattern: '/moved/:id', to: 'item' },
            {
              pattern: /^\/items\/self$/,
              to: { state: 'item', params: { id: 'self' } },
            },
          ],
        },
      },
    });

    const decodesFor = async (path: string) => {
      decodes = 0;
      const verdict = await router.resolve(path);

      return { kind: verdict.kind, decodes };
    };

    it('matches a served route once', async () => {
      assert.deepEqual(await decodesFor('/app/items/7'), {
        kind: 'shell',
        decodes: 1,
      });
    });

    it('skips route matching when a rule redirects', async () => {
      assert.deepEqual(await decodesFor('/app/moved/7'), {
        kind: 'redirect',
        decodes: 0,
      });
    });

    it('matches once after a rule that lands where it started', async () => {
      assert.deepEqual(await decodesFor('/app/items/self'), {
        kind: 'shell',
        decodes: 1,
      });
    });

    it('runs no decode for an unmatched pathname', async () => {
      assert.deepEqual(await decodesFor('/app/nowhere'), {
        kind: 'notFound',
        decodes: 0,
      });
    });
  });
}

describe('mergeSearch', () => {
  it('appends the request search to a bare location', () => {
    assert.equal(mergeSearch('/app/contacts', '?q=1'), '/app/contacts?q=1');
    assert.equal(mergeSearch('/app/contacts', 'q=1'), '/app/contacts?q=1');
  });

  it('merges into a location that carries its own query', () => {
    assert.equal(
      mergeSearch('/app/inbox?page=2', '?q=1'),
      '/app/inbox?page=2&q=1',
    );
  });

  it('lets the redirect target win on colliding keys', () => {
    assert.equal(
      mergeSearch('/app/inbox?page=2', '?page=9&q=1'),
      '/app/inbox?page=2&q=1',
    );
  });

  it('keeps all values of multi-value request keys', () => {
    assert.equal(mergeSearch('/a', 'x=1&x=2'), '/a?x=1&x=2');
    // The regression the old hand-rolled worker loop had: has(key) saw the
    // just-appended first instance and dropped a=2.
    assert.equal(mergeSearch('/x?p=1', 'a=1&a=2&b=3'), '/x?p=1&a=1&a=2&b=3');
  });

  it('round-trips percent-encoding', () => {
    assert.equal(mergeSearch('/a', '?q=a%2Fb'), '/a?q=a%2Fb');
  });

  it('is a no-op for an empty request search', () => {
    assert.equal(mergeSearch('/app/inbox?page=2', ''), '/app/inbox?page=2');
    assert.equal(mergeSearch('/app/contacts', '?'), '/app/contacts');
  });

  it('completes the query contract on a real redirect verdict', async () => {
    const router = createServerRouter({
      mounts: { '/app': appMount('matcher') },
    });

    const verdict = await router.resolve('/app/old-inbox');
    assert.equal(verdict.kind, 'redirect');

    if (verdict.kind === 'redirect') {
      assert.equal(
        mergeSearch(verdict.location, '?q=1'),
        '/app/inbox?page=2&q=1',
      );
    }
  });

  // A fragment reaches a location whenever the redirect target declares a '#'
  // param, which format() documents and RedirectTarget.params accepts. The
  // query has to land BEFORE it: '#' terminates the url, so anything appended
  // past it is fragment text the server never gets back.
  it('keeps the query ahead of a fragment', () => {
    assert.equal(
      mergeSearch('/app/new#section', '?a=1'),
      '/app/new?a=1#section',
    );
  });

  it('merges into a location carrying both a query and a fragment', () => {
    // Regression: splitting on '?' alone parsed 'tab=x#section' as one value,
    // so toString() percent-encoded the '#' into the query (tab=x%23section)
    // and destroyed the fragment outright.
    assert.equal(
      mergeSearch('/app/new?tab=x#section', '?a=1'),
      '/app/new?tab=x&a=1#section',
    );
  });

  it('preserves a fragment that itself contains a question mark', () => {
    assert.equal(mergeSearch('/a#b?c', 'q=1'), '/a?q=1#b?c');
  });

  it('leaves a fragment alone when there is nothing to merge', () => {
    assert.equal(mergeSearch('/a#b', ''), '/a#b');
    assert.equal(mergeSearch('/a?p=1#b', '?p=9'), '/a?p=1#b');
  });

  it('emits no stray "?" when the request search parses to no params', () => {
    // Separators only: non-empty (so no early return) but zero entries, so the
    // merge yields nothing. The location comes back whole — fragment included,
    // which is the arm that re-appends it without a query.
    assert.equal(mergeSearch('/a', '&'), '/a');
    assert.equal(mergeSearch('/a#b', '&'), '/a#b');
  });

  it('carries a fragment through a real redirect verdict', async () => {
    const router = createServerRouter({
      mounts: {
        '/app': {
          routes: [
            { name: 'home', url: '' },
            { name: 'new', url: '/new' },
            {
              name: 'old',
              url: '/old',
              redirectTo: { state: 'new', params: { '#': 'section' } },
            },
          ],
        },
      },
    });

    const verdict = await router.resolve('/app/old');
    assert.equal(verdict.kind, 'redirect');

    if (verdict.kind === 'redirect') {
      assert.equal(verdict.location, '/app/new#section');
      assert.equal(
        mergeSearch(verdict.location, '?a=1'),
        '/app/new?a=1#section',
      );
    }
  });
});
