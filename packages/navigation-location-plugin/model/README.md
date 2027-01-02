# interceptTraverse model

A TLA+ model of `NavigationLocationService._interceptTraverse` in [`../src/index.ts`](../src/index.ts), checked with [everystate](https://www.npmjs.com/package/everystate).

The promise under check, from the `interceptTraverse` option's docs: the handler receives the router transition the traversal started, or the last of its redirects, and runs once that transition has settled. The model adds that the handler runs at most once and that the `onCreate` watcher, once registered, is always deregistered.

```sh
pnpm run test:model
```

The run is not part of `test`. It is its own turbo task in the `ci:pull_request` graph, so a model that stops giving its expected result fails the PR.

## Actions

| Action                           | Code                                                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `Navigate`                       | `_intercept` → `_interceptTraverse`: registers the `onCreate` watcher                                                      |
| `AppGo`, `WindowSync`            | app `$state.go()`, or the app's own `urlService.sync()` matching a state rule, between `navigate` and `currententrychange` |
| `EntryChange`                    | `_onCurrentEntryChange` → `_listener` → `urlService.sync()`: creates the traversal's transition                            |
| `HandlerStart`, `HandlerRerun`   | the intercept `handler`, and Firefox calling it again (#1192); `settled ??=` memoizes                                      |
| `LoopStep`, `RerunLoopStep`      | one turn of the `settle()` loop; its last turn also runs `stopWatching()` and the option's `handler`                       |
| `AbortTraversal`, `AbortCleanup` | a newer navigation aborts `event.signal`; the abort listener runs `stopWatching`                                           |
| `Redirect`, `RedirectCreate`     | `@uirouter/core`: `StateService.transitionTo`'s rejection handler calls `Transition.redirect()`                            |
| `Succeed`, `Supersede`           | `@uirouter/core`: `Transition.run()` resolves, or rejects as superseded                                                    |

Chain A runs when Back is pressed, chain B is the traversal's, chain C is an app `$state.go()` and chain D an app `urlService.sync()` that matches a state rule (`source: 'url'`). `lazyLoadHook` cannot start chain D: when a state rule matches it redirects the lazy transition, and it only calls `sync()` when none does. A and B redirect up to twice.

## Configurations

| Config                   | Result                           | Covers                                                                                                                                 |
| ------------------------ | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `InterceptTraverse.cfg`  | ok                               | the traversal redirects, aborts, and Firefox reruns the handler                                                                        |
| `InFlightRedirect.cfg`   | ok                               | chain A redirects between `navigate` and `currententrychange`; the watcher does not adopt it                                           |
| `AppGoInWindow.cfg`      | ok                               | the same with an app `$state.go()`                                                                                                     |
| `AdoptInListener.cfg`    | ok                               | every hazard above at once, with the code's adoption: a first transition only from inside `_listener`                                  |
| `AdoptFirstCreated.cfg`  | `HandlerGetsTraversal` violated  | mutation: adopt the first transition created after `navigate` (#2491)                                                                  |
| `AdoptUrlSourceSync.cfg` | `HandlerGetsTraversal` violated  | rejected fix: adopt first only `options().source === 'url'`; adopts an app `urlService.sync()` that matches a state rule in the window |
| `AdoptUrlSourceRule.cfg` | `HandlerGetsTraversal` violated  | the same rejected fix; misses a traversal that lands on an `otherwise`/`when` rule, so nothing is adopted                              |
| `NonAtomicRedirect.cfg`  | `HandlerAfterSettle` violated    | mutation: the redirect is created after the plugin observes the rejection                                                              |
| `UnmemoizedRerun.cfg`    | `HandlerRunsAtMostOnce` violated | mutation: drop `settled ??=`                                                                                                           |

`AdoptMode = "listener"` is the code: `_onCurrentEntryChange` sets `_inEntryChangeListener` around `_listener`, and the watcher adopts a first transition only while it is set.

Every config checks the invariants `TypeOK`, `HandlerGetsTraversal`, `HandlerAfterSettle` and `HandlerRunsAtMostOnce`, and the property `WatcherAlwaysCleaned` under weak fairness on the steps the browser and core always take (`Redirect`, `HandlerRerun` and `AbortTraversal` stay optional). Mutations seen to fail on every passing config: `AbortCleanup` leaving `watching` set fails `WatcherAlwaysCleaned`, and `LoopStep` handing over `B1` after a redirect fails `HandlerGetsTraversal`.

`AtomicRedirect = TRUE` rests on core registering `StateService`'s rejection handler on `transition.promise` before the plugin's `.catch`, so the redirect's `onCreate` runs microtasks before the `settle()` loop resumes. It holds while `services.$q` is a native `Promise`.

The window between `navigate` and `currententrychange` admits synchronous work and microtasks only: in Chrome, Firefox and WebKit a timer or animation frame queued from a `navigate` listener runs after `currententrychange`. Both hazards fit in it, and `src/specs/intercept-traverse.spec.ts` reproduces them against real traversals.

Not modelled:

- `option(event)` or `event.intercept()` throwing: the code calls `option(event)` before it registers the watcher, and deregisters it when `event.intercept()` throws. The stubbed spec covers both.
- A URL sync that starts no transition (no match, or the URL already current). Nothing is adopted after the listener returns, so the handler gets `undefined`; the stubbed spec covers it. A rewrite rule's replace navigation aborts the traversal instead, and the handler is skipped (#2336).
- Another traversal's `currententrychange`: the code sets `_inEntryChangeListener` on every `traverse` entry change, the model only on the traversal's own. The abort listener removes the watcher before a newer traversal's `currententrychange` can reach it.
- A transition created in a microtask after the URL sync returns, such as one from a URL rule that starts it asynchronously or from `onInvalid`, which core always defers. It is not adopted.
- Microtask timing between `currententrychange` and the intercept handler: WebKit runs microtasks there, Chromium and Firefox do not.
- Chain A outliving chain B: `Superseded` makes A lose as soon as B exists, though core only checks during the RUN phase.
- Several routers on one page.
- A transition promise that never settles on a traversal that is never aborted. `WatcherAlwaysCleaned` rests on fairness for `Succeed` and `Supersede`; without it the watcher stays registered.
- An app `urlService.onChange` callback that starts a transition. `_listener` runs every such callback, so the code adopts its transition when the router's own sync starts none, or when the callback was registered before `urlService.listen()` and so runs first.
- An app `onCreate` hook that starts another transition synchronously. It runs before the watcher, which was registered later, so the code adopts the nested transition.
- A later `onCreate` hook that throws after the watcher adopted the transition. Core never runs that transition, so its promise never settles.
- A nested `currententrychange` dispatched from inside a listener. The code restores `_inEntryChangeListener` afterwards; the stubbed spec covers it.

Last confirmed against `src/index.ts` as changed by #2495.
