import { afterEach, describe, expect, it } from 'vitest';
import { UIRouter as CoreUIRouter } from '@uirouter/core';
import { UIRouter } from 'ui-router-runtime';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import type {
  ConfigEvent,
  InvalidEvent,
  ResultEvent,
  RouterEvent,
  StatesEvent,
  TransitionEvent,
} from '../event-schema.ts';
import { observe } from '../router-events.ts';

const routers: { dispose(): void }[] = [];

afterEach(() => routers.splice(0).forEach((router) => router.dispose()));

const headless = () => {
  const router = new UIRouter();
  routers.push(router);
  router.stateService.defaultErrorHandler(() => {});

  return router;
};

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const byType = <T extends RouterEvent['type']>(
  events: readonly RouterEvent[],
  type: T,
) =>
  events.filter(
    (event): event is Extract<RouterEvent, { type: T }> => event.type === type,
  );

describe('observe on headless ui-router-runtime', () => {
  it('observes transitions, state changes and config without viewService or urlService', async () => {
    const router = headless();
    router.stateRegistry.register({ name: 'home' });
    router.stateRegistry.register({ name: 'item', params: { id: null } });

    const events: RouterEvent[] = [];

    const stop = observe(router, (event) => events.push(event), {
      views: true,
      timeResolves: true,
    });

    expect(byType(events, 'views')).toEqual([]);
    expect(byType(events, 'config')).toEqual<ConfigEvent[]>([
      expect.objectContaining({
        type: 'config',
        location: {
          kind: 'other',
          plugin: null,
          baseHref: '',
          hashPrefix: '',
          html5Mode: false,
        },
        strictMode: true,
        caseInsensitive: false,
        plugins: [],
      }),
    ]);

    const initialStates = byType(events, 'states')[0];
    expect(initialStates?.states.map((s) => s.name)).toEqual(['home', 'item']);
    expect(initialStates?.states[1]?.params).toEqual([
      expect.objectContaining({
        id: 'id',
        array: false,
        squash: false,
      }),
    ]);

    router.stateRegistry.register({ name: 'settings' });

    const latestStates: StatesEvent | undefined = byType(events, 'states').at(
      -1,
    );

    expect(latestStates?.states.map((s) => s.name)).toEqual([
      'home',
      'item',
      'settings',
    ]);

    await router.stateService.go('item', { id: '42' });

    const transitions: TransitionEvent[] = byType(events, 'transition');
    const results: ResultEvent[] = byType(events, 'result');
    expect(transitions).toHaveLength(1);
    expect(transitions[0]).toMatchObject({
      from: '',
      to: 'item',
      toParams: { id: '42' },
      entering: ['item'],
    });
    expect(results).toEqual([
      expect.objectContaining({ id: transitions[0]?.id, outcome: 'success' }),
    ]);
    expect(byType(events, 'current').at(-1)).toMatchObject({
      name: 'item',
      params: { id: '42' },
    });

    stop();
  });

  it('classifies every rejection outcome on a headless runtime router', async () => {
    const router = headless();

    for (const name of ['a', 'b', 'held', 'abort', 'redirect', 'boom'])
      router.stateRegistry.register({ name });

    let release = () => {};

    router.transitionService.onStart(
      { to: 'held' },
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    router.transitionService.onBefore({ to: 'abort' }, () => false);
    router.transitionService.onBefore({ to: 'redirect' }, () =>
      router.stateService.target('b'),
    );
    router.transitionService.onStart({ to: 'boom' }, () => {
      throw new RangeError('kaboom');
    });

    const events: RouterEvent[] = [];

    const stop = observe(router, (event) => events.push(event), {
      views: true,
    });

    await router.stateService.go('a');
    // IGNORED: same state and params.
    await router.stateService.go('a');
    // ABORTED: hook returns false.
    await router.stateService.go('abort').catch(() => {});
    // REDIRECTED: hook redirects to 'b'.
    await router.stateService.go('redirect');
    await flush();
    // SUPERSEDED: 'held' superseded by 'a'.
    const pending = router.stateService.go('held').catch(() => {});
    await flush();
    await router.stateService.go('a');
    release();
    await pending;
    // ERROR: hook throws Error.
    await router.stateService.go('boom').catch(() => {});
    // INVALID: unknown target state.
    await router.stateService.go('missing').catch(() => {});

    const outcomes = byType(events, 'result').map((r) => r.outcome);
    expect(outcomes).toEqual([
      'success',
      'ignored',
      'aborted',
      'redirected',
      'success',
      'success',
      'superseded',
      'error',
    ]);
    expect(byType(events, 'result').at(-1)).toMatchObject({
      outcome: 'error',
      errorName: 'RangeError',
      message: 'kaboom',
    });

    // ui-router-runtime moves onInvalid() to onInvalidPlugin (#2732): without it, observe() sees no invalid target.
    const invalids: InvalidEvent[] = byType(events, 'invalid');
    expect(invalids).toEqual(
      'onInvalid' in router.stateService
        ? [expect.objectContaining({ from: 'a', to: 'missing' })]
        : [],
    );

    stop();
  });

  it('flags a dynamic-only param change, and not a reload, without Transition.dynamic()', async () => {
    const router = headless();
    router.stateRegistry.register({
      name: 'list',
      params: { page: { value: 1, dynamic: true }, sort: { value: 'a' } },
    });

    const events: RouterEvent[] = [];
    const stop = observe(router, (event) => events.push(event));

    await router.stateService.go('list');
    await router.stateService.go('list', { page: 2 });
    await router.stateService.go('list', { sort: 'b' });
    await router.stateService.go('list', { page: 3 }, { reload: true });

    expect(byType(events, 'transition').map((t) => t.dynamic)).toEqual([
      false,
      true,
      false,
      false,
    ]);

    stop();
  });

  it('names the invalid params of a headless target from its path', async () => {
    const router = headless();
    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({
      name: 'parent',
      params: { id: { value: 0, type: 'int' } },
    });
    router.stateRegistry.register({ name: 'parent.child' });

    const events: RouterEvent[] = [];
    const stop = observe(router, (event) => events.push(event));

    await router.stateService
      .go('parent.child', { id: 'nope' })
      .catch(() => {});

    expect(byType(events, 'result').at(-1)).toMatchObject({
      outcome: 'invalid',
      invalidParams: ['id'],
    });

    stop();
  });

  it('observes a headless router whose state service has no onInvalid', async () => {
    const router = headless();
    router.stateRegistry.register({ name: 'home' });
    // As ui-router-runtime without its onInvalidPlugin.
    Object.defineProperty(router.stateService, 'onInvalid', {
      value: undefined,
    });

    const events: RouterEvent[] = [];
    const stop = observe(router, (event) => events.push(event));

    await router.stateService.go('home');
    await router.stateService.go('missing').catch(() => {});

    expect(byType(events, 'result').map((r) => r.outcome)).toEqual(['success']);
    expect(byType(events, 'invalid')).toEqual([]);

    stop();
  });

  it('reports invalid targets only to observers that start after onInvalid is installed', async () => {
    const router = headless();
    const { onInvalid } = router.stateService;
    // As ui-router-runtime before its onInvalidPlugin installs.
    Object.defineProperty(router.stateService, 'onInvalid', {
      value: undefined,
      writable: true,
    });

    const early: RouterEvent[] = [];
    const stopEarly = observe(router, (event) => early.push(event));

    // As onInvalidPlugin does.
    router.stateService.onInvalid = onInvalid;

    const late: RouterEvent[] = [];
    const stopLate = observe(router, (event) => late.push(event));

    await router.stateService.go('missing').catch(() => {});

    expect(byType(early, 'invalid')).toEqual([]);
    expect(byType(late, 'invalid')).toEqual<InvalidEvent[]>([
      expect.objectContaining({ to: 'missing' }),
    ]);

    stopLate();
    stopEarly();
  });

  it('reads urlMatcherFactory config when urlRulesPlugin is installed without a location plugin', () => {
    const router = headless();
    router.plugin(urlRulesPlugin);
    router.urlService?.config.strictMode(false);
    router.urlService?.config.caseInsensitive(true);

    const events: RouterEvent[] = [];

    const stop = observe(router, (event) => events.push(event), {
      views: true,
    });

    expect(byType(events, 'config')[0]).toMatchObject({
      location: {
        kind: 'other',
        plugin: null,
        baseHref: '',
        hashPrefix: '',
        html5Mode: false,
      },
      strictMode: false,
      caseInsensitive: true,
      plugins: ['runtime.urlRules'],
    });

    stop();
  });

  it('handles @uirouter/core without a location plugin installed', () => {
    const router = new CoreUIRouter();
    routers.push(router);

    const events: RouterEvent[] = [];
    const stop = observe(router, (event) => events.push(event));

    expect(byType(events, 'config')[0]).toMatchObject({
      location: {
        kind: 'other',
        plugin: null,
        baseHref: '',
        hashPrefix: '',
        html5Mode: false,
      },
      strictMode: true,
      caseInsensitive: false,
    });

    stop();
  });
});
