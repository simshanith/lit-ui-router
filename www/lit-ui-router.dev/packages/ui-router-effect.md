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

On `@uirouter/core`, list it in your own dependencies.

Its peers are `effect` and `@uirouter/core`, the second an optional one: nothing
in the package imports it, in its JS or its types, so an app on
[`ui-router-runtime`](/packages/ui-router-runtime) alone installs no core.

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
  never sets it. A failure that settled before the first use is read from the
  router, so an app may read the ref after the router has started. A transition
  that fails before it starts is not seen: an error thrown from an `onBefore`
  hook, or an invalid parameter value, neither sets the ref nor clears an
  earlier error.

Going to the state already open starts no transition, so an earlier error
stays in `errorRef`.
[`clearError(router)`](/reference/ui-router-effect/functions/clearError) is an
`Effect` that clears it, for a link to the open state or a dismiss button:

```ts
import { Effect } from 'effect';
import { clearError, go } from 'ui-router-effect';

const openFolder = (folder: string) =>
  clearError(router).pipe(Effect.andThen(go(router, 'inbox', { folder })));
```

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
    router is still in, even if that transition then fails. Core's
    `stateService.go` does the same. When the handler redirects to the current
    state and another navigation moves the router while an asynchronous
    `onBefore` hook holds that redirect, `go` succeeds with the state the router
    moved to. If the router moves while the handler itself runs, `go` fails with
    `TransitionSuperseded`, and `stateService.go` rejects.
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

### Following a redirect, or refusing one

`go` follows a redirect and succeeds with the route it landed on, whether a hook
returned `redirect(...)`, a plain hook returned a `TargetState`, or the state has
a `redirectTo`. A redirect never fails a `go` with `TransitionSuperseded`. To say
where it landed, read the snapshot; to treat a redirect as a refusal, compare
the state name and fail with an error of your own:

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

- When `goExactly` fails with `Redirected`, the router is already on the redirect's target. To
  keep it where it was, the guard must return `abort()`, not a redirect.
- Compare the state name, not `redirectedFrom()` on the snapshot's transition. After a
  redirect to the state the router is already on, nothing is entered and the
  snapshot holds the earlier transition that put the router there.
- A state whose `redirectTo` names a default child (`admin` to `admin.users`)
  fails the name check; `route.includes('admin')` is true there.
- A plain guard that navigates by hand and returns nothing does not guard: an
  `onBefore` hook that calls `stateService.go('login')`, awaited or not, lets
  the original navigation through, and the router ends on its target. Return
  the redirect instead.
