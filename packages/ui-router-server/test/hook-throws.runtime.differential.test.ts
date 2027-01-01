import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Rejection as CoreRejection } from '@uirouter/core';
import { Hono } from 'hono';
import { Rejection } from 'ui-router-runtime';

import { createConnectMiddleware } from '../src/connect.ts';
import { createFetchHandler } from '../src/fetch.ts';
import { serverRouterHono } from '../src/hono.ts';
import { createServerRouter, locals } from '../src/index.ts';
import type {
  MountConfig,
  ServerRouter,
  SimulateHookResult,
  SimulateLoader,
  SimulateRouter,
  SimulateTransition,
  SimulateTransitionService,
} from '../src/index.ts';
import { prerender } from '../src/prerender.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-router.ts';
import { createRuntimeServerRouter, simulateEntry } from './router-kind.ts';

// A setup hook that throws: a runtime entry rejects the request with its error, where core's simulate answers the shell. The entry is simulate-router, unless a *.runtime-strategy.* file asks for simulate-runtime.

declare module '../src/index.ts' {
  interface Locals {
    failure?: Error;
  }
}

const core: SimulateLoader = () => import('../src/strategies-simulate.ts');

const OWN_ROUTER = simulateEntry() === 'simulate-runtime';

const ENTRY = OWN_ROUTER
  ? 'ui-router-server/strategies/simulate-runtime'
  : 'createSimulateStrategy';

const runtime: SimulateLoader = OWN_ROUTER
  ? () => import('../src/strategies-simulate-runtime.ts')
  : () =>
      Promise.resolve({
        simulateStrategy: createSimulateStrategy(createRuntimeServerRouter),
      });

// App states, whose own functions a RouteDeclaration leaves out.
const failing = [
  {
    name: 'resolving',
    url: '/resolving',
    resolve: { x: () => Promise.reject(new Error('resolve')) },
  },
  {
    name: 'loading',
    url: '/loading',
    lazyLoad: () => Promise.reject(new Error('lazyLoad')),
  },
];

const routes: MountConfig['routes'] = [
  { name: 'page', url: '/page' },
  { name: 'login', url: '/login' },
  { name: 'open', url: '/open' },
  { name: 'secret', url: '/secret' },
  { name: 'user', url: '/user/:id' },
  ...failing,
];

type Setup = (router: SimulateRouter) => void;

const serve = (
  simulate: SimulateLoader,
  setup: Setup,
  extra: Partial<MountConfig> = {},
): ServerRouter =>
  createServerRouter({
    mounts: { '/app': { routes, strategy: 'simulate', setup, ...extra } },
    simulate,
  });

const SHELL = { kind: 'shell', mount: '/app' };

const LOGIN = {
  kind: 'redirect',
  mount: '/app',
  location: '/app/login',
  status: 302,
};

const boom = new Error('boom');

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection's reason is untyped
const isBoom = (error: unknown): boolean => error === boom;

const throws = (): never => {
  throw boom;
};

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a hook may throw any value
const rejectsWith = (reason?: unknown) => (): Promise<never> =>
  // oxlint-disable-next-line typescript/prefer-promise-reject-errors -- the value under test
  Promise.reject(reason);

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const PAGE = { to: 'page' };

const toLogin = ({ router }: SimulateTransition) =>
  router.stateService.target('login');

const guard =
  (hook: (transition: SimulateTransition) => SimulateHookResult): Setup =>
  ({ transitionService }) =>
    transitionService.onBefore(PAGE, hook);

// A navigation a hook starts, past setup's narrow type.
const go = (
  { router }: SimulateTransition,
  name: string,
  params?: Record<string, string>,
) => {
  // SAFETY: both routers' state service has go().
  const { stateService } = router as SimulateRouter & {
    readonly stateService: {
      go(name: string, params?: Record<string, string>): Promise<object>;
    };
  };

  return stateService.go(name, params);
};

