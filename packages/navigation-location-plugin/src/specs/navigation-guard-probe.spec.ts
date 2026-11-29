/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import {
  pushStateLocationPlugin,
  servicesPlugin,
  type Transition,
  UIRouter,
} from '@uirouter/core';

import { navigationLocationPlugin } from '../index.js';
import {
  type GuardedNavigationOptions,
  type PrecommitInterceptOptions,
  GuardedNavigationLocationService,
  installGuardedNavigation,
  supportsPrecommitHandler,
} from './guarded-navigation.js';
import { interceptNavigations, restoreUrl } from './real-navigation.js';

// Probe for the XState → UI-Router spike's URL gaps. Each describe answers one question; results feed the PR, not shipped behaviour.

const hasNavigationAPI =
  typeof window !== 'undefined' && 'navigation' in window;

const hasPrecommit = hasNavigationAPI && supportsPrecommitHandler();

const isWebKit =
  navigator.userAgent.includes('AppleWebKit') &&
  !navigator.userAgent.includes('Chrome');

// Traversals of a child navigable are never cancelable, and specs run in an iframe; Q3 drives a top-level popup instead.
let win: Window = window;

async function openTopLevel(): Promise<Window> {
  const popup = window.open('/probe-top', 'navigation-guard-probe', 'popup');

  if (!popup) throw new Error('popup blocked');
  await vi.waitFor(() => {
    expect(popup.document.readyState).toBe('complete');
    expect(popup.location.pathname).toBe('/probe-top');
  });
  win = popup;
  GuardedNavigationLocationService.target = popup;

  return popup;
}

function closeTopLevel(): void {
  if (win !== window) win.close();
  win = window;
  GuardedNavigationLocationService.target = undefined;
}

interface ProbeInfo {
  event?: { type?: string };
}

interface Custom {
  info?: ProbeInfo;
}

interface Region {
  region: string;
}

interface Probe {
  router: UIRouter;
  /** Pathnames of every committed entry change, in order. */
  committed: string[];
  /** Names of every transition created. */
  started: string[];
  /** States the guard refuses to leave. */
  lockedFrom: Set<string>;
  /** Milliseconds the guard waits before deciding. */
  guardDelay: number;
  /** Pathnames observed while the guard was pending. */
  seenWhileGuarding: string[];
  dispose(): Promise<void>;
}

const pathname = (url: string | null | undefined) =>
  url ? new URL(url).pathname : '';

const index = () => win.navigation.currentEntry?.index ?? -1;

const entryPath = (at: number) => pathname(win.navigation.entries()[at]?.url);

async function settle(router: UIRouter): Promise<void> {
  await vi.waitFor(() => {
    expect(router.globals.transition).toBeFalsy();
  });
  // The Navigation API commits and the core write-back run a task later.
  await new Promise((resolve) => setTimeout(resolve, 50));
}

type Install = (router: UIRouter) => void;

const guardedInstall =
  (
    options: GuardedNavigationOptions<ProbeInfo, Region, Custom> = {},
  ): Install =>
  (router) => {
    installGuardedNavigation(router, options);
  };

