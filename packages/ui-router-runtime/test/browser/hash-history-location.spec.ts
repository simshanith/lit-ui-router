import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  HashHistoryLocationService,
  hashHistoryLocationPlugin,
} from '../../src/location-hash-history.ts';
import { UIRouter } from '../../src/router.ts';
import { urlRulesPlugin } from '../../src/url-rules.ts';

// The hash-history location on real History API writes: a frame with a <base href> that is not its path, so a reload can't take the runner with it, and the runner's own window for Back.

const PAGE = '/__hash-history-base/page';

type Frame = Window & { loaded?: true };

let frame: HTMLIFrameElement | undefined;

afterEach(() => {
  frame?.remove();
  frame = undefined;
});

const openFrame = async (): Promise<Frame> => {
  frame = document.createElement('iframe');

  const loaded = new Promise((resolve) => {
    frame!.addEventListener('load', resolve, { once: true });
  });

  frame.src = `${PAGE}#/a`;
  document.body.append(frame);
  await loaded;

  // An attached iframe has a window; it is same-origin.
  const win: Frame = frame.contentWindow!;
  const base = win.document.createElement('base');
  base.href = '/';
  win.document.head.append(base);
  // A reload would drop this.
  win.loaded = true;

  return win;
};

const pause = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 50));

// history.length stops at 50 in Chromium, which a long run reaches; the Navigation API counts the frame's own entries.
const entryCount = (win: Window): number => {
  // Engines before the Navigation API have no win.navigation.
  const navigation: Navigation | undefined = win.navigation;

  return navigation ? navigation.entries().length : win.history.length;
};

const prefixless = { urlService: { config: { hashPrefix: () => '' } } };

describe('hash-history location with a <base href> that is not the page path', () => {
  it('pushes and replaces in the same document, with state on the entry', async () => {
    const win = await openFrame();
    const service = new HashHistoryLocationService(prefixless, win);
    // Firefox counts the frame's entry after its load.
    await pause();
    const length = entryCount(win);

    expect(service.url('/b', true, { at: 'b' })).toBe('/b');
    expect(entryCount(win)).toBe(length);
    expect(win.history.state).toEqual({ at: 'b' });

    expect(service.url('/c?q=a b', false, { at: 'c' })).toBe('/c?q=a%20b');
    expect(entryCount(win)).toBe(length + 1);
    expect(win.history.state).toEqual({ at: 'c' });

    await pause();
    expect(win.loaded).toBe(true);
    expect(win.location.pathname).toBe(PAGE);
    expect(win.location.hash).toBe('#/c?q=a%20b');
    service.dispose();
  });
});

// In the runner's own window: a nested frame's history.back() does not traverse in Chromium.
describe('hash-history location in the browser', () => {
  const setup = async () => {
    history.pushState(null, '', '#/hash-history-probe/a');

    const router = new UIRouter();
    router.plugin(hashHistoryLocationPlugin);
    router.plugin(urlRulesPlugin);

    for (const name of ['a', 'b', 'c'])
      router.stateRegistry.register({
        name,
        url: `/hash-history-probe/${name}`,
      });

    const synced: string[] = [];

    router.locationService!.onChange((event) => {
      synced.push(router.urlService!.url());
      router.urlService!.sync(event);
    });

    await router.stateService.go('a');

    return { router, synced };
  };

  it('keeps the entry a guard-rejected Back leaves, so a second Back stays in the app', async () => {
    const { router, synced } = await setup();

    try {
      await router.stateService.go('b');
      expect(location.hash).toBe('#/hash-history-probe/b');
      router.transitionService.onBefore({ from: 'b' }, () => false);
      // Firefox drops a removed frame's entries from history.length late.
      await pause();
      const length = history.length;

      for (const round of [1, 2]) {
        synced.length = 0;
        history.back();
        await vi.waitFor(() =>
          expect(synced).toEqual(['/hash-history-probe/a']),
        );
        await vi.waitFor(() =>
          expect(location.hash).toBe('#/hash-history-probe/b'),
        );
        // The rollback's pushState fires no popstate.
        await pause();

        expect({ round, synced, length: history.length }).toEqual({
          round,
          synced: ['/hash-history-probe/a'],
          length,
        });
        expect(router.globals.current.name).toBe('b');
      }
    } finally {
      router.dispose();
    }
  });

  it('reports a click on a #/x link', async () => {
    const { router } = await setup();
    const link = document.createElement('a');
    link.href = '#/hash-history-probe/c';
    document.body.append(link);

    try {
      link.click();
      await vi.waitFor(() => expect(router.globals.current.name).toBe('c'));
      expect(location.hash).toBe('#/hash-history-probe/c');
    } finally {
      link.remove();
      router.dispose();
    }
  });
});
