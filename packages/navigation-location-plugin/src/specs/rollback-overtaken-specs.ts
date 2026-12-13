/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import { server } from 'vitest/browser';

import {
  type Variant,
  settle,
  trail,
  traversalUrls,
  useRollbackProbe,
} from './rollback-harness.js';

/** Registers the specs where a newer navigation overtakes a rollback traversal that still lands. Each describe gets a spec file of its own, to stay under the 50-entry session history cap and WebKit's limit of 100 `pushState` calls in 10 s. */
export function describeOvertakenRollback(variant: Variant): void {
  describe.skipIf(!('navigation' in window))(
    `${variant.name}, overtaken`,
    () => {
      const { probe, router, readUrl, reached, keyOf, at } =
        useRollbackProbe(variant);

      it('syncs to a late-landing rollback when the entry to bounce back to is gone', async () => {
        const { entries, traverseTo } = window.navigation;
        let superseded = false;
        probe().guardDelay = 0;

        window.navigation.traverseTo = function (key, options) {
          const result = traverseTo.call(this, key, options);
          superseded = true;
          router().urlService.url('/probe/c', false);
          window.navigation.entries = () => [];

          return result;
        };

        try {
          router().urlService.url('/probe/locked', false);
          await vi.waitFor(() => expect(superseded).toBe(true));
          await settle(probe());
        } finally {
          window.navigation.entries = entries;
          window.navigation.traverseTo = traverseTo;
        }

        // Whichever entry the browser ends on, the router follows its URL.
        await vi.waitFor(() =>
          expect(router().urlService.url()).toBe(
            `/probe/${router().globals.current.name}`,
          ),
        );
      });

      it('a rollback traversal that lands after two pushes leaves the router on the newest entry', async () => {
        const traverseTo = window.navigation.traverseTo;
        const traversals: NavigationResult[] = [];

        // Starts the first rollback traversal only once two pushes commit, so it lands late in every engine.
        window.navigation.traverseTo = function (key, options) {
          if (!traversals.length) {
            router().urlService.url('/probe/c', false);
            router().urlService.url('/probe/b', false);
          }

          const result = traverseTo.call(this, key, options);
          traversals.push(result);

          return result;
        };

        try {
          router().urlService.url('/probe/locked', false);
          await vi.waitFor(() => expect(traversals).not.toHaveLength(0));
          await traversals[0].committed;
          await traversals.at(-1)?.committed;
          await settle(probe());
        } finally {
          window.navigation.traverseTo = traverseTo;
        }

        await vi.waitFor(() => {
          expect(probe().started).toEqual(['locked', 'c', 'b']);
          expect(router().globals.current.name).toBe('b');
          expect(readUrl()).toBe('/probe/b');
          expect(trail(probe())).toEqual([
            '/',
            '/probe/a',
            '/probe/locked',
            '/probe/c',
            '*/probe/b',
          ]);
        });
      });

      it('a second rejected traversal during the rollback traversal still lands on the entry it left', async () => {
        const traverseTo = window.navigation.traverseTo;
        await at('b');
        await at('c');
        const aKey = keyOf('/probe/a');
        probe().lockedFrom.add('c');
        probe().guardDelay = 0;
        probe().started.length = 0;

        // Bypasses the recorder: only the plugin's traversals count as rollbacks.
        window.navigation.traverseTo = function (key, options) {
          window.navigation.traverseTo = traverseTo;
          const result = traverseTo.call(this, key, options);
          void Navigation.prototype.traverseTo
            .call(window.navigation, aKey)
            .finished?.catch(() => undefined);

          return result;
        };

        try {
          history.back();
          await vi.waitFor(() => expect(probe().started).toEqual(['b', 'a']));
          await settle(probe());
        } finally {
          window.navigation.traverseTo = traverseTo;
        }

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('c');
          expect(trail(probe())).toEqual([
            '/',
            '/probe/a',
            '/probe/b',
            '*/probe/c',
          ]);
          expect(new Set(traversalUrls(probe()))).toEqual(
            new Set(['/probe/c']),
          );
        });
      });

      it('a URL transition that succeeds while a bounce is in flight commits the entry the bounce returns to', async () => {
        const traverseTo = window.navigation.traverseTo;
        await at('b');
        probe().lockedFrom.add('b');
        probe().guardDelay = 0;
        // The overtaking transition succeeds once the rollback traversal lands late, before the bounce does.
        probe().gates.set('c', reached('/probe/b'));
        probe().started.length = 0;

        window.navigation.traverseTo = function (key, options) {
          window.navigation.traverseTo = traverseTo;
          probe().lockedFrom.clear();
          router().urlService.url('/probe/c', false);

          return traverseTo.call(this, key, options);
        };

        try {
          router().urlService.url('/probe/locked', false);
          await vi.waitFor(() =>
            expect(probe().started).toEqual(['locked', 'c']),
          );
          await settle(probe());
        } finally {
          window.navigation.traverseTo = traverseTo;
        }

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('c');
          expect(readUrl()).toBe('/probe/c');
          expect(trail(probe())).toEqual([
            '/',
            '/probe/a',
            '/probe/b',
            '/probe/locked',
            '*/probe/c',
          ]);
        });

        await router().stateService.go('c');
        await settle(probe());

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('c');
          expect(trail(probe()).at(-1)).toBe('*/probe/c');
        });
      });

      it('a newer push rejected while the bounce is in flight returns to the entry the rollback landed on', async () => {
        const traverseTo = window.navigation.traverseTo;
        await at('b');
        probe().lockedFrom.add('b');
        probe().guardDelay = 0;
        // The overtaking transition is rejected once the rollback traversal lands late, before the bounce does.
        probe().gates.set('c', reached('/probe/b'));
        probe().started.length = 0;

        window.navigation.traverseTo = function (key, options) {
          window.navigation.traverseTo = traverseTo;
          router().urlService.url('/probe/c', false);

          return traverseTo.call(this, key, options);
        };

        try {
          router().urlService.url('/probe/locked', false);
          await vi.waitFor(() =>
            expect(probe().started).toEqual(['locked', 'c']),
          );
          await settle(probe());
        } finally {
          window.navigation.traverseTo = traverseTo;
        }

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('b');
          expect(readUrl()).toBe('/probe/b');
          expect(trail(probe())).toEqual([
            '/',
            '/probe/a',
            '*/probe/b',
            '/probe/locked',
            '/probe/c',
          ]);
        });
      });

      // A guard that decides in microtasks lets the newer push commit before the traversal lands.
      for (const guardDelay of [10, 0]) {
        it(`a push during the rollback traversal wins over it (guards ${guardDelay} ms)`, async () => {
          const traverseTo = window.navigation.traverseTo;
          let superseded = false;
          probe().guardDelay = guardDelay;

          const supersede = () => {
            superseded = true;
            router().urlService.url('/probe/c', false);
          };

          window.navigation.traverseTo = function (key, options) {
            window.navigation.traverseTo = traverseTo;
            const result = traverseTo.call(this, key, options);
            supersede();

            return result;
          };

          try {
            router().urlService.url('/probe/locked', false);
            await vi.waitFor(() => expect(superseded).toBe(true));
            await settle(probe());
          } finally {
            window.navigation.traverseTo = traverseTo;
          }

          await vi.waitFor(() => {
            expect(router().globals.current.name).toBe('c');
            expect(trail(probe()).at(-1)).toBe('*/probe/c');
          });
        });
      }
    },
  );
}

