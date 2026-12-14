import { describe, expect, it, vi } from 'vitest';
import { server } from 'vitest/browser';

import {
  hasNavigationAPI,
  pause,
  settle,
  trail,
  traversalUrls,
  useRollbackProbe,
} from './rollback-harness.ts';

// Past the service's 500 ms watchdog.
const WATCHDOG_WAIT = 600;

// The browser drops an overtaken rollback traversal, as Firefox does (#2741). Ported from ui-router-navigation-location-plugin's dropped rollback specs.
describe.skipIf(!hasNavigationAPI)(
  'navigationLocationPlugin rollback, dropped',
  () => {
    const { probe, router, readUrl, at, rejectPush } = useRollbackProbe();

    it('a replace during the rollback traversal wins over it, and a back after it is not bounced', async () => {
      const traverseTo = window.navigation.traverseTo;
      probe().started.length = 0;

      // Whether the browser cancels the traversal or lands it late, the replace wins.
      window.navigation.traverseTo = function (key, options) {
        window.navigation.traverseTo = traverseTo;
        const result = traverseTo.call(this, key, options);
        router().urlService!.url('/probe/c', true);

        return result;
      };

      try {
        router().urlService!.url('/probe/locked', false);
        await vi.waitFor(() =>
          expect(probe().started).toEqual(['locked', 'c']),
        );
        await settle(probe());
        window.navigation.traverseTo = traverseTo;

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('c');
          expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/c']);
        });

        // Firefox drops the traversal and bounces a back that comes before the watchdog; a fake clock can fire it before a busy Firefox has run the traversal.
        await pause(WATCHDOG_WAIT);
        history.back();
        await vi.waitFor(() => expect(router().globals.current.name).toBe('a'));
        await settle(probe());

        await vi.waitFor(() =>
          expect(trail(probe())).toEqual(['/', '*/probe/a', '/probe/c']),
        );
      } finally {
        window.navigation.traverseTo = traverseTo;
      }
    });

    it('a second rejected push during the rollback traversal puts back the URL it left', async () => {
      const traverseTo = window.navigation.traverseTo;
      probe().lockedFrom.add('a');
      probe().started.length = 0;

      window.navigation.traverseTo = function (key, options) {
        window.navigation.traverseTo = traverseTo;
        const result = traverseTo.call(this, key, options);
        router().urlService!.url('/probe/c', false);

        return result;
      };

      try {
        router().urlService!.url('/probe/b', false);
        await vi.waitFor(() => expect(probe().started).toEqual(['b', 'c']));
        await settle(probe());
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('a');
        expect(window.location.pathname).toBe('/probe/a');
        // Firefox drops the overtaken traversal, so the url service's replace puts the URL back.
        expect(trail(probe())).toEqual(
          server.browser === 'firefox'
            ? ['/', '/probe/a', '/probe/b', '*/probe/a']
            : ['/', '*/probe/a', '/probe/b', '/probe/c'],
        );
      });
      expect(await readUrl()).toBe('/probe/a');
    });

    it('a rollback traversal the browser drops falls back to the replace', async () => {
      const traverseTo = window.navigation.traverseTo;
      const never = new Promise<NavigationHistoryEntry>(() => undefined);
      let calls = 0;
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      probe().guardDelay = 0;
      probe().lockedFrom.add('a');
      probe().started.length = 0;

      // Stands in for Firefox: the push overtakes the traversal, which never lands, and asking again returns its promises.
      window.navigation.traverseTo = () => {
        if (!calls++) router().urlService!.url('/probe/c', false);

        return { committed: never, finished: never };
      };

      try {
        router().urlService!.url('/probe/b', false);
        await vi.waitFor(() => expect(probe().started).toEqual(['b', 'c']));
        await vi.waitFor(() => expect(probe().running.size).toBe(0));
        expect(calls).toBe(2);
        expect(window.location.pathname).toBe('/probe/c');

        vi.runOnlyPendingTimers();
        await settle(probe());

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('a');
          expect(trail(probe())).toEqual([
            '/',
            '/probe/a',
            '/probe/b',
            '*/probe/a',
          ]);
        });
      } finally {
        window.navigation.traverseTo = traverseTo;
        vi.useRealTimers();
      }

      expect(await readUrl()).toBe('/probe/a');
    });

    it('a dropped rollback traversal a newer navigation took over leaves it alone, and rollbacks to its entry use the replace', async () => {
      const traverseTo = window.navigation.traverseTo;
      const never = new Promise<NavigationHistoryEntry>(() => undefined);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      probe().guardDelay = 0;
      probe().lockedFrom.add('a');
      probe().started.length = 0;

      // Stands in for Firefox: an accepted push overtakes the traversal, which never lands.
      window.navigation.traverseTo = () => {
        window.navigation.traverseTo = traverseTo;
        probe().lockedFrom.clear();
        router().urlService!.url('/probe/c', false);

        return { committed: never, finished: never };
      };

      try {
        router().urlService!.url('/probe/b', false);
        await vi.waitFor(() => expect(router().globals.current.name).toBe('c'));
        await settle(probe());

        vi.runOnlyPendingTimers();
        await settle(probe());

        expect(router().globals.current.name).toBe('c');
        expect(trail(probe())).toEqual([
          '/',
          '/probe/a',
          '/probe/b',
          '*/probe/c',
        ]);

        history.go(-2);
        await vi.waitFor(() => expect(router().globals.current.name).toBe('a'));
        await settle(probe());
        probe().lockedFrom.add('a');
        probe().traversals.length = 0;

        await rejectPush('/probe/locked');

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('a');
          expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/a']);
        });
        expect(probe().traversals).toEqual([]);
      } finally {
        window.navigation.traverseTo = traverseTo;
        vi.useRealTimers();
      }
    });

    it('a back to the entry of a rollback traversal the browser dropped is not bounced', async () => {
      const traverseTo = window.navigation.traverseTo;
      probe().guardDelay = 0;

      try {
        await at('b');
        probe().lockedFrom.add('b');
        probe().started.length = 0;

        window.navigation.traverseTo = function (key, options) {
          window.navigation.traverseTo = traverseTo;
          const result = traverseTo.call(this, key, options);
          probe().lockedFrom.clear();
          router().urlService!.url('/probe/c', false);

          return result;
        };

        router().urlService!.url('/probe/locked', false);
        await vi.waitFor(() =>
          expect(probe().started).toEqual(['locked', 'c']),
        );
        await settle(probe());
        window.navigation.traverseTo = traverseTo;

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('c');
          expect(trail(probe()).at(-1)).toBe('*/probe/c');
        });

        await pause(WATCHDOG_WAIT);
        history.go(-2);
        await vi.waitFor(() => expect(router().globals.current.name).toBe('b'));
        await settle(probe());

        await vi.waitFor(() =>
          expect(trail(probe())).toEqual([
            '/',
            '/probe/a',
            '*/probe/b',
            '/probe/locked',
            '/probe/c',
          ]),
        );

        // Firefox settles the dropped traversal on that landing, so rollbacks to the entry traverse again.
        probe().lockedFrom.add('b');
        probe().traversals.length = 0;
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
        expect(traversalUrls(probe())).toEqual(['/probe/b']);
      } finally {
        window.navigation.traverseTo = traverseTo;
      }
    });
  },
);
