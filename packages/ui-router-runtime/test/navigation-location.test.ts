import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type {
  BrowserDocument,
  BrowserHistory,
  BrowserWindow,
} from '../src/browser-location.ts';
import { memoryLocationPlugin } from '../src/location-memory.ts';
import {
  BrowserLocationConfig,
  isUIRouterNavigateEvent,
  NavigationLocationService,
  navigationLocationPlugin,
} from '../src/location-navigation.ts';
import type {
  BrowserNavigateEvent,
  BrowserNavigation,
  BrowserNavigationCurrentEntryChangeEvent,
  BrowserNavigationHistoryEntry,
  BrowserNavigationInterceptOptions,
  BrowserNavigationNavigateOptions,
  BrowserNavigationOptions,
  BrowserNavigationType,
  BrowserNavigationWindow,
} from '../src/location-navigation.ts';
import { UIRouter } from '../src/router.ts';
import type { Transition } from '../src/transition.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';
import type { UrlChangeEvent } from '../src/url-service.ts';

interface NavigateCall {
  readonly url: string;
  readonly options: BrowserNavigationNavigateOptions | undefined;
}

interface TraverseCall {
  readonly key: string;
  readonly options: BrowserNavigationOptions | undefined;
}

interface FakeHistoryEntry extends BrowserNavigationHistoryEntry {
  url: string;
}

interface FakeNavigationHost {
  readonly window: BrowserNavigationWindow;
  readonly document: BrowserDocument;
  readonly navigation: BrowserNavigation;
  readonly navigateCalls: NavigateCall[];
  readonly traverseCalls: TraverseCall[];
  readonly interceptCalls: (BrowserNavigationInterceptOptions | undefined)[];
  readonly navigateListeners: Set<(event: BrowserNavigateEvent) => void>;
  readonly entryChangeListeners: Set<
    (event: BrowserNavigationCurrentEntryChangeEvent) => void
  >;
  readonly entries: FakeHistoryEntry[];
  readonly historyCalls: {
    method: 'pushState' | 'replaceState';
    url?: string;
  }[];
  readonly popStateListeners: Set<(event: UrlChangeEvent) => void>;
  scrollHeightReads: number;
  currentIndex: number;
  setBaseHref(href: string | undefined): void;
  setLocation(href: string): void;
  externalPush(href: string): FakeHistoryEntry;
  externalTraverse(index: number): {
    event: BrowserNavigateEvent;
    abort: () => void;
    handlers: (() => Promise<void>)[];
  };
  dispatchNavigate(event: BrowserNavigateEvent): void;
  dispatchEntryChange(event: BrowserNavigationCurrentEntryChangeEvent): void;
}

const createFakeNavigateEvent = (overrides: {
  navigationType?: BrowserNavigationType;
  canIntercept?: boolean;
  defaultPrevented?: boolean;
  info?: unknown;
  controller?: AbortController;
  onIntercept?: (options?: BrowserNavigationInterceptOptions) => void;
  onScroll?: () => void;
}) => {
  const controller = overrides.controller ?? new AbortController();
  const interceptCalls: (BrowserNavigationInterceptOptions | undefined)[] = [];

  const event: BrowserNavigateEvent = {
    navigationType: overrides.navigationType ?? 'push',
    canIntercept: overrides.canIntercept ?? true,
    defaultPrevented: overrides.defaultPrevented ?? false,
    info: overrides.info,
    signal: controller.signal,
    intercept(options) {
      interceptCalls.push(options);
      overrides.onIntercept?.(options);
    },
    scroll() {
      overrides.onScroll?.();
    },
  };

  return { event, interceptCalls, abort: () => controller.abort() };
};

