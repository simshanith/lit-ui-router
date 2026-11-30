/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import {
  memoryLocationPlugin,
  pushStateLocationPlugin,
  servicesPlugin,
  UIRouter,
} from '@uirouter/core';
import {
  servicesPlugin as patchedServicesPlugin,
  UIRouter as PatchedUIRouter,
} from '@tools/uirouter-core-patched';
import { navigationLocationPlugin } from 'ui-router-navigation-location-plugin';

import { locationRollbackPlugin } from '../location-rollback.js';
import { rollbackPushStatePlugin } from '../rollback-push-state.js';

type Install = (router: UIRouter) => void;

/** A router from stock core or from the patched copy, never mixing their classes. */
export type ProbeRouter = UIRouter | PatchedUIRouter;

/** The part of a transition the probe's hooks read, shared by both copies. */
interface ProbeTransition {
  to(): { name?: string };
  from(): { name?: string };
  params(): { '#'?: string | null };
}

/** Builds a stock-core router and installs the variant's plugins on it. */
const stock =
  (install: Install): (() => UIRouter) =>
  () => {
    const router = new UIRouter();
    router.plugin(servicesPlugin);
    install(router);

    return router;
  };

export interface Variant {
  name: string;
  createRouter: () => ProbeRouter;
  /** Unwrapped, unpatched core: the rollback specs are expected to fail. */
  core: boolean;
  /** Which API the variant's location service writes to. */
  api: 'history' | 'navigation' | 'memory';
  /** Handles a navigation that overtakes its rollback traversal. */
  supersedes?: boolean;
}

export const pushStateCore: Variant = {
  name: 'pushState, unwrapped core',
  createRouter: stock((router) => router.plugin(pushStateLocationPlugin)),
  core: true,
  api: 'history',
};

export const pushStateWrapped: Variant = {
  name: 'pushState + locationRollbackPlugin',
  createRouter: stock((router) => {
    router.plugin(pushStateLocationPlugin);
    router.plugin(locationRollbackPlugin);
  }),
  core: false,
  api: 'history',
  supersedes: true,
};

export const navigationCore: Variant = {
  name: 'navigation plugin, unwrapped core',
  createRouter: stock((router) => router.plugin(navigationLocationPlugin)),
  core: true,
  api: 'navigation',
};

export const navigationWrapped: Variant = {
  name: 'navigation plugin + locationRollbackPlugin',
  createRouter: stock((router) => {
    router.plugin(navigationLocationPlugin);
    router.plugin(locationRollbackPlugin);
  }),
  core: false,
  api: 'navigation',
  supersedes: true,
};

export const patchedCore: Variant = {
  name: 'patched core + rollback push-state service',
  createRouter: () => {
    const router = new PatchedUIRouter();
    router.plugin(patchedServicesPlugin);
    router.plugin(rollbackPushStatePlugin);

    return router;
  },
  core: false,
  api: 'history',
};

export const memoryVariant: Variant = {
  name: 'memory + locationRollbackPlugin',
  createRouter: stock((router) => {
    router.plugin(memoryLocationPlugin);
    router.plugin(locationRollbackPlugin);
  }),
  core: false,
  api: 'memory',
};

export interface Probe {
  router: ProbeRouter;
  /** Names of every transition created. */
  started: string[];
  /** States the guard refuses to leave. */
  lockedFrom: Set<string>;
  /** Key of the entry the probe started on. */
  startKey: string | undefined;
  dispose(): void;
}

/** Key of the current session history entry, read through the Navigation API. */
export const currentKey = (): string | undefined =>
  window.navigation.currentEntry?.key;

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
export async function settle(router: ProbeRouter): Promise<void> {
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
  const router = variant.createRouter();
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
    dispose() {
      router.dispose();
      restoreUrl(originalHref);
    },
  };

  router.transitionService.onCreate({}, (transition: ProbeTransition) => {
    probe.started.push(transition.to().name ?? '');
  });

  router.transitionService.onBefore({}, async (transition: ProbeTransition) => {
    await new Promise((resolve) => setTimeout(resolve, 10));

    if (transition.to().name === 'locked') return false;

    if (transition.params()['#'] === 'blocked') return false;

    return !probe.lockedFrom.has(transition.from().name ?? '');
  });

  router.urlService.listen();
  await router.stateService.go('a');
  await settle(router);
  probe.started.length = 0;

  return probe;
}
