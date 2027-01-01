import { describe, expect, it } from 'vitest';
import { Effect, SubscriptionRef } from 'effect';

import { RejectType } from '@uirouter/core';
import type { RouterTransition } from '@repo/router-types';

import { clearError, errorRef, pendingRef } from '../transition-refs.js';
import { hookRouters, type TestRouter } from './hook-routers.js';
import { tick } from './test-utils.js';

const get = <T>(ref: SubscriptionRef.SubscriptionRef<T>) =>
  Effect.runSync(SubscriptionRef.get(ref));

// SAFETY: core marks `transitionHistory` `@internal`; router-types.types.ts pins its shape.
const recordedError = (router: TestRouter) =>
  (
    router.globals as TestRouter['globals'] & {
      transitionHistory: { peekTail(): RouterTransition | undefined };
    }
  ).transitionHistory
    .peekTail()
    ?.error();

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

  it('stays cleared by clearError while the router still records the failure', async () => {
    const router = failingOn('a');
    await router.stateService.go('a').catch(() => {});
    await tick();

    const error = errorRef(router);
    expect(get(error)?.detail).toBe(boom);
    Effect.runSync(clearError(router));
    await tick();

    expect(recordedError(router)?.detail).toBe(boom);
    expect(get(error)).toBeUndefined();
    expect(get(errorRef(router))).toBeUndefined();

    await router.stateService.go('a').catch(() => {});
    await tick();
    expect(get(error)?.detail).toBe(boom);
  });

  it('is cleared when clearError is the first use', async () => {
    const router = failingOn('a');
    await router.stateService.go('a').catch(() => {});
    await tick();
    Effect.runSync(clearError(router));

    expect(get(errorRef(router))).toBeUndefined();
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

  it.each([undefined, {}])(
    'starts undefined when the router records no history (%j)',
    async (transitionHistory) => {
      const router = failingOn('a');
      await router.stateService.go('a').catch(() => {});
      await tick();

      const unrecorded = {
        globals: { transition: undefined, transitionHistory },
        transitionService: router.transitionService,
      };

      const error = errorRef(unrecorded);
      expect(get(error)).toBeUndefined();

      await router.stateService.go('a').catch(() => {});
      await tick();
      expect(get(error)?.detail).toBe(boom);
    },
  );

  it('reads undefined on a router disposed before the first use', async () => {
    const router = failingOn('a');
    await router.stateService.go('a').catch(() => {});
    await tick();
    router.dispose();

    expect(get(errorRef(router))).toBeUndefined();
  });
});
