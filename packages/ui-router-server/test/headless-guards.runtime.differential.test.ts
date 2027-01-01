// A guard on createHeadlessRouter's router, by what it reads off a state: each lands where it does on core. headless-guards.floor.test.ts runs this file on the published floor.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type {
  StateDeclaration,
  StateObject,
  Transition,
  UIRouter,
} from '@uirouter/core';

import { createHeadlessRouter as createOnCore } from '../src/headless.ts';
import { createHeadlessRouter } from '../src/headless-runtime.ts';
import { onceSettled } from '../src/headless.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';

type Create = typeof createOnCore;

// SAFETY: the specs read only members both routers have; the call itself is the same.
// oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
const createOnRuntime = createHeadlessRouter as unknown as Create;

const routers = [
  { name: '@uirouter/core', create: createOnCore },
  { name: 'ui-router-runtime', create: createOnRuntime },
];

interface Guarded {
  readonly requiresAuth?: boolean;
}

type Declared = StateDeclaration & Guarded;

const auth = (state?: (StateObject | StateDeclaration) & Guarded) =>
  Boolean(state?.requiresAuth);

const page: Declared = {
  name: 'page',
  url: '/page',
  requiresAuth: true,
  data: { requiresAuth: true },
};

const open: Declared[] = [
  { name: 'home', url: '/home' },
  { name: 'login', url: '/login' },
];

type Setup = (router: UIRouter) => void;

const byState =
  (
    reads: (state: StateObject) => boolean,
    hook: 'onBefore' | 'onStart' | 'onEnter' = 'onBefore',
    criterion: 'to' | 'entering' = 'to',
  ): Setup =>
  ({ stateService, transitionService }) => {
    transitionService[hook](
      { [criterion]: (state?: StateObject) => Boolean(state && reads(state)) },
      () => stateService.target('login'),
    );
  };

const byTransition =
  (reads: (transition: Transition) => boolean): Setup =>
  ({ stateService, transitionService }) => {
    transitionService.onBefore({}, (transition) =>
      reads(transition) ? stateService.target('login') : undefined,
    );
  };

const visit = async (router: UIRouter, url: string) => {
  const settled = onceSettled(router);
  router.urlService.url(url);
  router.urlService.sync();
  await settled;

  return router.globals.current.name;
};

const guards = {
  'state.requiresAuth, as `to`': byState(auth),
  'state.requiresAuth, as `entering`': byState(auth, 'onBefore', 'entering'),
  'state.requiresAuth, in onStart': byState(auth, 'onStart'),
  'state.requiresAuth, in onEnter': byState(auth, 'onEnter', 'entering'),
  'transition.$to().requiresAuth': byTransition((transition) =>
    auth(transition.$to()),
  ),
  "transition.treeChanges('to')": byTransition((transition) =>
    transition.treeChanges('to').some(({ state }) => auth(state)),
  ),
  'stateRegistry.matcher.find()': byTransition((transition) =>
    auth(transition.router.stateRegistry.matcher.find(transition.to())),
  ),
  'transition.to().$$state()': byTransition((transition) =>
    auth(transition.to().$$state?.()),
  ),
  'state.self.requiresAuth': byState(({ self }) => auth(self)),
  'state.data.requiresAuth': byState(({ data }) =>
    // SAFETY: page alone declares data, with a boolean requiresAuth.
    Boolean((data as Guarded | undefined)?.requiresAuth),
  ),
  'transition.to().requiresAuth': byTransition((transition) =>
    auth(transition.to()),
  ),
} satisfies Record<string, Setup>;

// Each ends with `page` or `area.page` registered.
const registrations: {
  when: string;
  states?: Declared[];
  prepare?: (router: UIRouter) => void;
  url?: string;
}[] = [
  {
    when: 'passed to the call',
    states: [page],
  },
  {
    when: 'registered later',
    prepare: ({ stateRegistry }) => {
      stateRegistry.register({ ...page });
    },
  },
  {
    when: 'registered again',
    states: [{ ...page, requiresAuth: false }],
    prepare: ({ stateRegistry }) => {
      stateRegistry.deregister('page');
      stateRegistry.register({ ...page });
    },
  },
  {
    when: 'loaded by a future state',
    states: [
      {
        name: 'page.**',
        url: '/page',
        lazyLoad: () => Promise.resolve({ states: [{ ...page }] }),
      },
    ],
  },
  {
    when: 'registered before its parent',
    states: [
      { ...page, name: 'area.page' },
      { name: 'area', url: '/area' },
    ],
    url: '/area/page',
  },
];

// Core's methods the runtime's classes lack.
const coreOnly = {
  'transition.entering()': (transition) => transition.entering(),
  'transition.exiting()': (transition) => transition.exiting(),
  'transition.retained()': (transition) => transition.retained(),
  'transition.paramsChanged()': (transition) => transition.paramsChanged(),
  'transition.dynamic()': (transition) => transition.dynamic(),
  // oxlint-disable-next-line typescript/no-deprecated -- core still has it
  'transition.is()': (transition) => transition.is({ to: 'page' }),
  'transition.originalTransition()': (transition) =>
    transition.originalTransition(),
  'state.is()': (transition) => transition.$to().is('page'),
  // oxlint-disable-next-line typescript/no-deprecated -- core still has it
  'state.fqn()': (transition) => transition.$to().fqn(),
  'state.root()': (transition) => transition.$to().root(),
  'state.parameter()': (transition) => transition.$to().parameter('id'),
  'state.parameters()': (transition) => transition.$to().parameters(),
} satisfies Record<string, (transition: Transition) => void>;

