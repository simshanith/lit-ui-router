// createHeadlessRouter on each router: one call, whose outcome must equal core's, and the cases where the routers differ, pinned on both.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type {
  HookResult,
  StateDeclaration,
  Transition,
  UIRouter,
} from '@uirouter/core';
import type { UIRouterPlugin } from 'ui-router-runtime';
import { tracePlugin } from 'ui-router-runtime/trace';

import { createHeadlessRouter as createOnCore } from '../src/headless.ts';
import {
  createHeadlessRouter,
  onceSettled as onceRuntimeSettled,
} from '../src/headless-runtime.ts';
import { onceSettled } from '../src/headless.ts';
import { installServerLocation as relocateCore } from '../src/location.ts';
import { installServerLocation } from '../src/location-runtime.ts';
import { urlPatternPlugin } from '../src/url-pattern-client.ts';
import {
  urlPatternCompiler,
  urlPatternMatcherCompiler,
} from '../src/url-pattern-server.ts';
import { urlPattern } from '../src/url-pattern.ts';

type Create = typeof createOnCore;

type Arguments = Parameters<Create>;

// SAFETY: the cases read only members both routers have; the call itself is the same.
// oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
const createOnRuntime = createHeadlessRouter as unknown as Create;

/** One call, and what happens to the router before it takes `url`. */
interface Case {
  readonly url: string;
  /** Made afresh for each router. */
  readonly args: () => Arguments;
  readonly prepare?: (router: UIRouter) => void;
}

const one = (state: Omit<StateDeclaration, 'name'>): (() => Arguments) => {
  return () => [[{ name: 'a', url: '/a', ...state }]];
};

// What the router answers once the url's transition settles; 'idle' when none does.
const outcome = async (create: Create, { url, args, prepare }: Case) => {
  let router: UIRouter;

  try {
    router = create(...args());
  } catch (error) {
    // SAFETY: both routers throw only Errors here.
    return { threw: (error as Error).message };
  }

  prepare?.(router);

  const { globals, stateRegistry, stateService, urlService } = router;
  const settled = onceSettled(router);
  urlService.url(url);
  urlService.sync();

  // Each case runs on promises alone, so a timer fires once whatever they start has settled; some urls start nothing that settles.
  const result = await Promise.race([
    settled,
    new Promise<'idle'>((resolve) => {
      setTimeout(() => resolve('idle'), 5);
    }),
  ]);

  const last = globals.successfulTransitions.peekTail();

  const read = {
    settled: result,
    current: globals.current.name,
    params: Object.entries(globals.params),
    url: urlService.url(),
    hrefs: stateRegistry
      .get()
      .filter(({ name }) => name)
      .map(({ name }) => [name, stateService.href(name!, globals.params)]),
    resolves:
      last?.getResolveTokens().includes('token') &&
      ['token', 'next'].map((token) => {
        const value: unknown = last.injector().get(token);

        return value;
      }),
  };

  router.dispose();

  return read;
};

const slashed = {
  strict: false,
  trailingSlash: { pages: 'always' },
} as const;

