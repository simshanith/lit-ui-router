import { describe, expect, it } from 'vitest';
import { Effect, SubscriptionRef } from 'effect';

import { RejectType } from '@uirouter/core';

import { errorRef, pendingRef } from '../transition-refs.js';
import { hookRouters } from './hook-routers.js';
import { tick } from './test-utils.js';

const get = <T>(ref: SubscriptionRef.SubscriptionRef<T>) =>
  Effect.runSync(SubscriptionRef.get(ref));

describe.each(hookRouters)('errorRef first used late, on %s', (_name, make) => {
  const boom = new Error('boom');

  function failingOn(state: string) {
    const router = make();
    router.transitionService.onEnter({ entering: state }, () => {
      throw boom;
    });

    return router;
  }

  it('holds the failure of a transition that settled before the first use', async () => {
    const router = failingOn('a');
    await router.stateService.go('a').catch(() => {});
    await tick();

    const error = get(errorRef(router));
    expect(error?.type).toBe(RejectType.ERROR);
    expect(error?.detail).toBe(boom);
    expect(get(pendingRef(router))).toBeUndefined();
  });

  it('is cleared by the next transition', async () => {
    const router = failingOn('a');
    await router.stateService.go('a').catch(() => {});
    await tick();
    const error = errorRef(router);
    await router.stateService.go('b');
    await tick();

    expect(get(error)).toBeUndefined();
  });

  it('reads undefined when a success or an abort came last', async () => {
    const router = failingOn('a');
    router.transitionService.onEnter({ entering: 'login' }, () => false);
    await router.stateService.go('a').catch(() => {});
    await router.stateService.go('login').catch(() => {});
    await tick();
    expect(get(errorRef(router))).toBeUndefined();

    const settled = failingOn('a');
    await settled.stateService.go('a').catch(() => {});
    await settled.stateService.go('b');
    await tick();
    expect(get(errorRef(settled))).toBeUndefined();
  });

  it('reads undefined on a router disposed before the first use', async () => {
    const router = failingOn('a');
    await router.stateService.go('a').catch(() => {});
    await tick();
    router.dispose();

    expect(get(errorRef(router))).toBeUndefined();
  });
});
