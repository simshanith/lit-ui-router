# location-rollback-probe

Private probe. When a guard aborts a URL-sourced transition, `@uirouter/core`
6.1.2 puts the last good URL back by **replacing** the current history entry
(`UrlRouter.update()`, called from `StateService.transitionTo`'s rejection
handler). A rejected back turns history `[A, B]` into `[B, B]`, and a rejected
push leaves a duplicate `[A, A]`. This workspace compares three ways to fix
that here without waiting on upstream.

| Route          | Where                                                                                                                                           | Spec file                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Wrapper        | [`src/location-rollback.ts`](src/location-rollback.ts)                                                                                          | `push-state-wrapped.spec.ts`, `navigation-wrapped.spec.ts`, `memory.spec.ts`, `app-state.spec.ts` |
| Core patch     | [`@tools/uirouter-core-patched`](../../tools/uirouter-core-patched/rollback.patch) + [`src/rollback-push-state.ts`](src/rollback-push-state.ts) | `patched-core.spec.ts`                                                                            |
| Baseline (bug) | unwrapped `pushStateLocationPlugin` and `navigationLocationPlugin`                                                                              | `push-state.spec.ts`, `navigation.spec.ts` (`it.fails`)                                           |

Every spec runs in Chromium, Firefox and WebKit through vitest browser mode.
`test` runs Chromium; `test:engines` runs Firefox and WebKit. Each variant has
its own spec file so one iframe stays under the 50-entry session history cap.

## The patched core copy

`@tools/uirouter-core-patched` builds a second `@uirouter/core` beside the
stock one. Its build copies the installed 6.1.2 `lib-esm` (JS and `.d.ts`)
into `dist/`, which the package's own `exports` points at, and applies
[`rollback.patch`](../../tools/uirouter-core-patched/rollback.patch) with
`git apply`, failing on any other core version or any hunk that doesn't apply.
The patch adds an optional `LocationServices.rollback(url, transition)`, which
`UrlRouter.update(read, rejected)` calls when `transitionTo` aborts a
transition, instead of replacing the current entry.

Only `src/rollback-push-state.ts` and the patched variant's router in
`src/specs/harness.ts` import the copy. Every other spec runs on stock core,
and no router mixes classes from both, since `instanceof` differs between
them. `patched-core.spec.ts` checks that both copies load in the same run.

## How the wrapper finds the rollback

`locationRollbackPlugin` installs after the location plugin and wraps three
things on the router instance:

- `urlRouter.update(true)`, which the `updateUrl` success hook calls, records
  the committed entry: an index stamped in `history.state`, or a Navigation API
  entry key.
- `urlRouter.update()` with no argument is core's rollback. The wrapper acts
  only when the last `onError` transition was `ABORTED` and its original
  transition's `source` was `'url'`. It then traverses to the committed entry
  instead of replacing. An `IGNORED` sync keeps core's replace, which
  canonicalises an equivalent URL.
- `urlService.sync` swallows the sync the traversal's landing fires, since the
  router already holds that state.

It picks a tracker from the location service: the Navigation API for
`ui-router-navigation-location-plugin`, `history.state` indexes for
`PushStateLocationService`, and nothing (core's behaviour) for memory, hash or
anything else.

## Edge cases

- **Rejected push.** The traversal goes back one entry, so the rejected URL stays
  as a forward entry. Only cancelling before commit (#2505's `precommit`) avoids
  that entry entirely.
- **Redirect into a rejection.** Detection reads the original transition's
  source, so a URL sync redirected into a rejected state still rolls back.
- **Rollback overtaken by a new navigation.** The History API can't cancel a
  queued traversal: Chromium and WebKit still land it after the new push. The
  wrapper bounces an overtaken landing back to the newer entry. Without that,
  core ignores the landing sync as `SameAsCurrent` while the new transition is
  pending, and router and URL disagree.
- **Hash-only change.** A fragment navigation pushes an unstamped entry. The
  wrapper stamps it on `popstate` as the next index. An app that writes
  `history.replaceState(null)` on an entry erases its stamp, and that entry is
  then misread as new.
- **Initial entry.** The entry current at install is stamped index 0. Before the
  first successful transition nothing is committed, so core's no-op stands.
- **App state.** The index lives under `__uiRouterRollbackIndex`, beside app
  keys. Replaces keep the entry's existing app state, which core drops (#2377).
  Non-object state is left alone, and that entry gets no stamp.
- **Pushes the router didn't write.** `history.pushState` called directly by the
  app carries no stamp. A rollback from such an entry falls back to core's
  replace.
