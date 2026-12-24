import { Effect, Scope, SubscriptionRef } from 'effect';
import { UIRouter } from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import {
  errorRef,
  go,
  pendingRef,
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
} from 'ui-router-effect';

const router = new UIRouter();

const runtimeRouter = new RuntimeRouter();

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