// Each throws on a request for the page, and on no other.
const PLACES = new Map<string, Setup>(
  Object.entries({
    'an onBefore criterion': ({ transitionService }) =>
      transitionService.onBefore(
        { to: (state) => state?.name === 'page' && throws() },
        () => undefined,
      ),
    'an onStart criterion': ({ transitionService }) =>
      transitionService.onStart(
        { entering: (state) => state?.name === 'page' && throws() },
        () => undefined,
      ),
    'an onCreate criterion': ({ transitionService }) =>
      transitionService.onCreate(
        { to: (state) => state?.name === 'page' && throws() },
        () => undefined,
      ),
    'an onCreate hook': ({ transitionService }) =>
      transitionService.onCreate(PAGE, throws),
    'a hook an onBefore hook registers on its transition': guard(
      (transition) => {
        // SAFETY: both routers' transitions register their own hooks.
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the public surface leaves them out
        (transition as unknown as SimulateTransitionService).onStart(
          {},
          throws,
        );
      },
    ),
    "a hook on a redirect's target": ({ transitionService }) => {
      transitionService.onBefore(PAGE, toLogin);
      transitionService.onStart({ to: 'login' }, throws);
    },
    "an onBefore criterion on a redirect's target": ({ transitionService }) => {
      transitionService.onBefore(PAGE, toLogin);
      transitionService.onBefore(
        { to: (state) => state?.name === 'login' && throws() },
        () => undefined,
      );
    },
  } satisfies Record<string, Setup>),
);

for (const phase of [
  'onBefore',
  'onStart',
  'onRetain',
  'onEnter',
  'onFinish',
] as const) {
  PLACES.set(`an ${phase} hook`, ({ transitionService }) =>
    transitionService[phase](PAGE, throws),
  );
  PLACES.set(`an async ${phase} hook`, ({ transitionService }) =>
    transitionService[phase](PAGE, async () => {
      await delay(1);
      throws();
    }),
  );
}

describe('a setup hook that throws', () => {
  for (const [place, setup] of PLACES) {
    it(`answers the shell on core: ${place}`, async () => {
      assert.deepEqual(await serve(core, setup).resolve('/app/page'), SHELL);
    });

    it(`rejects the request with its error on the runtime: ${place}`, async () => {
      const router = serve(runtime, setup);

      await assert.rejects(router.resolve('/app/page'), isBoom);
      assert.deepEqual(await router.resolve('/app/open'), SHELL);
      await assert.rejects(router.resolve('/app/page'), isBoom);
    });
  }
});

describe('a criterion of a hook for a settled transition that throws', () => {
  const criteria = {
    to: (state?: { name?: string }) => state?.name === 'page' && throws(),
  };

  const SETTLED = {
    onSuccess: ({ transitionService }) =>
      transitionService.onSuccess(criteria, () => undefined),
    'onError, after a denial': ({ transitionService }) => {
      transitionService.onBefore(PAGE, () => false);
      transitionService.onError(criteria, () => undefined);
    },
  } satisfies Record<string, Setup>;

  // Both routers also leave a promise of their own rejected, which node:test fails a test for.
  const collecting = async (run: () => Promise<void>): Promise<void> => {
    const listeners = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection');
    const unhandled: unknown[] = [];
    process.on('unhandledRejection', (reason) => unhandled.push(reason));

    try {
      await run();
    } finally {
      process.removeAllListeners('unhandledRejection');

      for (const listener of listeners)
        process.on('unhandledRejection', listener);
    }

    assert.deepEqual(unhandled, [boom]);
  };

  for (const [hook, setup] of Object.entries(SETTLED)) {
    it(`answers the shell on core: ${hook}`, () =>
      collecting(async () => {
        assert.deepEqual(await serve(core, setup).resolve('/app/page'), SHELL);
      }));

    it(`rejects the request with its error on the runtime: ${hook}`, () =>
      collecting(() =>
        assert.rejects(serve(runtime, setup).resolve('/app/page'), isBoom),
      ));
  }

  it("keeps the hook's own error when an onError criterion throws too", async () => {
    const own = new Error('own');

    await collecting(() =>
      assert.rejects(
        serve(runtime, ({ transitionService }) => {
          transitionService.onBefore(PAGE, rejectsWith(own));
          transitionService.onError(criteria, () => undefined);
        }).resolve('/app/page'),
        (error) => error === own,
      ),
    );
  });

  for (const [name, simulate] of [
    ['core', core],
    ['the runtime', runtime],
  ] as const)
    it(`changes nothing for a redirected transition (${name})`, () =>
      collecting(async () => {
        const router = serve(simulate, ({ transitionService }) => {
          transitionService.onBefore(PAGE, toLogin);
          transitionService.onError(criteria, () => undefined);
        });

        assert.deepEqual(await router.resolve('/app/page'), LOGIN);
        await delay(1);
      }));
});

