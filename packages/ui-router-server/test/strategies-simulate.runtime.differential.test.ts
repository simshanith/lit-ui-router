import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createServerRouter } from '../src/index.ts';
import type {
  MountConfig,
  RouteDeclaration,
  SimulateLoader,
  SimulateRouter,
  SimulateState,
  Verdict,
} from '../src/index.ts';
import type { HeadlessRouter } from '../src/headless-router.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-router.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';
import { urlPattern } from '../src/url-pattern.ts';
import { createRuntimeServerRouter } from './router-kind.ts';

// Both runtime entries beside core's, over what a mount's types let it declare. Where they differ is pinned in url-pattern.verdicts.differential.test.ts.

const core: SimulateLoader = () => import('../src/strategies-simulate.ts');

const RUNTIME_ENTRIES = {
  'simulate-runtime': () => import('../src/strategies-simulate-runtime.ts'),
  'simulate-router': () =>
    Promise.resolve({
      simulateStrategy: createSimulateStrategy(createRuntimeServerRouter),
    }),
} satisfies Record<string, SimulateLoader>;

// Every url, then every url again.
const answers = async (
  mount: Partial<MountConfig>,
  urls: readonly string[],
  simulate: SimulateLoader,
): Promise<string[]> => {
  const router = createServerRouter({
    mounts: { '/app': { routes: [], ...mount, strategy: 'simulate' } },
    simulate,
  });

  const pass = () =>
    Promise.all(
      urls.map(
        async (url) =>
          `${url}: ${JSON.stringify(await router.resolve(`/app${url}`))}`,
      ),
    );

  const first = await pass();

  return [...first, ...(await pass())];
};

const agree = async (
  mount: Partial<MountConfig>,
  urls: readonly string[],
): Promise<string[]> => {
  const expected = await answers(mount, urls, core);

  await Promise.all(
    Object.entries(RUNTIME_ENTRIES).map(async ([entry, simulate]) => {
      assert.deepEqual(await answers(mount, urls, simulate), expected, entry);
    }),
  );

  return expected;
};

const verdictOf = (answer: string): string =>
  answer.slice(answer.indexOf(': '));

const to = (name: string, target: RouteDeclaration['redirectTo']) => ({
  name,
  url: `/${name}`,
  redirectTo: target,
});

// App states carry resolve and lazyLoad, which a RouteDeclaration leaves out.
const appStates = [
  {
    name: 'resolved',
    url: '/resolved',
    resolve: { a: () => 1, b: ['a', (a: number) => a + 1] },
  },
  {
    name: 'eager',
    url: '/eager',
    resolve: [
      {
        token: 'a',
        deps: [],
        resolveFn: () => Promise.reject(new Error('eager')),
        policy: { when: 'EAGER' },
      },
    ],
  },
  {
    name: 'missing',
    url: '/missing',
    resolve: { a: ['nowhere', () => 1] },
  },
  {
    name: 'lazy',
    url: '/lazy',
    lazyLoad: () =>
      Promise.resolve({ states: [{ name: 'lazy.kid', url: '/kid' }] }),
  },
  {
    name: 'lazyFails',
    url: '/lazyFails',
    lazyLoad: () => Promise.reject(new Error('lazy')),
  },
];

