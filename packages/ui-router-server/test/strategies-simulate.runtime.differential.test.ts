import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { tracePlugin } from 'ui-router-runtime/trace';

import { createServerRouter } from '../src/index.ts';
import type {
  MountConfig,
  RouteDeclaration,
  SimulateLoader,
  SimulateRouter,
  SimulateState,
  SimulateTargetState,
  SimulateTransition,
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

// What each entry's own errors open with.
const NAMED = {
  'simulate-runtime': 'ui-router-server/strategies/simulate-runtime',
  'simulate-router': 'createSimulateStrategy',
} satisfies Record<keyof typeof RUNTIME_ENTRIES, string>;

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
  readonly stateRegistry: {
    register(declaration: { readonly name: string }): object;
  };
  readonly urlService: {
    compile(pattern: string): object;
    readonly rules: { when(from: string, to: string): () => void };
  };
  readonly transitionService: {
    readonly _pluginapi: { _definePathType(name: string, scope: number): void };
  };
  readonly urlRouter: { when(from: string, to: string): object };
  readonly trace: { enable(): void; disable(): void };
  plugin(plugin: () => { name: string }): void;
}

class Marked {
  static readonly __uiRouterState = true;
  readonly name = 'marked';
  readonly url = '/marked';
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
  'a setup that calls router.trace.enable()': {
    mount: {
      setup: guardedAnd(({ trace }) => {
        trace.enable();
        trace.disable();
      }),
    },
    reason: /reading 'enable'/,
    shellOnCore: false,
  },
  'a setup that registers a class marked __uiRouterState': {
    mount: {
      setup: guardedAnd(({ stateRegistry }) => {
        stateRegistry.register(Marked);
      }),
    },
    reason: /marked __uiRouterState/,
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

  it('answers the shell on every entry when the callback throws', async () => {
    const thrown = mock.fn(() => {
      throw new Error('no target');
    });

    const [answer] = await agree(
      {
        routes: SMALL,
        setup(router) {
          toUnknown()(router);
          router.stateService.onInvalid?.(thrown);
        },
      },
      ['/ghost'],
    );

    assert.equal(answer, '/ghost: {"kind":"shell","mount":"/app"}');
    // Both passes, on core and each runtime entry.
    assert.equal(thrown.mock.callCount(), 6);
  });

  it('leaves an unknown target to the shell without a callback', async () => {
    const [answer] = await agree({ routes: SMALL, setup: toUnknown() }, [
      '/ghost',
    ]);

    assert.equal(answer, '/ghost: {"kind":"shell","mount":"/app"}');
  });
});

describe('a mount whose router the runtime entries cannot build', () => {
  it('builds on every entry with an instance of a class marked __uiRouterState', async () => {
    const answered = await agree(
      {
        routes: SMALL,
        setup: guardedAnd(({ stateRegistry }) => {
          stateRegistry.register(new Marked());
        }),
      },
      ['/marked', '/p'],
    );

    assert.match(answered[0], /"kind":"shell"/);
    assert.match(answered[1], /"location":"\/app\/login"/);
  });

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

    for (const entry of ['simulate-runtime', 'simulate-router'] as const)
      it(`rejects on ${entry} with ${label}, naming the mount and the cause`, async () => {
        const router = build(RUNTIME_ENTRIES[entry]);

        for (const url of ['/app/p', '/app/old', '/app/nope'])
          await assert.rejects(router.resolve(url), (error: Error) => {
            assert.match(
              error.message,
              /: mount '\/app' couldn't build its router: (?:Type)?Error: /,
            );
            assert.ok(error.message.startsWith(`${NAMED[entry]}: `));
            assert.match(error.message, reason);
            assert.ok(error.cause instanceof Error);

            return true;
          });

        assert.deepEqual(await router.resolve('/ok/p'), shell('/ok'));
      });
  }
});

// What either router's transition has past a mount's types.
type Targeting = SimulateTransition & {
  targetState(): SimulateTargetState;
};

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

// Names of a method core's state has, which a route may also declare as a field.
const METHOD_NAMES = ['is', 'fqn', 'root', 'parameter', 'parameters'] as const;

type MethodNamed = {
  readonly [name in (typeof METHOD_NAMES)[number]]?: boolean | (() => void);
};

type NamedState = SimulateState & MethodNamed & { readonly self: MethodNamed };

// A param's type: its name on both routers, and what core's has besides.
interface ParamTypeMembers {
  readonly name: string;
  readonly inherit?: boolean;
  readonly $asArray?: () => object;
  equals?(a: string, b: string): boolean;
  $normalize?(value: string): string;
}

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
      readonly type: ParamTypeMembers;
    };
  };
  readonly self: {
    readonly urlPattern?: string;
    readonly _initNode?: string;
    readonly params?: { readonly mark?: { readonly raw?: boolean } };
  };
}

