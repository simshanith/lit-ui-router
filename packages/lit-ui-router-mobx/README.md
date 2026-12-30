# lit-ui-router-mobx

[![npm version](https://img.shields.io/npm/v/lit-ui-router-mobx.svg)](https://npmx.dev/package/lit-ui-router-mobx)
[![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=lit-ui-router-mobx@*&color=blue)](https://lit-ui-router.dev/gh/releases/lit-ui-router-mobx/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Flit-ui-router.dev)](https://lit-ui-router.dev/packages/lit-ui-router-mobx)
[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/graph/badge.svg?component=lit-ui-router-mobx)](https://app.codecov.io/gh/simshanith/lit-ui-router?components%5B0%5D=lit-ui-router-mobx)

[MobX](https://mobx.js.org) bindings for [lit-ui-router](https://lit-ui-router.dev): an observable router store, from [`ui-router-mobx`](https://lit-ui-router.dev/packages/ui-router-mobx), and reaction-based Lit ReactiveControllers.

A thin wrapper on top of `lit-ui-router` — it registers no custom elements and adds no routing behavior. It mirrors the router's state into MobX observables and gives components a declarative, lifecycle-safe way to observe them (and any other MobX state) with automatic `requestUpdate()` — no manual refresh plumbing.

## Features

- **`RouterStore`** — an observable mirror of the current state, params, and transition, plus the pending and last failed transitions; one store (and one set of transition hooks) per router via `RouterStore.for(router)`
- **`RouterReactionController`** — observes the store of the router its nearest provider supplies, requested automatically over the `context-request` protocol; no prop drilling and no store wiring in router configuration
- **`ReactionController`** — the generic primitive: runs a MobX `reaction` over an explicit selector while the host is connected; works with any MobX observables, not just the router
- **Lifecycle-safe** — reactions are created in `hostConnected` and disposed in `hostDisconnected`; they fire immediately on (re)connect so components that re-enter the DOM (e.g. sticky states) never render stale values

## Installation

```bash
npm install lit-ui-router-mobx ui-router-mobx mobx
```

`lit-ui-router`, `ui-router-mobx`, `lit`, `mobx`, and `@uirouter/core` are peer dependencies.

### RouterStore without Lit

`RouterStore` lives in [`ui-router-mobx`](https://lit-ui-router.dev/packages/ui-router-mobx),
which imports only `mobx` and `@uirouter/core`. A project without Lit installs that package alone:

```bash
npm install ui-router-mobx mobx
```

`lit-ui-router-mobx` re-exports the same class, so code using either package shares one store per
router.

### MobX 6 and 7

Both majors are supported (`mobx@^6.0.0 || ^7.0.0`) and both are exercised in
CI. The bindings' own API is identical on either. Note that MobX 7 replaced the
namespaced comparers with named exports, so the `equals` option in the examples
below is spelled `compareStructural` on 7 and `comparer.structural` on 6 —
`equals` accepts any `(a, b) => boolean`, so either works.

### Peer ranges

The peers are `lit-ui-router@^1.16.0` and `ui-router-mobx@^0.5.0`. `lit-ui-router` 1.16.0 is the
first release where `<ui-view>` answers the `context-request` protocol as `<ui-router>` does, and
the range excludes 2.x. `RouterReactionController` finds its router through `context-request`
alone, the one discovery protocol `lit-ui-router@2.0` keeps
([#874](https://github.com/simshanith/lit-ui-router/issues/874)).

This package's major is independent of `lit-ui-router`'s. The `lit-ui-router` peer moves to
`^2.0.0` in a 2.x minor of this package once `lit-ui-router` 2.0 ships.

## Quick Start

```typescript check
import { html, LitElement } from 'lit';
import { RouterReactionController } from 'lit-ui-router-mobx';

class AppNav extends LitElement {
  // Re-renders only when the section's visibility actually flips —
  // not on every transition.
  private active = new RouterReactionController(this, (route) => ({
    inbox: route.includes('inbox.**'),
    contacts: route.includes('contacts.**'),
  }));

  render() {
    return html`...${this.active.value.inbox ? 'Inbox is open' : ''}...`;
  }
}
```

No router configuration is required: on `hostConnected` the controller requests the router from the nearest provider — `<ui-router>`, `<ui-view>`, a `ContextProvider` of `routerContext`, or `provideRouter(target, router)` — and rebinds whenever that provider hands it a new one, and `RouterStore.for(router)` lazily attaches the store's single transition hook on first use. [Router discovery](https://lit-ui-router.dev/guides/reactive-components#router-discovery) covers both protocols.

## API

### `RouterStore`

An observable mirror of a router's current state, updated by its router's `onSuccess` and `onStart` hooks. It is `ui-router-mobx`'s `RouterStore`, re-exported.

| Member                      | Description                                                                                                                        |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `RouterStore.for(router)`   | The store for a router — memoized, one per router instance                                                                         |
| `current`                   | The current state (`globals.current`), a structural `RouterStateDeclaration`; `data` is `unknown` unless `RouteTypes` is filled in |
| `params`                    | The current `RouterParams` (`globals.params`), replaced per transition                                                             |
| `transition`                | The most recent successful `Transition`                                                                                            |
| `pending`                   | The newest transition still in flight, `undefined` when none is                                                                    |
| `error`                     | The newest transition's `RejectType.ERROR` rejection, or `undefined`                                                               |
| `includes(stateOrName, p?)` | Observable version of `StateService.includes` (supports globs like `'a.**'`)                                                       |
| `attach(router)`            | Manual attachment, for self-managed store instances — idempotent per router, and returns a detach function                         |

### `RouterReactionController`

A ReactiveController that observes the `RouterStore` of the router the host's nearest provider supplies:

```typescript
new RouterReactionController(host, selector, options?)
```

- `selector: (store: RouterStore<Transition, Rejection>) => T` — the observed expression; the result is exposed as `.value`. `Transition` and `Rejection` are the program's router's: `@uirouter/core`'s, or [the runtime's](#on-ui-router-runtime)
- `options.router` — explicit router instance, skipping context discovery
- `options.onChange` — effect invoked when the selected value changes (and once on every (re)connect); useful for resetting component state from route params
- `options.equals` — MobX comparer (e.g. `compareStructural`) for precise, value-based change detection
- `options.initialValue` — the value `.value` carries before the first reaction run: before `hostConnected`, and while a host has no router context

#### On `ui-router-runtime`

`RouterReactionController` also follows a [`lit-ui-router/runtime`](https://lit-ui-router.dev/packages/ui-router-runtime) router, given directly or found from `<ui-router>`. A runtime app imports `lit-ui-router/runtime/types` once, which types the router for the whole program:

```ts
import 'lit-ui-router/runtime/types';
import { LitElement } from 'lit';
import { UIRouterLit } from 'lit-ui-router/runtime';
import { RouterReactionController } from 'lit-ui-router-mobx';

const router = new UIRouterLit();

class StateName extends LitElement {
  private name = new RouterReactionController(
    this,
    (route) => route.transition?.to().name,
    { router },
  );
}
```

The `router` option and the selector's `transition`, `pending` and `error` then carry the runtime's types, and a core router is a type error: [one router per program](https://lit-ui-router.dev/packages/lit-ui-router#one-router-per-typescript-program). Annotate a selector declared on its own with `RouterStore<Transition, Rejection>`, both imported from `ui-router-runtime`.

The runtime types `data` on a transition's state as `unknown`, so cast it: `(route.transition?.to().data as { title?: string } | undefined)?.title`.

On `lit-ui-router` 1.26 to 1.30, import `lit-ui-router/runtime/tag-map` instead. No import types the router before 1.26. The controller works the same from 1.21, the first release with the runtime entry, but a router you give it needs a cast: `router: router as never`.

Without the import, or before 1.26, the selector is typed for `@uirouter/core`. On a runtime router given with that cast or found from `<ui-router>`, reading a member only core has, such as `transition?.dynamic()`, then compiles and throws.

### `ReactionController`

The generic primitive behind `RouterReactionController` — the same selector/options contract over any MobX observables:

```typescript
import { compareStructural } from 'mobx';
import { ReactionController } from 'lit-ui-router-mobx';

class NavHeader extends LitElement {
  private auth = new ReactionController(
    this,
    () => ({ user: SessionStore.user, loggedIn: SessionStore.loggedIn }),
    { equals: compareStructural },
  );

  render() {
    const { user, loggedIn } = this.auth.value;
    // ...
  }
}
```

## Development and production builds

`dist/development/index.js` is published alongside `dist/index.js` and picked by the `development` export condition, which bundlers resolve automatically in development; production builds get the default. Nothing to configure. `lit-ui-router` ships the same split — see the [Development & Production Builds guide](https://lit-ui-router.dev/guides/development-builds) for the mechanism and the warnings both packages carry.

The development build adds one console warning here: a `RouterReactionController` whose host finds no router provider warns once, naming that host, and observes nothing — `.value` stays at `options.initialValue`, so the host renders once and never again. Wrap the subtree in `<ui-router>`, or pass `options.router` for a host outside the router's DOM. Production builds drop the warning and its message text, and lit's own production build silences it as well.

## Why selectors instead of render auto-tracking?

Mixins like [`MobxLitElement`](https://github.com/adobe/lit-mobx) auto-track every observable read in `render()`. The controllers here are the composition-friendly alternative:

- No base class required — controllers attach to any `LitElement` (or any `ReactiveControllerHost`)
- Dependencies are explicit: the selector names exactly which observables drive the host
- `equals: compareStructural` avoids re-renders when a recomputed value is structurally unchanged
- The reaction lifecycle is bound to the host's connection lifecycle automatically

## Links

- [Docs - MobX Bindings](https://lit-ui-router.dev/packages/lit-ui-router-mobx)
- [Docs - Reactive Components guide](https://lit-ui-router.dev/guides/reactive-components)
- [lit-ui-router](https://lit-ui-router.dev)
- [ui-router-mobx](https://lit-ui-router.dev/packages/ui-router-mobx)
- [MobX — reactions](https://mobx.js.org/reactions.html)
- [Lit — Reactive Controllers](https://lit.dev/docs/composition/controllers/)
- [@uirouter/core — TransitionService hooks](https://ui-router.github.io/core/docs/latest/classes/_transition_transitionservice_.transitionservice.html)
