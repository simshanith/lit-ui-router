import { afterEach, describe, expect, it } from 'vitest';
import { Effect, Exit, Scope, SubscriptionRef } from 'effect';
import { RejectType, UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import {
  errorRef,
  pendingRef,
  routeRef,
  snapshotRoute,
  stateScope,
} from '../index.js';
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

  it('runs stateScope on a bare headless ui-router-runtime router without type casts', async () => {
    const router = new UIRouter();
    routers.push(router);
    router.stateRegistry.register({ name: 'a' });
    router.stateRegistry.register({ name: 'b', params: { id: '' } });
    router.stateRegistry.register({ name: 'b.child' });

    const events: string[] = [];
    const callerScope = Effect.runSync(Scope.make());

    await Effect.runPromise(
      Effect.provideService(
        stateScope(
          router,
          'b',
          Effect.gen(function* () {
            const id = String(router.globals.params.id);
            events.push(`open:${id}`);
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                events.push(`close:${id}`);
              }),
            );
          }),
        ),
        Scope.Scope,
        callerScope,
      ),
    );

    await router.stateService.go('b.child', { id: '1' });
    await tick();
    expect(events).toEqual(['open:1']);

    await router.stateService.go('b', { id: '2' });
    await tick();
    expect(events).toEqual(['open:1', 'close:1', 'open:2']);

    router.dispose();
    await tick();
    expect(events).toEqual(['open:1', 'close:1', 'open:2', 'close:2']);

    await Effect.runPromise(Scope.close(callerScope, Exit.void));
  });
});
