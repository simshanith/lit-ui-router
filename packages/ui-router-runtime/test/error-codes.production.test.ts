import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { lazyLoadPlugin } from '../src/lazy-load.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import {
  NavigationLocationService,
  navigationLocationPlugin,
} from '../src/navigation-location.ts';
import type {
  BrowserNavigateEvent,
  BrowserNavigationInterceptOptions,
  BrowserNavigationWindow,
} from '../src/navigation-location.ts';
import { navigationPrecommit } from '../src/navigation-precommit.ts';
import { Rejection } from '../src/rejection.ts';
import {
  Resolvable,
  ResolveContext,
  resolvesPlugin,
  services,
} from '../src/resolves.ts';
import { UIRouter } from '../src/router.ts';
import { requireUrlRules, requireUrlService } from '../src/installed.ts';
import { urlRulesPlugin } from '../src/rules.ts';
import type { StateDeclaration } from '../src/state-tree.ts';
import { urlMatcherFactory } from '../src/url-matcher.ts';

// src under production's DEV (test/production-env.ts): each guarded site throws or rejects with its short code (README: Development and production builds).

const routerWith = (...states: StateDeclaration[]) => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin);
  router.plugin(urlRulesPlugin);
  router.stateService.defaultErrorHandler(() => undefined);

  for (const state of states) router.stateRegistry.register(state);

  return router;
};

// SAFETY: invalid declarations on purpose, past the types the registry checks at runtime.
const loose = (declaration: Omit<StateDeclaration, 'url'> & { url?: number }) =>
  declaration as StateDeclaration;

// Core's state class, which the root entry's register() rejects.
class Marked {
  static readonly __uiRouterState = true;
  name = 'marked';
}

// The invalid-target hook throws, so the transition errors: its rejection's detail is an Error whose message is the code.
const rejectsInvalid = async (
  transition: () => Promise<StateDeclaration>,
  code: string,
) => {
  await assert.rejects(transition(), (rejection: Rejection) => {
    assert.equal(rejection.message, 'ERROR');
    assert.ok(rejection.detail instanceof Error);
    assert.equal(rejection.detail.message, code);

    return true;
  });
};

