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

/** A `navigation.traverseTo()` call, which only the rollback plugin makes. */
export interface Traversal {
  key: string;
  /** URL of the entry it heads for, when that entry existed at the call. */
  url: string | undefined;
  /** It settled, or, in Firefox, which drops a traversal overtaken by a push before its navigate event, a push to another entry committed after it. */
  done: boolean;
}

export interface Probe {
  router: UIRouter;
  /** Every rollback traversal started since the probe's first state. */
  traversals: Traversal[];
  /** Transitions to these states wait on their promise before deciding. */
  gates: Map<string, Promise<unknown>>;
  /** Names of every transition created. */
  started: string[];
  /** Transitions created and not yet settled; core sets `globals.transition` only after `onBefore`. */
  running: Set<Promise<unknown>>;
  /** States the guard refuses to leave. */
  lockedFrom: Set<string>;
  /** Key of the entry the probe started on. */
  startKey: string | undefined;
  /** How long every guard waits before deciding, in ms; 0 decides in microtasks. */
  guardDelay: number;
  dispose(): void;
}

function pathOf(href: string): string {
  const url = new URL(href);

  return `${url.pathname}${url.hash}`;
}

/**
 * Path and hash of each entry from the probe's first one on, the current one
 * starred. Found by key: the 50-entry session history cap shifts indexes.
 */
export function trail(probe: Probe): string[] {
  const entries = window.navigation.entries();
  const first = entries.findIndex((entry) => entry.key === probe.startKey);

  return entries.slice(first).map((entry) => {
    const current = entry.key === window.navigation.currentEntry?.key;

    return `${current ? '*' : ''}${pathOf(entry.url ?? '')}`;
  });
}

/** Path and hash of each rollback traversal's destination. */
export const traversalUrls = (probe: Probe): (string | undefined)[] =>
  probe.traversals.map(({ url }) => url && pathOf(url));

/** Waits for the router to go idle and for every rollback traversal to settle. */
export async function settle(probe: Probe): Promise<void> {
  await vi.waitFor(() => {
    expect(probe.running.size).toBe(0);
    expect(probe.traversals.filter(({ done }) => !done)).toEqual([]);
  });
}

// Chromium and WebKit settle every traversal, so only Firefox needs the overtaken shortcut.
const firefox = navigator.userAgent.includes('Firefox/');

// Records the plugin's traversals; specs that stub traverseTo capture this wrapper and call through it.
function recordTraversals(traversals: Traversal[]): () => void {
  const navigation = window.navigation;
  const traverseTo = navigation.traverseTo;
  const pending = new Map<Traversal, Promise<unknown>>();
  // Firefox returns the same never-settling promise for every later traverseTo() to a dropped entry.
  const dropped = new WeakSet<Promise<unknown>>();

  const supersede = (event: NavigationCurrentEntryChangeEvent) => {
    if (event.navigationType !== 'push') return;

    const key = navigation.currentEntry?.key;

    for (const traversal of traversals) {
      if (traversal.key !== key && !traversal.done) {
        traversal.done = true;

        const promise = pending.get(traversal);

        if (promise) dropped.add(promise);
      }
    }
  };

  navigation.traverseTo = function (key, options) {
    const result = traverseTo.call(this, key, options);
    const finished = result.finished ?? Promise.resolve();

    const traversal = {
      key,
      url:
        navigation.entries().find((entry) => entry.key === key)?.url ??
        undefined,
      done: dropped.has(finished),
    };

    const finish = () => {
      traversal.done = true;
      pending.delete(traversal);
    };

    traversals.push(traversal);

    if (!traversal.done) {
      pending.set(traversal, finished);
      void finished.then(finish, finish);
    }

    return result;
  };

  if (firefox) navigation.addEventListener('currententrychange', supersede);

  return () => {
    navigation.removeEventListener('currententrychange', supersede);
    Reflect.deleteProperty(navigation, 'traverseTo');
  };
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
  if (window.location.href === href) return;

  if (!window.navigation) {
    history.replaceState(null, '', href);

    return;
  }

  // Avoids burning WebKit's 100/10 s history.replaceState() quota across spec files.
  const intercept = (event: NavigateEvent) => {
    if (event.canIntercept) event.intercept();
  };

  window.navigation.addEventListener('navigate', intercept, { once: true });
  void window.navigation
    .navigate(href, { history: 'replace' })
    .finished?.catch(() => undefined);
  window.navigation.removeEventListener('navigate', intercept);
}

