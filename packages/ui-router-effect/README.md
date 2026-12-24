# ui-router-effect

[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/graph/badge.svg?component=ui-router-effect)](https://app.codecov.io/gh/simshanith/lit-ui-router?components%5B0%5D=ui-router-effect)

[Effect](https://effect.website) bindings for [UI-Router](https://ui-router.github.io): a framework-agnostic `SubscriptionRef` of the router's current state. At runtime it imports only `effect`. Its router types are structural, so `@uirouter/core`'s `UIRouter`, `UIRouterLit` and the headless `UIRouter` from `ui-router-runtime` all fit without casts.

[`lit-ui-router-effect`](../lit-ui-router-effect/) builds Lit controllers on it and re-exports `routeRef`.

## Installation

```bash
npm install ui-router-effect effect
```

## Features

- **`routeRef(router)`**: a `SubscriptionRef<TypedRouteSnapshot>` of the current state, params and transition. There is one ref, and one `onSuccess` hook, per router, attached lazily on first use. Every value it holds is a settled route.
- **`pendingRef(router)`** and **`errorRef(router)`**: `SubscriptionRef`s of the newest transition, kept out of `RouteSnapshot`. Two refs, and one `onStart` hook, per router, attached lazily on first use of either. `pendingRef` holds the transition still in flight, cleared when that transition settles, however it settles, unless a newer one has started. `errorRef` holds that transition's `RejectType.ERROR` rejection, cleared when the next transition starts. Both are typed by the router: core's `Transition` and `Rejection` for a `@uirouter/core` router. A `SubscriptionRef` is invariant in its value type, so a variable annotated with the structural `SubscriptionRef<RouterTransition | undefined>` doesn't accept a core router's ref; annotate it with core's types, or let it infer.
- **`RouteSnapshot`** and **`snapshotRoute(router, transition?)`**: the value the ref holds. Its `includes()` evaluates `StateService.includes` against the snapshot, not the live router.
- **`RouteTypes`**: an empty interface an app or a registry fills in by module augmentation. Its `snapshot` member types the ref's value, so a snapshot whose `includes(name)` is a type predicate narrows `current` and `params`. Empty, the ref holds a `RouteSnapshot`, whose `current`, `params` and `transition` are the structural `RouterStateDeclaration` (its `data` is `unknown`), `RouterParams` and `RouterTransition`. `snapshotRoute` stays untyped.
- **`stateScope(router, state, effect)`**: a scoped `Effect` that binds an Effect `Scope` to an exact state's active lifetime, following settled transitions (`onSuccess`) only. The registration lives in the caller's `Scope` (such as `Layer.effectDiscard` on Effect 4 or `Layer.scopedDiscard` on Effect 3) and inherits the caller's services and logger. While `state` (or any descendant) is active, one `Scope` is open and `effect` runs with it provided; on exit the fiber is interrupted and the scope closes with `Exit.void`, sequenced before any re-entry opens. Closing the caller's `Scope` removes the hook and closes the open state scope inline, so close it from a detached fiber, never from inside `effect` or its finalizers; router dispose starts closing the scope. Scopes open in registration order and don't wait for each other, so register a parent's `stateScope` before its child's; otherwise the child's body can run before the parent's has set anything up. The router enters parent first and also waits for a parent's async `onEnter`, which `stateScope` does not. Root-down opening is tracked in [#3016](https://github.com/simshanith/lit-ui-router/issues/3016).

## Usage

```typescript
import { Effect, Stream, SubscriptionRef } from 'effect';
import { routeRef } from 'ui-router-effect';

const names = SubscriptionRef.changes(routeRef(router)).pipe(
  Stream.map((route) => route.current?.name),
  Stream.changes,
);

Effect.runFork(Stream.runForEach(names, (name) => Effect.log(name)));
```

### Loading and error state

```ts
import { Effect, Stream, SubscriptionRef } from 'effect';
import { errorRef, pendingRef } from 'ui-router-effect';

const status = Stream.zipLatestWith(
  SubscriptionRef.changes(pendingRef(router)),
  SubscriptionRef.changes(errorRef(router)),
  (pending, error) => (pending ? 'loading' : error ? 'error' : 'idle'),
).pipe(Stream.changes);

Effect.runFork(
  Stream.runForEach(status, (value) =>
    Effect.sync(() => (document.body.dataset.routeStatus = value)),
  ),
);
```

### State-scoped resources

```ts
import { Effect, Layer, ManagedRuntime } from 'effect';
import { stateScope } from 'ui-router-effect';

const inboxScope = Layer.effectDiscard(
  stateScope(
    router,
    'inbox',
    Effect.gen(function* () {
      yield* Effect.acquireRelease(openInboxSocket(), (socket) =>
        Effect.sync(() => socket.close()),
      );
      yield* Effect.forkScoped(pollInbox());
    }),
  ),
);

const runtime = ManagedRuntime.make(inboxScope.pipe(Layer.provide(appLayer)));
```

## Dependencies

Its peers are `effect` and `@uirouter/core`, the second an optional one: nothing in the package imports it, in its JS or its types, so an app on `ui-router-runtime` alone installs no core. `lit` and `lit-ui-router` are not peers. The `bundleProbe` claim in `package.json` holds the entry free of all three.
