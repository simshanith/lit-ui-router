import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createServerRouter } from '../src/index.ts';
import type {
  RouteDeclaration,
  SimulateLoader,
  SimulateRouter,
  SimulateState,
  SimulateStateDeclaration,
  SimulateTransition,
} from '../src/index.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-router.ts';
import { createRuntimeServerRouter } from './router-kind.ts';

// Which forms of a guard run on each router: the README's simulate-router table.

interface Guarded {
  readonly requiresAuth?: boolean;
}

// What a JavaScript guard, or one shared with a core client, can reach past the types setup promises.
interface CoreState extends SimulateState, Guarded {
  readonly self: SimulateStateDeclaration & Guarded;
  readonly root?: () => CoreState;
}

interface CoreTransition extends SimulateTransition {
  $to(): CoreState;
  to(): SimulateStateDeclaration & Guarded;
}

const core: SimulateLoader = () => import('../src/strategies-simulate.ts');

const runtime: SimulateLoader = () =>
  Promise.resolve({
    simulateStrategy: createSimulateStrategy(createRuntimeServerRouter),
  });

const guarded = { name: 'p', url: '/p', requiresAuth: true };

const routes: RouteDeclaration[] = [
  { name: 'home', url: '' },
  { name: 'login', url: '/login' },
  { ...guarded, data: { requiresAuth: true } },
];

const verdict = (
  simulate: SimulateLoader,
  setup: (router: SimulateRouter) => void,
) =>
  createServerRouter({
    mounts: { '/app': { routes, strategy: 'simulate', setup } },
    simulate,
  }).resolve('/app/p');

const LOGIN = {
  kind: 'redirect',
  mount: '/app',
  location: '/app/login',
  status: 302,
};

const SHELL = { kind: 'shell', mount: '/app' };

const byState =
  (reads: (state: CoreState) => boolean) =>
  ({ transitionService, stateService }: SimulateRouter): void => {
    transitionService.onBefore(
      // Login is let through, as `root` is on every core state.
      { to: (state?: CoreState) => state?.name !== 'login' && reads(state!) },
      () => stateService.target('login'),
    );
  };

const byTransition =
  (reads: (transition: CoreTransition) => boolean) =>
  ({ transitionService, stateService }: SimulateRouter): void => {
    transitionService.onBefore({}, (transition: CoreTransition) =>
      reads(transition) ? stateService.target('login') : undefined,
    );
  };

const guards: {
  reads: string;
  setup: (router: SimulateRouter) => void;
  onRuntime: typeof LOGIN | typeof SHELL;
}[] = [
  {
    reads: 'state.requiresAuth',
    setup: byState((state) => Boolean(state.requiresAuth)),
    onRuntime: SHELL,
  },
  {
    reads: 'transition.$to().requiresAuth',
    setup: byTransition((transition) => Boolean(transition.$to().requiresAuth)),
    onRuntime: SHELL,
  },
  {
    reads: 'state.root',
    setup: byState((state) => Boolean(state.root)),
    onRuntime: SHELL,
  },
  {
    reads: 'state.root()',
    setup: byState((state) => Boolean(state.root!())),
    onRuntime: SHELL,
  },
  {
    reads: 'state.self.requiresAuth',
    setup: byState((state) => Boolean(state.self.requiresAuth)),
    onRuntime: LOGIN,
  },
  {
    reads: 'state.data.requiresAuth',
    setup: byState((state) =>
      // SAFETY: the one guarded row sets requiresAuth as a boolean
      Boolean((state.data as Guarded | undefined)?.requiresAuth),
    ),
    onRuntime: LOGIN,
  },
  {
    reads: 'transition.to().requiresAuth',
    setup: byTransition((transition) => Boolean(transition.to().requiresAuth)),
    onRuntime: LOGIN,
  },
];

describe('a guard on a simulate mount, by what it reads', () => {
  for (const { reads, setup, onRuntime } of guards)
    it(`${reads}: redirects on core, ${onRuntime === LOGIN ? 'and' : 'but answers the plain shell'} on ui-router-runtime`, async () => {
      assert.deepEqual(await verdict(core, setup), LOGIN);
      assert.deepEqual(await verdict(runtime, setup), onRuntime);
    });
});
