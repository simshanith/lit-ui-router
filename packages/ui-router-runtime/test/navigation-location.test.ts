import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  memoryLocationPlugin as coreMemoryLocationPlugin,
  servicesPlugin,
  UIRouter as CoreUIRouter,
} from '@uirouter/core';
import type { Transition as CoreTransition } from '@uirouter/core';

import type { BrowserHistory, BrowserWindow } from '../src/browser-location.ts';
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
  BrowserNavigationDocument,
  BrowserNavigationHistoryEntry,
  BrowserNavigationInterceptOptions,
  BrowserNavigationNavigateOptions,
  BrowserNavigationOptions,
  BrowserNavigationPrecommitController,
  BrowserNavigationType,
  BrowserNavigationWindow,
  NavigationLocationPluginOptions,
  NavigationTransition,
} from '../src/location-navigation.ts';
import { navigationPrecommit } from '../src/location-navigation-precommit.ts';
import { hashHistoryLocationPlugin } from '../src/location-hash-history.ts';
import { hashNavigationLocationPlugin } from '../src/location-hash-navigation.ts';
import { pushStateLocationPlugin } from '../src/location-push-state.ts';
import {
  navigationLocationPlugin as compatNavigationLocationPlugin,
  pushStateLocationPlugin as compatPushStateLocationPlugin,
  UIRouter as CompatUIRouter,
} from '../src/compat.ts';
import { RejectType } from '../src/rejection.ts';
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
  key: string;
  url: string;
}

interface FakeNavigationHost {
  readonly window: BrowserNavigationWindow & BrowserWindow;
  readonly document: BrowserNavigationDocument;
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

