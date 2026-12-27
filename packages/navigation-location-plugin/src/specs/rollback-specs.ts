/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import {
  UIRouter,
  UrlRouter,
  UrlService,
  servicesPlugin,
} from '@uirouter/core';

import { locationRollbackPlugin } from '../rollback.js';
import {
  type Variant,
  settle,
  trail,
  traversalUrls,
  useRollbackProbe,
} from './rollback-harness.js';

// Assertions read session history through the Navigation API, whatever API the variant writes to.
const hasNavigationAPI = 'navigation' in window;

/** Registers the rollback specs for one variant; each spec file holds one, to stay under the 50-entry session history cap. */
export function describeRollback(variant: Variant): void {
  describe.skipIf(!hasNavigationAPI)(variant.name, () => {
    const { probe, router, readUrl, at, rejectPush } =
      useRollbackProbe(variant);

    const navigateIt = variant.syncsNavigate ? it : it.skip;

    it(`detects the ${variant.strategy} strategy`, () => {
      expect(router().getPlugin('locationRollback')).toMatchObject({
        strategy: variant.strategy,
      });
    });

    it('a rejected back keeps the entry it landed on', async () => {
      await at('b');
      probe().lockedFrom.add('b');

      history.back();
      await vi.waitFor(() => expect(probe().started).toContain('a'));
      await settle(probe());

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('b');
        expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/b']);
      });
    });

    it('a rejected forward keeps the entry it landed on', async () => {
      await at('b');
      history.back();
      await vi.waitFor(() => expect(router().globals.current.name).toBe('a'));
      await settle(probe());
      probe().lockedFrom.add('a');
      probe().started.length = 0;

      history.forward();
      await vi.waitFor(() => expect(probe().started).toContain('b'));
      await settle(probe());

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('a');
        expect(trail(probe())).toEqual(['/', '*/probe/a', '/probe/b']);
      });
    });

    it('a rejected urlService.url() push returns to the entry it left', async () => {
      await rejectPush('/probe/locked');

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('a');
        expect(trail(probe())).toEqual(['/', '*/probe/a', '/probe/locked']);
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

    it('a push redirected into a rejection returns to the entry it left', async () => {
      await rejectPush('/probe/redir');

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('a');
        expect(trail(probe())).toEqual(['/', '*/probe/a', '/probe/redir']);
      });
    });

    it('a rejected hash-only change returns to the entry it left', async () => {
      window.location.hash = 'blocked';
      await vi.waitFor(() => expect(probe().started).toContain('a'));
      await settle(probe());

      await vi.waitFor(() =>
        expect(trail(probe())).toEqual(['/', '*/probe/a', '/probe/a#blocked']),
      );
    });

    navigateIt(
      'a rejected foreign navigate() returns to the entry it left',
      async () => {
        await window.navigation.navigate('/probe/locked').finished;
        await settle(probe());

        await vi.waitFor(() => {
          expect(router().globals.current.name).toBe('a');
          expect(trail(probe())).toEqual(['/', '*/probe/a', '/probe/locked']);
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
        expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/a']);
      });
    });

    it('a rejected replace is still undone in place', async () => {
      router().urlService.url('/probe/locked', true);
      await vi.waitFor(() => expect(probe().started).toContain('locked'));
      await settle(probe());

      await vi.waitFor(() =>
        expect(trail(probe())).toEqual(['/', '*/probe/a']),
      );
    });

    it('a navigation after a rollback lands normally', async () => {
      await rejectPush('/probe/locked');

      router().urlService.url('/probe/c', false);
      await vi.waitFor(() => expect(router().globals.current.name).toBe('c'));
      await settle(probe());

      await vi.waitFor(() => {
        expect(trail(probe()).slice(0, 2)).toEqual(['/', '/probe/a']);
        expect(trail(probe()).at(-1)).toBe('*/probe/c');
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
        await settle(probe());
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      await vi.waitFor(() => expect(router().globals.current.name).toBe('c'));

      history.back();
      await vi.waitFor(() => expect(router().globals.current.name).toBe('a'));
      await settle(probe());

      await vi.waitFor(() =>
        expect(trail(probe())).toEqual(['/', '*/probe/a', '/probe/c']),
      );
    });

    it('a rollback traversal aborted with no newer navigation stops holding core’s read', async () => {
      const traverseTo = window.navigation.traverseTo;

      // Stands in for an app's navigate listener cancelling the traversal: nothing newer syncs.
      window.navigation.traverseTo = () => {
        window.navigation.traverseTo = traverseTo;

        const aborted = Promise.reject(
          new DOMException('cancelled', 'AbortError'),
        );

        return { committed: aborted, finished: aborted };
      };

      try {
        await rejectPush('/probe/locked');
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      await at('b');

      expect(router().globals.current.name).toBe('b');
      expect(readUrl()).toBe('/probe/b');
    });

    it('a URL-less state an onError hook opens during the rollback traversal keeps the entry it returned to', async () => {
      await at('b');
      probe().lockedFrom.add('b');
      // Lets the hook's transition succeed before the traversal lands.
      probe().guardDelay = 0;
      probe().started.length = 0;

      // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
      const stop = router().transitionService.onError({ to: 'a' }, () => {
        stop();
        probe().lockedFrom.clear();
        void router().stateService.go('overlay');
      }) as () => void;

      history.back();
      await vi.waitFor(() => expect(probe().started).toEqual(['a', 'overlay']));
      await settle(probe());

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('overlay');
        expect(readUrl()).toBe('/probe/b');
        expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/b']);
      });

      // An ignored transition puts back the URL core last read.
      await router().stateService.go('overlay');
      await settle(probe());

      await vi.waitFor(() => {
        expect(router().globals.current.name).toBe('overlay');
        expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/b']);
      });
    });

    it('dispose restores urlRouter.update and urlService.sync', async () => {
      router().dispose(router().getPlugin('locationRollback'));

      // oxlint-disable-next-line typescript/no-deprecated -- the plugin wraps UrlRouter.update
      expect(router().urlRouter.update).toBe(UrlRouter.prototype.update);
      expect(router().urlService.sync).toBe(UrlService.prototype.sync);

      await rejectPush('/probe/locked');

      await vi.waitFor(() =>
        expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/a']),
      );
      expect(probe().traversals).toEqual([]);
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
        expect(trail(probe())).toEqual(['/', '*/probe/a', '/probe/locked']),
      );
      expect(traversalUrls(probe())).toEqual(['/probe/a']);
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
          await settle(probe());
        } finally {
          window.navigation.traverseTo = traverseTo;
        }
      }

      it('reports the failure and falls back to core’s replace', async () => {
        await failRollback();

        await vi.waitFor(() => {
          expect(unhandled).toEqual([]);
          expect(router().globals.current.name).toBe('a');
          expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/a']);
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
          await vi.waitFor(() => expect(probe().started).toContain('locked'));
          await vi.waitFor(() => expect(probe().running.size).toBe(0));
        } finally {
          window.navigation.traverseTo = traverseTo;
        }

        router().dispose(router().getPlugin('locationRollback'));
        refuse(failure);
        await refused.catch(() => undefined);
        await settle(probe());

        expect(reported).toEqual([]);
        expect(unhandled).toEqual([]);
        expect(trail(probe())).toEqual(['/', '/probe/a', '*/probe/locked']);
      });

      it('a back after it is not bounced', async () => {
        await failRollback();
        router().urlService.url('/probe/c', false);
        await vi.waitFor(() => expect(router().globals.current.name).toBe('c'));
        await settle(probe());

        history.go(-2);
        await vi.waitFor(() => expect(router().globals.current.name).toBe('a'));
        await settle(probe());

        await vi.waitFor(() =>
          expect(trail(probe())).toEqual([
            '/',
            '*/probe/a',
            '/probe/a',
            '/probe/c',
          ]),
        );
      });
    });
  });
}
