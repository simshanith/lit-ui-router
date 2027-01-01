import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createCoreRouter } from '../src/core-router.ts';
import { createServerRouter } from '../src/index.ts';
import type {
  MountConfig,
  RouteDeclaration,
  SimulateLoader,
  SimulateRouter,
  SimulateTransition,
  SimulateTransitionService,
} from '../src/index.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-router.ts';
import { createRuntimeServerRouter } from './router-kind.ts';

// Core takes a hook with null or undefined criteria as one for every transition; a ui-router-runtime router throws for it.

const core: SimulateLoader = () => import('../src/strategies-simulate.ts');

const on =
  (createRouter: () => SimulateRouter): SimulateLoader =>
  () =>
    Promise.resolve({ simulateStrategy: createSimulateStrategy(createRouter) });

const RUNTIME_ENTRIES = {
  'simulate-router': on(createRuntimeServerRouter),
} satisfies Record<string, SimulateLoader>;

// Every url, then every url again: the second answers come from routers the first ones used.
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

type Hook = Parameters<SimulateRouter['transitionService']['onBefore']>[1];

type AnyHook = (typeof HOOKS)[number] | 'onCreate';

// What an untyped setup registers: core takes nullish criteria as every transition.
type Register = Record<
  AnyHook,
  (criteria: null | undefined, callback: Hook) => void
>;

describe('a hook registered without criteria', () => {
  const LOGIN_ON_P =
    '/p: {"kind":"redirect","mount":"/app","location":"/app/login","status":302}';

  // Which transitions the hook ran for, and what the mount answered.
  const ran = async (
    simulate: SimulateLoader,
    hook: AnyHook,
    criteria: null | undefined,
    onTransition: boolean,
  ) => {
    const fired: string[] = [];

    const answered = await answers(
      {
        routes: SMALL,
        setup({ transitionService, stateService }) {
          const register = (
            registry: SimulateTransition | SimulateTransitionService,
          ) => {
            // SAFETY: a transition service and a transition both register these.
            // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the public surface leaves a transition's own hooks out
            (registry as unknown as Register)[hook](criteria, (transition) => {
              const to = transition.to().name;
              fired.push(`${transition.from().name}>${to}`);

              return to === 'p' ? stateService.target('login') : undefined;
            });
          };

          if (onTransition) transitionService.onCreate({}, register);
          else register(transitionService);
        },
      },
      SMALL_URLS,
      simulate,
    );

    return { fired: fired.sort(), answered };
  };

  for (const criteria of [undefined, null])
    for (const [hook, onTransition] of [
      ['onCreate', false],
      ...HOOKS.flatMap((name) => [
        [name, false] as const,
        [name, true] as const,
      ]),
    ] as const)
      it(`runs as on core: ${hook}(${String(criteria)}) on the ${onTransition ? 'transition' : 'service'}`, async () => {
        const expected = await ran(core, hook, criteria, onTransition);

        // A first transition exits nothing.
        if (hook !== 'onExit') assert.ok(expected.fired.length > 0);

        if (REDIRECTING.has(hook) && hook !== 'onExit')
          assert.ok(expected.answered.includes(LOGIN_ON_P));

        for (const simulate of Object.values(RUNTIME_ENTRIES))
          assert.deepEqual(
            await ran(simulate, hook, criteria, onTransition),
            expected,
          );
      });
});

describe('a hook the factory registered without criteria', () => {
  // Which transitions the hook ran for, what the mount answered, and what went unhandled.
  const ran = async (
    createRouter: () => SimulateRouter,
    hook: AnyHook,
    criteria: null | undefined,
  ) => {
    const fired: string[] = [];
    const unhandled: string[] = [];
    const note = (reason: Error) => unhandled.push(reason.message);

    const factory = () => {
      const router = createRouter();

      // SAFETY: the service registers every one of these.
      const service = router.transitionService as SimulateTransitionService &
        Register;

      service[hook](criteria, (transition) => {
        const to = transition.to().name;
        fired.push(`${transition.from().name}>${to}`);

        return to === 'p' ? router.stateService.target('login') : undefined;
      });

      return router;
    };

    process.on('unhandledRejection', note);

    try {
      const answered = await answers(
        { routes: SMALL },
        SMALL_URLS,
        on(factory),
      );

      // Node reports a rejection once the microtasks are done.
      await new Promise((resolve) => {
        setImmediate(resolve);
      });

      return { fired: fired.sort(), answered, unhandled };
    } finally {
      process.off('unhandledRejection', note);
    }
  };

  for (const criteria of [undefined, null])
    for (const hook of ['onCreate', ...HOOKS] as const)
      it(`runs as on core: ${hook}(${String(criteria)})`, async () => {
        const expected = await ran(createCoreRouter, hook, criteria);

        assert.deepEqual(expected.unhandled, []);

        // A first transition exits nothing.
        if (hook !== 'onExit') assert.ok(expected.fired.length > 0);

        assert.deepEqual(
          await ran(createRuntimeServerRouter, hook, criteria),
          expected,
        );
      });

  it('keeps the criteria a hook has', async () => {
    const created: ReturnType<typeof createRuntimeServerRouter>[] = [];
    const criteria = { to: 'p' };

    const factory = () => {
      const router = createRuntimeServerRouter();
      router.transitionService.onBefore(criteria, () => false);
      created.push(router);

      return router;
    };

    await answers({ routes: SMALL }, [''], on(factory));
    assert.ok(created.length > 0);

    for (const { transitionService } of created)
      assert.ok(
        transitionService
          .getHooks('onBefore')
          .some(({ matchCriteria }) => matchCriteria === criteria),
      );
  });
});

describe('a target an onError hook returns', () => {
  it("leaves the route's own redirect its status, as the router ignores it", async () => {
    for (const simulate of [core, ...Object.values(RUNTIME_ENTRIES)]) {
      const [answer] = await answers(
        {
          routes: [
            { name: 'login', url: '/login' },
            {
              name: 'moved',
              url: '/moved',
              redirectTo: 'login',
              redirectStatusCode: 308,
            },
          ],
          setup({ transitionService, stateService }) {
            transitionService.onError({}, () => stateService.target('login'));
          },
        },
        ['/moved'],
        simulate,
      );

      assert.match(answer, /"location":"\/app\/login","status":308/);
    }
  });
});
