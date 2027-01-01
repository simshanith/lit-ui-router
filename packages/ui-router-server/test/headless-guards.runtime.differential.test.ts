// A guard on createHeadlessRouter's router, by what it reads off a state: each lands where it does on core. test:published-runtime runs this file on the published floor.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type {
  StateDeclaration,
  StateObject,
  Transition,
  UIRouter,
} from '@uirouter/core';

import { createHeadlessRouter as createOnCore } from '../src/headless.ts';
import {
  createHeadlessRouter,
  onceSettled as onceRuntimeSettled,
} from '../src/headless-runtime.ts';
import { onceSettled } from '../src/headless.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';

type Create = typeof createOnCore;

// SAFETY: the specs read only members both routers have; the call itself is the same.
// oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
const createOnRuntime = createHeadlessRouter as unknown as Create;

// SAFETY: as above.
const onceSettledOnRuntime =
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
  onceRuntimeSettled as unknown as typeof onceSettled;

const routers = [
  { name: '@uirouter/core', create: createOnCore },
  { name: 'ui-router-runtime', create: createOnRuntime },
];

interface Guarded {
  readonly requiresAuth?: boolean;
  readonly urlPattern?: string;
  readonly _initNode?: string;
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

  for (const { name, create } of routers) {
    it(`reads a later edit of the declaration off the state (${name})`, async () => {
      const router = create([...open, { ...page, requiresAuth: false }]);
      byState(auth)(router);
      assert.equal(await visit(router, '/page'), 'page');

      Object.assign(router.stateRegistry.get('page'), { requiresAuth: true });
      await visit(router, '/home');

      assert.equal(await visit(router, '/page'), 'login');
    });

    it(`reads lazyLoad off the state before the load (${name})`, async () => {
      const router = create([
        ...open,
        { ...page, lazyLoad: () => Promise.resolve({}) },
      ]);

      router.transitionService.onBefore(
        { to: (state) => Boolean(state?.lazyLoad) },
        () => router.stateService.target('login'),
        { priority: 1000 },
      );

      assert.equal(await visit(router, '/page'), 'login');
    });

    it(`reads the built-in fields off the state (${name})`, () => {
      const hook = () => undefined;

      const { stateRegistry } = create([
        {
          ...page,
          redirectTo: 'login',
          resolvePolicy: { when: 'EAGER' },
          onEnter: hook,
          onExit: hook,
          onRetain: hook,
        },
      ]);

      const state = stateRegistry.matcher.find('page');

      assert.equal(state.redirectTo, 'login');
      assert.deepEqual(state.resolvePolicy, { when: 'EAGER' });
      assert.deepEqual(
        [state.onEnter, state.onExit, state.onRetain],
        [hook, hook, hook],
      );
    });
  }

  // What the docs list as different.
  for (const { name, create } of routers) {
    const onCore = create === createOnCore;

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
  }
});

// ui-router-runtime 0.10.0, the peer floor, throws for a hook with no criteria.
const takesNoCriteria = !import.meta
  .resolve('ui-router-runtime')
  .includes('ui-router-runtime@0.10.0');

const refused = new Error('refused');

const refuse = (): never => {
  throw refused;
};

const isHome = (state?: StateObject) => state?.name === 'home' && refuse();

const throwers = {
  'an onBefore criterion': ({ transitionService }) => {
    transitionService.onBefore({ to: isHome }, () => undefined);
  },
  'an onCreate criterion': ({ transitionService }) => {
    transitionService.onCreate({ to: isHome }, () => undefined);
  },
  'an onCreate hook': ({ transitionService }) => {
    transitionService.onCreate({ to: 'home' }, refuse);
  },
} satisfies Record<string, Setup>;

// What a visit to /old ends in, and where: onceSettled's result, its error, or 'pending' if it never settles.
const endingOf = async (onCore: boolean, router: UIRouter, setup: Setup) => {
  setup(router);

  const settled = (onCore ? onceSettled : onceSettledOnRuntime)(router);
  router.urlService.url('/old');
  router.urlService.sync();

  // The visit runs on promises alone, so the timer fires once it has ended.
  const end = await Promise.race([
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a hook can throw any value
    settled.catch((error: unknown) => error),
    new Promise<'pending'>((resolve) => {
      setTimeout(() => {
        resolve('pending');
      }, 5);
    }),
  ]);

  return [end, router.globals.current.name];
};

