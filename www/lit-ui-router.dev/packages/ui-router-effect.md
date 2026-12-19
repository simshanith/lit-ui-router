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

Both majors are supported (`effect@^3.22.0 || ^4.0.2`). `routeRef` is the
same on either; the examples below are written for Effect 4. Two differences
show up around it:

- Effect 4 reads a ref's stream with `SubscriptionRef.changes(ref)`; on
  Effect 3 it is the ref's own `ref.changes` property.
- Effect 4's `Equal.equals` compares plain objects structurally. Effect 3
  compares them by reference, so wrap a selected object in `Data.struct(...)`
  for `Equal.equals` to see two equal selections as unchanged.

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

## Navigation

[`go(router, to, params?, options?)`](/reference/ui-router-effect/functions/go)
runs `router.stateService.go` as a lazy, interruptible `Effect` on either a
`@uirouter/core` or `ui-router-runtime` router without casts. Nothing starts
until the Effect runs; each execution starts one navigation and succeeds with
the settled route snapshot (typed by `RouteTypes`).

- **Redirects** settle with the redirected transition's snapshot.
- **Ignored transitions**:
  - When the router is already at the target state and parameters
    (`'SameAsCurrent'`), `go` succeeds immediately with the current settled
    snapshot.
  - When the target matches an already in-flight transition
    (`'SameAsPending'`), `go` follows that pending transition and any
    transition-hook redirects it triggers, settling with the final snapshot or
    failure without aborting the followed transition or its redirects on
    interruption — even if that pending transition settles, redirects, or is
    superseded before the router reports the ignore.
- **Rejections** map to a tagged
  [`NavigationError`](/reference/ui-router-effect/type-aliases/NavigationError)
  carrying the structural `RouterRejection` on `rejection`:
  `TransitionSuperseded`, `TransitionAborted`, `TransitionInvalid` (missing
  target state), `TransitionIgnored` (e.g. `{ supercede: false }` during an
  in-flight transition), and `TransitionError` (hook/resolve failures, invalid
  parameter values, a redirect the router could not create, for example past
  its redirect limit or to an unresolvable target, and normalized
  non-rejection errors). Each error's
  `message` comes from `rejection.detail` when the detail is an `Error`
  (`detail.message`) or a `string`, otherwise from `rejection.message`, falling
  back to the tag name when empty (never `rejection.toString()`, so structured
  details such as an Effect `Cause` do not flood the message). `TransitionError`
  also exposes `rejection.detail` on `cause` when defined. The router's
  `defaultErrorHandler` is left untouched.
- **Interruption** calls `abort()` on the in-flight transition that run started
  (including any transition-hook redirect it triggered) without affecting a
  newer transition that superseded it. Because `Transition.abort()` only flags
  the transition, the abort takes effect at the transition's next hook boundary
  (`pendingRef` and `router.globals.transition` keep it until the running hook
  or resolve settles), while the interrupted fiber exits immediately. Redirects
  returned by `onInvalid` handlers are not aborted on interruption, and their
  success snapshot is read from the router when the redirect settles.

```ts
import { Effect } from 'effect';
import { go } from 'ui-router-effect';

const navigate = go(router, 'inbox.message', { id: '42' }).pipe(
  Effect.catchTag('TransitionSuperseded', () => Effect.void),
  Effect.catchTag('TransitionAborted', () => Effect.void),
);

Effect.runFork(navigate);
```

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