async function createProbe(install: Install): Promise<Probe> {
  const originalHref = win.location.href;
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  install(router);
  router.urlService.config.baseHref = () => '/';
  router.stateService.defaultErrorHandler(() => undefined);

  for (const name of ['a', 'b', 'c', 'locked']) {
    router.stateRegistry.register({ name, url: `/probe/${name}` });
  }

  router.stateRegistry.register({
    name: 'redir',
    url: '/probe/redir',
    redirectTo: 'c',
  });

  const committed: string[] = [];

  const onCommit = (event: NavigationCurrentEntryChangeEvent) => {
    // Firefox repeats a traversal's currententrychange in an iframe (#1192); the service skips the repeat too.
    if (
      event.navigationType === 'traverse' &&
      event.from === win.navigation.currentEntry
    ) {
      return;
    }

    committed.push(pathname(win.navigation.currentEntry?.url));
  };

  win.navigation?.addEventListener('currententrychange', onCommit);

  const probe: Probe = {
    router,
    committed,
    started: [],
    lockedFrom: new Set(),
    guardDelay: 20,
    seenWhileGuarding: [],
    async dispose() {
      win.navigation?.removeEventListener('currententrychange', onCommit);
      router.dispose();

      if (win === window) await restoreUrl(originalHref);
    },
  };

  router.transitionService.onCreate({}, (transition: Transition) => {
    probe.started.push(transition.to().name ?? '');
  });

  router.transitionService.onBefore({}, async (transition: Transition) => {
    await new Promise((resolve) => setTimeout(resolve, probe.guardDelay));
    probe.seenWhileGuarding.push(win.location.pathname);
    // SAFETY: the probe's custom() and its navigate() calls are the only writers.
    const custom = transition.options().custom as Custom | undefined;

    if (
      transition.to().name === 'locked' &&
      custom?.info?.event?.type !== 'UNLOCK'
    ) {
      return false;
    }

    return !probe.lockedFrom.has(transition.from().name ?? '');
  });

  router.urlService.listen();
  await router.stateService.go('a');
  await settle(router);
  committed.length = 0;
  probe.started.length = 0;
  probe.seenWhileGuarding.length = 0;

  return probe;
}

const service = (probe: Probe) =>
  // SAFETY: guardedInstall put it there.
  probe.router.locationService as GuardedNavigationLocationService;

const toInfo = (info: ProbeInfo): Custom => ({ info });

describe.skipIf(!hasPrecommit)('Q1: precommitHandler', () => {
  let probe: Probe;

  beforeEach(async () => {
    probe = await createProbe(guardedInstall({ precommit: true }));
  });

  afterEach(() => probe.dispose());

  it('cancels a rejected link click before the URL changes', async () => {
    const before = index();
    const link = document.createElement('a');
    link.href = '/probe/locked';
    document.body.append(link);

    try {
      link.click();
      await settle(probe.router);
    } finally {
      link.remove();
    }

    expect(probe.started).toEqual(['locked']);
    expect(probe.seenWhileGuarding).toEqual(['/probe/a']);
    expect(service(probe).precommitLog).toEqual(['cancelled']);
    expect(probe.committed).toEqual([]);
    expect(win.location.pathname).toBe('/probe/a');
    expect(index()).toBe(before);
    expect(probe.router.globals.current.name).toBe('a');
  });

  it('cancels a rejected navigation.navigate(), rejecting its finished promise', async () => {
    const before = index();
    const { committed, finished } = win.navigation.navigate('/probe/locked');

    await expect(committed).rejects.toMatchObject({ name: 'AbortError' });
    await expect(finished).rejects.toMatchObject({ name: 'AbortError' });
    await settle(probe.router);

    expect(probe.committed).toEqual([]);
    expect(win.location.pathname).toBe('/probe/a');
    expect(index()).toBe(before);
  });

  it('commits an allowed navigation once, after the transition succeeds', async () => {
    const before = index();

    await win.navigation.navigate('/probe/b').finished;
    await settle(probe.router);

    expect(probe.seenWhileGuarding).toEqual(['/probe/a']);
    expect(probe.started).toEqual(['b']);
    expect(service(probe).precommitLog).toEqual(['committed']);
    expect(probe.committed).toEqual(['/probe/b']);
    expect(index()).toBe(before + 1);
    expect(probe.router.globals.current.name).toBe('b');
  });

  it('commits a redirect target with controller.redirect(), in one entry', async () => {
    const before = index();

    await win.navigation.navigate('/probe/redir').finished;
    await settle(probe.router);

    expect(probe.started).toEqual(['redir', 'c']);
    expect(service(probe).precommitLog).toEqual(['redirected']);
    expect(probe.committed).toEqual(['/probe/c']);
    expect(index()).toBe(before + 1);
    expect(probe.router.globals.current.name).toBe('c');
  });
});

describe.skipIf(!hasNavigationAPI)('Q1: precommitHandler support', () => {
  it('reports NavigationPrecommitController', () => {
    console.info(
      `[probe] NavigationPrecommitController: ${supportsPrecommitHandler()}`,
    );
    expect(supportsPrecommitHandler()).toBe(hasPrecommit);
  });
});

