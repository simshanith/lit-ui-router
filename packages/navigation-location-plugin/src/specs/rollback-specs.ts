/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import {
  type Probe,
  type Variant,
  createProbe,
  interceptForeignNavigations,
  settle,
  trail,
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

    async function at(name: string): Promise<void> {
      await router().stateService.go(name);
      await settle(router());
    }

    async function rejectPush(url: string): Promise<void> {
      router().urlService.url(url, false);
      await vi.waitFor(() => expect(probe!.started).toContain('locked'));
      await settle(router());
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
      await settle(router());

      expect(router().globals.current.name).toBe('b');
      expect(trail(probe!)).toEqual(['/', '/probe/a', '*/probe/b']);
    });

    it('a rejected forward keeps the entry it landed on', async () => {
      await at('b');
      history.back();
      await vi.waitFor(() => expect(router().globals.current.name).toBe('a'));
      await settle(router());
      probe!.lockedFrom.add('a');

      history.forward();
      await vi.waitFor(() => expect(probe!.started).toContain('b'));
      await settle(router());

      expect(router().globals.current.name).toBe('a');
      expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/b']);
    });

    it('a rejected urlService.url() push returns to the entry it left', async () => {
      await rejectPush('/probe/locked');

      expect(router().globals.current.name).toBe('a');
      expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/locked']);
    });

    it('a push redirected into a rejection returns to the entry it left', async () => {
      await rejectPush('/probe/redir');

      expect(router().globals.current.name).toBe('a');
      expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/redir']);
    });

    it('a rejected hash-only change returns to the entry it left', async () => {
      window.location.hash = 'blocked';
      await vi.waitFor(() => expect(probe!.started).toContain('a'));
      await settle(router());

      expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/a#blocked']);
    });

    navigateIt(
      'a rejected foreign navigate() returns to the entry it left',
      async () => {
        await window.navigation.navigate('/probe/locked').finished;
        await settle(router());

        expect(router().globals.current.name).toBe('a');
        expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/locked']);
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

      expect(router().globals.current.name).toBe('a');
      expect(trail(probe!)).toEqual(['/', '/probe/a', '*/probe/a']);
    });

    it('a rejected replace is still undone in place', async () => {
      router().urlService.url('/probe/locked', true);
      await vi.waitFor(() => expect(probe!.started).toContain('locked'));
      await settle(router());

      expect(trail(probe!)).toEqual(['/', '*/probe/a']);
    });

    it('a navigation after a rollback lands normally', async () => {
      await rejectPush('/probe/locked');

      router().urlService.url('/probe/c', false);
      await vi.waitFor(() => expect(router().globals.current.name).toBe('c'));
      await settle(router());

      expect(trail(probe!).slice(0, 2)).toEqual(['/', '/probe/a']);
      expect(trail(probe!).at(-1)).toBe('*/probe/c');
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
        await settle(router());
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      expect(router().globals.current.name).toBe('c');

      history.back();
      await vi.waitFor(() => expect(router().globals.current.name).toBe('a'));
      await settle(router());

      expect(trail(probe!)).toEqual(['/', '*/probe/a', '/probe/c']);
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
        await settle(router());
      } finally {
        window.navigation.entries = entries;
        window.navigation.traverseTo = traverseTo;
      }

      // Whichever entry the browser ends on, the router follows its URL.
      expect(router().urlService.url()).toBe(
        `/probe/${router().globals.current.name}`,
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
        await settle(router());
      } finally {
        window.navigation.traverseTo = traverseTo;
      }

      expect(probe!.started).toEqual(['locked', 'c', 'b']);
      expect(router().globals.current.name).toBe('b');
      expect(trail(probe!)).toEqual([
        '/',
        '/probe/a',
        '/probe/locked',
        '/probe/c',
        '*/probe/b',
      ]);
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
          await settle(router());
        } finally {
          window.navigation.traverseTo = traverseTo;
        }
      }

      it('reports the failure and falls back to core’s replace', async () => {
        await failRollback();

        expect(unhandled).toEqual([]);
        expect(router().globals.current.name).toBe('a');
        expect(trail(probe!)).toEqual(['/', '/probe/a', '*/probe/a']);
      });

      it('a back after it is not bounced', async () => {
        await failRollback();
        router().urlService.url('/probe/c', false);
        await vi.waitFor(() => expect(router().globals.current.name).toBe('c'));
        await settle(router());

        history.go(-2);
        await vi.waitFor(() => expect(router().globals.current.name).toBe('a'));
        await settle(router());

        expect(trail(probe!)).toEqual([
          '/',
          '*/probe/a',
          '/probe/a',
          '/probe/c',
        ]);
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
          const result = traverseTo.call(this, key, options);
          supersede();

          return result;
        };

        try {
          router().urlService.url('/probe/locked', false);
          await vi.waitFor(() => expect(superseded).toBe(true));
          await settle(router());
        } finally {
          window.navigation.traverseTo = traverseTo;
        }

        expect(router().globals.current.name).toBe('c');
        expect(trail(probe!).at(-1)).toBe('*/probe/c');
      });
    }
  });
}