const routes: RouteDeclaration[] = [
  { name: 'home', url: '' },
  { name: 'contacts', url: '/contacts', data: { requiresAuth: true } },
  { name: 'contacts.contact', url: '/:id' },
  { name: 'contacts.contact.edit', url: '/edit' },
  { name: 'num', url: '/num/{n:int}' },
  { name: 'rx', url: '/rx/{s:[a-z]{3}}' },
  { name: 'bool', url: '/bool/{b:bool}' },
  { name: 'date', url: '/date/{d:date}' },
  { name: 'path', url: '/path/{p:path}' },
  { name: 'query', url: '/query?a&b' },
  {
    name: 'opt',
    url: '/opt/:x/:y',
    params: { x: { value: 'dx', squash: true }, y: 'dy' },
  },
  {
    name: 'tilde',
    url: '/tilde/:x',
    params: { x: { value: 'dx', squash: '~' } },
  },
  { name: 'abs', url: '/abs', abstract: true },
  { name: 'abs.kid', url: '/kid' },
  { name: 'login', url: '/login?next' },
  { name: 'denied' },
  { name: 'notFound' },
  to('r1', 'contacts'),
  to('r2', { state: 'contacts.contact', params: { id: 'a b/c' } }),
  to('r3', { state: 'num', params: { n: 'abc' } }),
  to('r4', { state: 'rx', params: { s: 'TOOLONG' } }),
  to('r5', { state: 'bool', params: { b: true } }),
  to('r6', { state: 'date', params: { d: new Date(Date.UTC(2020, 1, 2)) } }),
  to('r7', { state: 'query', params: { a: 'x y', b: '2' } }),
  to('r8', 'opt'),
  to('r9', { state: 'contacts.contact', params: { id: null } }),
  { ...to('moved', 'r1'), redirectStatusCode: 308 },
  ...appStates,
];

const patterns: RouteDeclaration[] = [
  { name: 'pattern', url: urlPattern(String.raw`/pattern/:id(\d+)`) },
  { name: 'pattern.kid', url: urlPattern('/kid') },
  to('toPattern', { state: 'pattern', params: { id: '5' } }),
];

