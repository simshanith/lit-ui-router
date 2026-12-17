# helloworld-runtime

**Experimental.** [`helloworld`](../helloworld) with its router built from the modular runtime: `UIRouterLit` from `lit-ui-router/runtime` on [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime), in place of the root entry's `UIRouterLit` on `@uirouter/core`. Both are 0.x or experimental surfaces that a minor release can change; [#2636](https://github.com/simshanith/lit-ui-router/issues/2636) tracks the runtime and what it still lacks.

The elements, `uiSref` and `uiSrefActive` are the same ones, imported from `lit-ui-router/runtime`. What differs from `helloworld` is the router setup in `src/main.ts`:

- **The router starts headless.** `UIRouterLit` from the runtime entry installs only the views plugin. The app adds `pushStateLocationPlugin` for a location and `urlRulesPlugin` so states compile their urls, links get an `href` and the url follows each transition.
- **Push-state urls, on one path.** The runtime has no hash location yet, so the app uses the HTML5 History location, with `<base href>` in `index.html` telling it where the app is mounted. A static host serves only that one path, so the two pages are one state with a `page` query parameter (`?page=about`) where `helloworld` has two states at `#/hello` and `#/about`.
- **Back and forward sync by hand.** The runtime has no `urlService.listen()` yet, so `main.ts` subscribes `urlService.sync` to the location's changes itself.
- **The app declares the tag map.** The runtime entry carries no `HTMLElementTagNameMap` entries for `<ui-router>` and `<ui-view>`, because they would clash with the root entry's in a program that loads both. `main.ts` declares them, so template type checkers know the two elements.
- **No transition trace.** The runtime has no `router.trace`, so the `trace.enable('TRANSITION')` line is gone.

`@uirouter/core` stays in `package.json` because `lit-ui-router` declares it as a required peer for the root entry. Nothing in this app imports it, and none of it is in the bundle.

## Bundle size

The built JavaScript of each example's production build, in bytes:

| Example                | Raw     | Gzip    |
| ---------------------- | ------- | ------- |
| **helloworld**         | 141,235 | 42,179  |
| **helloworld-runtime** | 95,317  | 31,959  |
| Difference             | −45,918 | −10,220 |

That is 32.5% less raw and 24.2% less gzipped. Both bundles include `lit` and each app's own code.

Measured on 2026-12-15 with `lit-ui-router` 1.21.1, `ui-router-runtime` 0.4.0, `@uirouter/core` 6.1.2, `lit` 3.3.3 and each example's locked Vite (8.4.1 and 8.4.4): `npm ci && npm run build` in each example, then `wc -c` and `gzip -9 -c | wc -c` on the one file in `dist/assets/`.

## Running

```bash
npm ci
npm run dev     # dev server
npm run build   # production build into dist/
npm run preview # serves dist/
```