// The docs' table, row by row; `error` is what the runtime rejects with.
const ANSWERS: {
  hook: string;
  setup(aborted: () => CoreRejection | Rejection): Setup;
  onCore: object;
  error?: object;
}[] = [
  { hook: 'throws', setup: () => guard(throws), onCore: SHELL, error: boom },
  {
    hook: 'returns a promise that rejects with an error',
    setup: () => guard(rejectsWith(boom)),
    onCore: SHELL,
    error: boom,
  },
  {
    hook: 'returns a promise that rejects with nothing',
    setup: () => guard(rejectsWith()),
    onCore: SHELL,
    error: {
      message: `${ENTRY}: mount '/app' has a hook that threw: undefined`,
    },
  },
  {
    hook: 'throws a value that is no Error',
    setup: () => guard(rejectsWith('401')),
    onCore: SHELL,
    error: {
      message: `${ENTRY}: mount '/app' has a hook that threw: 401`,
      cause: '401',
    },
  },
  {
    hook: "throws the router's own abort rejection",
    setup: (aborted) =>
      guard(() => {
        // oxlint-disable-next-line typescript/only-throw-error -- the router's own rejection, which is no Error
        throw aborted();
      }),
    onCore: SHELL,
  },
  {
    hook: "returns a promise of the router's own abort rejection",
    setup: (aborted) => guard(() => rejectsWith(aborted())()),
    onCore: SHELL,
  },
  { hook: 'returns false', setup: () => guard(() => false), onCore: SHELL },
  {
    hook: 'returns a promise of false',
    setup: () => guard(() => Promise.resolve(false)),
    onCore: SHELL,
  },
  { hook: 'returns a target', setup: () => guard(toLogin), onCore: LOGIN },
];

