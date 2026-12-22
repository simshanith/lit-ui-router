# Changelog

Prereleases and canaries are not listed here; see [all releases](https://lit-ui-router.dev/releases/lit-ui-router-signals/).

## 0.6.0 (2026-12-21)

<!-- notes-through: 8b87ab7c0c2c64296bed85b6440f6bc35b00786b -->

### ⚠ BREAKING CHANGES

* **lit-ui-router-signals:** the ui-router-signals peer narrows from ^0.4.0 to ^0.5.0.
* **lit-ui-router-mobx:** the RouterStore class re-exported from ui-router-mobx is generic over its
  transition and rejection, so a bare RouterStore annotation types transition, pending and
  error as the structural RouterTransition and RouterRejection. Annotate
  RouterStore\<Transition, Rejection> to keep core's members on those three fields, as
  RouterReactionController does. The store's current is the structural
  RouterStateDeclaration, with data typed unknown, under either annotation, so a
  RouterReactionController selector reading a core-only member annotates it:
  (store.current as StateDeclaration | undefined)?.url.

### Features

* **lit-ui-router-mobx:** keep core's Transition and Rejection on RouterReactionController ([#2767](https://github.com/simshanith/lit-ui-router/issues/2767)), closes [#2747](https://github.com/simshanith/lit-ui-router/issues/2747)

### Build System

* **lit-ui-router-signals:** narrow the ui-router-signals peer to ^0.5.0 ([#2877](https://github.com/simshanith/lit-ui-router/issues/2877)) ([a012878](https://github.com/simshanith/lit-ui-router/commit/a012878b4c3126b8f42e6fe150fe0ccdbe1897b5))

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-signals/0.6.0/) · [Diff from 0.5.0](https://lit-ui-router.dev/releases/lit-ui-router-signals/diff/0.5.0...0.6.0/)

## 0.5.0 (2026-12-15)

<!-- notes-through: 704e24d9d614487e3e5743c08dc8520daebea2e7 -->

### ⚠ BREAKING CHANGES

* **lit-ui-router-signals:** the ui-router-signals peer narrows from ^0.3.0 to ^0.4.0.
* **lit-ui-router-signals:** lit-ui-router-signals takes ui-router-signals 0.4's structural snapshot,
  so a RouterSignalController selector reads the current signal and the route snapshot's
  current, params and transition as the structural RouterStateDeclaration (with data typed
  unknown), RouterParams and RouterTransition, not `@uirouter/core`'s StateDeclaration,
  RawParams and Transition. A selector reading a core-only member annotates it:
  (signals.current.get() as StateDeclaration | undefined)?.url, or
  signals.route.get().transition as Transition | undefined. The transition signal keeps
  core's Transition. A selector declared on its own as (route: RouterSignals) => T, passed
  to the controller, compiles only where signal-polyfill is 0.2.2 or later: on 0.2.0 and
  0.2.1, Signal.Computed is invariant in its value type. Annotate it
  (route: RouterSignals\<Transition, Rejection>) => T.

### Features

* **lit-ui-router-signals:** keep core's Transition and Rejection on RouterSignalController ([#2765](https://github.com/simshanith/lit-ui-router/issues/2765)) ([63a8969](https://github.com/simshanith/lit-ui-router/commit/63a8969680940467e6280ad2b6bd5944c4b732cd)), closes [#2748](https://github.com/simshanith/lit-ui-router/issues/2748)

### Performance Improvements

* **ci:** avoid duplicating test alongside test:coverage in ci:pull_request ([#2755](https://github.com/simshanith/lit-ui-router/issues/2755)) ([f1cad62](https://github.com/simshanith/lit-ui-router/commit/f1cad6265f644d4ec6f106ecf92c02824011294d))

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-signals/0.5.0/) · [Diff from 0.4.1](https://lit-ui-router.dev/releases/lit-ui-router-signals/diff/0.4.1...0.5.0/)

## 0.4.1 (2026-11-13)

### Features

* **www:** move the API reference to /reference/\<npm-name>/ ([#2028](https://github.com/simshanith/lit-ui-router/issues/2028)) ([9044ab3](https://github.com/simshanith/lit-ui-router/commit/9044ab32a5fe2b882ae7eb8de4700f184094c663)), references [#1566](https://github.com/simshanith/lit-ui-router/issues/1566)

### Build System

* drop stale overrides, knip ignores and lint disables from the exception lists ([#1909](https://github.com/simshanith/lit-ui-router/issues/1909)) ([52faefd](https://github.com/simshanith/lit-ui-router/commit/52faefd28347d7437db68607d629f5a6f02c8ad7)), references [#721](https://github.com/simshanith/lit-ui-router/issues/721) [#1448](https://github.com/simshanith/lit-ui-router/issues/1448) [#1474](https://github.com/simshanith/lit-ui-router/issues/1474) [#1534](https://github.com/simshanith/lit-ui-router/issues/1534) [#1907](https://github.com/simshanith/lit-ui-router/issues/1907) [#1901](https://github.com/simshanith/lit-ui-router/issues/1901)

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-signals/0.4.1/) · [Diff from 0.4.0](https://lit-ui-router.dev/releases/lit-ui-router-signals/diff/0.4.0...0.4.1/)

## 0.4.0 (2026-11-02)

### Features

* **lit-ui-router-signals:** require ui-router-signals 0.3 ([#1800](https://github.com/simshanith/lit-ui-router/issues/1800)) ([ea4ef1d](https://github.com/simshanith/lit-ui-router/commit/ea4ef1d5df9adb6a9c4d6499f722d80f52bfd63c))

## 0.3.0 (2026-10-25)

### Features

* **lit-ui-router-signals:** ui-router-signals 0.2 as a peer ([#1599](https://github.com/simshanith/lit-ui-router/issues/1599)) ([9b74380](https://github.com/simshanith/lit-ui-router/commit/9b74380a616fdc5fa30f4ed95e36b56066e85dfc))
* **ui-router-signals:** type RouterSignals' route through a RouteTypes interface ([#1588](https://github.com/simshanith/lit-ui-router/issues/1588)) ([0d9ea48](https://github.com/simshanith/lit-ui-router/commit/0d9ea48a19839b88cd42e89b280c564e869aa70e))

## 0.2.0 (2026-10-22)

### ⚠ BREAKING CHANGES

* **lit-ui-router-signals:** the lit-ui-router peer narrows from ^1.15.0 to ^1.16.0. RouterSignalController finds the router
  only through context-request, which `<ui-view>` answers since lit-ui-router 1.16.0 ([#1491](https://github.com/simshanith/lit-ui-router/issues/1491)).

### Features

* **lit-ui-router-signals:** find the router through context-request ([#1491](https://github.com/simshanith/lit-ui-router/issues/1491)) ([10b5f2d](https://github.com/simshanith/lit-ui-router/commit/10b5f2d9cc4e5b9e7b10be42f90a51e792a25522)), closes [#1488](https://github.com/simshanith/lit-ui-router/issues/1488), references [#901](https://github.com/simshanith/lit-ui-router/issues/901) [#874](https://github.com/simshanith/lit-ui-router/issues/874)

## 0.1.1 (2026-10-15)

### Documentation

* **lit-ui-router-signals:** match the README comparison table to the www page ([#1351](https://github.com/simshanith/lit-ui-router/issues/1351)) ([c37b933](https://github.com/simshanith/lit-ui-router/commit/c37b9337d0fedd17adc87fc9791ddc06fc4739e2))
* show one npm install command per block and on the home hero ([#1262](https://github.com/simshanith/lit-ui-router/issues/1262)) ([d5c4bae](https://github.com/simshanith/lit-ui-router/commit/d5c4bae96b1918ac3a131b48cd6bb2c43f9bd8f2))
* **www:** add API reference pages for the signals and ui-router-effect packages ([#1265](https://github.com/simshanith/lit-ui-router/issues/1265)) ([1cf07fd](https://github.com/simshanith/lit-ui-router/commit/1cf07fddc1269b2e8ce1cb05b2f24ffa7b14cb32))

## 0.1.0 (2026-10-13)

### Features

* **lit-ui-router-signals:** wire the package into the release pipeline ([#1215](https://github.com/simshanith/lit-ui-router/issues/1215)) ([2a751f8](https://github.com/simshanith/lit-ui-router/commit/2a751f8eb3134dc12ec1330c3b6b60fe11ced319))
* **signals:** sketch framework-agnostic ui-router-signals, Lit controllers and a sample app spike ([#1159](https://github.com/simshanith/lit-ui-router/issues/1159)) ([147a03e](https://github.com/simshanith/lit-ui-router/commit/147a03e9c407cf182c1b3f1945c3d24c2dc3a30a)), references [#1157](https://github.com/simshanith/lit-ui-router/issues/1157) [#1157](https://github.com/simshanith/lit-ui-router/issues/1157)

### Documentation

* **www:** add Effect and Signals overviews at the bare URLs and name each package page in full ([#1242](https://github.com/simshanith/lit-ui-router/issues/1242)) ([badc8b9](https://github.com/simshanith/lit-ui-router/commit/badc8b97a4025cbcc49aab1203ce30cffed9df42))
