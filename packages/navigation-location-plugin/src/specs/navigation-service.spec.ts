/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import {
  type LocationPlugin,
  servicesPlugin,
  type Transition,
  UIRouter,
} from '@uirouter/core';
import type { Mock } from 'vitest';
import {
  NavigationLocationService,
  navigationLocationPlugin,
  type NavigationLocationPluginOptions,
} from '../index.js';

// These specs assert what this plugin *passes to* the Navigation API — the
// listener registration, and the arguments of `navigation.navigate()`. They
// used to spy on the real `window.navigation` and therefore booted Chromium to
// call a mock; the `_navigation()` seam lets the same stub sit one layer
// earlier, so they run in happy-dom. Real round-trips through the Navigation
// API stay in index.spec.ts, in the browser project.

interface StubNavigation {
  addEventListener: Mock<
    (type: string, listener: (event: NavigateEvent) => void) => void
  >;
  removeEventListener: ReturnType<typeof vi.fn>;
  navigate: ReturnType<typeof vi.fn>;
  currentEntry?: NavigationHistoryEntry | null;
}

type NavigationStub = Navigation & StubNavigation;

function navigationStub(fake: StubNavigation): NavigationStub {
  // SAFETY: the service touches only addEventListener, removeEventListener, navigate and currentEntry.
  return fake as NavigationStub;
}

let stub: NavigationStub;

/**
 * The spec file's "testable subclass" idiom, extended to the seam: reads the
 * stub from module scope so it is available during `super()`, and exposes the
 * protected `_set`.
 */
class TestableService extends NavigationLocationService {
  protected override _navigation(): Navigation {
    return stub;
  }

  testSet(
    state: { key: string } | null,
    title: string,
    url: string,
    replace: boolean,
  ): void {
    this._set(state, title, url, replace);
  }
}

const quietListeners: Pick<
  Navigation,
  'addEventListener' | 'removeEventListener'
> = { addEventListener: () => {}, removeEventListener: () => {} };

// SAFETY: a service touches only addEventListener and removeEventListener while it is constructed.
const quietNavigation = quietListeners as Navigation;

class QuietService extends NavigationLocationService {
  protected override _navigation(): Navigation {
    return quietNavigation;
  }
}

/** A router another service serves, so its navigations pass isUIRouterNavigateEvent but are not this service's. */
function otherServedRouter(): UIRouter {
  const other = new UIRouter();
  new QuietService(other);

  return other;
}

function createTestRouter(baseHref = '/'): UIRouter {
  const router = new UIRouter();
  router.urlService.config.baseHref = () => baseHref;

  return router;
}

/** The `navigate` listener the service registered, as the stub recorded it. */
function registeredInterceptor(): (event: NavigateEvent) => void {
  const call = stub.addEventListener.mock.calls.find(
    ([type]) => type === 'navigate',
  );

  if (!call) throw new Error('no navigate listener registered');

  return call[1];
}

/** The `currententrychange` listener the service registered, as the stub recorded it. */
function registeredEntryChangeListener(): (
  event: NavigationCurrentEntryChangeEvent,
) => void {
  const call = stub.addEventListener.mock.calls.find(
    ([type]) => type === 'currententrychange',
  );

  if (!call) throw new Error('no currententrychange listener registered');

  // SAFETY: the stub types every listener as a navigate listener; this one was registered for currententrychange.
  return call[1] as (event: Event) => void;
}

interface FakeCurrentEntryChangeEvent {
  navigationType: NavigationType;
  from: NavigationHistoryEntry;
}

function fakeCurrentEntryChangeEvent(
  fake: FakeCurrentEntryChangeEvent,
): NavigationCurrentEntryChangeEvent {
  // SAFETY: the service reads only navigationType and from off a currententrychange event.
  return fake as NavigationCurrentEntryChangeEvent;
}

/** The transition a stubbed URL sync started, once it has run. */
interface UrlSync {
  done?: Promise<unknown>;
}

