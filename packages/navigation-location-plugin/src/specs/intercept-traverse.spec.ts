/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import { UIRouter, servicesPlugin, type Transition } from '@uirouter/core';
import {
  navigationLocationPlugin,
  type NavigationLocationPluginOptions,
} from '../index.js';
import { restoreUrl } from './real-navigation.js';

// interceptTraverse against the browser's own Navigation API (#2491): real traversals, no stubbed navigation.

const hasNavigationAPI =
  typeof window !== 'undefined' && 'navigation' in window;

interface HandlerCall {
  transition: Transition | undefined;
  current: string | undefined;
  settled: boolean;
}

describe.skipIf(!hasNavigationAPI)(
  'interceptTraverse in a real browser',
  () => {
    let router: UIRouter;
    let originalHref: string;
    let calls: HandlerCall[];
    let settledTransitions: Set<Transition>;
    const cleanups: (() => void)[] = [];

    function startRouter(
      options: NavigationLocationPluginOptions = {
        interceptTraverse: () => ({
          handler(transition) {
            calls.push({
              transition,
              current: router.globals.current.name,
              settled: !!transition && settledTransitions.has(transition),
            });
          },
        }),
      },
    ): void {
      router = new UIRouter();
      router.plugin(servicesPlugin);
      router.urlService.config.baseHref = () => '/';
      router.plugin(navigationLocationPlugin, options);
      const delay = () => new Promise((resolve) => setTimeout(resolve, 20));

      for (const name of ['a', 'b', 'c']) {
        router.stateRegistry.register({
          name,
          url: `/intercept-traverse-${name}`,
          resolve: { delay },
        });
      }

      const settle = (transition: Transition) =>
        void settledTransitions.add(transition);

      router.transitionService.onSuccess({}, settle);
      router.transitionService.onError({}, settle);
      router.urlService.listen();
    }

    // Registered after the plugin's, so it runs once the plugin's watcher is armed.
    function onTraverse(listener: (event: NavigateEvent) => void): void {
      const wrapped = (event: NavigateEvent) => {
        if (event.navigationType === 'traverse') listener(event);
      };

      window.navigation.addEventListener('navigate', wrapped);
      cleanups.push(() =>
        window.navigation.removeEventListener('navigate', wrapped),
      );
    }

    async function go(state: string): Promise<void> {
      await router.stateService.go(state);
      await window.navigation.transition?.finished;
    }

    const onCreateHooks = () =>
      router.transitionService.getHooks('onCreate').length;

    beforeEach(() => {
      originalHref = window.location.href;
      calls = [];
      settledTransitions = new Set();
    });

    afterEach(async () => {
      for (const cleanup of cleanups.splice(0)) cleanup();
      router.dispose();
      await restoreUrl(originalHref);
    });

    it('hands the handler the traversal transition, not one the app starts in a navigate listener', async () => {
      startRouter();
      await go('a');
      await go('b');
      let appTransition: Promise<unknown> | undefined;
      onTraverse(() => {
        appTransition = router.stateService.go('c').catch(() => undefined);
      });

      await window.navigation.back().finished;
      await appTransition;

      expect(calls).toHaveLength(1);
      expect(calls[0].transition?.to().name).toBe('a');
      expect(calls[0].settled).toBe(true);
      expect(calls[0].current).toBe('a');
      expect(window.location.pathname).toBe('/intercept-traverse-a');
    });

    it('hands the handler the traversal transition, not an in-flight redirect created before currententrychange', async () => {
      startRouter();
      router.stateRegistry.register({
        name: 'slow',
        url: '/intercept-traverse-slow',
      });
      await go('a');
      await go('b');
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      router.transitionService.onStart({ to: 'slow' }, async () => {
        await held;

        return router.stateService.target('c');
      });
      const inFlight = router.stateService.go('slow').catch(() => undefined);
      onTraverse(() => release());

      await window.navigation.back().finished;
      await inFlight;

      expect(calls).toHaveLength(1);
      expect(calls[0].transition?.to().name).toBe('a');
      expect(calls[0].settled).toBe(true);
      expect(router.globals.current.name).toBe('a');
    });

    it('runs the handler with the settled transition of a plain traversal', async () => {
      startRouter();
      await go('a');
      await go('b');

      await window.navigation.back().finished;

      expect(calls).toHaveLength(1);
      expect(calls[0].transition?.to().name).toBe('a');
      expect(calls[0].transition?.options().source).toBe('url');
      expect(calls[0].settled).toBe(true);
      expect(calls[0].current).toBe('a');
    });

    it('runs the handler with the last redirect of the traversal transition', async () => {
      startRouter();
      await go('a');
      await go('b');
      // location: false keeps the URL, so the redirect does not abort the traversal (#2336).
      router.transitionService.onStart({ to: 'a' }, () =>
        router.stateService.target('c', undefined, { location: false }),
      );

      await window.navigation.back().finished;

      expect(calls).toHaveLength(1);
      expect(calls[0].transition?.to().name).toBe('c');
      expect(calls[0].transition?.originalTransition().to().name).toBe('a');
      expect(calls[0].settled).toBe(true);
      expect(calls[0].current).toBe('c');
      expect(window.location.pathname).toBe('/intercept-traverse-a');
    });

    it('leaves no watcher behind when a newer traversal aborts the traversal', async () => {
      startRouter();
      await go('a');
      await go('b');
      await go('c');
      const before = onCreateHooks();
      // Hold the first traversal until the second one's navigate event, so it cannot finish first however slow the engine.
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      router.transitionService.onStart({ to: 'b' }, () => held);
      let traversals = 0;
      onTraverse(() => {
        if (++traversals === 2) release();
      });

      const first = window.navigation.back();
      await first.committed;
      expect(onCreateHooks()).toBe(before + 1);
      const second = window.navigation.back();

      await expect(first.finished).rejects.toMatchObject({
        name: 'AbortError',
      });
      await second.committed;
      // WebKit rejects the second traversal's finished as well, though it commits, and skips its handler.
      await second.finished?.catch(() => undefined);
      await vi.waitFor(() => expect(router.globals.current.name).toBe('a'));

      expect(onCreateHooks()).toBe(before);
      expect(
        calls.map(({ transition, settled }) => [
          transition?.to().name,
          settled,
        ]),
      ).toEqual(calls.length ? [['a', true]] : []);
      expect(window.location.pathname).toBe('/intercept-traverse-a');
    });
  },
);
