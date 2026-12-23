import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { coreRouter } from '@tools/router-oracle/core-router';
import { isFunction as coreIsFunction } from '@uirouter/core';
import type { StateOrName as CoreStateOrName } from '@uirouter/core';

import type {
  LazyLoadResult,
  StateDeclaration,
  StateOrName,
} from '../src/compat.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import { Param } from '../src/params.ts';
import { isRejectionPromise, Rejection } from '../src/rejection.ts';
import { resolvesPlugin } from '../src/resolve-context.ts';
import { StateService, UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/rules.ts';
import { StateMatcher, StateObject } from '../src/state-tree.ts';
import { isTargetStateDef, TargetState } from '../src/target-state.ts';
import { Transition } from '../src/transition.ts';
import { viewsPlugin } from '../src/view-service.ts';

// The root entry leaves core's members off its classes (#2636 C5, C7, C8); ./compat puts them back on the same classes.
const TRANSITION_MEMBERS = [
  'is',
  'paramsChanged',
  'dynamic',
  'originalTransition',
  'entering',
  'exiting',
  'retained',
];

const STATE_MEMBERS = [
  'parameters',
  'parameter',
  'is',
  'fqn',
  'root',
  '$$state',
];

const MATCHER_MEMBERS = ['isRelative', 'resolvePath'];

const TO_STRING_PROTOTYPES = [
  Transition.prototype,
  TargetState.prototype,
  Param.prototype,
];

const stateWithRedirect = () =>
  new UIRouter().stateRegistry.register({ name: 'a', redirectTo: 'home' });

describe('./compat', () => {
  it('adds the members core has and the root entry leaves out', async () => {
    assert.equal(Object.hasOwn(TargetState, 'isDef'), false);
    assert.equal(Object.hasOwn(Rejection, 'isRejectionPromise'), false);

    for (const member of STATE_MEMBERS)
      assert.equal(member in StateObject.prototype, false, member);

    for (const member of MATCHER_MEMBERS)
      assert.equal(member in StateMatcher.prototype, false, member);

    assert.equal(stateWithRedirect().redirectTo, undefined);

    for (const member of TRANSITION_MEMBERS)
      assert.equal(member in Transition.prototype, false, member);

    // toString() is inherited from Object.prototype until compat adds its own.
    for (const proto of TO_STRING_PROTOTYPES)
      assert.equal(
        Object.hasOwn(proto, 'toString'),
        false,
        proto.constructor.name,
      );

    // The root Rejection#toString() prints core's format in development, detail included.
    assert.match(String(Rejection.invalid('x')), /message: .+, detail: x\)$/);

    await import('../src/compat.ts');

    assert.equal(TargetState.isDef, isTargetStateDef);
    assert.equal(Rejection.isRejectionPromise, isRejectionPromise);
    assert.equal(
      Object.getOwnPropertyDescriptor(TargetState, 'isDef')?.enumerable,
      false,
    );

    for (const member of STATE_MEMBERS)
      assert.ok(Object.hasOwn(StateObject.prototype, member), member);

    for (const member of MATCHER_MEMBERS)
      assert.ok(Object.hasOwn(StateMatcher.prototype, member), member);

    assert.deepEqual(Object.keys(StateObject.prototype), []);
    assert.deepEqual(Object.keys(StateMatcher.prototype), []);
    // Read-through comes with compat's location plugins, not with the import.
    assert.equal(stateWithRedirect().redirectTo, undefined);

    for (const member of TRANSITION_MEMBERS)
      assert.ok(Object.hasOwn(Transition.prototype, member), member);

    assert.deepEqual(Object.keys(Transition.prototype), []);

    for (const proto of TO_STRING_PROTOTYPES)
      assert.ok(Object.hasOwn(proto, 'toString'), proto.constructor.name);
  });

  it("binds onInvalid() to each state service, as core's is", async () => {
    await import('../src/compat.ts');

    const router = new UIRouter();
    const { onInvalid } = router.stateService;
    const seen: string[] = [];

    onInvalid((to) => {
      seen.push(to.name());
    });
    router.stateService.defaultErrorHandler(() => undefined);
    await router.stateService.transitionTo('nowhere').catch(() => undefined);

    assert.deepEqual(seen, ['nowhere']);
    assert.ok(Object.hasOwn(router.stateService, 'onInvalid'));
    assert.equal(Object.hasOwn(StateService.prototype, 'onInvalid'), true);
  });

  it('exports the lazy load plugin', async () => {
    const compat = await import('../src/compat.ts');
    const { lazyLoadPlugin } = await import('../src/lazy-load.ts');

    assert.equal(compat.lazyLoadPlugin, lazyLoadPlugin);

    // Headless, the app installs it.
    const router = new compat.UIRouter();
    router.plugin(compat.lazyLoadPlugin);
    router.stateRegistry.register({
      name: 'a.**',
      lazyLoad: () => Promise.resolve({ states: [{ name: 'a' }] }),
    });
    await router.stateService.go('a');

    assert.equal(router.globals.current.name, 'a');
  });

  it("exports core's isFunction", async () => {
    const { isFunction } = await import('../src/compat.ts');

    for (const value of [() => 1, class {}, {}, null, 'f'])
      assert.equal(isFunction(value), coreIsFunction(value));
  });

  it("exports core's StateOrName and LazyLoadResult types", async () => {
    const { UIRouter: CompatRouter } = await import('../src/compat.ts');
    const { stateRegistry } = new CompatRouter();
    const home = stateRegistry.register({ name: 'home' });

    // Each form core's type takes: a name, a declaration and a registered state.
    const refs: StateOrName[] = ['home', home.self, home];
    const shared: Extract<CoreStateOrName, string> & StateOrName = 'home';
    const loaded: LazyLoadResult = { states: [{ name: 'lazy' }] };

    for (const ref of [...refs, shared])
      assert.equal(stateRegistry.get(ref), home.self);

    assert.equal(loaded.states?.length, 1);
  });

  it('lets onInvalidPlugin install onInvalid() on a compat router', async () => {
    await import('../src/compat.ts');
    const { onInvalidPlugin } = await import('../src/on-invalid.ts');

    const router = new UIRouter();
    const seen: string[] = [];

    router.plugin(onInvalidPlugin);
    router.stateService.onInvalid((to) => {
      seen.push(to.name());
    });
    router.stateService.defaultErrorHandler(() => undefined);
    await router.stateService.transitionTo('nowhere').catch(() => undefined);

    assert.deepEqual(seen, ['nowhere']);
  });
});

