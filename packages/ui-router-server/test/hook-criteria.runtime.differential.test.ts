import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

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
  'simulate-runtime': () => import('../src/strategies-simulate-runtime.ts'),
} satisfies Record<string, SimulateLoader>;

// Every url, then every url again: a mount's later answers match its first.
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
  (
    criteria: Record<string, undefined> | null | undefined,
    callback: Hook,
  ) => void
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

const KEYS = ['to', 'from', 'entering', 'exiting', 'retained'] as const;

describe('a hook registered with a criterion set to undefined', () => {
  const routed: Partial<MountConfig> = {
    routes: SMALL,
    otherwise: { state: 'notFound' },
  };

  const SHELLS = [...SMALL_URLS, ...SMALL_URLS].map(
    (url) => `${url}: {"kind":"shell","mount":"/app"}`,
  );

  // Core throws as it matches the hook, so each request gets the shell, except for an onError hook; a runtime router never matches it. None runs the hook.
  for (const second of [false, true])
    for (const [hook, onTransition] of [
      ['onCreate', false],
      ...HOOKS.flatMap((name) => [
        [name, false] as const,
        [name, true] as const,
      ]),
    ] as const)
      for (const key of KEYS)
        it(`${hook}({ ${key}: undefined }) on the ${onTransition ? 'transition' : 'service'}${second ? ', beside a guard' : ''}`, async () => {
          const guard = ({
            transitionService,
            stateService,
          }: SimulateRouter) => {
            if (second)
              transitionService.onBefore({ to: 'p.k' }, () =>
                stateService.target('login'),
              );
          };

          // A first transition exits nothing, so core never reads that one.
          const unread = key === 'exiting';

          const ran = mock.fn();
          const unhandled = mock.fn();

          const mount: Partial<MountConfig> = {
            ...routed,
            setup(router) {
              const register = (
                registry: SimulateTransition | SimulateTransitionService,
              ) => {
                // SAFETY: a transition service and a transition both register these.
                // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the public surface leaves a transition's own hooks out
                (registry as unknown as Register)[hook](
                  { [key]: undefined },
                  ran,
                );
              };

              const { transitionService } = router;

              if (onTransition) transitionService.onCreate({}, register);
              else register(transitionService);

              guard(router);
            },
          };

          // Core's onSuccess and onError leave the throw unhandled, which fails a test that the runner hears it in.
          const runners = process.listeners('unhandledRejection');
          process.removeAllListeners('unhandledRejection');
          process.on('unhandledRejection', unhandled);

          try {
            const unregistered = await answers(
              { ...routed, setup: guard },
              SMALL_URLS,
              core,
            );

            // An onError hook is matched once the answer is settled.
            assert.deepEqual(
              await answers(mount, SMALL_URLS, core),
              unread || hook === 'onError' ? unregistered : SHELLS,
            );

            await new Promise((resolve) => {
              setImmediate(resolve);
            });
            assert.equal(
              unhandled.mock.callCount() > 0,
              !unread && ['onSuccess', 'onError'].includes(hook),
            );
            unhandled.mock.resetCalls();

            for (const simulate of Object.values(RUNTIME_ENTRIES))
              assert.deepEqual(
                await answers(mount, SMALL_URLS, simulate),
                unregistered,
              );

            await new Promise((resolve) => {
              setImmediate(resolve);
            });
            assert.equal(unhandled.mock.callCount(), 0);
            assert.equal(ran.mock.callCount(), 0);
          } finally {
            process.off('unhandledRejection', unhandled);

            for (const runner of runners)
              process.on('unhandledRejection', runner);
          }
        });
});

describe('a hook with a criterion set to undefined, on a mount without otherwise', () => {
  const NOT_FOUND = '/nope: {"kind":"notFound","mount":"/app"}';

  for (const key of KEYS)
    it(`leaves an unknown url notFound on every entry: ${key}`, async () => {
      for (const simulate of [core, ...Object.values(RUNTIME_ENTRIES)])
        assert.deepEqual(
          await answers(
            {
              routes: SMALL,
              setup({ transitionService }) {
                // SAFETY: what an untyped setup registers.
                // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a criterion's type leaves undefined out
                (transitionService as unknown as Register).onBefore(
                  { [key]: undefined },
                  () => undefined,
                );
              },
            },
            ['/nope'],
            simulate,
          ),
          [NOT_FOUND, NOT_FOUND],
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
