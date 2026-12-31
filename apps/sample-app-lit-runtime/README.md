# UI-Router Lit sample app — runtime variant

The [vanilla sample app](../sample-app-lit-vanilla/) on
[`ui-router-runtime`](../../packages/ui-router-runtime/README.md) and `lit-ui-router/runtime`, in place of
`@uirouter/core` and the root `lit-ui-router` entry. It is an alpha that covers part of the full app; #2846 tracks
it.

It has no app modules of its own, only the import shim in `src/compat/`. `src/main.ts` registers vanilla's `AppConfig`,
`AuthService`, `App`, `Compose` and `MessageList`, then boots the
shared shell with `sample-app-shared/router.config.runtime.ts` in place of `router.config.ts`.

## How it swaps the router

`vite.config.ts` and `tsconfig.json` map the same two imports, for every importer, the workspace packages' `dist`
included:

| Import           | Resolves to                                                                    |
| ---------------- | ------------------------------------------------------------------------------ |
| `@uirouter/core` | `src/compat/uirouter-core.ts`: `ui-router-runtime/compat`, plus the `dsr` type |
| `lit-ui-router`  | `lit-ui-router/runtime`                                                        |

`src/main.ts` loads `lit-ui-router/runtime/types`, which types `<ui-router>` and `<ui-view>` as the runtime's
elements, and fills in `RouterContextTypes` so `routerContext` carries the runtime's router. `src/app-types.d.ts`
[declares the type of `data`](../../packages/ui-router-runtime/README.md#declare-the-type-of-data), so a
misspelt field fails this app's typecheck. The shared modules still cast what they read: in the apps on
`@uirouter/core` it is `any`. The build's two
`@uirouter/*` packages are `@uirouter/dsr` and `@uirouter/sticky-states`, which import core's names from the shim; it
holds no `@uirouter/core` module.

## What the alpha covers

All three location plugins, url rules, resolves and `onInvalid`, the `urlPattern()` permalink through
`customUrlMatchersPlugin` and `urlPatternPlugin`, login with the auth redirect, the contacts, mymessages and prefs
modules, each loaded on its first visit through `lazyLoadPlugin`, deep links, the 404 page, Back, route focus and
titles, the devtools and otel, and trace behind the `enable-trace` flag, through `tracePlugin` from
`ui-router-runtime/trace`. Deep state redirect (DSR) and sticky states are the upstream `@uirouter/dsr` and
`@uirouter/sticky-states` plugins, unchanged, so leaving `mymessages` or `contacts` keeps it alive.

It leaves out the visualizer, a `@uirouter/core` plugin.

For `tsc` alone, `ui-router-registry` maps to `src/compat/ui-router-registry.d.ts`: the root with `TypedStateService`
from `ui-router-registry/runtime`, so vanilla's `App.ts` gets the runtime's `StateService` typed without a cast.

## Running it

`turbo dev` serves it on `:5177`, at `/app-runtime/`. No docs mount serves it yet. Its e2e suite, `runtime`, serves the
build with `vite preview` and runs the app specs on each location plugin; see the
[e2e README](../sample-app-lit-e2e/README.md#the-runtime-suite).
