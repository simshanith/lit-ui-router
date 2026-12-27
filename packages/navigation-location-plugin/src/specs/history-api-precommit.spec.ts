/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import { servicesPlugin, UIRouter } from '@uirouter/core';

import { navigationLocationPlugin } from '../index.js';
import { restoreUrl } from './real-navigation.js';

// The precommit option leaves History API calls to commit first, against the browser's own Navigation API.

const hasPrecommit =
  typeof window !== 'undefined' &&
  'navigation' in window &&
  'NavigationPrecommitController' in window;

// Below the browser project's test timeout, so a wait fails with its own assertion; a hidden page's timers are slow.
const WAIT_TIMEOUT = 10_000;

describe.skipIf(!hasPrecommit)('precommit and History API calls', () => {
  let router: UIRouter;
  let originalHref: string;
  /** The pathname each guard saw. */
  let guarded: string[];

  /** Waits until the router is in a state and the browser has nothing in flight. */
  const settledIn = (name: string) =>
    vi.waitFor(
      () => {
        expect(router.globals.current.name).toBe(name);
        expect(router.globals.transition).toBeFalsy();
        expect(window.navigation.transition).toBeNull();
      },
      { timeout: WAIT_TIMEOUT },
    );

  beforeEach(async () => {
    originalHref = window.location.href;
    guarded = [];
    router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(navigationLocationPlugin, { precommit: true });
    router.stateService.defaultErrorHandler(() => undefined);

    for (const name of ['a', 'b'])
      router.stateRegistry.register({ name, url: `/history-api-${name}` });

    router.transitionService.onBefore({}, () => {
      guarded.push(window.location.pathname);
    });
    router.urlService.listen();
    await router.stateService.go('a');
    await settledIn('a');
    guarded.length = 0;
  });

  afterEach(async () => {
    router.dispose();
    await restoreUrl(originalHref);
  });

  it('leaves history.pushState() to apply at once, then syncs to it', async () => {
    history.pushState({ y: 2 }, '', '/history-api-b');
    const pathname = window.location.pathname;
    const state: unknown = history.state;

    await settledIn('b');

    expect([pathname, state]).toEqual(['/history-api-b', { y: 2 }]);
    // Commit-first: the guard ran with the URL already changed.
    expect(guarded).toEqual(['/history-api-b']);
  });

  it('leaves history.replaceState() to apply at once, also before a pushState()', async () => {
    history.replaceState({ x: 1 }, '');
    const state: unknown = history.state;
    history.pushState(null, '', '/history-api-b');

    await settledIn('b');
    history.back();
    await settledIn('a');

    expect(state).toEqual({ x: 1 });
    expect(history.state).toEqual({ x: 1 });
  });

  it('still runs a link click before its URL commits', async () => {
    const link = document.createElement('a');
    link.href = '/history-api-b';
    document.body.append(link);

    try {
      link.click();
      await settledIn('b');
    } finally {
      link.remove();
    }

    expect(guarded).toEqual(['/history-api-a']);
  });

  it('still takes a fragment navigation, which fires no hashchange', async () => {
    let hashchanges = 0;

    const onHashChange = () => {
      hashchanges++;
    };

    window.addEventListener('hashchange', onHashChange);

    try {
      await window.navigation.navigate('#frag').finished;
    } finally {
      window.removeEventListener('hashchange', onHashChange);
    }

    expect(window.location.hash).toBe('#frag');
    expect(hashchanges).toBe(0);
  });
});
