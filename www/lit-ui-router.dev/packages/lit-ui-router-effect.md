---
title: lit-ui-router-effect
description: A SubscriptionRef of the route and ref-following Lit controllers with lit-ui-router-effect
type: package
---

# lit-ui-router-effect

<p class="badges">
<a href="https://npmx.dev/package/lit-ui-router-effect" target="_blank" class="badge"><img alt="NPM Version" src="https://img.shields.io/npm/v/lit-ui-router-effect" /></a>
<a href="https://lit-ui-router.dev/gh/releases/lit-ui-router-effect/latest" target="_blank" class="badge"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=lit-ui-router-effect@*&color=blue" /></a>
</p>

[`lit-ui-router-effect`](https://npmx.dev/package/lit-ui-router-effect)
provides [Effect](https://effect.website) bindings for lit-ui-router: a
[`SubscriptionRef`](https://effect.website/docs/state-management/subscriptionref/)
of the router's state, from
[`ui-router-effect`](/packages/ui-router-effect), and ref-following
[ReactiveControllers](https://lit.dev/docs/composition/controllers/) that keep
components in sync with it — and with any other `SubscriptionRef` the
application holds.

It is a thin wrapper on top of `lit-ui-router` — it registers no custom
elements and adds no routing behavior. If your application already keeps its
state in Effect refs, these bindings let route state participate in the same
system, with automatic `requestUpdate()` and no manual refresh plumbing.

::: tip Not using Effect?
You don't need this package to react to route changes. The core package's
zero-dependency
[`TransitionController`](/reference/lit-ui-router/controllers/TransitionController)
covers the same ground with transition hooks instead of refs.
:::

## Installation

```bash
npm install lit-ui-router-effect ui-router-effect effect
```

`lit-ui-router`, `ui-router-effect`, `lit`, `effect`, and `@uirouter/core` are
peer dependencies.

### Effect 3 and 4

Both majors are supported (`effect@^3.22.0 || ^4.0.2`) and both are exercised
in CI. The bindings' own API is identical on either. The examples below are
written for Effect 4, whose `Equal.equals` compares plain objects
structurally. On Effect 3 it compares them by reference, so wrap a selected
object in `Data.struct(...)` for `equals: Equal.equals` to see two equal
selections as unchanged.

### On `ui-router-runtime`

`RouterRefController` and `routeRef` take a
[`lit-ui-router/runtime`](/packages/ui-router-runtime) router as well as a
`lit-ui-router` one, given directly or found from `<ui-router>`:

```ts check
import { html, LitElement } from 'lit';
import { UIRouterLit } from 'lit-ui-router/runtime/pure';
import { RouterRefController } from 'lit-ui-router-effect';

const router = new UIRouterLit();

class StateName extends LitElement {
  private name = new RouterRefController(this, (route) => route.current?.name, {
    router,
  });

  render() {
    return html`${this.name.value}`;
  }
}
```

A runtime router needs `lit-ui-router` 1.21 or later, the first release with
the runtime entry. The peer range, `lit-ui-router@^1.16.0`, starts lower
because it also covers `@uirouter/core` routers. `@uirouter/core` is a required
peer either way; a runtime app bundles none of it.

## Quick start

```ts check
import { html, LitElement } from 'lit';
import { Equal } from 'effect';
import { RouterRefController } from 'lit-ui-router-effect';

class AppNav extends LitElement {
  // Re-renders only when a section's visibility actually flips —
  // not on every transition. Equal.equals compares the selection
  // structurally.
  private active = new RouterRefController(
    this,
    (route) => ({
      inbox: route.includes('inbox.**'),
      contacts: route.includes('contacts.**'),
    }),
    { equals: Equal.equals },
  );

  render() {
    return html`...${this.active.value.inbox ? 'Inbox is open' : ''}...`;
  }
}
```

No router configuration is required: the controller discovers the router from
the enclosing `<ui-router>` element when the host connects, and the route ref
lazily attaches its single transition hook on first use. On the server, where
there is no element to seek, it reads the router
[`withRouterSync`](/reference/lit-ui-router/core/withRouterSync) scoped at construction.

## The pieces

### routeRef

[`routeRef(router)`](/reference/lit-ui-router-effect/functions/routeRef) is the
`SubscriptionRef<TypedRouteSnapshot>` for a router — memoized, one per router
instance. The first call registers one `transitionService.onSuccess` hook that
replaces the value per successful transition. It is `ui-router-effect`'s
`routeRef`, re-exported, so code using either package shares one ref per
router.

A [`RouteSnapshot`](/reference/lit-ui-router-effect/interfaces/RouteSnapshot) is a
value taken once per successful transition. Every member answers for that
moment, so a selector asking during a later transition gets the settled
answer, not the in-flight one.

| Member                      | Description                                                                             |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `current`                   | The current state (`globals.current`), as a `RouterStateDeclaration`                    |
| `params`                    | The current params (`globals.params`), as `RouterParams`; a fresh object per transition |
| `transition`                | The transition that produced the snapshot, as a `RouterTransition`                      |
| `includes(stateOrName, p?)` | `StateService.includes` evaluated against the snapshot (globs like `'a.**'`)            |

`RouterStateDeclaration`, `RouterParams` and `RouterTransition` are the
structural shapes `ui-router-effect` exports, which routers from both
`@uirouter/core` and `ui-router-runtime` fill. `current`'s `data` is
`unknown` unless the app declares its type in the global `UIRouterAppTypes`
interface. To reach a member of core's types that the structural shapes leave
out, annotate it: `route.current as StateDeclaration | undefined`, or
`route.transition as Transition | undefined`.

### RouterRefController

[`RouterRefController`](/reference/lit-ui-router-effect/classes/RouterRefController)
follows the route ref of the host's `<ui-router>` context:

```ts
new RouterRefController(host, selector, options?)
```

- `selector: (route: TypedRouteSnapshot) => T` — the selected expression;
  the result is exposed as `.value`.
  [`TypedRouteSnapshot`](/reference/lit-ui-router-effect/type-aliases/TypedRouteSnapshot)
  is the snapshot `routeRef` holds: typed when an app or a registry fills in
  [`ui-router-effect`'s `RouteTypes`](/packages/ui-router-effect#typed-snapshots),
  a `RouteSnapshot` otherwise
- `options.router` — explicit router instance, on either core, skipping context
  discovery; the route is then read at construction, so `.value` is live before
  the host connects. A thunk (`() => RouteRefRouter | undefined`) is resolved at
  construction and again on every `hostConnected`; when it returns `undefined`, the
  controller discovers the router as if the option were omitted. Discovery
  subscribes, so on a page served by [`lit-ui-router-ssr`](/packages/lit-ui-router-ssr) the
  host follows `<ui-router>` from its placeholder router to the app's when
  `hydrateRoot()` sets it. `lit-ui-router` 1.16.0 does not hand that router to
  subscribers, which leaves the host on the placeholder; hand such a host its
  router here or through `setRouter()`
- `options.onChange` — effect invoked when the selected value changes (and
  once on every (re)connect); useful for resetting component state from route
  params
- `options.equals` — comparer for precise, value-based change detection
  (`Equal.equals`, or any `(a, b) => boolean`); defaults to `Object.is`
- `options.initialValue` — the value `.value` carries before the router is
  discovered: before `hostConnected`, and while a host has no router context
- `options.runtime` — the runtime the subscription fiber is forked on;
  defaults to Effect's default runtime, and a `ManagedRuntime` satisfies it
  directly

[`controller.setRouter(router)`](/reference/lit-ui-router-effect/classes/RouterRefController#setrouter)
hands the controller a router after construction, such as one that arrives as
a host property. A connected host interrupts its fiber, re-seeds `.value` from
the new router, re-forks, and updates; a disconnected one takes the router on
its next `hostConnected`. Passing the router already followed does nothing.

### RefController

[`RefController`](/reference/lit-ui-router-effect/classes/RefController) is the
generic primitive behind `RouterRefController` — the same selector/options
contract over **any** `SubscriptionRef`s, not just the router's:

```ts
import { Equal } from 'effect';
import { RefController } from 'lit-ui-router-effect';

class NavHeader extends LitElement {
  private auth = new RefController(
    this,
    [Session.user$, Session.loggedIn$],
    (user, loggedIn) => ({ user, loggedIn }),
    { equals: Equal.equals },
  );

  render() {
    const { user, loggedIn } = this.auth.value;
    // ...
  }
}
```

The refs are a tuple and the selector receives their values positionally. Pass
a thunk instead (`() => [ref]`) for refs that depend on the host's place in
the DOM; it is resolved on every `hostConnected`, and `.value` carries
`options.initialValue` until then.

[`pendingRef(router)` and `errorRef(router)`](/packages/ui-router-effect#pendingref-and-errorref)
are `SubscriptionRef`s too, so a `RefController` over them follows the
in-flight transition and the last failed one.

## Lifecycle safety

Each controller runs one fiber — `Stream.runForEach` over the refs' `changes`
— forked in `hostConnected` and interrupted in `hostDisconnected`, so it lives
exactly as long as the host is in the document. The value is also re-read
synchronously on every (re)connect, so components that re-enter the DOM — for
example under
[sticky states](https://github.com/ui-router/sticky-states) — never render
stale values.

Refs given directly are read once more at construction, so `.value` is live
before the host ever connects: a host rendered on the server sees the same
value a browser would.

## Development and production builds

Like `lit-ui-router`, this package ships two builds and bundlers pick between
them through the `development` export condition — see
[Development and Production Builds](/guides/development-builds) for the mechanism
and the full warning inventory across packages.

One warning exists here. A `RouterRefController` whose host has no
`<ui-router>` ancestor logs a one-time console warning naming that host, and
then follows nothing: `.value` stays at `options.initialValue` and the host is
never asked to update, so the component renders once with its initial value and
never again. Wrap the subtree in `<ui-router>`, or hand a host that lives
outside the router's DOM its router with `options.router` or `setRouter()`.

## Why selectors instead of render auto-tracking?

The controllers here are the composition-friendly alternative to a base class
that reads refs during `render()`:

- No base class required — controllers attach to any `LitElement` (or any
  `ReactiveControllerHost`)
- Dependencies are explicit: the refs tuple names exactly which state drives
  the host
- `equals: Equal.equals` avoids re-renders when a recomputed value is
  structurally unchanged
- The fiber's lifetime is bound to the host's connection lifecycle
  automatically

## Resolves stay on view props

The route ref mirrors `current`, `params` and `transition` — not resolves.
Resolved data reaches a routed component exactly as it does without these
bindings: as [`UIViewInjectedProps`](/reference/lit-ui-router/types/UIViewInjectedProps)
on `uiViewProps`, scoped to that component's own view.

There is no resolve accessor on the snapshot, and
`route.transition.injector().get(token)` is not a substitute: that is the
transition's _root_ injector, not the view's resolve context, so it resolves
a different token set than the component's own view sees.

The split the Effect sample app follows:

- resolved data → `uiViewProps.resolves`
- active state, and anything that outlives a single activation → a
  `SubscriptionRef`, selected by ref controllers

## See it in a real app

The <a href="/app-effect" target="_self">Effect sample app</a> is a complete
application built on these controllers. It is behaviorally identical to the
<a href="/app" target="_self">vanilla sample app</a> (which uses
`TransitionController`), the
<a href="/app-mobx" target="_self">MobX sample app</a> and the
<a href="/app-signals" target="_self">Signals sample app</a>, so the
[four codebases](https://github.com/simshanith/lit-ui-router/tree/main/apps)
can be compared file-by-file to see exactly what the Effect idiom changes.

For a smaller picture, the
[Hello Galaxy (Effect)](/examples/#hello-galaxy-effect) example
is the galaxy tutorial rebuilt on these controllers, installed from npm.

## Releases

<ReleaseDiffPicker name="lit-ui-router-effect" />

## Further reading

- [API reference](/reference/lit-ui-router-effect/)
- [Releases](/releases/lit-ui-router-effect/){target="_self"} — every version, newest first, with its release notes
- [Effect — SubscriptionRef](https://effect.website/docs/state-management/subscriptionref/)
- [Lit — Reactive Controllers](https://lit.dev/docs/composition/controllers/)
- [Altitude Atlas](https://atlas.lit-ui-router.dev/bricks/?focus=lit-ui-router-effect) — package size and dependency map
