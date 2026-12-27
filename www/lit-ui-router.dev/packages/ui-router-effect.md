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
controllers on it and re-exports `routeRef`. See
[Staying on UI-Router](/guides/staying-on-ui-router) for using the
framework-agnostic packages on another UI-Router adapter without Lit.

## Installation

```bash
npm install ui-router-effect effect
```

Its peers are `effect` and `@uirouter/core`, the second an optional one: nothing
in the package imports it, in its JS or its types, so an app on
[`ui-router-runtime`](/packages/ui-router-runtime) alone installs no core.

### Effect 3 and 4

Both majors are supported (`effect@^3.22.0 || ^4.0.2`). `routeRef`,
`stateScope` and `go` are the same on either; the examples below are written for
Effect 4. Three differences show up around them:

- Effect 4 reads a ref's stream with `SubscriptionRef.changes(ref)`; on
  Effect 3 it is the ref's own `ref.changes` property.
- Effect 4's `Equal.equals` compares plain objects structurally. Effect 3
  compares them by reference, so wrap a selected object in `Data.struct(...)`
  for `Equal.equals` to see two equal selections as unchanged.
- Effect 4 turns a scoped side-effect into a `Layer` with
  `Layer.effectDiscard(effect)`; on Effect 3 it is `Layer.scopedDiscard(effect)`.

## routeRef

[`routeRef(router)`](/reference/ui-router-effect/functions/routeRef) returns a
`SubscriptionRef` of the router's current route.
The first call for a router creates its one ref and registers one `onSuccess`
transition hook that sets it, so every value it holds is a settled route.
Later calls return the same ref. The ref and the hook live as long as the
router; nothing removes the hook. The hook has priority 0, so an `onSuccess`
hook with a higher priority, or one registered before the ref, still reads the
previous route.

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
  Like `globals.transition`, it does not hold a transition whose `onBefore`
  hooks are still running.
- [`errorRef(router)`](/reference/ui-router-effect/functions/errorRef) holds the
  newest transition's failure as the router's rejection, and `undefined`
  otherwise. Only a `RejectType.ERROR` rejection, such as a resolve that
  throws, sets it; superseded, redirected, aborted and ignored transitions
  leave it `undefined`. The next transition clears it as it starts, so a retry
  clears the error as it begins, and a superseded transition that fails late
  never sets it. A transition that fails before it starts is not seen: an error
  thrown from an `onBefore` hook, or an invalid parameter value, neither sets
  the ref nor clears an earlier error.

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

## stateScope

[`stateScope(router, state, effect)`](/reference/ui-router-effect/functions/stateScope)
returns a scoped `Effect` that binds an Effect `Scope` to an exact state's
active lifetime (not a glob). The registration lives in the caller's `Scope`
(such as `Layer.effectDiscard`, `Layer.scopedDiscard` on Effect 3, or
`Effect.scoped`) and captures the caller's context, so services and the
configured logger reach `effect` directly. While
`state` is in the router's settled current path — including while any
descendant is current — one `Scope` is open and `effect` runs with that `Scope`
provided, so `Effect.acquireRelease`, `Effect.addFinalizer` and
`Effect.forkScoped` stay alive until the state exits. If `state` is already
active when `stateScope` runs, the scope opens immediately. `effect` starts
after the synchronous `onSuccess` hook turn completes, so later-registered
`onSuccess` hooks (such as `routeRef`) have settled first.

Lifetimes follow settled transitions (`onSuccess`) only:

- An aborted, superseded, redirected-away, ignored or failed transition opens
  and closes nothing.
- A parent's scope stays open across transitions between its children.
- `reload: true` closes and reopens; a parent above the reload state stays open.
- When `state` exits, the running fiber is interrupted and the scope closes
  with `Exit.void` (normal exit). Closing is not awaited by `onSuccess`, but
  close and open are sequenced per registration: on a parameter change that
  re-enters `state`, the previous fiber stops and its finalizers complete
  before the next scope runs `effect`. A finalizer that never finishes blocks
  re-entry for that registration, and the close of the caller's `Scope`.
  `effect` has no fixed start order relative to the transition's promise.
- A change to a `dynamic` parameter alone re-enters nothing, so the scope
  stays open.
- When one transition exits a parent and its child, their scopes start closing
  in the order the two were registered, not deepest first as the router exits
  states. Neither close waits for the other, so async finalizers can overlap.