interface FakeNavigateEvent {
  canIntercept: boolean;
  info?: unknown;
  intercept: Mock<NavigateEvent['intercept']>;
  navigationType: NavigationType;
  signal: AbortSignal;
  defaultPrevented: boolean;
}

function fakeNavigateEvent(
  info?: { uiRouter: UIRouter },
  canIntercept = true,
  navigationType: NavigationType = 'push',
  signal = new AbortController().signal,
  defaultPrevented = false,
): NavigateEvent & FakeNavigateEvent {
  const fake: FakeNavigateEvent = {
    canIntercept,
    defaultPrevented,
    info,
    intercept: vi.fn<NavigateEvent['intercept']>(),
    navigationType,
    signal,
  };

  // SAFETY: the service reads only canIntercept, defaultPrevented, info, intercept, navigationType and signal off a navigate event.
  return fake as NavigateEvent & FakeNavigateEvent;
}

describe('NavigationLocationService (stubbed Navigation seam)', () => {
  let router: UIRouter;
  let service: TestableService | null;

  beforeEach(() => {
    stub = navigationStub({
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      navigate: vi.fn(() => ({
        committed: Promise.resolve({}),
        finished: Promise.resolve({}),
      })),
    });
    service = null;
  });

  afterEach(() => {
    service?.dispose(router);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('constructor', () => {
    it('throws without a router instance', () => {
      expect(() => new TestableService()).toThrow(
        'NavigationLocationService requires a UIRouter instance',
      );
    });

    it('throws when the Navigation API is missing', () => {
      vi.stubGlobal('navigation', undefined);

      expect(() => new NavigationLocationService(createTestRouter())).toThrow(
        'NavigationLocationService requires the Navigation API (globalThis.navigation); pass navigationLocationPlugin a fallback, such as pushStateLocationPlugin, where it is unavailable',
      );
    });

    it('constructs without the global when a subclass supplies the Navigation API', () => {
      vi.stubGlobal('navigation', undefined);
      router = createTestRouter();
      service = new TestableService(router);

      expect(stub.addEventListener).toHaveBeenCalledWith(
        'navigate',
        expect.any(Function),
      );
    });

    it('creates service with router instance', () => {
      router = createTestRouter();
      service = new TestableService(router);

      expect(service).toBeInstanceOf(NavigationLocationService);
    });

    it('registers currententrychange listener on the Navigation API', () => {
      router = createTestRouter();
      service = new TestableService(router);

      expect(stub.addEventListener).toHaveBeenCalledWith(
        'currententrychange',
        expect.any(Function),
        false,
      );
    });

    it('registers navigate listener on the Navigation API', () => {
      router = createTestRouter();
      service = new TestableService(router);

      expect(stub.addEventListener).toHaveBeenCalledWith(
        'navigate',
        expect.any(Function),
      );
    });

    it('stores config reference from router', () => {
      router = createTestRouter('/app/');
      service = new TestableService(router);

      expect(service._config).toBe(router.urlService.config);
    });
  });

  describe('_set', () => {
    it('calls navigate with the URL, in replace mode, via url()', () => {
      router = createTestRouter('/');
      service = new TestableService(router);

      // url() sets in replace mode by default, as core's location services do
      service.url('/new-path');

      expect(stub.navigate).toHaveBeenCalledWith(
        '/new-path',
        expect.objectContaining({ history: 'replace' }),
      );
    });

    it('includes state in navigate options', () => {
      router = createTestRouter('/');
      service = new TestableService(router);
      const state = { key: 'value' };

      service.testSet(state, 'Test Title', '/path', false);

      expect(stub.navigate).toHaveBeenCalledWith(
        '/path',
        expect.objectContaining({ state }),
      );
    });

    it('includes info with uiRouter reference and title', () => {
      router = createTestRouter('/');
      service = new TestableService(router);

      service.testSet(null, 'Page Title', '/path', false);

      expect(stub.navigate).toHaveBeenCalledWith(
        '/path',
        expect.objectContaining({
          info: expect.objectContaining({
            uiRouter: router,
            title: 'Page Title',
          }),
        }),
      );
    });

    it('uses replace history mode when replace=true', () => {
      router = createTestRouter('/');
      service = new TestableService(router);

      service.testSet(null, '', '/path', true);

      expect(stub.navigate).toHaveBeenCalledWith(
        '/path',
        expect.objectContaining({ history: 'replace' }),
      );
    });

    it('uses push history mode when replace=false', () => {
      router = createTestRouter('/');
      service = new TestableService(router);

      service.testSet(null, '', '/path', false);

      expect(stub.navigate).toHaveBeenCalledWith(
        '/path',
        expect.objectContaining({ history: 'push' }),
      );
    });

    it('composes the full URL from the router baseHref', () => {
      // exhaustive composition cases live in compose-navigate-url.spec.ts;
      // this asserts _set is wired to the router's baseHref
      router = createTestRouter('/app/');
      service = new TestableService(router);

      service.testSet(null, '', 'users', false);

      expect(stub.navigate).toHaveBeenCalledWith(
        '/app/users',
        expect.any(Object),
      );
    });
  });

  describe('navigate interception', () => {
    beforeEach(() => {
      router = createTestRouter();
      service = new TestableService(router);
    });

    it('intercepts its own navigation with a resolving handler and focus left in place', async () => {
      const event = fakeNavigateEvent({ uiRouter: router });

      registeredInterceptor()(event);

      expect(event.intercept).toHaveBeenCalledWith({
        focusReset: 'manual',
        handler: expect.any(Function),
      });

      const [options] = event.intercept.mock.calls[0];

      await expect(options?.handler?.()).resolves.toBeUndefined();
    });

    it('leaves a navigation it cannot intercept alone', () => {
      const event = fakeNavigateEvent({ uiRouter: router }, false);

      registeredInterceptor()(event);

      expect(event.intercept).not.toHaveBeenCalled();
    });

    it('leaves a navigation an earlier listener cancelled alone', () => {
      const event = fakeNavigateEvent(
        { uiRouter: router },
        true,
        'push',
        undefined,
        true,
      );

      registeredInterceptor()(event);

      expect(event.intercept).not.toHaveBeenCalled();
    });

    it('leaves a navigation it did not start alone', () => {
      const event = fakeNavigateEvent();

      registeredInterceptor()(event);

      expect(event.intercept).not.toHaveBeenCalled();
    });

    it("leaves another router's navigation alone", () => {
      const event = fakeNavigateEvent({ uiRouter: otherServedRouter() });

      registeredInterceptor()(event);

      expect(event.intercept).not.toHaveBeenCalled();
    });
  });

  describe('on a router that is not core’s UIRouter', () => {
    it('intercepts the navigations it starts for a duck-typed router', () => {
      // SAFETY: the service reads only urlService.config.baseHref off the router it serves, until a traversal is intercepted.
      router = { urlService: { config: { baseHref: () => '/' } } } as UIRouter;
      service = new TestableService(router);

      service.url('/duck');
      const [, options] = stub.navigate.mock.calls[0];
      const event = fakeNavigateEvent(options.info);
      registeredInterceptor()(event);

      expect(options.info.uiRouter).toBe(router);
      expect(event.intercept).toHaveBeenCalledOnce();
    });
  });

  describe('currententrychange', () => {
    let onChange: ReturnType<typeof vi.fn<EventListener>>;

    function historyEntry(url = '/current'): NavigationHistoryEntry {
      // SAFETY: the service reads only a history entry's identity and url.
      return { url } as NavigationHistoryEntry;
    }

    function dispatch(
      navigationType: NavigationType,
      from: NavigationHistoryEntry,
    ): void {
      registeredEntryChangeListener()(
        fakeCurrentEntryChangeEvent({ navigationType, from }),
      );
    }

    beforeEach(() => {
      router = createTestRouter();
      service = new TestableService(router);
      onChange = vi.fn<EventListener>();
      service.onChange(onChange);
      stub.currentEntry = historyEntry();
    });

    it.each(['push', 'replace', 'traverse'] as const)(
      'notifies listeners of a %s from another URL',
      (navigationType) => {
        dispatch(navigationType, historyEntry('/previous'));

        expect(onChange).toHaveBeenCalledOnce();
      },
    );

    it.each(['push', 'replace', 'reload'] as const)(
      'skips a %s that keeps the URL',
      (navigationType) => {
        dispatch(navigationType, historyEntry());

        expect(onChange).not.toHaveBeenCalled();
      },
    );

    it('notifies listeners of a traversal to another entry with the same URL', () => {
      dispatch('traverse', historyEntry());

      expect(onChange).toHaveBeenCalledOnce();
    });

    it('skips a repeated traversal change from the entry it is already on', () => {
      dispatch('traverse', stub.currentEntry!);

      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe('intercept option', () => {
    let interceptOptions: NavigationInterceptOptions;

    let intercept: ReturnType<
      typeof vi.fn<Required<NavigationLocationPluginOptions>['intercept']>
    >;

    beforeEach(() => {
      router = createTestRouter();
      interceptOptions = { handler: async () => {}, scroll: 'manual' };
      intercept = vi.fn(() => interceptOptions);
      service = new TestableService(router, { intercept });
    });

    it('hands what the option returns to event.intercept over a manual focusReset', () => {
      const event = fakeNavigateEvent({ uiRouter: router });

      registeredInterceptor()(event);

      expect(intercept).toHaveBeenCalledExactlyOnceWith(event);
      expect(event.intercept).toHaveBeenCalledExactlyOnceWith({
        focusReset: 'manual',
        ...interceptOptions,
      });
    });

    it('lets the option restore the platform focusReset', () => {
      interceptOptions = { focusReset: 'after-transition' };
      const event = fakeNavigateEvent({ uiRouter: router });

      registeredInterceptor()(event);

      expect(event.intercept).toHaveBeenCalledExactlyOnceWith({
        focusReset: 'after-transition',
      });
    });

    it.each([
      [
        'it cannot intercept',
        () => fakeNavigateEvent({ uiRouter: router }, false),
      ],
      ['it did not start', () => fakeNavigateEvent()],
      [
        "another router's",
        () => fakeNavigateEvent({ uiRouter: otherServedRouter() }),
      ],
    ])('is not called for a navigation %s', (_, makeEvent) => {
      const event = makeEvent();

      registeredInterceptor()(event);

      expect(intercept).not.toHaveBeenCalled();
      expect(event.intercept).not.toHaveBeenCalled();
    });
  });

  describe('interceptTraverse option', () => {
    let controller: AbortController;

    function fakeTraverseEvent(
      navigationType: NavigationType = 'traverse',
      info?: { uiRouter: UIRouter },
      canIntercept = true,
    ): NavigateEvent & FakeNavigateEvent {
      return fakeNavigateEvent(
        info,
        canIntercept,
        navigationType,
        controller.signal,
      );
    }

    function interceptedHandler(
      event: FakeNavigateEvent,
    ): NavigationInterceptHandler {
      const handler = event.intercept.mock.calls[0]?.[0]?.handler;

      if (!handler) throw new Error('no handler intercepted');

      return handler;
    }

    beforeEach(() => {
      controller = new AbortController();
      router = createTestRouter();
      router.plugin(servicesPlugin);
    });

    it('leaves traversals alone without the option', () => {
      service = new TestableService(router);
      const event = fakeTraverseEvent();

      registeredInterceptor()(event);

      expect(event.intercept).not.toHaveBeenCalled();
    });

    it('intercepts a traversal with focus left in place when the option is true', async () => {
      service = new TestableService(router, { interceptTraverse: true });
      const event = fakeTraverseEvent();

      registeredInterceptor()(event);

      expect(event.intercept).toHaveBeenCalledExactlyOnceWith({
        focusReset: 'manual',
        handler: expect.any(Function),
      });
      await expect(interceptedHandler(event)()).resolves.toBeUndefined();
    });

    it('hands the option handler no transition when the traversal started none', async () => {
      const handler = vi.fn(async () => {});
      service = new TestableService(router, {
        interceptTraverse: () => ({ handler }),
      });
      const event = fakeTraverseEvent();
      registeredInterceptor()(event);

      await interceptedHandler(event)();

      expect(handler).toHaveBeenCalledExactlyOnceWith(undefined);
    });

    it('merges what the option returns over a manual focusReset and runs its handler after the wait', async () => {
      const handler = vi.fn(async () => {});

      const interceptTraverse = vi.fn(() => ({
        focusReset: 'after-transition' as const,
        scroll: 'manual' as const,
        handler,
      }));

      service = new TestableService(router, { interceptTraverse });
      const event = fakeTraverseEvent();

      registeredInterceptor()(event);

      expect(interceptTraverse).toHaveBeenCalledExactlyOnceWith(event);
      expect(event.intercept).toHaveBeenCalledExactlyOnceWith({
        focusReset: 'after-transition',
        scroll: 'manual',
        handler: expect.any(Function),
      });
      expect(interceptedHandler(event)).not.toBe(handler);
      await interceptedHandler(event)();
      expect(handler).toHaveBeenCalledOnce();
    });

    it('runs the option handler once when the browser calls the handler twice', async () => {
      const handler = vi.fn(async () => {});
      service = new TestableService(router, {
        interceptTraverse: () => ({ handler }),
      });
      const event = fakeTraverseEvent();
      registeredInterceptor()(event);

      const intercepted = interceptedHandler(event);
      await Promise.all([intercepted(), intercepted()]);

      expect(handler).toHaveBeenCalledOnce();
    });

    it.each([
      ['a push', () => fakeTraverseEvent('push')],
      ['a reload', () => fakeTraverseEvent('reload')],
      [
        'a traversal this router started',
        () => fakeTraverseEvent('traverse', { uiRouter: router }),
      ],
      [
        'a traversal it cannot intercept',
        () => fakeTraverseEvent('traverse', undefined, false),
      ],
    ])('is not called for %s', (_, makeEvent) => {
      const interceptTraverse = vi.fn(() => ({}));
      service = new TestableService(router, { interceptTraverse });
      const event = makeEvent();

      registeredInterceptor()(event);

      expect(interceptTraverse).not.toHaveBeenCalled();
    });

    describe('waiting for the router', () => {
      let release: () => void;

      beforeEach(() => {
        const gate = new Promise<void>((resolve) => (release = resolve));
        router.stateRegistry.register({
          name: 'slow',
          resolve: { gate: () => gate },
        });
        router.stateRegistry.register({
          name: 'redirecting',
          redirectTo: 'slow',
        });
      });

      /** Has each URL sync start a transition to `state`, as `urlService.sync()` would. */
      function syncTo(state: string): UrlSync {
        const sync: UrlSync = {};
        service!.onChange(() => {
          sync.done = router.stateService
            .go(state, {}, { location: false })
            .catch(() => undefined);
        });

        return sync;
      }

      /** Dispatches the traversal's currententrychange, which runs the URL sync. */
      function entryChange(navigationType: NavigationType = 'traverse'): void {
        // SAFETY: the service reads only a history entry's identity and url.
        stub.currentEntry = { url: '/to' } as NavigationHistoryEntry;
        registeredEntryChangeListener()(
          fakeCurrentEntryChangeEvent({
            navigationType,
            // SAFETY: as above.
            from: { url: '/from' } as NavigationHistoryEntry,
          }),
        );
      }

      async function settles(promise: Promise<unknown>): Promise<boolean> {
        let settled = false;
        void promise.finally(() => (settled = true));
        await new Promise((resolve) => setTimeout(resolve));

        return settled;
      }

      it.each(['slow', 'redirecting'])(
        'settles once the transition to %s the traversal started settles, and hands it to the option handler',
        async (state) => {
          const handler = vi.fn(async (_transition?: Transition) => {});
          router.locationService = service = new TestableService(router, {
            interceptTraverse: () => ({ handler }),
          });
          const sync = syncTo(state);
          const event = fakeTraverseEvent();
          registeredInterceptor()(event);
          entryChange();

          const waiting = Promise.resolve(interceptedHandler(event)());

          expect(await settles(waiting)).toBe(false);
          release();
          await sync.done;
          await waiting;
          expect(router.globals.current.name).toBe('slow');
          expect(handler).toHaveBeenCalledOnce();
          expect(handler.mock.calls[0]?.[0]?.to().name).toBe('slow');
        },
      );

      it('stops waiting, without the option handler, when the traversal is aborted', async () => {
        const handler = vi.fn(async () => {});
        router.locationService = service = new TestableService(router, {
          interceptTraverse: () => ({ handler }),
        });
        syncTo('slow');
        const event = fakeTraverseEvent();
        registeredInterceptor()(event);
        entryChange();

        const waiting = Promise.resolve(interceptedHandler(event)());
        controller.abort();

        await waiting;
        expect(handler).not.toHaveBeenCalled();
        release();
      });

      it("hands the option handler the traversal's transition, not an in-flight transition's redirect created before currententrychange", async () => {
        let releaseInFlight!: () => void;

        const inFlight = new Promise<void>(
          (resolve) => (releaseInFlight = resolve),
        );

        router.stateRegistry.register({ name: 'inFlight' });
        router.stateRegistry.register({ name: 'elsewhere' });
        router.stateRegistry.register({ name: 'home' });
        router.transitionService.onStart({ to: 'inFlight' }, () =>
          inFlight.then(() => router.stateService.target('elsewhere')),
        );
        const handler = vi.fn(async (_transition?: Transition) => {});
        router.locationService = service = new TestableService(router, {
          interceptTraverse: () => ({ handler }),
        });
        const created: Transition[] = [];
        router.transitionService.onCreate({}, (transition) => {
          created.push(transition);
        });
        const sync = syncTo('home');
        void router.stateService
          .go('inFlight', {}, { location: false })
          .catch(() => undefined);
        const event = fakeTraverseEvent();
        registeredInterceptor()(event);

        releaseInFlight();
        await new Promise((resolve) => setTimeout(resolve));
        expect(created.map((transition) => transition.to().name)).toEqual([
          'inFlight',
          'elsewhere',
        ]);
        entryChange();
        await interceptedHandler(event)();
        await sync.done;

        expect(handler).toHaveBeenCalledOnce();
        expect(handler.mock.calls[0]?.[0]?.to().name).toBe('home');
      });

      it("hands the option handler the traversal's transition, not one the app starts before currententrychange", async () => {
        router.stateRegistry.register({ name: 'elsewhere' });
        router.stateRegistry.register({ name: 'home' });
        const handler = vi.fn(async (_transition?: Transition) => {});
        router.locationService = service = new TestableService(router, {
          interceptTraverse: () => ({ handler }),
        });
        const sync = syncTo('home');
        const event = fakeTraverseEvent();
        registeredInterceptor()(event);

        void router.stateService
          .go('elsewhere', {}, { location: false })
          .catch(() => undefined);
        entryChange();
        await interceptedHandler(event)();
        await sync.done;

        expect(handler).toHaveBeenCalledOnce();
        expect(handler.mock.calls[0]?.[0]?.to().name).toBe('home');
      });

      it("hands the option handler no transition when only another navigation's entry change synced the URL", async () => {
        router.stateRegistry.register({ name: 'home' });
        const handler = vi.fn(async (_transition?: Transition) => {});
        router.locationService = service = new TestableService(router, {
          interceptTraverse: () => ({ handler }),
        });
        const sync = syncTo('home');
        const event = fakeTraverseEvent();
        registeredInterceptor()(event);

        entryChange('push');
        await interceptedHandler(event)();
        await sync.done;

        expect(handler).toHaveBeenCalledExactlyOnceWith(undefined);
      });

      it("hands the option handler the traversal's transition when an earlier listener causes a nested entry change", async () => {
        router.stateRegistry.register({ name: 'home' });
        const handler = vi.fn(async (_transition?: Transition) => {});
        router.locationService = service = new TestableService(router, {
          interceptTraverse: () => ({ handler }),
        });
        let nested = false;
        service.onChange(() => {
          if (nested) {
            return;
          }

          nested = true;
          entryChange('push');
        });
        const event = fakeTraverseEvent();
        registeredInterceptor()(event);
        const sync = syncTo('home');

        entryChange();
        await interceptedHandler(event)();
        await sync.done;

        expect(handler).toHaveBeenCalledOnce();
        expect(handler.mock.calls[0]?.[0]?.to().name).toBe('home');
      });

      it('hands the option handler no transition when the URL sync started none, though the app starts one before the handler runs', async () => {
        router.stateRegistry.register({ name: 'elsewhere' });
        const handler = vi.fn(async (_transition?: Transition) => {});
        router.locationService = service = new TestableService(router, {
          interceptTraverse: () => ({ handler }),
        });
        const event = fakeTraverseEvent();
        registeredInterceptor()(event);

        entryChange();

        const done = router.stateService
          .go('elsewhere', {}, { location: false })
          .catch(() => undefined);

        await interceptedHandler(event)();
        await done;

        expect(handler).toHaveBeenCalledExactlyOnceWith(undefined);
      });

      it('stops watching for transitions when the traversal is aborted before its handler runs', () => {
        service = new TestableService(router, { interceptTraverse: true });

        const hooks = () =>
          router.transitionService.getHooks('onCreate').length;

        const before = hooks();
        registeredInterceptor()(fakeTraverseEvent());
        expect(hooks()).toBe(before + 1);

        controller.abort();

        expect(hooks()).toBe(before);
      });

      it.each([
        [
          'the option',
          () => {
            throw new Error('option');
          },
          () => {},
        ],
        [
          'event.intercept()',
          () => ({}),
          (event: FakeNavigateEvent) =>
            event.intercept.mockImplementation(() => {
              throw new Error('intercept');
            }),
        ],
      ])(
        'stops watching for transitions when %s throws',
        (_, interceptTraverse, arrange) => {
          service = new TestableService(router, { interceptTraverse });

          const hooks = () =>
            router.transitionService.getHooks('onCreate').length;

          const before = hooks();
          const event = fakeTraverseEvent();
          arrange(event);

          expect(() => registeredInterceptor()(event)).toThrow();
          expect(hooks()).toBe(before);
        },
      );
    });
  });

  describe('navigationLocationPlugin', () => {
    it('passes its options to the service when router.plugin() installs it', () => {
      vi.stubGlobal('navigation', stub);
      router = createTestRouter();
      const interceptOptions = { handler: async () => {} };
      const intercept = vi.fn(() => interceptOptions);

      const plugin = router.plugin<LocationPlugin>(navigationLocationPlugin, {
        intercept,
      });

      const event = fakeNavigateEvent({ uiRouter: router });

      registeredInterceptor()(event);

      expect(plugin.service).toBe(router.locationService);
      expect(event.intercept).toHaveBeenCalledExactlyOnceWith({
        focusReset: 'manual',
        ...interceptOptions,
      });
      plugin.dispose?.(router);
    });
  });

  describe('dispose', () => {
    it('removes the currententrychange event listener', () => {
      router = createTestRouter();
      service = new TestableService(router);

      service.dispose(router);
      service = null;

      expect(stub.removeEventListener).toHaveBeenCalledWith(
        'currententrychange',
        expect.any(Function),
      );
    });

    it('removes the navigate listener it registered', () => {
      router = createTestRouter();
      service = new TestableService(router);
      const interceptor = registeredInterceptor();

      service.dispose(router);
      service = null;

      expect(stub.removeEventListener).toHaveBeenCalledWith(
        'navigate',
        interceptor,
      );
    });

    it("calls each url listener once with no event, then drops it, as core's deregAll does", () => {
      router = createTestRouter();
      service = new TestableService(router);
      const listener = vi.fn();
      service.onChange(listener);

      service.dispose(router);
      service.dispose(router);
      service = null;

      expect(listener.mock.calls).toEqual([[]]);
    });

    it("leaves the throwing listener and later ones registered, as core's deregAll does", () => {
      router = createTestRouter();
      service = new TestableService(router);
      const before = vi.fn();

      const throwing = vi.fn().mockImplementationOnce(() => {
        throw new Error('listener failed');
      });

      const after = vi.fn();

      service.onChange(before);
      service.onChange(throwing);
      service.onChange(after);

      expect(() => service?.dispose(router)).toThrow('listener failed');
      service._listener({ url: '/later' });

      expect(before.mock.calls).toEqual([[]]);
      expect(throwing.mock.calls).toEqual([[], [{ url: '/later' }]]);
      expect(after.mock.calls).toEqual([[{ url: '/later' }]]);
    });

    it("keeps a listener added during dispose without calling it, as core's deregAll does", () => {
      router = createTestRouter();
      service = new TestableService(router);
      const added = vi.fn();
      service.onChange(() => service?.onChange(added));

      service.dispose(router);
      service._listener({ url: '/later' });

      expect(added.mock.calls).toEqual([[{ url: '/later' }]]);
    });

    it("skips a listener that is not a function, as core's deregAll does", () => {
      router = createTestRouter();
      service = new TestableService(router);
      const listener = vi.fn();
      // SAFETY: an untyped caller can register a non-function, which dispose must skip.
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- null converts to a listener type only through unknown
      service.onChange(null as unknown as EventListener);
      service.onChange(listener);

      service.dispose(router);

      expect(listener.mock.calls).toEqual([[]]);
    });

    it('calls each listener once when a listener disposes the service again', () => {
      router = createTestRouter();
      service = new TestableService(router);
      const listener = vi.fn(() => service?.dispose(router));
      service.onChange(listener);

      service.dispose(router);

      expect(listener).toHaveBeenCalledOnce();
    });
  });

  describe('url listeners', () => {
    it('notifies listeners of the url it sets when fireAfterUpdate is on', () => {
      router = createTestRouter();
      service = new TestableService(router);
      service.fireAfterUpdate = true;
      const listener = vi.fn();
      service.onChange(listener);

      service.url('/fired');

      expect(listener).toHaveBeenCalledExactlyOnceWith({ url: '/fired' });
    });

    it('rebuilds a repeated query name in order, as core does', () => {
      router = createTestRouter();
      service = new TestableService(router);
      history.replaceState(null, '', '/list?tag=a&tag=b&q#top');

      expect(service.url()).toBe('/list?tag=a&tag=b&q=#top');
      expect(service.search()).toEqual({ tag: ['a', 'b'], q: '' });
    });

    it('rebuilds the url through overridden path, search and hash, as core does', () => {
      router = createTestRouter();
      service = new TestableService(router);
      service.path = () => '/override';
      service.search = () => ({ z: '9' });
      service.hash = () => 'oh';

      expect(service.url()).toBe('/override?z=9#oh');
    });

    it('returns the remaining listeners from a deregistration', () => {
      router = createTestRouter();
      service = new TestableService(router);
      const kept = vi.fn();
      const dropped = vi.fn();

      service.onChange(kept);
      const deregister = service.onChange(dropped);

      expect(deregister()).toEqual([kept]);
    });

    it('stops notifying a listener once its deregistration runs', () => {
      router = createTestRouter();
      service = new TestableService(router);
      service.fireAfterUpdate = true;
      const listener = vi.fn();
      const deregister = service.onChange(listener);

      expect(deregister()).toEqual([]);
      deregister();
      service.url('/quiet');

      expect(listener).not.toHaveBeenCalled();
    });
  });
});
