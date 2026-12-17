---
title: ui-router-effect
description: A framework-agnostic Effect SubscriptionRef of the router's current state with ui-router-effect
type: package
---

# ui-router-effect

<p class="badges">
<a href="https://npmx.dev/package/ui-router-effect" target="_blank" class="badge"><img alt="NPM Version" src="https://img.shields.io/npm/v/ui-router-effect" /></a>
<a href="https://lit-ui-router.dev/gh/releases/ui-router-effect/latest" target="_blank" class="badge"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-effect@*&color=blue" /></a>
</p>

[`ui-router-effect`](https://npmx.dev/package/ui-router-effect) provides
[Effect](https://effect.website) bindings for a UI-Router router: a
[`SubscriptionRef`](https://effect.website/docs/state-management/subscriptionref/)
of its current state. At runtime it imports only `effect`, so any Effect
program can follow route state without Lit. Its router types are structural,
so `@uirouter/core`'s `UIRouter`, `UIRouterLit` and the headless `UIRouter`
from `ui-router-runtime` all fit without casts.
[`lit-ui-router-effect`](/packages/lit-ui-router-effect) builds its Lit
controllers on it and re-exports `routeRef`.

## Installation

```bash
npm install ui-router-effect effect
```

`@uirouter/core` and `effect` are peer dependencies.

### Effect 3 and 4

Both majors are supported (`effect@^3.22.0 || ^4.0.2`). Every export works the
same on either; the examples below are written for Effect 4. Three differences
show up around them:

- Effect 4 reads a ref's stream with `SubscriptionRef.changes(ref)`; on
  Effect 3 it is the ref's own `ref.changes` property.
- Effect 4's `Equal.equals` compares plain objects structurally. Effect 3
  compares them by reference, so wrap a selected object in `Data.struct(...)`
  for `Equal.equals` to see two equal selections as unchanged.
- Effect 4 turns a scoped registration into a `Layer` with
  `Layer.effectDiscard(effect)`; on Effect 3 it is `Layer.scopedDiscard(effect)`.

## routeRef

[`routeRef(router)`](/reference/ui-router-effect/functions/routeRef) returns a
`SubscriptionRef` of the router's current route.
The first call for a router creates its one ref and registers one `onSuccess`
transition hook that sets it, so every value it holds is a settled route.
Later calls return the same ref. The ref and the hook live as long as the
router; nothing removes the hook.

Reading the ref once gives the route at that moment:

```ts
import { Effect, SubscriptionRef } from 'effect';
import { routeRef } from 'ui-router-effect';

const program = Effect.gen(function* () {
  const route = yield* SubscriptionRef.get(routeRef(router));
  yield* Effect.log(route.current?.name);
});

Effect.runFork(program);
```

Its changes stream starts with the current route and emits once per
successful transition. `Stream.changes` drops repeats of a primitive:

```ts
import { Effect, Stream, SubscriptionRef } from 'effect';
import { routeRef } from 'ui-router-effect';

const names = SubscriptionRef.changes(routeRef(router)).pipe(
  Stream.map((route) => route.current?.name),
  Stream.changes,
);

Effect.runFork(Stream.runForEach(names, (name) => Effect.log(name)));
```

A selection that builds an object needs `Stream.changesWith(Equal.equals)` to
drop repeats:

```ts
import { Effect, Equal, Stream, SubscriptionRef } from 'effect';
import { routeRef } from 'ui-router-effect';

const active = SubscriptionRef.changes(routeRef(router)).pipe(
  Stream.map((route) => ({
    inbox: route.includes('inbox.**'),
    contacts: route.includes('contacts.**'),
  })),
  Stream.changesWith(Equal.equals),
);

Effect.runFork(Stream.runForEach(active, (sections) => Effect.log(sections)));
```

## pendingRef and errorRef

Two more refs sit beside `routeRef`, not inside its value, since every
snapshot is a settled route. The first call to either for a router creates
both refs and registers one `onStart` hook that feeds them; later calls return
the same refs.

- [`pendingRef(router)`](/reference/ui-router-effect/functions/pendingRef) holds the
  newest transition still in flight, and `undefined` when none is. The
  transition's promise clears it when that transition settles, whether it
  succeeds, errors or is aborted. A superseded transition never clears its
  successor, and a transition already running on first use counts as pending.
- [`errorRef(router)`](/reference/ui-router-effect/functions/errorRef) holds the
  newest transition's failure as the router's rejection, and `undefined`
  otherwise. Only a `RejectType.ERROR` rejection, such as a resolve that
  throws, sets it; superseded, redirected, aborted and ignored transitions
  leave it `undefined`. The next transition clears it as it starts, so a retry
  clears the error as it begins, and a superseded transition that fails late
  never sets it.

Both refs are typed by the router you pass: on a `@uirouter/core` router,
`pendingRef` holds core's `Transition` and `errorRef` core's `Rejection`. A
`SubscriptionRef` is invariant in its value type, so a variable annotated with
the structural `SubscriptionRef<RouterTransition | undefined>` does not accept
a core router's ref; annotate it with core's types, or let it infer.

On a failure, `error` is set before `pending` clears; on a start, `pending` is
set before `error` clears. A stream combining the two never reads idle in
between.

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

## Transition hooks

[`onBefore`](/reference/ui-router-effect/functions/onBefore),
[`onStart`](/reference/ui-router-effect/functions/onStart),
[`onExit`](/reference/ui-router-effect/functions/onExit),
[`onRetain`](/reference/ui-router-effect/functions/onRetain),
[`onEnter`](/reference/ui-router-effect/functions/onEnter),
[`onFinish`](/reference/ui-router-effect/functions/onFinish),
[`onSuccess`](/reference/ui-router-effect/functions/onSuccess) and
[`onError`](/reference/ui-router-effect/functions/onError) register transition
hooks whose callbacks return an Effect. All eight take a structural
[`HookRouter`](/reference/ui-router-effect/interfaces/HookRouter), so
`@uirouter/core` and headless `ui-router-runtime` both fit without casts and
callbacks infer the router's concrete transition type. Every registration
returns a scoped `Effect<void, never, Scope.Scope | R>` that captures the
caller's context (services, logger, tracer) without any registration-time
parent span, and deregisters the hook when the caller's `Scope` closes.

- **Control flow vs failure**: lifecycle hooks (`onBefore` through `onFinish`)
  return [`HookOutcome`](/reference/ui-router-effect/type-aliases/HookOutcome)
  — `void` to proceed, [`abort()`](/reference/ui-router-effect/functions/abort)
  to abort (`RejectType.ABORTED`), or
  [`redirect(target)`](/reference/ui-router-effect/functions/redirect) /
  `redirect(to, params?, options?)` to redirect.
  [`TransitionAbort`](/reference/ui-router-effect/interfaces/TransitionAbort)
  and [`TransitionRedirect`](/reference/ui-router-effect/interfaces/TransitionRedirect)
  are hook return values telling UI-Router how to control the transition,
  distinct from the `TransitionAborted` and `TransitionSuperseded` errors a
  settled navigation fails with. Keeping control flow in the success channel
  keeps domain failures (`Effect.fail`) and defects (`Effect.die`) distinct:
  both reject the transition with `RejectType.ERROR` whose `detail` is the
  Effect `Cause`, while normal redirects and aborts leave `Effect.withSpan`
  spans successful.
- **Post-settle hooks**: `onSuccess` and `onError` run after a transition has
  settled, cannot abort or redirect (the type system rejects `TransitionAbort`
  and `TransitionRedirect`), are not interrupted by later transitions, and log
  failures or defects with `Effect.logError` rather than throwing into the
  router.
- **Prompt interruption and settlement**: if a transition is superseded by a
  newer transition, aborted via `transition.abort()` (including navigating back
  to the active state), or `router.dispose()` runs while a lifecycle hook is in
  flight, interruption starts and the transition settles promptly (cancelling
  an in-flight `onBefore` hook when a newer transition starts rejects it with
  `RejectType.ABORTED` rather than `RejectType.SUPERSEDED` — on
  `@uirouter/core` and `ui-router-runtime` a non-redirect `SUPERSEDED` reaches
  `defaultErrorHandler` and is logged while `ABORTED` is not, so the older
  navigation fails silently, and callers mapping rejection types see an
  aborted error rather than superseded — while `RUN`-phase hooks reject with
  `RejectType.SUPERSEDED`). The newer navigation wins over an unstarted older
  transition only while that older transition's Effect hook or resolve is in
  flight; if the older transition is paused in a non-Effect `onBefore` hook,
  before or after its Effect hooks, when the newer transition starts, it is not
  tracked and can still finish and win. Hook finalizers run in the background and may still
  be finishing when the next transition proceeds. Closing the caller's `Scope`
  mid-hook deregisters the hook, aborts affected transitions promptly, and
  awaits interruption (including finalizers) of its in-flight fibers.

`ManagedRuntime.make` builds its layer lazily on first use, so run once (for
example `await runtime.runPromise(Effect.void)`) to attach the hooks
immediately, and call `await runtime.dispose()` to tear them down.

```ts
import { Effect, Layer, ManagedRuntime } from 'effect';
import { abort, onBefore, onSuccess, redirect } from 'ui-router-effect';

const hooks = Layer.effectDiscard(
  Effect.all([
    onBefore(router, { to: 'admin.**' }, () =>
      Effect.gen(function* () {
        const user = yield* currentUser;
        if (!user) return redirect('login');
        if (user.locked) return abort();
      }).pipe(Effect.withSpan('admin-guard')),
    ),
    onSuccess(router, {}, (transition) =>
      Effect.log(`navigated to ${transition.to().name}`),
    ),
  ]),
);

const runtime = ManagedRuntime.make(hooks.pipe(Layer.provide(appLayer)));
await runtime.runPromise(Effect.void);
```

## Resolves

[`resolve(router, state, token, resolveFn, options?)`](/reference/ui-router-effect/functions/resolve)
registers a scoped state resolve whose callback `(transition, injector)` runs as
an Effect on the caller's runtime. It requires a
[`ResolveRouter`](/reference/ui-router-effect/interfaces/ResolveRouter) whose
transitions provide UI-Router's resolve subsystem (`injector` and
`addResolvable`): `@uirouter/core` satisfies it, and `ui-router-runtime`
satisfies it once `resolvesPlugin` from `ui-router-runtime/resolves` is
installed. On `ui-router-runtime`, `resolvesPlugin` must be installed before
`resolve(...)` is registered: registering first fails at registration time with
a defect (an `Error` naming `resolvesPlugin`, not a typed error in `E`), even if
the plugin is installed before the first navigation. Whenever a
transition enters
`state` (a non-empty exact state name, not a glob or `''`), an `onCreate` hook
attaches a resolvable for `token` onto `state`'s path node — before `onBefore`,
`onStart`, `ui-router-otel`'s resolve span wrapper, and the router's resolve
hooks run.

- **Precedence and timing**: if `state` already declares a resolve for `token`,
  the Effect resolve replaces that declared resolve for matching transitions.
  If multiple Effect `resolve(...)` registrations target the same `state` and
  `token`, the last registration wins (closing the later registration's `Scope`
  restores an earlier active registration for subsequent transitions). Because
  the resolvable attaches in `onCreate`, a registration made while a transition
  is already in flight does not apply to that transition.
- **Dependencies and interop**: list resolve tokens that the router must
  resolve first in `options.deps`, then read them from
  `injector.get<T>(token)` (scoped to `state` and its ancestors) or look up
  resolves dynamically with `injector.getAsync<T>(token)`. Plain resolves and
  Effect resolves can depend on each other in either direction.
- **Policies and retention**: `options.policy` forwards the router's `when`
  (`'LAZY'` / `'EAGER'`) and `async` (`'WAIT'` / `'NOWAIT'`) policies. Retained
  states keep their resolved value across child transitions; reloads and
  parameter changes that re-enter `state` re-run fresh; redirects reuse resolved
  values on matching entering nodes. A committed `NOWAIT` resolve stays alive
  across later transitions that retain `state` and is cancelled — rejecting its
  promise so awaiting views never hang — when a successful transition exits
  `state`, on `router.dispose()`, or when the registration `Scope` closes.
- **Interruption and errors**: in-flight resolve fibers start interrupting and
  settle promptly on supersede, `transition.abort()`, a hook returning `false`
  or redirecting away, a sibling resolve failing, or `router.dispose()`
  (finalizers run in the background and may still be finishing as the next
  transition proceeds; closing the caller's `Scope` still awaits its in-flight
  fibers and finalizers). Failures and defects reject with `RejectType.ERROR`
  carrying the Effect `Cause` in `rejection.detail`.

```ts
import { Effect, Layer, ManagedRuntime } from 'effect';
import { resolve } from 'ui-router-effect';

const resolves = Layer.effectDiscard(
  Effect.all([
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

const runtime = ManagedRuntime.make(resolves.pipe(Layer.provide(appLayer)));
await runtime.runPromise(Effect.void);
```

### Tracing with `Effect.withSpan`

Hooks and resolves add no spans of their own and strip any parent span active at
registration time. Wrapping a hook or resolve Effect in `Effect.withSpan(...)`
runs on the caller's captured Effect `Tracer` starting from no inherited
registration span, without duplicating router-level spans from
[`ui-router-otel`](/packages/ui-router-otel).

## RouteSnapshot

The ref holds a
[`RouteSnapshot`](/reference/ui-router-effect/interfaces/RouteSnapshot), taken once
per successful transition.
[`snapshotRoute(router, transition?)`](/reference/ui-router-effect/functions/snapshotRoute)
builds one directly. Every field answers
for the moment it was taken:

| Field                            | Value                                                                      |
| -------------------------------- | -------------------------------------------------------------------------- |
| `current`                        | the current state declaration, a structural `RouterStateDeclaration`       |
| `params`                         | the current parameter values, a fresh object per transition                |
| `transition`                     | the transition that produced the snapshot; `undefined` before the first    |
| `includes(stateOrName, params?)` | `StateService.includes` against the snapshot, globs like `'a.**'` included |

`includes()` evaluates against the snapshot, not the live router, so a
selector asking during a later transition gets the settled answer.

`current`, `params` and `transition` are the structural
`RouterStateDeclaration` (with `data` typed `unknown`), `RouterParams` and
`RouterTransition` for every router. Cast to reach a member of core's types:
`(route.current as StateDeclaration | undefined)?.url`, or
`route.transition as Transition | undefined`.

## Typed snapshots

[`RouteTypes`](/reference/ui-router-effect/interfaces/RouteTypes) is empty, and
`routeRef` holds a `RouteSnapshot`. Filling in its `snapshot` member by module
augmentation types the ref's value: a snapshot whose `includes(name)` is a
type predicate narrows `current` and `params` to that state.
`snapshotRoute(router, transition?)` keeps returning the untyped
`RouteSnapshot`.

```ts
declare module 'ui-router-effect' {
  interface RouteTypes {
    snapshot: AppRouteSnapshot;
  }
}
```

## Releases

<ReleaseDiffPicker name="ui-router-effect" />

## Further reading

- [API reference](/reference/ui-router-effect/)
- [Releases](/releases/ui-router-effect/){target="_self"} — every version, newest first, with its release notes
- [lit-ui-router-effect](/packages/lit-ui-router-effect)
- [Effect — SubscriptionRef](https://effect.website/docs/state-management/subscriptionref/)
- [Altitude Atlas](https://atlas.lit-ui-router.dev/bricks/?focus=ui-router-effect) — package size and dependency map
