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

// Yields to a fresh non-timer task so setTimeout(..., 0) is not clamped to 4 ms by earlier nested timers.
function freshTask(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(0);
  });
}

// The browser drops an overtaken rollback traversal, as Firefox does (#2741). Ported from ui-router-navigation-location-plugin's dropped rollback specs.
describe.skipIf(!hasNavigationAPI)(
  'navigationLocationPlugin rollback, dropped',
  () => {
    const { probe, router, readUrl, at, rejectPush } = useRollbackProbe();

    it('a replace during the rollback traversal wins over it, and a back after it is not bounced', async () => {
      const traverseTo = window.navigation.traverseTo;
      probe().started.length = 0;

      // Every engine lands or aborts a traversal overtaken by a replace, so the replace wins without the watchdog.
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

    // Both replace and a later-task push before navigate must survive a busy main thread in engines that land late.
    for (const replace of [true, false]) {
      it(`a late-landing rollback after a ${replace ? 'replace' : 'later-task push'} still bounces back when the main thread was busy`, async () => {
        const traverseTo = window.navigation.traverseTo;
        await at('b');
        probe().lockedFrom.add('b');
        probe().guardDelay = 0;
        probe().started.length = 0;

        const overtake = () => {
          probe().lockedFrom.clear();
          router().urlService!.url('/probe/c', replace);
          // Holds the main thread past the 500 ms watchdog so a falsely armed or premature one would expire before the landing.
          const end = performance.now() + 550;

          while (performance.now() < end) continue;
        };

        window.navigation.traverseTo = function (key, options) {
          window.navigation.traverseTo = traverseTo;

          if (!replace) setTimeout(overtake, 0);

          const result = traverseTo.call(this, key, options);

          if (replace) overtake();

          return result;
        };

        try {
          if (!replace) await freshTask();
          router().urlService!.url('/probe/locked', false);
          await vi.waitFor(
            () => expect(probe().started).toEqual(['locked', 'c']),
            { timeout: 2000 },
          );
          await settle(probe());
        } finally {
          window.navigation.traverseTo = traverseTo;
        }

        await vi.waitFor(async () => {
          expect(router().globals.current.name).toBe('c');
          expect(await readUrl()).toBe('/probe/c');
          expect(window.location.pathname).toBe('/probe/c');
          expect(trail(probe())).toEqual(
            replace
              ? ['/', '/probe/a', '/probe/b', '*/probe/c']
              : ['/', '/probe/a', '/probe/b', '/probe/locked', '*/probe/c'],
          );
        });
      });
    }

    it('a second rejected push during the rollback traversal puts back the URL it left', async () => {
      const traverseTo = window.navigation.traverseTo;
      // Flushing the watchdog stands in for waiting it out in Firefox.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      probe().guardDelay = 0;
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
        vi.runOnlyPendingTimers();
        await settle(probe());
      } finally {
        window.navigation.traverseTo = traverseTo;
        vi.useRealTimers();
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

    it('a rejected push from a later 0 ms timer before navigate restores the URL and leaves no attempt stuck', async () => {
      const traverseTo = window.navigation.traverseTo;
      probe().guardDelay = 0;
      probe().lockedFrom.add('a');
      probe().started.length = 0;

      // Queued after traverseTo so any 0 ms clear timer runs first; in Firefox this still beats the traversal's navigate event.
      window.navigation.traverseTo = function (key, options) {
        window.navigation.traverseTo = traverseTo;
        const result = traverseTo.call(this, key, options);
        setTimeout(() => router().urlService!.url('/probe/c', false), 0);

        return result;
      };

      try {
        await freshTask();
        router().urlService!.url('/probe/b', false);
        await vi.waitFor(() => expect(probe().started).toEqual(['b', 'c']));
        await settle(probe());
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      await vi.waitFor(
        async () => {
          expect(router().globals.current.name).toBe('a');
          expect(await readUrl()).toBe('/probe/a');
          expect(window.location.pathname).toBe('/probe/a');
        },
        { timeout: 2000 },
      );

      // A follow-up rejection and accepted transition prove no attempt stays stuck in flight or pending.
      probe().started.length = 0;
      await rejectPush('/probe/locked');

      await vi.waitFor(async () => {
        expect(router().globals.current.name).toBe('a');
        expect(await readUrl()).toBe('/probe/a');
        expect(window.location.pathname).toBe('/probe/a');
      });

      probe().lockedFrom.clear();
      await at('b');

      expect(router().globals.current.name).toBe('b');
      expect(await readUrl()).toBe('/probe/b');
      expect(window.location.pathname).toBe('/probe/b');
    });

    it('a push after the attempt’s navigate event does not arm the watchdog', async () => {
      const traverseTo = window.navigation.traverseTo;
      const never = new Promise<NavigationHistoryEntry>(() => undefined);
      const aKey = window.navigation.currentEntry!.key;
      let pushed = false;
      let timersAfterPush = -1;
      let realFinished: Promise<unknown> | undefined;
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      probe().guardDelay = 0;
      probe().lockedFrom.add('a');
      probe().started.length = 0;

      // Fires the real navigate event so the service clears fresh, while keeping the attempt unsettled in flight.
      window.navigation.traverseTo = function (key, options) {
        window.navigation.traverseTo = traverseTo;
        const real = Navigation.prototype.traverseTo.call(this, key, options);
        void real.committed?.catch(() => undefined);
        realFinished = real.finished?.catch(() => undefined);

        return { committed: never, finished: never };
      };

      const onNavigate = (event: NavigateEvent) => {
        if (pushed || event.navigationType !== 'traverse') return;

        pushed = true;
        probe().lockedFrom.clear();
        router().urlService!.url('/probe/c', false);
        timersAfterPush = vi.getTimerCount();
      };

      window.navigation.addEventListener('navigate', onNavigate);

      try {
        router().urlService!.url('/probe/b', false);
        await vi.waitFor(() => expect(pushed).toBe(true));
        expect(timersAfterPush).toBe(0);
        await realFinished;
        await settle(probe());

        // Past the 500 ms watchdog, the entry is still not marked dead.
        vi.advanceTimersByTime(1000);

        if (window.navigation.currentEntry?.key !== aKey) {
          await Navigation.prototype.traverseTo
            .call(window.navigation, aKey)
            .finished?.catch(() => undefined);
        }

        await vi.waitFor(() => expect(router().globals.current.name).toBe('a'));
        await settle(probe());

        probe().lockedFrom.add('a');
        probe().traversals.length = 0;
        await rejectPush('/probe/locked');

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('a');
          expect(trail(probe())).toEqual(['/', '*/probe/a', '/probe/locked']);
        });
        expect(traversalUrls(probe())).toEqual(['/probe/a']);
      } finally {
        window.navigation.removeEventListener('navigate', onNavigate);
        window.navigation.traverseTo = traverseTo;
        vi.useRealTimers();
      }
    });

    it('a push before the attempt’s navigate event arms the watchdog even from a later task', async () => {
      const traverseTo = window.navigation.traverseTo;
      const never = new Promise<NavigationHistoryEntry>(() => undefined);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      probe().guardDelay = 0;
      probe().lockedFrom.add('a');
      probe().started.length = 0;

      // Never fires the traversal's navigate event, modelling a push arriving before it in a later task.
      window.navigation.traverseTo = () => {
        window.navigation.traverseTo = traverseTo;

        return { committed: never, finished: never };
      };

      try {
        router().urlService!.url('/probe/b', false);
        await vi.waitFor(() => expect(probe().started).toEqual(['b']));
        await vi.waitFor(() => expect(probe().running.size).toBe(0));

        // Advances past a 0 ms timer and yields a real macrotask before the overtaking push arrives.
        vi.advanceTimersByTime(0);
        await freshTask();

        probe().lockedFrom.clear();
        router().urlService!.url('/probe/c', false);
        await vi.waitFor(() => expect(router().globals.current.name).toBe('c'));
        await settle(probe());

        // Past the 500 ms watchdog, it marks the entry dead so the next rollback falls back to replace.
        vi.advanceTimersByTime(1000);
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