const createFakeNavigationHost = (
  initialHref = 'https://example.test/',
  initialBaseHref?: string,
  options: {
    autoCommit?: boolean;
    committedOverride?: () => Promise<BrowserNavigationHistoryEntry>;
    traverseOverride?: (
      key: string,
      opts?: BrowserNavigationOptions,
    ) => {
      committed: Promise<BrowserNavigationHistoryEntry>;
      finished: Promise<BrowserNavigationHistoryEntry>;
    };
  } = {},
): FakeNavigationHost => {
  const autoCommit = options.autoCommit ?? true;
  let current = new URL(initialHref);
  let baseHref = initialBaseHref;
  let nextKey = 1;

  const entries: FakeHistoryEntry[] = [
    { key: `k${nextKey++}`, url: current.href },
  ];

  let currentIndex = 0;

  const navigateCalls: NavigateCall[] = [];
  const traverseCalls: TraverseCall[] = [];
  const interceptCalls: (BrowserNavigationInterceptOptions | undefined)[] = [];
  const navigateListeners = new Set<(event: BrowserNavigateEvent) => void>();

  const entryChangeListeners = new Set<
    (event: BrowserNavigationCurrentEntryChangeEvent) => void
  >();

  const historyCalls: { method: 'pushState' | 'replaceState'; url?: string }[] =
    [];

  const popStateListeners = new Set<(event: UrlChangeEvent) => void>();
  let scrollHeightReads = 0;

  const location = {
    get pathname() {
      return current.pathname;
    },
    get search() {
      return current.search;
    },
    get hash() {
      return current.hash;
    },
    get protocol() {
      return current.protocol;
    },
    get hostname() {
      return current.hostname;
    },
    get port() {
      return current.port;
    },
  };

  const document: BrowserDocument = {
    getElementsByTagName() {
      return baseHref === undefined ? [] : [{ href: baseHref }];
    },
    documentElement: {
      get scrollHeight() {
        scrollHeightReads++;

        return 100;
      },
    },
  };

  const history: BrowserHistory = {
    pushState(_state, _title, url) {
      historyCalls.push({ method: 'pushState', url });

      if (url) current = new URL(url, current.origin);
    },
    replaceState(_state, _title, url) {
      historyCalls.push({ method: 'replaceState', url });

      if (url) current = new URL(url, current.origin);
    },
  };

  const dispatchNavigate = (event: BrowserNavigateEvent) => {
    for (const listener of [...navigateListeners]) listener(event);
  };

  const dispatchEntryChange = (
    event: BrowserNavigationCurrentEntryChangeEvent,
  ) => {
    for (const listener of [...entryChangeListeners]) listener(event);
  };

  const navigation: BrowserNavigation = {
    get currentEntry() {
      return entries[currentIndex] ?? null;
    },
    navigate(url, opts) {
      navigateCalls.push({ url, options: opts });

      const navType: BrowserNavigationType =
        opts?.history === 'push' ? 'push' : 'replace';

      const { event } = createFakeNavigateEvent({
        navigationType: navType,
        info: opts?.info,
        onIntercept(interceptOpts) {
          interceptCalls.push(interceptOpts);
        },
      });

      dispatchNavigate(event);

      if (options.committedOverride) {
        const committed = options.committedOverride();

        return { committed, finished: committed };
      }

      const from = entries[currentIndex];
      const next = new URL(url, current.origin);
      current = next;

      if (autoCommit) {
        if (navType === 'push') {
          entries.splice(currentIndex + 1);
          entries.push({ key: `k${nextKey++}`, url: next.href });
          currentIndex = entries.length - 1;
        } else {
          entries[currentIndex] = { key: from.key, url: next.href };
        }

        dispatchEntryChange({ navigationType: navType, from });
      }

      const settled = Promise.resolve(entries[currentIndex]);

      return { committed: settled, finished: settled };
    },
    traverseTo(key, opts) {
      traverseCalls.push({ key, options: opts });

      if (options.traverseOverride) return options.traverseOverride(key, opts);

      const targetIndex = entries.findIndex((entry) => entry.key === key);

      if (targetIndex === -1) {
        const err = new Error(`No entry for key ${key}`);
        err.name = 'InvalidStateError';
        const rejected = Promise.reject(err);

        return { committed: rejected, finished: rejected };
      }

      const { event } = createFakeNavigateEvent({
        navigationType: 'traverse',
        info: opts?.info,
        onIntercept(interceptOpts) {
          interceptCalls.push(interceptOpts);
        },
      });

      dispatchNavigate(event);

      if (autoCommit) {
        const from = entries[currentIndex];
        currentIndex = targetIndex;
        current = new URL(entries[currentIndex].url);
        dispatchEntryChange({ navigationType: 'traverse', from });
      }

      const settled = Promise.resolve(entries[currentIndex]);

      return { committed: settled, finished: settled };
    },
    addEventListener(
      type: 'navigate' | 'currententrychange',
      listener:
        | ((event: BrowserNavigateEvent) => void)
        | ((event: BrowserNavigationCurrentEntryChangeEvent) => void),
    ) {
      if (type === 'navigate')
        navigateListeners.add(
          // SAFETY: `type === 'navigate'` narrows the listener overload to a navigate handler.
          listener as (event: BrowserNavigateEvent) => void,
        );
      else
        entryChangeListeners.add(
          // SAFETY: the non-'navigate' branch is 'currententrychange'.
          listener as (event: BrowserNavigationCurrentEntryChangeEvent) => void,
        );
    },
    removeEventListener(
      type: 'navigate' | 'currententrychange',
      listener:
        | ((event: BrowserNavigateEvent) => void)
        | ((event: BrowserNavigationCurrentEntryChangeEvent) => void),
    ) {
      if (type === 'navigate')
        navigateListeners.delete(
          // SAFETY: `type === 'navigate'` narrows the listener overload to a navigate handler.
          listener as (event: BrowserNavigateEvent) => void,
        );
      else
        entryChangeListeners.delete(
          // SAFETY: the non-'navigate' branch is 'currententrychange'.
          listener as (event: BrowserNavigationCurrentEntryChangeEvent) => void,
        );
    },
  };

  const window: BrowserNavigationWindow = {
    location,
    navigation,
    document,
    history,
    addEventListener(_type, listener) {
      popStateListeners.add(listener);
    },
    removeEventListener(_type, listener) {
      popStateListeners.delete(listener);
    },
  };

  return {
    window,
    document,
    navigation,
    navigateCalls,
    traverseCalls,
    interceptCalls,
    navigateListeners,
    entryChangeListeners,
    entries,
    historyCalls,
    popStateListeners,
    get scrollHeightReads() {
      return scrollHeightReads;
    },
    set scrollHeightReads(value: number) {
      scrollHeightReads = value;
    },
    get currentIndex() {
      return currentIndex;
    },
    set currentIndex(value: number) {
      currentIndex = value;

      if (entries[value]) current = new URL(entries[value].url);
    },
    setBaseHref(href) {
      baseHref = href;
    },
    setLocation(href) {
      current = new URL(href);

      if (entries[currentIndex]) entries[currentIndex].url = current.href;
    },
    externalPush(href) {
      const from = entries[currentIndex];
      current = new URL(href, current.origin);
      entries.splice(currentIndex + 1);

      const entry: FakeHistoryEntry = {
        key: `k${nextKey++}`,
        url: current.href,
      };

      entries.push(entry);
      currentIndex = entries.length - 1;
      dispatchEntryChange({ navigationType: 'push', from });

      return entry;
    },
    externalTraverse(index) {
      const handlers: (() => Promise<void>)[] = [];

      const { event, abort } = createFakeNavigateEvent({
        navigationType: 'traverse',
        onIntercept(interceptOpts) {
          interceptCalls.push(interceptOpts);

          if (interceptOpts?.handler) handlers.push(interceptOpts.handler);
        },
      });

      dispatchNavigate(event);
      const from = entries[currentIndex];
      currentIndex = index;
      current = new URL(entries[currentIndex].url);
      dispatchEntryChange({ navigationType: 'traverse', from });

      return { event, abort, handlers };
    },
    dispatchNavigate,
    dispatchEntryChange,
  };
};