describe('what a request gets, by what a setup hook does', () => {
  for (const { hook, setup, onCore, error } of ANSWERS) {
    it(`${hook}, on core`, async () => {
      const router = serve(
        core,
        setup(() => CoreRejection.aborted('denied')),
      );

      assert.deepEqual(await router.resolve('/app/page'), onCore);
    });

    it(`${hook}, on the runtime: ${error ? 'rejects, unlike core' : 'as on core'}`, async () => {
      const verdict = serve(
        runtime,
        setup(() => Rejection.aborted('denied')),
      ).resolve('/app/page');

      if (error) await assert.rejects(verdict, error);
      else assert.deepEqual(await verdict, onCore);
    });
  }

  for (const thrown of [0, '', null, false])
    it(`keeps ${JSON.stringify(thrown)} as the cause`, async () => {
      await assert.rejects(
        serve(runtime, guard(rejectsWith(thrown))).resolve('/app/page'),
        {
          message: `${ENTRY}: mount '/app' has a hook that threw: ${String(thrown)}`,
          cause: thrown,
        },
      );
    });

  it('names the mount for a value with no string form', async () => {
    // SAFETY: Object.create is typed any.
    const thrown = Object.create(null) as object;

    await assert.rejects(
      serve(runtime, guard(rejectsWith(thrown))).resolve('/app/page'),
      (error: Error) =>
        error.message ===
          `${ENTRY}: mount '/app' has a hook that threw: an object` &&
        error.cause === thrown,
    );
  });

  it('attaches no cause for a rejection with nothing', async () => {
    await assert.rejects(
      serve(runtime, guard(rejectsWith())).resolve('/app/page'),
      (error: Error) => !('cause' in error),
    );
  });

  // Of the router's rejections, only the abort is a hook's denial.
  for (const kind of ['superseded', 'invalid', 'ignored', 'errored'] as const)
    it(`rejects for the router's own ${kind} rejection`, async () => {
      const failed = Rejection[kind](boom);

      await assert.rejects(
        serve(runtime, guard(rejectsWith(failed))).resolve('/app/page'),
        { cause: failed },
      );
    });

  it('rejects for a navigation the hook awaits to a state the mount lacks', async () => {
    await assert.rejects(
      serve(
        runtime,
        guard(async (transition) => {
          await go(transition, 'nowhere');
        }),
      ).resolve('/app/page'),
      ({ message }: Error) =>
        message.startsWith(`${ENTRY}: mount '/app' has a hook that threw`),
    );
  });

  it("rejects for a value that only has the abort rejection's type", async () => {
    await assert.rejects(
      serve(runtime, guard(rejectsWith({ type: 3 }))).resolve('/app/page'),
      { cause: { type: 3 } },
    );
  });

  it('rejects with an Error that looks like an abort rejection', async () => {
    const lookalike = Object.assign(new Error('mine'), { $id: 1, type: 3 });

    await assert.rejects(
      serve(runtime, guard(rejectsWith(lookalike))).resolve('/app/page'),
      (error) => error === lookalike,
    );
  });
});

// The router's registry, past setup's narrow type.
const registering =
  (state: {
    name: string;
    url: string;
    redirectTo?: () => never;
    onEnter?: () => never;
  }): Setup =>
  (router) => {
    // SAFETY: setup gets the whole router.
    const { stateRegistry } = router as SimulateRouter & {
      readonly stateRegistry: { register(declaration: typeof state): void };
    };

    stateRegistry.register({ ...state });
  };

const none: Setup = () => undefined;

// What the runtime answers as core does: the shell, unless the row says.
const KEPT: {
  when: string;
  path?: string;
  setup: Setup;
  answer?: object;
}[] = [
  { when: 'a resolve fails', path: '/app/resolving', setup: none },
  {
    when: 'a hook throws a value whose $id getter throws',
    setup: guard(() => {
      // oxlint-disable-next-line typescript/only-throw-error -- the value under test
      throw {
        get $id() {
          return throws();
        },
      };
    }),
  },
  { when: 'a lazyLoad fails', path: '/app/loading', setup: none },
  {
    when: "a state's redirectTo throws",
    path: '/app/own',
    setup: registering({ name: 'own', url: '/own', redirectTo: throws }),
  },
  {
    when: "a state's own onEnter throws",
    path: '/app/own',
    setup: registering({ name: 'own', url: '/own', onEnter: throws }),
  },
  {
    when: 'the hook of a superseded transition throws late',
    answer: { ...LOGIN, location: '/app/open' },
    setup: ({ transitionService }) =>
      transitionService.onStart(PAGE, async (transition) => {
        void go(transition, 'open');
        await delay(1);
        throws();
      }),
  },
  {
    when: 'an onSuccess hook throws for a navigation a denying hook started',
    setup: ({ transitionService }) => {
      transitionService.onBefore(PAGE, (transition) => {
        void go(transition, 'open');

        return false;
      });
      transitionService.onSuccess({ to: 'open' }, throws);
    },
  },
  {
    when: 'an onError hook throws',
    setup: ({ transitionService }) => {
      transitionService.onBefore(PAGE, () => false);
      transitionService.onError(PAGE, throws);
    },
  },
  {
    when: 'two hooks redirect to each other',
    setup: ({ transitionService }) => {
      transitionService.onBefore(PAGE, toLogin);
      transitionService.onBefore({ to: 'login' }, ({ router }) =>
        router.stateService.target('page'),
      );
    },
  },
  {
    when: 'an onSuccess hook throws',
    setup: ({ transitionService }) => transitionService.onSuccess(PAGE, throws),
  },
  {
    when: "an async onCreate hook's promise rejects",
    setup: ({ transitionService }) =>
      // oxlint-disable-next-line typescript/no-misused-promises -- the misuse under test
      transitionService.onCreate(PAGE, rejectsWith(boom)),
  },
  {
    when: 'a hook throws past the settle timeout',
    setup: guard(async () => {
      await delay(150);
      throws();
    }),
  },
  {
    when: 'a hook redirects to a state the mount lacks',
    setup: guard(({ router }) => router.stateService.target('nowhere')),
  },
];

