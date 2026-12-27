// An element under a served `<ui-router>` that connects after `register` defines the tag and before the app assigns a router.
// Each case is a frame of its own, since an element upgrades at `define` once.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { commands } from 'vitest/browser';

import type { EarlyApp, EarlyPage } from './early-subscribers/boot.js';

const path = '/shell/detail';

const entries = {
  static: new URL('./early-subscribers/entry-static.ts', import.meta.url),
  dynamic: new URL('./early-subscribers/entry-dynamic.ts', import.meta.url),
};

const frames: HTMLIFrameElement[] = [];

interface Case extends Omit<EarlyPage, 'app'> {
  entry: keyof typeof entries;
  /** Whether the server draws `<app-nav>` or leaves it a bare tag. */
  server: 'bare' | 'drawn';
}

/** Serves the page into a frame, runs the entry there, and resolves with its booted app. */
const load = async ({ entry, server, ...page }: Case): Promise<EarlyApp> => {
  const documents = await commands.renderSsr(
    [path],
    `early-subscribers/${server}`,
  );

  const frame = document.createElement('iframe');
  frames.push(frame);
  document.body.append(frame);
  // SAFETY: an attached same-origin frame has a window, which carries its realm's globals.
  const view = frame.contentWindow as Window & typeof globalThis;
  view.document.body.setHTMLUnsafe(documents[path] ?? '');
  view.earlyPage = page;
  // vitest routes every `import()` through this wrapper, which it installs in its own frame only.
  Object.assign(view, {
    __vitest_browser_runner__: {
      wrapDynamicImport: <T>(load: () => T): T => load(),
    },
  });

  const script = view.document.createElement('script');
  script.type = 'module';
  script.src = entries[entry].href;

  return new Promise((resolve, reject) => {
    view.addEventListener('error', ({ message }) => {
      reject(new Error(message));
    });
    script.addEventListener('error', () => {
      reject(new Error(`the ${entry} entry did not load`));
    });
    script.addEventListener('load', () => {
      view.earlyPage.app?.then(resolve, reject);
    });
    view.document.head.append(script);
  });
};

/** What `<app-nav>` shows and which router each of its ways of asking gave it. */
const readNav = ({ nav, router }: EarlyApp) => {
  const link = nav.shadowRoot?.querySelector('a');

  return {
    text: link?.textContent.trim(),
    href: link?.getAttribute('href'),
    transitions: nav.transitions.router === router,
    status: nav.status.router === router,
    received: nav.received.map((received) => received === router),
    once: nav.once,
  };
};

/** On the app's router by every way that subscribes; `received` has one call, with no placeholder ahead of it. */
const onAppRouter = {
  href: path,
  transitions: true,
  status: true,
  received: [true],
  once: undefined,
};

afterEach(() => {
  for (const frame of frames.splice(0)) frame.remove();
});

describe('an element that asks for the router before the app assigns one', () => {
  it.each<[string, Case]>([
    [
      'client-only, each module a chunk of its own',
      {
        entry: 'dynamic',
        server: 'bare',
        hydrateSupport: false,
        assignByHand: false,
      },
    ],
    [
      'server-drawn, without lit hydrate support',
      {
        entry: 'dynamic',
        server: 'drawn',
        hydrateSupport: false,
        assignByHand: false,
      },
    ],
    [
      'client-only, in one static entry module',
      {
        entry: 'static',
        server: 'bare',
        hydrateSupport: false,
        assignByHand: false,
      },
    ],
    [
      'client-only, in one static entry module that assigns .uiRouter by hand',
      {
        entry: 'static',
        server: 'bare',
        hydrateSupport: false,
        assignByHand: true,
      },
    ],
    [
      'server-drawn, with lit hydrate support',
      {
        entry: 'dynamic',
        server: 'drawn',
        hydrateSupport: true,
        assignByHand: false,
      },
    ],
  ])('gets the app’s router and follows it: %s', async (_name, options) => {
    const app = await load(options);

    expect(app.before).toBeUndefined();
    expect(app.result.outcome).toBe('adopted');
    // `text` is left out: with hydrate support the link reads `none|active` until the next navigation.
    await vi.waitFor(() => {
      expect(readNav(app)).toMatchObject(onAppRouter);
    });

    await app.router.stateService.go('shell');
    await vi.waitFor(() => {
      expect(readNav(app)).toEqual({ ...onAppRouter, text: 'shell|inactive' });
    });

    await app.router.stateService.go('shell.detail');
    await vi.waitFor(() => {
      expect(readNav(app)).toEqual({
        ...onAppRouter,
        text: 'shell.detail|active',
      });
    });
  });
});