interface BrowserGlobalOverrides {
  location?: BrowserNavigationWindow['location'];
  navigation?: BrowserNavigation;
  document?: BrowserDocument;
}

// Temporarily binds browser globals onto globalThis to test zero-arg plugin resolution.
const withGlobals = <T>(values: BrowserGlobalOverrides, run: () => T): T => {
  // SAFETY: globalThis accepts arbitrary property descriptors for test harness restoration.
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- dynamic globalThis snapshot/restore
  const host = globalThis as Record<string, unknown>;
  const saved = new Map<string, PropertyDescriptor | undefined>();

  for (const [key, value] of Object.entries(values)) {
    saved.set(key, Object.getOwnPropertyDescriptor(host, key));

    if (value === undefined) delete host[key];
    else
      Object.defineProperty(host, key, {
        value,
        configurable: true,
        writable: true,
      });
  }

  try {
    return run();
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(host, key, descriptor);
      else delete host[key];
    }
  }
};

describe('navigationLocationPlugin URL read/write and <base href>', () => {
  it('reads path, search, hash, and url relative to <base href> and supports writes', () => {
    const fake = createFakeNavigationHost(
      'https://example.test/app/users/42?q=a&q=b&flag#top',
      'https://example.test/app/',
    );

    const router = new UIRouter();

    const plugin = router.plugin(navigationLocationPlugin, {
      window: fake.window,
    });

    assert.equal(plugin.name, 'vanilla.navigationLocation');
    assert.ok(plugin.service instanceof NavigationLocationService);
    assert.ok(plugin.configuration instanceof BrowserLocationConfig);
    assert.equal(router.urlService!.config.html5Mode(), true);
    assert.equal(router.urlService!.config.baseHref(), '/app/');
    assert.equal(router.urlService!.path(), '/users/42');
    assert.deepEqual(router.urlService!.search(), { q: ['a', 'b'], flag: '' });
    assert.equal(router.urlService!.hash(), 'top');
    assert.equal(router.urlService!.url(), '/users/42?q=a&q=b&flag=#top');

    // Default replace = true.
    router.urlService!.url('/items?k=1#sec');
    assert.equal(fake.navigateCalls.length, 1);
    assert.equal(fake.navigateCalls[0].url, '/app/items?k=1#sec');
    assert.equal(fake.navigateCalls[0].options?.history, 'replace');
    assert.equal(fake.navigateCalls[0].options?.state, null);
    assert.deepEqual(fake.navigateCalls[0].options?.info, {
      uiRouter: router,
      title: '',
    });

    // Explicit push with state.
    const state = { scroll: 20 };
    router.urlService!.url('detail', false, state);
    assert.equal(fake.navigateCalls.length, 2);
    assert.equal(fake.navigateCalls[1].url, '/app/detail');
    assert.equal(fake.navigateCalls[1].options?.history, 'push');
    assert.equal(fake.navigateCalls[1].options?.state, state);

    // No-op write when URL is unchanged.
    router.urlService!.url('/detail', false);
    assert.equal(fake.navigateCalls.length, 2);

    // Root and empty URL resolve to baseHref itself.
    router.urlService!.url('/', false);
    assert.equal(fake.navigateCalls[2].url, '/app/');
    router.urlService!.url('/other', false);
    router.urlService!.url('', true);
    assert.equal(fake.navigateCalls[4].url, '/app/');

    // href formatting under baseHref.
    router.stateRegistry.register({ name: 'item', url: '/items/:id?q' });
    assert.equal(
      router.stateService.href('item', { id: '7', q: 'hi' }),
      '/app/items/7?q=hi',
    );
    assert.equal(
      router.stateService.href(
        'item',
        { id: '7', q: 'hi' },
        { absolute: true },
      ),
      'https://example.test/app/items/7?q=hi',
    );

    router.dispose();
  });

  it('respects explicit baseHref and document option overrides and globalThis defaults', () => {
    const fake = createFakeNavigationHost(
      'https://example.test/sub/index.html',
    );

    withGlobals(
      {
        location: fake.window.location,
        navigation: fake.navigation,
        document: fake.document,
      },
      () => {
        const router = new UIRouter();
        router.plugin(navigationLocationPlugin, {
          baseHref: '/sub/index.html',
        });

        assert.equal(router.urlService!.config.baseHref(), '/sub/index.html');
        assert.equal(router.urlService!.path(), '/');

        router.urlService!.url('/docs', false);
        assert.equal(fake.navigateCalls[0].url, '/sub/docs');

        router.dispose();
      },
    );
  });

  it('swallows AbortError rejections from navigation.navigate().committed', async () => {
    const abortError = new Error('cancelled');
    abortError.name = 'AbortError';

    const fake = createFakeNavigationHost('https://example.test/', '/', {
      committedOverride: () => Promise.reject(abortError),
    });

    const router = new UIRouter();
    router.plugin(navigationLocationPlugin, { window: fake.window });

    router.urlService!.url('/next', false);
    // Flush microtasks; an unhandled rejection would fail node:test.
    await new Promise((resolve) => setTimeout(resolve, 0));

    router.dispose();
  });
});

