# Changelog

Prereleases and canaries are not listed here; see [all releases](https://lit-ui-router.dev/releases/ui-router-devtools/).

## 0.5.2 (2026-12-31)

<!-- notes-through: a8a1775f6a2838b933775138f450998d066e168b -->

### Features

* **shared:** read a state's data as the type an app declares ([#3263](https://github.com/simshanith/lit-ui-router/issues/3263)) ([0dabc3f](https://github.com/simshanith/lit-ui-router/commit/0dabc3f0e0ae06b1c1d07060ce1c8a63a282eaaa)), references [#3260](https://github.com/simshanith/lit-ui-router/issues/3260)

### Bug Fixes

* **shared:** with the recorder attached, a navigation that changes a dynamic param from a null date to a date is no longer rejected before the app's guards run, and neither is a switch to a kept sticky state whose dynamic date param the state being left doesn't have ([#3271](https://github.com/simshanith/lit-ui-router/issues/3271)) ([f050d0a](https://github.com/simshanith/lit-ui-router/commit/f050d0a19df477ce3aeeaef3a9639180a2f2e614))
* **shared:** `redaction: { params: undefined }` redacts every param value instead of making `session()` and Export throw ([#3277](https://github.com/simshanith/lit-ui-router/issues/3277)) ([18979ef](https://github.com/simshanith/lit-ui-router/commit/18979efe4a67db6c641fd60c42e1f87a92ce24c4))
  - Error messages are included, as by default. Pass `messages: false` to drop
    them.
* **shared:** a switch between two kept sticky states is no longer tagged "Dynamic" ([#3284](https://github.com/simshanith/lit-ui-router/issues/3284)) ([4ee8dca](https://github.com/simshanith/lit-ui-router/commit/4ee8dcaa47a80c0ce14ab7839a06b799611cfbba))
* **ui-router-devtools:** name the Navigation API location instead of Other ([#3266](https://github.com/simshanith/lit-ui-router/issues/3266)) ([9ebac46](https://github.com/simshanith/lit-ui-router/commit/9ebac46d6571253f80aca714e1a0726278939f84)), closes [#2950](https://github.com/simshanith/lit-ui-router/issues/2950)
  - `location.kind` gains `'navigation'`. A switch meant to cover every kind
    needs a case for it. The session schema stays at version 1.

[Release page](https://lit-ui-router.dev/releases/ui-router-devtools/0.5.2/) · [Diff from 0.5.1](https://lit-ui-router.dev/releases/ui-router-devtools/diff/0.5.1...0.5.2/)

## 0.5.1 (2026-12-27)

<!-- notes-through: 7b820d01d9ea27d55bd186f48706145702aff17e -->

### Code Refactoring

* **ui-router-devtools:** the built `dist/shared/router-events.js` and `dist/shared/thrown.js` changed: the shared router-events source moved `invalidOf` into its `thrown` module ([#2503](https://github.com/simshanith/lit-ui-router/issues/2503)). No change in behaviour or in this package's exports.

<details>
<summary>Also touched this package (1)</summary>

* **examples:** use the navigation plugin's fallback option ([#3035](https://github.com/simshanith/lit-ui-router/pull/3035))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-devtools/0.5.1/) · [Diff from 0.5.0](https://lit-ui-router.dev/releases/ui-router-devtools/diff/0.5.0...0.5.1/)

## 0.5.0 (2026-12-23)

<!-- notes-through: 91fa4cabbd12ffe20cdab6d6576b465e180d29d7 -->

### Features

* **ui-router-devtools:** export map layout, routing and an SVG renderer, plus a token sheet ([#2848](https://github.com/simshanith/lit-ui-router/issues/2848)) ([27b64ff](https://github.com/simshanith/lit-ui-router/commit/27b64fff1c4187211cb7e2bae861161b749ab40c))
* **ui-router-devtools:** render inline in page flow, sized by its container ([#2839](https://github.com/simshanith/lit-ui-router/issues/2839)) ([15ae0f7](https://github.com/simshanith/lit-ui-router/commit/15ae0f7003a653cb4ef391c0f4b2c1216b3080da))

### Bug Fixes

* **ui-router-devtools:** draw view and path names in ink with a depth marker ([#2885](https://github.com/simshanith/lit-ui-router/issues/2885)) ([0c8f65a](https://github.com/simshanith/lit-ui-router/commit/0c8f65a3d7b8a3149d9c7f0abf0b71c7a9664724))
* **ui-router-devtools:** mark `@uirouter/core` as an optional peer ([#2968](https://github.com/simshanith/lit-ui-router/issues/2968)) ([7aa34ed](https://github.com/simshanith/lit-ui-router/commit/7aa34ed8894c80b0ba163e213e0fc976bc8d2665))
* **ui-router-devtools:** start accessible names with the visible text ([#2847](https://github.com/simshanith/lit-ui-router/issues/2847)) ([d819bcd](https://github.com/simshanith/lit-ui-router/commit/d819bcd7432046c5fd125d7b555b9bf73a2a8019))

### Code Refactoring

* **ui-router-devtools:** drop packing internals from the new map and tokens entries ([#2983](https://github.com/simshanith/lit-ui-router/issues/2983)) ([69d2ec4](https://github.com/simshanith/lit-ui-router/commit/69d2ec4bfbe2a1b4eb1f46818dabe8ee7db5e01d))

### Peer Dependencies

* **ui-router-devtools:** the `@uirouter/core` peer is now optional (^6.0.8).

[Release page](https://lit-ui-router.dev/releases/ui-router-devtools/0.5.0/) · [Diff from 0.4.0](https://lit-ui-router.dev/releases/ui-router-devtools/diff/0.4.0...0.5.0/)

## 0.4.0 (2026-12-20)

<!-- notes-through: 3a14c8e95a35bb0bd7bd95f2c0d02adcecdfbc10 -->

### Bug Fixes

* **shared:** accept undefined on optional structural router members ([#2838](https://github.com/simshanith/lit-ui-router/issues/2838)) ([3a14c8e](https://github.com/simshanith/lit-ui-router/commit/3a14c8e95a35bb0bd7bd95f2c0d02adcecdfbc10)), closes [#2818](https://github.com/simshanith/lit-ui-router/issues/2818)

[Release page](https://lit-ui-router.dev/releases/ui-router-devtools/0.4.0/) · [Diff from 0.3.0](https://lit-ui-router.dev/releases/ui-router-devtools/diff/0.3.0...0.4.0/)

## 0.3.0 (2026-12-14)

<!-- notes-through: 8f4218fbd9aed3b977a4d83c17f82148fed816df -->

### ⚠ BREAKING CHANGES

* **ui-router-devtools:** the \<ui-router-devtools> element's router property, observe(), record()
  and litViewLocator take the structural ObservableRouter, so reading element.router gives
  that type, not `@uirouter/core`'s UIRouter. An inline viewLocator arrow now gets
  ObservableRouter as its parameter, so { viewLocator: (r) => myLocator(r) } with
  myLocator(router: UIRouter) fails to compile (TS2740). Pass the locator by reference,
  { viewLocator: myLocator }, or cast: (r) => myLocator(r as UIRouter).

### Features

* **ui-router-devtools:** observe any router that fits the structural ObservableRouter ([#2763](https://github.com/simshanith/lit-ui-router/issues/2763)), closes [#2745](https://github.com/simshanith/lit-ui-router/issues/2745)

### Bug Fixes

* **router-events:** guard optional viewService and urlService for headless routers ([#2708](https://github.com/simshanith/lit-ui-router/issues/2708)) ([a71c01c](https://github.com/simshanith/lit-ui-router/commit/a71c01c90cb794993a8360241ddac662e6579674)), references [#2700](https://github.com/simshanith/lit-ui-router/issues/2700) [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)

### Performance Improvements

* **ci:** avoid duplicating test alongside test:coverage in ci:pull_request ([#2755](https://github.com/simshanith/lit-ui-router/issues/2755)) ([f1cad62](https://github.com/simshanith/lit-ui-router/commit/f1cad6265f644d4ec6f106ecf92c02824011294d))

### Build System

* **lint:** fail on unused disable directives ([#2778](https://github.com/simshanith/lit-ui-router/issues/2778)) ([3253bf2](https://github.com/simshanith/lit-ui-router/commit/3253bf2ad92b6a343d3f92c8125585e297c8a564))

[Release page](https://lit-ui-router.dev/releases/ui-router-devtools/0.3.0/) · [Diff from 0.2.1](https://lit-ui-router.dev/releases/ui-router-devtools/diff/0.2.1...0.3.0/)

## 0.2.1 (2026-12-10)

<!-- notes-through: 81c60b009500c74579bd18533bcbdb0201cf4843 -->

### Bug Fixes

* **ui-router-devtools:** skip unmeasured Map FLIP and deflake nested Map ([#2628](https://github.com/simshanith/lit-ui-router/issues/2628)) ([7e9013f](https://github.com/simshanith/lit-ui-router/commit/7e9013f6de1cccc9ca878506eafa603883883ff9))

### Documentation

* pin the GitHub release badge color to blue ([#2625](https://github.com/simshanith/lit-ui-router/issues/2625)) ([5c71c4e](https://github.com/simshanith/lit-ui-router/commit/5c71c4edfcc7ea75ad984db3be0aa1cfb2b2109e))

[Release page](https://lit-ui-router.dev/releases/ui-router-devtools/0.2.1/) · [Diff from 0.2.0](https://lit-ui-router.dev/releases/ui-router-devtools/diff/0.2.0...0.2.1/)

## 0.2.0 (2026-11-26)

<!-- notes-through: 035e74f540e28f6d24afbbd9f7393c8a3a9266e7 -->

### Features

* **ui-router-devtools:** add a lazy entry that records from startup and loads the panel on demand ([#2457](https://github.com/simshanith/lit-ui-router/issues/2457)) ([7d35686](https://github.com/simshanith/lit-ui-router/commit/7d356864aa50387fd8803798c7e873c0af56849e))

### Documentation

* add the README badge row to ui-router-devtools and ui-router-otel ([#2468](https://github.com/simshanith/lit-ui-router/issues/2468)) ([4caae75](https://github.com/simshanith/lit-ui-router/commit/4caae75a82078d3095c526ab53f999c68e063bbf))

[Release page](https://lit-ui-router.dev/releases/ui-router-devtools/0.2.0/) · [Diff from 0.1.0](https://lit-ui-router.dev/releases/ui-router-devtools/diff/0.1.0...0.2.0/)

## 0.1.0 (2026-11-24)

### Features

* **ui-router-devtools:** add a private devtools package for `@uirouter/core` routers ([#2069](https://github.com/simshanith/lit-ui-router/issues/2069)) ([555f0e9](https://github.com/simshanith/lit-ui-router/commit/555f0e9f6004f428b58627ad7b94973c238b159a))
* **ui-router-devtools:** add a Timeline tab and an OpenTelemetry span input ([#2150](https://github.com/simshanith/lit-ui-router/issues/2150)) ([178132e](https://github.com/simshanith/lit-ui-router/commit/178132e4e2f51ec55aaf0b91523bfdd1169691dd))
* **ui-router-devtools:** add a view map of the router's ui-views ([#2201](https://github.com/simshanith/lit-ui-router/issues/2201)) ([7ea5039](https://github.com/simshanith/lit-ui-router/commit/7ea50393f5a8d2b46706d1a4ad323e6e56afa694))
* **ui-router-devtools:** add ways to clear the selection and hide the inspector ([#2196](https://github.com/simshanith/lit-ui-router/issues/2196)) ([d65ffb0](https://github.com/simshanith/lit-ui-router/commit/d65ffb0ea013e21563d3c9797138f3dbfe0d434e))
* **ui-router-devtools:** copy a state's name from the inspector ([#2214](https://github.com/simshanith/lit-ui-router/issues/2214)) ([54d8855](https://github.com/simshanith/lit-ui-router/commit/54d8855762ad8e2bff6f06b1a84cc0e68ee02b3e))
* **ui-router-devtools:** draw the Map as nested boxes with routed edges on selection ([#2101](https://github.com/simshanith/lit-ui-router/issues/2101)) ([b49a06c](https://github.com/simshanith/lit-ui-router/commit/b49a06c1ca5c334ad8e1af5a4f61961b63b5de11))
* **ui-router-devtools:** give the nested Map a viewport, a port budget, count chips and a minimap ([#2127](https://github.com/simshanith/lit-ui-router/issues/2127)) ([1a559af](https://github.com/simshanith/lit-ui-router/commit/1a559af0dc04d61d71ea4536fe2398902475b4ce))
* **ui-router-devtools:** go to a lazy state from the inspector ([#2192](https://github.com/simshanith/lit-ui-router/issues/2192)) ([6f22d89](https://github.com/simshanith/lit-ui-router/commit/6f22d89db0e8ac38eb73f6db470c6fba8e8f00bc))
* **ui-router-devtools:** go to a state on double-click ([#2199](https://github.com/simshanith/lit-ui-router/issues/2199)) ([ca88653](https://github.com/simshanith/lit-ui-router/commit/ca88653214c3881d2faae1c901682c44c72a72db))
* **ui-router-devtools:** mark abstract, default-child, history and sticky states in the outline ([#2093](https://github.com/simshanith/lit-ui-router/issues/2093)) ([2e5ba22](https://github.com/simshanith/lit-ui-router/commit/2e5ba22ccdeba893d5cd1a1ee9e5ce0016b293d4))
* **ui-router-devtools:** settle the v1 event schema and session file ([#2117](https://github.com/simshanith/lit-ui-router/issues/2117)) ([2942626](https://github.com/simshanith/lit-ui-router/commit/2942626418d22e47ae11dc59d9dd3f2a6a82f794))
* **ui-router-devtools:** show the active state's view path under the Map ([#2202](https://github.com/simshanith/lit-ui-router/issues/2202)) ([25cf86b](https://github.com/simshanith/lit-ui-router/commit/25cf86ba16ffc70b44abd97eeab41dc65d281c71))
* **ui-router-devtools:** wire the package into the release pipeline ([#2344](https://github.com/simshanith/lit-ui-router/issues/2344)), references [#2331](https://github.com/simshanith/lit-ui-router/issues/2331)
* **ui-router-otel:** add a private package that reports transitions as OpenTelemetry spans ([#2104](https://github.com/simshanith/lit-ui-router/issues/2104)) ([574cbd0](https://github.com/simshanith/lit-ui-router/commit/574cbd0478cd0c765a5f590368eea58e41a76543))
* **ui-router-otel:** make transition hooks and lazy loads active spans ([#2206](https://github.com/simshanith/lit-ui-router/issues/2206)) ([d8b74ac](https://github.com/simshanith/lit-ui-router/commit/d8b74ac59e4b59f1fd6a32ebd7bb954ca85f8860))

### Bug Fixes

* **ui-router-devtools:** keep the duration inside the collapsed pill beside a long state name ([#2232](https://github.com/simshanith/lit-ui-router/issues/2232)) ([4466008](https://github.com/simshanith/lit-ui-router/commit/4466008852b0d04bb69f694fbf70503c0e4c00f1))
* **ui-router-devtools:** start the Map strip's keys at the right end and stop its per-render scroll ([#2181](https://github.com/simshanith/lit-ui-router/issues/2181)) ([abd6d27](https://github.com/simshanith/lit-ui-router/commit/abd6d27b59f39fafc0623e2c197e15f43ecb8337))

### Code Refactoring

* **ui-router-otel:** move transition attributes under uirouter.transition.* ([#2353](https://github.com/simshanith/lit-ui-router/issues/2353)) ([b0ab89b](https://github.com/simshanith/lit-ui-router/commit/b0ab89b19d288c3962873f5ad6102d0f7a97fbc3))

<details>
<summary>Also touched this package (1)</summary>

* **ui-router-otel:** say how to send spans to other trace viewers ([#2217](https://github.com/simshanith/lit-ui-router/pull/2217))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-devtools/0.1.0/)
