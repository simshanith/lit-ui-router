# The atlas on ui-router-runtime: trial notes

Trial of 2026-12-24, branch `www/atlas-runtime`, off `www/atlas` at af14dda4. Not deployed.

Versions: ui-router-runtime 0.7.0, lit-ui-router 1.27.0, lit-ui-router-ssr 0.16.0,
ui-router-server 0.16.0, ui-router-registry 0.9.0, lit-ui-router-effect 0.9.1, ui-router-effect
0.5.1, ui-router-otel 0.4.1, ui-router-devtools 0.5.0, vite 8.4.5, node 24.22.2.

## Second run, 2026-12-26

Versions: ui-router-runtime 0.8.0, lit-ui-router 1.29.0, lit-ui-router-ssr 0.17.0,
ui-router-server 0.17.1, ui-router-registry 0.10.0, lit-ui-router-effect 0.10.0, ui-router-effect
0.6.0, ui-router-otel 0.4.2, ui-router-devtools 0.5.1, eslint-plugin-lit-ui-router 1.4.0.

The blockers are gone. The app passes its router to `bootstrap`, `settle` and
`definePrerender` with no cast, loads no compat on either side, and bundles no
`@uirouter/core`. Everything below this section records the first run on 0.7.0.

| Check                            | Core (1.27 pins)           | Runtime, second run                             |
| -------------------------------- | -------------------------- | ----------------------------------------------- |
| `tsc --noEmit`, `tsrs --noEmit`  | 0 errors                   | 0 errors, no casts                              |
| oxlint, eslint, test, bench      | pass                       | pass                                            |
| Prerender                        | 84 pages, 85/85            | 84 pages, 85/85                                 |
| Prerendered pages                | baseline                   | same but the signature version and one preload  |
| `_redirects`, 263 rules          | baseline                   | identical                                       |
| Browser probe (Chromium)         | baseline                   | same as the first run, plus the seed trace line |
| Single-file artifact             | routes                     | builds; 7,299,401 bytes                         |
| Entry chunk, raw / gzip / brotli | 384,303 / 114,413 / 99,701 | 342,601 / 105,574 / 92,467                      |

The entry chunk is 41,702 bytes smaller raw and 8,839 smaller gzipped than the core build.

By finding:

- **1, 2, 12 fixed.** The three `as never` casts, `src/compat-effects.js` and the computed
  compat import in `prerender.ts` are removed.
- **3, 4, 5 fixed.** No client-side dist the app loads imports `@uirouter/core`, and the entry
  chunk holds none of it.
- **6 fixed.** A page with no url params signs `"params":{}`.
- **7 fixed.** With the trace switch on, the first line is `Seeded from payload: adopted [],
re-runs [atlas.manifest]`; one boot and one click print 25 lines.
- **8 stands.** The app keeps the `BrowserNavigationInterceptOptions` annotation.
- **10 stands.** `ui-router-registry/runtime` 0.10.0 still exports `TypedStateService` alone.
- **13 stands.** Each shell page preloads one `path-*.js` chunk more than the core build.
- **22 stands.** npm still installs `@uirouter/core` 6.1.2: lit-ui-router, lit-ui-router-ssr,
  lit-ui-router-effect and ui-router-registry peer on it as required, the other four as optional.
- **19, 21 not rechecked.** Nor were Firefox, WebKit, or anything else under "Not checked".

Left before a switch: the about page and README still describe the app as built on
`@uirouter/core` with the navigation plugin, and the ship steps of the real tree (audit, scene
checks, thumbnails) have not run on this build.

## Verdict of the first run

The atlas builds, prerenders, hydrates, and routes on the runtime today. It is not ready to
ship that way: the app has to cast its router at three lit-ui-router-ssr call sites, load
`ui-router-runtime/compat` for its side effects on both sides of the seam, and it carries
`@uirouter/core` and the runtime together in the entry chunk.