describe('what both strategies answer alike', () => {
  for (const { when, path = '/app/page', setup, answer = SHELL } of KEPT)
    for (const [name, simulate] of [
      ['core', core],
      ['the runtime', runtime],
    ] as const)
      it(`${when} (${name})`, async () => {
        assert.deepEqual(await serve(simulate, setup).resolve(path), answer);
      });
});

// A page hook that starts a navigation; `first` and `second` are what it and the navigation's own hook throw.
const first = new Error('first');

const second = new Error('second');

const later = (ms: number, error?: Error) => async () => {
  await delay(ms);

  if (error) throw error;
};

type Settled = Promise<unknown>;

// Ends a hook at once, or once the other transition has settled, so the order never rests on a timer.
const now = (error?: Error) => () =>
  error ? Promise.reject(error) : Promise.resolve();

const after = (error?: Error) => async (other: Settled) => {
  await other;
  await delay(1);

  if (error) throw error;
};

const starts =
  (
    own: (navigation: Settled) => Promise<void>,
    navigation?: (superseded: Settled) => Promise<void>,
  ): Setup =>
  ({ transitionService }) => {
    let superseded: Settled = Promise.resolve();

    transitionService.onStart(PAGE, (transition) => {
      // SAFETY: both routers' transitions carry their promise; the public surface leaves it out.
      const { promise } = transition as SimulateTransition & {
        readonly promise: Settled;
      };

      superseded = Promise.allSettled([promise]);

      return own(Promise.allSettled([go(transition, 'open')]));
    });

    if (navigation)
      transitionService.onStart({ to: 'open' }, () => navigation(superseded));
  };

const OPEN = { ...LOGIN, location: '/app/open' };

// Keeps a hook from running again on a navigation it starts to its own state.
const once = (
  hook: (transition: SimulateTransition) => Promise<void>,
): ((transition: SimulateTransition) => SimulateHookResult) => {
  let ran = false;

  return (transition) => {
    if (ran) return undefined;
    ran = true;

    return hook(transition);
  };
};

const onErrorGoes =
  (phase: 'onBefore' | 'onStart', hook: () => SimulateHookResult): Setup =>
  ({ transitionService }) => {
    transitionService[phase](PAGE, hook);
    transitionService.onError(PAGE, (transition) => {
      void go(transition, 'login');
    });
  };

