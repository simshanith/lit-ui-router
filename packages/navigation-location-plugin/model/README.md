# interceptTraverse model

A TLA+ model of `NavigationLocationService._interceptTraverse` in [`../src/index.ts`](../src/index.ts), checked with [everystate](https://www.npmjs.com/package/everystate).

The promise under check, from the `interceptTraverse` option's docs: the handler receives the router transition the traversal started, or the last of its redirects, and runs once that transition has settled. The model adds that the handler runs at most once and the `onCreate` watcher is gone afterwards.

```sh
pnpm run test:model
```

The run is not part of `test`, so no turbo task or CI job runs it.

## Actions

| Action                           | Code                                                                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `Navigate`                       | `_intercept` → `_interceptTraverse`: registers the `onCreate` watcher                                                        |
| `AppGo`, `WindowSync`            | app `$state.go()`, or an unrelated `urlService.sync()` such as `lazyLoadHook`'s, between `navigate` and `currententrychange` |
| `EntryChange`                    | `_onCurrentEntryChange` → `_listener` → `urlService.sync()`: creates the traversal's transition                              |
| `HandlerStart`, `HandlerRerun`   | the intercept `handler`, and Firefox calling it again (#1192); `settled ??=` memoizes                                        |
| `LoopStep`, `RerunLoopStep`      | one turn of the `settle()` loop; its last turn also runs `stopWatching()` and the option's `handler`                         |
| `AbortTraversal`, `AbortCleanup` | a newer navigation aborts `event.signal`; `aborted.then(stopWatching)`                                                       |
| `Redirect`, `RedirectCreate`     | `@uirouter/core`: `StateService.transitionTo`'s rejection handler calls `Transition.redirect()`                              |
| `Succeed`, `Supersede`           | `@uirouter/core`: `Transition.run()` resolves, or rejects as superseded                                                      |

Chain A runs when Back is pressed, chain B is the traversal's, chain C is an app `$state.go()` and chain D an unrelated URL sync. A and B redirect up to twice.

## Configurations

| Config                  | Result                           | Covers                                                                                                                            |
| ----------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `InterceptTraverse.cfg` | ok                               | the traversal redirects, aborts, and Firefox reruns the handler                                                                   |
| `InFlightRedirect.cfg`  | `HandlerGetsTraversal` violated  | chain A redirects between `navigate` and `currententrychange`; the watcher adopts it and ignores chain B                          |
| `AppGoInWindow.cfg`     | `HandlerGetsTraversal` violated  | the same with an app `$state.go()`                                                                                                |
| `AdoptUrlSource.cfg`    | `HandlerGetsTraversal` violated  | candidate fix: adopt first only `options().source === 'url'`; misses `otherwise`/`when` rules, still adopts `lazyLoadHook`'s sync |
| `AdoptInListener.cfg`   | ok                               | candidate fix: adopt first only a transition created inside `_listener`, with every hazard above on                               |
| `NonAtomicRedirect.cfg` | `HandlerAfterSettle` violated    | mutation: the redirect is created after the plugin observes the rejection                                                         |
| `UnmemoizedRerun.cfg`   | `HandlerRunsAtMostOnce` violated | mutation: drop `settled ??=`                                                                                                      |

`AtomicRedirect = TRUE` rests on core registering `StateService`'s rejection handler on `transition.promise` before the plugin's `.catch`, so the redirect's `onCreate` runs microtasks before the `settle()` loop resumes. It holds while `services.$q` is a native `Promise`.

The window between `navigate` and `currententrychange` is a task boundary in the HTML standard: `navigate` fires from the traversal's unload check, and `currententrychange` from a later task that updates the document for the history step.

Not modelled:

- `option(event)` or `event.intercept()` throwing after the watcher is registered.
- A URL sync that starts no transition (no match, a rewrite, or the URL already current).
- Chain A outliving chain B: `Superseded` makes A lose as soon as B exists, though core only checks during the RUN phase.
- Several routers on one page.

Last confirmed against `src/index.ts` at e9f3caec9.
