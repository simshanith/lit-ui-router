// A happy-dom window for the hash location tests, and a way to lend it to @uirouter/core, which reads globals.

import { Window } from 'happy-dom';

export const createWindow = (href: string, baseHref?: string): Window => {
  const window = new Window({ url: href });

  if (baseHref !== undefined) {
    const base = window.document.createElement('base');
    base.setAttribute('href', baseHref);
    window.document.head.append(base);
  }

  return window;
};

// Lets queued `hashchange` events fire.
export const settle = (window: Window): Promise<void> =>
  window.happyDOM.waitUntilComplete();

// Binds a window's members onto globalThis for core's location and config, which read them there.
export const withWindowGlobals = async <T>(
  window: Window,
  run: () => T | Promise<T>,
): Promise<T> => {
  const members = {
    location: window.location,
    history: window.history,
    document: window.document,
    addEventListener: window.addEventListener.bind(window),
    removeEventListener: window.removeEventListener.bind(window),
  };

  // SAFETY: globalThis accepts arbitrary property descriptors for test harness restoration.
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- dynamic globalThis snapshot/restore
  const host = globalThis as Record<string, unknown>;

  const saved = new Map<string, PropertyDescriptor | undefined>();

  for (const [key, value] of Object.entries(members)) {
    saved.set(key, Object.getOwnPropertyDescriptor(host, key));
    Object.defineProperty(host, key, {
      value,
      configurable: true,
      writable: true,
    });
  }

  try {
    return await run();
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(host, key, descriptor);
      else delete host[key];
    }
  }
};
