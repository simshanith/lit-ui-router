import { afterEach, describe, expect, it } from 'vitest';
import { Cause, Deferred, Effect, Exit, Scope, SubscriptionRef } from 'effect';
import { RejectType, UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import {
  abort,
  errorRef,
  onBefore,
  onEnter,
  onError,
  onExit,
  onFinish,
  onRetain,
  onStart,
  onSuccess,
  pendingRef,
  redirect,
  resolve,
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

  it('runs all Effect hooks directly on a bare headless ui-router-runtime without plugins or casts', async () => {
    const router = new UIRouter();
    routers.push(router);
    router.stateService.defaultErrorHandler(() => {});
    router.stateRegistry.register({ name: 'home' });
    router.stateRegistry.register({
      name: 'item',
      params: { id: { value: undefined } },
    });
    router.stateRegistry.register({ name: 'item.detail' });
    router.stateRegistry.register({ name: 'blocked' });
    router.stateRegistry.register({ name: 'login' });

    const events: string[] = [];
    const scope = Effect.runSync(Scope.make());

    const runInScope = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) =>
      Effect.runPromise(Effect.provideService(effect, Scope.Scope, scope));

    const errorSeen = Effect.runSync(Deferred.make<void>());

    await runInScope(
      Effect.all([
        onBefore(router, { to: 'blocked' }, () => Effect.succeed(abort())),
        onBefore(router, { to: 'item' }, (t) =>
          t.params().id === 'redir'
            ? Effect.succeed(redirect('login'))
            : Effect.sync(() => {
                events.push(`before:${t.to().name}`);
              }),
        ),
        onStart(router, { to: 'item' }, (t) =>
          Effect.sync(() => {
            events.push(`start:${t.to().name}`);
          }),
        ),
        onEnter(router, { entering: 'item' }, (_t, s) =>
          Effect.sync(() => {
            events.push(`enter:${s.name}`);
          }),
        ),
        onRetain(router, { retained: 'item' }, (_t, s) =>
          Effect.sync(() => {
            events.push(`retain:${s.name}`);
          }),
        ),
        onExit(router, { exiting: 'item.detail' }, (_t, s) =>
          Effect.sync(() => {
            events.push(`exit:${s.name}`);
          }),
        ),
        onFinish(router, { to: 'item' }, (t) =>
          Effect.sync(() => {
            events.push(`finish:${t.to().name}`);
          }),
        ),
        onSuccess(router, { to: 'login' }, (t) =>
          Effect.sync(() => {
            events.push(`success:${t.to().name}`);
          }),
        ),
        onError(router, { to: 'blocked' }, (t) =>
          Effect.gen(function* () {
            events.push(`error:${t.error()?.type}`);
            yield* Deferred.succeed(errorSeen, undefined);
          }),
        ),
      ]),
    );

    await router.stateService.go('item', { id: '1' });
    await router.stateService.go('item.detail', { id: '1' });
    await router.stateService.go('home');

    await router.stateService.go('item', { id: 'redir' });
    expect(router.globals.current.name).toBe('login');

    await expect(router.stateService.go('blocked')).rejects.toMatchObject({
      type: RejectType.ABORTED,
    });
    await Effect.runPromise(Deferred.await(errorSeen));

    expect(events).toEqual([
      'before:item',
      'start:item',
      'enter:item',
      'finish:item',
      'retain:item',
      'exit:item.detail',
      'success:login',
      `error:${RejectType.ABORTED}`,
    ]);

    await Effect.runPromise(Scope.close(scope, Exit.void));
  });

  it('runs Effect resolves directly on bare headless ui-router-runtime + resolvesPlugin without casts', async () => {
    const router = new UIRouter();
    routers.push(router);
    router.plugin(resolvesPlugin);
    router.stateService.defaultErrorHandler(() => {});
    router.stateRegistry.register({
      name: 'item',
      params: { id: { value: undefined } },
    });

    const scope = Effect.runSync(Scope.make());

    await Effect.runPromise(
      Effect.provideService(
        resolve(router, 'item', 'loaded', (t) =>
          Effect.succeed(`runtime:${String(t.params().id)}`),
        ),
        Scope.Scope,
        scope,
      ),
    );

    await router.stateService.go('item', { id: '99' });

    const value = router.globals.successfulTransitions
      .peekTail()!
      .injector('item')
      .get<string>('loaded');

    expect(value).toBe('runtime:99');
    await Effect.runPromise(Scope.close(scope, Exit.void));
  });

  it('fails clearly when resolve() is registered on bare ui-router-runtime without resolvesPlugin', async () => {
    const router = new UIRouter();
    routers.push(router);
    router.stateService.defaultErrorHandler(() => {});
    router.stateRegistry.register({ name: 'item' });

    const onCreateBefore = router.transitionService.getHooks('onCreate').length;
    const onStartBefore = router.transitionService.getHooks('onStart').length;

    await expect(
      Effect.runPromise(
        Effect.scoped(
          resolve(router, 'item', 'loaded', () => Effect.succeed('ok')),
        ),
      ),
    ).rejects.toThrow(/resolvesPlugin[\s\S]*ui-router-runtime\/resolves/);

    expect(router.transitionService.getHooks('onCreate')).toHaveLength(
      onCreateBefore,
    );
    expect(router.transitionService.getHooks('onStart')).toHaveLength(
      onStartBefore,
    );
  });

  it('fails with a defect when resolve() is registered before resolvesPlugin is installed', async () => {
    const router = new UIRouter();
    routers.push(router);
    router.stateService.defaultErrorHandler(() => {});
    router.stateRegistry.register({ name: 'item' });

    let sawTypedError = false;
    let sawDefect = false;
    let installedAfter = false;

    const exit = await Effect.runPromise(
      Effect.exit(
        Effect.scoped(
          Effect.gen(function* () {
            yield* resolve(router, 'item', 'loaded', () =>
              Effect.succeed('ok'),
            ).pipe(
              Effect.tapError(() =>
                Effect.sync(() => {
                  sawTypedError = true;
                }),
              ),
              Effect.tapDefect(() =>
                Effect.sync(() => {
                  sawDefect = true;
                }),
              ),
            );
            router.plugin(resolvesPlugin);
            installedAfter = true;
          }),
        ),
      ),
    );

    expect(Exit.isFailure(exit)).toBe(true);
    expect(sawTypedError).toBe(false);
    expect(sawDefect).toBe(true);
    expect(installedAfter).toBe(false);

    if (Exit.isFailure(exit)) {
      const defect = Cause.squash(exit.cause);
      expect(defect).toBeInstanceOf(Error);

      if (defect instanceof Error) {
        expect(defect.message).toMatch(
          /resolvesPlugin[\s\S]*ui-router-runtime\/resolves/,
        );
      }
    }
  });
});