const same = {
  'an async redirectTo function with params': {
    url: '/a?to=7',
    args: () => [
      [
        {
          name: 'a',
          url: '/a?to',
          redirectTo: (transition: Transition) =>
            Promise.resolve({
              state: 'b',
              params: { id: Number(transition.params().to) },
            }),
        },
        { name: 'b', url: '/b/{id:int}' },
      ],
    ],
  },
  'a redirectTo that names no state': {
    url: '/a',
    args: one({ redirectTo: 'nope' }),
  },
  'a redirect loop': {
    url: '/a',
    args: () => [
      [
        { name: 'a', url: '/a', redirectTo: 'b' },
        { name: 'b', url: '/b', redirectTo: 'a' },
      ],
    ],
  },
  'a child registered before its parent, with inherited data': {
    url: '/p/c',
    args: () => [
      [
        {
          name: 'p.c',
          url: '/c',
          data: { own: true },
          redirectTo: (transition: Transition) => {
            // SAFETY: the parent's declaration, below.
            const data = transition.to().data as { moved?: boolean };

            return data.moved ? 'z' : undefined;
          },
        },
        { name: 'p', url: '/p', abstract: true, data: { moved: true } },
        { name: 'z', url: '/z' },
      ],
    ],
  },
  'a child that names its parent, with an absolute url': {
    url: '/x',
    args: () => [
      [
        { name: 'p', url: '/p' },
        { name: 'c', parent: 'p', url: '^/x' },
      ],
    ],
  },
  'typed, array and squashed params': {
    url: '/a/3?tags=x&tags=y&day=2026-01-02',
    args: one({
      url: '/a/{id:int}?q&{on:bool}&tags&{day:date}',
      params: {
        q: 'd',
        on: { value: false, squash: true },
        tags: { array: true, value: [] },
      },
    }),
  },
  'a param value its type refuses': {
    url: '/a/x',
    args: one({ url: '/a/{id:int}' }),
  },
  'resolves with deps, and the tokens each transition has': {
    url: '/a/7',
    args: one({
      url: '/a/:id',
      resolve: [
        {
          token: 'token',
          deps: ['$stateParams', '$transition$', '$state$'],
          resolveFn: (
            params: { id: string },
            transition: Transition,
            state: StateDeclaration,
          ) => [params.id, transition.to().name, state.name],
        },
        {
          token: 'next',
          deps: ['token'],
          policy: { when: 'EAGER' },
          resolveFn: (ids: string[]) => Promise.resolve(`${ids[0]}!`),
        },
      ],
    }),
  },
  'resolves as an object of injectables': {
    url: '/a/7',
    args: one({
      url: '/a/:id',
      resolve: {
        token: ($stateParams: { id: string }) => $stateParams.id,
        next: ['token', (id: string) => `${id}!`],
      },
    }),
  },
  'a resolve that rejects': {
    url: '/a',
    args: one({ resolve: { token: () => Promise.reject(new Error('no')) } }),
  },
  'a future state': {
    url: '/f/g',
    args: () => [
      [
        {
          name: 'f.**',
          url: '/f',
          lazyLoad: () =>
            Promise.resolve({
              states: [
                { name: 'f', url: '/f' },
                { name: 'f.g', url: '/g' },
              ],
            }),
        },
      ],
    ],
  },
  'an onEnter hook that redirects': {
    url: '/a',
    args: () => [
      [
        {
          name: 'a',
          url: '/a',
          onEnter: (transition: Transition) =>
            transition.router.stateService.target('b'),
        },
        { name: 'b', url: '/b' },
      ],
    ],
  },
  'a url no state has': { url: '/gone', args: one({}) },
  'when(), otherwise() and initial() rules': {
    url: '/old/5',
    args: one({ url: '/a/:id' }),
    prepare: ({ urlService: { rules } }) => {
      rules.when('/old/:id', '/a/:id');
      rules.otherwise({ state: 'a', params: { id: 'none' } });
      rules.initial({ state: 'a', params: { id: 'first' } });
    },
  },
  'an onInvalid callback': {
    url: '/a',
    args: () => [
      [
        { name: 'a', url: '/a' },
        { name: 'b', url: '/b' },
      ],
    ],
    prepare: ({ stateService }) => {
      stateService.onInvalid(() => stateService.target('b'));
      stateService.go('nope').catch(() => {});
    },
  },
  'a case-insensitive, lenient config': {
    url: '/A/',
    args: () => [
      [{ name: 'a', url: '/a' }],
      { strict: false, caseInsensitive: true },
    ],
  },
  'a trailingSlash policy over a string and a urlPattern url': {
    url: '/b/5',
    args: () => [
      [
        { name: 'a', url: '/a' },
        { name: 'b', url: urlPattern('/b/:id(\\d+)') },
      ],
      slashed,
      { urlPattern: urlPatternCompiler },
    ],
  },
  'the plugin alone as urlPattern': {
    url: '/b/5',
    args: () => [
      [{ name: 'b', url: urlPattern('/b/:id') }],
      undefined,
      { urlPattern: { plugin: urlPatternPlugin } },
    ],
  },
  'a duplicate name': {
    url: '/a',
    args: () => [[{ name: 'a' }, { name: 'a' }]],
  },
  'a state without a name': { url: '/a', args: () => [[{ url: '/a' }]] },
  'an unbalanced url pattern': { url: '/a', args: one({ url: '/a/{x' }) },
  'a urlPattern url without options.urlPattern': {
    url: '/a',
    args: one({ url: urlPattern('/a/:id') }),
  },
  'a urlPattern option without a plugin': {
    url: '/a',
    args: () => [
      [],
      undefined,
      // SAFETY: an untyped caller can pass the matcher-only compiler, which has no plugin.
      { urlPattern: urlPatternMatcherCompiler as never },
    ],
  },
  'a trailingSlash policy without strict: false': {
    url: '/a',
    args: () => [[], { trailingSlash: { pages: 'always' } }],
  },
  'an invalid defaultSquashPolicy': {
    url: '/a',
    args: () => [
      [],
      // SAFETY: an untyped caller can pass neither a boolean nor a string.
      { defaultSquashPolicy: 5 as never },
    ],
  },
} satisfies Record<string, Case>;