describe.skipIf(!hasNavigationAPI)('Q2: info carries the event', () => {
  let probe: Probe | undefined;
  let stopIntercepting: (() => void) | undefined;

  afterEach(async () => {
    stopIntercepting?.();
    stopIntercepting = undefined;
    await probe?.dispose();
    probe = undefined;
  });

  it.skipIf(!hasPrecommit)(
    'passes a guarded edge from navigate() info, before commit',
    async () => {
      probe = await createProbe(
        guardedInstall({ precommit: true, custom: toInfo }),
      );

      await win.navigation.navigate('/probe/locked', {
        info: { event: { type: 'UNLOCK' } },
      }).finished;
      await settle(probe.router);

      expect(probe.router.globals.current.name).toBe('locked');
      expect(probe.committed).toEqual(['/probe/locked']);
    },
  );

  it('passes a guarded edge from navigate() info, after commit', async () => {
    stopIntercepting = interceptNavigations();
    probe = await createProbe(guardedInstall({ custom: toInfo }));

    await win.navigation.navigate('/probe/locked', {
      info: { event: { type: 'UNLOCK' } },
    }).finished;
    await settle(probe.router);

    expect(probe.router.globals.current.name).toBe('locked');
    expect(win.location.pathname).toBe('/probe/locked');
  });

  it('carries info through a redirect', async () => {
    stopIntercepting = interceptNavigations();
    probe = await createProbe(guardedInstall({ custom: toInfo }));
    let seen: Custom | undefined;
    probe.router.transitionService.onSuccess({}, (transition) => {
      // SAFETY: custom() is the only writer.
      seen = transition.options().custom as Custom;
    });

    await win.navigation.navigate('/probe/redir', {
      info: { event: { type: 'GO' } },
    }).finished;
    await settle(probe.router);

    expect(probe.router.globals.current.name).toBe('c');
    expect(seen?.info?.event?.type).toBe('GO');
  });
});

describe.skipIf(!hasNavigationAPI)('Q3: traversals in an iframe', () => {
  let probe: Probe | undefined;
  let stopIntercepting: (() => void) | undefined;

  beforeEach(() => {
    stopIntercepting = interceptNavigations();
  });

  afterEach(async () => {
    stopIntercepting?.();
    await probe?.dispose();
    probe = undefined;
  });

  async function atB(install: Install): Promise<Probe> {
    probe = await createProbe(install);
    await probe.router.stateService.go('b');
    await settle(probe.router);
    probe.committed.length = 0;
    probe.started.length = 0;
    probe.seenWhileGuarding.length = 0;

    return probe;
  }

  it('cannot cancel a back() of a child navigable', async () => {
    const probe = await atB(guardedInstall());
    const from = index();
    let cancelable: boolean | undefined;

    const cancel = (event: NavigateEvent) => {
      cancelable = event.cancelable;
      event.preventDefault();
    };

    win.navigation.addEventListener('navigate', cancel, { once: true });
    await win.navigation.back().finished;
    await settle(probe.router);

    expect(cancelable).toBe(false);
    expect(index()).toBe(from - 1);
  });

  it('undoes a rejected back with traverseTo(), leaving both entries intact', async () => {
    const probe = await atB(guardedInstall({ undoRejectedTraverse: true }));
    probe.lockedFrom.add('b');
    const from = index();

    void win.navigation.back().finished?.catch(() => undefined);
    await settle(probe.router);
    await settle(probe.router);

    expect(probe.router.globals.current.name).toBe('b');
    expect(probe.started).toEqual(['a']);
    expect(probe.committed).toEqual(['/probe/a', '/probe/b']);
    expect(index()).toBe(from);
    expect(entryPath(from - 1)).toBe('/probe/a');
    expect(win.location.pathname).toBe('/probe/b');
  });

  it.skipIf(!hasPrecommit)(
    'refuses a precommitHandler on a traverse',
    async () => {
      const probe = await atB(guardedInstall());
      let refusal: string | undefined;

      const tryPrecommit = (event: NavigateEvent) => {
        try {
          const options: PrecommitInterceptOptions = {
            precommitHandler: () => undefined,
          };

          event.intercept(options);
          refusal = 'none';
        } catch (error) {
          refusal = error instanceof Error ? error.name : String(error);
        }
      };

      win.navigation.addEventListener('navigate', tryPrecommit, {
        once: true,
      });
      await win.navigation.back().finished?.catch(() => undefined);
      await settle(probe.router);

      expect(refusal).toBe('InvalidStateError');
    },
  );
});

