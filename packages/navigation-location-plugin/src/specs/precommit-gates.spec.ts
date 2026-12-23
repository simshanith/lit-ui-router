/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import { servicesPlugin, UIRouter } from '@uirouter/core';
import type { Mock } from 'vitest';
import { BrowserLocationConfig } from '../browser-location-config.js';
import {
  NavigationLocationService,
  type NavigationLocationPluginOptions,
} from '../index.js';

// Which navigations the precommit option takes, against a stubbed Navigation seam; real commits are in precommit.spec.ts.

let navigateListener: ((event: NavigateEvent) => void) | undefined;

let entryChangeListener:
  | ((event: NavigationCurrentEntryChangeEvent) => void)
  | undefined;

const stub: Pick<
  Navigation,
  'addEventListener' | 'removeEventListener' | 'currentEntry'
> = {
  addEventListener(type: string, listener: EventListener) {
    if (type === 'navigate') {
      // SAFETY: the service registers a NavigateEvent listener for 'navigate'.
      navigateListener = listener as typeof navigateListener;
    } else if (type === 'currententrychange') {
      // SAFETY: the service registers a NavigationCurrentEntryChangeEvent listener for 'currententrychange'.
      entryChangeListener = listener as typeof entryChangeListener;
    }
  },
  removeEventListener: () => {},
  // SAFETY: the service reads only the current entry's url.
  currentEntry: {
    url: 'http://localhost/precommit-b',
  } as NavigationHistoryEntry,
};

class StubbedService extends NavigationLocationService {
  protected override _navigation(): Navigation {
    // SAFETY: the service touches only addEventListener, removeEventListener and currentEntry here.
    return stub as Navigation;
  }
}

interface FakeNavigateEvent {
  canIntercept: boolean;
  cancelable: boolean;
  defaultPrevented: boolean;
  destination: { url: string; sameDocument?: boolean };
  downloadRequest: string | null;
  formData: FormData | null;
  hashChange: boolean;
  info: unknown;
  intercept: Mock<NavigateEvent['intercept']>;
  navigationType: NavigationType;
  signal: AbortSignal;
}

function navigateEvent(
  overrides: Partial<FakeNavigateEvent> = {},
): NavigateEvent & FakeNavigateEvent {
  const fake: FakeNavigateEvent = {
    canIntercept: true,
    cancelable: true,
    defaultPrevented: false,
    destination: { url: 'http://localhost/precommit-b' },
    downloadRequest: null,
    formData: null,
    hashChange: false,
    info: undefined,
    intercept: vi.fn<NavigateEvent['intercept']>(),
    navigationType: 'push',
    signal: new AbortController().signal,
    ...overrides,
  };

  // SAFETY: the service reads only these members off a navigate event.
  return fake as NavigateEvent & FakeNavigateEvent;
}

