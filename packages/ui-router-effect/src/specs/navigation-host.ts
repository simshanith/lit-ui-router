import type {
  BrowserNavigateEvent,
  BrowserNavigation,
  BrowserNavigationCurrentEntryChangeEvent,
  BrowserNavigationHistoryEntry,
  BrowserNavigationInterceptOptions,
  BrowserNavigationType,
  BrowserNavigationWindow,
} from 'ui-router-runtime/location/navigation';

const ORIGIN = 'https://example.test';

/** A window with a Navigation API that runs a `precommitHandler` before it commits, as Chromium does. */
export interface NavigationHost {
  readonly window: BrowserNavigationWindow;
  /** The path of every committed navigation, in order. */
  readonly commits: string[];
  /** The committed path. */
  path(): string;
  /** Pushes `path` as a link click does; settles once it commits or is cancelled. */
  click(path: string): Promise<'committed' | 'cancelled'>;
}

export function createNavigationHost(initialPath: string): NavigationHost {
  const commits: string[] = [];
  const entries: BrowserNavigationHistoryEntry[] = [];
  // One object for the window's life, as in a browser: the location service keeps it.
  const location = new URL(initialPath, ORIGIN);
  entries.push({ key: 'k0', url: location.href });

  const navigateListeners = new Set<(event: BrowserNavigateEvent) => void>();

  const entryListeners = new Set<
    (event: BrowserNavigationCurrentEntryChangeEvent) => void
  >();

  let ongoing: AbortController | undefined;

  const commit = (url: URL, type: BrowserNavigationType) => {
    const from = entries[entries.length - 1];
    location.href = url.href;
    commits.push(url.pathname);

    if (type === 'replace') entries.pop();

    entries.push({ key: `k${commits.length}`, url: url.href });

    for (const listener of [...entryListeners])
      listener({ navigationType: type, from });
  };

  const start = (
    path: string,
    type: BrowserNavigationType,
    info?: BrowserNavigateEvent['info'],
  ): Promise<'committed' | 'cancelled'> => {
    let url = new URL(path, ORIGIN);
    let intercepted: BrowserNavigationInterceptOptions | undefined;
    // A newer navigation aborts the one still before its commit.
    ongoing?.abort();
    const controller = new AbortController();
    ongoing = controller;

    const event: BrowserNavigateEvent = {
      navigationType: type,
      canIntercept: true,
      defaultPrevented: false,
      cancelable: true,
      formData: null,
      downloadRequest: null,
      destination: { url: url.href, sameDocument: false },
      info,
      signal: controller.signal,
      intercept(options) {
        intercepted = options;
      },
      scroll() {},
    };

    for (const listener of [...navigateListeners]) listener(event);

    if (!intercepted?.precommitHandler) {
      commit(url, type);

      return Promise.resolve('committed');
    }

    return intercepted
      .precommitHandler({
        redirect(to) {
          url = new URL(to, ORIGIN);
        },
      })
      .then(
        () => {
          if (controller.signal.aborted) return 'cancelled';

          commit(url, type);

          return 'committed';
        },
        () => 'cancelled',
      );
  };

  const navigation: BrowserNavigation = {
    get currentEntry() {
      return entries[entries.length - 1];
    },
    entries: () => entries,
    navigate(url, options) {
      void start(
        url,
        options?.history === 'replace' ? 'replace' : 'push',
        options?.info,
      );

      return {};
    },
    traverseTo() {
      throw new Error('not used: no spec traverses');
    },
    addEventListener(
      type: 'navigate' | 'currententrychange',
      listener: (
        event: BrowserNavigateEvent & BrowserNavigationCurrentEntryChangeEvent,
      ) => void,
    ) {
      (type === 'navigate' ? navigateListeners : entryListeners).add(
        // SAFETY: the overloads pair each event type with its listener.
        listener as () => void,
      );
    },
    removeEventListener(
      type: 'navigate' | 'currententrychange',
      listener: (
        event: BrowserNavigateEvent & BrowserNavigationCurrentEntryChangeEvent,
      ) => void,
    ) {
      (type === 'navigate' ? navigateListeners : entryListeners).delete(
        // SAFETY: the overloads pair each event type with its listener.
        listener as () => void,
      );
    },
  };

  const window = {
    location,
    navigation,
    document: { getElementsByTagName: () => [] },
    // Its presence is how the location detects precommit support.
    NavigationPrecommitController: class {},
  };

  return {
    window,
    commits,
    path: () => location.pathname,
    click: (path) => start(path, 'push'),
  };
}