type Mark = RuntimeState['params']['mark'];

const onType = (
  mark: Mark,
  reads: (type: ParamTypeMembers) => boolean,
): boolean => mark !== undefined && reads(mark.type);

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
  "a param's text": {
    // oxlint-disable-next-line typescript/no-base-to-string -- core's param has a toString
    misses: ({ params }) => String(params.mark).startsWith('{Param:mark '),
    instead: ({ self }) => self.params?.mark !== undefined,
  },
  "a param type's text": {
    misses: ({ params }) =>
      // oxlint-disable-next-line typescript/no-base-to-string -- core's type has a toString
      onType(params.mark, (type) => String(type).startsWith('{ParamType:')),
    instead: ({ params }) =>
      onType(params.mark, ({ name }) => name === 'string'),
  },
  "a param type's inherit": {
    misses: ({ params }) =>
      onType(params.mark, (type) => type.inherit !== undefined),
    instead: ({ params }) =>
      onType(params.mark, ({ name }) => name === 'string'),
  },
  "a param type's equals, tested first": {
    misses: ({ params }) =>
      onType(params.mark, (type) => type.equals?.('a', 'a') === true),
    instead: ({ params }) =>
      onType(params.mark, ({ name }) => name === 'string'),
  },
  "a param type's $normalize, tested first": {
    misses: ({ params }) =>
      onType(params.mark, (type) => type.$normalize?.('a') === 'a'),
    instead: ({ params }) =>
      onType(params.mark, ({ name }) => name === 'string'),
  },
  "a param type's $asArray": {
    misses: ({ params }) =>
      onType(params.mark, (type) => type.$asArray !== undefined),
    instead: ({ params }) =>
      onType(params.mark, ({ name }) => name === 'string'),
  },
  "a param type's constructor's name": {
    misses: ({ params }) =>
      onType(params.mark, (type) => type.constructor.name === 'ParamType'),
    instead: ({ params }) =>
      onType(params.mark, ({ name }) => name === 'string'),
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
    params: { mark: { type: 'string', value: 'a', raw: true } },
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

  it("rejects on the runtime entries: a direct call of a param type's equals()", async () => {
    const mount = guarded(({ params }) =>
      onType(params.mark, (type) => {
        // SAFETY: core's type always has it, as an untyped guard takes it to.
        const { equals } = type as Required<ParamTypeMembers>;

        return equals.call(type, 'a', 'a');
      }),
    );

    const [answer] = await answers(mount, ['/mark'], core);
    assert.match(answer, /"location":"\/app\/login"/);

    for (const simulate of Object.values(RUNTIME_ENTRIES))
      await assert.rejects(answers(mount, ['/mark'], simulate), TypeError);
  });

  for (const [what, { text, instead }] of Object.entries({
    'String(transition)': {
      // oxlint-disable-next-line typescript/no-base-to-string -- core's transition has a toString
      text: (transition) => String(transition).includes("-> 'p'"),
      instead: (transition) => transition.to().name === 'p',
    },
    'String(transition.targetState())': {
      // oxlint-disable-next-line typescript/no-base-to-string -- core's target has a toString
      text: (transition) => String(transition.targetState()).includes("'p'"),
      instead: (transition) => transition.targetState().name() === 'p',
    },
  } satisfies Record<
    string,
    Record<'text' | 'instead', (transition: Targeting) => boolean>
  >))
    it(`answers the shell on the runtime entries: ${what}`, async () => {
      const guardOn = (
        reads: (transition: Targeting) => boolean,
      ): Partial<MountConfig> => ({
        routes: SMALL,
        setup({ transitionService, stateService }) {
          transitionService.onBefore({}, (transition) =>
            // SAFETY: either router's transition has targetState().
            reads(transition as Targeting)
              ? stateService.target('login')
              : undefined,
          );
        },
      });

      assert.deepEqual(await answers(guardOn(text), ['/p'], core), [
        LOGIN_ON_P,
        LOGIN_ON_P,
      ]);

      for (const simulate of Object.values(RUNTIME_ENTRIES))
        assert.deepEqual(await answers(guardOn(text), ['/p'], simulate), [
          SHELL_ON_P,
          SHELL_ON_P,
        ]);

      assert.deepEqual(await agree(guardOn(instead), ['/p']), [
        LOGIN_ON_P,
        LOGIN_ON_P,
      ]);
    });

  for (const name of METHOD_NAMES)
    it(`reads a route field named ${name} as core's method on core alone`, async () => {
      const guardOn = (
        declared: boolean | undefined,
        reads: (state: NamedState) => boolean,
      ): Partial<MountConfig> => ({
        routes: [
          ...SMALL.filter((route) => route.name !== 'p'),
          { name: 'p', url: '/p', [name]: declared },
        ],
        setup({ transitionService, stateService }) {
          transitionService.onBefore(
            {
              to: (state) =>
                // SAFETY: a state of either router has self, and the route's fields.
                state?.name === 'p' && reads(state as NamedState),
            },
            () => stateService.target('login'),
          );
        },
      });

      const TWICE = {
        login: [LOGIN_ON_P, LOGIN_ON_P],
        shell: [SHELL_ON_P, SHELL_ON_P],
      };

      const cases: [
        boolean | undefined,
        (state: NamedState) => boolean,
        'login' | 'shell',
        'login' | 'shell',
      ][] = [
        [false, (state) => Boolean(state[name]), 'login', 'shell'],
        [undefined, (state) => Boolean(state[name]), 'login', 'shell'],
        [true, (state) => Boolean(state[name]), 'login', 'login'],
        [false, (state) => state[name] === false, 'shell', 'login'],
      ];

      for (const [declared, reads, onCore, onRuntime] of cases) {
        const mount = guardOn(declared, reads);
        assert.deepEqual(await answers(mount, ['/p'], core), TWICE[onCore]);

        for (const simulate of Object.values(RUNTIME_ENTRIES))
          assert.deepEqual(
            await answers(mount, ['/p'], simulate),
            TWICE[onRuntime],
          );
      }

      assert.deepEqual(
        await agree(
          guardOn(false, ({ self }) => self[name] === false),
          ['/p'],
        ),
        TWICE.login,
      );
    });
});

