import { afterEach, beforeEach, expect, vi } from 'vitest';

import { navigationLocationPlugin } from '../../src/location-navigation.ts';
import { UIRouter } from '../../src/router.ts';
import { urlRulesPlugin } from '../../src/url-rules.ts';

// Helpers for the rollback specs, after ui-router-navigation-location-plugin's rollback harness. Not a spec file: `test/browser/**/*.spec.ts` does not collect it.

/** A `navigation.traverseTo()` call, which only the rollback makes. */
export interface Traversal {
  key: string;
  /** URL of the entry it heads for, when that entry existed at the call. */
  url: string | undefined;
  /** It settled, or, in Firefox, which drops a traversal overtaken by a push before its navigate event, a push to another entry committed after it. */
  done: boolean;
}

export interface Probe {
  readonly router: UIRouter;
  /** Every rollback traversal started since the probe's first state. */
  readonly traversals: Traversal[];
  /** Transitions to these states wait on their promise before deciding. */
  readonly gates: Map<string, Promise<unknown>>;
  /** Names of every transition created. */
  readonly started: string[];
  /** Transitions created and not yet settled. */
  readonly running: Set<Promise<unknown>>;
  /** States the guard refuses to leave. */
  readonly lockedFrom: Set<string>;
  /** Key of the entry the probe started on. */
  readonly startKey: string | undefined;
  /** How long every guard waits before deciding, in ms; 0 decides in microtasks. */
  guardDelay: number;
  /** Runs as each rollback traversal's traverseTo() returns. */
  afterTraverse?: () => void;
  dispose(): void;
}

export const hasNavigationAPI = 'navigation' in window;

export const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** The window's history entries: `history.length` lags in Firefox, up or down, and stops at 50 in Chromium, which a long run reaches. */
export function entryCount(win: Window): number {
  // Engines before the Navigation API have no win.navigation.
  const navigation: Navigation | undefined = win.navigation;

  return navigation ? navigation.entries().length : win.history.length;
}

export function pathOf(href: string): string {
  const url = new URL(href);

  return `${url.pathname}${url.hash}`;
}

/** Path of each entry from the probe's first one on, the current one starred; found by key, as the 50-entry cap shifts indexes. */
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

// Records the service's traversals; specs that stub traverseTo capture this wrapper and call through it.
function recordTraversals(probe: Probe): () => void {
  const navigation = window.navigation;
  const traverseTo = navigation.traverseTo;
  const pending = new Map<Traversal, Promise<unknown>>();
  // Firefox returns the same never-settling promise for every later traverseTo() to a dropped entry.
  const dropped = new WeakSet<Promise<unknown>>();

  const supersede = (event: NavigationCurrentEntryChangeEvent) => {
    if (event.navigationType !== 'push') return;

    const key = navigation.currentEntry?.key;

    for (const traversal of probe.traversals) {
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

    const traversal: Traversal = {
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

    probe.traversals.push(traversal);

    if (!traversal.done) {
      pending.set(traversal, finished);
      void finished.then(finish, finish);
    }

    probe.afterTraverse?.();

    return result;
  };

  if (firefox) navigation.addEventListener('currententrychange', supersede);

  return () => {
    navigation.removeEventListener('currententrychange', supersede);
    Reflect.deleteProperty(navigation, 'traverseTo');
  };
}

function restoreUrl(href: string): void {
  if (window.location.href === href) return;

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

export async function createProbe(): Promise<Probe> {
  const originalHref = window.location.href;
  const router = new UIRouter();
  let stopRecording = (): void => undefined;

  router.plugin(navigationLocationPlugin, { baseHref: '/' });
  router.plugin(urlRulesPlugin);
  router.stateService.defaultErrorHandler(() => undefined);

  for (const name of ['a', 'b', 'c', 'locked'])
    router.stateRegistry.register({ name, url: `/probe/${name}` });
  router.stateRegistry.register({ name: 'overlay' });

  const probe: Probe = {
    router,
    traversals: [],
    gates: new Map(),
    started: [],
    running: new Set(),
    lockedFrom: new Set(),
    startKey: window.navigation.currentEntry?.key,
    guardDelay: 10,
    dispose() {
      router.dispose();
      stopRecording();

      restoreUrl(originalHref);
    },
  };

  stopRecording = recordTraversals(probe);

  router.urlService!.onChange((event) => router.urlService!.sync(event));

  router.transitionService.onCreate({}, (transition) => {
    const { promise } = transition;
    const settled = () => void probe.running.delete(promise);

    probe.started.push(transition.to().name ?? '');
    probe.running.add(promise);
    promise.then(settled, settled);
  });

  router.transitionService.onBefore({}, async (transition) => {
    if (probe.guardDelay)
      await new Promise((resolve) => setTimeout(resolve, probe.guardDelay));

    const gate = probe.gates.get(transition.to().name ?? '');

    if (gate) await gate;

    if (transition.to().name === 'locked') return false;

    return !probe.lockedFrom.has(transition.from().name ?? '');
  });

  await router.stateService.go('a');
  await settle(probe);
  probe.started.length = 0;

  return probe;
}

export interface RollbackSpecContext {
  probe: () => Probe;
  router: () => UIRouter;
  /**
   * The url the url service puts back, which is the one it last read: an
   * ignored transition to the current state puts it back. Call it last, as
   * it may replace the current entry.
   */
  readUrl: () => Promise<string>;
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
export function useRollbackProbe(): RollbackSpecContext {
  let current: Probe | undefined;

  beforeEach(async () => {
    current = await createProbe();
  });

  afterEach(() => {
    current?.dispose();
    current = undefined;
  });

  const probe = () => current!;
  const router = () => probe().router;

  return {
    probe,
    router,
    readUrl: async () => {
      // The guard may refuse it; the put-back runs either way.
      await router()
        .stateService.go(router().globals.current.name ?? '')
        .catch(() => undefined);
      await settle(probe());

      return window.location.pathname;
    },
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
      router().urlService!.url(url, false);
      await vi.waitFor(() => expect(probe().started).toContain('locked'));
      await settle(probe());
    },
  };
}