// `error` is what the runtime rejects with; without one both answer `onCore`.
const NAVIGATING: {
  when: string;
  setup(): Setup;
  onCore?: object;
  error?: Error;
}[] = [
  ...(['onBefore', 'onStart'] as const).flatMap((phase) => [
    {
      when: `an ${phase} hook throws and an onError hook navigates`,
      setup: () => onErrorGoes(phase, throws),
      error: boom,
    },
    {
      when: `an async ${phase} hook throws and an onError hook navigates`,
      setup: () => onErrorGoes(phase, later(1, boom)),
      error: boom,
    },
    {
      when: `an ${phase} hook navigates, then throws`,
      setup:
        (): Setup =>
        ({ transitionService }) =>
          transitionService[phase](PAGE, (transition) => {
            void go(transition, 'open');
            throws();
          }),
      error: boom,
    },
    {
      when: `an ${phase} hook throws after a navigation of its own is denied`,
      setup:
        (): Setup =>
        ({ transitionService }) => {
          transitionService.onBefore({ to: 'open' }, () => false);
          transitionService[phase](PAGE, async (transition) => {
            await go(transition, 'open').catch(() => undefined);
            await delay(3);
            throws();
          });
        },
      error: boom,
    },
  ]),
  {
    when: 'a hook throws after a navigation to the pending state is ignored',
    setup:
      () =>
      ({ transitionService }) =>
        transitionService.onStart(
          PAGE,
          once(async (transition) => {
            await go(transition, 'page').catch(() => undefined);
            await delay(3);
            throws();
          }),
        ),
    error: boom,
  },
  {
    when: 'an ignored navigation ends, then the hook redirects to a state whose hook throws',
    setup:
      () =>
      ({ transitionService }) => {
        let ran = false;
        transitionService.onStart(PAGE, async (transition) => {
          if (ran) return undefined;
          ran = true;
          await go(transition, 'page').catch(() => undefined);
          await delay(1);

          return toLogin(transition);
        });
        transitionService.onStart({ to: 'login' }, later(3, boom));
      },
    error: boom,
  },
  {
    when: 'a superseded hook throws before the navigation answers',
    setup: () => starts(now(first), after()),
    error: first,
  },
  {
    when: 'a superseded hook throws, then the hook of its navigation',
    setup: () => starts(now(first), after(second)),
    error: first,
  },
  {
    when: 'the hook of a navigation throws, then the superseded one',
    setup: () => starts(after(first), now(second)),
    error: second,
  },
  {
    when: 'a superseded hook passes and the hook of its navigation throws',
    setup: () => starts(now(), after(second)),
    error: second,
  },
  {
    when: 'a superseded hook throws after the navigation succeeded',
    setup: () => starts(after(first)),
    onCore: OPEN,
  },
  {
    when: 'a superseded hook never ends and the navigation succeeded',
    setup: () => starts(() => new Promise(() => {})),
    onCore: OPEN,
  },
  {
    when: 'nothing throws and the superseded transition settles first',
    setup: () => starts(now(), after()),
  },
];

describe('a request whose hook starts a navigation', () => {
  for (const { when, setup, onCore = SHELL, error } of NAVIGATING) {
    it(`${when}, on core`, async () => {
      assert.deepEqual(await serve(core, setup()).resolve('/app/page'), onCore);
    });

    it(`${when}, on the runtime: ${error ? `rejects with ${error.message}` : 'as on core'}`, async () => {
      const verdict = serve(runtime, setup()).resolve('/app/page');

      if (error)
        await assert.rejects(verdict, (reason: Error) => reason === error);
      else assert.deepEqual(await verdict, onCore);
    });
  }
});

describe('a denied request whose hook left a navigation running', () => {
  for (const [name, simulate, waits] of [
    ['answers at once on core', core, false],
    ['waits for it on the runtime', runtime, true],
  ] as const)
    it(name, async () => {
      let ended = false;

      const router = serve(simulate, ({ transitionService }) => {
        transitionService.onBefore(PAGE, (transition) => {
          void go(transition, 'open');

          return false;
        });
        transitionService.onStart({ to: 'open' }, async () => {
          await delay(30);
          ended = true;
        });
      });

      assert.deepEqual(await router.resolve('/app/page'), SHELL);
      assert.equal(ended, waits);
    });
});

it('rejects for a noted throw without waiting for a navigation still running', async () => {
  let ended = false;

  const router = serve(
    runtime,
    starts(now(first), async () => {
      await delay(30);
      ended = true;
    }),
  );

  await assert.rejects(router.resolve('/app/page'), (error) => error === first);
  assert.equal(ended, false);
});

