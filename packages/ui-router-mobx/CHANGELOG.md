# Changelog

Prereleases and canaries are not listed here; see [all releases](https://lit-ui-router.dev/releases/ui-router-mobx/).

## 0.5.1 (2026-12-31)

<!-- notes-through: a8a1775f6a2838b933775138f450998d066e168b -->

### Features

* **shared:** read a state's data as the type an app declares ([#3263](https://github.com/simshanith/lit-ui-router/issues/3263)) ([0dabc3f](https://github.com/simshanith/lit-ui-router/commit/0dabc3f0e0ae06b1c1d07060ce1c8a63a282eaaa)), references [#3260](https://github.com/simshanith/lit-ui-router/issues/3260)

### Bug Fixes

* **ui-router-mobx:** make the `@uirouter/core` peer optional ([#3268](https://github.com/simshanith/lit-ui-router/issues/3268)) ([ff470ec](https://github.com/simshanith/lit-ui-router/commit/ff470ec0685b8b4e659e0e30dae844d5fadc719a)), closes [#2908](https://github.com/simshanith/lit-ui-router/issues/2908)
  - An app that imports `@uirouter/core` must list it in its own dependencies.
    npm and bun no longer install it for this package, and upgrading with npm
    removes it if nothing else needs it.

### Documentation

* **ui-router-mobx:** say an app can declare the type of state data ([#3288](https://github.com/simshanith/lit-ui-router/issues/3288)) ([c016e7f](https://github.com/simshanith/lit-ui-router/commit/c016e7f280954a42c4dbdfe4e6c864f3d464f964)), references [#3260](https://github.com/simshanith/lit-ui-router/issues/3260)

### Peer Dependencies

* **ui-router-mobx:** the `@uirouter/core` peer is now optional (^6.0.8).

[Release page](https://lit-ui-router.dev/releases/ui-router-mobx/0.5.1/) · [Diff from 0.5.0](https://lit-ui-router.dev/releases/ui-router-mobx/diff/0.5.0...0.5.1/)

## 0.5.0 (2026-12-20)

<!-- notes-through: 5082de9b08c53c7052a86b1ab29ef0f7fff4479f -->

### Bug Fixes

* **shared:** accept undefined on optional structural router members ([#2838](https://github.com/simshanith/lit-ui-router/issues/2838)) ([3a14c8e](https://github.com/simshanith/lit-ui-router/commit/3a14c8e95a35bb0bd7bd95f2c0d02adcecdfbc10)), closes [#2818](https://github.com/simshanith/lit-ui-router/issues/2818)

[Release page](https://lit-ui-router.dev/releases/ui-router-mobx/0.5.0/) · [Diff from 0.4.0](https://lit-ui-router.dev/releases/ui-router-mobx/diff/0.4.0...0.5.0/)

## 0.4.0 (2026-12-14)

<!-- notes-through: 8f4218fbd9aed3b977a4d83c17f82148fed816df -->

### ⚠ BREAKING CHANGES

* **ui-router-mobx:** RouterStore is generic over its transition and rejection. A bare
  RouterStore annotation, or a new RouterStore(), types transition, pending and error as
  the structural RouterTransition and RouterRejection, not `@uirouter/core`'s Transition and
  Rejection. Annotate RouterStore\<Transition, Rejection>, or write
  new RouterStore\<Transition, Rejection>(), to keep core's members on those three fields.
  current is the structural RouterStateDeclaration for every store, with data typed unknown,
  and that annotation leaves it unchanged. To reach a member of core's StateDeclaration,
  annotate it: (store.current as StateDeclaration | undefined)?.url.

### Features

* **ui-router-mobx:** type RouterStore against structural router shapes ([#2760](https://github.com/simshanith/lit-ui-router/issues/2760)) ([00612d1](https://github.com/simshanith/lit-ui-router/commit/00612d151377d58a1cc3beff80b15ccdb56d53b4)), closes [#2742](https://github.com/simshanith/lit-ui-router/issues/2742)

### Code Refactoring

* mirror RejectType in the shared router sources and put core class checks behind one module ([#2684](https://github.com/simshanith/lit-ui-router/issues/2684)) ([386dc2d](https://github.com/simshanith/lit-ui-router/commit/386dc2d5bbd56eb9bae2e4eec60780c72c56a311)), references [#2667](https://github.com/simshanith/lit-ui-router/issues/2667)

### Performance Improvements

* **ci:** avoid duplicating test alongside test:coverage in ci:pull_request ([#2755](https://github.com/simshanith/lit-ui-router/issues/2755)) ([f1cad62](https://github.com/simshanith/lit-ui-router/commit/f1cad6265f644d4ec6f106ecf92c02824011294d))

### Build System

* drop stale overrides, knip ignores and lint disables from the exception lists ([#1909](https://github.com/simshanith/lit-ui-router/issues/1909)) ([52faefd](https://github.com/simshanith/lit-ui-router/commit/52faefd28347d7437db68607d629f5a6f02c8ad7)), references [#721](https://github.com/simshanith/lit-ui-router/issues/721) [#1448](https://github.com/simshanith/lit-ui-router/issues/1448) [#1474](https://github.com/simshanith/lit-ui-router/issues/1474) [#1534](https://github.com/simshanith/lit-ui-router/issues/1534) [#1907](https://github.com/simshanith/lit-ui-router/issues/1907) [#1901](https://github.com/simshanith/lit-ui-router/issues/1901)

<details>
<summary>Also touched this package (1)</summary>

* **www:** move the API reference to /reference/\<npm-name>/ ([#2028](https://github.com/simshanith/lit-ui-router/pull/2028))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-mobx/0.4.0/) · [Diff from 0.3.0](https://lit-ui-router.dev/releases/ui-router-mobx/diff/0.3.0...0.4.0/)

## 0.3.0 (2026-11-01)

### Features

* **ui-router-mobx:** expose the last failed transition's rejection as an observable ([#1795](https://github.com/simshanith/lit-ui-router/issues/1795)) ([6dc5fbe](https://github.com/simshanith/lit-ui-router/commit/6dc5fbe271a6dce8c4782b4130e03af86a9ff82d))
* **ui-router-mobx:** expose the pending transition as an observable ([#1787](https://github.com/simshanith/lit-ui-router/issues/1787)) ([5011f3b](https://github.com/simshanith/lit-ui-router/commit/5011f3ba342667644af877f093f1a99a89762f2b))
* **ui-router-signals:** expose the last failed transition's rejection as a signal ([#1793](https://github.com/simshanith/lit-ui-router/issues/1793)) ([c302090](https://github.com/simshanith/lit-ui-router/commit/c3020907fbb587bbf2cf925505a08d5d670e098d))

## 0.2.0 (2026-10-25)

### Features

* **ui-router-mobx:** type RouterStore's state and params through a RouteTypes interface ([#1589](https://github.com/simshanith/lit-ui-router/issues/1589)) ([95d0ffc](https://github.com/simshanith/lit-ui-router/commit/95d0ffc4aafac50285231103615976fb28b99c3d))

### Documentation

* **www:** fix install lines, stale introduction facts and add a location plugin recommendation ([#1564](https://github.com/simshanith/lit-ui-router/issues/1564)) ([f517c29](https://github.com/simshanith/lit-ui-router/commit/f517c2942f8798e5ecd14d7685757a96ce7ae8d2))

## 0.1.1 (2026-10-15)

### Features

* **lit-ui-router-mobx:** build the Lit controllers on ui-router-mobx ([#1348](https://github.com/simshanith/lit-ui-router/issues/1348)) ([560730c](https://github.com/simshanith/lit-ui-router/commit/560730c28c4927ebc60b6c22e4731883f2a8d1ba))

## 0.1.0 (2026-10-15)

### Features

* **ui-router-mobx:** add MobX bindings for @uirouter/core without Lit ([#1330](https://github.com/simshanith/lit-ui-router/issues/1330)) ([bc63999](https://github.com/simshanith/lit-ui-router/commit/bc63999c6e5c0f5ff19b28727693d23cd9084467))
* **ui-router-mobx:** wire the package into the release pipeline ([#1331](https://github.com/simshanith/lit-ui-router/issues/1331)) ([8164965](https://github.com/simshanith/lit-ui-router/commit/816496587cc89a56b4374dcaf64e27cca1c0d9f8))
