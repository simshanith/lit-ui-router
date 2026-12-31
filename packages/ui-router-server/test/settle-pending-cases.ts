import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type {
  StateDeclaration,
  UIRouter,
  UIRouterPlugin,
} from '@uirouter/core';

import { settle } from '../src/ssr.ts';

// `settle` while a transition that enters and exits nothing is in flight. A test file per router, so the runtime's root-entry one never loads ./compat.

/** A router with a server location and no states, typed as core's: the cases call only members both routers have. */
export type RouterFactory = () => UIRouter;

// Typed here: the plugin's own typings augment core's inner module, which hides this package's `StateDeclaration` fields from the whole test program.
/** `@uirouter/sticky-states`'s plugin. */
export type StickyPlugin = new (router: UIRouter) => UIRouterPlugin;

/** The published plugin's module, whose `@uirouter/core` import each test file resolves to its router. */
export const STICKY_STATES = import.meta
  .resolve('@uirouter/sticky-states/lib-esm/stickyStates.js');

/** Loads the published plugin. */
export const loadStickyPlugin = async (): Promise<StickyPlugin> => {
  // SAFETY: the url names the plugin's own module.
  const plugin = (await import(STICKY_STATES)) as {
    StickyStatesPlugin: StickyPlugin;
  };

  return plugin.StickyStatesPlugin;
};

const sticky = (name: string): StateDeclaration & { sticky: boolean } => ({
  name,
  url: `/${name}`,
  sticky: true,
});

// Leaves the router on `a`, where a transition to `b` enters and exits nothing, nor does one back.
type OnSwap = () => Promise<UIRouter>;

const withStates = (createRouter: RouterFactory): UIRouter => {
  const router = createRouter();
  router.stateService.defaultErrorHandler(() => {});
  router.stateRegistry.register(sticky('a'));
  router.stateRegistry.register(sticky('b'));
  router.urlService.rules.when('/a-alias', () =>
    router.stateService.target('a'),
  );

  return router;
};

const hookSwap =
  (createRouter: RouterFactory): OnSwap =>
  async () => {
    const router = withStates(createRouter);
    await settle(router, '/a');
    router.transitionService.onCreate({}, (transition) => {
      Object.assign(transition.treeChanges(), { entering: [], exiting: [] });
    });

    return router;
  };

const stickySwap =
  (createRouter: RouterFactory, plugin: StickyPlugin): OnSwap =>
  async () => {
    const router = withStates(createRouter);
    router.plugin(plugin);

    // Each state enters once before the plugin keeps it.
    for (const path of ['/a', '/b', '/a']) await settle(router, path);

    return router;
  };

// Holds the transition to `b` once it is in flight; the release takes the hook's result.
const holdB = (router: UIRouter): ((result?: false) => void) => {
  let release!: (result?: false) => void;

  const held = new Promise<false | undefined>((resolve) => {
    release = resolve;
  });

  router.transitionService.onStart({ to: 'b' }, () => held);

  return release;
};

const runSwapCases = (onSwap: OnSwap): void => {
  void it('lands two calls at once on the one transition to the new state', async () => {
    const router = await onSwap();
    const release = holdB(router);
    const calls = [settle(router, '/b'), settle(router, '/b')];

    const { entering, exiting } = router.globals.transition.treeChanges();
    assert.deepEqual([...entering, ...exiting], []);
    release();

    const landed = await Promise.all(calls);
    assert.deepEqual(
      landed.map((transition) => transition.to().name),
      ['b', 'b'],
    );
    assert.equal(landed[1], landed[0]);
    assert.equal(router.globals.current.name, 'b');
  });

  void it('lands a call during the app’s own go() on that transition', async () => {
    const router = await onSwap();
    const release = holdB(router);
    const going = router.stateService.go('b');
    const call = settle(router, '/b');
    release();

    const [transition] = await Promise.all([call, going]);
    assert.equal(transition.to().name, 'b');
    assert.equal(transition, going.transition);
  });

  void it('rejects both calls when the transition in flight is aborted', async () => {
    const router = await onSwap();
    const release = holdB(router);
    const calls = [settle(router, '/b'), settle(router, '/b')];
    release(false);

    const settled = await Promise.allSettled(calls);
    assert.deepEqual(
      settled.map(({ status }) => status),
      ['rejected', 'rejected'],
    );
    assert.equal(router.globals.current.name, 'a');
  });

  void it('answers each call after a swap with the state its path names', async () => {
    const router = await onSwap();

    const [swapped] = await Promise.all([
      settle(router, '/b'),
      settle(router, '/b'),
    ]);

    assert.equal(await settle(router, '/b'), swapped);

    for (const path of ['/a', '/a', '/b', '/b', '/a']) {
      const pair = await Promise.all([
        settle(router, path),
        settle(router, path),
      ]);

      assert.deepEqual(
        pair.map((transition) => transition.to().url),
        [path, path],
      );
      assert.equal(router.globals.current.url, path);
    }
  });

  void it('lands on the current state when a rule leads back there, in flight or not', async () => {
    const router = await onSwap();
    const current = router.globals.successfulTransitions.peekTail();
    assert.equal(await settle(router, '/a'), current);
    assert.equal(await settle(router, '/a-alias'), current);

    const release = holdB(router);
    const swap = assert.rejects(settle(router, '/b'));
    assert.equal(await settle(router, '/a-alias'), current);
    release();
    await swap;
    assert.equal(router.globals.current.name, 'a');
  });
};

/** Runs the cases with a hook that empties the paths and, given the plugin, with the plugin. */
export const runSettlePendingCases = (
  router: string,
  createRouter: RouterFactory,
  plugin?: StickyPlugin,
): void => {
  void describe(`settle on ${router}, a hook emptying the entered and exited paths`, () => {
    runSwapCases(hookSwap(createRouter));
  });

  if (plugin)
    void describe(`settle on ${router}, @uirouter/sticky-states swapping two sticky states`, () => {
      runSwapCases(stickySwap(createRouter, plugin));
    });
};
