# Changelog

Prereleases and canaries are not listed here; see [all releases](https://lit-ui-router.dev/releases/ui-router-otel/).

## 0.4.3 (2026-12-31)

<!-- notes-through: a8a1775f6a2838b933775138f450998d066e168b -->

### Features

* **shared:** read a state's data as the type an app declares ([#3263](https://github.com/simshanith/lit-ui-router/issues/3263)) ([0dabc3f](https://github.com/simshanith/lit-ui-router/commit/0dabc3f0e0ae06b1c1d07060ce1c8a63a282eaaa)), references [#3260](https://github.com/simshanith/lit-ui-router/issues/3260)

### Bug Fixes

* **shared:** with tracing attached, a navigation that changes a dynamic param from a null date to a date is no longer rejected before the app's guards run, and neither is a switch to a kept sticky state whose dynamic date param the state being left doesn't have ([#3271](https://github.com/simshanith/lit-ui-router/issues/3271)) ([f050d0a](https://github.com/simshanith/lit-ui-router/commit/f050d0a19df477ce3aeeaef3a9639180a2f2e614))
* **shared:** `redaction: { params: undefined }` redacts every param value instead of rejecting navigations ([#3277](https://github.com/simshanith/lit-ui-router/issues/3277)) ([18979ef](https://github.com/simshanith/lit-ui-router/commit/18979efe4a67db6c641fd60c42e1f87a92ce24c4))
  - Error messages are exported, as by default. Pass `messages: false` to drop
    them.

### Documentation

* **ui-router-otel:** say to list `@uirouter/core` in your own dependencies ([#3290](https://github.com/simshanith/lit-ui-router/issues/3290)) ([b238b19](https://github.com/simshanith/lit-ui-router/commit/b238b1973084ed302937bb718980b26a48f2bf4e))

[Release page](https://lit-ui-router.dev/releases/ui-router-otel/0.4.3/) · [Diff from 0.4.2](https://lit-ui-router.dev/releases/ui-router-otel/diff/0.4.2...0.4.3/)

## 0.4.2 (2026-12-27)

<!-- notes-through: 7b820d01d9ea27d55bd186f48706145702aff17e -->

### Code Refactoring

* **ui-router-otel:** the built `dist/shared/router-events.js` and `dist/shared/thrown.js` changed: the shared router-events source moved `invalidOf` into its `thrown` module ([#2503](https://github.com/simshanith/lit-ui-router/issues/2503)). No change in behaviour or in this package's exports.

<details>
<summary>Also touched this package (1)</summary>

* **examples:** use the navigation plugin's fallback option ([#3035](https://github.com/simshanith/lit-ui-router/pull/3035))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-otel/0.4.2/) · [Diff from 0.4.1](https://lit-ui-router.dev/releases/ui-router-otel/diff/0.4.1...0.4.2/)

## 0.4.1 (2026-12-23)

<!-- notes-through: 1b0962f88c5e580eddd40523e1b5ade3ecc78227 -->

### Bug Fixes

* **ui-router-otel:** mark `@uirouter/core` as an optional peer ([#2997](https://github.com/simshanith/lit-ui-router/issues/2997)) ([f522fb2](https://github.com/simshanith/lit-ui-router/commit/f522fb22c6cb65334c905df1cacf2c42183ec152))
* **ui-router-otel:** start lazy-load spans on ui-router-runtime routers ([#2991](https://github.com/simshanith/lit-ui-router/issues/2991)) ([dc6faed](https://github.com/simshanith/lit-ui-router/commit/dc6faed8b03908dc49af3e3a37b25391f1146b5b))

### Peer Dependencies

* **ui-router-otel:** the `@uirouter/core` peer is now optional (^6.0.8).

[Release page](https://lit-ui-router.dev/releases/ui-router-otel/0.4.1/) · [Diff from 0.4.0](https://lit-ui-router.dev/releases/ui-router-otel/diff/0.4.0...0.4.1/)

## 0.4.0 (2026-12-20)

<!-- notes-through: 3a14c8e95a35bb0bd7bd95f2c0d02adcecdfbc10 -->

### Bug Fixes

* **shared:** accept undefined on optional structural router members ([#2838](https://github.com/simshanith/lit-ui-router/issues/2838)) ([3a14c8e](https://github.com/simshanith/lit-ui-router/commit/3a14c8e95a35bb0bd7bd95f2c0d02adcecdfbc10)), closes [#2818](https://github.com/simshanith/lit-ui-router/issues/2818)

[Release page](https://lit-ui-router.dev/releases/ui-router-otel/0.4.0/) · [Diff from 0.3.0](https://lit-ui-router.dev/releases/ui-router-otel/diff/0.3.0...0.4.0/)

## 0.3.0 (2026-12-14)

<!-- notes-through: 8f4218fbd9aed3b977a4d83c17f82148fed816df -->

### Features

* **ui-router-otel:** trace any router that fits the structural ObservableRouter ([#2764](https://github.com/simshanith/lit-ui-router/issues/2764)) ([11d3e91](https://github.com/simshanith/lit-ui-router/commit/11d3e91f07e5aadd4507e29eb721339d7223dc4b)), closes [#2746](https://github.com/simshanith/lit-ui-router/issues/2746)

### Bug Fixes

* **router-events:** guard optional viewService and urlService for headless routers ([#2708](https://github.com/simshanith/lit-ui-router/issues/2708)) ([a71c01c](https://github.com/simshanith/lit-ui-router/commit/a71c01c90cb794993a8360241ddac662e6579674)), references [#2700](https://github.com/simshanith/lit-ui-router/issues/2700) [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)

### Performance Improvements

* **ci:** avoid duplicating test alongside test:coverage in ci:pull_request ([#2755](https://github.com/simshanith/lit-ui-router/issues/2755)) ([f1cad62](https://github.com/simshanith/lit-ui-router/commit/f1cad6265f644d4ec6f106ecf92c02824011294d))

### Build System

* **lint:** fail on unused disable directives ([#2778](https://github.com/simshanith/lit-ui-router/issues/2778)) ([3253bf2](https://github.com/simshanith/lit-ui-router/commit/3253bf2ad92b6a343d3f92c8125585e297c8a564))

### Documentation

* pin the GitHub release badge color to blue ([#2625](https://github.com/simshanith/lit-ui-router/issues/2625)) ([5c71c4e](https://github.com/simshanith/lit-ui-router/commit/5c71c4edfcc7ea75ad984db3be0aa1cfb2b2109e))

<details>
<summary>Also touched this package (1)</summary>

* **ui-router-devtools:** observe any router that fits the structural ObservableRouter ([#2763](https://github.com/simshanith/lit-ui-router/pull/2763))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-otel/0.3.0/) · [Diff from 0.2.0](https://lit-ui-router.dev/releases/ui-router-otel/diff/0.2.0...0.3.0/)

## 0.2.0 (2026-12-04)

<!-- notes-through: 75b952f8fadad04517d78250d63980233930cad6 -->

### Features

* **ui-router-otel:** default to the global tracer, export Redaction, and add JSDoc examples ([#2515](https://github.com/simshanith/lit-ui-router/issues/2515)) ([75b952f](https://github.com/simshanith/lit-ui-router/commit/75b952f8fadad04517d78250d63980233930cad6))

### Documentation

* add the README badge row to ui-router-devtools and ui-router-otel ([#2468](https://github.com/simshanith/lit-ui-router/issues/2468)) ([4caae75](https://github.com/simshanith/lit-ui-router/commit/4caae75a82078d3095c526ab53f999c68e063bbf))

[Release page](https://lit-ui-router.dev/releases/ui-router-otel/0.2.0/) · [Diff from 0.1.0](https://lit-ui-router.dev/releases/ui-router-otel/diff/0.1.0...0.2.0/)

## 0.1.0 (2026-11-24)

### Features

* **ui-router-devtools:** add a Timeline tab and an OpenTelemetry span input ([#2150](https://github.com/simshanith/lit-ui-router/issues/2150)) ([178132e](https://github.com/simshanith/lit-ui-router/commit/178132e4e2f51ec55aaf0b91523bfdd1169691dd))
* **ui-router-devtools:** settle the v1 event schema and session file ([#2117](https://github.com/simshanith/lit-ui-router/issues/2117)) ([2942626](https://github.com/simshanith/lit-ui-router/commit/2942626418d22e47ae11dc59d9dd3f2a6a82f794))
* **ui-router-otel:** add a private package that reports transitions as OpenTelemetry spans ([#2104](https://github.com/simshanith/lit-ui-router/issues/2104)) ([574cbd0](https://github.com/simshanith/lit-ui-router/commit/574cbd0478cd0c765a5f590368eea58e41a76543))
* **ui-router-otel:** make transition hooks and lazy loads active spans ([#2206](https://github.com/simshanith/lit-ui-router/issues/2206)) ([d8b74ac](https://github.com/simshanith/lit-ui-router/commit/d8b74ac59e4b59f1fd6a32ebd7bb954ca85f8860))
* **ui-router-otel:** wire the package into the release pipeline ([#2357](https://github.com/simshanith/lit-ui-router/issues/2357)) ([4015ea8](https://github.com/simshanith/lit-ui-router/commit/4015ea8b21ab581ae8f71fd9380f0b90196ffc08))

### Code Refactoring

* **ui-router-otel:** move transition attributes under uirouter.transition.* ([#2353](https://github.com/simshanith/lit-ui-router/issues/2353)) ([b0ab89b](https://github.com/simshanith/lit-ui-router/commit/b0ab89b19d288c3962873f5ad6102d0f7a97fbc3))

### Documentation

* **ui-router-otel:** say how to send spans to other trace viewers ([#2217](https://github.com/simshanith/lit-ui-router/issues/2217)) ([667e630](https://github.com/simshanith/lit-ui-router/commit/667e63044dfa910c243b3b77f4657ee4532c7566)), references [#2223](https://github.com/simshanith/lit-ui-router/issues/2223)
* **ui-router-otel:** link the release commit in the 0.1.0 notes ([#2452](https://github.com/simshanith/lit-ui-router/issues/2452)) ([c78a51d](https://github.com/simshanith/lit-ui-router/commit/c78a51d925c3bb88ef07d285227e3b2de52f5003))

[Release page](https://lit-ui-router.dev/releases/ui-router-otel/0.1.0/)
