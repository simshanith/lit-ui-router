# ui-router-effect

[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/graph/badge.svg?component=ui-router-effect)](https://app.codecov.io/gh/simshanith/lit-ui-router?components%5B0%5D=ui-router-effect)

[Effect](https://effect.website) bindings for [UI-Router](https://ui-router.github.io): a framework-agnostic `SubscriptionRef` of the router's current state. At runtime it imports only `effect`. Its router types are structural, so `@uirouter/core`'s `UIRouter`, `UIRouterLit` and the headless `UIRouter` from `ui-router-runtime` all fit without casts.

[`lit-ui-router-effect`](../lit-ui-router-effect/) builds Lit controllers on it and re-exports `routeRef`.

## Installation

```bash
npm install ui-router-effect effect
```

On `@uirouter/core`, list it in your own dependencies.

## Features

- **`routeRef(router)`**: a `SubscriptionRef<TypedRouteSnapshot>` of the current state, params and transition. There is one ref, and one `onSuccess` hook, per router, attached lazily on first use. Every value it holds is a settled route.
- **`pendingRef(router)`** and **`errorRef(router)`**: `SubscriptionRef`s of the newest transition, kept out of `RouteSnapshot`. Two refs, and one `onStart` hook, per router, attached lazily on first use of either. `pendingRef` holds the transition still in flight, cleared when that transition settles, however it settles, unless a newer one has started. `errorRef` holds that transition's `RejectType.ERROR` rejection, cleared when the next transition starts, or by **`clearError(router)`**, an `Effect` that dismisses an error without one; a failure from before the first use counts too. Both are typed by the router: core's `Transition` and `Rejection` for a `@uirouter/core` router. A `SubscriptionRef` is invariant in its value type, so a variable annotated with the structural `SubscriptionRef<RouterTransition | undefined>` doesn't accept a core router's ref; annotate it with core's types, or let it infer.
- **`go(router, to, params?, options?)`**: lazy, interruptible `Effect<TypedRouteSnapshot, GoError>` over `router.stateService.go`, accepting `@uirouter/core` and `ui-router-runtime` routers without casts. Succeeds with the settled route snapshot (following transition-hook redirects, succeeding with the current snapshot when already at the target state and params, and following an already in-flight transition with the same target and any transition-hook redirects it triggers — even if it settles, redirects, or is superseded before the ignore is reported — without aborting it or its redirects on interruption). A `go` to the current state fails with `TransitionSuperseded` if another navigation moves the router to another state or other params while an asynchronous hook holds it, and so does one that a hook redirects back to the current state; this deliberately differs from `stateService.go`, which resolves with the state the router moved to. When an `onInvalid` handler redirects a `go` to a target already in flight, `go` succeeds at once with the state the router is still in, even if that navigation then fails, and core's `stateService.go` does the same; with no such navigation in flight, `go` waits for the redirect and fails if it fails. Maps rejections to tagged errors carrying the structural `RouterRejection` (`TransitionSuperseded`, `TransitionAborted`, `TransitionInvalid`, `TransitionIgnored`, `TransitionError`); a missing or abstract target and an invalid parameter value fail as `TransitionInvalid`, although `stateService.go` rejects the last two with `RejectType.ERROR`; a hook's redirect to an abstract state or an invalid parameter value fails the same way; a redirect the router could not create, for example past its redirect limit or to a missing state, fails as `TransitionError`, with `message` taken from `rejection.detail` when it is an `Error` (`detail.message`) or a `string`, otherwise `rejection.message`, falling back to the tag name when empty, and `TransitionError.cause` carrying `rejection.detail` when defined. Each error's `toJSON()` is plain data (tag, message, `RejectType` as `rejectType`, and the target `go` was given), so `JSON.stringify` and a JSON logger never reach the live transition. By default it writes every param value as `'[redacted]'` and keeps the message; the `redaction` option, a `Partial<Redaction>` as `ui-router-devtools` and `ui-router-otel` take, changes that: `{ params: ['id'] }` shows the listed keys and `{ params: 'all' }` every value, at your own risk. The message can contain a param value; `{ messages: false }` leaves it out. On fiber interruption, calls `abort()` on the transition this run started (without affecting a superseding transition); the abort takes effect at the transition's next hook boundary, and `onInvalid` redirects are not aborted. A `go` following that transition, or repeated right after the interruption, navigates again once the aborted transition settles, unless another navigation was requested in the meantime. A navigation to the same target still in its `onBefore` hooks can't be followed: both run, and one can supersede the other.
- **`RouteSnapshot`** and **`snapshotRoute(router, transition?)`**: the value the ref holds. Its `includes()` evaluates `StateService.includes` against the snapshot, not the live router.
- **`RouteTypes`**: an empty interface an app or a registry fills in by module augmentation. Its `snapshot` member types the ref's value, so a snapshot whose `includes(name)` is a type predicate narrows `current` and `params`. Empty, the ref holds a `RouteSnapshot`, whose `current`, `params` and `transition` are the structural `RouterStateDeclaration` (its `data` is `unknown` unless the app declares its type in the global `UIRouterAppTypes` interface), `RouterParams` and `RouterTransition`. Its `transition` member types the snapshot's `transition`, with or without a `snapshot` member ([below](#the-type-of-the-transition)). `snapshotRoute` stays untyped.
- **`stateScope(router, state, effect)`**: a scoped `Effect` that binds an Effect `Scope` to an exact state's active lifetime, following settled transitions (`onSuccess`) only. The registration lives in the caller's `Scope` (such as `Layer.effectDiscard` on Effect 4 or `Layer.scopedDiscard` on Effect 3) and inherits the caller's services and logger. While `state` (or any descendant) is active, one `Scope` is open and `effect` runs with it provided; on exit the fiber is interrupted and the scope closes with `Exit.void`, sequenced before any re-entry opens. Closing the caller's `Scope` removes the hook and closes the open state scope inline, so close it from a detached fiber, never from inside `effect` or its finalizers; router dispose starts closing the scope. Scopes open in registration order and don't wait for each other, so register a parent's `stateScope` before its child's; otherwise the child's body can run before the parent's has set anything up. The router enters parent first and also waits for a parent's async `onEnter`, which `stateScope` does not. Root-down opening is tracked in [#3016](https://github.com/simshanith/lit-ui-router/issues/3016).
- **`onBefore`, `onStart`, `onExit`, `onRetain`, `onEnter`, `onFinish`** (with **`abort()`** and **`redirect()`**) and **`onSuccess` / `onError`**: scoped `Effect`s that register transition hooks on the caller's `Scope` and runtime, typed structurally against `HookRouter` so both `@uirouter/core` and headless `ui-router-runtime` fit without casts. Lifecycle hooks return `HookOutcome` (`void`, `abort()`, or `redirect(...)`) in the success channel — `TransitionAbort` and `TransitionRedirect` are hook return values telling UI-Router how to control the transition, distinct from `TransitionAborted` and `TransitionSuperseded` errors a settled navigation fails with. A failed Effect rejects with `RejectType.ERROR` and the failure value itself in `rejection.detail` (the died value for a defect), so `go` fails with a `TransitionError` whose `cause` is that value; a failure value that is itself a router `Rejection` is wrapped in an `Error`, so a failure never passes for an abort or a supersede. On supersede, `transition.abort()`, or `router.dispose()`, interruption starts and the transition settles promptly; finalizers run in the background and may still be finishing as the next transition proceeds. A newer navigation does not stop an older one that is still in its `onBefore` hooks, as it does not with plain hooks: work held in an Effect `onBefore` hook, or in an Effect resolve such a hook reads, keeps running after a newer navigation has succeeded, and the hook's answer counts when it finishes. So the older navigation's `go` stays pending and then gives its own result, the user can be taken back to the older page when the hook finishes, and a state asked for twice is entered twice. Closing the registration `Scope`, disposing the router, interrupting the `go` that started the navigation, or calling `transition.abort()` stops the held work; a newer navigation does not, before the older one starts, so a guard that asks a server forever is left asking once per visit. A `go` run inside an `onBefore` hook does not stop the outer navigation, which lands after the inner one; run inside a later hook it supersedes the outer navigation at once, is interrupted with the hook and aborts what it started, so return `redirect(...)` instead. A navigation that has started is the router's to end: a newer one that starts supersedes it, its Effect hooks and resolves are interrupted, and its `go` fails with `TransitionSuperseded`. As with plain hooks, an older navigation whose hook finishes while the newer one is still in flight starts last and supersedes it, and a `go` to the current state that finishes then aborts it. Closing the caller's `Scope` deregisters the hook, aborts affected transitions promptly, and awaits in-flight fibers and their finalizers. Post-settle `onSuccess` and `onError` hooks reject `abort()` / `redirect()` at compile time and log failures with `Effect.logError`.
- **`resolve(router, state, token, resolveFn, options?)`**: a scoped `Effect` that attaches a resolvable on `state` (a non-empty exact state name) whenever a transition enters it via `transition.addResolvable`, running `resolveFn(transition, injector)` on the caller's runtime. Requires a `ResolveRouter` whose transitions provide UI-Router's resolve subsystem (`@uirouter/core` satisfies it; on `ui-router-runtime`, install `resolvesPlugin` from `ui-router-runtime/resolves` before registering `resolve(...)` — registering first fails at registration time with a defect naming `resolvesPlugin`, not a typed error in `E`, even if the plugin is installed before the first navigation). Supports `options.deps`, `options.policy` (`LAZY`/`EAGER`, `WAIT`/`NOWAIT`), interop with plain resolves, prompt interruption and settlement: a cancelled resolve rejects with the router's own superseded or aborted rejection, so its dependents do not run and a navigation waiting on it stays a cancellation, while a failed one rejects `resolvable.promise` and `injector.getAsync(token)` with the failure value. Registering a `token` already declared on `state` replaces the declared resolve for matching transitions, multiple Effect registrations for the same `(state, token)` follow last-registration-wins (closing the later `Scope` restores an earlier active registration for subsequent transitions), and a registration made while a transition is already in flight does not apply to that transition. A committed `NOWAIT` resolve stays alive across later transitions that retain `state` and is cancelled — rejecting its promise so awaiting views never hang — once a successful transition has left `state` and no navigation still in its hooks is retaining or exiting `state`, on `router.dispose()`, or on `Scope` close; an exited state and a closed `Scope` reject with the router's aborted rejection, so a navigation that reads a resolve whose `Scope` closed can then fail with `TransitionAborted`; a resolve read by an `onBefore` hook is not cancelled by a newer navigation; a cancelled `NOWAIT` promise nobody consumes stays quiet, and a failed one is left to the host's unhandled-rejection reporting.
- **`effectResolve(token, resolveFn, options?)`** and **`declaredResolves(router)`**: the same resolve declared on the state. `effectResolve` builds a literal for a state declaration's `resolve` array, and the scoped `declaredResolves(router)` runs every declared Effect resolve on an entering state on the caller's runtime while its `Scope` is open. `declaredResolves<ResolveRequirementsOf<typeof states>>(router)` has the compiler require the services the declarations need, so one that nothing provides is a type error; without it, the services are not checked and a missing one fails the transition. The type always includes `Scope`, which `declaredResolves` needs itself; exclude it when annotating the `Layer` you build from the registration. Declare each state separately and without a `StateDeclaration` annotation; a state missing from the list, or whose type no longer has its `resolve`, is not checked ([what the check sees](https://lit-ui-router.dev/packages/ui-router-effect#what-the-check-sees)). An array inferred from a literal rejects one that needs a service it does not already cover; annotate it `EffectResolveLiteral<Api | Session>[]`, or `ResolveLiteral[]` where you don't read its requirements. A declared resolve reached with no registration open fails the transition with an `Error` naming `declaredResolves`.
- **`provideResolve(key, load, options?)`** and **`readResolve(injector, key)`** (experimental): an `effectResolve` declared under an Effect service key and read back by it, so the key gives the token and the type. See [below](#resolves-under-a-service-key).
- **`causeOf(value)`**: the Effect `Cause` behind a hook's or resolve's failure value, with its defects, interruptions and spans. Kept by reference for objects and functions, so a primitive failure value has no recorded cause and `causeOf` returns `undefined`.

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

### The type of the transition

A snapshot's `transition` is a `RouterTransition`, the members every router's transition has. Declare your router's own class once, in a file your `tsconfig.json` includes, and every snapshot `routeRef` and `go` yield has it:

```ts
import type { Transition } from 'ui-router-runtime';
// Adds `injector()` to the runtime's Transition.
import type {} from 'ui-router-runtime/resolves';

declare module 'ui-router-effect' {
  interface RouteTypes {
    transition: Transition;
  }
}
```

`route.transition?.injector().get('messages')` then needs no cast. A `@uirouter/core` app imports `Transition` from there; `ResolveTransition` from this package fits either router. Write the member without `?`: an optional one is ignored. Nothing checks the type against the router you pass, or that it is a transition at all, so a wrong one is an error only where the snapshot is used.

Annotate a ref you store as `SubscriptionRef.SubscriptionRef<TypedRouteSnapshot>`: once `transition` is declared, `routeRef(router)` no longer assigns to `SubscriptionRef.SubscriptionRef<RouteSnapshot>`. `snapshotRoute` still returns a `RouteSnapshot`, so a helper that takes its result takes `RouteSnapshot`, not `TypedRouteSnapshot`.

`ui-router-registry/effect` fills in `snapshot`, whose `transition` takes the type you declare. On a core router there is nothing to add: undeclared, it is core's class. On `ui-router-runtime`, declare `transition` beside it:

- With `@uirouter/core` installed too, the undeclared type is still core's, with members the runtime lacks unless the app imports `ui-router-runtime/compat`, such as `entering()`. Once you declare the runtime's, reading one is an error, before and after `includes(name)` narrows the snapshot.
- Without core, the undeclared type has only what the two routers share, so no `injector()`. The declared one has it.
- Either way, the snapshot fits a helper that takes `ui-router-registry`'s own `TypedRouteSnapshot`, such as one shared with `ui-router-signals` code.

That takes `ui-router-registry` 0.14. With 0.13, a narrowed snapshot has core's members as well as the declared ones, and a snapshot with the runtime's type declared doesn't fit that helper.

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

A `go` to the current state fails with `TransitionSuperseded` even when only the hash or a dynamic param changed while a hook held it. A caller that doesn't care can catch that error and read the current route instead:

```ts check
import { Effect } from 'effect';
import { go, type GoRouter, snapshotRoute } from 'ui-router-effect';

declare const router: GoRouter;

export const stay = go(router, 'inbox').pipe(
  Effect.catchTag('TransitionSuperseded', () =>
    Effect.sync(() => snapshotRoute(router)),
  ),
);
```

The caller then no longer learns that the router moved to a different state either, unless it compares the `current` and `params` it reads with the target.

`go` follows a redirect and succeeds with the route it landed on, whether a hook returned `redirect(...)`, a plain hook returned a `TargetState`, or the state has a `redirectTo`. A redirect never fails a `go` with `TransitionSuperseded`. To say where it landed, read the snapshot; to treat a redirect as a refusal, compare the state name and fail with an error of your own:

```ts check
import { Data, Effect } from 'effect';
import { go, type GoRouter } from 'ui-router-effect';

declare const router: GoRouter;

export const landed = (to: string) =>
  go(router, to).pipe(
    Effect.map((route) => `asked for ${to}, landed on ${route.current?.name}`),
  );

// Your own error: `ui-router-effect` exports none for a redirect.
export class Redirected extends Data.TaggedError('Redirected')<{
  readonly to: string;
  readonly landed: string | undefined;
}> {}

export const goExactly = (to: string) =>
  go(router, to).pipe(
    Effect.flatMap((route) =>
      route.current?.name === to
        ? Effect.succeed(route)
        : Effect.fail(new Redirected({ to, landed: route.current?.name })),
    ),
  );
```

- When `goExactly` fails with `Redirected`, the router is already on the redirect's target. To keep it where it was, the guard must return `abort()`, not a redirect.
- Compare the state name, not `redirectedFrom()` on the snapshot's transition. After a redirect to the state the router is already on, nothing is entered and the snapshot holds the earlier transition that put the router there.
- A state whose `redirectTo` names a default child (`admin` to `admin.users`) fails the name check; `route.includes('admin')` is true there.
- A plain guard that navigates by hand and returns nothing does not guard: an `onBefore` hook that calls `stateService.go('login')`, awaited or not, lets the original navigation through, and the router ends on its target. Return the redirect instead.
- `redirectTo` acts after the navigation has started, so a newer navigation supersedes it as soon as that one starts, even if it then fails; a guard in `onBefore` has its answer honoured whatever becomes of the newer navigation.

### Transition hooks and resolves

`ManagedRuntime.make` builds its layer lazily on first use, so run once (for example `await runtime.runPromise(Effect.void)`) to attach hooks and resolves immediately, and call `await runtime.dispose()` to tear them down.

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
await runtime.runPromise(Effect.void);
```

### Checking the services of declared resolves

Write `declaredResolves` with `ResolveRequirementsOf`, even where no state needs a service yet, so that one added later is checked:

```ts check
import type { UIRouter } from '@uirouter/core';
import { type Effect, Layer, type Scope } from 'effect';
import {
  declaredResolves,
  effectResolve,
  type ResolveRequirementsOf,
} from 'ui-router-effect';

interface Messages {
  readonly folder: string;
}

declare const router: UIRouter;

declare const loadMessages: Effect.Effect<readonly string[], Error, Messages>;

const inbox = {
  name: 'inbox',
  url: '/inbox',
  resolve: [effectResolve('messages', () => loadMessages)],
};

const states = [inbox] as const;

export const resolvesLayer: Layer.Layer<
  never,
  never,
  Exclude<ResolveRequirementsOf<typeof states>, Scope.Scope>
> = Layer.effectDiscard(
  declaredResolves<ResolveRequirementsOf<typeof states>>(router),
);
```

`ResolveRequirementsOf` always includes `Scope`, while the default of `declaredResolves`'s type parameter is `never`. So the argument is never empty and never equals the default, and typescript-eslint's `no-unnecessary-type-arguments` and `no-redundant-type-constituents` leave it alone. A helper that left `Scope` out would trip one of them for some states, with `never` or `Scope.Scope` as the default, or with `Scope.Scope | …` written by hand ([why write it this way](https://lit-ui-router.dev/packages/ui-router-effect#why-write-it-this-way)).

The `Layer` annotation excludes the `Scope` that `Layer.effectDiscard` (`Layer.scopedDiscard` on Effect 3) provides. Where the states need only `Scope`, or nothing, it equals the default of `Layer`'s own parameter and `no-unnecessary-type-arguments` does report it; let the type infer there.

### Resolves under a service key

**Experimental:** a minor release can change `provideResolve`, `readResolve` and their types, and its release note names them.

`provideResolve(key, load, options?)` declares a resolve with an Effect service key in place of a token string, and `readResolve(injector, key)` reads it back with the type the key has. `declaredResolves` runs it and `ResolveRequirementsOf` reads what it needs, as with `effectResolve`. With `{ parent: key }`, `load` can ask for a service that the same state or an ancestor resolves.

```ts check
import { Context, Effect, Layer } from 'effect';
import type { UIRouter } from '@uirouter/core';
import {
  declaredResolves,
  provideResolve,
  readResolve,
  type ResolveInjector,
  type ResolveRequirementsOf,
} from 'ui-router-effect';

interface Star {
  readonly id: string;
}

class StarsApi extends Context.Service<
  StarsApi,
  { readonly fetchAll: Effect.Effect<readonly Star[]> }
>()('app/StarsApi') {}

class Catalog extends Context.Service<Catalog, readonly Star[]>()(
  'app/Catalog',
) {}

class OpenStar extends Context.Service<OpenStar, Star | undefined>()(
  'app/OpenStar',
) {}

const stars = {
  name: 'stars',
  url: '/stars',
  resolve: [
    provideResolve(Catalog, () =>
      Effect.flatMap(StarsApi, (api) => api.fetchAll),
    ),
  ],
};

const star = {
  name: 'stars.star',
  url: '/:starId',
  resolve: [
    provideResolve(
      OpenStar,
      (transition) =>
        Effect.map(Catalog, (catalog) =>
          catalog.find(({ id }) => id === transition.params().starId),
        ),
      { parent: Catalog },
    ),
  ],
};

export const states = [stars, star] as const;

// Requires StarsApi, and not Catalog: the parent state resolves that.
export const resolvesLayer = (router: UIRouter) =>
  Layer.effectDiscard(
    declaredResolves<ResolveRequirementsOf<typeof states>>(router),
  );

// `Star | undefined`, from the key.
export const openStar = (injector: ResolveInjector) =>
  readResolve(injector, OpenStar);
```

The key is Effect 4's `Context.Key` or Effect 3's `Context.Tag`: on Effect 3, declare it as `class Catalog extends Context.Tag('app/Catalog')<Catalog, readonly Star[]>() {}`.

- `load` must return the key's service; a wider value is a type error.
- Nothing checks that the state or an ancestor declares the `parent`. When none does, the navigation fails with a `TransitionError` naming the key. `readResolve` of a key that no active state declares returns what the router returns for an unknown token, usually `undefined`.
- `parent` is one key, other than the key being declared. Pass it unconditionally: with a union of keys, `load` still requires both services, and the types do not see that it may be `undefined`. Read a second resolve from `load`'s `injector` argument, and list its `key` in `deps`.
- For a `NOWAIT` resolve, the router's injector returns a promise, which `readResolve`'s type does not show. Read one with `injector.getAsync(key.key)`.
- To read from a route snapshot, [declare the type of its `transition`](#the-type-of-the-transition): `snapshot.transition && readResolve(snapshot.transition.injector(), OpenStar)` then compiles. Undeclared, the type has no `injector()`, unless `ui-router-registry/effect` fills it in with `@uirouter/core` installed, and the transition needs a cast: `(snapshot.transition as Transition).injector()`.
- `ResolveRequirementsOf` cannot see into a lazy-loaded state. The resolve still runs, but a service it needs that nothing provides fails the navigation instead of the build. Name the lazy module's states beside the rest to have them checked; the type import loads nothing:

  ```ts
  declaredResolves<
    | ResolveRequirementsOf<typeof states>
    | ResolveRequirementsOf<(typeof import('./admin.states.js'))['states']>
  >(router);
  ```

### Tracing with `Effect.withSpan`

Hooks and resolves add no spans of their own and strip any parent span active at registration time. Wrapping a hook or resolve Effect in `Effect.withSpan(...)` runs on the caller's captured Effect `Tracer` starting from no inherited registration span, without duplicating router-level spans from `ui-router-otel`.

## Dependencies

Its peers are `effect` and `@uirouter/core`, the second an optional one: nothing in the package imports it, in its JS or its types, so an app on `ui-router-runtime` alone installs no core. `lit` and `lit-ui-router` are not peers. The `bundleProbe` claim in `package.json` holds the entry free of all three.
