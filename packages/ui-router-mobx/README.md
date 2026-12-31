# ui-router-mobx

[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/graph/badge.svg?component=ui-router-mobx)](https://app.codecov.io/gh/simshanith/lit-ui-router?components%5B0%5D=ui-router-mobx)

[MobX](https://mobx.js.org) bindings for [UI-Router](https://ui-router.github.io): a framework-agnostic observable store of the router's current state. At runtime it imports only `mobx`. Its router types are structural, so `@uirouter/core`'s `UIRouter`, `UIRouterLit` and the headless `UIRouter` from `ui-router-runtime` all fit without casts.

[`lit-ui-router-mobx`](../lit-ui-router-mobx/) builds Lit controllers on it and re-exports `RouterStore`.

## Installation

```bash
npm install ui-router-mobx mobx
```

On `@uirouter/core`, list it in your own dependencies.

## Features

- **`RouterStore.for(router)`**: the observable store for a router. There is one store, and one `onSuccess` and one `onStart` hook, per router, attached lazily on first use.
- **`current`, `params` and `transition`**: the current state declaration, a fresh plain copy of the params, and the most recent successful transition. Each is replaced per transition, never mutated, so reactions compare them by reference.
- **`pending`** and **`error`**: the newest transition still in flight, and that transition's `RejectType.ERROR` rejection; `undefined` otherwise. `pending` is set on start and cleared when that transition settles, however it settles, unless a newer one has started; `error` is cleared when the next transition starts. One MobX action writes both.
- **`includes(stateOrName, params?)`**: an observable `StateService.includes`, glob patterns such as `'admin.**'` included.
- **`RouteTypes`**: an empty interface an app or a registry fills in by module augmentation. Its `snapshot` member types `current`, `params` and the targets `includes` takes, and its `snapshots` member, keyed by state name, lets `includes(name)` narrow `current` and `params` to that state's subtree. Empty, the store's types are the structural `RouterStateDeclaration` (its `data` is `unknown` unless the app declares its type in the global `UIRouterAppTypes` interface), `RouterParams` and `RouterStateOrName`.
- **Router types**: `RouterStore.for(router)` infers the router's own `Transition` and `Rejection` for `transition`, `pending` and `error`. A bare `RouterStore` annotation, or a `new RouterStore()`, types them as the structural `RouterTransition` and `RouterRejection`; write `RouterStore<Transition, Rejection>` (or `new RouterStore<Transition, Rejection>()`) to keep `@uirouter/core`'s. `current` is a `RouterStateDeclaration` on every store; cast it to reach core's members: `(store.current as StateDeclaration | undefined)?.url`.
- **`attach(router)`**: for managing a `new RouterStore()` yourself. It returns the hooks' deregistration function and throws if the store already mirrors a different router.

## Usage

Any MobX `reaction`, `autorun` or `computed` that reads the store re-runs when the values it reads change, with no transition hooks of its own:

```typescript
import { reaction } from 'mobx';
import { RouterStore } from 'ui-router-mobx';

const store = RouterStore.for(router);

const dispose = reaction(
  () => store.includes('admin.**'),
  (inAdmin) => console.log(inAdmin ? 'entered admin' : 'left admin'),
);
```

### Loading and error state

```ts
const dispose = reaction(
  () => (store.pending ? 'loading' : store.error ? 'error' : 'idle'),
  (status) => (document.body.dataset.routeStatus = status),
);
```

### MobX 6 and 7

Both majors are supported (`mobx@^6.0.0 || ^7.0.0`) and both are exercised in CI. The store's own API is identical on either.

## Dependencies

Its peers are `mobx` and `@uirouter/core`, the second an optional one: nothing in the package imports it, in its JS or its types, so an app on `ui-router-runtime` alone installs no core. `lit` and `lit-ui-router` are not peers. The `bundleProbe` claim in `package.json` holds the entry free of all three.
