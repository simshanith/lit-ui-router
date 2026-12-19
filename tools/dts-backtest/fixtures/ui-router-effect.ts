import { Effect, SubscriptionRef } from 'effect';
import { UIRouter } from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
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
  type HookOutcome,
  type RouteSnapshot,
  type TransitionAbort,
  type TransitionRedirect,
} from 'ui-router-effect';

const router = new UIRouter();

const runtimeRouter = new RuntimeRouter();

runtimeRouter.plugin(resolvesPlugin);

const ref: SubscriptionRef.SubscriptionRef<RouteSnapshot> = routeRef(router);

export const runtimeRoute: SubscriptionRef.SubscriptionRef<RouteSnapshot> =
  routeRef(runtimeRouter);

export const runtimePending = pendingRef(runtimeRouter);

export const runtimeError = errorRef(runtimeRouter);

const now: RouteSnapshot = snapshotRoute(router);

export const runtimeNow: RouteSnapshot = snapshotRoute(runtimeRouter);

export const inAdmin: boolean = now.includes('admin.**', { id: '1' });

export const current: Effect.Effect<RouteSnapshot> = SubscriptionRef.get(ref);

export const name: Effect.Effect<string | undefined> = current.pipe(
  Effect.map((route) => route.current?.name),
);

export const abortOutcome: TransitionAbort = abort();

export const redirectOutcome: TransitionRedirect = redirect('login');

export const hookOutcome: HookOutcome = abortOutcome;

export const coreHooks = Effect.all([
  onBefore(router, { to: 'admin.**' }, () => Effect.succeed(redirect('login'))),
  onStart(router, {}, () => Effect.void),
  onExit(router, { exiting: 'editor' }, () => Effect.succeed(abort())),
  onRetain(router, { retained: 'inbox' }, () => Effect.void),
  onEnter(router, { entering: 'inbox' }, () => Effect.void),
  onFinish(router, {}, () => Effect.void),
  onSuccess(router, {}, (t) => Effect.log(t.to().name)),
  onError(router, {}, (t) => Effect.log(t.error()?.message)),
  resolve(
    router,
    'inbox',
    'messages',
    (_t, injector) => Effect.sync(() => injector.get<string>('other')),
    { deps: ['other'], policy: { when: 'EAGER', async: 'NOWAIT' } },
  ),
]);

export const runtimeHooks = Effect.all([
  onBefore(runtimeRouter, { to: 'admin.**' }, () =>
    Effect.succeed(redirect('login')),
  ),
  onStart(runtimeRouter, {}, () => Effect.void),
  onExit(runtimeRouter, { exiting: 'editor' }, () => Effect.succeed(abort())),
  onRetain(runtimeRouter, { retained: 'inbox' }, () => Effect.void),
  onEnter(runtimeRouter, { entering: 'inbox' }, () => Effect.void),
  onFinish(runtimeRouter, {}, () => Effect.void),
  onSuccess(runtimeRouter, {}, (t) => Effect.log(t.to().name)),
  onError(runtimeRouter, {}, (t) => Effect.log(t.error()?.message)),
  resolve(
    runtimeRouter,
    'inbox',
    'messages',
    (_t, injector) => Effect.sync(() => injector.get<string>('other')),
    { deps: ['other'], policy: { when: 'EAGER', async: 'NOWAIT' } },
  ),
]);