  const document: BrowserNavigationDocument = {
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
    entries: () => entries,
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

  const window: BrowserNavigationWindow & BrowserWindow = {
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
  document?: BrowserNavigationDocument;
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

    router.plugin(urlRulesPlugin);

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
      title: null,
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

  it("hands the browser an app's own precommitHandler, so its controller is the browser's (#3091)", () => {
    const fake = createFakeNavigationHost();
    const router = new UIRouter();
    const precommitHandler = () => undefined;

    router.plugin(navigationLocationPlugin, {
      window: fake.window,
      intercept: () => ({ precommitHandler }),
      interceptTraverse: () => ({ precommitHandler }),
    });

    router.urlService!.url('/page', false);
    const traverse = createFakeNavigateEvent({ navigationType: 'traverse' });
    fake.dispatchNavigate(traverse.event);

    for (const [options] of [fake.interceptCalls, traverse.interceptCalls])
      assert.equal(options?.precommitHandler, precommitHandler);

    router.dispose();
  });
});

describe('currententrychange -> onChange filtering', () => {
  it('notifies on URL changes, traversals and a null from, skips same-URL non-traversals and duplicate traverse (#1192)', () => {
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

    // Firefox's `null` from is never a repeat, whatever the navigation type.
    for (const navigationType of ['push', 'replace', 'traverse'] as const) {
      fake.dispatchEntryChange({ navigationType, from: null });
    }

    assert.equal(events.length, 7);

    // Deregister stops delivery.
    stop();
    fake.dispatchEntryChange({
      navigationType: 'push',
      from: { key: 'k-prev', url: 'https://example.test/other' },
    });
    assert.equal(events.length, 7);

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

// The fake window without its Navigation API, as a fallback location reads it.
const withoutNavigation = (fake: FakeNavigationHost): BrowserWindow => ({
  location: fake.window.location,
  history: fake.window.history,
  document: fake.document,
  addEventListener: fake.window.addEventListener,
  removeEventListener: fake.window.removeEventListener,
});

describe('fallback, service option, dispose, and backfill-throw cleanup', () => {
  it('installs a fallback plugin the caller passes when the Navigation API is missing', () => {
    const fake = createFakeNavigationHost(
      'https://example.test/app/home',
      'https://example.test/app/',
    );

    const router = new UIRouter();

    const plugin = withGlobals({ navigation: undefined }, () =>
      router.plugin(navigationLocationPlugin, {
        window: withoutNavigation(fake),
        fallback: (r, options) =>
          pushStateLocationPlugin(r, {
            ...options,
            window: withoutNavigation(fake),
          }),
      }),
    );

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

  it('passes baseHref and document to the fallback, and throws without one', () => {
    const fake = createFakeNavigationHost();

    const noNavWindow: BrowserNavigationWindow = {
      location: fake.window.location,
      document: fake.document,
    };

    const seen: unknown[] = [];
    const router1 = new UIRouter();

    const plugin = withGlobals({ navigation: undefined }, () =>
      router1.plugin(navigationLocationPlugin, {
        window: noNavWindow,
        baseHref: '/base/',
        document: fake.document,
        fallback: (r, options) => {
          seen.push(options);

          return memoryLocationPlugin(r, { html5Mode: true });
        },
      }),
    );

    assert.equal(plugin.name, 'vanilla.memoryLocation');
    assert.deepEqual(seen, [{ baseHref: '/base/', document: fake.document }]);
    router1.dispose();

    const router2 = new UIRouter();

    withGlobals({ navigation: undefined }, () =>
      assert.throws(
        () => router2.plugin(navigationLocationPlugin, { window: noNavWindow }),
        /requires the Navigation API/,
      ),
    );
  });

  it('reads globalThis.navigation, and skips the fallback while an explicit navigation is given', () => {
    const fake = createFakeNavigationHost();
    const router = new UIRouter();
    let fellBack = false;

    const plugin = withGlobals({ navigation: undefined }, () =>
      router.plugin(navigationLocationPlugin, {
        window: { location: fake.window.location, document: fake.document },
        navigation: fake.navigation,
        fallback: (r) => {
          fellBack = true;

          return memoryLocationPlugin(r);
        },
      }),
    );

    assert.equal(fellBack, false);
    assert.equal(plugin.name, 'vanilla.navigationLocation');
    router.dispose();
  });

  it('builds a service class the caller passes, or installs a hand-built instance, with rollback', async () => {
    class Logged extends NavigationLocationService {
      readonly writes: string[] = [];

      override url(
        newUrl?: string,
        replace?: boolean,
        // oxlint-disable-next-line anti-slop/no-unknown-parameters -- forwards the Navigation API state
        state?: unknown,
      ): string {
        if (newUrl !== undefined) this.writes.push(newUrl);

        return super.url(newUrl, replace, state);
      }
    }

    const run = async (
      install: (router: UIRouter, fake: FakeNavigationHost) => void,
    ) => {
      const fake = createFakeNavigationHost();
      const router = new UIRouter();
      install(router, fake);
      router.plugin(urlRulesPlugin);
      router.stateRegistry.register({ name: 'a', url: '/a' });
      router.stateRegistry.register({ name: 'b', url: '/b' });
      router.urlService!.onChange((event) => router.urlService!.sync(event));

      await router.stateService.go('a');
      router.transitionService.onBefore({ to: 'b' }, () => false);
      fake.externalPush('https://example.test/b');
      await new Promise((resolve) => setTimeout(resolve, 0));

      const service = router.locationService;
      assert.ok(service instanceof Logged);
      assert.deepEqual(service.writes, ['/a']);
      assert.equal(fake.traverseCalls.length, 1);
      assert.equal(fake.navigation.currentEntry?.key, fake.entries[1].key);
      router.dispose();
    };

    await run((router, fake) =>
      router.plugin(navigationLocationPlugin, {
        window: fake.window,
        service: Logged,
      }),
    );

    await run((router, fake) =>
      router.plugin(navigationLocationPlugin, {
        window: fake.window,
        service: new Logged(router, { window: fake.window }),
      }),
    );
  });

  it('throws without the Navigation API', () => {
    const router = new UIRouter();
    const fake = createFakeNavigationHost();

    withGlobals({ navigation: undefined }, () =>
      assert.throws(
        () =>
          new NavigationLocationService(router, {
            window: { location: fake.window.location },
          }),
        /requires the Navigation API/,
      ),
    );
  });

  it('removes listeners on dispose, and leaves invalid state urls to url rules', () => {
    const fake = createFakeNavigationHost();
    const router = new UIRouter();
    const hooksBefore = router.transitionService.getHooks('onSuccess').length;

    router.plugin(navigationLocationPlugin, { window: fake.window });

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

    // The location compiles no state urls, so an invalid one throws only when url rules install.
    const badRouter = new UIRouter();
    badRouter.stateRegistry.register({ name: 'bad', url: '/bad/:dup/:dup' });

    const badHooksBefore =
      badRouter.transitionService.getHooks('onSuccess').length;

    badRouter.plugin(navigationLocationPlugin, { window: fake.window });
    assert.throws(
      () => badRouter.plugin(urlRulesPlugin),
      /Duplicate parameter name 'dup'/,
    );
    badRouter.dispose();

    assert.equal(fake.navigateListeners.size, 0);
    assert.equal(fake.entryChangeListeners.size, 0);
    assert.equal(
      badRouter.transitionService.getHooks('onSuccess').length,
      badHooksBefore,
    );
  });

  it('drops listeners on dispose without calling them, and a listener disposing stops later ones', () => {
    const fake = createFakeNavigationHost('https://example.test/a');
    const router = new UIRouter();
    router.plugin(navigationLocationPlugin, { window: fake.window });

    const calls: string[] = [];

    router.urlService!.onChange(() => {
      calls.push('first');
      router.locationService!.dispose(router);
    });
    router.urlService!.onChange(() => calls.push('second'));

    fake.externalPush('https://example.test/b');
    assert.deepEqual(calls, ['first']);

    router.dispose();
    assert.deepEqual(calls, ['first']);
  });
});

describe('hashNavigationLocationPlugin', () => {
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

  const setup = (href: string, baseHref?: string) => {
    const fake = createFakeNavigationHost(href, baseHref);
    const router = new UIRouter();

    const plugin = router.plugin(hashNavigationLocationPlugin, {
      window: fake.window,
    });

    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'a', url: '/a' });
    router.stateRegistry.register({ name: 'b', url: '/b' });
    router.stateRegistry.register({ name: 'c', url: '/c' });

    return { fake, router, plugin };
  };

  it('reads the fragment, and navigates to it on the page path with state, whatever <base href> says', () => {
    const { fake, router, plugin } = setup(
      'https://example.test/app/page?x=1#/users/42?q=a&q=b#top',
      'https://example.test/',
    );

    assert.equal(plugin.name, 'vanilla.navigationLocation');
    assert.ok(plugin.service instanceof NavigationLocationService);
    assert.equal(router.urlService!.config.html5Mode(), false);
    assert.equal(router.urlService!.path(), '/users/42');
    assert.deepEqual(router.urlService!.search(), { q: ['a', 'b'] });
    assert.equal(router.urlService!.hash(), 'top');
    assert.equal(router.stateService.href('a'), '#/a');

    const state = { scroll: 20 };
    router.urlService!.url('/a', false, state);
    router.urlService!.url('/b?k=1');

    assert.deepEqual(
      fake.navigateCalls.map(({ url, options }) => [
        url,
        options?.history,
        options?.state,
      ]),
      [
        ['/app/page?x=1#/a', 'push', state],
        ['/app/page?x=1#/b?k=1', 'replace', null],
      ],
    );
    assert.equal(router.urlService!.url(), '/b?k=1');

    router.urlService!.config.hashPrefix('!');
    router.urlService!.url('/c', false);
    assert.equal(fake.navigateCalls.at(-1)?.url, '/app/page?x=1#!/c');
    assert.equal(router.urlService!.path(), '/c');

    router.dispose();
  });

  it('reports a #/x link click, and traverses back on a guard-rejected Back', async () => {
    const { fake, router } = setup('https://example.test/#/');
    router.urlService!.onChange((event) => router.urlService!.sync(event));

    await router.stateService.go('a');
    await router.stateService.go('b');

    const c = fake.externalPush('#/c');
    await flush();
    assert.equal(router.globals.current.name, 'c');

    router.transitionService.onBefore({ from: 'c' }, () => false);
    const writes = fake.navigateCalls.length;
    fake.externalTraverse(fake.currentIndex - 1);
    await flush();

    // The rejected Back traverses forward again: no write, and the entry it left stays.
    assert.equal(fake.navigateCalls.length, writes);
    assert.equal(fake.traverseCalls.at(-1)?.key, c.key);
    assert.equal(fake.navigation.currentEntry?.key, c.key);
    assert.equal(fake.entries.length, 4);
    assert.equal(router.urlService!.url(), '/c');
    assert.equal(router.globals.current.name, 'c');

    router.dispose();
  });

  it('keeps a write on this origin when the page path starts with //', () => {
    const { fake, router } = setup('https://example.test//evil.test/#/a');

    router.urlService!.url('/b', false);
    assert.equal(fake.navigateCalls.at(-1)?.url, '/evil.test/#/b');
    assert.equal(router.urlService!.path(), '/b');

    router.dispose();
  });

  it('leaves a navigation it did not start, such as to another page, un-intercepted', () => {
    const { fake, router } = setup('https://example.test/#/a');

    const { event, interceptCalls } = createFakeNavigateEvent({
      navigationType: 'push',
    });

    fake.dispatchNavigate({
      ...event,
      destination: { url: 'https://example.test/other' },
    });
    assert.deepEqual(interceptCalls, []);

    router.dispose();
  });

  it('names hashHistoryLocationPlugin when the Navigation API is missing and no fallback is given', () => {
    const fake = createFakeNavigationHost('https://example.test/#/a');

    const noNavWindow: BrowserNavigationWindow = {
      location: fake.window.location,
      document: fake.document,
    };

    withGlobals({ navigation: undefined }, () => {
      assert.throws(
        () =>
          new UIRouter().plugin(hashNavigationLocationPlugin, {
            window: noNavWindow,
          }),
        /use hashHistoryLocationPlugin where it is unavailable/,
      );
      assert.throws(
        () =>
          new UIRouter().plugin(navigationLocationPlugin, {
            window: noNavWindow,
          }),
        /use pushStateLocationPlugin where it is unavailable/,
      );
    });
  });

  it('falls back to the hash-history location where the Navigation API is missing', () => {
    const fake = createFakeNavigationHost(
      'https://example.test/app/page#/a',
      'https://example.test/',
    );

    const router = new UIRouter();

    const plugin = withGlobals({ navigation: undefined }, () =>
      router.plugin(hashNavigationLocationPlugin, {
        window: withoutNavigation(fake),
        fallback: (r, options) =>
          hashHistoryLocationPlugin(r, {
            ...options,
            window: withoutNavigation(fake),
          }),
      }),
    );

    assert.equal(plugin.name, 'vanilla.hashHistoryLocation');
    assert.equal(router.urlService!.config.html5Mode(), false);
    assert.equal(router.urlService!.path(), '/a');

    router.urlService!.url('/b', false);
    assert.deepEqual(fake.historyCalls, [
      { method: 'pushState', url: '/app/page#/b' },
    ]);
    assert.equal(fake.navigateCalls.length, 0);

    router.dispose();
    assert.equal(fake.popStateListeners.size, 0);
  });
});

describe('precommit option', () => {
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

  interface Host {
    href?: string;
    baseHref?: string;
    listen?: boolean;
    controller?: boolean;
    rules?: boolean;
    plugin?: typeof navigationLocationPlugin;
  }

  const setup = (
    options: NavigationLocationPluginOptions = {
      precommit: navigationPrecommit,
    },
    {
      href = 'https://example.test/a',
      baseHref,
      listen = true,
      controller = true,
      rules = true,
      plugin = navigationLocationPlugin,
    }: Host = {},
  ) => {
    const fake = createFakeNavigationHost(href, baseHref);

    const window = controller
      ? { ...fake.window, NavigationPrecommitController: class {} }
      : fake.window;

    const router = new UIRouter();
    router.plugin(plugin, { ...options, window });
    const started: string[] = [];

    if (rules) {
      router.plugin(urlRulesPlugin);

      for (const name of ['a', 'b', 'c', 'locked'])
        router.stateRegistry.register({ name, url: `/${name}` });

      router.stateRegistry.register({
        name: 'redir',
        url: '/redir',
        redirectTo: 'c',
      });
      router.transitionService.onBefore({ to: 'locked' }, () => false);
      router.transitionService.onCreate(
        {},
        (transition) => void started.push(transition.to().name ?? ''),
      );
    }

    router.stateService.defaultErrorHandler(() => undefined);

    if (listen) router.urlService!.listen();

    return { fake, router, started };
  };

  /** A push the service did not start, as a link click dispatches it. */
  const foreign = (
    fake: FakeNavigationHost,
    url: string,
    overrides: Partial<BrowserNavigateEvent> = {},
  ) => {
    const redirects: string[] = [];
    const { event, interceptCalls, abort } = createFakeNavigateEvent({});

    fake.dispatchNavigate({
      ...event,
      cancelable: true,
      formData: null,
      downloadRequest: null,
      destination: { url },
      ...overrides,
    });

    const controller: BrowserNavigationPrecommitController = {
      redirect: (to) => void redirects.push(to),
    };

    const handler = interceptCalls[0]?.precommitHandler;

    return {
      interceptCalls,
      redirects,
      abort,
      /** Runs the precommitHandler, as the browser does before it commits. */
      run: () => handler!(controller),
    };
  };

  it('intercepts a push or replace to a routed url with a precommitHandler and focus left in place', async () => {
    const { fake, router } = setup();
    await router.stateService.go('a');

    for (const navigationType of ['push', 'replace'] as const) {
      const { interceptCalls } = foreign(fake, 'https://example.test/b?x=1#h', {
        navigationType,
      });

      assert.deepEqual(Object.keys(interceptCalls[0] ?? {}), [
        'focusReset',
        'precommitHandler',
      ]);
      assert.equal(interceptCalls[0]?.focusReset, 'manual');
    }

    router.dispose();
  });

  it('takes a fragment navigation, and one to another document', async () => {
    const { fake, router } = setup();
    await router.stateService.go('a');

    for (const [url, overrides] of [
      // A fragment link stays in the document, as a History API call, but is a hash change.
      [
        'https://example.test/a#h',
        {
          destination: { url: 'https://example.test/a#h', sameDocument: true },
          hashChange: true,
        },
      ],
      // A link or navigation.navigate() to another path would load a document.
      [
        'https://example.test/b',
        {
          destination: { url: 'https://example.test/b', sameDocument: false },
          hashChange: false,
        },
      ],
    ] as const)
      assert.equal(foreign(fake, url, overrides).interceptCalls.length, 1);

    router.dispose();
  });

  const left: [string, Partial<BrowserNavigateEvent>][] = [
    ['a traversal', { navigationType: 'traverse' }],
    ['a reload', { navigationType: 'reload' }],
    ['a navigation it cannot cancel', { cancelable: false }],
    ['a navigation it cannot intercept', { canIntercept: false }],
    ['a navigation an earlier listener cancelled', { defaultPrevented: true }],
    ['a form submission', { formData: {} }],
    ['a download', { downloadRequest: '' }],
    [
      'a history.pushState() call',
      { destination: { url: 'https://example.test/b', sameDocument: true } },
    ],
    [
      'a history.replaceState() call',
      {
        navigationType: 'replace',
        destination: { url: 'https://example.test/b', sameDocument: true },
        hashChange: false,
      },
    ],
    ['a navigation without a download flag', { downloadRequest: undefined }],
    ['a navigation without a destination', { destination: undefined }],
    [
      'a url no url rule matches',
      { destination: { url: 'https://example.test/elsewhere' } },
    ],
  ];

  for (const [name, overrides] of left)
    it(`leaves ${name} alone`, () => {
      const { fake, router } = setup();

      const { interceptCalls } = foreign(
        fake,
        'https://example.test/b',
        overrides,
      );

      assert.deepEqual(interceptCalls, []);
      router.dispose();
    });

  it('leaves navigations alone without the option, the controller, a listener or url rules', () => {
    for (const [options, config] of [
      [{}, {}],
      [{ precommit: navigationPrecommit }, { controller: false }],
      [{ precommit: navigationPrecommit }, { listen: false }],
      [{ precommit: navigationPrecommit }, { rules: false, listen: false }],
    ] as const) {
      const { fake, router } = setup(options, config);

      if (!('rules' in config))
        assert.ok(router.urlService!.match({ path: '/b' }));

      assert.deepEqual(
        foreign(fake, 'https://example.test/b').interceptCalls,
        [],
      );
      router.dispose();
    }
  });

  it('reads NavigationPrecommitController off globalThis without a window option', () => {
    const fake = createFakeNavigationHost('https://example.test/a');

    withGlobals(
      { location: fake.window.location, navigation: fake.navigation },
      () => {
        const router = new UIRouter();
        router.plugin(navigationLocationPlugin, {
          precommit: navigationPrecommit,
        });
        router.plugin(urlRulesPlugin);
        router.stateRegistry.register({ name: 'b', url: '/b' });
        router.urlService!.listen();

        assert.deepEqual(
          foreign(fake, 'https://example.test/b').interceptCalls,
          [],
        );
        router.dispose();
      },
    );
  });

  it('takes a url another rule matches though otherwise is set, and leaves one only otherwise matches', () => {
    const { fake, router } = setup();
    router.urlService!.rules!.otherwise({ state: 'b' });
    router.urlService!.rules!.when('/old', '/b');

    const taken = (path: string) =>
      foreign(fake, `https://example.test${path}`).interceptCalls.length;

    assert.equal(taken('/elsewhere'), 0);
    assert.equal(taken('/b'), 1);
    assert.equal(taken('/old'), 1);
    router.dispose();
  });

  it('takes a routed url below the base href, and leaves one outside it', () => {
    for (const baseHref of ['/app/', '/app/index.html']) {
      const { fake, router } = setup(
        { precommit: navigationPrecommit, baseHref },
        { href: 'https://example.test/app/a' },
      );

      const taken = (path: string) =>
        foreign(fake, `https://example.test${path}`).interceptCalls.length;

      assert.equal(taken('/app/b'), 1);
      assert.equal(taken('/b'), 0);
      assert.equal(taken('/apple/b'), 0);
      router.dispose();
    }

    // A base href without a directory holds every path.
    const { fake, router } = setup({
      precommit: navigationPrecommit,
      baseHref: '/app',
    });

    assert.equal(
      foreign(fake, 'https://example.test/b').interceptCalls.length,
      1,
    );
    router.dispose();
  });

  it('runs an allowed transition before the commit, then reads the committed entry without syncing again', async () => {
    const { fake, router, started } = setup();
    await router.stateService.go('a');
    started.length = 0;
    const seen: string[] = [];
    router.transitionService.onStart({ to: 'b' }, () => {
      seen.push(router.urlService!.url(), fake.window.location.pathname);
    });

    const { run, redirects } = foreign(fake, 'https://example.test/b?x=1#h');
    await run();

    assert.deepEqual(started, ['b']);
    // The router reads the navigation's url while the browser still shows the old one.
    assert.deepEqual(seen, ['/b?x=1#h', '/a']);
    assert.deepEqual(redirects, []);
    assert.deepEqual(fake.navigateCalls, []);
    assert.equal(router.globals.current.name, 'b');

    const b = fake.externalPush('/b?x=1#h');
    await flush();
    assert.deepEqual(started, ['b']);

    // A rejected Back returns to the precommitted entry.
    router.transitionService.onBefore({ from: 'b' }, () => false);
    fake.externalTraverse(0);
    await flush();
    assert.equal(fake.traverseCalls.at(-1)?.key, b.key);
    router.dispose();
  });

  it('cancels a rejected or ignored navigation with an AbortError, writing nothing', async () => {
    const { fake, router, started } = setup();
    // A state's own rule starts nothing at its url, so a second url for the state the router is on is what gets ignored.
    router.urlService!.rules!.when('/alias', () => ({ state: 'a' }));
    await router.stateService.go('a');
    started.length = 0;

    for (const path of ['/locked', '/alias']) {
      await assert.rejects(foreign(fake, `https://example.test${path}`).run(), {
        name: 'AbortError',
      });
      await flush();
    }

    assert.deepEqual(started, ['locked', 'a']);
    assert.deepEqual(fake.navigateCalls, []);
    assert.deepEqual(fake.traverseCalls, []);
    assert.equal(router.urlService!.url(), '/a');
    assert.equal(router.globals.current.name, 'a');

    // Nothing is left to swallow the next entry change.
    fake.externalPush('/b');
    await flush();
    assert.equal(router.globals.current.name, 'b');
    router.dispose();
  });

  it('commits a redirect, or a string url rule, through controller.redirect()', async () => {
    const { fake, router, started } = setup(
      { precommit: navigationPrecommit, baseHref: '/app/' },
      { href: 'https://example.test/app/a' },
    );

    router.urlService!.rules!.when('/old', '/b');
    await router.stateService.go('a');
    started.length = 0;

    const redir = foreign(fake, 'https://example.test/app/redir');
    await redir.run();
    assert.deepEqual(redir.redirects, ['/app/c']);
    fake.externalPush('/app/c');

    const old = foreign(fake, 'https://example.test/app/old');
    await old.run();
    assert.deepEqual(old.redirects, ['/app/b']);

    assert.deepEqual(started, ['redir', 'c', 'b']);
    assert.deepEqual(fake.navigateCalls, []);
    router.dispose();
  });

  it('commits a url whose rule starts no transition, and cancels one whose rules keep rewriting it', async () => {
    const { fake, router, started } = setup();
    router.urlService!.rules!.when('/noop', () => undefined);
    router.urlService!.rules!.when('/ping', '/pong');
    router.urlService!.rules!.when('/pong', '/ping');
    await router.stateService.go('a');
    started.length = 0;

    const noop = foreign(fake, 'https://example.test/noop');
    await noop.run();
    assert.deepEqual(noop.redirects, []);
    fake.externalPush('/noop');

    await assert.rejects(foreign(fake, 'https://example.test/ping').run(), {
      name: 'AbortError',
    });

    assert.deepEqual(started, []);
    assert.equal(router.globals.current.name, 'a');
    router.dispose();
  });

  it('releases its transition watcher when a url rule throws, or the navigation is aborted', async () => {
    const { fake, router } = setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    router.transitionService.onStart({ to: 'c' }, () => gate);
    router.urlService!.rules!.when('/throws', () => {
      throw new Error('rule failed');
    });
    await router.stateService.go('a');
    const hooks = router.transitionService.getHooks('onCreate').length;

    await assert.rejects(
      foreign(fake, 'https://example.test/throws').run(),
      /rule failed/,
    );
    assert.equal(router.transitionService.getHooks('onCreate').length, hooks);

    const slow = foreign(fake, 'https://example.test/c');
    const running = slow.run();
    assert.equal(
      router.transitionService.getHooks('onCreate').length,
      hooks + 1,
    );
    slow.abort();
    assert.equal(router.transitionService.getHooks('onCreate').length, hooks);
    // The browser's url is the router's again at once.
    assert.equal(router.urlService!.url(), '/a');
    await assert.rejects(running, { name: 'AbortError' });

    release();
    await flush();
    router.dispose();
  });

  it('leaves an entry change that is no push or replace to land before the commit, which still syncs nothing', async () => {
    for (const navigationType of [null, 'reload'] as const) {
      const { fake, router } = setup();
      await router.stateService.go('a');
      let synced = 0;
      router.locationService!.onChange(() => {
        synced++;
      });

      await foreign(fake, 'https://example.test/b').run();
      assert.equal(synced, 1);

      // navigation.updateCurrentEntry() changes the entry with no navigation type.
      fake.dispatchEntryChange({
        navigationType,
        from: fake.navigation.currentEntry!,
      });
      fake.externalPush('/b');
      await flush();

      assert.equal(synced, 1);
      router.dispose();
    }
  });

  it('syncs the next entry change when the navigation is aborted after its handler, before it commits', async () => {
    const { fake, router, started } = setup();
    await router.stateService.go('a');

    const { run, abort } = foreign(fake, 'https://example.test/b');
    await run();
    abort();
    started.length = 0;
    fake.externalPush('/c');
    await flush();

    assert.deepEqual(started, ['c']);
    router.dispose();
  });

  it('lets a newer transition that settles first navigate to its own url', async () => {
    const { fake, router } = setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    router.transitionService.onStart({ to: 'c' }, () => gate);
    await router.stateService.go('a');

    const slow = foreign(fake, 'https://example.test/c');
    const running = slow.run();
    await flush();
    await router.stateService.go('b');

    assert.deepEqual(
      fake.navigateCalls.map(({ url }) => url),
      ['/b'],
    );
    // The browser aborts the precommitted navigation as the newer one starts.
    slow.abort();
    await assert.rejects(running, { name: 'AbortError' });
    release();
    router.dispose();
  });

  it('navigates to the url of a newer transition to the precommitted url', async () => {
    const { fake, router } = setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    router.stateRegistry.register({
      name: 'slow',
      url: '/slow',
      params: { extra: null },
    });
    router.transitionService.onStart({ to: 'slow' }, (transition) =>
      transition.params().extra ? undefined : gate,
    );
    await router.stateService.go('a');

    const slow = foreign(fake, 'https://example.test/slow');
    const running = slow.run();
    await flush();
    await router.stateService.go('slow', { extra: '1' });

    assert.deepEqual(
      fake.navigateCalls.map(({ url }) => url),
      ['/slow'],
    );
    slow.abort();
    await assert.rejects(running, { name: 'AbortError' });
    assert.equal(router.urlService!.url(), '/slow');
    release();
    router.dispose();
  });

  it('warns in development when the window option lacks the controller globalThis has', (t) => {
    const fake = createFakeNavigationHost('https://example.test/a');
    const warn = t.mock.method(console, 'warn', () => undefined);

    const build = () => {
      const router = new UIRouter();
      router.plugin(navigationLocationPlugin, {
        precommit: navigationPrecommit,
        window: fake.window,
      });
      router.dispose();
    };

    build();
    assert.equal(warn.mock.callCount(), 0);

    // SAFETY: withGlobals sets any global by name; the type lists the browser ones.
    withGlobals({ NavigationPrecommitController: class {} } as never, build);
    assert.equal(warn.mock.callCount(), 1);
    assert.match(String(warn.mock.calls[0].arguments[0]), /precommit is off/);
  });

  it('cancels a navigation whose router is disposed while its transition runs', async () => {
    const { fake, router } = setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    router.transitionService.onStart({ to: 'c' }, () => gate);
    await router.stateService.go('a');

    const running = foreign(fake, 'https://example.test/c').run();
    await flush();
    router.dispose();
    release();

    await assert.rejects(running, { name: 'AbortError' });
  });

  it('takes a fragment of the page for hash urls, redirecting on the page path, and leaves another page’s', async () => {
    const { fake, router, started } = setup(
      { precommit: navigationPrecommit },
      {
        href: 'https://example.test/app/page?x=1#/a',
        plugin: hashNavigationLocationPlugin,
      },
    );

    await router.stateService.go('a');
    started.length = 0;

    for (const url of [
      'https://example.test/app/other?x=1#/b',
      'https://example.test/app/page?x=2#/b',
      'https://example.test/app/page?x=1#/elsewhere',
    ])
      assert.deepEqual(foreign(fake, url).interceptCalls, []);

    const redir = foreign(fake, 'https://example.test/app/page?x=1#/redir');
    await redir.run();

    assert.deepEqual(redir.redirects, ['/app/page?x=1#/c']);
    assert.deepEqual(started, ['redir', 'c']);

    await assert.rejects(
      foreign(fake, 'https://example.test/app/page?x=1#/locked').run(),
      { name: 'AbortError' },
    );
    router.dispose();
  });
});

describe('native LocationServices.rollback (#2505)', () => {
  // setImmediate, which the watchdog specs leave unmocked.
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

  const setupRollbackRouter = (
    options: {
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

  // A traversal that waits for the test to land or fail it.
  const deferredTraversals = () => {
    const calls: {
      key: string;
      info: BrowserNavigationOptions['info'];
      resolve: (entry: BrowserNavigationHistoryEntry) => void;
      reject: (error: Error) => void;
    }[] = [];

    const traverseOverride = (key: string, opts?: BrowserNavigationOptions) => {
      let resolve!: (entry: BrowserNavigationHistoryEntry) => void;
      let reject!: (error: Error) => void;

      const committed = new Promise<BrowserNavigationHistoryEntry>(
        (res, rej) => {
          resolve = res;
          reject = rej;
        },
      );

      calls.push({ key, info: opts?.info, resolve, reject });

      return { committed, finished: committed };
    };

    return { calls, traverseOverride };
  };

  const abortError = () => {
    const error = new Error('aborted');
    error.name = 'AbortError';

    return error;
  };

  // Lands a queued traversal as the browser does: navigate, then currententrychange.
  const land = (
    fake: FakeNavigationHost,
    key: string,
    info: BrowserNavigationOptions['info'],
  ) => {
    const { event, interceptCalls } = createFakeNavigateEvent({
      navigationType: 'traverse',
      info,
    });

    fake.dispatchNavigate(event);
    const from = fake.entries[fake.currentIndex];
    fake.currentIndex = fake.entries.findIndex((entry) => entry.key === key);
    fake.dispatchEntryChange({ navigationType: 'traverse', from });

    return interceptCalls;
  };

  it('traverses back to the committed entry on an aborted url traversal, without replacing history or looping sync', async () => {
    let appInterceptCount = 0;

    const { fake, router, syncEvents } = setupRollbackRouter({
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

    // Reading url() inside the guard leaves the committed key alone.
    router.transitionService.onBefore({ to: 'a' }, () => {
      assert.equal(router.urlService!.url(), '/a');

      return false;
    });

    const writesBefore = fake.navigateCalls.length;
    const interceptBefore = appInterceptCount;
    syncEvents.length = 0;

    fake.externalTraverse(1);
    await flush();

    assert.equal(fake.navigateCalls.length, writesBefore);
    assert.equal(fake.traverseCalls.length, 1);
    assert.equal(fake.traverseCalls[0].key, keyB);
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

    // The landing is swallowed, and the app's intercept doesn't run for it.
    assert.equal(syncEvents.length, 1);
    assert.equal(appInterceptCount, interceptBefore);
    assert.equal(fake.interceptCalls.at(-1)?.focusReset, 'manual');

    fake.externalPush('https://example.test/c');
    await flush();
    assert.equal(router.globals.current.name, 'c');

    router.dispose();
  });

  it('traverses back when a url-started redirect chain aborts', async () => {
    const { fake, router } = setupRollbackRouter();

    await router.stateService.go('a');
    const keyA = fake.navigation.currentEntry!.key;

    router.transitionService.onBefore({ to: 'b' }, (trans) =>
      trans.router.stateService.target('c'),
    );
    router.transitionService.onBefore({ to: 'c' }, () => false);

    const writesBefore = fake.navigateCalls.length;
    fake.externalPush('https://example.test/b');
    await flush();

    assert.equal(fake.navigateCalls.length, writesBefore);
    assert.equal(fake.traverseCalls.length, 1);
    assert.equal(fake.traverseCalls[0].key, keyA);
    assert.equal(fake.navigation.currentEntry?.key, keyA);

    router.dispose();
  });

  it('replaces as core for ignored transitions and programmatic aborts', async () => {
    const { fake, router } = setupRollbackRouter();
    await router.stateService.go('a');
    const writesBefore = fake.navigateCalls.length;

    fake.externalPush('https://example.test/a?extra=1');
    await router.stateService.transitionTo('a', {}, { source: 'url' });

    assert.equal(fake.traverseCalls.length, 0);
    assert.equal(fake.navigateCalls.length, writesBefore + 1);
    assert.equal(fake.navigateCalls.at(-1)?.url, '/a');
    assert.equal(fake.navigateCalls.at(-1)?.options?.history, 'replace');
    router.dispose();

    const { fake: fake2, router: router2 } = setupRollbackRouter();

    await router2.stateService.go('a');
    router2.transitionService.onBefore({ to: 'b' }, () => false);
    fake2.setLocation('https://example.test/b');
    const writes2Before = fake2.navigateCalls.length;
    await assert.rejects(router2.stateService.go('b'));

    assert.equal(fake2.traverseCalls.length, 0);
    assert.equal(fake2.navigateCalls.length, writes2Before + 1);
    assert.equal(fake2.navigateCalls.at(-1)?.options?.history, 'replace');
    router2.dispose();
  });

  it('replaces when the committed entry is current, gone, or unknown', async () => {
    const { fake, router } = setupRollbackRouter();
    await router.stateService.go('a');

    router.transitionService.onBefore({ to: 'b' }, () => false);
    // A url change that kept the entry.
    fake.setLocation('https://example.test/b');
    const writesBefore = fake.navigateCalls.length;

    await assert.rejects(
      router.stateService.transitionTo('b', {}, { source: 'url' }),
    );

    assert.equal(fake.traverseCalls.length, 0);
    assert.equal(fake.navigateCalls.length, writesBefore + 1);
    assert.equal(fake.navigateCalls.at(-1)?.url, '/a');

    // The committed entry left history.
    fake.entries[1].key = 'k-replaced';
    fake.externalPush('https://example.test/b');
    await flush();
    assert.equal(fake.traverseCalls.length, 0);
    assert.equal(fake.navigateCalls.at(-1)?.url, '/a');
    assert.equal(fake.navigateCalls.at(-1)?.options?.history, 'replace');
    router.dispose();

    // No current entry at install: nothing to return to.
    const fake2 = createFakeNavigationHost('https://example.test/');
    fake2.currentIndex = -1;
    const router2 = new UIRouter();

    const service = new NavigationLocationService(router2, {
      window: fake2.window,
    });

    const aborted: NavigationTransition = {
      promise: Promise.resolve(),
      redirectedFrom: () => null,
      options: () => ({ source: 'url' }),
      error: () => ({ type: RejectType.ABORTED }),
    };

    assert.equal(service.rollback('/', aborted), false);
    assert.equal(fake2.traverseCalls.length, 0);
    service.dispose();
  });

  it('ignores an AbortError, and replaces then reports any other refusal', async () => {
    const deferred = deferredTraversals();

    const { fake, router } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    const reported: unknown[] = [];

    router.stateService.defaultErrorHandler((error) => {
      reported.push(error);
    });

    await router.stateService.go('a');
    router.transitionService.onBefore({ to: 'b' }, () => false);

    fake.externalPush('https://example.test/b');
    await flush();
    assert.equal(deferred.calls.length, 1);

    // A newer push syncs before the traversal settles.
    const writesBeforePush = fake.navigateCalls.length;
    fake.externalPush('https://example.test/c');
    await flush();
    assert.equal(router.globals.current.name, 'c');

    deferred.calls[0].reject(abortError());
    await flush();
    assert.equal(fake.navigateCalls.length, writesBeforePush);
    assert.equal(router.urlService!.url(), '/c');
    assert.deepEqual(reported, []);

    // A refusal with no newer navigation puts the url back, as core.
    router.transitionService.onBefore({ to: 'a' }, () => false);
    fake.externalPush('https://example.test/a');
    await flush();
    assert.equal(deferred.calls.length, 2);

    const refused = new Error('entry gone');
    refused.name = 'InvalidStateError';
    deferred.calls[1].reject(refused);
    await flush();
    assert.equal(fake.navigateCalls.at(-1)?.url, '/c');
    assert.equal(fake.navigateCalls.at(-1)?.options?.history, 'replace');
    assert.deepEqual(reported, [refused]);

    // A refusal after a newer navigation only reports.
    router.transitionService.onBefore({ to: 'b' }, () => false);
    fake.externalPush('https://example.test/b');
    await flush();
    assert.equal(deferred.calls.length, 3);
    const writesBeforeLast = fake.navigateCalls.length;
    fake.externalPush('https://example.test/c?n=1');
    await flush();
    deferred.calls[2].reject(refused);
    await flush();
    assert.equal(fake.navigateCalls.length, writesBeforeLast);
    assert.deepEqual(reported, [refused, refused]);

    // After dispose a refusal neither writes nor reports.
    fake.externalPush('https://example.test/b');
    await flush();
    const pending = deferred.calls.at(-1)!;
    router.dispose();
    pending.reject(refused);
    await flush();
    assert.equal(reported.length, 2);
  });

  it('returns to where the user went when an overtaken traversal still lands (Chromium)', async () => {
    const deferred = deferredTraversals();

    const { fake, router, syncEvents } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    await router.stateService.go('a');
    const keyA = fake.navigation.currentEntry!.key;
    router.transitionService.onBefore({ to: 'b' }, () => false);

    fake.externalPush('https://example.test/b');
    await flush();
    assert.equal(deferred.calls.length, 1);
    assert.equal(deferred.calls[0].key, keyA);

    // The app navigates before the traversal lands.
    await router.stateService.go('c');
    const keyC = fake.navigation.currentEntry!.key;

    // The superseded traversal lands anyway: it is not swallowed, and traverses back to /c.
    syncEvents.length = 0;
    land(fake, keyA, deferred.calls[0].info);
    deferred.calls[0].resolve(fake.navigation.currentEntry!);
    assert.equal(syncEvents.length, 0);
    assert.equal(deferred.calls.length, 2);
    assert.equal(deferred.calls[1].key, keyC);

    land(fake, keyC, deferred.calls[1].info);
    deferred.calls[1].resolve(fake.navigation.currentEntry!);
    await flush();
    assert.equal(syncEvents.length, 0);
    assert.equal(router.globals.current.name, 'c');
    assert.equal(router.urlService!.url(), '/c');

    router.dispose();
  });

  it('syncs an overtaken landing whose departure entry is unknown or gone', async () => {
    const deferred = deferredTraversals();

    const { fake, router, syncEvents } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    await router.stateService.go('a');
    const keyA = fake.navigation.currentEntry!.key;
    router.transitionService.onBefore({ to: 'b' }, () => false);
    fake.externalPush('https://example.test/b');
    await flush();
    await router.stateService.go('c');

    // The entry the user is on as it lands is gone from history.
    const c = fake.entries[fake.currentIndex];
    c.key = 'k-gone';
    syncEvents.length = 0;

    const { event } = createFakeNavigateEvent({
      navigationType: 'traverse',
      info: deferred.calls[0].info,
    });

    fake.dispatchNavigate(event);
    fake.entries.splice(fake.currentIndex, 1);
    fake.currentIndex = fake.entries.findIndex((entry) => entry.key === keyA);
    fake.dispatchEntryChange({ navigationType: 'traverse', from: c });
    await flush();

    assert.equal(deferred.calls.length, 1);
    assert.equal(syncEvents.length, 1);
    assert.equal(router.globals.current.name, 'a');

    router.dispose();
  });

  it('forgets a traversal that commits before its entry change, or fails after its navigate event', async () => {
    const deferred = deferredTraversals();

    const { fake, router, syncEvents } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    await router.stateService.go('a');
    const keyA = fake.navigation.currentEntry!.key;
    router.transitionService.onBefore({ to: 'b' }, () => false);

    // Commits first: a later navigation no longer marks it overtaken.
    fake.externalPush('https://example.test/b');
    await flush();
    deferred.calls[0].resolve(fake.navigation.currentEntry!);
    await flush();
    land(fake, keyA, deferred.calls[0].info);
    assert.equal(router.globals.current.name, 'a');

    // Fails after its navigate event: the next entry change syncs.
    fake.externalPush('https://example.test/b');
    await flush();

    const { event } = createFakeNavigateEvent({
      navigationType: 'traverse',
      info: deferred.calls[1].info,
    });

    fake.dispatchNavigate(event);
    deferred.calls[1].reject(abortError());
    await flush();
    syncEvents.length = 0;
    fake.externalPush('https://example.test/c');
    await flush();
    assert.equal(syncEvents.length, 1);
    assert.equal(router.globals.current.name, 'c');

    router.dispose();
  });

  it('a second rejected traversal while one is queued still ends on the committed entry', async () => {
    const deferred = deferredTraversals();

    const { fake, router } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    await router.stateService.go('a');
    await router.stateService.go('b');
    await router.stateService.go('c');
    const keyC = fake.navigation.currentEntry!.key;
    router.transitionService.onBefore({ from: 'c' }, () => false);

    fake.externalTraverse(2);
    await flush();
    assert.equal(deferred.calls.length, 1);

    // A second Back before the first rollback lands.
    fake.externalTraverse(1);
    await flush();
    assert.equal(deferred.calls.length, 2);
    assert.equal(deferred.calls[1].key, keyC);

    // The browser drops the first and lands the second.
    deferred.calls[0].reject(abortError());
    land(fake, keyC, deferred.calls[1].info);
    deferred.calls[1].resolve(fake.navigation.currentEntry!);
    await flush();

    assert.equal(fake.navigation.currentEntry?.key, keyC);
    assert.equal(router.globals.current.name, 'c');
    assert.equal(router.urlService!.url(), '/c');

    router.dispose();
  });

  it("leaves another router on the same window to sync a rollback's landing it did not start", async () => {
    const deferred = deferredTraversals();

    const { fake, router } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    const other = new UIRouter();
    other.plugin(navigationLocationPlugin, { window: fake.window });
    other.plugin(urlRulesPlugin);
    other.stateRegistry.register({ name: 'a', url: '/a' });
    other.stateRegistry.register({ name: 'b', url: '/b' });
    other.urlService!.onChange((event) => other.urlService!.sync(event));

    await router.stateService.go('a');
    await router.stateService.go('b');
    await flush();
    const keyB = fake.navigation.currentEntry!.key;
    assert.equal(other.globals.current.name, 'b');

    router.transitionService.onBefore({ to: 'a' }, () => false);
    fake.externalTraverse(1);
    await flush();
    assert.equal(other.globals.current.name, 'a');
    assert.equal(deferred.calls.length, 1);
    assert.equal(deferred.calls[0].key, keyB);

    land(fake, keyB, deferred.calls[0].info);
    deferred.calls[0].resolve(fake.navigation.currentEntry!);
    await flush();

    assert.equal(router.globals.current.name, 'b');
    assert.equal(other.globals.current.name, 'b');

    other.dispose();
    router.dispose();
  });

  it('expires an overtaken traversal the browser drops (Firefox): puts the url back once, unsynced, and skips its entry until a traversal lands there', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const deferred = deferredTraversals();

    const { fake, router, syncEvents } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    await router.stateService.go('a');
    const keyA = fake.navigation.currentEntry!.key;
    router.transitionService.onBefore({ to: 'b' }, () => false);
    router.transitionService.onBefore({ to: 'c' }, () => false);

    fake.externalPush('https://example.test/b');
    await flush();
    assert.equal(deferred.calls.length, 1);

    // A second rejected push overtakes the traversal; asking again joins it.
    router.urlService!.url('/c', false);
    await flush();
    assert.equal(deferred.calls.length, 2);
    assert.equal(deferred.calls[1].info, deferred.calls[0].info);
    assert.equal(router.urlService!.url(), '/c');

    const writes = fake.navigateCalls.length;
    syncEvents.length = 0;
    t.mock.timers.tick(499);
    assert.equal(fake.navigateCalls.length, writes);
    t.mock.timers.tick(1);
    assert.equal(fake.navigateCalls.length, writes + 1);
    assert.equal(fake.navigateCalls.at(-1)?.url, '/a');
    assert.equal(fake.navigateCalls.at(-1)?.options?.history, 'replace');
    assert.equal(syncEvents.length, 0);
    assert.equal(router.globals.current.name, 'a');

    // The put-back entry shows the last good url, so a rollback returns there rather than to the dropped entry.
    const putBack = fake.navigation.currentEntry!.key;
    assert.notEqual(putBack, keyA);
    fake.externalPush('https://example.test/b');
    await flush();
    assert.equal(deferred.calls.length, 3);
    assert.equal(deferred.calls[2].key, putBack);

    // The next traversal to the dropped entry gets the dropped one's info, and syncs as any other.
    fake.externalPush('https://example.test/a?n=1');
    await flush();
    syncEvents.length = 0;
    land(fake, keyA, deferred.calls[0].info);
    deferred.calls[0].resolve(fake.navigation.currentEntry!);
    await flush();
    assert.equal(syncEvents.length, 1);

    // Settled, it is no longer dropped: a rollback there traverses again.
    fake.externalPush('https://example.test/b');
    await flush();
    assert.equal(deferred.calls.length, 4);
    assert.equal(deferred.calls[3].key, keyA);

    router.dispose();
  });

  it('leaves a dropped traversal a newer navigation took over alone, and forgets its watchdog on dispose', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const deferred = deferredTraversals();

    const { fake, router } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    await router.stateService.go('a');
    const stop = router.transitionService.onBefore({ to: 'b' }, () => false);
    fake.externalPush('https://example.test/b');
    await flush();
    stop();

    await router.stateService.go('c');
    const writes = fake.navigateCalls.length;
    t.mock.timers.tick(500);
    assert.equal(fake.navigateCalls.length, writes);
    assert.equal(router.globals.current.name, 'c');

    // A second drop, still armed when the service goes.
    router.transitionService.onBefore({ to: 'b' }, () => false);
    fake.externalPush('https://example.test/b');
    await flush();
    router.urlService!.url('/a', false);
    router.dispose();
    t.mock.timers.tick(500);
    assert.equal(fake.navigateCalls.length, writes + 1);
  });

  it('keeps the rejected url’s entry when the router writes that url during the rollback, and returns there if the traversal lands', async () => {
    const deferred = deferredTraversals();

    const { fake, router, syncEvents } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    await router.stateService.go('a');
    const keyA = fake.navigation.currentEntry!.key;
    const stop = router.transitionService.onBefore({ to: 'b' }, () => false);
    fake.externalPush('https://example.test/b');
    await flush();
    const keyB = fake.navigation.currentEntry!.key;
    stop();

    const writes = fake.navigateCalls.length;
    await router.stateService.go('b');
    assert.equal(fake.navigateCalls.length, writes);

    syncEvents.length = 0;
    land(fake, keyA, deferred.calls[0].info);
    assert.equal(syncEvents.length, 0);
    assert.equal(deferred.calls.length, 2);
    assert.equal(deferred.calls[1].key, keyB);

    land(fake, keyB, deferred.calls[1].info);
    await flush();
    assert.equal(syncEvents.length, 0);
    assert.equal(router.globals.current.name, 'b');
    assert.equal(router.urlService!.url(), '/b');

    router.dispose();
  });

  it('a newer push rejected while the bounce is in flight returns to the entry the rollback landed on', async () => {
    const deferred = deferredTraversals();

    const { fake, router } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    await router.stateService.go('a');
    await router.stateService.go('b');
    const keyB = fake.navigation.currentEntry!.key;
    router.transitionService.onBefore({ from: 'b' }, () => false);

    // A rejected push, then a push that overtakes its rollback.
    fake.externalPush('https://example.test/a');
    await flush();
    assert.equal(deferred.calls.length, 1);
    fake.externalPush('https://example.test/c');
    const keyC = fake.navigation.currentEntry!.key;

    // The rollback lands late and bounces to /c; the push is then rejected.
    land(fake, keyB, deferred.calls[0].info);
    assert.equal(deferred.calls[1].key, keyC);
    await flush();
    assert.equal(router.globals.current.name, 'b');

    land(fake, keyC, deferred.calls[1].info);
    await flush();
    assert.equal(deferred.calls.length, 3);
    assert.equal(deferred.calls[2].key, keyB);
    land(fake, keyB, deferred.calls[2].info);
    await flush();
    assert.equal(fake.navigation.currentEntry?.key, keyB);
    assert.equal(router.globals.current.name, 'b');

    router.dispose();
  });

  it('a queued rollback that lands overtaken stays when a newer rollback heads for the same entry (Chromium)', async () => {
    const deferred = deferredTraversals();

    const { fake, router, syncEvents } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    await router.stateService.go('a');
    await router.stateService.go('b');
    await router.stateService.go('c');
    const keyC = fake.navigation.currentEntry!.key;
    router.transitionService.onBefore({ from: 'c' }, () => false);

    fake.externalTraverse(2);
    await flush();
    fake.externalTraverse(1);
    await flush();
    assert.equal(deferred.calls.length, 2);

    // The browser lands the first anyway; the second then has nowhere to go.
    syncEvents.length = 0;
    land(fake, keyC, deferred.calls[0].info);
    deferred.calls[0].resolve(fake.navigation.currentEntry!);
    deferred.calls[1].resolve(fake.navigation.currentEntry!);
    await flush();

    assert.equal(deferred.calls.length, 2);
    assert.equal(syncEvents.length, 0);
    assert.equal(fake.navigation.currentEntry?.key, keyC);
    assert.equal(router.globals.current.name, 'c');

    router.dispose();
  });

  it('a URL-less state opened during the rollback traversal keeps the entry it lands on, and reads its url', async () => {
    const deferred = deferredTraversals();

    const { fake, router, syncEvents } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    router.stateRegistry.register({ name: 'overlay' });
    await router.stateService.go('a');
    const keyA = fake.navigation.currentEntry!.key;
    const stop = router.transitionService.onBefore({ to: 'b' }, () => false);
    fake.externalPush('https://example.test/b');
    await flush();
    assert.equal(deferred.calls.length, 1);

    const writes = fake.navigateCalls.length;
    await router.stateService.go('overlay');
    assert.equal(fake.navigateCalls.length, writes);
    assert.equal(router.urlService!.url(), '/b');

    syncEvents.length = 0;
    land(fake, keyA, deferred.calls[0].info);
    deferred.calls[0].resolve(fake.navigation.currentEntry!);
    await flush();
    assert.equal(syncEvents.length, 0);
    assert.equal(router.globals.current.name, 'overlay');
    assert.equal(router.urlService!.url(), '/a');

    // The url read on landing is /a, not the rejected /b, so an aborted go() leaves it alone.
    router.transitionService.onBefore({ to: 'c' }, () => false);
    await assert.rejects(router.stateService.go('c'));
    assert.equal(fake.navigateCalls.length, writes);

    // The entry it landed on is where the next rollback returns.
    stop();
    router.transitionService.onBefore({ to: 'b' }, () => false);
    fake.externalPush('https://example.test/b');
    await flush();
    assert.equal(deferred.calls.length, 2);
    assert.equal(deferred.calls[1].key, keyA);

    router.dispose();
  });

  it('a URL-less state opened during a rollback traversal the browser refuses survives the put-back', async () => {
    const deferred = deferredTraversals();

    const { fake, router, syncEvents } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    const reported: unknown[] = [];
    router.stateService.defaultErrorHandler((error) => reported.push(error));
    router.stateRegistry.register({ name: 'overlay' });
    await router.stateService.go('a');
    router.transitionService.onBefore({ to: 'b' }, () => false);
    fake.externalPush('https://example.test/b');
    await flush();
    const writes = fake.navigateCalls.length;

    await router.stateService.go('overlay');
    syncEvents.length = 0;
    const refused = new Error('entry gone');
    refused.name = 'InvalidStateError';
    deferred.calls[0].reject(refused);
    await flush();

    assert.deepEqual(reported, [refused]);
    assert.equal(fake.navigateCalls.length, writes + 1);
    assert.equal(fake.navigateCalls.at(-1)?.url, '/a');
    assert.equal(fake.navigateCalls.at(-1)?.options?.history, 'replace');
    assert.equal(syncEvents.length, 0);
    assert.equal(router.globals.current.name, 'overlay');
    assert.equal(router.urlService!.url(), '/a');

    // The put-back entry is where the next rollback returns.
    const putBack = fake.navigation.currentEntry!.key;
    fake.externalPush('https://example.test/b');
    await flush();
    assert.equal(deferred.calls.length, 2);
    assert.equal(deferred.calls[1].key, putBack);

    router.dispose();
  });

  it('a go() to the rejected url’s own state as the rollback traversal lands keeps that url', async () => {
    const deferred = deferredTraversals();

    const { fake, router, syncEvents } = setupRollbackRouter({
      traverseOverride: deferred.traverseOverride,
    });

    await router.stateService.go('a');
    const keyA = fake.navigation.currentEntry!.key;
    const stop = router.transitionService.onBefore({ to: 'b' }, () => false);
    fake.externalPush('https://example.test/b');
    await flush();
    const keyB = fake.navigation.currentEntry!.key;
    stop();

    // Microtasks run between the traversal's navigate event and its entry change.
    const { event } = createFakeNavigateEvent({
      navigationType: 'traverse',
      info: deferred.calls[0].info,
    });

    fake.dispatchNavigate(event);
    const writes = fake.navigateCalls.length;
    await router.stateService.go('b');
    assert.equal(fake.navigateCalls.length, writes);

    syncEvents.length = 0;
    fake.currentIndex = fake.entries.findIndex((entry) => entry.key === keyA);
    fake.dispatchEntryChange({
      navigationType: 'traverse',
      from: fake.entries.find((entry) => entry.key === keyB)!,
    });
    deferred.calls[0].resolve(fake.navigation.currentEntry!);
    assert.equal(deferred.calls.length, 2);
    assert.equal(deferred.calls[1].key, keyB);

    land(fake, keyB, deferred.calls[1].info);
    deferred.calls[1].resolve(fake.navigation.currentEntry!);
    await flush();
    assert.equal(syncEvents.length, 0);
    assert.equal(router.globals.current.name, 'b');
    assert.equal(router.urlService!.url(), '/b');

    // The url read on the bounce's landing is /b, so an aborted go() leaves it alone.
    router.transitionService.onBefore({ to: 'c' }, () => false);
    await assert.rejects(router.stateService.go('c'));
    assert.equal(fake.navigateCalls.length, writes);

    router.dispose();
  });
});

describe('url() write errors and layout flush', () => {
  it('rethrows a committed rejection other than AbortError', () => {
    let onRejected: ((error: Error) => void) | undefined;

    const fake = createFakeNavigationHost('https://example.test/', '/', {
      committedOverride: () => {
        const committed = new Promise<BrowserNavigationHistoryEntry>(() => {});

        // Keeps the handler, so the test calls it without an unhandled rejection.
        return Object.defineProperty(committed, 'catch', {
          value: (handler: (error: Error) => void) => {
            onRejected = handler;

            return committed;
          },
        });
      },
    });

    const router = new UIRouter();
    router.plugin(navigationLocationPlugin, { window: fake.window });
    router.urlService!.url('/next', false);

    const failure = new TypeError('blocked');
    assert.throws(() => onRejected?.(failure), failure);
    assert.doesNotThrow(() => onRejected?.(abortError()));

    router.dispose();
  });

  it('settles an intercepted traversal without a document to flush', async () => {
    const fake = createFakeNavigationHost('https://example.test/a');
    const router = new UIRouter();

    withGlobals({ document: undefined }, () =>
      router.plugin(navigationLocationPlugin, {
        window: { location: fake.window.location, navigation: fake.navigation },
        baseHref: '/',
        interceptTraverse: true,
      }),
    );

    fake.entries.push({ key: 'k-b', url: 'https://example.test/b' });
    const { handlers } = fake.externalTraverse(1);
    const readsBefore = fake.scrollHeightReads;
    await handlers[0]();
    assert.equal(fake.scrollHeightReads, readsBefore);

    router.dispose();
  });
});

const abortError = () => {
  const error = new Error('aborted');
  error.name = 'AbortError';

  return error;
};

describe('composition with a core 6 router', () => {
  it("builds on core's router and transition without a cast, and rolls back core's aborted url transition", async () => {
    const fake = createFakeNavigationHost('https://example.test/');
    const router = new CoreUIRouter();
    router.plugin(servicesPlugin);
    router.plugin(coreMemoryLocationPlugin);

    // The core adapter's mapping (#2917): a boolean to the function, and core's update as the service's sync.
    const adapt = (precommit: boolean) =>
      new NavigationLocationService<CoreTransition, CoreUIRouter>(
        Object.assign(router, {
          urlService: Object.assign(router.urlService, {
            _update: (read?: true) =>
              // oxlint-disable-next-line typescript/no-deprecated -- core 6's update is on its deprecated urlRouter
              router.urlRouter.update(read),
          }),
        }),
        {
          window: fake.window,
          precommit: precommit ? navigationPrecommit : undefined,
        },
      );

    const service = adapt(true);

    // What the precommit option's doc says a router and its transitions must have.
    const read: [number, number | undefined, boolean | undefined, unknown] = [
      router.globals.lastStartedTransitionId,
      router.globals.transition?.$id,
      router.globals.transition?.success,
      router.urlService.match({ path: '/', search: {}, hash: '' })?.rule._group,
    ];

    assert.equal(read.length, 4);

    const committed = fake.navigation.currentEntry!.key;
    let created: CoreTransition | undefined;

    router.transitionService.onCreate({}, (transition) => {
      created = transition;
    });
    router.stateRegistry.register({ name: 'b', url: '/b' });
    router.transitionService.onBefore({ to: 'b' }, () => false);
    fake.externalPush('https://example.test/b');

    await assert.rejects(
      router.stateService.transitionTo('b', {}, { source: 'url' }),
    );

    assert.equal(service.rollback('/', created!), true);
    assert.equal(fake.traverseCalls[0].key, committed);

    service.dispose();
    router.dispose();
  });
});

describe('compat navigationLocationPlugin', () => {
  it("calls each url change listener once with no event on dispose, as core 6's does", () => {
    const fake = createFakeNavigationHost('https://example.test/');
    const router = new CompatUIRouter();

    const plugin = router.plugin(compatNavigationLocationPlugin, {
      window: fake.window,
    });

    const log: string[] = [];

    router.urlService!.onChange((event) =>
      log.push(`first ${event ? 'event' : 'no event'}`),
    );
    router.urlService!.onChange(() => log.push('second'));
    const off = router.urlService!.onChange(() => log.push('removed'));
    off();

    assert.equal(plugin.name, 'vanilla.navigationLocation');
    assert.ok(router.getPlugin('runtime.urlRules'));
    assert.ok(router.getPlugin('runtime.lazyLoad'));
    router.dispose();
    assert.deepEqual(log, ['first no event', 'second']);
    assert.equal(fake.navigateListeners.size, 0);
  });

  it('calls each listener once on dispose with the compat push-state fallback', () => {
    const fake = createFakeNavigationHost('https://example.test/');
    const router = new CompatUIRouter();

    const plugin = withGlobals({ navigation: undefined }, () =>
      router.plugin(compatNavigationLocationPlugin, {
        fallback: (r, options) =>
          compatPushStateLocationPlugin(r, {
            ...options,
            window: withoutNavigation(fake),
          }),
      }),
    );

    let calls = 0;
    router.urlService!.onChange(() => calls++);

    assert.equal(plugin.name, 'vanilla.pushStateLocation');
    router.dispose();
    assert.equal(calls, 1);
  });
});
