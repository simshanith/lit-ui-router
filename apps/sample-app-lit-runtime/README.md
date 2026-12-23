# UI-Router Lit sample app — runtime variant

The [vanilla sample app](../sample-app-lit-vanilla/) on
[`ui-router-runtime`](../../packages/ui-router-runtime/README.md) and `lit-ui-router/runtime`, in place of
`@uirouter/core` and the root `lit-ui-router` entry. It is an alpha that covers part of the full app; #2846 tracks
it, and the issues named below grow it.

It has no app modules of its own, only the import shims in `src/compat/`. `src/main.ts` registers vanilla's `AppConfig`,
`AuthService`, `App`, `Compose` and `MessageList`, then boots the
shared shell with `sample-app-shared/router.config.runtime.ts` in place of `router.config.ts`.

## How it swaps the router

`vite.config.ts` and `tsconfig.json` map the same two imports, for every importer, the workspace packages' `dist`
included:

| Import           | Resolves to                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| `@uirouter/core` | `src/compat/uirouter-core.ts`: `ui-router-runtime/compat`, plus the `dsr` and `sticky` types   |
| `lit-ui-router`  | `src/compat/lit-ui-router.ts`: `lit-ui-router/runtime`, plus resolves-typed view types (#2841) |

`tsconfig.json` also types `lit-ui-router/context` from `src/compat/context.d.ts`, so `routerContext` carries the
runtime's `UIRouterLit` (#2842). Vite serves the real module there: the runtime's `<ui-router>` answers the same
context key. The build holds no `@uirouter/*` module.

## What the alpha covers

All three location plugins, url rules, resolves and `onInvalid`, login with the auth redirect, the contacts,
mymessages and prefs modules, deep links, the 404 page, Back, route focus and titles, the devtools and otel, and trace
behind the `enable-trace` flag, through `tracePlugin` from `ui-router-runtime/trace`.

It leaves out, each with what brings it back:

- **Lazy loading.** The app doesn't install `lazyLoadPlugin` yet, so `router.config.runtime.ts` loads all three modules
  at boot, each still in its own chunk.
- **The `urlPattern()` permalink.** The runtime takes only string urls, so `messagePermalink` gets a plain
  `/messages/:messageId` url (#2844).
- **Sticky states and DSR.** Both are `@uirouter/core` plugins. A plain `redirectTo` stands in for the `mymessages`
  default, and the shared states' `sticky` and `dsr` properties type-check but do nothing.
- **The visualizer,** a `@uirouter/core` plugin.

`ui-router-registry`'s `TypedStateService` doesn't accept the runtime's `StateService` yet, so vanilla's `App.ts` casts
it (#2843).

## Running it

`turbo dev` serves it on `:5177`, at `/app-runtime/`. No docs mount serves it yet. Its e2e suite, `runtime`, serves the
build with `vite preview` and runs the app specs on each location plugin; see the
[e2e README](../sample-app-lit-e2e/README.md#the-runtime-suite).