| Check                                         | Core (1.27 pins)   | Runtime trial                           |
| --------------------------------------------- | ------------------ | --------------------------------------- |
| `tsc --noEmit`, `tsrs --noEmit`               | 0 errors           | 0 errors (three `as never` casts)       |
| oxlint, eslint                                | pass               | pass                                    |
| `node --test`, bench                          | pass               | pass                                    |
| Prerender                                     | 84 pages, 85/85    | 84 pages, 85/85                         |
| Prerendered files (131: html, `_redirects`)   | baseline           | identical but for findings 6 and 13     |
| Browser probe, 40 lines (Chromium)            | baseline           | identical but for the trace lines       |
| Single-file artifact (hash urls)              | routes             | routes; finding 15                      |
| Dev server                                    | routes             | routes                                  |
| Entry chunk, raw / gzip / brotli              | 384,346 / 114,447 / 99,746 | 434,970 / 131,665 / 112,736     |
| Entry chunk with core stubbed out (measured)  |                    | 344,386 / 105,958 / 92,699              |

The browser probe covers: twelve cold loads (every one `adopted:matched`, or `adopted:elsewhere`
where the url carries a query the served page lacks, as on core), the number, alias, `/office`
and package redirects, both 404 shapes, link clicks, Back and Forward, `navigation.navigate()`,
an in-place `focus` change, the gallery filter, the trace and devtools switches, and a page with
the Navigation API removed (push-state fallback).

## What changed in the app

- `@uirouter/core` → `ui-router-runtime` for types (`Transition`, `UIRouter`, `Rejection`).
- `lit-ui-router` → `lit-ui-router/runtime`, `lit-ui-router/pure` → `lit-ui-router/runtime/pure`.
- `TypedStateService` from `ui-router-registry/runtime`; every other registry type from the root.
- `src/router.ts`: `resolvesPlugin`, a location from `ui-router-runtime/location/*`, then
  `urlRulesPlugin`, whose instance hands back the `urlService` the rules are set on.
- `src/prefs.ts`: `tracePlugin` from `ui-router-runtime/trace`, imported on demand.
- `prerender.ts`: the runtime's `memoryLocationPlugin` and `applyUrlConfig` in place of
  `installServerLocation`; the simulate tier's pooled routers built by `createSimulateStrategy`.
