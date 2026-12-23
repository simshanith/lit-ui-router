import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { hashNavigationLocationPlugin } from '../../src/location-hash-navigation.ts';
import { navigationPrecommit } from '../../src/location-navigation-precommit.ts';
import { UIRouter } from '../../src/router.ts';
import type { Transition } from '../../src/transition.ts';
import { urlRulesPlugin } from '../../src/url-rules.ts';

// The precommit option on fragment navigations, against the browser's own Navigation API; the path location's cases run from ui-router-navigation-location-plugin's precommit specs.

const hasPrecommit =
  'navigation' in window && 'NavigationPrecommitController' in window;

// Below the test timeout, so a wait fails with its own assertion; a hidden page's timers are slow.
const WAIT_TIMEOUT = 10_000;

const index = () => window.navigation.currentEntry?.index ?? -1;

const entries = () => window.navigation.entries().length;

describe.skipIf(!hasPrecommit)('hash-navigation location precommit', () => {
  let router: UIRouter;
  /** The fragment of every committed entry change, in order. */
  let commits: string[];
  /** Names of every transition created. */
  let started: string[];
  /** The fragment each guard saw. */
  let guarded: string[];
  /** Transitions created and not settled yet. */
  let running: Set<Transition>;

  const onCommit = () => void commits.push(location.hash);

  /** Waits until neither the router nor the browser has anything in flight. */
  const settle = () =>
    vi.waitFor(
      () => {
        expect(running.size).toBe(0);
        expect(window.navigation.transition).toBeNull();
      },
      { timeout: WAIT_TIMEOUT },
    );

  beforeEach(async () => {
    commits = [];
    started = [];
    guarded = [];
    running = new Set();
    history.pushState(null, '', '#/hash-precommit/a');

    router = new UIRouter();
    router.plugin(hashNavigationLocationPlugin, {
      precommit: navigationPrecommit,
    });
    router.plugin(urlRulesPlugin);
    router.stateService.defaultErrorHandler(() => undefined);

    for (const name of ['a', 'b', 'c', 'locked'])
      router.stateRegistry.register({ name, url: `/hash-precommit/${name}` });

    router.stateRegistry.register({
      name: 'redir',
      url: '/hash-precommit/redir',
      redirectTo: 'c',
    });

    router.transitionService.onCreate({}, (transition) => {
      started.push(transition.to().name ?? '');
      running.add(transition);
      const settled = () => void running.delete(transition);
      transition.promise.then(settled, settled);
    });

    router.transitionService.onBefore({}, async (transition) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      guarded.push(location.hash);

      return transition.to().name !== 'locked';
    });

    router.urlService!.listen();
    await router.stateService.go('a');
    await settle();
    started.length = 0;
    guarded.length = 0;
    window.navigation.addEventListener('currententrychange', onCommit);
  });

  afterEach(() => {
    window.navigation.removeEventListener('currententrychange', onCommit);
    router.dispose();
  });

  it('cancels a rejected #/x link click before its fragment commits', async () => {
    const [at, length] = [index(), entries()];
    const link = document.createElement('a');
    link.href = '#/hash-precommit/locked';
    document.body.append(link);

    const failed = new Promise<unknown>((resolve) =>
      window.navigation.addEventListener(
        'navigateerror',
        (event) => resolve(event.error),
        { once: true },
      ),
    );

    try {
      link.click();

      await expect(failed).resolves.toMatchObject({ name: 'AbortError' });
      await settle();
    } finally {
      link.remove();
    }

    expect(started).toEqual(['locked']);
    expect(guarded).toEqual(['#/hash-precommit/a']);
    expect(commits).toEqual([]);
    expect(location.hash).toBe('#/hash-precommit/a');
    expect([index(), entries()]).toEqual([at, length]);
    expect(router.globals.current.name).toBe('a');
  });

  it('commits an allowed fragment navigation once, after its transition succeeds', async () => {
    const at = index();

    await window.navigation.navigate('#/hash-precommit/b').finished;
    await settle();

    expect(guarded).toEqual(['#/hash-precommit/a']);
    expect(started).toEqual(['b']);
    expect(commits).toEqual(['#/hash-precommit/b']);
    expect(index()).toBe(at + 1);
    expect(router.globals.current.name).toBe('b');
  });

  it('commits a redirect target as the single entry, on the page path', async () => {
    const at = index();
    const page = location.pathname + location.search;

    await window.navigation.navigate('#/hash-precommit/redir').finished;
    await settle();

    expect(started).toEqual(['redir', 'c']);
    expect(commits).toEqual(['#/hash-precommit/c']);
    expect(index()).toBe(at + 1);
    expect(location.pathname + location.search).toBe(page);
    expect(router.globals.current.name).toBe('c');
  });

  it('leaves history.pushState() to apply at once, then syncs to it', async () => {
    history.pushState({ y: 2 }, '', '#/hash-precommit/b');
    const hash = location.hash;
    const state: unknown = history.state;

    await vi.waitFor(() => expect(router.globals.current.name).toBe('b'), {
      timeout: WAIT_TIMEOUT,
    });
    await settle();

    expect([hash, state]).toEqual(['#/hash-precommit/b', { y: 2 }]);
    // Commit-first: the guard ran with the fragment already changed.
    expect(guarded).toEqual(['#/hash-precommit/b']);
    expect(commits).toEqual(['#/hash-precommit/b']);
  });

  it('leaves history.replaceState() to apply at once, also before a pushState()', async () => {
    history.replaceState({ x: 1 }, '');
    const state: unknown = history.state;
    history.pushState(null, '', '#/hash-precommit/b');

    await vi.waitFor(() => expect(router.globals.current.name).toBe('b'), {
      timeout: WAIT_TIMEOUT,
    });
    await settle();
    history.back();
    await vi.waitFor(() => expect(router.globals.current.name).toBe('a'), {
      timeout: WAIT_TIMEOUT,
    });
    await settle();

    expect(state).toEqual({ x: 1 });
    expect(history.state).toEqual({ x: 1 });
  });
});