describe('scheme-relative // and \\\\ guard in navigation.navigate()', () => {
  const cases: readonly [
    label: string,
    baseHref: string,
    input: string,
    expected: string,
  ][] = [
    ['// under /', '/', '//evil.example', '/evil.example'],
    ['// under /app (no slash)', '/app', '//evil.example', '/evil.example'],
    ['// under /app/', '/app/', '//evil.example', '/app//evil.example'],
    ['/// under /', '/', '///evil.example', '/evil.example'],
    ['bare // under /', '/', '//', '/'],
    ['/\\ under /', '/', '/\\evil.example', '/evil.example'],
    ['\\ under /', '/', '\\evil.example', '/evil.example'],
    ['\\/ under /app', '/app', '\\/evil.example', '/evil.example'],
    ['/\\ under /app/', '/app/', '/\\evil.example', '/app/\\evil.example'],
    ['tab between slashes', '/', '/\t/evil.example', '/evil.example'],
    ['LF/CR/tab before slashes', '/', '/\n\\\r\tevil.example', '/evil.example'],
    ['single slash then tab', '/', '/\tevil.example', '/\tevil.example'],
    [
      '// with query and hash under /',
      '/',
      '//evil.example/a?q=1#top',
      '/evil.example/a?q=1#top',
    ],
    [
      'inner double slashes preserved',
      '/app/',
      '/a//b?next=//c#//d',
      '/app/a//b?next=//c#//d',
    ],
  ];

  for (const [label, baseHref, input, expected] of cases) {
    it(`composes ${label}`, () => {
      const fake = createFakeNavigationHost('https://example.test/start');
      const router = new UIRouter();
      router.plugin(navigationLocationPlugin, {
        window: fake.window,
        baseHref,
      });

      router.urlService!.url(input, false);
      assert.equal(fake.navigateCalls[0].url, expected);

      router.dispose();
    });
  }
});

describe('isUIRouterNavigateEvent and navigate interception', () => {
  it('recognizes only routers served by NavigationLocationService without instanceof', () => {
    const fake = createFakeNavigationHost();
    const activeRouter = new UIRouter();
    activeRouter.plugin(navigationLocationPlugin, { window: fake.window });

    const bareRouter = new UIRouter();

    const make = (info?: { uiRouter?: unknown } | string | null) =>
      createFakeNavigateEvent({ info }).event;

    assert.equal(
      isUIRouterNavigateEvent(make({ uiRouter: activeRouter })),
      true,
    );
    assert.equal(
      isUIRouterNavigateEvent(make({ uiRouter: bareRouter })),
      false,
    );
    assert.equal(isUIRouterNavigateEvent(make({ uiRouter: {} })), false);
    assert.equal(isUIRouterNavigateEvent(make({ uiRouter: null })), false);
    assert.equal(isUIRouterNavigateEvent(make({ uiRouter: 'x' })), false);
    assert.equal(isUIRouterNavigateEvent(make(null)), false);
    assert.equal(isUIRouterNavigateEvent(make(undefined)), false);
    assert.equal(isUIRouterNavigateEvent(make('str')), false);
    assert.equal(isUIRouterNavigateEvent(undefined), false);

    const ownEvent = make({ uiRouter: activeRouter });

    if (isUIRouterNavigateEvent(ownEvent))
      assert.equal(ownEvent.info.uiRouter, activeRouter);
    else assert.fail('expected event to narrow');

    activeRouter.dispose();
  });

  it('intercepts its own navigations with focusReset manual and skips others', async () => {
    const fake = createFakeNavigationHost();
    const router1 = new UIRouter();
    const router2 = new UIRouter();
    router1.plugin(navigationLocationPlugin, { window: fake.window });
    router2.plugin(navigationLocationPlugin, { window: fake.window });

    // Own navigation on router1 -> intercepted once with manual focusReset.
    const own = createFakeNavigateEvent({ info: { uiRouter: router1 } });
    fake.dispatchNavigate(own.event);
    assert.equal(own.interceptCalls.length, 1);
    assert.equal(own.interceptCalls[0]?.focusReset, 'manual');
    assert.equal(await own.interceptCalls[0]?.handler?.(), undefined);

    // Non-interceptable event -> ignored.
    const uninterceptable = createFakeNavigateEvent({
      info: { uiRouter: router1 },
      canIntercept: false,
    });

    fake.dispatchNavigate(uninterceptable.event);
    assert.equal(uninterceptable.interceptCalls.length, 0);

    // Already prevented -> ignored.
    const prevented = createFakeNavigateEvent({
      info: { uiRouter: router1 },
      defaultPrevented: true,
    });

    fake.dispatchNavigate(prevented.event);
    assert.equal(prevented.interceptCalls.length, 0);

    // External navigation -> ignored.
    const external = createFakeNavigateEvent({});
    fake.dispatchNavigate(external.event);
    assert.equal(external.interceptCalls.length, 0);

    router1.dispose();
    router2.dispose();
  });

  it('passes custom intercept option over default manual focusReset', () => {
    const fake = createFakeNavigationHost();
    const router = new UIRouter();
    const seen: UIRouter[] = [];
    const customHandler = () => Promise.resolve();

    router.plugin(navigationLocationPlugin, {
      window: fake.window,
      intercept: (event) => {
        seen.push(event.info.uiRouter);

        return {
          focusReset: 'after-transition',
          scroll: 'manual',
          handler: customHandler,
        };
      },
    });

    router.urlService!.url('/page', false);
    assert.deepEqual(seen, [router]);
    assert.equal(fake.interceptCalls.length, 1);
    assert.deepEqual(fake.interceptCalls[0], {
      focusReset: 'after-transition',
      scroll: 'manual',
      handler: customHandler,
    });

    router.dispose();
  });
});

