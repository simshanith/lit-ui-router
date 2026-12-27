// A fake browser window for the location tests, and a way to lend it to @uirouter/core, which reads globals.

import type {
  BrowserDocument,
  BrowserHistory,
  BrowserLocation,
  BrowserWindow,
} from '../src/browser-location.ts';
import type { UrlChangeEvent } from '../src/url-service.ts';

export interface HistoryCall {
  readonly method: 'pushState' | 'replaceState';
  readonly state: unknown;
  readonly title: string;
  readonly url: string | undefined;
}

export interface FakeBrowser {
  readonly window: BrowserWindow;
  readonly document: BrowserDocument;
  readonly calls: HistoryCall[];
  readonly popStateListeners: Set<(event: UrlChangeEvent) => void>;
  setLocation(href: string): void;
  setBaseHref(href: string | undefined): void;
  firePopState(event?: UrlChangeEvent): void;
}

export const createFakeBrowser = (
  initialHref = 'https://example.test/',
  initialBaseHref?: string,
): FakeBrowser => {
  let current = new URL(initialHref);
  let baseHref = initialBaseHref;
  const calls: HistoryCall[] = [];
  const popStateListeners = new Set<(event: UrlChangeEvent) => void>();

  const updateUrl = (raw?: string) => {
    if (raw === undefined || raw === '') return;

    current = new URL(raw, current.origin);
  };

  const location: BrowserLocation = {
    get pathname() {
      return current.pathname;
    },
    get search() {
      return current.search;
    },
    get hash() {
      return current.hash;
    },
    get protocol() {
      return current.protocol;
    },
    get hostname() {
      return current.hostname;
    },
    get port() {
      return current.port;
    },
  };

  const history: BrowserHistory = {
    pushState(state, title, url) {
      calls.push({ method: 'pushState', state, title, url });
      updateUrl(url);
    },
    replaceState(state, title, url) {
      calls.push({ method: 'replaceState', state, title, url });
      updateUrl(url);
    },
  };

  const document: BrowserDocument = {
    getElementsByTagName() {
      return baseHref === undefined ? [] : [{ href: baseHref }];
    },
  };

  const window: BrowserWindow = {
    location,
    history,
    document,
    addEventListener(_type, listener) {
      popStateListeners.add(listener);
    },
    removeEventListener(_type, listener) {
      popStateListeners.delete(listener);
    },
  };

  return {
    window,
    document,
    calls,
    popStateListeners,
    setLocation(href: string) {
      current = new URL(href);
    },
    setBaseHref(href: string | undefined) {
      baseHref = href;
    },
    firePopState(event: UrlChangeEvent = {}) {
      for (const listener of [...popStateListeners]) listener(event);
    },
  };
};

// Temporarily binds a fake browser onto globalThis so @uirouter/core's pushState plugin can run in Node.
export const withBrowserGlobals = <T>(fake: FakeBrowser, run: () => T): T => {
  const keys = [
    'location',
    'history',
    'document',
    'addEventListener',
    'removeEventListener',
  ] as const;

  // SAFETY: globalThis accepts arbitrary property descriptors for test harness restoration.
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- dynamic globalThis snapshot/restore
  const host = globalThis as Record<string, unknown>;

  const saved = new Map<string, PropertyDescriptor | undefined>();

  for (const key of keys) {
    saved.set(key, Object.getOwnPropertyDescriptor(host, key));
    Object.defineProperty(host, key, {
      value: fake.window[key],
      configurable: true,
      writable: true,
    });
  }

  try {
    return run();
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(host, key, descriptor);
      else delete host[key];
    }
  }
};