- When one transition enters a parent and its child, their scopes also open in
  registration order, and neither body waits for the other. Register the
  parent's `stateScope` before its child's, or the child's body can run before
  the parent's has set anything up. The router itself enters parent first and
  waits for a parent's async `onEnter`; `stateScope` does not. On re-entry each
  scope waits only for its own previous close, so a child can still reopen
  before a parent whose finalizers are slow. Root-down opening is tracked in
  [#3016](https://github.com/simshanith/lit-ui-router/issues/3016).
- A failure or defect in `effect` — or a finalizer that dies during close —
  never throws out of `onSuccess` or breaks the router; it is logged with
  `Effect.logError` through the caller's logger, and any finalizers registered
  before a body failure still run on exit. Pure exit-driven interruption is not
  logged. The router's `defaultErrorHandler` never sees these failures, though
  it does get what an `onSuccess` hook throws.
- Closing the caller's `Scope` removes the `onSuccess` hook, interrupts the
  body fiber, and awaits the open state scope's finalizers inline.
  Close it from a detached fiber, never from inside `effect` or one of its
  finalizers: that close waits on the fiber making it and never finishes.
- Router dispose starts closing the scope, although the router runs no exit
  hooks on dispose; closing the caller's `Scope` afterwards waits for it.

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

Register a parent's scope before its child's:

```ts check
import { Effect } from 'effect';
import { stateScope, type StateScopeRouter } from 'ui-router-effect';

declare const router: StateScopeRouter;

const scopes = Effect.gen(function* () {
  yield* stateScope(router, 'inbox', Effect.log('inbox opens first'));
  yield* stateScope(router, 'inbox.message', Effect.log('then its child'));
});
```

## Navigation

[`go(router, to, params?, options?)`](/reference/ui-router-effect/functions/go)
runs `router.stateService.go` as a lazy, interruptible `Effect` on either a
`@uirouter/core` or `ui-router-runtime` router without casts. Nothing starts
until the Effect runs; each execution starts one navigation and succeeds with
the settled route snapshot (typed by `RouteTypes`).

- **Redirects** settle with the redirected transition's snapshot.
- **Ignored transitions**:
  - When the router is already at the target state and parameters
    (`'SameAsCurrent'`), `go` succeeds with the current settled snapshot. If
    another navigation moves the router to another state or other parameters while
    an asynchronous hook holds the `go`, it fails with `TransitionSuperseded`. The
    same goes for a `go` that a hook redirects back to the current state. This
    deliberately differs from `stateService.go`, which resolves with the state the
    router moved to. Another navigation that fails, or that brings the router back
    to the target, doesn't fail the `go`, and one still in flight is aborted, as
    with `stateService.go`.
  - Dynamic parameters and the hash (`#`) count as parameters there, so a click on
    an in-page anchor fails a held `go` to the current state. To continue with the
    route as it is then, see
    [Ignoring moves during a `go` to the current state](#ignoring-moves-during-a-go-to-the-current-state).
  - When the target matches an already in-flight transition
    (`'SameAsPending'`), `go` follows that pending transition and any
    transition-hook redirects it triggers, settling with the final snapshot or
    failure without aborting the followed transition or its redirects on
    interruption — even if that pending transition settles, redirects, or is
    superseded before the router reports the ignore. `stateService.go` instead
    resolves at once with the state the router is still in, so `go` can fail
    where it succeeds.
  - When an `onInvalid` handler redirects a `go` to a target already in flight,
    `go` can't follow that transition: it succeeds at once with the state the
    router is still in, even if that transition then fails. When the handler
    redirects to the current state and another navigation moves the router
    while an asynchronous `onBefore` hook holds that redirect, `go` succeeds with
    the state the router moved to. If the router moves while the handler itself
    runs, `go` fails with `TransitionSuperseded`, and `stateService.go` rejects.
  - Interrupting the `go` that started a navigation doesn't fail the ones
    following it: once the aborted transition settles they navigate again. They
    share one new run of the hooks, except that with an asynchronous `onBefore`
    hook each follower runs the `onBefore` hooks itself, and the later hooks too
    if another follower's navigation has settled by then.
    This also covers a `go` repeated right after an
    interruption, such as with `FiberHandle.run` or `Effect.timeout` and
    `Effect.retry`. The abort waits for the running hook, so a retry whose own
    timeout is over before that hook settles times out too. If another
    navigation was requested in the meantime, even one a hook blocked, the
    followers fail with `TransitionAborted` instead. A navigation to a missing
    state creates no transition and doesn't count. Several `go`s to one target
    that start while its asynchronous `onBefore` hooks run each count as another
    navigation, so a follower among them can fail the same way.
  - When an `onStart` or `onEnter` hook redirected the interrupted `go`, a
    follower that came through the redirect navigates to the first target again,
    and one that called the redirect's target navigates there. One of them fails with
    `TransitionSuperseded`, and the redirecting hook runs again; the router still
    ends at the redirect's target.
  - A navigation to the same target that is still in its `onBefore` hooks is not
    in flight yet, so `go` can't follow it: both run, and one can supersede the
    other.
- **Rejections** map to a tagged
  [`GoError`](/reference/ui-router-effect/type-aliases/GoError)
  carrying the structural `RouterRejection` on `rejection`:
  `TransitionSuperseded`, `TransitionAborted`, `TransitionInvalid` (a missing
  or abstract target state, an invalid parameter value, or any target once the
  router is disposed), `TransitionIgnored` (e.g. `{ supercede: false }` during an
  in-flight transition), and `TransitionError` (hook/resolve failures, a redirect the router could not create, for example past
  its redirect limit or to an unresolvable target, and normalized
  non-rejection errors). A hook that
  redirects to a missing state gives `TransitionError`; one that redirects to an
  abstract state or an invalid parameter value gives `TransitionInvalid`. Each error's
  `message` comes from `rejection.detail` when the detail is an `Error`
  (`detail.message`) or a `string`, otherwise from `rejection.message`, falling
  back to the tag name when empty (`go` never calls `rejection.toString()`, so
  structured details such as an Effect `Cause` do not flood the message). For an
  invalid parameter value or an abstract target, `stateService.go` rejects with
  `RejectType.ERROR`, while `go` follows `transition.error()`: `rejection` is its
  `RejectType.INVALID` rejection, and the message reads `The following parameter
  values are not valid for state 'num': [id:null]`. That rejection is a new
  object, so its `$id` matches nothing the router's `defaultErrorHandler` was
  given. Production builds of `ui-router-runtime` give a short code instead of a
  message for an invalid parameter value or an abstract target, a missing state
  and an abort. `TransitionError`
  also exposes `rejection.detail` on `cause` when defined, so on Effect 4
  `Cause.pretty` prints an `Error`'s text twice: as the message, then under
  `[cause]`. `JSON.stringify` and Effect's JSON loggers write each error as its
  `toJSON()`: the tag, the message, the `RejectType` as `rejectType`, and the
  target `go` was given, never the live transition.
- **`redaction`** in `go`'s options sets what an error's `toJSON()` shows. It is a
  `Partial<Redaction>`, the shape `ui-router-devtools` and `ui-router-otel` take,
  so one constant can serve all three, and the router never receives it. By
  default every param value but `null` is written as `'[redacted]'` and the
  message is kept.
  - `{ params: ['id'] }` shows the values of the listed keys, and
    `{ params: 'all' }` every value. Showing values is at your own risk: they go
    wherever the error is logged. A shown value JSON can't hold is written as
    `'[unserializable]'`, and a large one is written whole.
  - The message can contain a param value, such as `[id:null]` for an invalid
    one. `{ messages: false }` leaves `message` out.
  - A redaction that can't be read, because it throws or its `params` is
    `undefined`, hides the param values and the message. An error `go` did not
    create has a `null` target and the default redaction.

  ```ts check
  import { go, type GoRouter, type Redaction } from 'ui-router-effect';

  declare const router: GoRouter;

  const redaction: Partial<Redaction> = { params: ['id'] };

  export const open = go(
    router,
    'inbox.message',
    { id: '42', token: 'secret' },
    { redaction },
  );
  ```

- **The router's `defaultErrorHandler`** is left untouched, so it still logs a
  superseded or errored navigation whose failure you catch in Effect. To quiet
  it for the whole router, call
  `router.stateService.defaultErrorHandler(() => {})`.
- **Interruption** calls `abort()` on the in-flight transition that run started
  (including any transition-hook redirect it triggered) without affecting a
  newer transition that superseded it. Because `Transition.abort()` only flags
  the transition, the abort takes effect at the transition's next hook boundary
  (`pendingRef` and `router.globals.transition` keep it until the running hook
  or resolve settles), while the interrupted fiber exits immediately. Redirects
  returned by `onInvalid` handlers are not aborted on interruption, and their
  success snapshot is read from the router when the redirect settles. An
  aborted navigation writes no url, also on a navigation location with
  `navigationPrecommit`; an `onInvalid` redirect, or a transition the interrupted
  `go` only followed, still completes and writes its own.

```ts
import { Effect } from 'effect';
import { go } from 'ui-router-effect';

const navigate = go(router, 'inbox.message', { id: '42' }).pipe(
  Effect.catchTag('TransitionSuperseded', () => Effect.void),
  Effect.catchTag('TransitionAborted', () => Effect.void),
);

Effect.runFork(navigate);
```

### Ignoring moves during a `go` to the current state

A `go` to the current state fails with `TransitionSuperseded` even when only the
hash or a dynamic parameter changed while a hook held it. A caller that doesn't
care can catch that error and read the current route instead:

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

At `inbox`, a click on an in-page anchor while a guard holds the `go` makes `stay`
succeed with the `inbox` route, the new hash in `params['#']`. The caller also no
longer learns that the router moved to a different state: `stay` then succeeds
with that state's route, unless the caller compares its `current` and `params`
with the target.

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
selector asking during a later transition gets the settled answer. It returns
`false` for a state that isn't registered, where `StateService.includes`
returns `undefined`.

`current`, `params` and `transition` are the structural
`RouterStateDeclaration` (with `data` typed `unknown`), `RouterParams` and
`RouterTransition` for every router. Cast to reach a member of core's types:
`(route.current as StateDeclaration | undefined)?.url`, or
`route.transition as Transition | undefined`.

## Typed snapshots

[`RouteTypes`](/reference/ui-router-effect/interfaces/RouteTypes) is empty, and
`routeRef` and `go` yield a `RouteSnapshot`. Filling in its `snapshot` member by module
augmentation types both: a snapshot whose `includes(name)` is a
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