export async function createProbe(variant: Variant): Promise<Probe> {
  const originalHref = window.location.href;
  const traversals: Traversal[] = [];

  const stopRecording = window.navigation
    ? recordTraversals(traversals)
    : () => undefined;

  const router = new UIRouter();
  router.plugin(servicesPlugin);
  variant.location(router);
  router.plugin(locationRollbackPlugin, variant.rollback);
  router.urlService.config.baseHref = () => '/';
  router.stateService.defaultErrorHandler(() => undefined);

  for (const name of ['a', 'b', 'c', 'locked']) {
    router.stateRegistry.register({ name, url: `/probe/${name}` });
  }

  router.stateRegistry.register({ name: 'overlay' });

  router.stateRegistry.register({
    name: 'redir',
    url: '/probe/redir',
    redirectTo: 'locked',
  });

  const probe: Probe = {
    router,
    traversals,
    gates: new Map(),
    started: [],
    running: new Set(),
    lockedFrom: new Set(),
    startKey: window.navigation?.currentEntry?.key,
    guardDelay: 10,
    dispose() {
      router.dispose();
      stopRecording();
      restoreUrl(originalHref);
    },
  };

  router.transitionService.onCreate({}, (transition) => {
    const { promise } = transition;
    const settled = () => void probe.running.delete(promise);

    probe.started.push(transition.to().name ?? '');
    probe.running.add(promise);
    promise.then(settled, settled);
  });

  router.transitionService.onBefore({}, async (transition) => {
    if (probe.guardDelay) {
      await new Promise((resolve) => setTimeout(resolve, probe.guardDelay));
    }

    const gate = probe.gates.get(transition.to().name ?? '');

    if (gate) await gate;

    if (transition.to().name === 'locked') return false;

    // SAFETY: core types params as a record of `any`; `#` is the hash param.
    const hash = transition.params()['#'] as string | null | undefined;

    if (hash === 'blocked') return false;

    return !probe.lockedFrom.has(transition.from().name ?? '');
  });

  router.urlService.listen();
  await router.stateService.go('a');
  await settle(probe);
  probe.started.length = 0;

  return probe;
}

export interface RollbackSpecContext {
  probe: () => Probe;
  router: () => UIRouter;
  /** The URL core last read, which `update()` puts back. */
  readUrl: () => string;
  /** Resolves once the current entry is `path`, as a late-landing traversal makes it. */
  reached: (path: string) => Promise<void>;
  /** Key of the newest entry at `path`. */
  keyOf: (path: string) => string;
  /** Goes to a state and settles. */
  at: (name: string) => Promise<void>;
  /** Pushes a URL the guard rejects and settles. */
  rejectPush: (url: string) => Promise<void>;
}

/** Creates a probe before each spec in the calling describe block and disposes it after. */
export function useRollbackProbe(variant: Variant): RollbackSpecContext {
  let current: Probe | undefined;
  let stopIntercepting: (() => void) | undefined;

  beforeEach(async () => {
    stopIntercepting = interceptForeignNavigations();
    current = await createProbe(variant);
  });

  afterEach(() => {
    stopIntercepting?.();
    current?.dispose();
    current = undefined;
  });

  const probe = () => current!;
  const router = () => probe().router;

  return {
    probe,
    router,
    // SAFETY: core keeps the URL it last read, which update() puts back, in UrlRouter's private `location`.
    readUrl: () =>
      // oxlint-disable-next-line typescript/no-deprecated, anti-slop/no-chained-type-assertions -- the field is private, so only a cast through unknown reaches it
      (router().urlRouter as unknown as { location: string }).location,
    reached: (path) =>
      new Promise((resolve) => {
        const check = () => {
          if (window.location.pathname !== path) return;
          window.navigation.removeEventListener('currententrychange', check);
          resolve();
        };

        window.navigation.addEventListener('currententrychange', check);
      }),
    keyOf: (path) =>
      window.navigation
        .entries()
        .filter((entry) => new URL(entry.url ?? '').pathname === path)
        .at(-1)!.key,
    at: async (name) => {
      await router().stateService.go(name);
      await settle(probe());
    },
    rejectPush: async (url) => {
      router().urlService.url(url, false);
      await vi.waitFor(() => expect(probe().started).toContain('locked'));
      await settle(probe());
    },
  };
}
