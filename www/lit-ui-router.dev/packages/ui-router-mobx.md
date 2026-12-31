---
title: ui-router-mobx
description: A framework-agnostic MobX observable store of the router's current state with ui-router-mobx
type: package
---

# ui-router-mobx

<p class="badges">
<a href="https://npmx.dev/package/ui-router-mobx" target="_blank" class="badge"><img alt="NPM Version" src="https://img.shields.io/npm/v/ui-router-mobx" /></a>
<a href="https://lit-ui-router.dev/gh/releases/ui-router-mobx/latest" target="_blank" class="badge"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-mobx@*&color=blue" /></a>
</p>

[`ui-router-mobx`](https://npmx.dev/package/ui-router-mobx) provides
[MobX](https://mobx.js.org) bindings for a UI-Router router: an observable
store of its current state. At runtime it imports only `mobx`, so any MobX
reaction can follow route state without Lit. Its router types are structural,
so `@uirouter/core`'s `UIRouter`, `UIRouterLit` and the headless `UIRouter`
from `ui-router-runtime` all fit without casts.
[`lit-ui-router-mobx`](/packages/lit-ui-router-mobx) builds its Lit
controllers on it and re-exports `RouterStore`. See
[Staying on UI-Router](/guides/staying-on-ui-router) for using the
framework-agnostic packages on another UI-Router adapter without Lit.

## Installation

```bash
npm install ui-router-mobx mobx
```

On `@uirouter/core`, list it in your own dependencies.

Its peers are `mobx` and `@uirouter/core`, the second an optional one: nothing
in the package imports it, in its JS or its types, so an app on
[`ui-router-runtime`](/packages/ui-router-runtime) alone installs no core. Both
MobX majors are supported (`mobx@^6.0.0 || ^7.0.0`), and the store's API is the
same on either.

## RouterStore

[`RouterStore.for(router)`](/reference/ui-router-mobx/classes/RouterStore#for)
returns the router's observable store. The first call for a router creates its
one store and registers its transition hooks: `onSuccess` updates the settled
fields, and `onStart` feeds `pending` and `error`. Later calls return the same store. The
store and the hooks live as long as the router.

Any MobX `reaction`, `autorun` or `computed` that reads the store re-runs when
the values it reads change:

```ts
import { reaction } from 'mobx';
import { RouterStore } from 'ui-router-mobx';

const store = RouterStore.for(router);

const dispose = reaction(
  () => store.includes('admin.**'),
  (inAdmin) => console.log(inAdmin ? 'entered admin' : 'left admin'),
);
```

| Member                           | Value                                                                |
| -------------------------------- | -------------------------------------------------------------------- |
| `current`                        | the current state declaration                                        |
| `params`                         | the current parameter values, a fresh object per transition          |
| `transition`                     | the most recent successful transition                                |
| `pending`                        | the newest transition still in flight, `undefined` when none is      |
| `error`                          | the newest transition's `RejectType.ERROR` rejection, or `undefined` |
| `includes(stateOrName, params?)` | an observable `StateService.includes`, globs like `'a.**'` included  |

Each field is replaced per transition, never mutated, so a reaction compares
them by reference.

`pending` is set when a transition starts. The transition's promise clears it
when that transition settles, whether it succeeds, errors or is aborted. A
superseded transition never clears its successor, and a transition already
running on first use counts as pending. `transition` still means the most
recent successful one.

`error` holds the newest transition's failure as the router's rejection. Only a
`RejectType.ERROR` rejection, such as a resolve that throws, sets it;
superseded, redirected, aborted and ignored transitions leave it `undefined`.
The next transition clears it as it starts, so a retry clears the error as it
begins, and a superseded transition that fails late never sets it.

One MobX action writes `pending` and `error` together, so a reaction sees a
failure as one change and `enforceActions` sees no unguarded writes.

```ts
const dispose = reaction(
  () => (store.pending ? 'loading' : store.error ? 'error' : 'idle'),
  (status) => (document.body.dataset.routeStatus = status),
);
```

To manage a store yourself, call
[`attach(router)`](/reference/ui-router-mobx/classes/RouterStore#attach) on a
`new RouterStore()`. It returns the hooks' deregistration function, and it
throws if the store already mirrors a different router.

## Router types

`RouterStore.for(router)` infers the router's own transition and rejection
types, so on a `@uirouter/core` router `transition` and `pending` are core's
`Transition` and `error` is core's `Rejection`. A bare `RouterStore`
annotation, or a `new RouterStore()`, types those three fields as the
structural `RouterTransition` and `RouterRejection`. Pass core's types to keep
their members:

```ts
import type { Rejection, Transition } from '@uirouter/core';
import { RouterStore } from 'ui-router-mobx';

const store = new RouterStore<Transition, Rejection>();
```

`current` is the structural `RouterStateDeclaration` on every store, with
`data` typed `unknown` until [`RouteTypes`](#typed-stores) is filled in or the
app declares its type in the global `UIRouterAppTypes` interface. Cast `current`
to reach a member of core's `StateDeclaration`:
`(store.current as StateDeclaration | undefined)?.url`.

## Typed stores

[`RouteTypes`](/reference/ui-router-mobx/interfaces/RouteTypes) is empty, and the
store's `current` is a `RouterStateDeclaration`, its `params` are
`RouterParams`, and `includes` takes any `RouterStateOrName`. Filling it in by module augmentation
types the store:

- `snapshot`: a route snapshot type. Its `current` and `params` type the
  store's fields, and its `includes` parameter types the targets
  `includes` takes, such as globs and state objects.
- `snapshots`: keyed by state name, the snapshot narrowed to that state's
  subtree. `includes(name)` with one of its names is a type predicate that
  narrows the store's `current` and `params`.

```ts
declare module 'ui-router-mobx' {
  interface RouteTypes {
    snapshot: AppRouteSnapshot;
    snapshots: { 'contacts.contact': ContactSnapshot };
  }
}
```

## Releases

<ReleaseDiffPicker name="ui-router-mobx" />

## Further reading

- [API reference](/reference/ui-router-mobx/)
- [Releases](/releases/ui-router-mobx/){target="_self"} — every version, newest first, with its release notes
- [lit-ui-router-mobx](/packages/lit-ui-router-mobx)
- [MobX — reactions](https://mobx.js.org/reactions.html)
- [Altitude Atlas](https://atlas.lit-ui-router.dev/bricks/?focus=ui-router-mobx) — package size and dependency map