describe('precommit option gates', () => {
  let router: UIRouter;

  function start(
    options: NavigationLocationPluginOptions = { precommit: true },
    listen = true,
    baseHref = '/',
  ): void {
    router = new UIRouter();
    router.plugin(servicesPlugin);
    router.urlService.config.baseHref = () => baseHref;
    router.locationService = new StubbedService(router, options);
    router.locationConfig = new BrowserLocationConfig(router, true);
    router.stateRegistry.register({ name: 'b', url: '/precommit-b' });

    if (listen) router.urlService.listen();
  }

  function dispatch(event: NavigateEvent): void {
    if (!navigateListener) throw new Error('no navigate listener registered');

    navigateListener(event);
  }

  beforeEach(() => {
    vi.stubGlobal('NavigationPrecommitController', class {});
  });

  afterEach(() => {
    router.dispose();
    navigateListener = undefined;
    entryChangeListener = undefined;
    vi.unstubAllGlobals();
  });

  it('intercepts a push to a routed URL with a precommitHandler and focus left in place', () => {
    start();
    const event = navigateEvent();

    dispatch(event);

    expect(event.intercept).toHaveBeenCalledWith({
      focusReset: 'manual',
      precommitHandler: expect.any(Function),
    });
  });

  it('intercepts a replace to a routed URL', () => {
    start();
    const event = navigateEvent({ navigationType: 'replace' });

    dispatch(event);

    expect(event.intercept).toHaveBeenCalledOnce();
  });

  it.each<[string, Partial<FakeNavigateEvent>]>([
    [
      // Stays in the document, as a History API call, but is a hash change.
      'a fragment navigation',
      {
        destination: {
          url: 'http://localhost/precommit-b#h',
          sameDocument: true,
        },
        hashChange: true,
      },
    ],
    [
      'a navigation to another document',
      {
        destination: {
          url: 'http://localhost/precommit-b',
          sameDocument: false,
        },
      },
    ],
  ])('intercepts %s', (_name, overrides) => {
    start();
    const event = navigateEvent(overrides);

    dispatch(event);

    expect(event.intercept).toHaveBeenCalledOnce();
  });

  it.each<[string, Partial<FakeNavigateEvent>]>([
    ['a traversal', { navigationType: 'traverse' }],
    ['a reload', { navigationType: 'reload' }],
    ['a navigation it cannot cancel', { cancelable: false }],
    ['a navigation it cannot intercept', { canIntercept: false }],
    ['a navigation an earlier listener cancelled', { defaultPrevented: true }],
    ['a form submission', { formData: new FormData() }],
    ['a download', { downloadRequest: '' }],
    [
      'a history.pushState() call',
      {
        destination: {
          url: 'http://localhost/precommit-b',
          sameDocument: true,
        },
      },
    ],
    [
      'a history.replaceState() call',
      {
        navigationType: 'replace',
        destination: {
          url: 'http://localhost/precommit-b',
          sameDocument: true,
        },
      },
    ],
    [
      'a URL no url rule matches',
      { destination: { url: 'http://localhost/elsewhere' } },
    ],
  ])('leaves %s alone', (_name, overrides) => {
    start();
    const event = navigateEvent(overrides);

    dispatch(event);

    expect(event.intercept).not.toHaveBeenCalled();
  });

  describe('url rules', () => {
    const to = (path: string) =>
      navigateEvent({ destination: { url: `http://localhost${path}` } });

    beforeEach(() => {
      start();
      router.urlService.rules.otherwise({ state: 'b' });
    });

    it('leaves a URL only the otherwise rule matches alone', () => {
      const event = to('/elsewhere');

      dispatch(event);

      expect(event.intercept).not.toHaveBeenCalled();
    });

    it('takes a URL a state matches though an otherwise rule is set', () => {
      const event = to('/precommit-b');

      dispatch(event);

      expect(event.intercept).toHaveBeenCalledOnce();
    });

    it('takes a URL a when() rule redirects', () => {
      router.urlService.rules.when('/precommit-old', '/precommit-b');
      const event = to('/precommit-old');

      dispatch(event);

      expect(event.intercept).toHaveBeenCalledOnce();
    });

    it('takes the root URL an initial() rule matches before the first transition', () => {
      router.urlService.rules.initial({ state: 'b' });
      const event = to('/');

      dispatch(event);

      expect(event.intercept).toHaveBeenCalledOnce();
    });
  });

  describe('base href', () => {
    beforeEach(() => {
      start({ precommit: true }, true, '/app/');
    });

    it('takes a routed URL below the base href', () => {
      const event = navigateEvent({
        destination: { url: 'http://localhost/app/precommit-b' },
      });

      dispatch(event);

      expect(event.intercept).toHaveBeenCalledOnce();
    });

    it.each(['/precommit-b', '/apple/precommit-b'])(
      'leaves %s, outside the base href, alone',
      (path) => {
        const event = navigateEvent({
          destination: { url: `http://localhost${path}` },
        });

        dispatch(event);

        expect(event.intercept).not.toHaveBeenCalled();
      },
    );
  });

  it('leaves navigations alone without the option', () => {
    start({});
    const event = navigateEvent();

    dispatch(event);

    expect(event.intercept).not.toHaveBeenCalled();
  });

  it('leaves navigations alone without NavigationPrecommitController', () => {
    vi.unstubAllGlobals();
    start();
    const event = navigateEvent();

    dispatch(event);

    expect(event.intercept).not.toHaveBeenCalled();
  });

  it('leaves navigations alone while the router is not listening to the URL', () => {
    start({ precommit: true }, false);
    const event = navigateEvent();

    dispatch(event);

    expect(event.intercept).not.toHaveBeenCalled();
  });

  it('syncs the next entry change when a precommitted navigation is aborted before it commits', async () => {
    start();
    const synced = vi.fn();
    router.locationService.onChange(synced);
    const abort = new AbortController();
    const event = navigateEvent({ signal: abort.signal });
    dispatch(event);

    const precommitHandler =
      event.intercept.mock.calls[0]?.[0]?.precommitHandler;

    if (!precommitHandler || !entryChangeListener) {
      throw new Error('no precommitHandler or currententrychange listener');
    }

    const controller: NavigationPrecommitController = {
      addHandler: vi.fn(),
      redirect: vi.fn(),
    };

    await precommitHandler(controller);
    synced.mockClear();
    abort.abort();
    // SAFETY: the service reads only navigationType and from off the event.
    entryChangeListener({
      navigationType: 'push',
      from: { url: 'http://localhost/precommit-a' },
    } as NavigationCurrentEntryChangeEvent);

    expect(synced).toHaveBeenCalledOnce();
  });
});
