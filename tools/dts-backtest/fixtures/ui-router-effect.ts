import { Context, Effect, Scope, SubscriptionRef } from 'effect';
import { UIRouter } from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import {
  abort,
  causeOf,
  clearError,
  declaredResolves,
  effectResolve,
  errorRef,
  go,
  onBefore,
  onEnter,
  onError,
  onExit,
  onFinish,
  onRetain,
  onStart,
  onSuccess,
  pendingRef,
  provideResolve,
  readResolve,
  redirect,
  resolve,
  routeRef,
  snapshotRoute,
  stateScope,
  TransitionAborted,
  TransitionError,
  TransitionIgnored,
  TransitionInvalid,
  TransitionSuperseded,
  type GoOptions,
  type GoRouter,
  type GoTransition,
  type GoTransitionOptions,
  type GoTransitionPromise,
  type GoError,
  type GoErrorJson,
  type Redaction,
  type RouterRejection,
  type RouteSnapshot,
  type StateScopeRouter,
  type HookOutcome,
  type ResolveInjector,
  type ResolveLiteral,
  type ResolveRequirementsOf,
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

export const cleared: Effect.Effect<void> = clearError(router);

const now: RouteSnapshot = snapshotRoute(router);

export const runtimeNow: RouteSnapshot = snapshotRoute(runtimeRouter);

export const inAdmin: boolean = now.includes('admin.**', { id: '1' });

export const current: Effect.Effect<RouteSnapshot> = SubscriptionRef.get(ref);

export const name: Effect.Effect<string | undefined> = current.pipe(
  Effect.map((route) => route.current?.name),
);

export const coreScopeRouter: StateScopeRouter = router;

export const runtimeScopeRouter: StateScopeRouter = runtimeRouter;

export const coreScope: Effect.Effect<void, never, Scope.Scope> = stateScope(
  router,
  'admin',
  Effect.void,
);

export const runtimeScope: Effect.Effect<void, never, Scope.Scope> = stateScope(
  runtimeRouter,
  'admin',
  Effect.void,
);

const goOpts: GoTransitionOptions = {
  location: 'replace',
  supercede: false,
};

export const asGoRouter: readonly GoRouter[] = [router, runtimeRouter];

export const coreNav: Effect.Effect<RouteSnapshot, GoError> = go(
  router,
  'admin',
  { id: '1' },
  goOpts,
);

export const runtimeNav: Effect.Effect<RouteSnapshot, GoError> = go(
  runtimeRouter,
  'admin',
  { id: '1' },
  goOpts,
);

export const handledNav: Effect.Effect<string> = coreNav.pipe(
  Effect.map((snapshot) => snapshot.current?.name ?? ''),
  Effect.catchTag('TransitionSuperseded', (err) => Effect.succeed(err._tag)),
  Effect.catchTag('TransitionAborted', (err) => Effect.succeed(err._tag)),
  Effect.catchTag('TransitionInvalid', (err) => Effect.succeed(err._tag)),
  Effect.catchTag('TransitionIgnored', (err) => Effect.succeed(err._tag)),
  Effect.catchTag('TransitionError', (err) => {
    void err.cause;

    return Effect.succeed(err.rejection.message ?? err._tag);
  }),
);

declare const sampleRejection: RouterRejection;

export const constructedErrors: readonly GoError[] = [
  new TransitionSuperseded({ rejection: sampleRejection }),
  new TransitionAborted({ rejection: sampleRejection }),
  new TransitionInvalid({ rejection: sampleRejection }),
  new TransitionIgnored({ rejection: sampleRejection }),
  new TransitionError({ rejection: sampleRejection }),
  new TransitionError({ rejection: sampleRejection, cause: new Error('boom') }),
];

export const serializedErrors: readonly GoErrorJson[] = constructedErrors.map(
  (error) => error.toJSON(),
);

const redaction: Partial<Redaction> = { params: ['id'], messages: false };

const redactedOpts: GoOptions = { ...goOpts, redaction };

export const redactedNavs: readonly Effect.Effect<RouteSnapshot, GoError>[] = [
  go(router, 'admin', { id: '1' }, redactedOpts),
  go(runtimeRouter, 'admin', { id: '1' }, { redaction: { params: 'all' } }),
];

export const serializedMessages: readonly (string | undefined)[] =
  serializedErrors.map((json) => json.message);

declare const samplePromise: GoTransitionPromise;

export const sampleTransition: GoTransition | undefined =
  samplePromise.transition;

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

export const declaredLiteral: ResolveLiteral = effectResolve(
  'messages',
  (_t, injector) => Effect.sync(() => injector.get<string>('other')),
  { deps: ['other'], policy: { when: 'EAGER', async: 'NOWAIT' } },
);

router.stateRegistry.register({ name: 'inbox', resolve: [declaredLiteral] });

runtimeRouter.stateRegistry.register({
  name: 'inbox',
  resolve: [declaredLiteral],
});

export const declared = Effect.all([
  declaredResolves(router),
  declaredResolves(runtimeRouter),
]);

interface Api {
  readonly api: string;
}

declare const needsApi: Effect.Effect<string, never, Api>;

const needing = {
  name: 'needing',
  resolve: [effectResolve('data', () => needsApi)],
};

export const required: Effect.Effect<void, never, Scope.Scope | Api> =
  declaredResolves<ResolveRequirementsOf<[typeof needing]>>(router);

// @ts-expect-error -- nothing provides Api
export const unprovided: Effect.Effect<void, never, Scope.Scope> =
  declaredResolves<ResolveRequirementsOf<[typeof needing]>>(router);

class Catalog extends Context.Service<Catalog, readonly string[]>()(
  'dts/Catalog',
) {}

class Title extends Context.Service<Title, string>()('dts/Title') {}

const keyed = {
  name: 'keyed',
  resolve: [provideResolve(Catalog, () => Effect.map(needsApi, (id) => [id]))],
};

const keyedChild = {
  name: 'keyed.child',
  resolve: [
    provideResolve(Title, () => Effect.map(Catalog, ([first]) => first ?? ''), {
      parent: Catalog,
    }),
  ],
};

export const keyedRequired: Effect.Effect<void, never, Scope.Scope | Api> =
  declaredResolves<ResolveRequirementsOf<[typeof keyed, typeof keyedChild]>>(
    router,
  );

declare const injector: ResolveInjector;

export const keyedRead: readonly string[] = readResolve(injector, Catalog);

// @ts-expect-error -- Catalog holds strings
export const keyedWrong: readonly number[] = readResolve(injector, Catalog);

export const failureCause = causeOf(sampleRejection.detail);