describe('short codes (production DEV)', () => {
  it('reads DEV as false', async () => {
    const router = routerWith();

    await assert.rejects(router.stateService.transitionTo('nowhere'), {
      message: 'INVALID',
      detail: 'UIR23 nowhere',
    });
  });

  it('throws the state registry codes', () => {
    const router = routerWith({ name: 'a' }, { name: 'a.b' });
    const registry = router.stateRegistry;

    const cases: [() => void, string][] = [
      [() => registry.register({ name: 'a.c', parent: 'a' }), 'UIR1 a.c'],
      [() => registry.register(loose({})), 'UIR2'],
      [() => registry.register(Marked), 'UIR2'],
      [() => registry.register({ name: 'a' }), 'UIR3 a'],
      [() => registry.register({ name: 'f.**' }), 'UIR4 f.**'],
      [
        () =>
          registry.register({ name: 'l', lazyLoad: () => Promise.resolve({}) }),
        'UIR4 l',
      ],
      [() => registry.register(loose({ name: 'u', url: 5 })), 'UIR5 u'],
      [() => registry.register({ name: 'r', parent: '^.a' }), 'UIR6 ^.a'],
      [() => registry.deregister('nope'), 'UIR7 nope'],
      [() => registry.matcher.find('.x', 'nope'), 'UIR8 .x'],
      [() => registry.matcher.find('^.^.x', 'a'), 'UIR8 ^.^.x'],
      [() => registry.matcher.find('.x'), 'UIR6 .x'],
    ];

    for (const [run, message] of cases) assert.throws(run, { message });
  });

  it('throws the state service and plugin codes', () => {
    const router = routerWith({ name: 'a' });
    const { stateService } = router;

    assert.throws(() => stateService.target('a', {}, { reload: loose({}) }), {
      message: 'UIR9',
    });
    assert.throws(() => stateService.target('a', {}, { reload: 'nope' }), {
      message: 'UIR10 nope',
    });
    assert.throws(
      () =>
        router.plugin(
          class {
            name = '';
          },
        ),
      { message: 'UIR12 [object Object]' },
    );
  });

  it('throws the missing plugin codes', () => {
    const rulesOnly = new UIRouter();
    rulesOnly.plugin(urlRulesPlugin);

    assert.throws(() => rulesOnly.urlService!.url(), { message: 'UIR24' });

    const locationOnly = new UIRouter();
    locationOnly.plugin(memoryLocationPlugin);

    assert.throws(() => locationOnly.urlService!.config.strictMode(), {
      message: 'UIR25',
    });

    assert.throws(() => requireUrlRules(locationOnly), { message: 'UIR25' });
    assert.throws(() => requireUrlService(new UIRouter()), {
      message: 'UIR50',
    });
  });

  it('throws the lazy load code', () => {
    const router = routerWith();
    router.plugin(lazyLoadPlugin);
    router.stateRegistry.register({ name: 'f.**' });

    for (const name of ['f', 'nope'])
      assert.throws(() => router.stateService.lazyLoad(name), {
        message: `UIR48 ${name}`,
      });
  });

  it('throws the param codes', () => {
    const cases: [NonNullable<StateDeclaration['params']>, string][] = [
      [{ p: { value: 'x', replace: [] } }, 'UIR19 p'],
      [{ p: { value: () => 'x' } }, 'UIR19 p'],
      [{ p: { value: 'x', type: 'nope' } }, 'UIR21 nope p'],
    ];

    for (const [params, message] of cases)
      assert.throws(() => routerWith({ name: 's', params }), {
        message,
      });

    assert.throws(
      () =>
        new UIRouter().stateRegistry.register({
          name: 's',
          params: { 'ids[]': [] },
        }),
      { message: 'UIR18 ids[]' },
    );
  });

  it('throws the injected type code', () => {
    const router = new UIRouter();
    router.plugin(urlRulesPlugin);
    const factory = router.urlMatcherFactory!;

    assert.throws(
      () =>
        // SAFETY: an untyped caller may pass core's injected definition function.
        (factory as { type: (...args: unknown[]) => void }).type(
          't',
          {},
          () => ({}),
        ),
      { message: 'UIR51 t' },
    );
  });

  it('throws the navigation location code without the Navigation API', () => {
    assert.throws(
      () =>
        // SAFETY: a window without the Navigation API; the constructor throws before reading the rest.
        new NavigationLocationService(new UIRouter(), {
          window: { location: {} } as BrowserNavigationWindow,
        }),
      { message: 'UIR26' },
    );
  });

  it('cancels a precommitted navigation with an AbortError that has no message', async () => {
    const listeners: ((event: BrowserNavigateEvent) => void)[] = [];
    let intercepted: BrowserNavigationInterceptOptions | undefined;

    // SAFETY: the members the service and the precommit gate read off a window that has the Navigation API.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a stand-in with only the members this path reads, which no single assertion reaches
    const window = {
      location: {
        pathname: '/',
        search: '',
        hash: '',
        protocol: 'https:',
        hostname: 'example.test',
        port: '',
      },
      navigation: {
        currentEntry: null,
        addEventListener(
          type: string,
          listener: (event: BrowserNavigateEvent) => void,
        ) {
          if (type === 'navigate') listeners.push(listener);
        },
        removeEventListener() {},
      },
      NavigationPrecommitController: class {},
    } as unknown as BrowserNavigationWindow;

    const router = new UIRouter();
    router.plugin(urlRulesPlugin);
    router.plugin(navigationLocationPlugin, {
      window,
      baseHref: '/',
      precommit: navigationPrecommit,
    });
    router.stateService.defaultErrorHandler(() => undefined);
    router.stateRegistry.register({ name: 'locked', url: '/locked' });
    router.transitionService.onBefore({ to: 'locked' }, () => false);
    requireUrlService(router).listen();

    for (const listener of listeners)
      listener({
        navigationType: 'push',
        canIntercept: true,
        defaultPrevented: false,
        cancelable: true,
        formData: null,
        downloadRequest: null,
        destination: { url: 'https://example.test/locked' },
        signal: new AbortController().signal,
        intercept(options) {
          intercepted = options;
        },
        scroll() {},
      });

    await assert.rejects(intercepted!.precommitHandler!({ redirect() {} }), {
      name: 'AbortError',
      message: '',
    });
    router.dispose();
  });

  it('throws the shared matcher codes', () => {
    const { compile } = urlMatcherFactory();

    assert.throws(() => compile('/a/{x:json}'), { message: 'UIR32 json' });
    assert.throws(() => compile('/a/:x[]'), { message: 'UIR35 x[]' });
    assert.throws(() => compile('/a/:x/:x'), { message: 'UIR39 x' });
  });

  it('rejects with the transition codes', async () => {
    const router = routerWith(
      { name: 'a' },
      { name: 'abs', abstract: true },
      { name: 'int', url: '/int/:n', params: { n: { type: 'int' } } },
    );

    const { stateService, transitionService } = router;

    await rejectsInvalid(() => stateService.transitionTo('abs'), 'UIR14 abs');
    await rejectsInvalid(
      () => stateService.transitionTo('int', { n: 'x' }),
      'UIR15 int',
    );
    await assert.rejects(
      stateService.transitionTo('x', {}, { relative: 'a' }),
      { message: 'INVALID', detail: 'UIR22 x' },
    );

    const off = transitionService.onStart({ to: 'a' }, () => false);

    await assert.rejects(stateService.go('a'), {
      message: 'ABORTED',
      detail: 'UIR16',
    });
    off();
  });

  it('rejects a superseded, ignored and errored transition', async () => {
    const router = routerWith({ name: 'a' }, { name: 'b' });
    const { stateService, transitionService } = router;
    let release = () => {};

    const off = transitionService.onStart(
      { to: 'a' },
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );

    const first = stateService.go('a');
    const ignored = stateService.go('b', {}, { supercede: false });
    const second = stateService.go('b');
    release();
    off();

    await assert.rejects(ignored, { message: 'IGNORED', detail: 'UIR11' });
    await assert.rejects(first, { message: 'SUPERSEDED' });
    await second;

    transitionService.onStart({ to: 'a' }, () => {
      throw new Error('boom');
    });

    await assert.rejects(stateService.go('a'), { message: 'ERROR' });
  });

  it('rejects past 20 redirects and on a disposed router', async () => {
    const router = routerWith({ name: 'a' }, { name: 'b' });
    const { stateService, transitionService } = router;

    transitionService.onBefore({ to: 'a' }, () => stateService.target('b'));
    transitionService.onBefore({ to: 'b' }, () => stateService.target('a'));

    await assert.rejects(stateService.go('a'), { message: 'UIR13' });

    const disposed = routerWith({ name: 'c' });
    disposed.transitionService.onBefore({}, () => disposed.dispose());

    await assert.rejects(disposed.stateService.go('c'), {
      message: 'ABORTED',
      detail: `UIR17 ${disposed.$id}`,
    });
    assert.equal(Rejection.superseded().message, 'SUPERSEDED');
  });

  it('throws the resolve codes', async () => {
    const bare = routerWith();

    assert.throws(
      () => bare.stateRegistry.register({ name: 'r', resolve: { a: () => 1 } }),
      { message: 'UIR27 r' },
    );

    const router = routerWith();
    router.plugin(resolvesPlugin);
    const { stateRegistry, stateService } = router;
    const { $injector } = services;

    assert.throws(
      () =>
        stateRegistry.register({
          name: 'bad',
          // SAFETY: an invalid value on purpose.
          // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a number is no injectable
          resolve: { bad: 5 as unknown as () => number },
        }),
      {
        message:
          'UIR28 {"token":"bad","val":5,"deps":"undefined","policy":"undefined"}',
      },
    );

    $injector.strictDi = true;

    try {
      const inferred = (one: number) => one;

      assert.throws(() => void $injector.annotate(inferred, true), {
        message: 'UIR29 inferred',
      });
    } finally {
      $injector.strictDi = false;
    }

    stateRegistry.register({
      name: 'needs',
      resolve: { needs: ['nowhere', (value: string) => value] },
    });

    await assert.rejects(stateService.go('needs'), (rejection: Rejection) => {
      assert.ok(rejection.detail instanceof Error);
      assert.equal(rejection.detail.message, 'UIR43 "nowhere"');

      return true;
    });

    const unresolved = new Resolvable('x', () => 1);
    const context = new ResolveContext([]);

    // SAFETY: a context whose path holds the resolvable, as a transition's would.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a stand-in path node
    const path = [
      { resolvables: [unresolved] },
    ] as unknown as ConstructorParameters<typeof ResolveContext>[0];

    assert.throws(() => new ResolveContext(path).injector().get('x'), {
      message: 'UIR44 "x"',
    });
    assert.equal(context.getTokens().length, 0);
    assert.throws(() => new Resolvable(null, () => 1), { message: 'UIR45' });
    // SAFETY: an uninjectable value on purpose.
    assert.throws(() => void $injector.annotate([1] as never), {
      message: 'UIR46 1',
    });
    assert.throws(() => $injector.invoke((missing: string) => missing), {
      message: 'UIR47 missing',
    });
  });

  it('prints a rejection without its detail', () => {
    assert.match(
      String(Rejection.invalid('x')),
      /^Transition Rejection\(\$id: \d+ type: 4, message: INVALID\)$/,
    );
  });
});