describe.skipIf(!hasNavigationAPI)(
  'Q3: traversals in a top-level window',
  () => {
    let probe: Probe | undefined;

    beforeEach(async () => {
      await openTopLevel();
    });

    afterEach(async () => {
      await probe?.dispose();
      probe = undefined;
      closeTopLevel();
    });

    async function atB(install: Install): Promise<Probe> {
      probe = await createProbe(install);
      await probe.router.stateService.go('b');
      await settle(probe.router);
      probe.committed.length = 0;
      probe.started.length = 0;
      probe.seenWhileGuarding.length = 0;

      return probe;
    }

    it('cancels a script back() synchronously with preventDefault()', async () => {
      const probe = await atB(guardedInstall());
      const from = index();
      let cancelable: boolean | undefined;

      const cancel = (event: NavigateEvent) => {
        cancelable = event.cancelable;
        event.preventDefault();
      };

      win.navigation.addEventListener('navigate', cancel, { once: true });

      await expect(win.navigation.back().finished).rejects.toMatchObject({
        name: 'AbortError',
      });
      await settle(probe.router);

      expect(cancelable).toBe(true);
      expect(index()).toBe(from);
      expect(probe.started).toEqual([]);
    });

    it.runIf(isWebKit)(
      'WebKit: aborts the replay traverseTo() after a cancelled traversal',
      async () => {
        const probe = await atB(guardedInstall({ holdTraverse: true }));
        const from = index();

        void win.navigation.back().finished?.catch(() => undefined);
        await vi.waitFor(() => {
          expect(service(probe).precommitLog).toEqual([
            'committed',
            'replay-aborted',
          ]);
        });
        await settle(probe.router);

        expect(index()).toBe(from);
        expect(probe.router.globals.current.name).toBe('a');
      },
    );

    it.skipIf(isWebKit)(
      'holds a back until the guard allows it, then replays it',
      async () => {
        const probe = await atB(guardedInstall({ holdTraverse: true }));
        const from = index();

        void win.navigation.back().finished?.catch(() => undefined);
        await vi.waitFor(() => {
          expect(index()).toBe(from - 1);
        });
        await settle(probe.router);

        expect(probe.seenWhileGuarding).toEqual(['/probe/b']);
        expect(probe.started).toEqual(['a']);
        expect(service(probe).precommitLog).toEqual(['committed']);
        expect(probe.committed).toEqual(['/probe/a']);
        expect(probe.router.globals.current.name).toBe('a');
      },
    );

    it('holds a rejected back, so the URL never changes', async () => {
      const probe = await atB(guardedInstall({ holdTraverse: true }));
      probe.lockedFrom.add('b');
      const from = index();

      void win.navigation.back().finished?.catch(() => undefined);
      await settle(probe.router);
      await settle(probe.router);

      expect(probe.started).toEqual(['a']);
      expect(service(probe).precommitLog).toEqual(['cancelled']);
      expect(probe.committed).toEqual([]);
      expect(index()).toBe(from);
      expect(probe.router.globals.current.name).toBe('b');
    });
  },
);