// Yields to a fresh non-timer task so setTimeout(..., 0) is not clamped to 4 ms by earlier nested timers.
function freshTask(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(0);
  });
}

/** Registers the specs where the browser drops an overtaken rollback traversal, as Firefox does (#2741). */
export function describeDroppedRollback(variant: Variant): void {
  describe.skipIf(!('navigation' in window))(`${variant.name}, dropped`, () => {
    const { probe, router, readUrl, at, rejectPush } =
      useRollbackProbe(variant);

    it('a replace during the rollback traversal wins over it, and a back after it is not bounced', async () => {
      const traverseTo = window.navigation.traverseTo;
      probe().started.length = 0;

      // Every engine lands or aborts a traversal overtaken by a replace, so the replace wins without the watchdog.
      window.navigation.traverseTo = function (key, options) {
        window.navigation.traverseTo = traverseTo;
        const result = traverseTo.call(this, key, options);
        router().urlService.url('/probe/c', true);

        return result;
      };

      try {
        router().urlService.url('/probe/locked', false);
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
          router().urlService.url('/probe/c', replace);
          // Holds the main thread past WATCHDOG_MS (500 ms) so a falsely armed or premature watchdog would expire before the landing.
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
          router().urlService.url('/probe/locked', false);
          await vi.waitFor(
            () => expect(probe().started).toEqual(['locked', 'c']),
            { timeout: 2000 },
          );
          await settle(probe());
        } finally {
          window.navigation.traverseTo = traverseTo;
        }

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('c');
          expect(readUrl()).toBe('/probe/c');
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
        router().urlService.url('/probe/c', false);

        return result;
      };

      try {
        router().urlService.url('/probe/b', false);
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
        expect(readUrl()).toBe('/probe/a');
        expect(window.location.pathname).toBe('/probe/a');
        // Firefox drops the overtaken traversal, so core's replace puts the URL back.
        expect(trail(probe())).toEqual(
          server.browser === 'firefox'
            ? ['/', '/probe/a', '/probe/b', '*/probe/a']
            : ['/', '*/probe/a', '/probe/b', '/probe/c'],
        );
      });
    });

    it('a rollback traversal the browser drops falls back to core’s replace', async () => {
      const traverseTo = window.navigation.traverseTo;
      const never = new Promise<NavigationHistoryEntry>(() => undefined);
      let calls = 0;
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      probe().guardDelay = 0;
      probe().lockedFrom.add('a');
      probe().started.length = 0;

      // Stands in for Firefox: the push overtakes the traversal, which never lands, and asking again returns its promises.
      window.navigation.traverseTo = () => {
        if (!calls++) router().urlService.url('/probe/c', false);

        return { committed: never, finished: never };
      };

      try {
        router().urlService.url('/probe/b', false);
        await vi.waitFor(() => expect(probe().started).toEqual(['b', 'c']));
        await vi.waitFor(() => expect(probe().running.size).toBe(0));
        expect(calls).toBe(2);
        expect(window.location.pathname).toBe('/probe/c');

        vi.runOnlyPendingTimers();
        await settle(probe());

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('a');
          expect(readUrl()).toBe('/probe/a');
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
    });

    it('a dropped rollback traversal a newer navigation took over leaves it alone, and rollbacks to its entry use core’s replace', async () => {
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
        router().urlService.url('/probe/c', false);

        return { committed: never, finished: never };
      };

      try {
        router().urlService.url('/probe/b', false);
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
        setTimeout(() => router().urlService.url('/probe/c', false), 0);

        return result;
      };

      try {
        await freshTask();
        router().urlService.url('/probe/b', false);
        await vi.waitFor(() => expect(probe().started).toEqual(['b', 'c']));
        await settle(probe());
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      await vi.waitFor(
        () => {
          expect(router().globals.current.name).toBe('a');
          expect(readUrl()).toBe('/probe/a');
          expect(window.location.pathname).toBe('/probe/a');
        },
        { timeout: 2000 },
      );

      // A follow-up rejection and accepted transition prove no attempt stays stuck in inFlight or pending.
      probe().started.length = 0;
      await rejectPush('/probe/locked');

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('a');
        expect(readUrl()).toBe('/probe/a');
        expect(window.location.pathname).toBe('/probe/a');
      });

      probe().lockedFrom.clear();
      await at('b');

      expect(router().globals.current.name).toBe('b');
      expect(readUrl()).toBe('/probe/b');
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

      // Fires the real navigate event so the plugin clears fresh, while keeping the attempt unsettled in inFlight.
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
        router().urlService.url('/probe/c', false);
        timersAfterPush = vi.getTimerCount();
      };

      window.navigation.addEventListener('navigate', onNavigate);

      try {
        router().urlService.url('/probe/b', false);
        await vi.waitFor(() => expect(pushed).toBe(true));
        expect(timersAfterPush).toBe(0);
        await realFinished;
        await settle(probe());

        // Past WATCHDOG_MS (500 ms), the entry is still not marked dead.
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
        router().urlService.url('/probe/b', false);
        await vi.waitFor(() => expect(probe().started).toEqual(['b']));
        await vi.waitFor(() => expect(probe().running.size).toBe(0));

        // Advances past a 0 ms timer and yields a real macrotask before the overtaking push arrives.
        vi.advanceTimersByTime(0);
        await freshTask();

        probe().lockedFrom.clear();
        router().urlService.url('/probe/c', false);
        await vi.waitFor(() => expect(router().globals.current.name).toBe('c'));
        await settle(probe());

        // Past WATCHDOG_MS (500 ms), the watchdog marks the entry dead so the next rollback falls back to replace.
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
      // Flushing the watchdog stands in for waiting it out.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      probe().guardDelay = 0;

      try {
        await at('b');
        probe().lockedFrom.add('b');
        probe().started.length = 0;

        window.navigation.traverseTo = function (key, options) {
          window.navigation.traverseTo = traverseTo;
          const result = traverseTo.call(this, key, options);
          probe().lockedFrom.clear();
          router().urlService.url('/probe/c', false);

          return result;
        };

        router().urlService.url('/probe/locked', false);
        await vi.waitFor(() =>
          expect(probe().started).toEqual(['locked', 'c']),
        );
        await settle(probe());
        window.navigation.traverseTo = traverseTo;

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('c');
          expect(trail(probe()).at(-1)).toBe('*/probe/c');
        });

        vi.runOnlyPendingTimers();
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
        vi.useRealTimers();
      }
    });
  });
}