const functionDefault =
  /^Function \(injected\) defaults are not supported by the standalone matcher \(param 'q'/;

const replaceConfig =
  /^'replace' is not supported by the standalone matcher \(param 'q'/;

describe('createHeadlessRouter on ui-router-runtime, beside core', () => {
  for (const [name, each] of Object.entries(same))
    it(`answers the same for ${name}`, async () => {
      const core = await outcome(createOnCore, each);

      assert.deepEqual(await outcome(createOnRuntime, each), core);
    });

  it('moves to another location shape and base the same way', () => {
    const options = { html5Mode: false, baseHref: '/app/', url: '/a' };
    const states = [{ name: 'a', url: '/a' }];
    const core = relocateCore(createOnCore(states), options);

    const runtime = installServerLocation(
      createHeadlessRouter(states),
      options,
    );

    for (const absolute of [false, true])
      assert.equal(
        runtime.stateService.href('a', {}, { absolute }),
        core.stateService.href('a', {}, { absolute }),
      );

    assert.equal(runtime.urlService.url(), core.urlService.url());
  });
});

describe('where createHeadlessRouter on ui-router-runtime differs from core', () => {
  it('throws for a function default and a replace config, which need ui-router-runtime/compat', () => {
    for (const [params, message] of [
      [{ q: () => 'd' }, functionDefault],
      [{ q: { value: () => 'd' } }, functionDefault],
      [{ q: { value: 'd', replace: [{ from: 'x', to: 'y' }] } }, replaceConfig],
    ] as const) {
      const states = [{ name: 'a', url: '/a?q', params }];

      assert.doesNotThrow(() => createOnCore(states));
      assert.throws(() => createOnRuntime(states), { message });
    }
  });

  it("gives a criterion's state its data, and the declaration's other fields on self", async () => {
    const guarded = (
      create: Create,
      criterion: (state: {
        data?: unknown;
        self: object;
        needsAuth?: boolean;
      }) => boolean,
    ) =>
      outcome(create, {
        url: '/a',
        args: () => {
          const a = {
            name: 'a',
            url: '/a',
            data: { auth: 1 },
            needsAuth: true,
          };

          return [[a, { name: 'login', url: '/login' }]];
        },
        prepare: ({ stateService, transitionService }) => {
          transitionService.onBefore(
            { to: (state) => Boolean(state && criterion(state)) },
            () => stateService.target('login'),
          );
        },
      }).then((read) => 'current' in read && read.current);

    for (const create of [createOnCore, createOnRuntime]) {
      assert.equal(await guarded(create, ({ data }) => Boolean(data)), 'login');
      assert.equal(
        await guarded(create, ({ self }) => 'needsAuth' in self),
        'login',
      );
    }

    const own = (state: { needsAuth?: boolean }) => Boolean(state.needsAuth);
    assert.equal(await guarded(createOnCore, own), 'login');
    assert.equal(await guarded(createOnRuntime, own), 'a');
  });

  it('lacks core methods such as entering(): a guard that calls one enters nothing, and onSuccess still succeeds', async () => {
    const calling = (
      create: Create,
      event: 'onBefore' | 'onSuccess',
      errors: string[],
    ) =>
      outcome(create, {
        url: '/a',
        args: () => [
          [
            { name: 'a', url: '/a' },
            { name: 'login', url: '/login' },
          ],
        ],
        prepare: ({ stateService, transitionService }) => {
          stateService.defaultErrorHandler((error) => {
            errors.push(String(error));
          });
          transitionService[event]({ to: 'a' }, (transition): HookResult =>
            transition.entering().some(({ name }) => name === 'a')
              ? stateService.target('login')
              : undefined,
          );
        },
      }).then((read) =>
        'threw' in read ? read : [read.settled, read.current],
      );

    const onCore: string[] = [];
    assert.deepEqual(await calling(createOnCore, 'onBefore', onCore), [
      true,
      'login',
    ]);
    assert.deepEqual(onCore, []);

    for (const [event, expected] of [
      ['onBefore', [false, '']],
      ['onSuccess', [true, 'a']],
    ] as const) {
      const errors: string[] = [];
      assert.deepEqual(await calling(createOnRuntime, event, errors), expected);
      assert.equal(errors.length, 1);
      assert.match(errors[0], /entering is not a function/);
    }
  });

  it("keeps the url when a state's own can't be built, where core empties it", async () => {
    const each: Case = {
      url: '/r',
      args: () => [
        [
          { name: 'p', url: '/{x:[a-z]+}', params: { x: 'UP' } },
          { name: 'p.c', url: '/c', params: { x: null } },
          { name: 'r', url: '/r', redirectTo: 'p.c' },
        ],
      ],
    };

    const core = await outcome(createOnCore, each);
    assert.deepEqual(core, { ...core, current: 'p.c', url: '' });
    assert.deepEqual(await outcome(createOnRuntime, each), {
      ...core,
      url: '/r',
    });
  });

  it('formats and opens a bool urlPattern group (#3009)', async () => {
    const each: Case = {
      url: '/b/1',
      args: () => [
        [
          {
            name: 'b',
            url: urlPattern('/b/:f'),
            params: { f: { type: 'bool' } },
          },
        ],
        undefined,
        { urlPattern: urlPatternCompiler },
      ],
    };

    const core = await outcome(createOnCore, each);
    const runtime = await outcome(createOnRuntime, each);

    assert.deepEqual(core, {
      ...core,
      settled: 'idle',
      hrefs: [['b', null]],
    });
    assert.deepEqual(runtime, {
      ...runtime,
      settled: true,
      current: 'b',
      hrefs: [['b', '/b/1']],
    });
  });

  it('has no urlRouter, and a trace only once tracePlugin is installed', () => {
    const core = createOnCore([]);
    const runtime = createHeadlessRouter([]);

    assert.ok('urlRouter' in core && core.trace);
    assert.equal('urlRouter' in runtime, false);
    assert.equal(runtime.trace, undefined);
    runtime.plugin(tracePlugin);
    assert.ok(runtime.trace);
  });
});

describe('the router createHeadlessRouter builds on ui-router-runtime', () => {
  it('has each plugin once, before the states register', () => {
    const states = [{ name: 'a', url: '/a' }];
    const router = createHeadlessRouter(states);

    assert.deepEqual(
      router
        .getPlugin()
        .map(({ name }: UIRouterPlugin) => name)
        .sort(),
      [
        'runtime.customUrlMatchers',
        'runtime.lazyLoad',
        'runtime.onInvalid',
        'runtime.resolves',
        'runtime.urlRules',
        'runtime.views',
        'vanilla.memoryLocation',
      ],
    );
    assert.deepEqual(states, [{ name: 'a', url: '/a' }]);
  });

  it('loads a state lazily and reads views without a plugin of the caller', async () => {
    const router = createHeadlessRouter([
      { name: 'a', url: '/a', views: { main: {} } },
      {
        name: 'f.**',
        url: '/f',
        lazyLoad: () => Promise.resolve({ states: [{ name: 'f', url: '/f' }] }),
      },
    ]);

    router.viewService._pluginapi._viewConfigFactory('$default', () => []);
    await router.stateService.lazyLoad('f');
    assert.equal(router.stateService.href('f'), '/f');

    const settled = onceRuntimeSettled(router);
    router.urlService.url('/a');
    router.urlService.sync();
    assert.equal(await settled, true);
    assert.deepEqual(
      router.globals.successfulTransitions.peekTail()?.views('entering'),
      [],
    );
  });
});
