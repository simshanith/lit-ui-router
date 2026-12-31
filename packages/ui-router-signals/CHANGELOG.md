# Changelog

Prereleases and canaries are not listed here; see [all releases](https://lit-ui-router.dev/releases/ui-router-signals/).

## 0.5.1 (2026-12-31)

<!-- notes-through: a8a1775f6a2838b933775138f450998d066e168b -->

### Features

* **shared:** read a state's data as the type an app declares ([#3263](https://github.com/simshanith/lit-ui-router/issues/3263)) ([0dabc3f](https://github.com/simshanith/lit-ui-router/commit/0dabc3f0e0ae06b1c1d07060ce1c8a63a282eaaa)), references [#3260](https://github.com/simshanith/lit-ui-router/issues/3260)

### Bug Fixes

* **shared:** a route's `includes()` compares a null date param instead of throwing ([#3271](https://github.com/simshanith/lit-ui-router/issues/3271)) ([f050d0a](https://github.com/simshanith/lit-ui-router/commit/f050d0a19df477ce3aeeaef3a9639180a2f2e614))
* **ui-router-signals:** make the `@uirouter/core` peer optional ([#3267](https://github.com/simshanith/lit-ui-router/issues/3267)) ([8d49a5c](https://github.com/simshanith/lit-ui-router/commit/8d49a5cfb95e51b2d08e3b148fa563267938fcaf)), closes [#2909](https://github.com/simshanith/lit-ui-router/issues/2909)
  - An app that imports `@uirouter/core` must list it in its own dependencies.
    npm and bun no longer install it for this package, and upgrading with npm
    removes it if nothing else needs it.

### Documentation

* **ui-router-signals:** say an app can declare the type of state data ([#3287](https://github.com/simshanith/lit-ui-router/issues/3287)) ([f452041](https://github.com/simshanith/lit-ui-router/commit/f45204127e91a82cfc54582c03218464fde81458)), references [#3260](https://github.com/simshanith/lit-ui-router/issues/3260)

### Peer Dependencies

* **ui-router-signals:** the `@uirouter/core` peer is now optional (^6.0.8).

[Release page](https://lit-ui-router.dev/releases/ui-router-signals/0.5.1/) · [Diff from 0.5.0](https://lit-ui-router.dev/releases/ui-router-signals/diff/0.5.0...0.5.1/)

## 0.5.0 (2026-12-20)

<!-- notes-through: 3a14c8e95a35bb0bd7bd95f2c0d02adcecdfbc10 -->

### Bug Fixes

* **shared:** accept undefined on optional structural router members ([#2838](https://github.com/simshanith/lit-ui-router/issues/2838)) ([3a14c8e](https://github.com/simshanith/lit-ui-router/commit/3a14c8e95a35bb0bd7bd95f2c0d02adcecdfbc10)), closes [#2818](https://github.com/simshanith/lit-ui-router/issues/2818)

[Release page](https://lit-ui-router.dev/releases/ui-router-signals/0.5.0/) · [Diff from 0.4.0](https://lit-ui-router.dev/releases/ui-router-signals/diff/0.4.0...0.5.0/)

## 0.4.0 (2026-12-14)

<!-- notes-through: 8f4218fbd9aed3b977a4d83c17f82148fed816df -->

### ⚠ BREAKING CHANGES

* **ui-router-signals:** RouterSignals is generic over its transition and rejection. A bare
  RouterSignals annotation, or a new RouterSignals(), types transition, pending and error
  as the structural RouterTransition and RouterRejection, not `@uirouter/core`'s Transition
  and Rejection. Annotate RouterSignals\<Transition, Rejection> (or write
  new RouterSignals\<Transition, Rejection>()) to keep core's members on those three
  signals, as the hellogalaxy-signals example must when it moves to this release. The
  current signal and RouteSnapshot's current, params and transition are the structural
  RouterStateDeclaration (with data typed unknown), RouterParams and RouterTransition for
  every RouterSignals, and that annotation leaves them unchanged. To reach a member of core's
  StateDeclaration or Transition, annotate it:
  (signals.current.get() as StateDeclaration | undefined)?.url, or
  route.transition as Transition | undefined. The transition signal already carries the
  annotated Transition.
* **ui-router-signals:** the signal-polyfill peer rises from ^0.2.0 to ^0.2.2.

### Features

* **ui-router-signals:** type RouterSignals against structural router shapes ([#2761](https://github.com/simshanith/lit-ui-router/issues/2761)) ([21e9770](https://github.com/simshanith/lit-ui-router/commit/21e97701ef2b2793acddb77fe9c9e2116dac6a0c)), closes [#2743](https://github.com/simshanith/lit-ui-router/issues/2743) [#2697](https://github.com/simshanith/lit-ui-router/issues/2697), references [#2697](https://github.com/simshanith/lit-ui-router/issues/2697)

### Bug Fixes

* **route-snapshot:** type the supplied params in includes(), as core does ([#2759](https://github.com/simshanith/lit-ui-router/issues/2759)) ([2a2e3ea](https://github.com/simshanith/lit-ui-router/commit/2a2e3ea2a076172f7ed8fafa7dd14765f6d950ad)), closes [#2738](https://github.com/simshanith/lit-ui-router/issues/2738)

### Code Refactoring

* mirror RejectType in the shared router sources and put core class checks behind one module ([#2684](https://github.com/simshanith/lit-ui-router/issues/2684)) ([386dc2d](https://github.com/simshanith/lit-ui-router/commit/386dc2d5bbd56eb9bae2e4eec60780c72c56a311)), references [#2667](https://github.com/simshanith/lit-ui-router/issues/2667)

### Performance Improvements

* **ci:** avoid duplicating test alongside test:coverage in ci:pull_request ([#2755](https://github.com/simshanith/lit-ui-router/issues/2755)) ([f1cad62](https://github.com/simshanith/lit-ui-router/commit/f1cad6265f644d4ec6f106ecf92c02824011294d))

### Build System

* drop stale overrides, knip ignores and lint disables from the exception lists ([#1909](https://github.com/simshanith/lit-ui-router/issues/1909)) ([52faefd](https://github.com/simshanith/lit-ui-router/commit/52faefd28347d7437db68607d629f5a6f02c8ad7)), references [#721](https://github.com/simshanith/lit-ui-router/issues/721) [#1448](https://github.com/simshanith/lit-ui-router/issues/1448) [#1474](https://github.com/simshanith/lit-ui-router/issues/1474) [#1534](https://github.com/simshanith/lit-ui-router/issues/1534) [#1907](https://github.com/simshanith/lit-ui-router/issues/1907) [#1901](https://github.com/simshanith/lit-ui-router/issues/1901)

<details>
<summary>Also touched this package (4)</summary>

* **ui-router-mobx:** type RouterStore against structural router shapes ([#2760](https://github.com/simshanith/lit-ui-router/pull/2760))
* **ui-router-runtime:** move StateObject.parameters() and parameter() to compat ([#2727](https://github.com/simshanith/lit-ui-router/pull/2727))
* **ui-router-runtime:** extract the headless runtime into its own package ([#2690](https://github.com/simshanith/lit-ui-router/pull/2690))
* **www:** move the API reference to /reference/\<npm-name>/ ([#2028](https://github.com/simshanith/lit-ui-router/pull/2028))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-signals/0.4.0/) · [Diff from 0.3.0](https://lit-ui-router.dev/releases/ui-router-signals/diff/0.3.0...0.4.0/)

## 0.3.0 (2026-11-01)

### Features

* **ui-router-signals:** expose the last failed transition's rejection as a signal ([#1793](https://github.com/simshanith/lit-ui-router/issues/1793)) ([c302090](https://github.com/simshanith/lit-ui-router/commit/c3020907fbb587bbf2cf925505a08d5d670e098d))
* **ui-router-signals:** expose the pending transition as a signal ([#1785](https://github.com/simshanith/lit-ui-router/issues/1785)) ([2d71915](https://github.com/simshanith/lit-ui-router/commit/2d71915147bc898a2475a7d1e39accf07200d6b5))

## 0.2.0 (2026-10-25)

### Features

* **ui-router-signals:** type RouterSignals' route through a RouteTypes interface ([#1588](https://github.com/simshanith/lit-ui-router/issues/1588)) ([0d9ea48](https://github.com/simshanith/lit-ui-router/commit/0d9ea48a19839b88cd42e89b280c564e869aa70e))

## 0.1.1 (2026-10-15)

### Documentation

* show one npm install command per block and on the home hero ([#1262](https://github.com/simshanith/lit-ui-router/issues/1262)) ([d5c4bae](https://github.com/simshanith/lit-ui-router/commit/d5c4bae96b1918ac3a131b48cd6bb2c43f9bd8f2))
* **www:** add API reference pages for the signals and ui-router-effect packages ([#1265](https://github.com/simshanith/lit-ui-router/issues/1265)) ([1cf07fd](https://github.com/simshanith/lit-ui-router/commit/1cf07fddc1269b2e8ce1cb05b2f24ffa7b14cb32))

## 0.1.0 (2026-10-13)

### Features

* **signals:** sketch framework-agnostic ui-router-signals, Lit controllers and a sample app spike ([#1159](https://github.com/simshanith/lit-ui-router/issues/1159)) ([147a03e](https://github.com/simshanith/lit-ui-router/commit/147a03e9c407cf182c1b3f1945c3d24c2dc3a30a)), references [#1157](https://github.com/simshanith/lit-ui-router/issues/1157) [#1157](https://github.com/simshanith/lit-ui-router/issues/1157)
* **ui-router-signals:** wire the package into the release pipeline ([#1214](https://github.com/simshanith/lit-ui-router/issues/1214)) ([f7f6086](https://github.com/simshanith/lit-ui-router/commit/f7f6086d7a8b37b5b3eb0ce4ed4bf6438e2580f3)), references [#1212](https://github.com/simshanith/lit-ui-router/issues/1212) [#1185](https://github.com/simshanith/lit-ui-router/issues/1185)

### Documentation

* badge ui-router-effect's and ui-router-signals' coverage ([#1248](https://github.com/simshanith/lit-ui-router/issues/1248)) ([870b6c8](https://github.com/simshanith/lit-ui-router/commit/870b6c868595ff8b2084b96a4bcbea3aebed09f7))