describe('a criterion that matches only on its first call', () => {
  // Known: core reads a matching hook's criteria twice per event, the runtime once.
  for (const [entry, simulate, kind] of [
    ['core throws, and answers the shell', core, 'shell'],
    ...Object.entries(RUNTIME_ENTRIES).map(
      ([name, loader]) =>
        [`${name} runs the guard`, loader, 'redirect'] as const,
    ),
  ] as const)
    it(entry, async () => {
      const { resolve } = createServerRouter({
        mounts: {
          '/app': {
            routes: SMALL,
            strategy: 'simulate',
            setup({ transitionService, stateService }) {
              let calls = 0;

              transitionService.onBefore(
                { to: (state) => state?.name === 'p' && calls++ === 0 },
                () => stateService.target('login'),
              );
            },
          },
        },
        simulate,
      });

      assert.equal((await resolve('/app/p')).kind, kind);
    });
});

describe('tracePlugin installed in setup', () => {
  it('gives a runtime entry the router.trace that core has', async () => {
    for (const simulate of Object.values(RUNTIME_ENTRIES)) {
      const [answer] = await answers(
        {
          routes: SMALL,
          setup: guardedAnd((router) => {
            // SAFETY: a runtime entry's router takes the runtime's plugins.
            router.plugin(tracePlugin as never);
            router.trace.enable();
            router.trace.disable();
          }),
        },
        ['/p'],
        simulate,
      );

      assert.match(answer, /"location":"\/app\/login"/);
    }
  });
});

describe('a declaration with no prototype, sealed before setup registers it', () => {
  const sealed = (withState: boolean): Partial<MountConfig> => ({
    routes: SMALL.filter(({ name }) => name === 'login'),
    setup(router) {
      // SAFETY: Object.create types what it makes as any.
      const declaration = Object.assign(Object.create(null) as object, {
        name: 'page',
        url: '/page',
        requiresAuth: true,
        ...(withState && { $$state: undefined }),
      });

      Object.seal(declaration);
      // SAFETY: setup gets the whole router.
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a mount's router type leaves the registry out
      (router as unknown as CoreSetupRouter).stateRegistry.register(
        declaration,
      );
      router.transitionService.onBefore(
        {
          to: (state) =>
            // SAFETY: the route's own field.
            (state as { requiresAuth?: boolean } | undefined)?.requiresAuth ===
            true,
        },
        () => router.stateService.target('login'),
      );
    },
  });

  for (const withState of [true, false])
    it(`rejects on the runtime entries; on core ${withState ? 'its guard runs, with' : 'the shell answers, without'} a $$state key`, async () => {
      const [answer] = await answers(sealed(withState), ['/page'], core);

      assert.match(answer, withState ? /"location":"\/app\/login"/ : /"shell"/);

      for (const simulate of Object.values(RUNTIME_ENTRIES))
        await assert.rejects(
          answers(sealed(withState), ['/page'], simulate),
          /couldn't build its router/,
        );
    });
});
