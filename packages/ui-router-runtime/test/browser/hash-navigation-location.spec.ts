import { afterEach, describe, expect, it, vi } from 'vitest';

import { hashNavigationLocationPlugin } from '../../src/location-hash-navigation.ts';
import { UIRouter } from '../../src/router.ts';
import { urlRulesPlugin } from '../../src/url-rules.ts';

// The hash-navigation location on real Navigation API writes: a frame with a <base href> that is not its path, so a reload can't take the runner with it, and the runner's own window for Back.

const hasNavigationAPI = 'navigation' in window;

const PAGE = '/__hash-navigation-base/page';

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

describe.skipIf(!hasNavigationAPI)('hash-navigation location', () => {
  it('pushes and replaces in the same document, with state on the entry, whatever <base href> says', async () => {
    const win = await openFrame();
    const router = new UIRouter();
    router.plugin(hashNavigationLocationPlugin, { window: win });
    const navigation = win.navigation;
    const length = navigation.entries().length;

    router.urlService!.url('/b', true, { at: 'b' });
    await vi.waitFor(() => expect(win.location.hash).toBe('#/b'));
    expect(navigation.entries()).toHaveLength(length);
    expect(navigation.currentEntry?.getState()).toEqual({ at: 'b' });

    router.urlService!.url('/c', false, { at: 'c' });
    await vi.waitFor(() => expect(win.location.hash).toBe('#/c'));
    expect(navigation.entries()).toHaveLength(length + 1);
    expect(navigation.currentEntry?.getState()).toEqual({ at: 'c' });

    await pause();
    expect(win.loaded).toBe(true);
    expect(win.location.pathname).toBe(PAGE);
    router.dispose();
  });

  // In the runner's own window: a nested frame's history.back() does not traverse in Chromium.
  const setup = async () => {
    history.pushState(null, '', '#/hash-navigation-probe/a');

    const router = new UIRouter();
    router.plugin(hashNavigationLocationPlugin);
    router.plugin(urlRulesPlugin);

    for (const name of ['a', 'b', 'c'])
      router.stateRegistry.register({
        name,
        url: `/hash-navigation-probe/${name}`,
      });

    const synced: string[] = [];

    router.locationService!.onChange((event) => {
      synced.push(router.urlService!.url());
      router.urlService!.sync(event);
    });

    await router.stateService.go('a');

    return { router, synced };
  };

  it('traverses back to the entry a guard-rejected Back leaves, so it stays', async () => {
    const { router, synced } = await setup();

    try {
      await router.stateService.go('b');
      await vi.waitFor(() =>
        expect(location.hash).toBe('#/hash-navigation-probe/b'),
      );
      const left = window.navigation.currentEntry?.key;
      const entries = window.navigation.entries().length;
      router.transitionService.onBefore({ from: 'b' }, () => false);
      synced.length = 0;

      history.back();
      await vi.waitFor(() =>
        expect(synced).toEqual(['/hash-navigation-probe/a']),
      );
      await vi.waitFor(() =>
        expect(window.navigation.currentEntry?.key).toBe(left),
      );
      // The traversal's landing syncs nothing.
      await pause();

      expect(synced).toEqual(['/hash-navigation-probe/a']);
      expect(window.navigation.entries()).toHaveLength(entries);
      expect(location.hash).toBe('#/hash-navigation-probe/b');
      expect(router.globals.current.name).toBe('b');
    } finally {
      router.dispose();
    }
  });

  it('reports a click on a #/x link', async () => {
    const { router } = await setup();
    const link = document.createElement('a');
    link.href = '#/hash-navigation-probe/c';
    document.body.append(link);

    try {
      link.click();
      await vi.waitFor(() => expect(router.globals.current.name).toBe('c'));
      expect(location.hash).toBe('#/hash-navigation-probe/c');
    } finally {
      link.remove();
      router.dispose();
    }
  });
});
