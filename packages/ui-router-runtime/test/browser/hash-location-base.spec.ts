import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  HashLocationService,
  hashLocationPlugin,
} from '../../src/location-hash.ts';
import { UIRouter } from '../../src/router.ts';
import { urlRulesPlugin } from '../../src/url-rules.ts';

// The hash location on a same-origin page whose <base href> is not its own path, in a frame of its own so a reload can't take the runner with it.

const PAGE = '/__hash-location-base/page';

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

const nextHashChange = (win: Frame): Promise<void> =>
  new Promise((resolve) => {
    win.addEventListener('hashchange', () => resolve(), { once: true });
  });

const prefixless = { urlService: { config: { hashPrefix: () => '' } } };

describe('hash location with a <base href> that is not the page path', () => {
  it('replaces in the same document, and encodes as a hash write does', async () => {
    const win = await openFrame();
    const service = new HashLocationService(prefixless, win);
    const length = win.history.length;

    const replaced = nextHashChange(win);
    expect(service.url('/b')).toBe('/b');
    await replaced;

    expect(win.loaded).toBe(true);
    expect(win.location.pathname).toBe(PAGE);
    expect(win.location.hash).toBe('#/b');
    expect(win.history.length).toBe(length);

    const url = '#/x y/é?q=a b#h';
    service.url(url, false);
    const pushed = win.location.hash;
    service.url('/c');
    service.url(url, true);
    expect(win.location.hash).toBe(pushed);
    expect(service.url()).toBe('/x%20y/%C3%A9?q=a%20b#h');
    expect(win.loaded).toBe(true);
    service.dispose();
  });
});

// In the runner's own window: a nested frame's history.back() does not traverse in Chromium.
describe('hash location rollback', () => {
  it('keeps the entry a guard-rejected Back leaves, so a second Back stays in the app', async () => {
    const win: Frame = window;
    const started = nextHashChange(win);
    win.location.hash = '/hash-probe/a';
    await started;

    const router = new UIRouter();
    router.plugin(hashLocationPlugin, { window: win });
    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'a', url: '/hash-probe/a' });
    router.stateRegistry.register({ name: 'b', url: '/hash-probe/b' });
    const synced: string[] = [];
    router.locationService!.onChange((event) => {
      synced.push(router.urlService!.url());
      router.urlService!.sync(event);
    });

    await router.stateService.go('a');
    // A write's own hashchange syncs, unlike a rollback's.
    const pushed = nextHashChange(win);
    await router.stateService.go('b');
    await pushed;
    await vi.waitFor(() => expect(synced).toEqual(['/hash-probe/b']));
    router.transitionService.onBefore({ from: 'b' }, () => false);
    // Firefox updates history.length after the hashchange.
    await pause();
    const length = win.history.length;

    for (const round of [1, 2]) {
      synced.length = 0;
      win.history.back();
      await vi.waitFor(() => expect(synced).toEqual(['/hash-probe/a']));
      await vi.waitFor(() => expect(win.location.hash).toBe('#/hash-probe/b'));
      // The rollback's own hashchange syncs nothing.
      await pause();

      expect({ round, synced, length: win.history.length }).toEqual({
        round,
        synced: ['/hash-probe/a'],
        length,
      });
      expect(router.globals.current.name).toBe('b');
    }

    router.dispose();
  });
});
