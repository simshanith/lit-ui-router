/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import type { Transition, UIRouter } from '@uirouter/core';

import type { NavigationLocationPluginOptions } from '../index.js';
import { interceptNavigations, restoreUrl } from './real-navigation.js';

// The precommit option against the browser's own Navigation API: foreign pushes and replaces run their transition before the URL commits. Not a spec file: each variant's spec file registers these.

/** A router and the navigation location the precommit specs run against. */
export interface PrecommitVariant {
  name: string;
  /** Builds the router and installs its navigation location, with these options, under the base href. */
  router(options: NavigationLocationPluginOptions, baseHref: string): UIRouter;
  /** Installs the traversal rollback, where the location has none of its own. */
  rollback?(router: UIRouter): void;
  /** Whether a rejected commit-first navigation is traversed back from, in place of core's replace, without `rollback`. */
  rollsBack: boolean;
  /** `false` while the service loses the URL of a newer transition to the precommitted URL. */
  sameUrlTakeover?: false;
}

const hasPrecommit =
  typeof window !== 'undefined' &&
  'navigation' in window &&
  'NavigationPrecommitController' in window;

// Below the browser project's test timeout, so a wait fails with its own assertion; a hidden page's timers are slow.
const WAIT_TIMEOUT = 10_000;

const pathname = (url: string | null | undefined) =>
  url ? new URL(url).pathname : '';

const index = () => window.navigation.currentEntry?.index ?? -1;

const entries = () => window.navigation.entries().length;

const entryPath = (at: number) =>
  pathname(window.navigation.entries()[at]?.url);

/** Registers the precommit specs for one variant. */
export function describePrecommit(variant: PrecommitVariant): void {
  describe.skipIf(!hasPrecommit)(variant.name, () => precommitSpecs(variant));
}

