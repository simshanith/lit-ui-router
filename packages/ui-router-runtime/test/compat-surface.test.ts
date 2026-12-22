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
import { Param } from '../src/params.ts';
import { isRejectionPromise, Rejection } from '../src/rejection.ts';
import { StateService, UIRouter } from '../src/router.ts';
import { StateMatcher, StateObject } from '../src/state-tree.ts';
import { isTargetStateDef, TargetState } from '../src/target-state.ts';
import { Transition } from '../src/transition.ts';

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

const STATE_MEMBERS = ['parameters', 'parameter', 'is', 'fqn', 'root'];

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
    assert.equal(stateWithRedirect().redirectTo, 'home');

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

  it('reads a member the prototype lacks as undefined, with no declaration to ask', async () => {
    await import('../src/compat.ts');

    assert.equal(StateObject.prototype.self, undefined);
    assert.equal(StateObject.prototype.onEnter, undefined);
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

  const trace = async (router: UIRouter): Promise<unknown[]> => {
    const { stateRegistry, stateService, transitionService } = router;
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

  it('for declared, custom, changed and overridden properties, and in hook criteria', async () => {
    const compat = await import('../src/compat.ts');
    // SAFETY: core's router has every member the trace reads.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router and the runtime's share no declared type
    const expected = await trace(coreRouter() as unknown as UIRouter);

    const router = new compat.UIRouter();
    router.plugin(compat.memoryLocationPlugin, { html5Mode: true });

    assert.deepEqual(await trace(router), expected);
    assert.ok(expected.includes('matched redirected'));
  });

  it("but 'key in state' stays false, unlike core's", async () => {
    await import('../src/compat.ts');

    assert.equal('redirectTo' in stateWithRedirect(), false);
  });
});