- `redirectTo` acts after the navigation has started, so a newer navigation
  supersedes it as soon as that one starts, even if it then fails; a guard in
  `onBefore` has its answer honoured whatever becomes of the newer navigation.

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
  both reject the transition with `RejectType.ERROR` (see
  [Failures](#failures)), while normal redirects and aborts leave
  `Effect.withSpan` spans successful.
- **Post-settle hooks**: `onSuccess` and `onError` run after a transition has
  settled, cannot abort or redirect (the type system rejects `TransitionAbort`
  and `TransitionRedirect`), are not interrupted by later transitions, and log
  failures or defects with `Effect.logError` rather than throwing into the
  router.
- **Prompt interruption and settlement**: if a transition is superseded by a
  newer transition, aborted via `transition.abort()` (including navigating back
  to the active state), or `router.dispose()` runs while a lifecycle hook is in
  flight, interruption starts and the transition settles promptly. Hook
  finalizers run in the background and may still be finishing when the next
  transition proceeds. Closing the caller's `Scope` mid-hook deregisters the
  hook, aborts affected transitions promptly, and awaits interruption
  (including finalizers) of its in-flight fibers.
- **An older navigation still in `onBefore`**: a newer navigation does not stop
  it, as it does not with plain hooks. Work held in an Effect `onBefore` hook,
  or in an Effect resolve such a hook reads, keeps running after a newer
  navigation has succeeded, and the hook's answer counts when it finishes.
  - The older navigation's [`go`](#navigation) stays pending while its hook is
    held, and then gives its own result.
  - The user can be taken back: when the held hook finishes, the older
    navigation goes on and lands, after the newer one.
  - A state asked for twice is entered twice, when a hook holds the first
    navigation and the second lands meanwhile.
  - A [`go`](#navigation) run inside an `onBefore` hook does not stop the
    outer navigation, which lands after the inner one. Return
    [`redirect(...)`](/reference/ui-router-effect/functions/redirect) to send
    the transition elsewhere. Run inside a later hook, a `go` supersedes the
    outer navigation at once, is interrupted with the hook and aborts what it
    started, so the router stays where it was.
  - A `go` to the current state is ignored by the router when its hooks
    finish, and `go` answers as [Ignored transitions](#navigation) describes.
  - A navigation that has started is the router's to end. A newer one that
    starts supersedes it: its Effect hooks and resolves are interrupted, and
    its `go` fails with `TransitionSuperseded`.
- **Stopping held work**: closing the registration `Scope`, disposing the
  router, interrupting the `go` that started the navigation, or calling
  `transition.abort()` interrupts the hook or resolve. A newer navigation does
  not, before the older one starts; the guard below shows what that costs.
- **The same as plain hooks, and easy to trip over**: an older navigation whose
  hook finishes while the newer one is still in flight starts last, so the
  router supersedes the newer one; a `go` to the current state that finishes
  then aborts it.

This guard asks a server until it says yes:

```ts check
import { Effect } from 'effect';
import { onBefore, type HookRouter } from 'ui-router-effect';

declare const router: HookRouter;
declare const isReady: Effect.Effect<boolean>;

const untilReady: Effect.Effect<void> = Effect.flatMap(isReady, (ready) =>
  ready
    ? Effect.void
    : Effect.flatMap(Effect.sleep('1 second'), () => untilReady),
);

export const guardInbox = onBefore(router, { to: 'inbox' }, () => untilReady);
```

If the server never says yes, five visits to `inbox`, each followed by a visit
to another page, leave five guards asking. An app that registers its hooks
once, for its whole life, keeps them until it stops. Give such a guard an end
of its own, or run the navigation as a `go` you can interrupt.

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

### Failures

A lifecycle hook or resolve whose Effect fails rejects with `RejectType.ERROR`,
and `rejection.detail` is the failure value itself: the `E` of `Effect.fail`,
the died value of a defect or a synchronous throw (`Cause.squash` picks it when
a `Cause` holds several). A resolve's `resolvable.promise` and
`injector.getAsync(token)` reject with the same value. It is the same object
all the way out, so `go` fails with a `TransitionError` whose `cause` is the
value the hook failed with.

- [`causeOf(value)`](/reference/ui-router-effect/functions/causeOf) returns the
  Effect `Cause` behind a failure value, with its defects, interruptions and
  spans. It is kept by reference for objects and functions, so a primitive
  failure value has no recorded cause and `causeOf` returns `undefined`, and a
  value that fails twice keeps the latest.
- A failure value that is itself one of the router's `Rejection`s is wrapped in
  an `Error` carrying it as `cause`, whatever extra fields it has. Unwrapped, the router would take it as its
  own verdict, and a failed Effect could pass for an abort or a supersede.
- `go` reports a hook's failure as `TransitionError` whatever the value looks
  like; `TransitionInvalid` stays for targets the router itself refused.

```ts
import { Data, Effect } from 'effect';
import { causeOf, go, onStart } from 'ui-router-effect';

class Forbidden extends Data.TaggedError('Forbidden')<{ state: string }> {}

const guarded = Effect.gen(function* () {
  yield* onStart(router, { to: 'admin.**' }, (transition) =>
    Effect.fail(new Forbidden({ state: transition.to().name })),
  );

  return yield* go(router, 'admin.users').pipe(
    Effect.catchTag('TransitionError', (error) =>
      Effect.succeed({
        forbidden: error.cause instanceof Forbidden,
        cause: causeOf(error.cause),
      }),
    ),
  );
}).pipe(Effect.scoped);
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
  promise so awaiting views never hang — once a successful transition has left
  `state`, on `router.dispose()`, or when the registration `Scope` closes. A
  successful transition that ends off `state` counts as leaving it even when
  its own list of exited states never had `state`, as one that began before the
  resolve was committed. While a navigation still in its hooks has `state` on
  its path, retaining or exiting it, the resolve is kept for it to
  read. It is cancelled when the last such navigation ends, unless that one
  lands on a page that retains `state`; the resolve then lives until `state`
  is left again. A cancelled `NOWAIT` promise nobody consumes stays quiet; one that failed is
  left to the host's unhandled-rejection reporting.
- **Interruption and errors**: in-flight resolve fibers start interrupting and
  settle promptly on supersede, `transition.abort()`, a hook returning `false`
  or redirecting away, a sibling resolve failing, or `router.dispose()`
  (finalizers run in the background and may still be finishing as the next
  transition proceeds; closing the caller's `Scope` still awaits its in-flight
  fibers and finalizers). A cancelled resolve rejects with the router's own
  rejection for the reason (superseded, aborted), so resolves depending on it
  do not run and a navigation waiting on it stays a cancellation rather than
  an error. An exited state and a closed `Scope` reject with the aborted
  rejection, so a navigation that reads a resolve whose `Scope` closed can
  then fail with `TransitionAborted`. A resolve read by an `onBefore` hook is not cancelled
  by a newer navigation: [Transition hooks](#transition-hooks) says how to
  stop it.
  Failures and defects reject as [Failures](#failures) describes.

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

### Declaring a resolve on the state

[`effectResolve(token, resolveFn, options?)`](/reference/ui-router-effect/functions/effectResolve)
builds a resolve literal for a state declaration's `resolve` array, so the
resolve sits with the state that needs it, lazy-loaded states included.
[`declaredResolves(router)`](/reference/ui-router-effect/functions/declaredResolves)
is the scoped registration that runs them: while its `Scope` is open, every
declared Effect resolve on an entering state runs on the caller's runtime,
with the same dependencies, policies, cancellation and failures as `resolve`.
A declared resolve reached with no registration open fails the transition with
an `Error` naming `declaredResolves`.

Read the services the declarations need from the states, with
[`ResolveRequirementsOf`](/reference/ui-router-effect/type-aliases/ResolveRequirementsOf),
and a service that nothing provides is a type error at `ManagedRuntime.make`.
A bare `declaredResolves(router)`, or an `R` written by hand, is not checked
against the declarations: a missing service fails the navigation instead.

```ts
import { Effect, Layer, ManagedRuntime } from 'effect';
import {
  declaredResolves,
  effectResolve,
  type ResolveRequirementsOf,
} from 'ui-router-effect';

const inbox = {
  name: 'inbox',
  url: '/inbox/:folder',
  resolve: [
    effectResolve('messages', (transition) =>
      loadMessages(String(transition.params().folder)),
    ),
  ],
};

const states = [inbox] as const;

states.forEach((state) => router.stateRegistry.register(state));

const runtime = ManagedRuntime.make(
  Layer.effectDiscard(
    declaredResolves<ResolveRequirementsOf<typeof states>>(router),
  ).pipe(Layer.provide(appLayer)),
);
await runtime.runPromise(Effect.void);
```

Write the argument even where no state needs a service yet, so that one added
later is checked. [Why write it this way](#why-write-it-this-way) has the
reasons, and how to annotate the `Layer`.

Declare each state on its own, as above: with the states
written inline in the `as const` list, their `resolve` arrays are readonly,
which `stateRegistry.register` rejects. A service a parent's resolve supplies is
provided inside the child's function, with `Effect.provideService`; left out, it
is required of the runtime too.

#### What the check sees

Keep each state's own type. Check a state with `satisfies StateDeclaration` and
the list with `as const`. These forget what is needed, and the requirement
becomes `unknown`, which no runtime provides, so the program fails to compile:

- a state annotated `StateDeclaration`
- a literal annotated `ResolveLiteral`
- a list that is not a tuple

These pass unseen, and a missing service fails the navigation:

- a state whose type has no `resolve`, such as one that went through an
  interface or a helper typed without it
- `flag ? a : b` on two variables when one's type is a supertype of the
  other's: only the supertype is left, so a state with no `resolve` hides the
  other's
- a literal cast to a type with another function type, or widened to `{ token }`
- a state whose `resolve` is typed `unknown`
- a state that is not in the list, lazy-loaded ones included

The check covers which services are provided, not every value. `injector.get()`
is untyped, so a parent's value of the wrong type reaches
`Effect.provideService` unseen. `injector.get<T>()` has the compiler compare
`T` with the service's type, but `T` itself is your word.

#### Why write it this way

`declaredResolves<ResolveRequirementsOf<typeof states>>(router)` is the
recommended form. It follows the states, so a service added to one is checked
with no edit here, and it can stay as written whatever the states need.

A linter could otherwise ask you to drop the argument. `ResolveRequirementsOf`
always includes `Scope`, which `declaredResolves` needs itself and
`Layer.effectDiscard` provides, while the default of `declaredResolves`'s type
parameter is `never`. So the argument is never empty and never equals the
default, and typescript-eslint's `no-unnecessary-type-arguments` and
`no-redundant-type-constituents` leave it alone:

```ts check
import type { UIRouter } from '@uirouter/core';
import { Effect, Layer } from 'effect';
import {
  declaredResolves,
  effectResolve,
  type ResolveRequirementsOf,
} from 'ui-router-effect';

declare const router: UIRouter;

const home = { name: 'home', url: '/' };

const about = {
  name: 'about',
  url: '/about',
  resolve: [effectResolve('version', () => Effect.succeed('1.0'))],
};

const states = [home, about] as const;

// No state needs a service yet, and the argument is still not the default.
export const resolvesLayer = Layer.effectDiscard(
  declaredResolves<ResolveRequirementsOf<typeof states>>(router),
);
```

A helper that left `Scope` out would trip one of these rules for some states:

- With `never` as the default, states that need nothing make the argument equal
  it: `no-unnecessary-type-arguments`.
- With `Scope.Scope` as the default, states that need only `Scope` do the same.
- With `Scope.Scope | …` written by hand around the helper, states that need
  nothing add `never` to the union: `no-redundant-type-constituents`.

To annotate the `Layer`, exclude the `Scope` that `Layer.effectDiscard`
provides:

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

Where the states need only `Scope`, or nothing, that `Exclude` is `never`, the
default of `Layer`'s own parameter, so `no-unnecessary-type-arguments` does
report the annotation. Let the type infer there.

#### Collecting literals

An array or a `Map` inferred from `effectResolve` literals rejects one that needs
a service they do not already cover, through `push`, `concat` or `set`.
Annotate the collection with every service it may need, or with
`ResolveLiteral` if you don't read its requirements:

```ts
import type { EffectResolveLiteral, ResolveLiteral } from 'ui-router-effect';

const checked: EffectResolveLiteral<Messages | Session>[] = [];
const unchecked: ResolveLiteral[] = [];
```

### Resolves under a service key

**Experimental:** a minor release can change `provideResolve`, `readResolve`
and their types, and its release note names them.

[`provideResolve(key, load, options?)`](/reference/ui-router-effect/functions/provideResolve)
declares a resolve with an Effect service key in place of a token string, and
[`readResolve(injector, key)`](/reference/ui-router-effect/functions/readResolve)
reads it back with the type the key has. `declaredResolves` runs it and
`ResolveRequirementsOf` reads what it needs, as with `effectResolve`. With
`{ parent: key }`, `load` can ask for a service that the same state or an
ancestor resolves, and the runtime is not asked to provide it.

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

The key is Effect 4's `Context.Key` or Effect 3's `Context.Tag`. On Effect 3,
declare it as
`class Catalog extends Context.Tag('app/Catalog')<Catalog, readonly Star[]>() {}`.

- **Value**: `load` must return the key's service; a wider value is a type
  error.
- **Undeclared keys**: nothing checks that the state or an ancestor declares the
  `parent`. When none does, the navigation fails with a `TransitionError`
  naming the key. `readResolve` of a key that no active state declares returns what the
  router returns for an unknown token, usually `undefined`.
- **More than one dependency**: `parent` is one key, other than the key being
  declared. Pass it unconditionally: with a union of keys, `load` still
  requires both services, and the types do not see that it may be
  `undefined`. Read a second resolve from `load`'s `injector` argument, and list
  its `key` in `deps`.
- **`NOWAIT`**: the router's injector returns a promise for a `NOWAIT`
  resolve, which `readResolve`'s type does not show. Read one with
  `injector.getAsync(key.key)`.
- **Route snapshots**: to read from one,
  [declare the type of its `transition`](#the-type-of-the-transition):
  `snapshot.transition && readResolve(snapshot.transition.injector(), OpenStar)`
  then compiles. Undeclared, the type has no `injector()`, unless
  `ui-router-registry/effect` fills it in with `@uirouter/core` installed, and
  the transition needs a cast:
  `(snapshot.transition as Transition).injector()`.
- **Lazy-loaded states**: `ResolveRequirementsOf`
  [cannot see into them](#what-the-check-sees). The resolve still runs, but a
  service it needs that nothing provides fails the navigation instead of the
  build. Name the lazy module's states beside the rest to have them checked;
  the type import loads nothing:

  ```ts
  declaredResolves<
    | ResolveRequirementsOf<typeof states>
    | ResolveRequirementsOf<(typeof import('./admin.states.js'))['states']>
  >(router);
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
selector asking during a later transition gets the settled answer. It returns
`false` for a state that isn't registered, where `StateService.includes`
returns `undefined`.

`current`, `params` and `transition` are the structural
`RouterStateDeclaration` (with `data` typed `unknown` unless the app declares its
type in the global `UIRouterAppTypes` interface), `RouterParams` and
`RouterTransition` for every router. To reach your router's own members,
[declare the transition's type](#the-type-of-the-transition), and cast `current`:
`(route.current as StateDeclaration | undefined)?.url`.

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

## Releases

<ReleaseDiffPicker name="ui-router-effect" />

## Further reading

- [API reference](/reference/ui-router-effect/)
- [Releases](/releases/ui-router-effect/){target="_self"} — every version, newest first, with its release notes
- [lit-ui-router-effect](/packages/lit-ui-router-effect)
- [Effect — SubscriptionRef](https://effect.website/docs/state-management/subscriptionref/)
- [Altitude Atlas](https://atlas.lit-ui-router.dev/bricks/?focus=ui-router-effect) — package size and dependency map