describe("a guard on createHeadlessRouter's router", () => {
  for (const { name, create } of routers) {
    for (const [reads, setup] of Object.entries(guards))
      it(`${reads}: redirects the guarded state alone (${name})`, async () => {
        const router = create([...open, page]);
        setup(router);

        assert.equal(await visit(router, '/page'), 'login');
        assert.equal(await visit(router, '/home'), 'home');
      });

    for (const { when, states = [], prepare, url = '/page' } of registrations)
      it(`reads the field of a state ${when} (${name})`, async () => {
        const router = create([...open, ...states]);
        byState(auth)(router);
        prepare?.(router);

        assert.equal(await visit(router, url), 'login');
      });

    it(`reads the field under a url config and the urlPattern plugin (${name})`, async () => {
      const router = create(
        [...open, page],
        { strict: false, trailingSlash: { pages: 'always' } },
        { urlPattern: urlPatternCompiler },
      );

      byState(auth)(router);

      assert.equal(await visit(router, '/page'), 'login');
      assert.equal(router.urlService.url(), '/login/');
    });

    it(`leaves the field off a child of the state that declares it (${name})`, async () => {
      const router = create([
        ...open,
        page,
        { name: 'page.child', url: '/child' },
      ]);

      byState(auth)(router);

      assert.equal(await visit(router, '/page/child'), 'page.child');
    });

    it(`leaves the declarations passed in as they were (${name})`, () => {
      const passed = { ...page };
      create([passed]);

      assert.deepEqual(passed, page);
    });
  }

  // What the docs list as different.
  for (const { name, create } of routers) {
    const onCore = create === createOnCore;

    const registered = (fields: Partial<StateDeclaration>) => {
      const { stateRegistry } = create([{ ...page, ...fields }]);

      return stateRegistry.matcher.find('page');
    };

    it(`${onCore ? 'shows' : 'keeps its first value after'} a later edit of the declaration (${name})`, () => {
      const state = registered({});
      Object.assign(state.self, { requiresAuth: false });

      assert.deepEqual([auth(state), auth(state.self)], [!onCore, false]);
    });

    it(`reads ${onCore ? 'every' : 'every one but lazyLoad'} built-in field off the state (${name})`, () => {
      const hook = () => undefined;

      const state = registered({
        lazyLoad: () => Promise.resolve({}),
        redirectTo: 'login',
        resolvePolicy: { when: 'EAGER' },
        onEnter: hook,
        onExit: hook,
        onRetain: hook,
      });

      assert.equal(Boolean(state.lazyLoad), onCore);
      assert.ok(state.self.lazyLoad);
      assert.equal(state.redirectTo, 'login');
      assert.deepEqual(state.resolvePolicy, { when: 'EAGER' });
      assert.deepEqual(
        [state.onEnter, state.onExit, state.onRetain],
        [hook, hook, hook],
      );
    });

    for (const [method, call] of Object.entries(coreOnly))
      it(`${method} in a hook: ${onCore ? 'enters the state' : 'enters nothing'} (${name})`, async () => {
        for (const hook of [
          'onBefore',
          'onStart',
          'onEnter',
          'onFinish',
        ] as const) {
          const router = create([page]);
          router.transitionService[hook]({}, (transition) => {
            call(transition);
          });

          assert.equal(await visit(router, '/page'), onCore ? 'page' : '');
        }
      });

    it(`state.is() in an onBefore criterion: ${onCore ? 'guards' : 'throws from sync()'} (${name})`, async () => {
      const router = create([...open, page]);
      byState((state) => state.is('page'))(router);

      if (onCore) {
        assert.equal(await visit(router, '/page'), 'login');

        return;
      }

      router.urlService.url('/page');
      assert.throws(() => {
        router.urlService.sync();
      }, /is is not a function/);
      assert.equal(router.globals.current.name, '');
    });

    // What the docs list under known remaining differences, each with its replacement.
    const denied = async (router: UIRouter, setup: Setup) => {
      setup(router);

      return (await visit(router, '/page')) === 'login';
    };

    it(`a method tested for before the call: ${onCore ? 'guards' : 'never guards'}, and state.name guards (${name})`, async () => {
      const fresh = () => create([...open, page]);

      assert.equal(
        await denied(
          fresh(),
          byState((state) => 'is' in state && state.is('page')),
        ),
        onCore,
      );
      assert.ok(
        await denied(
          fresh(),
          byState((state) => state.name === 'page'),
        ),
      );
    });

    it(`a field set after the state registered: ${onCore ? 'guards' : 'never guards'}, and state.self guards (${name})`, async () => {
      const edited = () => {
        const router = create([...open, { ...page, requiresAuth: false }]);
        Object.assign(router.stateRegistry.get('page'), { requiresAuth: true });

        return router;
      };

      assert.equal(await denied(edited(), byState(auth)), onCore);
      assert.ok(
        await denied(
          edited(),
          byState(({ self }) => auth(self)),
        ),
      );
    });

    it(`lazyLoad, in a guard that runs before the load: ${onCore ? 'guards' : 'never guards'}, and state.self.lazyLoad guards (${name})`, async () => {
      const reading =
        (reads: (state: StateObject) => boolean): Setup =>
        ({ stateService, transitionService }) => {
          transitionService.onBefore(
            { to: (state) => Boolean(state && reads(state)) },
            () => stateService.target('login'),
            { priority: 1000 },
          );
        };

      const lazy = () =>
        create([...open, { ...page, lazyLoad: () => Promise.resolve({}) }]);

      assert.equal(
        await denied(
          lazy(),
          reading(({ lazyLoad }) => Boolean(lazyLoad)),
        ),
        onCore,
      );
      assert.ok(
        await denied(
          lazy(),
          reading(({ self }) => Boolean(self.lazyLoad)),
        ),
      );
    });
  }
});