describe('currententrychange -> onChange filtering', () => {
  it('notifies on URL changes and traversals, skips same-URL non-traversals and duplicate traverse (#1192)', () => {
    const fake = createFakeNavigationHost('https://example.test/current');
    const router = new UIRouter();
    router.plugin(navigationLocationPlugin, { window: fake.window });

    const events: UrlChangeEvent[] = [];
    const stop = router.urlService!.onChange((event) => events.push(event));

    // Different URL push/replace/traverse -> notify.
    for (const navigationType of ['push', 'replace', 'traverse'] as const) {
      fake.dispatchEntryChange({
        navigationType,
        from: { key: 'k-prev', url: 'https://example.test/prev' },
      });
    }

    assert.equal(events.length, 3);

    // Same URL push/replace/reload -> skip.
    for (const navigationType of ['push', 'replace', 'reload'] as const) {
      fake.dispatchEntryChange({
        navigationType,
        from: { key: 'k-other', url: 'https://example.test/current' },
      });
    }

    assert.equal(events.length, 3);

    // Traversal to another entry with the same URL -> notify.
    fake.dispatchEntryChange({
      navigationType: 'traverse',
      from: { key: 'k-other', url: 'https://example.test/current' },
    });
    assert.equal(events.length, 4);

    // Repeated traversal from the exact currentEntry -> skip (#1192).
    fake.dispatchEntryChange({
      navigationType: 'traverse',
      from: fake.navigation.currentEntry!,
    });
    assert.equal(events.length, 4);

    // Deregister stops delivery.
    stop();
    fake.dispatchEntryChange({
      navigationType: 'push',
      from: { key: 'k-prev', url: 'https://example.test/other' },
    });
    assert.equal(events.length, 4);

    router.dispose();
  });
});

describe('interceptTraverse option', () => {
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  it('waits for the traversal transition (including redirects), runs handler once, and flushes layout', async () => {
    const fake = createFakeNavigationHost('https://example.test/start');
    const router = new UIRouter();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));

    const handled: (Transition | undefined)[] = [];

    router.plugin(navigationLocationPlugin, {
      window: fake.window,
      interceptTraverse: () => ({
        scroll: 'manual',
        focusReset: 'after-transition',
        handler(transition) {
          handled.push(transition);
        },
      }),
    });
    router.plugin(urlRulesPlugin);

    router.stateRegistry.register({ name: 'start', url: '/start' });
    router.stateRegistry.register({
      name: 'redir',
      url: '/redir',
      redirectTo: 'slow',
    });
    router.stateRegistry.register({ name: 'slow', url: '/slow' });
    router.transitionService.onStart({ to: 'slow' }, () => gate);

    router.urlService!.onChange((event) => router.urlService!.sync(event));

    await router.stateService.go('start');
    // Seed a history entry for /redir so we can traverse to it.
    fake.entries.push({ key: 'k-redir', url: 'https://example.test/redir' });

    const { handlers } = fake.externalTraverse(fake.entries.length - 1);

    assert.equal(handlers.length, 1);
    assert.equal(fake.interceptCalls.at(-1)?.scroll, 'manual');
    assert.equal(fake.interceptCalls.at(-1)?.focusReset, 'after-transition');

    let done = false;

    // Call twice to verify Firefox's repeated handler invocation (#1192) runs once.
    const waiting = Promise.all([handlers[0](), handlers[0]()]).then(() => {
      done = true;
    });

    await flush();
    assert.equal(done, false);

    const readsBefore = fake.scrollHeightReads;
    release();
    await waiting;

    assert.equal(done, true);
    assert.equal(router.globals.current.name, 'slow');
    assert.equal(handled.length, 1);
    assert.equal(handled[0]?.to().name, 'slow');
    assert.equal(fake.scrollHeightReads, readsBefore + 1);

    router.dispose();
  });

  it('supports interceptTraverse: true and passes undefined when traversal starts no transition', async () => {
    const fake = createFakeNavigationHost('https://example.test/a');
    const router = new UIRouter();
    router.plugin(navigationLocationPlugin, {
      window: fake.window,
      interceptTraverse: true,
    });

    fake.entries.push({ key: 'k-b', url: 'https://example.test/b' });
    const { handlers } = fake.externalTraverse(1);

    assert.equal(handlers.length, 1);
    assert.equal(fake.interceptCalls[0]?.focusReset, 'manual');
    await handlers[0]();

    router.dispose();

    // Callback variant receives undefined when no transition started.
    const fake2 = createFakeNavigationHost('https://example.test/a');
    const router2 = new UIRouter();
    const received: (Transition | undefined)[] = [];

    router2.plugin(navigationLocationPlugin, {
      window: fake2.window,
      interceptTraverse: () => ({
        handler(transition) {
          received.push(transition);
        },
      }),
    });

    fake2.entries.push({ key: 'k-b', url: 'https://example.test/b' });
    const result = fake2.externalTraverse(1);
    await result.handlers[0]();
    assert.deepEqual(received, [undefined]);

    router2.dispose();
  });

  it('stops waiting, skips handler, and cleans up onCreate watcher when aborted', async () => {
    const fake = createFakeNavigationHost('https://example.test/start');
    const router = new UIRouter();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let handlerCalls = 0;

    router.plugin(navigationLocationPlugin, {
      window: fake.window,
      interceptTraverse: () => ({
        handler() {
          handlerCalls++;
        },
      }),
    });
    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'start', url: '/start' });
    router.stateRegistry.register({ name: 'slow', url: '/slow' });
    router.transitionService.onStart({ to: 'slow' }, () => gate);
    router.urlService!.onChange((event) => router.urlService!.sync(event));

    await router.stateService.go('start');
    fake.entries.push({ key: 'k-slow', url: 'https://example.test/slow' });

    const hooksBefore = router.transitionService.getHooks('onCreate').length;
    const { handlers, abort } = fake.externalTraverse(fake.entries.length - 1);

    const waiting = handlers[0]();
    abort();
    await waiting;

    assert.equal(handlerCalls, 0);
    assert.equal(
      router.transitionService.getHooks('onCreate').length,
      hooksBefore,
    );

    release();
    await flush();
    router.dispose();
  });

  it('ignores transitions started outside the traversal entry change and cleans up if intercept throws', async () => {
    const fake = createFakeNavigationHost('https://example.test/a');
    const router = new UIRouter();
    const seen: (Transition | undefined)[] = [];

    router.plugin(navigationLocationPlugin, {
      window: fake.window,
      interceptTraverse: () => ({
        handler(transition) {
          seen.push(transition);
        },
      }),
    });
    router.stateRegistry.register({ name: 'elsewhere', url: '/elsewhere' });

    const { event, interceptCalls } = createFakeNavigateEvent({
      navigationType: 'traverse',
    });

    fake.dispatchNavigate(event);
    // App starts a transition before currententrychange: must not be adopted (#2491).
    await router.stateService.go('elsewhere', {}, { location: false });
    await interceptCalls[0]?.handler?.();
    assert.deepEqual(seen, [undefined]);

    // If event.intercept() throws, the onCreate watcher is still deregistered.
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const throwing = createFakeNavigateEvent({
      navigationType: 'traverse',
      onIntercept() {
        throw new Error('intercept failed');
      },
    });

    assert.throws(
      () => fake.dispatchNavigate(throwing.event),
      /intercept failed/,
    );
    assert.equal(
      router.transitionService.getHooks('onCreate').length,
      hooksBefore,
    );

    router.dispose();
  });
});

