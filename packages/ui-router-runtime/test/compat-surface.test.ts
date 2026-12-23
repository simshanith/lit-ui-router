import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isFunction as coreIsFunction } from '@uirouter/core';
import type { StateOrName as CoreStateOrName } from '@uirouter/core';

import type { LazyLoadResult, StateOrName } from '../src/compat.ts';
import { Param } from '../src/params.ts';
import { isRejectionPromise, Rejection } from '../src/rejection.ts';
import { StateService, UIRouter } from '../src/router.ts';
import { StateObject } from '../src/state-tree.ts';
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

const TO_STRING_PROTOTYPES = [
  Transition.prototype,
  TargetState.prototype,
  Param.prototype,
];

describe('./compat', () => {
  it('adds the members core has and the root entry leaves out', async () => {
    assert.equal(Object.hasOwn(TargetState, 'isDef'), false);
    assert.equal(Object.hasOwn(Rejection, 'isRejectionPromise'), false);
    assert.equal('parameters' in StateObject.prototype, false);
    assert.equal('parameter' in StateObject.prototype, false);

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
    assert.ok(Object.hasOwn(StateObject.prototype, 'parameters'));
    assert.ok(Object.hasOwn(StateObject.prototype, 'parameter'));
    assert.deepEqual(Object.keys(StateObject.prototype), []);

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