- `package.json`: `ui-router-runtime` added; `ui-router-navigation-location-plugin` and the
  direct `@uirouter/core` dependency removed (core stays installed as eight packages' peer).

## Findings

### Blocks a real switch

1. **lit-ui-router-ssr types core's router alone (#2907).** `bootstrap(router, …)`,
   `settle(router, path)` and `definePrerender({ router })` reject `lit-ui-router/runtime`'s
   `UIRouterLit`: it lacks `_disposables`, `urlRouter`, `_plugins` and `trace`. The trial casts
   each `as never`. At run time all three work on a runtime router once finding 2 is handled.

2. **The SSR path calls `StateObject#parameters()`, which the runtime leaves to compat.**
   `ui-router-server/dist/resolve-payload.js:14` (dehydrate, node side) and
   `lit-ui-router-ssr/dist/signature.js:5` (seed and signature, client side) both call it.
   Without compat the prerender fails with `state.parameters is not a function or its return
   value is not iterable`, and in the browser every page boots `cold:elsewhere` with an empty
   `<main>`: the first transition rejects (type 6) inside the SSR package's `onBefore` hook.
   The trial imports `ui-router-runtime/compat` for its side effects on both sides. The runtime
   exports `stateParameters(state)` for exactly this; the two packages could call that.

3. **Core stays in the client bundle.** `lit-ui-router-ssr/client` imports `isFunction`,
   `isString`, `RejectType`, `stringify` and `trace` from `@uirouter/core`, its signature module
   imports `DefType`, and `ui-router-server`'s ssr client imports `isFunction`, `isString` and
   `Resolvable`. The entry chunk therefore holds all of core (90.6 KB) beside the runtime
   (56.0 KB): +50.6 KB raw, +17.2 KB gzip over the core build. With core stubbed out the chunk is
   40.0 KB raw (8.5 KB gzip) smaller than today's core build, which is what the switch is for.

4. **`lit-ui-router-ssr/client` imports `lit-ui-router/pure`, the core entry.** It needs
   `adoptServedElement`, `isRoutedClassRenderer`, `routedElementOf` and `routedViewTemplate`,
   none of which `lit-ui-router/runtime/pure` exports, so an alias to the runtime entry cannot
   stand in. The bundle holds `lit-ui-router/dist/core.js` (core's `UIRouterLit`, never
   constructed) beside `runtime-core.js`. Hydration still adopts, so the view config and
   routed-element checks the SSR package runs are structural enough to pass today; nothing
   guards that.

5. **An alias cannot remove core.** `ui-router-runtime/compat` exports 39 names to core's 164.
   Of the names the SSR path imports it lacks `isString`, `stringify`, `DefType`,
   `locationPluginFactory`, `MemoryLocationConfig`, `MemoryLocationService` and `servicesPlugin`;
   `lit-ui-router/dist/core.js` adds `equals`. The runtime sample app's two-alias recipe works
   because that app has no SSR. And the prerender runs dependencies as node externals, so a
   vite alias reaches the app's own files there and no package's.

### Wrong output, small

6. **Every hydration signature gains `"#":null`.** The SSR package drops config params with
   `param.location === DefType.CONFIG` (core's enum, `2`); the runtime's `Param#location` is the
   string `'config'`, so no param is ever dropped. Both sides compute the same thing, so the
   signature still matches. A state with real non-url params would write them into every page.

7. **The hydration trace lines are gone.** lit-ui-router-ssr logs through core's `trace`
   singleton, which nothing enables on a runtime router. With the trace switch on, core printed
   27 lines for one boot and one click, the first being `Seeded from payload: adopted [],
   re-runs [atlas.manifest]`; the runtime prints 21 and none from the SSR package.

### Type-level rough edges

8. **`intercept` typed with lib.dom's `NavigationInterceptOptions` no longer fits.** The
   runtime's `BrowserNavigationInterceptOptions.precommitHandler` takes a structural controller
   without `addHandler`, so the DOM type is not assignable to it. Fix: annotate the return as
   `BrowserNavigationInterceptOptions` from `ui-router-runtime/location/navigation`.

9. **`router.urlService` is optional.** `router.urlService.rules.initial(…)` is an error on a
   plain `UIRouterLit`. Take it from the plugin instance:
   `const { urlService } = router.plugin(urlRulesPlugin)`.

10. **`ui-router-registry/runtime` exports `TypedStateService` and nothing else.** A file that
    imported five registry types from the root now needs two imports. The sample app papers over
    this with a `.d.ts` path mapping.

11. **`stateService.includes()` returns `boolean | undefined`** on the runtime's typed service
    (`undefined` when no such state exists). `src/registry.test-d.ts` asserted `boolean`.

12. **Compat's types reach the whole program from one import**, even `import type`. The trial
    keeps them out with a `.js` side-effect module (`src/compat-effects.js`) on the client and a
    computed specifier in `prerender.ts`. Both are workarounds for finding 2.

### Behaviour that differs, none of it wrong

13. **One more preloaded chunk.** Each shell page preloads a `path-*.js` chunk the core build
    does not have; the page bodies are otherwise byte-identical.

14. **Core members the app used that the runtime leaves out.** `transition.entering()` and
    `exiting()` became `treeChanges('entering')` and `treeChanges('exiting')`.
    `successfulTransitions.peekTail()`, `transition.injector()`, `redirectTo`, `rules.initial()`
    and `rules.otherwise()` are all there. `injector()` needs `resolvesPlugin`.

15. **The artifact's hash location replaces on a redirect.** An unknown hash that `otherwise`
    sends to the gallery leaves history at 3 entries where core left 4, and Back no longer lands
    on the url that redirects again. This is the runtime's documented fix.

16. **Trace is per router and its lines differ.** `RESOLVE` prints state names where core prints
    `[object Object]`; transition ids read `#0-0` where core's read `#0-1`; `VIEWCONFIG` lines
    arrive with the sync. `Category` is a name map, so the app passes the names.

17. **Trace costs nothing until asked for.** The tracer is a 10.9 KB chunk (4.7 KB gzip) the page
    fetches the first time the switch is on. On core its text was always in the entry chunk.

18. **The location fallback is an option.** `navigationLocationPlugin` takes
    `fallback: pushStateLocationPlugin`; the trial keeps the app's own branch because
    `NAVIGATION_API` is exported to the analytics layer.

### Tooling

19. **A failed client build is reported as a missing `index.html`.** When rolldown fails,
    `ui-router-server/vite`'s `closeBundle` still runs the prerender, and its `ENOENT … open
    dist/index.html` replaces the bundler's own error (here two `MISSING_EXPORT`s). Reproduce by
    aliasing `@uirouter/core` to a module that lacks a name a dependency imports.

20. **`installServerLocation` accepts a runtime router but installs core's memory location.**
    Its own docs say so. The core-free pair is `memoryLocationPlugin` with
    `{ html5Mode: true, baseHref }` plus `applyUrlConfig`, which the trial uses; the prerendered
    hrefs and the 263 `_redirects` lines came out identical.

21. **`applyUrlConfig` with a `trailingSlash` policy needs `viewsPlugin`** for
    `stateRegistry.decorator()`. `UIRouterLit` installs it; the simulate tier's headless routers
    have to install it themselves, and a mount missing a plugin rejects its requests by name.

22. **Every companion still peers on `@uirouter/core`,** the ones that run on the runtime
    included (ui-router-effect, ui-router-otel, ui-router-devtools, ui-router-registry). npm
    installs it for them whether or not the app imports it.

23. **`ui-router-navigation-location-plugin` has no runtime peer and is not needed:**
    `ui-router-runtime/location/navigation` is the same location.

## Worked without change

ui-router-effect's `routeRef`, `pendingRef` and `errorRef`; lit-ui-router-effect's
`RefController` and `RouterRefController` under `withRouterSync` (typed through
`lit-ui-router/runtime/tag-map`); ui-router-otel's `OtelPlugin` and `DevtoolsSpanProcessor`;
ui-router-devtools' `DevtoolsPlugin` and `litViewLocator`; `srefHref`, `srefActiveClass` and
`srefAriaCurrent`; the route table's registry types; the lint plugin's six rules;
`createServerRouter`'s matcher tier in `vite.config.ts`; `diagnoseMounts`.

## Not checked

- Firefox and WebKit. The probe ran in Chromium, with one pass on push-state by deleting
  `window.navigation`.
- A rejected or superseded navigation, and the navigation location's traversal rollback.
- The 3D plates by eye. They load and log no page error; `check-scenes.mjs` reads `app/dist` and
  was not pointed at the trial build.
- The experimental layer (view transitions, keyboard walk, analytics) beyond typecheck and the
  probe's clicks.
- Whether #2915 (lit-ui-router-effect) and #2843 (registry `StateService`) still bite: neither
  surfaced as a type error or a probe failure here.
- The about page and README still describe the app as built on `@uirouter/core` with the
  navigation plugin; the copy was left alone so the prerendered pages could be compared.

## What would make this a switch

1. lit-ui-router-ssr accepts a runtime router in its types (#2907) and reads params through
   `stateParameters()` or its own walk, so compat is not needed (findings 1, 2, 12).
2. lit-ui-router-ssr/client and ui-router-server's ssr client stop importing `@uirouter/core`
   and `lit-ui-router/pure` at run time, or ship runtime entries that do (findings 3, 4, 5).
3. The config-param filter compares against the runtime's `'config'` (finding 6).
4. The SSR package logs through the router's tracer (finding 7).