describe.skipIf(!hasNavigationAPI)('Q4: per-entry navigation.state', () => {
  let probe: Probe | undefined;
  let stopIntercepting: (() => void) | undefined;

  afterEach(async () => {
    stopIntercepting?.();
    await probe?.dispose();
    probe = undefined;
  });

  it('restores a value outside the URL on back and forward', async () => {
    stopIntercepting = interceptNavigations();
    let region = 'left';
    probe = await createProbe(
      guardedInstall({
        entryState: {
          read: () => ({ region }),
          restore: (state) => {
            region = state.region;
          },
        },
      }),
    );
    const atA = index();

    expect(win.navigation.currentEntry?.getState()).toEqual({
      region: 'left',
    });

    region = 'right';
    await probe.router.stateService.go('b');
    await settle(probe.router);

    expect(win.navigation.currentEntry?.getState()).toEqual({
      region: 'right',
    });

    await win.navigation.back().finished;
    await settle(probe.router);

    expect(index()).toBe(atA);
    expect(region).toBe('left');

    await win.navigation.forward().finished;
    await settle(probe.router);

    expect(region).toBe('right');
  });

  it.skipIf(!hasPrecommit)(
    'writes the state to the committed entry under precommit',
    async () => {
      let region = 'left';
      probe = await createProbe(
        guardedInstall({
          precommit: true,
          entryState: {
            read: () => ({ region }),
            restore: () => undefined,
          },
        }),
      );
      const atA = index();
      region = 'right';

      await win.navigation.navigate('/probe/b').finished;
      await settle(probe.router);

      expect(win.navigation.entries()[atA]?.getState()).toEqual({
        region: 'left',
      });
      expect(win.navigation.currentEntry?.getState()).toEqual({
        region: 'right',
      });
    },
  );
});

describe.skipIf(!hasNavigationAPI)(
  "Q5: core's urlRouter.update() write-back",
  () => {
    let probe: Probe | undefined;
    let stopIntercepting: (() => void) | undefined;

    beforeEach(() => {
      stopIntercepting = interceptNavigations();
    });

    afterEach(async () => {
      stopIntercepting?.();
      await probe?.dispose();
      probe = undefined;
    });

    const shipped: Install = (router) => {
      router.plugin(navigationLocationPlugin);
    };

    const pushState: Install = (router) => {
      router.plugin(pushStateLocationPlugin);
    };

    it('navigation plugin: puts the URL back after a rejected navigate(), leaving a duplicate entry', async () => {
      probe = await createProbe(shipped);
      const before = index();

      await win.navigation.navigate('/probe/locked').finished;
      await settle(probe.router);

      expect(probe.seenWhileGuarding).toEqual(['/probe/locked']);
      expect(probe.committed).toEqual(['/probe/locked', '/probe/a']);
      expect(win.location.pathname).toBe('/probe/a');
      expect(index()).toBe(before + 1);
      expect(entryPath(before)).toBe('/probe/a');
    });

    it('navigation plugin: a rejected back rewrites the entry it landed on', async () => {
      probe = await createProbe(shipped);
      await probe.router.stateService.go('b');
      await settle(probe.router);
      probe.lockedFrom.add('b');
      const from = index();

      await win.navigation.back().finished;
      await settle(probe.router);

      expect(probe.router.globals.current.name).toBe('b');
      expect(win.location.pathname).toBe('/probe/b');
      expect(index()).toBe(from - 1);
      expect(entryPath(from - 1)).toBe('/probe/b');
    });

    it('pushState plugin: puts the URL back after a rejected pushState + sync()', async () => {
      probe = await createProbe(pushState);
      const length = history.length;

      history.pushState(null, '', '/probe/locked');
      probe.router.urlService.sync();
      await settle(probe.router);

      expect(win.location.pathname).toBe('/probe/a');
      expect(history.length).toBe(length + 1);
    });

    it('pushState plugin: a rejected back rewrites the entry it landed on', async () => {
      probe = await createProbe(pushState);
      await probe.router.stateService.go('b');
      await settle(probe.router);
      probe.lockedFrom.add('b');
      const from = index();

      history.back();
      await vi.waitFor(() => {
        expect(probe!.started).toContain('a');
      });
      await settle(probe.router);

      expect(probe.router.globals.current.name).toBe('b');
      expect(win.location.pathname).toBe('/probe/b');
      expect(index()).toBe(from - 1);
      expect(entryPath(from - 1)).toBe('/probe/b');
    });
  },
);