describe("differential: compat's StateObject reads its declaration as core's does", () => {
  // Custom properties, a getter on a class, and members of Object.prototype.
  class Custom {
    name = 'custom';
    title = 'Custom';
    get shout() {
      return `${this.title}!`;
    }
  }

  const trace = async (
    router: UIRouter,
    decorated = false,
  ): Promise<unknown[]> => {
    const { stateRegistry, stateService, transitionService } = router;

    // As lit-ui-router's router has: each state then runs through the builders.
    if (decorated) stateRegistry.decorator('views', () => ({}));

    const lines: unknown[] = [];

    // The runtime's types name only the declared properties.
    type Loose = StateObject & {
      title?: string;
      shout?: string;
      late?: string;
    };

    const custom = new Custom();
    // SAFETY: Loose only adds optional members the declaration may carry.
    const state = stateRegistry.register(custom) as Loose;

    lines.push(state.title, state.shout, state.onEnter, state.abstract);

    custom.title = 'Changed';
    Object.assign(custom, { late: 'added' });
    lines.push(state.title, state.shout, state.late);

    state.title = 'own';
    lines.push(state.title, state.shout, custom.title);

    lines.push(
      Object.hasOwn(state, 'late'),
      // oxlint-disable-next-line no-prototype-builtins -- the inherited method is what is read
      state.hasOwnProperty('title'),
      state.$$state() === state,
      stateRegistry.root().root() === stateRegistry.root(),
      stateRegistry.root().fqn(),
      state.is('custom'),
      state.is(custom),
      state.is(state),
      state.is('other'),
    );

    // A queued state reads its declaration before its parent registers.
    const queued: StateDeclaration = { name: 'p.q', redirectTo: 'custom' };
    lines.push(stateRegistry.register(queued).redirectTo);

    const listed: string[] = [];

    for (const key in state) if (Object.hasOwn(custom, key)) listed.push(key);

    lines.push(
      listed.sort(),
      state instanceof Object,
      'title' in state,
      'onEnter' in state,
    );

    const late = stateRegistry.register({ name: 'late' });
    late.self.abstract = true;
    lines.push(late.abstract);

    stateRegistry.register({ name: 'redirected', redirectTo: 'custom' });

    transitionService.onBefore(
      { to: ({ redirectTo }) => Boolean(redirectTo) },
      (transition) => {
        lines.push(`matched ${transition.to().name}`);
      },
    );
    await stateService.go('custom');
    await stateService.go('redirected');
    lines.push(router.globals.current.name);

    return lines;
  };

  const compatRouter = async (): Promise<UIRouter> => {
    const compat = await import('../src/compat.ts');
    const router = new compat.UIRouter();
    router.plugin(compat.resolvesPlugin);
    router.plugin(compat.viewsPlugin);
    router.plugin(compat.memoryLocationPlugin, { html5Mode: true });

    return router;
  };

  // SAFETY: core's router has every member the cases read.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router and the runtime's share no declared type
  const core = () => coreRouter() as unknown as UIRouter;

  for (const decorated of [false, true])
    it(`for declared, custom, changed and overridden properties, and in hook criteria${decorated ? ", with a 'views' decorator" : ''}`, async () => {
      const expected = await trace(core(), decorated);

      assert.deepEqual(await trace(await compatRouter(), decorated), expected);
      assert.ok(expected.includes('matched redirected'));
    });

  // Names the runtime builds on a state itself.
  const clashing = {
    name: 'clash',
    resolve: { a: () => 1 },
    resolvables: 'mine',
    views: { main: {} },
    _initNode: 'mine',
  };

  const enterClashing = async (router: UIRouter): Promise<unknown[]> => {
    const state = router.stateRegistry.register({ ...clashing });
    await router.stateService.go('clash');

    return [
      router.globals.current.name,
      state.views,
      state.resolvables?.length,
    ];
  };

  it('but not for what the router builds on a state', async () => {
    const expected = await enterClashing(core());

    assert.deepEqual(expected, ['clash', undefined, 1]);
    assert.deepEqual(await enterClashing(await compatRouter()), expected);
  });

  it('on a second location, and on states registered before it', async () => {
    const compat = await import('../src/compat.ts');
    const router = new UIRouter();

    const early = router.stateRegistry.register({
      name: 'early',
      redirectTo: 'home',
    });

    assert.equal(early.redirectTo, undefined);
    // Queued: its parent isn't registered yet.
    router.stateRegistry.register({ name: 'p.c', redirectTo: 'home' });

    router.plugin(compat.memoryLocationPlugin);
    router.plugin(compat.memoryLocationPlugin);
    assert.equal(early.redirectTo, 'home');

    router.stateRegistry.register({ name: 'p' });
    const child = router.stateRegistry.get('p.c')?.$$state?.();
    assert.equal(child?.parent?.name, 'p');
    assert.equal(child.redirectTo, 'home');
  });

  it("gives $$state() without one of compat's locations too", async () => {
    await import('../src/compat.ts');
    const state = new UIRouter().stateRegistry.register({ name: 'a' });

    assert.equal(state.$$state(), state);
    assert.ok(!Object.keys(state).includes('$$state'));
  });

  it("makes a url rule from a state, which isn't a StateObject instance, and from its declaration", async () => {
    const ruleStates = (router: UIRouter) => {
      const state = router.stateRegistry.register({ name: 'a', url: '/a' });
      const { urlRuleFactory } = router.urlService!.rules!;

      return [state, state.self].map((what) => {
        const rule = urlRuleFactory.create(what);

        return [rule.type, 'state' in rule && rule.state === state];
      });
    };

    const expected = [
      ['STATE', true],
      ['STATE', true],
    ];

    const router = await compatRouter();

    assert.deepEqual(ruleStates(core()), expected);
    assert.deepEqual(ruleStates(router), expected);
    assert.ok(
      !(router.stateRegistry.get('a')!.$$state!() instanceof StateObject),
    );
  });

  it("gives a state with a truthy 'abstract' no url rule, as core", async () => {
    const ruleCount = (router: UIRouter) => {
      const before = router.urlService!.rules!.rules().length;
      // @ts-expect-error -- not a boolean, which an untyped caller can pass
      router.stateRegistry.register({ name: 'a', url: '/a', abstract: 'yes' });

      return router.urlService!.rules!.rules().length - before;
    };

    const plain = new UIRouter();
    plain.plugin(urlRulesPlugin);

    assert.equal(ruleCount(core()), 0);
    assert.equal(ruleCount(await compatRouter()), 0);
    assert.equal(ruleCount(plain), 0);
  });

  class Marked {
    static readonly __uiRouterState = true;
    name = 'marked';
    url = '/marked';
  }

  it("registers an instance of a class marked __uiRouterState, as core's register() does", async () => {
    const readings = (router: UIRouter): unknown[] => {
      const state = router.stateRegistry.register(Marked);
      const declaration = router.stateRegistry.get('marked');

      return [
        state.name,
        state.self === declaration,
        declaration instanceof Marked,
        declaration?.url,
        router.stateRegistry.get('Marked'),
        router.stateService.href('marked'),
      ];
    };

    const expected = readings(core());

    assert.deepEqual(expected, [
      'marked',
      true,
      true,
      '/marked',
      null,
      '/marked',
    ]);
    assert.deepEqual(readings(await compatRouter()), expected);
  });

  it('registers a plain declaration and a class instance as given', async () => {
    const { stateRegistry } = await compatRouter();
    const plain = { name: 'plain', url: '/plain' };
    const instance = new Marked();

    assert.equal(stateRegistry.register(plain).self, plain);
    assert.equal(stateRegistry.register(instance).self, instance);
    assert.equal(stateRegistry.get('plain')?.url, '/plain');
  });

  it('throws for an object with a truthy __uiRouterState, which core registers', async () => {
    const flagged = { name: 'flagged', __uiRouterState: true };

    assert.equal(core().stateRegistry.register({ ...flagged }).name, 'flagged');
    assert.throws(() => new UIRouter().stateRegistry.register({ ...flagged }), {
      message: /^Can't register 'flagged', which is marked __uiRouterState/,
    });

    const { stateRegistry } = await compatRouter();

    assert.throws(() => stateRegistry.register({ ...flagged }), {
      message: /^Can't register 'flagged', which is marked __uiRouterState/,
    });
  });

  it('and throws for the class on a root-entry router, beside a compat router', async () => {
    assert.equal(
      (await compatRouter()).stateRegistry.register(Marked).name,
      'marked',
    );

    const compat = await import('../src/compat.ts');
    const bare = new compat.UIRouter();
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin);
    router.plugin(urlRulesPlugin);

    for (const { stateRegistry } of [bare, router]) {
      assert.throws(() => stateRegistry.register(Marked), {
        message: /^Can't register 'Marked', which is marked __uiRouterState/,
      });
      assert.equal(stateRegistry.get('Marked'), null);
      assert.equal(stateRegistry.get('marked'), null);
    }
  });

  it('and leaves a root-entry router alone, beside a compat router', async () => {
    const declaration = { ...clashing, name: 'target', redirectTo: 'clash' };

    const onCompat = (await compatRouter()).stateRegistry.register({
      ...declaration,
    });

    assert.equal(onCompat.redirectTo, 'clash');

    const router = new UIRouter();
    router.plugin(resolvesPlugin);
    router.plugin(viewsPlugin);
    router.plugin(memoryLocationPlugin);
    router.stateRegistry.register({ ...clashing });
    const state = router.stateRegistry.register({ ...declaration });
    const matched: string[] = [];

    router.transitionService.onStart(
      { to: (to) => Boolean(to?.redirectTo) },
      () => {
        matched.push('redirectTo');
      },
    );
    await router.stateService.go('target');

    assert.equal(router.globals.current.name, 'clash');
    assert.equal(state.redirectTo, undefined);
    assert.equal('redirectTo' in state, false);
    assert.equal(state.views, undefined);
    assert.equal('resolve' in state, false);
    assert.equal(state.self.redirectTo, 'clash');
    assert.deepEqual(matched, []);
    assert.ok(state instanceof StateObject);
    assert.ok(state instanceof Object);
  });
});
