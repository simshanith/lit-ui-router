import { describe, expect, it, vi } from 'vitest';
import { server } from 'vitest/browser';

import {
  hasNavigationAPI,
  pathOf,
  pause,
  settle,
  trail,
  useRollbackProbe,
} from './rollback-harness.ts';

// The rollback traversal races against real Navigation API commits; a fake can't reproduce Chromium's ordering.

describe.skipIf(!hasNavigationAPI)('navigationLocationPlugin rollback', () => {
  const { probe, router, readUrl, at, rejectPush } = useRollbackProbe();

  it('a rejected back keeps the entry it landed on', async () => {
    await at('b');
    probe().lockedFrom.add('b');

    history.back();
    await vi.waitFor(() => expect(probe().started).toContain('a'));
    await settle(probe());

    await vi.waitFor(() => {
      expect(probe().router.globals.current.name).toBe('b');
      expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/b']);
    });
  });

  it('a rejected push returns to the current entry when an earlier entry has the same URL', async () => {
    await at('b');
    const firstKey = window.navigation.currentEntry?.key;
    history.pushState(null, '', '/probe/b');
    probe().lockedFrom.add('b');

    await rejectPush('/probe/locked');

    await vi.waitFor(() => {
      expect(router().globals.current.name).toBe('b');
      expect(trail(probe())).toEqual([
        '/',
        '/probe/a',
        '/probe/b',
        '*/probe/b',
        '/probe/locked',
      ]);
    });

    // Moving back to the earlier entry with the same URL also updates the rollback target.
    history.back();
    await vi.waitFor(() =>
      expect(window.navigation.currentEntry?.key).toBe(firstKey),
    );
    probe().started.length = 0;

    await rejectPush('/probe/locked');

    await vi.waitFor(() => {
      expect(router().globals.current.name).toBe('b');
      expect(trail(probe())).toEqual([
        '/',
        '/probe/a',
        '*/probe/b',
        '/probe/locked',
      ]);
    });
  });

  it('a go() started with the rollback traversal of a rejected push ends on its target', async () => {
    probe().guardDelay = 0;

    probe().afterTraverse = () => {
      probe().afterTraverse = undefined;
      void probe().router.stateService.go('c');
    };

    probe().router.urlService!.url('/probe/locked', false);
    await vi.waitFor(() => expect(probe().started).toEqual(['locked', 'c']));
    await settle(probe());

    await vi.waitFor(() => {
      expect(probe().router.globals.current.name).toBe('c');
      expect(trail(probe()).at(-1)).toBe('*/probe/c');
      expect(pathOf(window.location.href)).toBe('/probe/c');
    });
  });

  it('a go() to the rejected url’s own state, started with the rollback traversal, keeps that url', async () => {
    probe().guardDelay = 0;
    probe().lockedFrom.add('a');

    probe().afterTraverse = () => {
      probe().afterTraverse = undefined;
      probe().lockedFrom.clear();
      void router().stateService.go('b');
    };

    router().urlService!.url('/probe/b', false);
    await vi.waitFor(() => expect(probe().started).toEqual(['b', 'b']));
    await settle(probe());

    await vi.waitFor(() => {
      expect(router().globals.current.name).toBe('b');
      expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/b']);
    });
    expect(await readUrl()).toBe('/probe/b');
  });

  it('a URL-less state opened during a rollback traversal the browser refuses survives the put-back', async () => {
    const traverseTo = window.navigation.traverseTo;
    const failure = new DOMException('refused', 'InvalidStateError');
    const reported: unknown[] = [];
    let refuse!: (error: Error) => void;
    const refused = new Promise<never>((_, reject) => (refuse = reject));
    probe().guardDelay = 0;
    router().stateService.defaultErrorHandler((error) => reported.push(error));

    window.navigation.traverseTo = () => {
      window.navigation.traverseTo = traverseTo;

      return { committed: refused, finished: refused };
    };

    try {
      await rejectPush('/probe/locked');
    } finally {
      window.navigation.traverseTo = traverseTo;
    }

    await at('overlay');
    refuse(failure);
    await vi.waitFor(() => expect(reported).toEqual([failure]));
    await settle(probe());
    await pause(100);
    await settle(probe());

    expect(router().globals.current.name).toBe('overlay');
    expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/a']);
    expect(await readUrl()).toBe('/probe/a');
  });

  it('a URL-less state an onError hook opens during the rollback traversal keeps the entry it returned to', async () => {
    const router = probe().router;
    await at('b');
    probe().lockedFrom.add('b');
    probe().guardDelay = 0;
    probe().started.length = 0;

    const stop = router.transitionService.onError({ to: 'a' }, () => {
      stop();
      probe().lockedFrom.clear();
      void router.stateService.go('overlay');
    });

    history.back();
    await vi.waitFor(() => expect(probe().started).toEqual(['a', 'overlay']));
    await settle(probe());

    await vi.waitFor(() => {
      expect(router.globals.current.name).toBe('overlay');
      expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/b']);
    });

    await router.stateService.go('overlay');
    await settle(probe());
    await pause(200);
    await settle(probe());
    expect(router.globals.current.name).toBe('overlay');
    expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/b']);
  });

  // WebKit runs the second go(-1) from the entry the first left, so it never reaches the queued traversal.
  it.skipIf(server.browser === 'webkit')(
    'a second rejected back while the rollback is queued still ends on the entry it left',
    async () => {
      await at('b');
      await at('c');
      probe().lockedFrom.add('c');
      probe().guardDelay = 0;
      probe().started.length = 0;

      history.go(-1);
      history.go(-1);
      await vi.waitFor(() => expect(probe().started).toEqual(['b', 'a']));
      await settle(probe());

      await vi.waitFor(() => {
        expect(probe().router.globals.current.name).toBe('c');
        expect(trail(probe())).toEqual([
          '/',
          '/probe/a',
          '/probe/b',
          '*/probe/c',
        ]);
      });
    },
  );
});
