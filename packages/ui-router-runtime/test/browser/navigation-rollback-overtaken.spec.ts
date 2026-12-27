import { describe, expect, it, vi } from 'vitest';

import {
  hasNavigationAPI,
  settle,
  trail,
  traversalUrls,
  useRollbackProbe,
} from './rollback-harness.ts';

// A newer navigation overtakes a rollback traversal that still lands. Ported from ui-router-navigation-location-plugin's overtaken rollback specs; a file of its own stays under the 50-entry session history cap and WebKit's limit of 100 `pushState` calls in 10 s.
describe.skipIf(!hasNavigationAPI)(
  'navigationLocationPlugin rollback, overtaken',
  () => {
    const { probe, router, readUrl, reached, keyOf, at } = useRollbackProbe();

    it('syncs to a late-landing rollback when the entry to bounce back to is gone', async () => {
      const { entries, traverseTo } = window.navigation;
      let superseded = false;
      probe().guardDelay = 0;

      window.navigation.traverseTo = function (key, options) {
        const result = traverseTo.call(this, key, options);
        superseded = true;
        router().urlService!.url('/probe/c', false);
        window.navigation.entries = () => [];

        return result;
      };

      try {
        router().urlService!.url('/probe/locked', false);
        await vi.waitFor(() => expect(superseded).toBe(true));
        await settle(probe());
      } finally {
        window.navigation.entries = entries;
        window.navigation.traverseTo = traverseTo;
      }

      // Whichever entry the browser ends on, the router follows its URL.
      await vi.waitFor(() =>
        expect(router().urlService!.url()).toBe(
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
          router().urlService!.url('/probe/c', false);
          router().urlService!.url('/probe/b', false);
        }

        const result = traverseTo.call(this, key, options);
        traversals.push(result);

        return result;
      };

      try {
        router().urlService!.url('/probe/locked', false);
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
        expect(trail(probe())).toEqual([
          '/',
          '/probe/a',
          '/probe/locked',
          '/probe/c',
          '*/probe/b',
        ]);
      });
      expect(await readUrl()).toBe('/probe/b');
    });

    it('a second rejected traversal during the rollback traversal still lands on the entry it left', async () => {
      const traverseTo = window.navigation.traverseTo;
      await at('b');
      await at('c');
      const aKey = keyOf('/probe/a');
      probe().lockedFrom.add('c');
      probe().guardDelay = 0;
      probe().started.length = 0;

      // Bypasses the recorder: only the service's traversals count as rollbacks.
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
        expect(new Set(traversalUrls(probe()))).toEqual(new Set(['/probe/c']));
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
        router().urlService!.url('/probe/c', false);

        return traverseTo.call(this, key, options);
      };

      try {
        router().urlService!.url('/probe/locked', false);
        await vi.waitFor(() =>
          expect(probe().started).toEqual(['locked', 'c']),
        );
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
          '/probe/locked',
          '*/probe/c',
        ]);
      });
      expect(await readUrl()).toBe('/probe/c');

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
        router().urlService!.url('/probe/c', false);

        return traverseTo.call(this, key, options);
      };

      try {
        router().urlService!.url('/probe/locked', false);
        await vi.waitFor(() =>
          expect(probe().started).toEqual(['locked', 'c']),
        );
        await settle(probe());
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('b');
        expect(trail(probe())).toEqual([
          '/',
          '/probe/a',
          '*/probe/b',
          '/probe/locked',
          '/probe/c',
        ]);
      });
      expect(await readUrl()).toBe('/probe/b');
    });

    // A guard that decides in microtasks lets the newer push commit before the traversal lands.
    for (const guardDelay of [10, 0]) {
      it(`a push during the rollback traversal wins over it (guards ${guardDelay} ms)`, async () => {
        const traverseTo = window.navigation.traverseTo;
        let superseded = false;
        probe().guardDelay = guardDelay;

        window.navigation.traverseTo = function (key, options) {
          window.navigation.traverseTo = traverseTo;
          const result = traverseTo.call(this, key, options);
          superseded = true;
          router().urlService!.url('/probe/c', false);

          return result;
        };

        try {
          router().urlService!.url('/probe/locked', false);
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
