# helloworld-runtime

**Experimental.** [`helloworld`](../helloworld) with its router built from the modular runtime: `UIRouterLit` from `lit-ui-router/runtime` on [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime), in place of the root entry's `UIRouterLit` on `@uirouter/core`. Both are 0.x or experimental surfaces that a minor release can change; [#2636](https://github.com/simshanith/lit-ui-router/issues/2636) tracks the runtime and what it still lacks.

The elements, `uiSref` and `uiSrefActive` are the same ones, imported from `lit-ui-router/runtime`. What differs from `helloworld` is the router setup in `src/main.ts`:

- **The router starts headless.** `UIRouterLit` from the runtime entry installs only the views plugin. The app adds `hashNavigationLocationPlugin` for a location and `urlRulesPlugin` so states compile their urls, links get an `href` and the url follows each transition. `router.start()` listens to the location, so Back and Forward work as in `helloworld`.
- **Hash urls on the Navigation API.** `hashNavigationLocationPlugin` from `ui-router-runtime/location/hash-navigation` keeps `helloworld`'s `#/hello` urls but writes them with `navigation.navigate()` and listens to `currententrychange`, where core's `hashLocationPlugin` sets `location.hash` and listens to `hashchange`. The app still needs no server rewrites, and an edit to the hash in the address bar still navigates. Core has no such location; `ui-router-runtime/location/hash` is the runtime's match for core's plugin.
- **A fallback on the History API.** In a browser without the Navigation API, the `fallback` option installs `hashHistoryLocationPlugin`, which writes the same urls with `history.pushState` and `replaceState`.
- **The app imports the runtime's types.** The runtime entry carries no `HTMLElementTagNameMap` entries for `<ui-router>` and `<ui-view>`, because they would clash with the root entry's in a program that loads both. `main.ts` imports `lit-ui-router/runtime/types` once: an empty module that declares them, so template type checkers and `querySelector('ui-router')` see the runtime's elements. It also makes the router that `routerContext` from `lit-ui-router/context` carries the runtime's `UIRouterLit`, which this app doesn't use.
- **No transition trace.** A runtime router has no `router.trace` until it installs `tracePlugin` from `ui-router-runtime/trace`. This app leaves the plugin out, so the `trace.enable('TRANSITION')` line is gone.

`@uirouter/core` stays in `package.json` because `lit-ui-router` declares it as a required peer for the root entry. Nothing in this app imports it, and none of it is in the bundle.

## Bundle size

The built JavaScript of each example's production build, in bytes:

| Example                | Raw     | Gzip   |
| ---------------------- | ------- | ------ |
| **helloworld**         | 143,303 | 42,822 |
| **helloworld-runtime** | 105,026 | 35,235 |
| Difference             | −38,277 | −7,587 |

That is 26.7% less raw and 17.7% less gzipped. Both bundles include `lit` and each app's own code. The runtime app carries both of its location plugins; with `hashHistoryLocationPlugin` alone it is 98,940 bytes, or 33,179 gzipped.

Measured on 2026-12-30 with `lit-ui-router` 1.30.0 in `helloworld` and 1.31.0 in `helloworld-runtime`, `ui-router-runtime` 0.9.0, `@uirouter/core` 6.1.2, `lit` 3.3.3 and each example's locked Vite (8.4.1 and 8.4.4): `npm ci && npm run build` in each example, then `wc -c` and `gzip -9 -c | wc -c` (GNU gzip 1.12) on the one file in `dist/assets/`.

## Running

```bash
npm ci
npm run dev     # dev server
npm run build   # production build into dist/
npm run preview # serves dist/
```
