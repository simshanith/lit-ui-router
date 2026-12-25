import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { goAfterAbortPlugin } from '../../src/go-after-abort.ts';
import { navigationPrecommit } from '../../src/location-navigation-precommit.ts';
import { navigationLocationPlugin } from '../../src/location-navigation.ts';
import { UIRouter } from '../../src/router.ts';
import { urlRulesPlugin } from '../../src/url-rules.ts';
import {
  hasNavigationAPI,
  settle,
  trail,
  traversalUrls,
  useRollbackProbe,
} from './rollback-harness.ts';

// goAfterAbortPlugin where the url started the aborted transition: its rollback, or its precommit handler, against the browser's own Navigation API.

/** Holds the first `onEnter` of `b` until released. */
const holdFirst = (router: UIRouter) => {
  let release!: () => void;
  const hold = new Promise<void>((resolve) => (release = resolve));

  router.transitionService.onEnter({ entering: 'b' }, () => hold, {
    invokeLimit: 1,
  });

  return release;
};

const inFlight = (router: UIRouter, name: string) =>
  vi.waitFor(() => {
    const { transition } = router.globals;
    expect(transition?.to().name).toBe(name);

    return transition!;
  });

describe.skipIf(!hasNavigationAPI)(
  'goAfterAbortPlugin on the navigation location',
  () => {
    const { probe, router } = useRollbackProbe();

    beforeEach(() => {
      router().plugin(goAfterAbortPlugin);
      probe().guardDelay = 0;
    });

    it('keeps the entry the url navigation committed, without a rollback', async () => {
      const release = holdFirst(router());
      router().urlService!.url('/probe/b', false);
      const aborted = await inFlight(router(), 'b');
      aborted.abort();

      await router().stateService.go('b');
      release();
      await expect(aborted.promise).rejects.toMatchObject({
        message: expect.stringContaining('aborted'),
      });
      await settle(probe());

      expect(traversalUrls(probe())).toEqual([]);
      expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/b']);
      expect(router().globals.current.name).toBe('b');
    });

    it('rolls back an abort that settles while the new transition is in onBefore, then writes the url again', async () => {
      const release = holdFirst(router());
      router().urlService!.url('/probe/b', false);
      const aborted = await inFlight(router(), 'b');
      aborted.abort();

      let pass!: () => void;
      probe().gates.set('b', new Promise<void>((resolve) => (pass = resolve)));
      const going = router().stateService.go('b');
      release();
      await expect(aborted.promise).rejects.toBeDefined();
      await vi.waitFor(() => expect(window.location.pathname).toBe('/probe/a'));
      expect(traversalUrls(probe())).toEqual(['/probe/a']);

      pass();
      await going;
      await settle(probe());
      expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/b']);
      expect(router().globals.current.name).toBe('b');
    });
  },
);

describe.skipIf(
  !(hasNavigationAPI && 'NavigationPrecommitController' in window),
)('goAfterAbortPlugin with navigationPrecommit', () => {
  let router: UIRouter;
  const originalHref = window.location.href;

  beforeEach(async () => {
    router = new UIRouter();
    router.plugin(goAfterAbortPlugin);
    router.plugin(navigationLocationPlugin, {
      baseHref: '/',
      precommit: navigationPrecommit,
    });
    router.plugin(urlRulesPlugin);

    for (const name of ['a', 'b'])
      router.stateRegistry.register({ name, url: `/precommit/${name}` });

    router.urlService!.listen();
    await router.stateService.go('a');
  });

  afterEach(() => {
    router.dispose();
    history.replaceState(null, '', originalHref);
  });

  it('commits one entry when the go replaces an aborted, uncommitted navigation', async () => {
    const release = holdFirst(router);
    const { currentEntry } = window.navigation;
    const { committed, finished } = window.navigation.navigate('/precommit/b');

    const cancelled = expect(committed).rejects.toMatchObject({
      name: 'AbortError',
    });

    void finished?.catch(() => undefined);
    const aborted = await inFlight(router, 'b');
    expect(window.location.pathname).toBe('/precommit/a');
    aborted.abort();

    await router.stateService.go('b');
    release();
    await cancelled;
    await expect(aborted.promise).rejects.toBeDefined();
    await vi.waitFor(() => expect(window.navigation.transition).toBeNull());

    expect(window.location.pathname).toBe('/precommit/b');
    expect(window.navigation.currentEntry?.index).toBe(currentEntry!.index + 1);
    expect(router.globals.current.name).toBe('b');
  });
});