describe('fallback, host validation, dispose, and backfill-throw cleanup', () => {
  it('falls back to pushStateLocationPlugin by default when window.navigation is absent', () => {
    const fake = createFakeNavigationHost(
      'https://example.test/app/home',
      'https://example.test/app/',
    );

    const noNavWindow: BrowserWindow = {
      location: fake.window.location,
      history: fake.window.history!,
      document: fake.document,
      addEventListener: fake.window.addEventListener!,
      removeEventListener: fake.window.removeEventListener!,
    };

    const router = new UIRouter();

    const plugin = router.plugin(navigationLocationPlugin, {
      window: noNavWindow,
    });

    assert.equal(plugin.name, 'vanilla.pushStateLocation');
    assert.equal(router.urlService!.path(), '/home');

    router.urlService!.url('/about', false);
    assert.deepEqual(fake.historyCalls, [
      { method: 'pushState', url: '/app/about' },
    ]);
    assert.equal(fake.popStateListeners.size, 1);

    router.dispose();
    assert.equal(fake.popStateListeners.size, 0);
  });

  it('uses custom fallback factory or throws when fallback is false', () => {
    const fake = createFakeNavigationHost();

    const noNavWindow: BrowserNavigationWindow = {
      location: fake.window.location,
      document: fake.document,
    };

    const router1 = new UIRouter();

    const plugin = router1.plugin(navigationLocationPlugin, {
      window: noNavWindow,
      fallback: (r) => memoryLocationPlugin(r, { html5Mode: true }),
    });

    assert.equal(plugin.name, 'vanilla.memoryLocation');
    router1.dispose();

    const router2 = new UIRouter();
    assert.throws(
      () =>
        router2.plugin(navigationLocationPlugin, {
          window: noNavWindow,
          fallback: false,
        }),
      /Navigation API/,
    );

    // Partial window without history/popstate cannot fall back to pushState.
    const router3 = new UIRouter();
    assert.throws(
      () =>
        router3.plugin(navigationLocationPlugin, {
          window: noNavWindow,
        }),
      /pushStateLocationPlugin requires a browser window/,
    );
  });

  it('validates required constructor arguments and missing host objects', () => {
    const router = new UIRouter();
    const fake = createFakeNavigationHost();

    const config = new BrowserLocationConfig(true, {
      location: fake.window.location,
    });

    assert.throws(
      () => Reflect.construct(NavigationLocationService, [undefined, config]),
      /requires a UIRouter/,
    );

    withGlobals(
      { location: undefined, navigation: undefined, document: undefined },
      () => {
        assert.throws(
          () => new NavigationLocationService(router, config),
          /requires a browser location/,
        );

        assert.throws(
          () =>
            router.plugin(navigationLocationPlugin, {
              navigation: fake.navigation,
            }),
          /requires a browser location/,
        );
      },
    );

    assert.throws(
      () =>
        new NavigationLocationService(router, config, {
          window: { location: fake.window.location },
        }),
      /requires the Navigation API/,
    );
  });

  it('removes listeners on dispose and cleans up if state backfill throws', () => {
    const fake = createFakeNavigationHost();
    const router = new UIRouter();
    const hooksBefore = router.transitionService.getHooks('onSuccess').length;

    router.plugin(navigationLocationPlugin, {
      window: fake.window,
      rollback: true,
    });

    assert.equal(fake.navigateListeners.size, 1);
    assert.equal(fake.entryChangeListeners.size, 1);
    assert.equal(
      router.transitionService.getHooks('onSuccess').length,
      hooksBefore + 1,
    );

    router.dispose();
    assert.equal(fake.navigateListeners.size, 0);
    assert.equal(fake.entryChangeListeners.size, 0);
    assert.equal(
      router.transitionService.getHooks('onSuccess').length,
      hooksBefore,
    );

    // Backfill failure on an invalid already-registered state URL disposes listeners.
    const badRouter = new UIRouter();
    badRouter.stateRegistry.register({ name: 'bad', url: '/bad/:dup/:dup' });

    const badHooksBefore =
      badRouter.transitionService.getHooks('onSuccess').length;

    assert.throws(
      () =>
        badRouter.plugin(navigationLocationPlugin, {
          window: fake.window,
          rollback: true,
        }),
      /Duplicate parameter name 'dup'/,
    );

    assert.equal(fake.navigateListeners.size, 0);
    assert.equal(fake.entryChangeListeners.size, 0);
    assert.equal(
      badRouter.transitionService.getHooks('onSuccess').length,
      badHooksBefore,
    );
  });
});

