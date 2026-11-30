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
- **`onBefore`, `onStart`, `onExit`, `onRetain`, `onEnter`, `onFinish`** (with **`abort()`** and **`redirect()`**) and **`onSuccess` / `onError`**: scoped `Effect`s that register transition hooks on the caller's `Scope` and runtime. Lifecycle hooks return `HookOutcome` (`void`, `abort()`, or `redirect(...)`) in the success channel, keeping expected control flow distinct from failures and defects (which reject with `RejectType.ERROR` and the Effect `Cause` in `rejection.detail`). In-flight hook fibers are interrupted promptly on supersede, `transition.abort()`, `router.dispose()`, or caller `Scope` close. Post-settle `onSuccess` and `onError` hooks reject `abort()` / `redirect()` at compile time and log failures with `Effect.logError`.
- **`resolve(router, state, token, resolveFn, options?)`**: a scoped `Effect` that attaches a core `Resolvable` on `state` whenever a transition enters it, running `resolveFn(transition, injector)` on the caller's runtime. Supports `options.deps`, `options.policy` (`LAZY`/`EAGER`, `WAIT`/`NOWAIT`), interop with plain core resolves, prompt interruption on supersede/abort/redirect-away/sibling failure/dispose/scope close, and `Cause`-preserving error rejections. Both hooks and resolves add no spans of their own so `Effect.withSpan` composes cleanly alongside `ui-router-otel`.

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

### Transition hooks and resolves

```ts
import { Effect, Layer, ManagedRuntime } from 'effect';
import { abort, onBefore, redirect, resolve } from 'ui-router-effect';

const routing = Layer.effectDiscard(
  Effect.all([
    onBefore(router, { to: 'admin.**' }, () =>
      Effect.gen(function* () {
        const user = yield* currentUser;
        if (!user) return redirect('login');
        if (user.locked) return abort();
      }).pipe(Effect.withSpan('admin-guard')),
    ),
    resolve(router, 'inbox', 'messages', (transition) =>
      loadMessages(String(transition.params().folder)).pipe(
        Effect.withSpan('load-messages'),
      ),
    ),
    resolve(
      router,
      'inbox.message',
      'message',
      (transition, injector) =>
        Effect.sync(() =>
          injector
            .get<readonly { readonly id: string }[]>('messages')
            .find((m) => m.id === transition.params().messageId),
        ),
      { deps: ['messages'] },
    ),
  ]),
);

const runtime = ManagedRuntime.make(routing.pipe(Layer.provide(appLayer)));
```

## Dependencies

`@uirouter/core` and `effect` are peer dependencies. `lit` and `lit-ui-router` are not, and the `bundleProbe` claim in `package.json` holds the entry free of them.
