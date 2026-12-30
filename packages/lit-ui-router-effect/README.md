# lit-ui-router-effect

[![npm version](https://img.shields.io/npm/v/lit-ui-router-effect.svg)](https://npmx.dev/package/lit-ui-router-effect)
[![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=lit-ui-router-effect@*&color=blue)](https://lit-ui-router.dev/gh/releases/lit-ui-router-effect/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Flit-ui-router.dev)](https://lit-ui-router.dev/packages/lit-ui-router-effect)
[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/graph/badge.svg?component=lit-ui-router-effect)](https://app.codecov.io/gh/simshanith/lit-ui-router?components%5B0%5D=lit-ui-router-effect)

[Effect](https://effect.website) bindings for [lit-ui-router](https://lit-ui-router.dev): a `SubscriptionRef` of the route, from [`ui-router-effect`](https://lit-ui-router.dev/packages/ui-router-effect), and ref-following Lit ReactiveControllers.

A thin wrapper on top of `lit-ui-router` — it registers no custom elements and adds no routing behavior. It mirrors the router's state into a `SubscriptionRef` and gives components a declarative, lifecycle-safe way to follow it (and any other `SubscriptionRef`) with automatic `requestUpdate()` — no manual refresh plumbing.

## Features

- **`routeRef(router)`** — a `SubscriptionRef<TypedRouteSnapshot>` of the current state, params, and transition; one ref (and one transition hook) per router, attached lazily on first use
- **`RouterRefController`** — follows the route ref of the nearest `<ui-router>` context, requested automatically over the `context-request` protocol; no prop drilling and no wiring in router configuration
- **`RefController`** — the generic primitive: selects over one or more `SubscriptionRef`s while the host is connected; works with any ref, not just the router's
- **Lifecycle-safe** — one fiber per controller, forked in `hostConnected` and interrupted in `hostDisconnected`; the value is re-read on every (re)connect so components that re-enter the DOM (e.g. sticky states) never render stale values
- **Renders before connect** — refs given directly are read at construction, so a host rendered on the server sees the same value a browser would

## Installation

```bash
npm install lit-ui-router-effect ui-router-effect effect
```

`lit-ui-router`, `ui-router-effect`, `lit`, `effect`, and `@uirouter/core` are peer dependencies.

### Effect 3 and 4

Both majors are supported (`effect@^3.22.0 || ^4.0.2`) and both are exercised in CI. The bindings' own API is identical on either. The examples below are written for Effect 4, whose `Equal.equals` compares plain objects structurally. On Effect 3 it compares them by reference, so wrap a selected object in `Data.struct(...)` for `equals: Equal.equals` to see two equal selections as unchanged.

### On `ui-router-runtime`

`RouterRefController` and `routeRef` take a [`lit-ui-router/runtime`](https://lit-ui-router.dev/packages/ui-router-runtime) router as well as a `lit-ui-router` one, given directly or found from `<ui-router>`:

```typescript check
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

A runtime router needs `lit-ui-router` 1.21 or later, the first release with the runtime entry. The peer range, `lit-ui-router@^1.16.0`, starts lower because it also covers `@uirouter/core` routers. `@uirouter/core` is a required peer either way; a runtime app bundles none of it.

## Quick Start

```typescript check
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

No router configuration is required: the controller discovers the router from the enclosing `<ui-router>` element on `hostConnected`, and `routeRef(router)` lazily attaches the ref's single transition hook on first use.

## API

### `routeRef(router)`

The `SubscriptionRef<TypedRouteSnapshot>` for a router — memoized, one per router instance. The first call registers one `transitionService.onSuccess` hook that replaces the value per successful transition. It is `ui-router-effect`'s `routeRef`, re-exported, so code using either package shares one ref per router.

### `RouteSnapshot`

A value taken once per successful transition. Every member answers for that moment, so a selector asking during a later transition gets the settled answer, not the in-flight one.

| Member                      | Description                                                                             |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `current`                   | The current state (`globals.current`), as a `RouterStateDeclaration`                    |
| `params`                    | The current params (`globals.params`), as `RouterParams`; a fresh object per transition |
| `transition`                | The transition that produced the snapshot, as a `RouterTransition`                      |
| `includes(stateOrName, p?)` | `StateService.includes` evaluated against the snapshot (globs like `'a.**'`)            |

`RouterStateDeclaration`, `RouterParams` and `RouterTransition` are the structural shapes `ui-router-effect` exports, which routers from both `@uirouter/core` and `ui-router-runtime` fill. `current`'s `data` is `unknown`. To reach a member of core's types that the structural shapes leave out, annotate it: `route.current as StateDeclaration | undefined`, or `route.transition as Transition | undefined`.

### `RouterRefController`

A ReactiveController that follows the route ref of the host's `<ui-router>` context:

```typescript
new RouterRefController(host, selector, options?)
```

- `selector: (route: TypedRouteSnapshot) => T` — the selected expression; the result is exposed as `.value`. `TypedRouteSnapshot` is the snapshot `routeRef` holds: typed when an app or a registry fills in `ui-router-effect`'s `RouteTypes`, a `RouteSnapshot` otherwise
- `options.router` — explicit router instance, on either core, skipping context discovery; the route is then read at construction, so `.value` is live before the host connects. A thunk (`() => RouteRefRouter | undefined`) is resolved at construction and again on every `hostConnected`; when it returns `undefined`, the controller discovers the router as if the option were omitted. Discovery subscribes, so on a page served by `lit-ui-router-ssr` the host follows `<ui-router>` from its placeholder router to the app's when `hydrateRoot()` sets it. `lit-ui-router` 1.16.0 does not hand that router to subscribers, which leaves the host on the placeholder; hand such a host its router here or through `setRouter()`
- `options.onChange` — effect invoked when the selected value changes (and once on every (re)connect); useful for resetting component state from route params
- `options.equals` — comparer for precise, value-based change detection (`Equal.equals`, or any `(a, b) => boolean`); defaults to `Object.is`
- `options.initialValue` — the value `.value` carries before the router is discovered: before `hostConnected`, and while a host has no router context
- `options.runtime` — the runtime the subscription fiber is forked on; defaults to Effect's default runtime. It runs the controller's own fibers and provides no services: the selector stays a plain function over the snapshot. An app's `ManagedRuntime<R>` satisfies it because the controller requires nothing from `R`

`controller.setRouter(router)` hands the controller a router after construction, such as one that arrives as a host property. A connected host interrupts its fiber, re-seeds `.value` from the new router, re-forks, and updates; a disconnected one takes the router on its next `hostConnected`. Passing the router already followed does nothing.

### `RefController`

The generic primitive behind `RouterRefController` — the same selector/options contract over any `SubscriptionRef`s:

```typescript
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

The refs are a tuple, and the selector receives their values positionally. Pass a thunk instead (`() => [ref]`) for refs that depend on the host's place in the DOM; it is resolved on every `hostConnected`, and `.value` carries `options.initialValue` until then.

`ui-router-effect`'s `pendingRef(router)` and `errorRef(router)` are `SubscriptionRef`s too, so a `RefController` over them follows the in-flight transition and the last failed one.

## Development and production builds

`dist/development/index.js` is published alongside `dist/index.js` and picked by the `development` export condition, which bundlers resolve automatically in development; production builds get the default. Nothing to configure. `lit-ui-router` ships the same split — see the [Development & Production Builds guide](https://lit-ui-router.dev/guides/development-builds) for the mechanism and the warnings both packages carry.

The development build adds one console warning here: a `RouterRefController` whose host has no `<ui-router>` ancestor warns once, naming that host, and follows nothing — `.value` stays at `options.initialValue`, so the host renders once and never again. Wrap the subtree in `<ui-router>`, or hand a host outside the router's DOM its router with `options.router` or `setRouter()`. Production builds drop the warning and its message text, and lit's own production build silences it as well.

## Links

- [Docs - Effect Bindings](https://lit-ui-router.dev/packages/lit-ui-router-effect)
- [Docs - Reactive Components guide](https://lit-ui-router.dev/guides/reactive-components)
- [lit-ui-router](https://lit-ui-router.dev)
- [ui-router-effect](https://lit-ui-router.dev/packages/ui-router-effect)
- [Effect — SubscriptionRef](https://effect.website/docs/state-management/subscriptionref/)
- [Lit — Reactive Controllers](https://lit.dev/docs/composition/controllers/)
- [@uirouter/core — TransitionService hooks](https://ui-router.github.io/core/docs/latest/classes/_transition_transitionservice_.transitionservice.html)
