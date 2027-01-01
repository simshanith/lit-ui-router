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
import { createRuntimeServerRouter } from './router-kind.ts';

// A setup hook that throws: simulate-router rejects the request with its error, where core's simulate answers the shell.

declare module '../src/index.ts' {
  interface Locals {
    failure?: Error;
  }
}

const core: SimulateLoader = () => import('../src/strategies-simulate.ts');

const runtime: SimulateLoader = () =>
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
const go = ({ router }: SimulateTransition, name: string) => {
  // SAFETY: both routers' state service has go().
  const { stateService } = router as SimulateRouter & {
    readonly stateService: { go(name: string): Promise<object> };
  };

  return stateService.go(name);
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

describe('a criterion of an onSuccess hook that throws', () => {
  const setup: Setup = ({ transitionService }) =>
    transitionService.onSuccess(
      { to: (state) => state?.name === 'page' && throws() },
      () => undefined,
    );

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

  it('answers the shell on core', () =>
    collecting(async () => {
      assert.deepEqual(await serve(core, setup).resolve('/app/page'), SHELL);
    }));

  it('rejects the request with its error on the runtime', () =>
    collecting(() =>
      assert.rejects(serve(runtime, setup).resolve('/app/page'), isBoom),
    ));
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
      message:
        "createSimulateStrategy: mount '/app' has a hook that threw: undefined",
    },
  },
  {
    hook: 'throws a value that is no Error',
    setup: () => guard(rejectsWith('401')),
    onCore: SHELL,
    error: {
      message:
        "createSimulateStrategy: mount '/app' has a hook that threw: 401",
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

  it('attaches no cause for a rejection with nothing', async () => {
    await assert.rejects(
      serve(runtime, guard(rejectsWith())).resolve('/app/page'),
      (error: Error) => !('cause' in error),
    );
  });

  it('rejects for the rejection of a navigation that failed', async () => {
    const failed = Rejection.errored(boom);

    await assert.rejects(
      serve(runtime, guard(rejectsWith(failed))).resolve('/app/page'),
      { cause: failed },
    );
  });
});

// The pooled router's registry, past setup's narrow type.
const registering =
  (state: {
    name: string;
    url: string;
    redirectTo?: () => never;
    onEnter?: () => never;
  }): Setup =>
  (router) => {
    // SAFETY: setup gets the whole pooled router.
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

describe('requests to one mount at once', () => {
  it('reject only where their own hook throws', async () => {
    const router = serve(
      runtime,
      ({ transitionService }) =>
        transitionService.onStart({}, async (transition) => {
          const failure = locals(transition)?.failure;
          await delay(5);

          if (failure) throw failure;
        }),
      { prewarm: 2 },
    );

    const [first, second] = [new Error('first'), new Error('second')];

    const ask = (failure?: Error) =>
      router.resolve('/app/page', { locals: () => ({ failure }) });

    // Twice, so the second round meets the routers the first one pooled.
    for (let round = 0; round < 2; round++)
      assert.deepEqual(
        await Promise.allSettled([ask(first), ask(), ask(second), ask()]),
        [
          { status: 'rejected', reason: first },
          { status: 'fulfilled', value: SHELL },
          { status: 'rejected', reason: second },
          { status: 'fulfilled', value: SHELL },
        ],
      );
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