describe('the router of a request', () => {
  it('serves no other, after a throw or a timeout either', async () => {
    let built = 0;

    const router = serve(runtime, (ui) => {
      built++;
      guard(throws)(ui);
      ui.transitionService.onBefore(
        { to: 'login' },
        () => new Promise(() => {}),
      );
    });

    assert.deepEqual(await router.resolve('/app/open'), SHELL);
    await assert.rejects(router.resolve('/app/page'), isBoom);
    assert.deepEqual(await router.resolve('/app/login'), SHELL);
    assert.deepEqual(await router.resolve('/app/open'), SHELL);
    assert.equal(built, 4);
  });

  it("doesn't reject it for a navigation that setup started", async () => {
    let caught = false;

    const router = serve(runtime, ({ transitionService, stateService }) => {
      transitionService.onBefore({ to: 'open' }, throws);
      transitionService.onBefore(PAGE, () => false);

      // SAFETY: both routers' state service has go().
      const { go: start } = stateService as typeof stateService & {
        go(name: string): Promise<object>;
      };

      void start.call(stateService, 'open').catch(() => {
        caught = true;
      });
    });

    assert.deepEqual(await router.resolve('/app/page'), SHELL);
    assert.equal(caught, true);
  });
});

// A promise a test resolves when its order calls for it.
const gate = () => {
  let resolve = (): void => undefined;

  const promise = new Promise<void>((done) => {
    resolve = done;
  });

  return { promise, resolve: () => resolve() };
};

describe('a navigation a hook leaves running keeps to the router of its own request', () => {
  const SECRET = { to: 'secret' };

  for (const [name, simulate] of [
    ['core', core],
    ['the runtime', runtime],
  ] as const) {
    it(`leaves the next request its guard's redirect, as a superseded hook ends (${name})`, async () => {
      const superseded = gate();
      const guarding = gate();
      const guarded = gate();
      let settled: Settled = Promise.resolve();
      let built = 0;

      const router = serve(simulate, ({ transitionService }) => {
        built++;
        transitionService.onStart(PAGE, async (transition) => {
          // SAFETY: both routers' transitions carry their promise; the public surface leaves it out.
          const { promise } = transition as SimulateTransition & {
            readonly promise: Settled;
          };

          settled = Promise.allSettled([promise]);
          void go(transition, 'open');
          await superseded.promise;
        });
        transitionService.onBefore(SECRET, async (transition) => {
          guarding.resolve();
          await guarded.promise;

          return toLogin(transition);
        });
      });

      assert.deepEqual(await router.resolve('/app/page'), OPEN);
      const next = router.resolve('/app/secret');
      await guarding.promise;
      superseded.resolve();
      await settled;
      guarded.resolve();
      assert.deepEqual(await next, LOGIN);
      assert.equal(built, 2);
    });

    it(`leaves the next request its own url (${name})`, async () => {
      const answered = gate();
      const hooked = gate();
      let built = 0;

      const router = serve(simulate, ({ transitionService }) => {
        built++;
        transitionService.onStart(PAGE, (transition) => {
          void answered.promise
            .then(() => go(transition, 'user', { id: '42' }))
            .then(() => hooked.resolve());
        });
        transitionService.onStart(SECRET, async () => {
          answered.resolve();
          await hooked.promise;
        });
      });

      assert.deepEqual(await router.resolve('/app/page'), SHELL);
      assert.deepEqual(await router.resolve('/app/secret'), SHELL);
      assert.equal(built, 2);
    });
  }

  it("doesn't reject the next request with the navigation's error on the runtime", async () => {
    const answered = gate();
    const hooked = gate();

    const router = serve(runtime, ({ transitionService }) => {
      transitionService.onStart(PAGE, (transition) => {
        void answered.promise.then(() =>
          go(transition, 'open').catch(() => hooked.resolve()),
        );
      });
      transitionService.onStart(SECRET, async () => {
        answered.resolve();
        await hooked.promise;
      });
      transitionService.onBefore({ to: 'open' }, throws);
    });

    assert.deepEqual(await router.resolve('/app/page'), SHELL);
    assert.deepEqual(await router.resolve('/app/secret'), SHELL);
  });
});