describe('native LocationServices.rollback (#2505)', () => {
  const setupRollbackRouter = (
    options: {
      rollback?: boolean;
      intercept?: (event: { info: { uiRouter: UIRouter } }) => {
        scroll?: 'manual';
      };
      traverseOverride?: (
        key: string,
        opts?: BrowserNavigationOptions,
      ) => {
        committed: Promise<BrowserNavigationHistoryEntry>;
        finished: Promise<BrowserNavigationHistoryEntry>;
      };
    } = {},
  ) => {
    const fake = createFakeNavigationHost('https://example.test/', '/', {
      traverseOverride: options.traverseOverride,
    });

    const router = new UIRouter();

    router.plugin(navigationLocationPlugin, {
      window: fake.window,
      rollback: options.rollback,
      intercept: options.intercept,
    });
    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'a', url: '/a' });
    router.stateRegistry.register({ name: 'b', url: '/b' });
    router.stateRegistry.register({ name: 'c', url: '/c' });

    const syncEvents: UrlChangeEvent[] = [];

    router.urlService!.onChange((event) => {
      syncEvents.push(event);
      router.urlService!.sync(event);
    });

    return { fake, router, syncEvents };
  };

  it('traverses back to lastGoodKey on aborted URL traversal without replacing history or looping sync', async () => {
    let appInterceptCount = 0;

    const { fake, router, syncEvents } = setupRollbackRouter({
      rollback: true,
      intercept: () => {
        appInterceptCount++;

        return { scroll: 'manual' };
      },
    });

    await router.stateService.go('a');
    await router.stateService.go('b');
    const keyA = fake.entries[1].key;
    const keyB = fake.entries[2].key;
    assert.deepEqual(
      fake.entries.map((entry) => new URL(entry.url).pathname),
      ['/', '/a', '/b'],
    );

    // Block leaving /b for /a; also read url() inside guard to verify getter does not clobber lastGoodKey.
    router.transitionService.onBefore({ to: 'a' }, () => {
      assert.equal(router.urlService!.url(), '/a');

      return false;
    });

    const writesBefore = fake.navigateCalls.length;
    const interceptBefore = appInterceptCount;
    syncEvents.length = 0;

    // User clicks Back from /b (index 2) to /a (index 1).
    fake.externalTraverse(1);
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Rollback traversed back to keyB instead of calling navigate('/b', { history: 'replace' }).
    assert.equal(fake.navigateCalls.length, writesBefore);
    assert.equal(fake.traverseCalls.length, 1);
    assert.equal(fake.traverseCalls[0].key, keyB);
    assert.deepEqual(fake.traverseCalls[0].options?.info, {
      uiRouter: router,
    });

    // History stack stays intact: ['/','/a','/b'] with currentEntry back on keyB.
    assert.deepEqual(
      fake.entries.map((entry) => [entry.key, new URL(entry.url).pathname]),
      [
        [fake.entries[0].key, '/'],
        [keyA, '/a'],
        [keyB, '/b'],
      ],
    );
    assert.equal(fake.navigation.currentEntry?.key, keyB);
    assert.equal(router.urlService!.url(), '/b');
    assert.equal(router.globals.current.name, 'b');

    // Undo landing suppressed re-entrant onChange (only the initial Back event synced).
    assert.equal(syncEvents.length, 1);
    // App intercept hook did not run for the undo traversal.
    assert.equal(appInterceptCount, interceptBefore);

    // Subsequent external navigation still triggers onChange normally.
    fake.externalPush('https://example.test/c');
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(router.globals.current.name, 'c');

    router.dispose();
  });

  it('traverses back when a URL-driven redirect chain aborts', async () => {
    const { fake, router } = setupRollbackRouter({ rollback: true });

    await router.stateService.go('a');
    const keyA = fake.navigation.currentEntry!.key;

    router.transitionService.onBefore({ to: 'b' }, (trans) =>
      trans.router.stateService.target('c'),
    );
    router.transitionService.onBefore({ to: 'c' }, () => false);

    const writesBefore = fake.navigateCalls.length;
    fake.externalPush('https://example.test/b');
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.equal(fake.navigateCalls.length, writesBefore);
    assert.equal(fake.traverseCalls.length, 1);
    assert.equal(fake.traverseCalls[0].key, keyA);
    assert.equal(fake.navigation.currentEntry?.key, keyA);

    router.dispose();
  });

  it('keeps default replace for IGNORED transitions, programmatic aborts, and when rollback is off', async () => {
    // 1. IGNORED transition with rollback: true -> falls back to replace.
    const { fake, router } = setupRollbackRouter({ rollback: true });
    await router.stateService.go('a');
    const writesBefore = fake.navigateCalls.length;

    fake.externalPush('https://example.test/a?extra=1');
    await router.stateService.transitionTo('a', {}, { source: 'url' });

    assert.equal(fake.traverseCalls.length, 0);
    assert.equal(fake.navigateCalls.length, writesBefore + 1);
    assert.equal(fake.navigateCalls.at(-1)?.url, '/a');
    assert.equal(fake.navigateCalls.at(-1)?.options?.history, 'replace');
    router.dispose();

    // 2. Programmatic abort with rollback: true -> rollback returns false.
    const { fake: fake2, router: router2 } = setupRollbackRouter({
      rollback: true,
    });

    await router2.stateService.go('a');
    router2.transitionService.onBefore({ to: 'b' }, () => false);
    // Simulate a diverged URL before a programmatic rejection.
    fake2.setLocation('https://example.test/b');
    const writes2Before = fake2.navigateCalls.length;
    await assert.rejects(router2.stateService.go('b'));

    assert.equal(fake2.traverseCalls.length, 0);
    assert.equal(fake2.navigateCalls.length, writes2Before + 1);
    assert.equal(fake2.navigateCalls.at(-1)?.options?.history, 'replace');
    router2.dispose();

    // 3. rollback omitted / false -> default replace on URL abort.
    const { fake: fake3, router: router3 } = setupRollbackRouter({
      rollback: false,
    });

    await router3.stateService.go('a');
    await router3.stateService.go('b');
    router3.transitionService.onBefore({ to: 'a' }, () => false);
    const writes3Before = fake3.navigateCalls.length;

    fake3.externalTraverse(1);
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.equal(fake3.traverseCalls.length, 0);
    assert.equal(fake3.navigateCalls.length, writes3Before + 1);
    assert.equal(fake3.navigateCalls.at(-1)?.url, '/b');
    assert.equal(fake3.navigateCalls.at(-1)?.options?.history, 'replace');
    router3.dispose();
  });

  it('handles superseded undo race (AbortError) and falls back to replace on InvalidStateError or sync throw', async () => {
    // 1. Superseded undo: newer push lands before undo commits; AbortError must not overwrite newer URL.
    let rejectUndo!: (err: Error) => void;

    const { fake, router } = setupRollbackRouter({
      rollback: true,
      traverseOverride: () => {
        const committed = new Promise<BrowserNavigationHistoryEntry>(
          (_resolve, reject) => {
            rejectUndo = reject;
          },
        );

        return { committed, finished: committed };
      },
    });

    await router.stateService.go('a');
    router.transitionService.onBefore({ to: 'b' }, () => false);

    fake.externalPush('https://example.test/b');
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(fake.traverseCalls.length, 1);

    // Newer push lands before undo settles: onChange must NOT be suppressed.
    const writesBeforePush = fake.navigateCalls.length;
    fake.externalPush('https://example.test/c');
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(router.globals.current.name, 'c');

    const abortErr = new Error('aborted');
    abortErr.name = 'AbortError';
    rejectUndo(abortErr);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(fake.navigateCalls.length, writesBeforePush);
    assert.equal(router.urlService!.url(), '/c');
    router.dispose();

    // 2. Async InvalidStateError on traverseTo -> falls back to replace.
    const { fake: fake2, router: router2 } = setupRollbackRouter({
      rollback: true,
      traverseOverride: () => {
        const err = new Error('entry gone');
        err.name = 'InvalidStateError';
        const committed = Promise.reject(err);

        return { committed, finished: committed };
      },
    });

    await router2.stateService.go('a');
    router2.transitionService.onBefore({ to: 'b' }, () => false);
    const writes2Before = fake2.navigateCalls.length;

    fake2.externalPush('https://example.test/b');
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.equal(fake2.traverseCalls.length, 1);
    assert.equal(fake2.navigateCalls.length, writes2Before + 1);
    assert.equal(fake2.navigateCalls.at(-1)?.url, '/a');
    assert.equal(fake2.navigateCalls.at(-1)?.options?.history, 'replace');
    router2.dispose();

    // 3. Synchronous throw from traverseTo -> returns false so UrlService replaces immediately.
    const { fake: fake3, router: router3 } = setupRollbackRouter({
      rollback: true,
      traverseOverride: () => {
        throw new Error('sync invalid state');
      },
    });

    await router3.stateService.go('a');
    router3.transitionService.onBefore({ to: 'b' }, () => false);
    const writes3Before = fake3.navigateCalls.length;

    fake3.externalPush('https://example.test/b');
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.equal(fake3.traverseCalls.length, 1);
    assert.equal(fake3.navigateCalls.length, writes3Before + 1);
    assert.equal(fake3.navigateCalls.at(-1)?.url, '/a');
    assert.equal(fake3.navigateCalls.at(-1)?.options?.history, 'replace');
    router3.dispose();
  });

  it('falls back to replace when currentEntry key matches lastGoodKey', async () => {
    const { fake, router } = setupRollbackRouter({ rollback: true });
    await router.stateService.go('a');

    router.transitionService.onBefore({ to: 'b' }, () => false);
    // Change location without changing entry key (same key as lastGoodKey).
    fake.setLocation('https://example.test/b');
    const writesBefore = fake.navigateCalls.length;

    await assert.rejects(
      router.stateService.transitionTo('b', {}, { source: 'url' }),
    );

    assert.equal(fake.traverseCalls.length, 0);
    assert.equal(fake.navigateCalls.length, writesBefore + 1);
    assert.equal(fake.navigateCalls.at(-1)?.url, '/a');
    assert.equal(fake.navigateCalls.at(-1)?.options?.history, 'replace');

    router.dispose();
  });
});
