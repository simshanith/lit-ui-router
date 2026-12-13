import { afterEach, describe, expect, it } from 'vitest';
import { Effect, SubscriptionRef } from 'effect';
import { RejectType, UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { errorRef, pendingRef, routeRef, snapshotRoute } from '../index.js';
import { testStates, tick } from './test-utils.js';

const routers: UIRouter[] = [];

afterEach(() => routers.splice(0).forEach((router) => router.dispose()));

const get = <T>(ref: SubscriptionRef.SubscriptionRef<T>) =>
  Effect.runSync(SubscriptionRef.get(ref));

const runtimeRouter = (): UIRouter => {
  const router = new UIRouter();
  routers.push(router);
  router.plugin(memoryLocationPlugin);
  router.plugin(urlRulesPlugin);
  router.stateService.defaultErrorHandler(() => {});
  testStates.forEach((state) => router.stateRegistry.register({ ...state }));

  return router;
};

describe('ui-router-effect on ui-router-runtime', () => {
  it('mirrors routeRef, pendingRef, errorRef and snapshotRoute without type casts', async () => {
    const router = runtimeRouter();
    router.stateRegistry.register({ name: 'boom', url: '/boom' });
    router.transitionService.onEnter({ entering: 'boom' }, () => {
      throw new Error('effect boom');
    });

    const route = routeRef(router);
    const pending = pendingRef(router);
    const error = errorRef(router);

    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    router.transitionService.onEnter({ entering: 'b' }, () => held);

    const going = router.stateService.go('b', { id: '42' });
    await tick();
    expect(get(pending)?.to().name).toBe('b');

    release();
    await going;
    await tick();

    expect(get(pending)).toBeUndefined();
    expect(get(route).current?.name).toBe('b');
    expect(get(route).params.id).toBe('42');
    expect(get(route).includes('b', { id: '42' })).toBe(true);
    expect(get(route).includes('b', { id: '99' })).toBe(false);
    expect(snapshotRoute(router).includes('b', { id: '42' })).toBe(true);

    await router.stateService.go('b.child');
    expect(get(route).includes('b.**')).toBe(true);

    await expect(router.stateService.go('boom')).rejects.toBeDefined();
    await tick();
    expect(get(error)?.type).toBe(RejectType.ERROR);
    expect(get(error)?.detail).toEqual(new Error('effect boom'));
  });
});
