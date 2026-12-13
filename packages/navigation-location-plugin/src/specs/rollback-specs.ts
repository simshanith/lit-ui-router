/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import {
  UIRouter,
  UrlRouter,
  UrlService,
  servicesPlugin,
} from '@uirouter/core';
import { server } from 'vitest/browser';

import { locationRollbackPlugin } from '../rollback.js';
import {
  type Probe,
  type Variant,
  createProbe,
  interceptForeignNavigations,
  settle,
  trail,
  traversalUrls,
} from './rollback-harness.js';

// Assertions read session history through the Navigation API, whatever API the variant writes to.
const hasNavigationAPI = 'navigation' in window;

/** Registers the rollback specs for one variant; each spec file holds one, to stay under the 50-entry session history cap. */
export function describeRollback(variant: Variant): void {
  describe.skipIf(!hasNavigationAPI)(variant.name, () => {
    let probe: Probe | undefined;
    let stopIntercepting: (() => void) | undefined;

    const navigateIt = variant.syncsNavigate ? it : it.skip;

    beforeEach(async () => {
      stopIntercepting = interceptForeignNavigations();
      probe = await createProbe(variant);
    });

    afterEach(() => {
      stopIntercepting?.();
      probe?.dispose();
      probe = undefined;
    });

    const router = () => probe!.router;

    // SAFETY: core keeps the URL it last read, which update() puts back, in UrlRouter's private `location`.
    const readUrl = () =>
      // oxlint-disable-next-line typescript/no-deprecated, anti-slop/no-chained-type-assertions -- the field is private, so only a cast through unknown reaches it
      (router().urlRouter as unknown as { location: string }).location;

    // Resolves once the current entry is `path`, as a late-landing traversal makes it.
    const reached = (path: string): Promise<void> =>
      new Promise((resolve) => {
        const check = () => {
          if (window.location.pathname !== path) return;
          window.navigation.removeEventListener('currententrychange', check);
          resolve();
        };

        window.navigation.addEventListener('currententrychange', check);
      });

    async function at(name: string): Promise<void> {
      await router().stateService.go(name);
      await settle(probe!);
    }

    const keyOf = (path: string): string =>
      window.navigation
        .entries()
        .filter((entry) => new URL(entry.url ?? '').pathname === path)
        .at(-1)!.key;

    async function rejectPush(url: string): Promise<void> {
      router().urlService.url(url, false);
      await vi.waitFor(() => expect(probe!.started).toContain('locked'));
      await settle(probe!);
    }

    it(`detects the ${variant.strategy} strategy`, () => {
      expect(router().getPlugin('locationRollback')).toMatchObject({
        strategy: variant.strategy,
      });
    });

    it('a rejected back keeps the entry it landed on', async () => {
      await at('b');
      probe!.lockedFrom.add('b');

      history.back();
      await vi.waitFor(() => expect(probe!.started).toContain('a'));
      await settle(probe!);

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('b');
        expect(trail(probe!)).toEqual(['/', '/probe/a', '*/probe/b']);
      });
    });

    it('a rejected forward keeps the entry it landed on', async () => {
      await at('b');
      history.back();
      await vi.waitFor(() => expect(router().globals.current.name).toBe('a'));
      await settle(probe!);
      probe!.lockedFrom.add('a');
      probe!.started.length = 0;

      history.forward();
      await vi.waitFor(() => expect(probe!.started).toContain('b'));
      await settle(probe!);

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('a');
        expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/b']);
      });
    });

    it('a rejected urlService.url() push returns to the entry it left', async () => {
      await rejectPush('/probe/locked');

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('a');
        expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/locked']);
      });
    });

    it('a push redirected into a rejection returns to the entry it left', async () => {
      await rejectPush('/probe/redir');

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('a');
        expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/redir']);
      });
    });

    it('a rejected hash-only change returns to the entry it left', async () => {
      window.location.hash = 'blocked';
      await vi.waitFor(() => expect(probe!.started).toContain('a'));
      await settle(probe!);

      await vi.waitFor(() =>
        expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/a#blocked']),
      );
    });

    navigateIt(
      'a rejected foreign navigate() returns to the entry it left',
      async () => {
        await window.navigation.navigate('/probe/locked').finished;
        await settle(probe!);

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('a');
          expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/locked']);
        });
      },
    );

    it('falls back to core’s replace when the committed entry is gone', async () => {
      const entries = window.navigation.entries;
      window.navigation.entries = () => [];

      try {
        await rejectPush('/probe/locked');
      } finally {
        window.navigation.entries = entries;
      }

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('a');
        expect(trail(probe!)).toEqual(['/', '/probe/a', '*/probe/a']);
      });
    });

    it('a rejected replace is still undone in place', async () => {
      router().urlService.url('/probe/locked', true);
      await vi.waitFor(() => expect(probe!.started).toContain('locked'));
      await settle(probe!);

      await vi.waitFor(() => expect(trail(probe!)).toEqual(['/', '*/probe/a']));
    });

    it('a navigation after a rollback lands normally', async () => {
      await rejectPush('/probe/locked');

      router().urlService.url('/probe/c', false);
      await vi.waitFor(() => expect(router().globals.current.name).toBe('c'));
      await settle(probe!);

      await vi.waitFor(() => {
        expect(trail(probe!).slice(0, 2)).toEqual(['/', '/probe/a']);
        expect(trail(probe!).at(-1)).toBe('*/probe/c');
      });
    });

    it('a back after a cancelled rollback traversal is not bounced', async () => {
      const traverseTo = window.navigation.traverseTo;
      let superseded = false;

      // Stands in for a traversal the browser cancels: it never lands and its promises reject.
      window.navigation.traverseTo = function () {
        const aborted = Promise.reject(
          new DOMException('superseded', 'AbortError'),
        );

        superseded = true;
        router().urlService.url('/probe/c', true);

        return { committed: aborted, finished: aborted };
      };

      try {
        router().urlService.url('/probe/locked', false);
        await vi.waitFor(() => expect(superseded).toBe(true));
        await settle(probe!);
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      await vi.waitFor(() => expect(router().globals.current.name).toBe('c'));

      history.back();
      await vi.waitFor(() => expect(router().globals.current.name).toBe('a'));
      await settle(probe!);

      await vi.waitFor(() =>
        expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/c']),
      );
    });

    it('a replace during the rollback traversal wins over it, and a back after it is not bounced', async () => {
      const traverseTo = window.navigation.traverseTo;
      // Firefox drops the traversal and bounces a back that comes before the watchdog; flushing it stands in for the wait.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      probe!.started.length = 0;

      // Whether the browser cancels the traversal or lands it late, the replace wins.
      window.navigation.traverseTo = function (key, options) {
        window.navigation.traverseTo = traverseTo;
        const result = traverseTo.call(this, key, options);
        router().urlService.url('/probe/c', true);

        return result;
      };

      try {
        router().urlService.url('/probe/locked', false);
        await vi.waitFor(() => expect(probe!.started).toEqual(['locked', 'c']));
        await settle(probe!);
        window.navigation.traverseTo = traverseTo;

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('c');
          expect(trail(probe!)).toEqual(['/', '/probe/a', '*/probe/c']);
        });

        vi.runOnlyPendingTimers();
        history.back();
        await vi.waitFor(() => expect(router().globals.current.name).toBe('a'));
        await settle(probe!);

        await vi.waitFor(() =>
          expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/c']),
        );
      } finally {
        window.navigation.traverseTo = traverseTo;
        vi.useRealTimers();
      }
    });

    it('syncs to a late-landing rollback when the entry to bounce back to is gone', async () => {
      const { entries, traverseTo } = window.navigation;
      let superseded = false;
      probe!.guardDelay = 0;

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
        await settle(probe!);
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
        await settle(probe!);
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      await vi.waitFor(() => {
        expect(probe!.started).toEqual(['locked', 'c', 'b']);
        expect(router().globals.current.name).toBe('b');
        expect(readUrl()).toBe('/probe/b');
        expect(trail(probe!)).toEqual([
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
      probe!.lockedFrom.add('c');
      probe!.guardDelay = 0;
      probe!.started.length = 0;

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
        await vi.waitFor(() => expect(probe!.started).toEqual(['b', 'a']));
        await settle(probe!);
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('c');
        expect(trail(probe!)).toEqual([
          '/',
          '/probe/a',
          '/probe/b',
          '*/probe/c',
        ]);
        expect(new Set(traversalUrls(probe!))).toEqual(new Set(['/probe/c']));
      });
    });

    it('a second rejected push during the rollback traversal puts back the URL it left', async () => {
      const traverseTo = window.navigation.traverseTo;
      probe!.lockedFrom.add('a');
      probe!.started.length = 0;

      window.navigation.traverseTo = function (key, options) {
        window.navigation.traverseTo = traverseTo;
        const result = traverseTo.call(this, key, options);
        router().urlService.url('/probe/c', false);

        return result;
      };

      try {
        router().urlService.url('/probe/b', false);
        await vi.waitFor(() => expect(probe!.started).toEqual(['b', 'c']));
        await settle(probe!);
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('a');
        expect(readUrl()).toBe('/probe/a');
        expect(window.location.pathname).toBe('/probe/a');
        // Firefox drops the overtaken traversal, so core's replace puts the URL back.
        expect(trail(probe!)).toEqual(
          server.browser === 'firefox'
            ? ['/', '/probe/a', '/probe/b', '*/probe/a']
            : ['/', '*/probe/a', '/probe/b', '/probe/c'],
        );
      });
    });

    it('a back to the entry of a rollback traversal the browser dropped is not bounced', async () => {
      const traverseTo = window.navigation.traverseTo;
      // Flushing the watchdog stands in for waiting it out.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      probe!.guardDelay = 0;

      try {
        await at('b');
        probe!.lockedFrom.add('b');
        probe!.started.length = 0;

        window.navigation.traverseTo = function (key, options) {
          window.navigation.traverseTo = traverseTo;
          const result = traverseTo.call(this, key, options);
          probe!.lockedFrom.clear();
          router().urlService.url('/probe/c', false);

          return result;
        };

        router().urlService.url('/probe/locked', false);
        await vi.waitFor(() => expect(probe!.started).toEqual(['locked', 'c']));
        await settle(probe!);
        window.navigation.traverseTo = traverseTo;

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('c');
          expect(trail(probe!).at(-1)).toBe('*/probe/c');
        });

        vi.runOnlyPendingTimers();
        history.go(-2);
        await vi.waitFor(() => expect(router().globals.current.name).toBe('b'));
        await settle(probe!);

        await vi.waitFor(() =>
          expect(trail(probe!)).toEqual([
            '/',
            '/probe/a',
            '*/probe/b',
            '/probe/locked',
            '/probe/c',
          ]),
        );
      } finally {
        window.navigation.traverseTo = traverseTo;
        vi.useRealTimers();
      }
    });

    it('a URL-less state an onError hook opens during the rollback traversal keeps the entry it returned to', async () => {
      await at('b');
      probe!.lockedFrom.add('b');
      // Lets the hook's transition succeed before the traversal lands.
      probe!.guardDelay = 0;
      probe!.started.length = 0;

      // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
      const stop = router().transitionService.onError({ to: 'a' }, () => {
        stop();
        probe!.lockedFrom.clear();
        void router().stateService.go('overlay');
      }) as () => void;

      history.back();
      await vi.waitFor(() => expect(probe!.started).toEqual(['a', 'overlay']));
      await settle(probe!);

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('overlay');
        expect(readUrl()).toBe('/probe/b');
        expect(trail(probe!)).toEqual(['/', '/probe/a', '*/probe/b']);
      });

      // An ignored transition puts back the URL core last read.
      await router().stateService.go('overlay');
      await settle(probe!);

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('overlay');
        expect(trail(probe!)).toEqual(['/', '/probe/a', '*/probe/b']);
      });
    });

    it('a URL transition that succeeds while a bounce is in flight commits the entry the bounce returns to', async () => {
      const traverseTo = window.navigation.traverseTo;
      await at('b');
      probe!.lockedFrom.add('b');
      probe!.guardDelay = 0;
      // The overtaking transition succeeds once the rollback traversal lands late, before the bounce does.
      probe!.gates.set('c', reached('/probe/b'));
      probe!.started.length = 0;

      window.navigation.traverseTo = function (key, options) {
        window.navigation.traverseTo = traverseTo;
        probe!.lockedFrom.clear();
        router().urlService.url('/probe/c', false);

        return traverseTo.call(this, key, options);
      };

      try {
        router().urlService.url('/probe/locked', false);
        await vi.waitFor(() => expect(probe!.started).toEqual(['locked', 'c']));
        await settle(probe!);
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('c');
        expect(readUrl()).toBe('/probe/c');
        expect(trail(probe!)).toEqual([
          '/',
          '/probe/a',
          '/probe/b',
          '/probe/locked',
          '*/probe/c',
        ]);
      });

      await router().stateService.go('c');
      await settle(probe!);

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('c');
        expect(trail(probe!).at(-1)).toBe('*/probe/c');
      });
    });

    it('a newer push rejected while the bounce is in flight returns to the entry the rollback landed on', async () => {
      const traverseTo = window.navigation.traverseTo;
      await at('b');
      probe!.lockedFrom.add('b');
      probe!.guardDelay = 0;
      // The overtaking transition is rejected once the rollback traversal lands late, before the bounce does.
      probe!.gates.set('c', reached('/probe/b'));
      probe!.started.length = 0;

      window.navigation.traverseTo = function (key, options) {
        window.navigation.traverseTo = traverseTo;
        router().urlService.url('/probe/c', false);

        return traverseTo.call(this, key, options);
      };

      try {
        router().urlService.url('/probe/locked', false);
        await vi.waitFor(() => expect(probe!.started).toEqual(['locked', 'c']));
        await settle(probe!);
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('b');
        expect(readUrl()).toBe('/probe/b');
        expect(trail(probe!)).toEqual([
          '/',
          '/probe/a',
          '*/probe/b',
          '/probe/locked',
          '/probe/c',
        ]);
      });
    });

    it('dispose restores urlRouter.update and urlService.sync', async () => {
      router().dispose(router().getPlugin('locationRollback'));

      // oxlint-disable-next-line typescript/no-deprecated -- the plugin wraps UrlRouter.update
      expect(router().urlRouter.update).toBe(UrlRouter.prototype.update);
      expect(router().urlService.sync).toBe(UrlService.prototype.sync);

      await rejectPush('/probe/locked');

      await vi.waitFor(() =>
        expect(trail(probe!)).toEqual(['/', '/probe/a', '*/probe/a']),
      );
      expect(probe!.traversals).toEqual([]);
    });

    it('a second install returns the first plugin and wraps nothing again', async () => {
      const first = router().getPlugin('locationRollback');
      // oxlint-disable-next-line typescript/no-deprecated -- the plugin wraps UrlRouter.update
      const update = router().urlRouter.update;

      const second = router().plugin(locationRollbackPlugin, {
        strategy: 'none',
      });

      expect(second).toBe(first);
      expect(second).toMatchObject({ strategy: variant.strategy });
      // oxlint-disable-next-line typescript/no-deprecated -- the plugin wraps UrlRouter.update
      expect(router().urlRouter.update).toBe(update);

      await rejectPush('/probe/locked');

      await vi.waitFor(() =>
        expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/locked']),
      );
      expect(traversalUrls(probe!)).toEqual(['/probe/a']);
    });

    it('an install after a no-op one replaces it', () => {
      const own = new UIRouter();

      try {
        own.plugin(servicesPlugin);
        const early = own.plugin(locationRollbackPlugin);
        variant.location(own);
        const late = own.plugin(locationRollbackPlugin);

        expect(early).toMatchObject({ strategy: 'none' });
        expect(late).not.toBe(early);
        expect(late).toMatchObject({ strategy: variant.strategy });
        expect(own.getPlugin('locationRollback')).toBe(late);
      } finally {
        own.dispose();
      }
    });

    describe('when the rollback traversal fails', () => {
      const failure = new DOMException('refused', 'InvalidStateError');
      let reported: unknown[];
      let unhandled: unknown[];

      const onRejection = (event: PromiseRejectionEvent): void => {
        unhandled.push(event.reason);
        event.preventDefault();
      };

      beforeEach(() => {
        reported = [];
        unhandled = [];
        router().stateService.defaultErrorHandler((error) =>
          reported.push(error),
        );
        window.addEventListener('unhandledrejection', onRejection);
      });

      afterEach(() => {
        window.removeEventListener('unhandledrejection', onRejection);
      });

      // Stands in for a traversal the browser refuses after the entries() check: it never lands.
      async function failRollback(): Promise<void> {
        const traverseTo = window.navigation.traverseTo;

        window.navigation.traverseTo = () => {
          const refused = Promise.reject(failure);

          return { committed: refused, finished: refused };
        };

        try {
          router().urlService.url('/probe/locked', false);
          await vi.waitFor(() => expect(reported).toEqual([failure]));
          await settle(probe!);
        } finally {
          window.navigation.traverseTo = traverseTo;
        }
      }

      it('reports the failure and falls back to core’s replace', async () => {
        await failRollback();

        await vi.waitFor(() => {
          expect(unhandled).toEqual([]);
          expect(router().globals.current.name).toBe('a');
          expect(trail(probe!)).toEqual(['/', '/probe/a', '*/probe/a']);
        });
      });

      it('does nothing once the plugin is disposed', async () => {
        const traverseTo = window.navigation.traverseTo;
        let refuse!: (error: DOMException) => void;
        const refused = new Promise<never>((_, reject) => (refuse = reject));

        window.navigation.traverseTo = () => ({
          committed: refused,
          finished: refused,
        });

        try {
          router().urlService.url('/probe/locked', false);
          await vi.waitFor(() => expect(probe!.started).toContain('locked'));
          await vi.waitFor(() => expect(probe!.running.size).toBe(0));
        } finally {
          window.navigation.traverseTo = traverseTo;
        }

        router().dispose(router().getPlugin('locationRollback'));
        refuse(failure);
        await refused.catch(() => undefined);
        await settle(probe!);

        expect(reported).toEqual([]);
        expect(unhandled).toEqual([]);
        expect(trail(probe!)).toEqual(['/', '/probe/a', '*/probe/locked']);
      });

      it('a back after it is not bounced', async () => {
        await failRollback();
        router().urlService.url('/probe/c', false);
        await vi.waitFor(() => expect(router().globals.current.name).toBe('c'));
        await settle(probe!);

        history.go(-2);
        await vi.waitFor(() => expect(router().globals.current.name).toBe('a'));
        await settle(probe!);

        await vi.waitFor(() =>
          expect(trail(probe!)).toEqual([
            '/',
            '*/probe/a',
            '/probe/a',
            '/probe/c',
          ]),
        );
      });
    });

    // A guard that decides in microtasks lets the newer push commit before the traversal lands.
    for (const guardDelay of [10, 0]) {
      it(`a push during the rollback traversal wins over it (guards ${guardDelay} ms)`, async () => {
        const traverseTo = window.navigation.traverseTo;
        let superseded = false;
        probe!.guardDelay = guardDelay;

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
          await settle(probe!);
        } finally {
          window.navigation.traverseTo = traverseTo;
        }

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('c');
          expect(trail(probe!).at(-1)).toBe('*/probe/c');
        });
      });
    }
  });
}
