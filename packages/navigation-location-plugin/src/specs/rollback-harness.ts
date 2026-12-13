/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import {
  memoryLocationPlugin,
  pushStateLocationPlugin,
  servicesPlugin,
  UIRouter,
} from '@uirouter/core';

import { navigationLocationPlugin } from '../index.js';
import {
  type LocationRollbackOptions,
  locationRollbackPlugin,
  type RollbackStrategy,
} from '../rollback.js';

/**
 * Helpers for the rollback specs. Not a spec file: `src/specs/**\/*.spec.ts`
 * does not collect it.
 */

export interface Variant {
  name: string;
  /** The location plugin the router installs before the rollback plugin. */
  location: (router: UIRouter) => object;
  /** The strategy the rollback plugin should resolve. */
  strategy: RollbackStrategy;
  /** Options passed to the rollback plugin. */
  rollback?: LocationRollbackOptions;
  /** Whether the location service syncs on a foreign `navigation.navigate()`. */
  syncsNavigate: boolean;
}

export const pushStateVariant: Variant = {
  name: 'pushStateLocationPlugin + locationRollbackPlugin',
  location: (router) => router.plugin(pushStateLocationPlugin),
  strategy: 'navigation',
  syncsNavigate: false,
};

export const navigationVariant: Variant = {
  name: 'navigationLocationPlugin + locationRollbackPlugin',
  location: (router) => router.plugin(navigationLocationPlugin),
  strategy: 'navigation',
  syncsNavigate: true,
};

export const memoryVariant: Variant = {
  name: 'memoryLocationPlugin + locationRollbackPlugin',
  location: (router) => router.plugin(memoryLocationPlugin),
  strategy: 'none',
  syncsNavigate: false,
};

export interface Probe {
  router: UIRouter;
  /** Names of every transition created. */
  started: string[];
  /** States the guard refuses to leave. */
  lockedFrom: Set<string>;
  /** Key of the entry the probe started on. */
  startKey: string | undefined;
  /** How long every guard waits before deciding, in ms; 0 decides in microtasks. */
  guardDelay: number;
  dispose(): void;
}

/**
 * Path and hash of each entry from the probe's first one on, the current one
 * starred. Found by key: the 50-entry session history cap shifts indexes.
 */
export function trail(probe: Probe): string[] {
  const entries = window.navigation.entries();
  const first = entries.findIndex((entry) => entry.key === probe.startKey);

  return entries.slice(first).map((entry) => {
    const url = new URL(entry.url ?? '');
    const current = entry.key === window.navigation.currentEntry?.key;

    return `${current ? '*' : ''}${url.pathname}${url.hash}`;
  });
}

/** Waits for the router to go idle and for any rollback traversal to land. */
export async function settle(router: UIRouter): Promise<void> {
  await vi.waitFor(() => {
    expect(router.globals.transition).toBeFalsy();
  });
  await new Promise((resolve) => setTimeout(resolve, 100));
  await vi.waitFor(() => {
    expect(router.globals.transition).toBeFalsy();
  });
}

/** Intercepts navigations no router started, so a foreign navigate() stays same-document. */
export function interceptForeignNavigations(): () => void {
  const handler = (event: NavigateEvent) => {
    if (!event.canIntercept || event.defaultPrevented || event.info) return;

    // An intercepted fragment navigation fires no popstate in Firefox or WebKit.
    if (event.navigationType === 'traverse' || event.hashChange) return;

    event.intercept({ handler: () => Promise.resolve() });
  };

  window.navigation.addEventListener('navigate', handler);

  return () => window.navigation.removeEventListener('navigate', handler);
}

function restoreUrl(href: string): void {
  if (window.location.href !== href) history.replaceState(null, '', href);
}

export async function createProbe(variant: Variant): Promise<Probe> {
  const originalHref = window.location.href;
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  variant.location(router);
  router.plugin(locationRollbackPlugin, variant.rollback);
  router.urlService.config.baseHref = () => '/';
  router.stateService.defaultErrorHandler(() => undefined);

  for (const name of ['a', 'b', 'c', 'locked']) {
    router.stateRegistry.register({ name, url: `/probe/${name}` });
  }

  router.stateRegistry.register({
    name: 'redir',
    url: '/probe/redir',
    redirectTo: 'locked',
  });

  const probe: Probe = {
    router,
    started: [],
    lockedFrom: new Set(),
    startKey: window.navigation?.currentEntry?.key,
    guardDelay: 10,
    dispose() {
      router.dispose();
      restoreUrl(originalHref);
    },
  };

  router.transitionService.onCreate({}, (transition) => {
    probe.started.push(transition.to().name ?? '');
  });

  router.transitionService.onBefore({}, async (transition) => {
    if (probe.guardDelay) {
      await new Promise((resolve) => setTimeout(resolve, probe.guardDelay));
    }

    if (transition.to().name === 'locked') return false;

    // SAFETY: core types params as a record of `any`; `#` is the hash param.
    const hash = transition.params()['#'] as string | null | undefined;

    if (hash === 'blocked') return false;

    return !probe.lockedFrom.has(transition.from().name ?? '');
  });

  router.urlService.listen();
  await router.stateService.go('a');
  await settle(router);
  probe.started.length = 0;

  return probe;
}