const redirects: MountConfig['redirects'] = [
  { pattern: '/old/:id', to: 'contacts.contact' },
  { pattern: /^\/older\//, to: 'contacts' },
];

const URLS = [
  ...['', '/', '//', '/nope', '/contacts', '/contacts/', '/Contacts'],
  ...['/contacts/7', '/contacts/7/edit/', '/contacts//edit', '/contacts/%zz'],
  ...['/contacts/a%2Fb', '/contacts/é', '/num/5', '/num/05', '/num/x'],
  ...['/rx/abc', '/rx/abcd', '/bool/1', '/bool/true', '/date/2020-02-02'],
  ...['/date/2020-13-45', '/path/a/b', '/query', '/opt', '/opt/', '/opt/a'],
  ...['/opt/dx/dy', '/tilde/~', '/tilde/dx', '/abs', '/abs/kid', '/login'],
  ...['/old/5', '/old/5/', '/older/x', '/moved', '/moved/'],
  ...['/r1', '/r2', '/r3', '/r4', '/r5', '/r6', '/r7', '/r8', '/r9'],
  ...['/pattern/5', '/pattern/5/', '/pattern/x', '/pattern/5/kid'],
  ...['/toPattern', ...appStates.map(({ url }) => url), '/lazy/kid'],
];

const CONFIGS = {
  'no config': undefined,
  'strict: false': { strict: false },
  caseInsensitive: { caseInsensitive: true },
  'slashes always': { strict: false, trailingSlash: { pages: 'always' } },
  'slashes never': { strict: false, trailingSlash: { pages: 'never' } },
  'squash true': { defaultSquashPolicy: true },
  "squash '~'": { defaultSquashPolicy: '~' },
  // Neither strategy applies it: a router always decodes.
  'decodeParams: false': { decodeParams: false },
} satisfies Record<string, MountConfig['config']>;

const guards = ({ transitionService, stateService }: SimulateRouter): void => {
  const { target } = stateService;

  transitionService.onBefore({ to: 'contacts.**' }, (transition) =>
    transition.params().id === '7'
      ? target('login', { next: '/a' })
      : undefined,
  );
  transitionService.onBefore({ to: 'num' }, () =>
    target('denied', undefined, { location: false }),
  );
  transitionService.onStart({ to: 'rx' }, () =>
    Promise.resolve(target('contacts.contact.edit', { id: 'é/1' })),
  );
  transitionService.onEnter({ entering: 'bool' }, () => false);
  transitionService.onBefore({ to: 'opt' }, () => target('nowhere'));
  transitionService.onBefore({ to: 'notFound' }, () => undefined);
};

const PROJECTIONS = {
  'no setup': {},
  'an otherwise': { otherwise: { state: 'notFound' } },
  guards: { setup: guards, otherwise: { state: 'notFound' } },
  'a denied 403': { setup: guards, denied: { state: 'denied', status: 403 } },
  'a denied 404': {
    setup: guards,
    otherwise: { state: 'notFound' },
    denied: { state: 'denied', status: 404 },
  },
} satisfies Record<string, Partial<MountConfig>>;

const SWEPT = new Set(['an otherwise', 'a denied 404']);

const SMALL: RouteDeclaration[] = [
  { name: 'home', url: '' },
  { name: 'login', url: '/login?next' },
  { name: 'p', url: '/p', data: { requiresAuth: true } },
  { name: 'p.k', url: '/k' },
  { name: 'p.k.d', url: '/:id', params: { id: 'dd' } },
  { name: 'old', url: '/old', redirectTo: 'p.k' },
  { name: 'int', url: '/int/{n:int}' },
  { name: 'notFound' },
];

const SMALL_URLS = ['', '/p', '/p/k', '/p/k/7', '/old', '/int/5', '/nope'];

const HOOKS = [
  'onBefore',
  'onStart',
  'onExit',
  'onRetain',
  'onEnter',
  'onFinish',
  'onSuccess',
  'onError',
] as const;

const REDIRECTING = new Set<string>([
  'onBefore',
  'onStart',
  'onEnter',
  'onFinish',
]);

type Criteria = Parameters<SimulateRouter['transitionService']['onBefore']>[0];

const CRITERIA = {
  'every transition': {},
  'a to glob': { to: 'p.**' },
  'a to predicate on data': {
    to: (state) =>
      // SAFETY: the table's own data, where a state has any.
      Boolean(
        (state?.data as { requiresAuth?: boolean } | undefined)?.requiresAuth,
      ),
  },
  'a to predicate on name': { to: (state) => state?.name === 'p.k' },
  'to: false': { to: false },
  'a from predicate': { from: (state) => state?.name === '' },
  'an entering name': { entering: 'p.k' },
  'a retained name': { retained: '' },
  'an exiting name': { exiting: '' },
  'to and entering': { to: 'p.**', entering: 'p' },
} satisfies Record<string, Criteria>;

type Hook = Parameters<SimulateRouter['transitionService']['onBefore']>[1];

// What a guard on 'p' can answer.
const RESULTS = {
  false: () => () => false,
  'a promise of false': () => () => Promise.resolve(false),
  'a promise of a target':
    ({ stateService }) =>
    () =>
      Promise.resolve(stateService.target('login')),
  'a target with params':
    ({ stateService }) =>
    () =>
      stateService.target('p.k.d', { id: 'é /' }),
  'a target with an invalid param':
    ({ stateService }) =>
    () =>
      stateService.target('int', { n: 'abc' }),
  'an unknown target':
    ({ stateService }) =>
    () =>
      stateService.target('nowhere'),
  'a url-less target':
    ({ stateService }) =>
    () =>
      stateService.target('notFound'),
  'a target with location: false':
    ({ stateService }) =>
    () =>
      stateService.target('login', undefined, { location: false }),
  'what it reads off the transition':
    ({ stateService }) =>
    (transition) =>
      stateService.target('login', {
        next: JSON.stringify([
          transition.to().name,
          transition.from().name,
          transition.params(),
          transition.params('from'),
          transition.options().location,
          transition.redirectedFrom(),
        ]),
      }),
} satisfies Record<string, (router: SimulateRouter) => Hook>;

const PARAMS = [
  ['null', null],
  ['a string', 'd'],
  ['a number', 5],
  ['a boolean', true],
  ['squash: true', { value: 'd', squash: true }],
  ["squash: '-'", { value: 'd', squash: '-' }],
  ['squash: false', { value: 'd', squash: false }],
  ['raw', { raw: true }],
  ['dynamic', { dynamic: true }],
  ['inherit: false', { inherit: false }],
  ['an int', { type: 'int', value: 3 }],
  ['a path', { type: 'path' }],
  ['a date', { type: 'date' }],
] as const;

// A failed transition waits out the settle timeout, so the mounts run together.
describe(
  'differential: the runtime simulate entries beside core',
  { concurrency: 8 },
  () => {
    for (const [label, config] of Object.entries(CONFIGS))
      for (const [projected, projection] of Object.entries(PROJECTIONS)) {
        // Every projection without a config, and each config under two of them.
        if (config && !SWEPT.has(projected)) continue;

        it(`answer alike: ${label}, ${projected}`, async () => {
          const mount: Partial<MountConfig> = {
            ...projection,
            redirects,
            routes: [...routes, ...patterns],
            urlPattern: urlPatternCompiler,
          };

          if (config) mount.config = config;

          const answered = await agree(mount, URLS);

          // A table that answers one verdict everywhere would prove nothing.
          assert.ok(new Set(answered.map(verdictOf)).size > 10);
        });
      }

    for (const hook of HOOKS)
      it(`run ${hook} for the same transitions`, async () => {
        const seen = new Set<string>();

        await Promise.all(
          Object.values(CRITERIA).map(async (criteria) => {
            const answered = await agree(
              {
                routes: SMALL,
                otherwise: { state: 'notFound' },
                setup({ transitionService, stateService }) {
                  transitionService[hook](criteria, (transition) =>
                    transition.to().name === 'login'
                      ? undefined
                      : stateService.target('login'),
                  );
                },
              },
              SMALL_URLS,
            );

            seen.add(answered.join());
          }),
        );

        // The criteria choose between transitions, where the hook runs for these and can redirect.
        if (REDIRECTING.has(hook)) assert.ok(seen.size > 1);
      });

    for (const [label, hook] of Object.entries(RESULTS))
      it(`take the same answer from a hook: ${label}`, async () => {
        await Promise.all(
          (['onBefore', 'onStart'] as const).map((name) =>
            agree(
              {
                routes: SMALL,
                setup(router) {
                  router.transitionService[name]({ to: 'p' }, hook(router));
                },
              },
              SMALL_URLS,
            ),
          ),
        );
      });

    for (const [label, x] of PARAMS)
      it(`read a param declared with ${label} alike`, async () => {
        await Promise.all(
          ['/a/:x', '/a?x', '/a'].map((url) =>
            agree(
              {
                routes: [
                  { name: 'home', url: '' },
                  { name: 'a', url, params: { x } },
                  to('toDefault', 'a'),
                  to('toValue', { state: 'a', params: { x: 'q r' } }),
                ],
              },
              ['/a', '/a/', '/a/1', '/a/b%20c', '/toDefault', '/toValue'],
            ),
          ),
        );
      });
  },
);

describe('the location a setup hook reads', () => {
  it('formats paths on every entry', async () => {
    const [answer] = await agree(
      {
        routes: SMALL,
        setup(router) {
          // SAFETY: setup gets the whole router; a mount's types leave these out.
          // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a mount's router type leaves them out
          const { stateService, urlService } = router as unknown as {
            stateService: {
              href(name: string, params: { id: string }): string;
            };
            urlService: { config: { html5Mode(): boolean } };
          };

          router.transitionService.onBefore({ to: 'p' }, () =>
            router.stateService.target('login', {
              next: `${stateService.href('p.k.d', { id: '7' })} ${urlService.config.html5Mode()}`,
            }),
          );
        },
      },
      ['/p'],
    );

    assert.equal(
      answer,
      '/p: {"kind":"redirect","mount":"/app","location":"/app/login?next=%2Fp%2Fk%2F7%20true","status":302}',
    );
  });
});

// Core's router past a mount's types, as an untyped setup reaches it.
interface CoreSetupRouter {
  readonly urlService: {
    compile(pattern: string): object;
    readonly rules: { when(from: string, to: string): () => void };
  };
  readonly transitionService: {
    readonly _pluginapi: { _definePathType(name: string, scope: number): void };
  };
  readonly urlRouter: { when(from: string, to: string): object };
  plugin(plugin: () => { name: string }): void;
}

const guardedAnd =
  (
    then: (router: CoreSetupRouter) => void,
  ): NonNullable<MountConfig['setup']> =>
  (router) => {
    router.transitionService.onBefore({ to: 'p' }, () =>
      router.stateService.target('login'),
    );
    // SAFETY: setup gets the whole router.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a mount's router type leaves these out
    then(router as unknown as CoreSetupRouter);
  };

// What keeps a router from building. Where core fails too, its strategy answers the shell.
const UNBUILDABLE = {
  'a function param default': {
    mount: {
      routes: [
        ...SMALL,
        { name: 'since', url: '/since', params: { at: () => 'now' } },
      ],
    },
    reason: /Function defaults and 'replace' configs need/,
    shellOnCore: false,
  },
  'a replace config': {
    mount: {
      routes: [
        ...SMALL,
        {
          name: 'since',
          url: '/since',
          params: { at: { value: 'now', replace: [{ from: 'a', to: 'b' }] } },
        },
      ],
    },
    reason: /Function defaults and 'replace' configs need/,
    shellOnCore: false,
  },
  "array: 'auto' on a param outside the url": {
    mount: {
      routes: [
        ...SMALL,
        { name: 'since', url: '/since', params: { at: { array: 'auto' } } },
      ],
    },
    reason: /'auto' array mode is for query parameters only/,
    shellOnCore: true,
  },
  'a setup that calls urlService.compile()': {
    mount: {
      setup: guardedAnd(({ urlService }) => {
        urlService.compile('/x/:id');
      }),
    },
    reason: /compile is not a function/,
    shellOnCore: true,
  },
  'a setup that calls what rules.when() returns': {
    mount: {
      setup: guardedAnd(({ urlService }) => {
        urlService.rules.when('/x', '/p')();
      }),
    },
    reason: /is not a function/,
    shellOnCore: true,
  },
  'a setup that installs an arrow function plugin': {
    mount: {
      setup: guardedAnd((router) => {
        router.plugin(() => ({ name: 'arrow' }));
      }),
    },
    reason: /is not a constructor/,
    shellOnCore: true,
  },
  // What StickyStatesPlugin's constructor calls first.
  'a setup that defines a path type': {
    mount: {
      setup: guardedAnd(({ transitionService }) => {
        transitionService._pluginapi._definePathType('inactives', 1);
      }),
    },
    reason: /_definePathType/,
    shellOnCore: false,
  },
  'a setup that reads router.urlRouter': {
    mount: {
      setup: guardedAnd((router) => {
        router.urlRouter.when('/x', '/p');
      }),
    },
    reason: /reading 'when'/,
    shellOnCore: false,
  },
  'a throwing setup': {
    mount: {
      setup() {
        throw new Error('no hooks today');
      },
    },
    reason: /no hooks today/,
    shellOnCore: true,
  },
} satisfies Record<
  string,
  { mount: Partial<MountConfig>; reason: RegExp; shellOnCore: boolean }
>;

const shell = (mount: string): Verdict => ({ kind: 'shell', mount });

describe('onInvalid in setup', () => {
  const toUnknown =
    (target?: string): NonNullable<MountConfig['setup']> =>
    ({ stateService, ...router }) => {
      // SAFETY: each strategy's router has url rules; a mount's types leave them out, and its own redirects reject an unknown state.
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a mount's router type leaves the url service out
      const { urlService } = router as unknown as HeadlessRouter;
      urlService.rules.when('/ghost', () => ({ state: 'ghost' }));

      assert.ok(stateService.onInvalid);

      if (target)
        stateService.onInvalid((to) =>
          to?.name() === 'ghost' ? stateService.target(target) : undefined,
        );
    };

  it('redirects an unknown target on every entry', async () => {
    const answered = await agree({ routes: SMALL, setup: toUnknown('login') }, [
      '/ghost',
      '/p',
    ]);

    assert.deepEqual(answered.slice(0, 2), [
      '/ghost: {"kind":"redirect","mount":"/app","location":"/app/login","status":302}',
      '/p: {"kind":"shell","mount":"/app"}',
    ]);
  });

  it('leaves an unknown target to the shell without a callback', async () => {
    const [answer] = await agree({ routes: SMALL, setup: toUnknown() }, [
      '/ghost',
    ]);

    assert.equal(answer, '/ghost: {"kind":"shell","mount":"/app"}');
  });
});

describe('a mount whose router the runtime entries cannot build', () => {
  it('throws on every entry for a function default or replace config in the url', () => {
    for (const at of [
      () => 'now',
      { value: 'now', replace: [{ from: 'a', to: 'b' }] },
    ])
      for (const url of ['/since/:at', '/since?at'])
        for (const simulate of [core, ...Object.values(RUNTIME_ENTRIES)])
          assert.throws(
            () =>
              createServerRouter({
                mounts: {
                  '/app': {
                    routes: [{ name: 'since', url, params: { at } }],
                    strategy: 'simulate',
                  },
                },
                simulate,
              }),
            /not supported by the standalone matcher/,
          );
  });

  it('builds on every entry with a setup whose promise rejects', async () => {
    const rejected = Promise.reject(new Error('late'));
    // Unhandled otherwise, as the mount never reads it.
    rejected.catch(() => undefined);

    const [answer] = await agree(
      {
        routes: SMALL,
        // oxlint-disable-next-line typescript/no-misused-promises -- what an async setup does
        setup(router) {
          guardedAnd(() => undefined)(router);

          return rejected;
        },
      },
      ['/p'],
    );

    assert.match(answer, /"location":"\/app\/login"/);
  });

  it('builds on every entry with a constant default, or array: true', async () => {
    for (const at of ['now', { array: true, value: ['now'] }])
      await agree(
        {
          routes: [...SMALL, { name: 'since', url: '/since', params: { at } }],
        },
        ['/since', '/old'],
      );
  });

  for (const [label, { mount, reason, shellOnCore }] of Object.entries(
    UNBUILDABLE,
  )) {
    const build = (simulate: SimulateLoader) =>
      createServerRouter({
        mounts: {
          '/app': {
            routes: SMALL,
            strategy: 'simulate',
            otherwise: { state: 'notFound' },
            // The guard that a shell for every url would skip.
            setup({ transitionService, stateService }) {
              transitionService.onBefore({ to: 'p' }, () =>
                stateService.target('login'),
              );
            },
            ...mount,
          },
          '/ok': { routes: SMALL, strategy: 'simulate' },
        },
        simulate,
      });

    it(`answers on core with ${label}`, async () => {
      const router = build(core);

      const redirect = (location: string): Verdict => ({
        kind: 'redirect',
        mount: '/app',
        location,
        status: 302,
      });

      assert.deepEqual(
        await Promise.all(
          ['/app/p', '/app/old', '/app/nope'].map((url) => router.resolve(url)),
        ),
        shellOnCore
          ? [shell('/app'), shell('/app'), shell('/app')]
          : [
              redirect('/app/login'),
              redirect('/app/p/k'),
              { ...shell('/app'), status: 404 },
            ],
      );
    });

    for (const [entry, simulate] of Object.entries(RUNTIME_ENTRIES))
      it(`rejects on ${entry} with ${label}, naming the mount and the cause`, async () => {
        const router = build(simulate);

        for (const url of ['/app/p', '/app/old', '/app/nope'])
          await assert.rejects(router.resolve(url), (error: Error) => {
            assert.match(
              error.message,
              /: mount '\/app' couldn't build its router: (?:Type)?Error: /,
            );
            assert.match(error.message, reason);
            assert.ok(error.cause instanceof Error);

            return true;
          });

        assert.deepEqual(await router.resolve('/ok/p'), shell('/ok'));
      });
  }
});

// Members core's transition has and a runtime one gets from ui-router-runtime/compat; a mount's types leave them out.
interface CoreTransition {
  entering(): { readonly name?: string }[];
  is(criteria: { to: string }): boolean;
  dynamic(): boolean;
}

const CORE_ONLY = {
  'entering()': (transition) =>
    transition.entering().some(({ name }) => name === 'p'),
  'is()': (transition) => transition.is({ to: 'p' }),
  'dynamic()': (transition) => !transition.dynamic(),
} satisfies Record<string, (transition: CoreTransition) => boolean>;

describe('a hook that calls a member only core has', () => {
  for (const [member, reads] of Object.entries(CORE_ONLY))
    it(`redirects on core and rejects on the runtime entries: ${member}`, async () => {
      const mount: Partial<MountConfig> = {
        routes: SMALL,
        setup({ transitionService, stateService }) {
          transitionService.onStart({ to: 'p' }, (transition) =>
            // SAFETY: core's transition has these; the cast is what an untyped hook does.
            // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a mount's transition type leaves them out
            reads(transition as unknown as CoreTransition)
              ? stateService.target('login')
              : undefined,
          );
        },
      };

      const redirect =
        '/p: {"kind":"redirect","mount":"/app","location":"/app/login","status":302}';

      assert.deepEqual(await answers(mount, ['/p'], core), [
        redirect,
        redirect,
      ]);

      for (const simulate of Object.values(RUNTIME_ENTRIES))
        await assert.rejects(answers(mount, ['/p'], simulate), {
          name: 'TypeError',
          message: /is not a function/,
        });
    });
});

interface RuntimeState extends SimulateState {
  readonly is?: (name: string) => boolean;
  readonly urlPattern?: string;
  readonly _initNode?: string;
  readonly params: {
    readonly mark?: {
      readonly location?: number | string;
      readonly raw?: boolean;
      readonly array?: boolean;
      readonly replace?: readonly object[];
      readonly config?: object;
    };
  };
  readonly self: {
    readonly urlPattern?: string;
    readonly _initNode?: string;
    readonly params?: { readonly mark?: { readonly raw?: boolean } };
  };
}

// A criterion that reads what the runtime lacks or keeps for itself doesn't throw: it just never matches.
const MISSED = {
  'state.is?.()': {
    misses: (state) => state.name === 'p' && Boolean(state.is?.('p')),
    instead: ({ name }) => name === 'p',
  },
  'a route field named urlPattern': {
    misses: ({ urlPattern: own }) => own === 'mine',
    instead: ({ self }) => self.urlPattern === 'mine',
  },
  'a route field named _initNode': {
    misses: ({ _initNode: own }) => own === 'mine',
    instead: ({ self }) => self._initNode === 'mine',
  },
  'a route field named constructor': {
    misses: ({ constructor: own }) => String(own) === 'mine',
    instead: ({ self }) => String(self.constructor) === 'mine',
  },
  "a param's location, as core's number": {
    misses: ({ params }) => String(params.mark?.location) === '2',
    instead: ({ self }) => self.params?.mark !== undefined,
  },
  "a param's raw": {
    misses: ({ params }) => params.mark?.raw === true,
    instead: ({ self }) => self.params?.mark?.raw === true,
  },
  "a param's array": {
    misses: ({ params }) => params.mark?.array === false,
    instead: ({ self }) => self.params?.mark !== undefined,
  },
  "a param's replace": {
    misses: ({ params }) => Array.isArray(params.mark?.replace),
    instead: ({ self }) => self.params?.mark !== undefined,
  },
  "a param's config": {
    misses: ({ params }) => params.mark?.config !== undefined,
    instead: ({ self }) => self.params?.mark !== undefined,
  },
} satisfies Record<
  string,
  Record<'misses' | 'instead', (state: RuntimeState) => boolean>
>;

describe('a guard that matches on core alone', () => {
  const marked = {
    name: 'mark',
    url: '/mark',
    urlPattern: 'mine',
    _initNode: 'mine',
    constructor: 'mine',
    params: { mark: { value: 'a', raw: true } },
  };

  const guarded = (
    reads: (state: RuntimeState) => boolean,
  ): Partial<MountConfig> => ({
    routes: [...SMALL, marked],
    setup({ transitionService, stateService }) {
      transitionService.onBefore(
        {
          to: (state) =>
            // SAFETY: what an untyped guard reads; a mount's state type leaves it out.
            state !== undefined && reads(state as RuntimeState),
        },
        () => stateService.target('login'),
      );
    },
  });

  for (const [what, { misses, instead }] of Object.entries(MISSED))
    it(`answers the shell on the runtime entries: ${what}`, async () => {
      const path = what.startsWith('state') ? '/p' : '/mark';
      const redirected = `${path}: {"kind":"redirect","mount":"/app","location":"/app/login","status":302}`;
      const shelled = `${path}: {"kind":"shell","mount":"/app"}`;

      assert.deepEqual(await answers(guarded(misses), [path], core), [
        redirected,
        redirected,
      ]);

      for (const simulate of Object.values(RUNTIME_ENTRIES))
        assert.deepEqual(await answers(guarded(misses), [path], simulate), [
          shelled,
          shelled,
        ]);

      assert.deepEqual(await agree(guarded(instead), [path]), [
        redirected,
        redirected,
      ]);
    });

  const LOGIN_ON_P =
    '/p: {"kind":"redirect","mount":"/app","location":"/app/login","status":302}';

  const SHELL_ON_P = '/p: {"kind":"shell","mount":"/app"}';

  it('answers the shell on the runtime entries: String(transition)', async () => {
    const mount: Partial<MountConfig> = {
      routes: SMALL,
      setup({ transitionService, stateService }) {
        transitionService.onBefore({}, (transition) =>
          // oxlint-disable-next-line typescript/no-base-to-string -- core's transition has a toString
          String(transition).includes("'p'")
            ? stateService.target('login')
            : undefined,
        );
      },
    };

    assert.deepEqual(await answers(mount, ['/p'], core), [
      LOGIN_ON_P,
      LOGIN_ON_P,
    ]);

    for (const simulate of Object.values(RUNTIME_ENTRIES))
      assert.deepEqual(await answers(mount, ['/p'], simulate), [
        SHELL_ON_P,
        SHELL_ON_P,
      ]);
  });

  // Core matches nothing with one; a runtime router throws as it matches, which no setup hook did, so the request gets the shell.
  for (const [what, to] of Object.entries({
    'a number': 0,
    'a Set': new Set(['p']),
    'a RegExp': /p/,
    'an object': {},
  }))
    it(`answers the shell on the runtime entries, other guards' pages included: a criterion that is ${what}`, async () => {
      const mount: Partial<MountConfig> = {
        routes: SMALL,
        setup({ transitionService, stateService }) {
          // SAFETY: what an untyped setup registers.
          transitionService.onBefore({ to: to as never }, () => false);

          transitionService.onBefore({ to: 'p' }, () =>
            stateService.target('login'),
          );
        },
      };

      assert.deepEqual(await answers(mount, ['/p'], core), [
        LOGIN_ON_P,
        LOGIN_ON_P,
      ]);

      for (const simulate of Object.values(RUNTIME_ENTRIES))
        assert.deepEqual(await answers(mount, ['/p'], simulate), [
          SHELL_ON_P,
          SHELL_ON_P,
        ]);
    });
});