it("calls an onCreate hook with its options' bind as this", async () => {
  const bound = { name: 'bound' };

  for (const simulate of [core, runtime]) {
    const seen: unknown[] = [];

    await serve(simulate, ({ transitionService }) => {
      // Both routers take `bind`, which the public options leave out.
      const options = { priority: 0, bind: bound };
      transitionService.onCreate(
        PAGE,
        // oxlint-disable-next-line anti-slop/no-unknown-parameters -- `this` is what the test observes
        function (this: unknown) {
          seen.push(this);
        },
        options,
      );
    }).resolve('/app/page');
    assert.deepEqual(seen, [bound]);
    assert.equal(seen[0], bound);
  }
});

it('answers the shell when a hook that the factory registered throws', async () => {
  const factory = () => {
    const router = createRuntimeServerRouter();
    router.transitionService.onBefore(PAGE, throws);

    return router;
  };

  const router = serve(
    () =>
      Promise.resolve({ simulateStrategy: createSimulateStrategy(factory) }),
    none,
  );

  assert.deepEqual(await router.resolve('/app/page'), SHELL);
});

describe('requests to one mount at once', () => {
  it('reject only where their own hook throws', async (t) => {
    // The settle timeout is wall-clock; work between two requests may outlast it.
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let hooked = 0;
    let allHooked = gate();

    const router = serve(
      runtime,
      ({ transitionService }) =>
        transitionService.onStart({}, async (transition) => {
          const failure = locals(transition)?.failure;
          const delayed = delay(5);

          if (++hooked % 4 === 0) allHooked.resolve();

          await delayed;

          if (failure) throw failure;
        }),
      { prewarm: 2 },
    );

    const ask = (failure?: Error) =>
      router.resolve('/app/page', { locals: () => ({ failure }) });

    // Twice: on routers prewarm built, and on routers built for the request.
    for (let round = 0; round < 2; round++) {
      allHooked = gate();

      const answers = Promise.allSettled([
        ask(first),
        ask(),
        ask(second),
        ask(),
      ]);

      await allHooked.promise;
      t.mock.timers.tick(5);

      assert.deepEqual(await answers, [
        { status: 'rejected', reason: first },
        { status: 'fulfilled', value: SHELL },
        { status: 'rejected', reason: second },
        { status: 'fulfilled', value: SHELL },
      ]);
    }
  });
});

describe('what a host sees when a setup hook throws on the runtime', () => {
  const headers = { accept: 'text/html' };

  const request = () =>
    new Request('https://example.com/app/page', { headers });

  const serveShell = () => new Response('shell');
  const router = () => serve(runtime, guard(throws));

  it('rejects from the fetch handler', async () => {
    await assert.rejects(
      async () => createFetchHandler(router(), { serveShell })(request()),
      isBoom,
    );
  });

  it("reaches the Hono app's onError", async () => {
    const app = new Hono();
    app.use(serverRouterHono(router(), { serveShell }));
    app.onError((error, context) =>
      context.text(isBoom(error) ? 'boom' : 'other', 503),
    );
    const response = await app.request(request());

    assert.deepEqual([response.status, await response.text()], [503, 'boom']);
  });

  it('reaches Connect through next(error)', async () => {
    const error = await new Promise((resolve) => {
      createConnectMiddleware(router())(
        { url: '/app/page', method: 'GET', headers },
        { writeHead() {}, setHeader() {}, end() {} },
        resolve,
      );
    });

    assert.equal(error, boom);
  });

  it('fails the prerender of its path', async () => {
    const run = (paths: string[]) =>
      prerender({
        mounts: {
          '/app': {
            routes,
            strategy: 'simulate',
            setup: guard(throws),
            config: { strict: false },
          },
        },
        simulate: runtime,
        outDir: 'dist',
        paths,
        notFound: false,
        render: () => '<p>page</p>',
        write: () => Promise.resolve(),
      });

    await assert.rejects(run(['/app/page']), isBoom);
    assert.equal((await run(['/app/open'])).pages.length, 1);
  });
});
