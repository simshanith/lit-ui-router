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
- **`go(router, to, params?, options?)`**: lazy, interruptible `Effect<TypedRouteSnapshot, NavigationError>` over `router.stateService.go`, accepting `@uirouter/core` and `ui-router-runtime` routers without casts. Succeeds with the settled route snapshot (following transition-hook redirects, succeeding immediately with the current snapshot when already at the target state and params, and following an already in-flight transition with the same target and any transition-hook redirects it triggers — even if it settles, redirects, or is superseded before the ignore is reported — without aborting it or its redirects on interruption). Maps rejections to tagged errors carrying the structural `RouterRejection` (`TransitionSuperseded`, `TransitionAborted`, `TransitionInvalid`, `TransitionIgnored`, `TransitionError`); a redirect the router could not create, for example past its redirect limit or to an unresolvable target, fails as `TransitionError`, with `message` taken from `rejection.detail` when it is an `Error` (`detail.message`) or a `string`, otherwise `rejection.message`, falling back to the tag name when empty (never `rejection.toString()`), and `TransitionError.cause` carrying `rejection.detail` when defined. On fiber interruption, calls `abort()` on the transition this run started (without affecting a superseding transition); the abort takes effect at the transition's next hook boundary, and `onInvalid` redirects are not aborted.
- **`RouteSnapshot`** and **`snapshotRoute(router, transition?)`**: the value the ref holds. Its `includes()` evaluates `StateService.includes` against the snapshot, not the live router.
- **`RouteTypes`**: an empty interface an app or a registry fills in by module augmentation. Its `snapshot` member types the ref's value, so a snapshot whose `includes(name)` is a type predicate narrows `current` and `params`. Empty, the ref holds a `RouteSnapshot`, whose `current`, `params` and `transition` are the structural `RouterStateDeclaration` (its `data` is `unknown`), `RouterParams` and `RouterTransition`. `snapshotRoute` stays untyped.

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

### Navigation

```ts
import { Effect } from 'effect';
import { go } from 'ui-router-effect';

const navigate = go(router, 'inbox.message', { id: '42' }).pipe(
  Effect.catchTag('TransitionSuperseded', () => Effect.void),
  Effect.catchTag('TransitionAborted', () => Effect.void),
);

Effect.runFork(navigate);
```

## Dependencies

`@uirouter/core` and `effect` are peer dependencies. `lit` and `lit-ui-router` are not, and the `bundleProbe` claim in `package.json` holds the entry free of them.
