# ui-router-signals

[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/graph/badge.svg?component=ui-router-signals)](https://app.codecov.io/gh/simshanith/lit-ui-router?components%5B0%5D=ui-router-signals)

[TC39 Signals](https://github.com/tc39/proposal-signals) for [UI-Router](https://ui-router.github.io): a framework-agnostic signal mirror of the router's current state, through [`signal-polyfill`](https://github.com/proposal-signals/signal-polyfill).

The design is tracked in [#1157](https://github.com/simshanith/lit-ui-router/issues/1157). [`lit-ui-router-signals`](../lit-ui-router-signals/) builds Lit controllers on it.

## Installation

```bash
npm install ui-router-signals signal-polyfill
```

On `@uirouter/core`, list it in your own dependencies.

## Features

- **`RouterSignals`**: one `RouteSnapshot` per successful transition, in a `Signal.State`. `route`, `current`, `params` and `transition` are read-only `Signal.Computed`s over it, and the tracked `includes()` answers for that settled snapshot, not the live router. `pending` and `error` sit beside the snapshot, fed by one `onStart` hook: `pending` is the newest transition still in flight, set on start and cleared when that transition settles, however it settles, unless a newer one has started; `error` is that transition's `RejectType.ERROR` rejection, cleared when the next transition starts. One instance (and its transition hooks) per router via `RouterSignals.for(router)`.
- **`RouteTypes`**: an empty interface an app or a registry fills in by module augmentation. Its `snapshot` member types `route`, so a snapshot whose `includes(name)` is a type predicate narrows `current` and `params`. Empty, `route` holds a `RouteSnapshot`.
- **Router types**: the router types are structural, so `@uirouter/core`'s `UIRouter`, `UIRouterLit` and the headless `UIRouter` from `ui-router-runtime` all fit without casts. `RouterSignals.for(router)` infers the router's own `Transition` and `Rejection` for `transition`, `pending` and `error`. A bare `RouterSignals` annotation, or a `new RouterSignals()`, types them as the structural `RouterTransition` and `RouterRejection`; write `RouterSignals<Transition, Rejection>` to keep `@uirouter/core`'s. `current` is a `RouterStateDeclaration` (its `data` is `unknown` unless the app declares its type in the global `UIRouterAppTypes` interface) on every instance.
- **`watchSelection`**: watches a selector through a `Signal.Computed` and hands each new value to a callback, once synchronously and then in a microtask after any source changes. A watcher's notify callback may not read signals, so it schedules the read; several synchronous sets deliver one change.

## Loading and error state

```ts
import { RouterSignals, watchSelection } from 'ui-router-signals';

const signals = RouterSignals.for(router);

const stop = watchSelection(
  () =>
    signals.pending.get() ? 'loading' : signals.error.get() ? 'error' : 'idle',
  undefined,
  (status) => (document.body.dataset.routeStatus = status),
);
```

## Dependencies

Its peers are `signal-polyfill` and `@uirouter/core`, the second an optional one: nothing in the package imports it, in its JS or its types, so an app on `ui-router-runtime` alone installs no core. `lit` and `lit-ui-router` are not peers. The `bundleProbe` claim in `package.json` holds the entry free of all three. Every signal consumer in a bundle needs the same copy of `signal-polyfill`; two copies keep two separate signal graphs.
