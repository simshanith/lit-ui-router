import {
  UIRouter as CoreRouter,
  type Transition as CoreTransition,
} from '@uirouter/core';
import { UIRouter, type Transition } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { createServerRouter, type ServerRouter } from 'ui-router-server';
import {
  installServerLocation,
  type ServerLocationRouter,
} from 'ui-router-server/location';
import {
  dehydrate,
  redirectedTo,
  resetRouter,
  settle,
  type DehydrateResult,
  type SettledRedirect,
  type SsrRouter,
  type SsrTransition,
} from 'ui-router-server/ssr';
import { seed, type SeedOptions } from 'ui-router-server/ssr/client';
import {
  createSimulateStrategy,
  type SimulateRouter,
  type SimulateStrategy,
} from 'ui-router-server/strategies/simulate-router';

// The simulate strategy on the caller's routers: the runtime's, or core's.
const createRouter = (): UIRouter => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin, { html5Mode: true });
  router.plugin(urlRulesPlugin);

  return router;
};

export const setupRouter: SimulateRouter = createRouter();

export const onCore: SimulateStrategy = createSimulateStrategy(
  () => new CoreRouter(),
);

export const server: ServerRouter = createServerRouter({
  mounts: {
    '/': { routes: [{ name: 'home', url: '' }], strategy: 'simulate' },
  },
  simulate: () =>
    Promise.resolve({ simulateStrategy: createSimulateStrategy(createRouter) }),
});

// installServerLocation returns either router at the type it went in as.
export const located: UIRouter = installServerLocation(createRouter(), {
  url: '/contacts',
});

export const locatedRouter: ServerLocationRouter = located;

// The ssr entries take either router, and hand back its own transition type.
export async function drawnOnRuntime(router: UIRouter): Promise<{
  transition: Transition;
  drawn: DehydrateResult;
  redirect: SettledRedirect | undefined;
}> {
  resetRouter(router);
  const transition = await settle(router, '/contacts', { timeout: 5_000 });

  return {
    transition,
    drawn: dehydrate(transition),
    redirect: redirectedTo(router, transition),
  };
}

export async function drawnOnCore(router: CoreRouter): Promise<{
  transition: CoreTransition;
  drawn: DehydrateResult;
  redirect: SettledRedirect | undefined;
}> {
  resetRouter(router);
  const transition = await settle(router, '/contacts');

  return {
    transition,
    drawn: dehydrate(transition),
    redirect: redirectedTo(router, transition),
  };
}

const onRuntimeSeed: SeedOptions<Transition> = {
  onSeed: (transition) => void transition.treeChanges('entering'),
};

const onCoreSeed: SeedOptions<CoreTransition> = {
  onSeed: (transition) => void transition.entering(),
};

export function seedEither(
  runtime: UIRouter,
  core: CoreRouter,
  { payload }: DehydrateResult,
): (() => void)[] {
  return [
    seed(runtime, payload, onRuntimeSeed),
    seed(core, payload, onCoreSeed),
    seed(runtime, payload, {
      onSeed: (transition) => void transition.treeChanges('entering'),
    }),
  ];
}

export const ssrRouters: SsrRouter[] = [createRouter(), new CoreRouter()];

export type SsrTransitions = [
  Transition extends SsrTransition ? true : never,
  CoreTransition extends SsrTransition ? true : never,
];

export const ssrTransitions: SsrTransitions = [true, true];