function precommitSpecs(variant: PrecommitVariant): void {
  let router: UIRouter;
  let originalHref: string;
  /** Pathnames of every committed entry change, in order. */
  let commits: string[];
  /** Pathnames of every navigation started, committed or not, in order. */
  let navigated: string[];
  /** Names of every transition created. */
  let started: string[];
  /** Transitions created and not settled yet; core leaves globals.transition unset while onBefore hooks run. */
  let running: Set<Transition>;
  /** The pathname each guard saw. */
  let guarded: string[];
  /** States the guard refuses to leave. */
  let lockedFrom: Set<string>;
  const cleanups: (() => void)[] = [];

  const onCommit = (event: NavigationCurrentEntryChangeEvent) => {
    // Firefox repeats a traversal's currententrychange in an iframe (#1192); the service skips the repeat too.
    if (
      event.navigationType === 'traverse' &&
      event.from === window.navigation.currentEntry
    ) {
      return;
    }

    commits.push(window.location.pathname);
  };

  const onNavigate = (event: NavigateEvent) =>
    void navigated.push(pathname(event.destination.url));

  /** Resolves with the error of the next navigation that fails. */
  const nextNavigateError = () =>
    new Promise<unknown>((resolve) =>
      window.navigation.addEventListener(
        'navigateerror',
        (event) => resolve(event.error),
        { once: true },
      ),
    );

  /** Waits until this many entry changes have committed since the last reset. */
  const committedTimes = (count: number) =>
    vi.waitFor(() => expect(commits.length).toBeGreaterThanOrEqual(count), {
      timeout: WAIT_TIMEOUT,
    });

  /** Waits until neither the router nor the browser has anything in flight. */
  async function settle(): Promise<void> {
    // Core's put-back is chained on the transition's promise, so it has started navigating by the next task.
    await new Promise((resolve) => setTimeout(resolve));
    await vi.waitFor(
      () => {
        expect(running.size).toBe(0);
        expect(router.globals.transition).toBeFalsy();
        expect(window.navigation.transition).toBeNull();
      },
      { timeout: WAIT_TIMEOUT },
    );
  }

  async function startRouter(
    options: NavigationLocationPluginOptions = {},
    install?: (router: UIRouter) => void,
    baseHref = '/',
  ): Promise<void> {
    router = variant.router({ precommit: true, ...options }, baseHref);
    install?.(router);
    router.stateService.defaultErrorHandler(() => undefined);

    for (const name of ['a', 'b', 'c', 'locked']) {
      router.stateRegistry.register({ name, url: `/precommit-${name}` });
    }

    router.stateRegistry.register({
      name: 'redir',
      url: '/precommit-redir',
      redirectTo: 'c',
    });

    router.transitionService.onCreate({}, (transition: Transition) => {
      started.push(transition.to().name ?? '');
      running.add(transition);
      const settled = () => void running.delete(transition);
      transition.promise.then(settled, settled);
    });

    router.transitionService.onBefore({}, async (transition: Transition) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      guarded.push(window.location.pathname);

      return (
        transition.to().name !== 'locked' &&
        !lockedFrom.has(transition.from().name ?? '')
      );
    });

    router.urlService.listen();
    await router.stateService.go('a');
    await committedTimes(1);
    await settle();
    commits.length = 0;
    navigated.length = 0;
    started.length = 0;
    guarded.length = 0;
  }

  beforeEach(() => {
    originalHref = window.location.href;
    commits = [];
    navigated = [];
    started = [];
    guarded = [];
    running = new Set();
    lockedFrom = new Set();
    window.navigation.addEventListener('currententrychange', onCommit);
    window.navigation.addEventListener('navigate', onNavigate);
  });

  afterEach(async () => {
    window.navigation.removeEventListener('currententrychange', onCommit);
    window.navigation.removeEventListener('navigate', onNavigate);

    for (const cleanup of cleanups.splice(0)) cleanup();
    router.dispose();
    await restoreUrl(originalHref);
  });

  it('cancels a rejected link click before its URL commits', async () => {
    await startRouter();
    const [at, length] = [index(), entries()];
    const link = document.createElement('a');
    link.href = '/precommit-locked';
    document.body.append(link);
    cleanups.push(() => link.remove());

    const failed = nextNavigateError();
    link.click();

    await expect(failed).resolves.toMatchObject({ name: 'AbortError' });
    await settle();

    expect(started).toEqual(['locked']);
    expect(guarded).toEqual(['/precommit-a']);
    expect(navigated).toEqual(['/precommit-locked']);
    expect(commits).toEqual([]);
    expect(window.location.pathname).toBe('/precommit-a');
    expect([index(), entries()]).toEqual([at, length]);
    expect(router.globals.current.name).toBe('a');
  });

  it('cancels a rejected navigation.navigate(), rejecting its promises with an AbortError', async () => {
    await startRouter();
    const [at, length] = [index(), entries()];

    const { committed, finished } =
      window.navigation.navigate('/precommit-locked');

    await expect(committed).rejects.toMatchObject({ name: 'AbortError' });
    await expect(finished).rejects.toMatchObject({ name: 'AbortError' });
    await settle();

    expect(navigated).toEqual(['/precommit-locked']);
    expect(commits).toEqual([]);
    expect(window.location.pathname).toBe('/precommit-a');
    expect([index(), entries()]).toEqual([at, length]);
    expect(router.globals.current.name).toBe('a');
  });

  it('cancels a navigation whose transition is ignored', async () => {
    await startRouter();
    // A state's own rule starts nothing at its URL, so a second URL for the state the router is on is what gets ignored.
    router.urlService.rules.when('/precommit-alias', () => ({ state: 'a' }));
    const [at, length] = [index(), entries()];

    const { committed } = window.navigation.navigate('/precommit-alias');

    await expect(committed).rejects.toMatchObject({ name: 'AbortError' });
    await settle();

    expect(started).toEqual(['a']);
    expect(commits).toEqual([]);
    expect(window.location.pathname).toBe('/precommit-a');
    expect([index(), entries()]).toEqual([at, length]);
    expect(router.globals.current.name).toBe('a');
  });

  it('commits an allowed navigation once, after its transition succeeds', async () => {
    await startRouter();
    const at = index();

    await window.navigation.navigate('/precommit-b').finished;
    await settle();

    expect(guarded).toEqual(['/precommit-a']);
    expect(started).toEqual(['b']);
    expect(commits).toEqual(['/precommit-b']);
    expect(index()).toBe(at + 1);
    expect(router.globals.current.name).toBe('b');
  });

  it('commits an allowed replace in place of the current entry', async () => {
    await startRouter();
    const [at, length] = [index(), entries()];

    await window.navigation.navigate('/precommit-b', { history: 'replace' })
      .finished;
    await settle();

    expect(started).toEqual(['b']);
    expect(commits).toEqual(['/precommit-b']);
    expect([index(), entries()]).toEqual([at, length]);
    expect(router.globals.current.name).toBe('b');
  });

  it('commits a redirect target as the single entry, through controller.redirect()', async () => {
    await startRouter();
    const at = index();

    await window.navigation.navigate('/precommit-redir').finished;
    await settle();

    expect(started).toEqual(['redir', 'c']);
    expect(commits).toEqual(['/precommit-c']);
    expect(index()).toBe(at + 1);
    expect(entryPath(at)).toBe('/precommit-a');
    expect(entryPath(at + 1)).toBe('/precommit-c');
    expect(router.globals.current.name).toBe('c');
  });

  it('commits the target of a string url rule as the single entry', async () => {
    await startRouter();
    router.urlService.rules.when('/precommit-old', '/precommit-b');
    const at = index();

    await window.navigation.navigate('/precommit-old').finished;
    await settle();

    expect(started).toEqual(['b']);
    expect(commits).toEqual(['/precommit-b']);
    expect(index()).toBe(at + 1);
    expect(router.globals.current.name).toBe('b');
  });

  it('lets a newer navigation supersede one whose guard is pending', async () => {
    await startRouter();
    const at = index();

    const first = window.navigation.navigate('/precommit-c');
    const second = window.navigation.navigate('/precommit-b');

    await expect(first.committed).rejects.toMatchObject({ name: 'AbortError' });
    await second.finished;
    await settle();

    expect(commits).toEqual(['/precommit-b']);
    expect(index()).toBe(at + 1);
    expect(router.globals.current.name).toBe('b');
  });

  it('lets a newer transition that settles first take over, navigating to its URL', async () => {
    await startRouter();
    router.stateRegistry.register({ name: 'slow', url: '/precommit-slow' });
    router.transitionService.onStart(
      { to: 'slow' },
      () => new Promise((resolve) => setTimeout(resolve, 200)),
    );
    const at = index();

    const slow = window.navigation.navigate('/precommit-slow');
    await vi.waitFor(() => expect(started).toEqual(['slow']));
    const newer = router.stateService.go('b');

    await expect(slow.committed).rejects.toMatchObject({ name: 'AbortError' });
    await newer;
    await committedTimes(1);
    await settle();

    expect(commits).toEqual(['/precommit-b']);
    expect(index()).toBe(at + 1);
    expect(router.globals.current.name).toBe('b');
  });

  // The plugin's fix is its own change; until both are in, the variant that lacks it skips this.
  it.skipIf(variant.sameUrlTakeover === false)(
    'commits the URL when a newer transition to the same URL takes over',
    async () => {
      await startRouter();
      let release = () => {};
      const gate = new Promise<void>((resolve) => (release = resolve));
      router.stateRegistry.register({
        name: 'slow',
        url: '/precommit-slow',
        params: { extra: null },
      });
      router.transitionService.onStart(
        { to: 'slow' },
        (transition: Transition) =>
          transition.params().extra ? undefined : gate,
      );
      const at = index();

      const slow = window.navigation.navigate('/precommit-slow');
      await vi.waitFor(() => expect(router.globals.transition).toBeTruthy());
      const newer = router.stateService.go('slow', { extra: '1' });

      await expect(slow.committed).rejects.toMatchObject({
        name: 'AbortError',
      });
      await newer;
      release();
      await committedTimes(1);
      await settle();

      expect(commits).toEqual(['/precommit-slow']);
      expect(index()).toBe(at + 1);
      expect(router.globals.current.name).toBe('slow');
      expect(router.globals.params.extra).toBe('1');
    },
  );

  it('commits a URL whose url rule starts no transition, leaving the router where it is', async () => {
    await startRouter();
    router.urlService.rules.when('/precommit-noop', () => undefined);
    const at = index();

    await window.navigation.navigate('/precommit-noop').finished;
    await settle();

    expect(started).toEqual([]);
    expect(commits).toEqual(['/precommit-noop']);
    expect(index()).toBe(at + 1);
    expect(router.globals.current.name).toBe('a');
  });

  it('cancels a navigation whose url rules keep rewriting its URL', async () => {
    await startRouter();
    router.urlService.rules.when('/precommit-ping', '/precommit-pong');
    router.urlService.rules.when('/precommit-pong', '/precommit-ping');
    const [at, length] = [index(), entries()];

    const { committed } = window.navigation.navigate('/precommit-ping');

    await expect(committed).rejects.toMatchObject({ name: 'AbortError' });
    await settle();

    expect(commits).toEqual([]);
    expect([index(), entries()]).toEqual([at, length]);
    expect(window.location.pathname).toBe('/precommit-a');
  });

  it('releases its transition watcher when a url rule throws during the sync', async () => {
    await startRouter();
    const hooks = router.transitionService.getHooks('onCreate').length;
    router.urlService.rules.when('/precommit-throws', () => {
      throw new Error('rule failed');
    });
    const at = index();

    const { committed } = window.navigation.navigate('/precommit-throws');

    await expect(committed).rejects.toThrow('rule failed');
    await settle();

    expect(router.transitionService.getHooks('onCreate')).toHaveLength(hooks);
    expect(commits).toEqual([]);
    expect(index()).toBe(at);
  });

  it('releases its transition watcher as soon as the navigation is aborted', async () => {
    await startRouter();
    cleanups.push(interceptNavigations());
    router.stateRegistry.register({ name: 'slow', url: '/precommit-slow' });
    router.transitionService.onStart(
      { to: 'slow' },
      () => new Promise((resolve) => setTimeout(resolve, 200)),
    );
    let slowSettled = false;
    const markSettled = () => void (slowSettled = true);
    router.transitionService.onSuccess({ to: 'slow' }, markSettled);
    router.transitionService.onError({ to: 'slow' }, markSettled);
    const hooks = router.transitionService.getHooks('onCreate').length;

    const slow = window.navigation.navigate('/precommit-slow');
    await vi.waitFor(() => expect(started).toEqual(['slow']));
    expect(router.transitionService.getHooks('onCreate')).toHaveLength(
      hooks + 1,
    );
    // A URL no rule matches is left to the browser; its navigate() aborts the precommitted navigation synchronously.
    const elsewhere = window.navigation.navigate('/precommit-elsewhere');

    expect(router.transitionService.getHooks('onCreate')).toHaveLength(hooks);
    expect(slowSettled).toBe(false);
    await expect(slow.committed).rejects.toMatchObject({ name: 'AbortError' });
    await elsewhere.finished;
    // The router's own transition runs on; let it settle before the router is disposed.
    await vi.waitFor(() => expect(slowSettled).toBe(true));
    await settle();
  });

  it('commits a redirect target with its query and hash as the single entry', async () => {
    await startRouter();
    router.stateRegistry.register({ name: 'p', url: '/precommit-p?x' });
    router.stateRegistry.register({
      name: 'redir-p',
      url: '/precommit-redir-p',
      redirectTo: { state: 'p', params: { x: '1', '#': 'frag' } },
    });
    const at = index();

    await window.navigation.navigate('/precommit-redir-p').finished;
    await settle();

    expect(commits).toEqual(['/precommit-p']);
    expect(index()).toBe(at + 1);
    expect(window.location.search).toBe('?x=1');
    expect(window.location.hash).toBe('#frag');
    expect(router.globals.params.x).toBe('1');
  });

  it('commits a redirect target below a base href as the single entry', async () => {
    await startRouter({}, undefined, '/precommit-base/');
    const at = index();

    await window.navigation.navigate('/precommit-base/precommit-redir')
      .finished;
    await settle();

    expect(started).toEqual(['redir', 'c']);
    expect(commits).toEqual(['/precommit-base/precommit-c']);
    expect(index()).toBe(at + 1);
    expect(router.globals.current.name).toBe('c');
  });

  it('cancels a rejected push with the traversal rollback on, leaving history alone', async () => {
    await startRouter({}, variant.rollback);
    const [at, length] = [index(), entries()];

    const { committed } = window.navigation.navigate('/precommit-locked');

    await expect(committed).rejects.toMatchObject({ name: 'AbortError' });
    await settle();

    expect(commits).toEqual([]);
    expect([index(), entries()]).toEqual([at, length]);
    expect(window.location.pathname).toBe('/precommit-a');
    expect(router.globals.current.name).toBe('a');
  });

  it("leaves the router's own navigations to commit as before", async () => {
    await startRouter();
    const at = index();

    await router.stateService.go('b');
    await committedTimes(1);
    await settle();

    expect(commits).toEqual(['/precommit-b']);
    expect(index()).toBe(at + 1);
  });

  describe('on a URL that is not the router’s', () => {
    // The plugin leaves the navigation alone, so the app's own listener keeps it same-document.
    beforeEach(() => {
      cleanups.push(interceptNavigations());
    });

    it('leaves a URL only the otherwise rule matches to the browser', async () => {
      await startRouter();
      router.urlService.rules.otherwise({ state: 'c' });

      await window.navigation.navigate('/precommit-elsewhere').finished;
      await settle();

      expect(guarded[0]).toBe('/precommit-elsewhere');
      expect(commits[0]).toBe('/precommit-elsewhere');
    });

    it('leaves a URL outside the base href to the browser', async () => {
      await startRouter({}, undefined, '/precommit-base/');
      expect(window.location.pathname).toBe('/precommit-base/precommit-a');

      await window.navigation.navigate('/precommit-b').finished;
      await settle();

      expect(guarded[0]).toBe('/precommit-b');
      expect(commits[0]).toBe('/precommit-b');
    });
  });

  it('takes a URL the otherwise rule matches when another rule matches it too', async () => {
    await startRouter();
    router.urlService.rules.otherwise({ state: 'c' });
    const at = index();

    await window.navigation.navigate('/precommit-b').finished;
    await settle();

    expect(guarded).toEqual(['/precommit-a']);
    expect(commits).toEqual(['/precommit-b']);
    expect(index()).toBe(at + 1);
  });

  it('takes a URL inside a base href', async () => {
    await startRouter({}, undefined, '/precommit-base/');

    await window.navigation.navigate('/precommit-base/precommit-b').finished;
    await settle();

    expect(guarded).toEqual(['/precommit-base/precommit-a']);
    expect(commits).toEqual(['/precommit-base/precommit-b']);
    expect(router.globals.current.name).toBe('b');
  });

  describe('without NavigationPrecommitController', () => {
    let descriptor: PropertyDescriptor | undefined;

    beforeEach(() => {
      descriptor = Object.getOwnPropertyDescriptor(
        window,
        'NavigationPrecommitController',
      );
      Reflect.deleteProperty(window, 'NavigationPrecommitController');
      // The plugin leaves the navigation alone, so the app's own listener keeps it same-document.
      cleanups.push(interceptNavigations());
    });

    afterEach(() => {
      if (descriptor) {
        Object.defineProperty(
          window,
          'NavigationPrecommitController',
          descriptor,
        );
      }
    });

    it('commits first, as without the option, and the URL is put back', async () => {
      await startRouter();
      const at = index();

      await window.navigation.navigate('/precommit-locked').finished;
      await committedTimes(2);
      await settle();

      expect(guarded).toEqual(['/precommit-locked']);
      expect(commits).toEqual(['/precommit-locked', '/precommit-a']);
      // Core's replace stays on the pushed entry; a traversal returns to the one before it.
      expect(index()).toBe(variant.rollsBack ? at : at + 1);
      expect(window.location.pathname).toBe('/precommit-a');
      expect(router.globals.current.name).toBe('a');
    });

    it('syncs an allowed navigation once, at commit', async () => {
      await startRouter();

      await window.navigation.navigate('/precommit-b').finished;
      await settle();

      expect(guarded).toEqual(['/precommit-b']);
      expect(started).toEqual(['b']);
      expect(router.globals.current.name).toBe('b');
    });
  });

  it("hands interceptTraverse's handler the traversal's transition after precommitted pushes", async () => {
    const handled: (string | undefined)[] = [];
    await startRouter({
      interceptTraverse: () => ({
        handler(transition) {
          handled.push(transition?.to().name);
        },
      }),
    });
    await window.navigation.navigate('/precommit-b').finished;
    await window.navigation.navigate('/precommit-c').finished;
    await settle();
    started.length = 0;

    await window.navigation.back().finished;
    await settle();

    expect(started).toEqual(['b']);
    expect(handled).toEqual(['b']);
    expect(router.globals.current.name).toBe('b');
    expect(window.location.pathname).toBe('/precommit-b');
  });

  it('lets the traversal rollback return to a precommitted entry', async () => {
    await startRouter({}, variant.rollback);
    await window.navigation.navigate('/precommit-b').finished;
    await settle();
    const at = index();
    lockedFrom.add('b');
    commits.length = 0;

    void window.navigation.back().finished?.catch(() => undefined);
    await committedTimes(2);
    await settle();

    expect(commits).toEqual(['/precommit-a', '/precommit-b']);
    expect(index()).toBe(at);
    expect(router.globals.current.name).toBe('b');
    expect(entryPath(at - 1)).toBe('/precommit-a');
    expect(entryPath(at)).toBe('/precommit-b');
    expect(window.location.pathname).toBe('/precommit-b');
  });
}
