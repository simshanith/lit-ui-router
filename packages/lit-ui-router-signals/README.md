# lit-ui-router-signals

[TC39 Signals](https://github.com/tc39/proposal-signals) bindings for [lit-ui-router](https://lit-ui-router.dev): watcher-based Lit ReactiveControllers over the framework-agnostic [`ui-router-signals`](../ui-router-signals/).

The design is tracked in [#1157](https://github.com/simshanith/lit-ui-router/issues/1157). [`apps/sample-app-lit-signals`](../../apps/sample-app-lit-signals/) uses it.

It registers no custom elements and adds no routing behavior. It takes the companion-adapter shape of [`lit-ui-router-mobx`](../lit-ui-router-mobx/) and [`lit-ui-router-effect`](../lit-ui-router-effect/) onto the proposal's API, through [`signal-polyfill`](https://github.com/proposal-signals/signal-polyfill):

| Signals                               | MobX                             | Effect                          |
| ------------------------------------- | -------------------------------- | ------------------------------- |
| `RouterSignals` (`ui-router-signals`) | `RouterStore` (`ui-router-mobx`) | `routeRef` (`ui-router-effect`) |
| `SignalController`                    | `ReactionController`             | `RefController`                 |
| `RouterSignalController`              | `RouterReactionController`       | `RouterRefController`           |

## Installation

```bash
npm install lit-ui-router-signals ui-router-signals signal-polyfill
```

## Features

- **`RouterSignalController`**: watches the `RouterSignals` of a router given explicitly (or by a thunk resolved on each connect), scoped by `withRouterSync` for a server render, or supplied by the nearest provider over `context-request`. An explicit or scoped router is read at construction, so a host rendered on the server sees the same `.value` a browser would. `setRouter()` hands it a router later. Its selector receives `RouterSignals<Transition, Rejection>`, with the `Transition` and `Rejection` of the program's router: `@uirouter/core`'s, or [the runtime's](#on-ui-router-runtime). Annotate a selector declared on its own with the same two.
- **`SignalController`**: the generic primitive. A `watchSelection` over a selector while the host is connected; `requestUpdate()` only when the selected value changes under `equals`.
- **Lifecycle-safe**: watching starts in `hostConnected` and stops in `hostDisconnected`. The selector runs on every (re)connect, so sticky components never render stale values.

Changes arrive in a microtask after the source `set()`: a watcher's notify callback may not read signals, so it schedules the read.

### On `ui-router-runtime`

`RouterSignalController` also follows a [`lit-ui-router/runtime`](https://lit-ui-router.dev/packages/ui-router-runtime) router, given directly, returned by a function, handed to `setRouter()`, or found from `<ui-router>`. A runtime app imports `lit-ui-router/runtime/types` once, which types the router for the whole program:

```ts
import 'lit-ui-router/runtime/types';
import { LitElement } from 'lit';
import { UIRouterLit } from 'lit-ui-router/runtime';
import { RouterSignalController } from 'lit-ui-router-signals';

const router = new UIRouterLit();

class StateName extends LitElement {
  private name = new RouterSignalController(
    this,
    (signals) => signals.transition.get()?.to().name,
    { router },
  );
}
```

The `router` option, `setRouter()`, and the selector's `transition`, `pending` and `error` then carry the runtime's types, and a core router is a type error: [one router per program](https://lit-ui-router.dev/packages/lit-ui-router#one-router-per-typescript-program). Annotate a selector declared on its own with `RouterSignals<Transition, Rejection>`, both imported from `ui-router-runtime`.

On `lit-ui-router` 1.26 to 1.30, import `lit-ui-router/runtime/tag-map` instead. No import types the router before 1.26. The controller works the same from 1.21, the first release with the runtime entry, but a router you give it needs a cast: `router: router as never`.

Without the import, or before 1.26, the selector is typed for `@uirouter/core`. On a runtime router given with that cast or found from `<ui-router>`, reading a member only core has, such as `transition.get()?.dynamic()`, then compiles and throws.

## `@lit-labs/signals`

`@lit-labs/signals` builds on the same `signal-polyfill`, so a `SignalWatcher` element tracks `RouterSignals` fields read in `render()` with no controller:

```typescript
import { SignalWatcher } from '@lit-labs/signals';
import { RouterSignals } from 'ui-router-signals';

class Crumb extends SignalWatcher(LitElement) {
  render() {
    return html`${RouterSignals.for(router).current.get()?.name}`;
  }
}
```

Both need one copy of `signal-polyfill` in the bundle; two copies keep two separate signal graphs.

## Dependencies

`lit`, `lit-ui-router`, `ui-router-signals` and `@uirouter/core` are peer dependencies. `signal-polyfill` arrives as a peer of `ui-router-signals`.