describe("a guard that throws on createHeadlessRouter's router", () => {
  for (const { name, create } of routers) {
    const onCore = create === createOnCore;

    // `home` is reached after sync() has returned.
    const later: Record<'a redirect' | 'a lazy load', Declared[]> = {
      'a redirect': [{ name: 'old', url: '/old', redirectTo: 'home' }, ...open],
      'a lazy load': [
        {
          name: 'home.**',
          url: '/old',
          lazyLoad: () =>
            Promise.resolve({ states: [{ name: 'home', url: '/old' }] }),
        },
        { name: 'login', url: '/login' },
      ],
    };

    for (const [after, states] of Object.entries(later)) {
      const ending = (setup: Setup) => endingOf(onCore, create(states), setup);

      it(`state.is() in an onBefore criterion, after ${after}: ${onCore ? 'guards' : 'rejects'} (${name})`, async () => {
        const [end, current] = await ending(
          byState((state) => state.name === 'home' && state.is('home')),
        );

        if (onCore) {
          assert.deepEqual([end, current], [true, 'login']);

          return;
        }

        assert.ok(end instanceof TypeError);
        assert.match(end.message, /is is not a function/);
        assert.equal(current, '');
      });

      for (const [thrower, setup] of Object.entries(throwers))
        it(`${thrower} that throws, after ${after}: ${onCore ? 'never settles' : 'rejects with the error'} (${name})`, async () => {
          const [end, current] = await ending(setup);

          assert.equal(end, onCore ? 'pending' : refused);
          assert.equal(current, '');
        });

      it(`an onBefore hook that throws, after ${after}: resolves false (${name})`, async () => {
        assert.deepEqual(
          await ending(({ transitionService }) => {
            transitionService.onBefore({ to: 'home' }, refuse);
          }),
          [false, ''],
        );
      });

      it(`an onBefore hook that aborts, after ${after}: resolves false (${name})`, async () => {
        assert.deepEqual(
          await ending(({ transitionService }) => {
            transitionService.onBefore({ to: 'home' }, () => false);
          }),
          [false, ''],
        );
      });
    }

    it(`a redirect to no state: ${onCore ? 'never settles' : 'rejects'} (${name})`, async () => {
      const router = create([{ name: 'old', url: '/old', redirectTo: 'nope' }]);
      const [end, current] = await endingOf(onCore, router, () => undefined);

      assert.match(String(end), onCore ? /^pending$/ : /^Error: .*nope/);
      assert.equal(current, '');
    });

    for (const [thrower, setup] of Object.entries(throwers))
      it(`${thrower} that throws on the first transition: throws from sync(), and never settles (${name})`, async () => {
        const router = create([{ name: 'home', url: '/old' }]);

        assert.deepEqual(
          await endingOf(onCore, router, (each) => {
            setup(each);

            const { urlService } = each;
            const sync = urlService.sync.bind(urlService);

            urlService.sync = () => {
              assert.throws(sync);
            };
          }),
          ['pending', ''],
        );
      });

    const runs = onCore || takesNoCriteria;

    it(`a hook with no criteria: ${runs ? 'guards' : 'throws from sync()'} (${name})`, async () => {
      for (const criteria of [undefined, null]) {
        const router = create([...open, page]);
        const { stateService, transitionService } = router;

        transitionService.onBefore(
          // SAFETY: what a JS caller can pass.
          criteria as never,
          (transition) =>
            auth(transition.to()) ? stateService.target('login') : undefined,
        );

        if (runs) {
          assert.equal(await visit(router, '/page'), 'login');

          continue;
        }

        router.urlService.url('/page');
        assert.throws(() => {
          router.urlService.sync();
        }, TypeError);
        assert.equal(router.globals.current.name, '');
      }
    });
  }
});

describe("a guard createHeadlessRouter's router skips on ui-router-runtime", () => {
  for (const { name, create } of routers) {
    const onCore = create === createOnCore;

    // Each of these enters a state core stops; the docs give the replacement.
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

    it(`String(transition): ${onCore ? 'guards' : 'never guards'}, and to().name guards (${name})`, async () => {
      const fresh = () => create([...open, page]);

      assert.equal(
        await denied(
          fresh(),
          byTransition((transition) => String(transition).includes("'page'")),
        ),
        onCore,
      );
      assert.ok(
        await denied(
          fresh(),
          byTransition((transition) => transition.to().name === 'page'),
        ),
      );
    });

    for (const field of ['urlPattern', '_initNode'] as const)
      it(`a field named ${field}: ${onCore ? 'guards' : 'never guards'}, and state.self guards (${name})`, async () => {
        const named = () => create([...open, { ...page, [field]: 'auth' }]);

        const reads = (from: (StateObject | StateDeclaration) & Guarded) =>
          from[field] === 'auth';

        assert.equal(
          await denied(
            named(),
            byState((state) => reads(state)),
          ),
          onCore,
        );
        assert.ok(
          await denied(
            named(),
            byState(({ self }) => reads(self)),
          ),
        );
      });

    for (const criterion of ['to', 'entering'])
      it(`a criterion set to undefined, ${criterion}: ${onCore ? 'enters nothing' : 'never guards'} (${name})`, async () => {
        const router = create([page]);

        router.transitionService.onStart(
          { [criterion]: undefined },
          () => false,
        );

        assert.equal(await visit(router, '/page'), onCore ? '' : 'page');
      });
  }
});
