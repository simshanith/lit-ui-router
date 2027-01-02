# Changelog

Prereleases and canaries are not listed here; see [all releases](https://lit-ui-router.dev/releases/ui-router-effect/).

## 0.9.0 (2027-01-02)

<!-- notes-through: 40e1680ee2865f3fc1e1487b6a65747d75b5c4b3 -->

### Features

* **ui-router-effect:** let an app declare the type of a route snapshot's transition ([#3361](https://github.com/simshanith/lit-ui-router/issues/3361)) ([b35ebfb](https://github.com/simshanith/lit-ui-router/commit/b35ebfb1f226a6b6088199914fcb2878ba431c2a)), references [#3359](https://github.com/simshanith/lit-ui-router/issues/3359)

### Build System

* **deps:** bump `@types/node` to 26.6.12 ([#3369](https://github.com/simshanith/lit-ui-router/issues/3369)) ([31ae0ae](https://github.com/simshanith/lit-ui-router/commit/31ae0ae0368625ddd3d80fc4ac1949e9b99e5807))

### Documentation

* **ui-router-effect:** describe a declared transition beside the registry ([#3377](https://github.com/simshanith/lit-ui-router/issues/3377)) ([52b937b](https://github.com/simshanith/lit-ui-router/commit/52b937bf7ad9c4971bafbe348f2bff77e019c967)), references [#3359](https://github.com/simshanith/lit-ui-router/issues/3359)

[Release page](https://lit-ui-router.dev/releases/ui-router-effect/0.9.0/) · [Diff from 0.8.0](https://lit-ui-router.dev/releases/ui-router-effect/diff/0.8.0...0.9.0/)

## 0.8.0 (2027-01-01)

<!-- notes-through: cbf594c17d18c986520338acf31ac558f895c17f -->

### Features

* **ui-router-effect:** add clearError to dismiss errorRef's error without a navigation ([#3336](https://github.com/simshanith/lit-ui-router/issues/3336)) ([575a026](https://github.com/simshanith/lit-ui-router/commit/575a0261ce401ab4f99f7851110abcc34905c91f))
* **ui-router-effect:** add experimental provideResolve and readResolve ([#3340](https://github.com/simshanith/lit-ui-router/issues/3340)) ([cbf594c](https://github.com/simshanith/lit-ui-router/commit/cbf594c17d18c986520338acf31ac558f895c17f))
* **ui-router-effect:** read the services declared resolves need from the states ([#3334](https://github.com/simshanith/lit-ui-router/issues/3334)) ([4eb8fd7](https://github.com/simshanith/lit-ui-router/commit/4eb8fd75960c6d071673deb8b213f789317ee9fc))

### Bug Fixes

* **ui-router-effect:** report an error that settled before errorRef was first used ([#3337](https://github.com/simshanith/lit-ui-router/issues/3337)) ([239a789](https://github.com/simshanith/lit-ui-router/commit/239a789cfa47b648b40d3fd0b5caaff55ceca804))

### Documentation

* **ui-router-effect:** explain the recommended form of declaredResolves ([#3345](https://github.com/simshanith/lit-ui-router/issues/3345)) ([298b7d0](https://github.com/simshanith/lit-ui-router/commit/298b7d0144e16629b2349dc6db717d08370d3ed9))

[Release page](https://lit-ui-router.dev/releases/ui-router-effect/0.8.0/) · [Diff from 0.7.1](https://lit-ui-router.dev/releases/ui-router-effect/diff/0.7.1...0.8.0/)

## 0.7.1 (2026-12-31)

<!-- notes-through: a8a1775f6a2838b933775138f450998d066e168b -->

### Features

* **shared:** read a state's data as the type an app declares ([#3263](https://github.com/simshanith/lit-ui-router/issues/3263)) ([0dabc3f](https://github.com/simshanith/lit-ui-router/commit/0dabc3f0e0ae06b1c1d07060ce1c8a63a282eaaa)), references [#3260](https://github.com/simshanith/lit-ui-router/issues/3260)

### Bug Fixes

* **shared:** a route's `includes()` compares a null date param instead of throwing ([#3271](https://github.com/simshanith/lit-ui-router/issues/3271)) ([f050d0a](https://github.com/simshanith/lit-ui-router/commit/f050d0a19df477ce3aeeaef3a9639180a2f2e614))
* **ui-router-effect:** reject a navigation the router can't compare while a go runs ([#3261](https://github.com/simshanith/lit-ui-router/issues/3261)) ([66724c9](https://github.com/simshanith/lit-ui-router/commit/66724c9ad3c21d4aa62c911e650bbd0459058377))

### Documentation

* **ui-router-effect:** say an app can declare the type of state data ([#3289](https://github.com/simshanith/lit-ui-router/issues/3289)) ([9f88155](https://github.com/simshanith/lit-ui-router/commit/9f881551bd1bab61e62bfa761ecf26763a4122b5)), references [#3260](https://github.com/simshanith/lit-ui-router/issues/3260)

### Code Refactoring

* **ui-router-effect:** the built `dist/shared/redaction.js` and `dist/shared/router-events.js` changed, from the shared sources ([#3266](https://github.com/simshanith/lit-ui-router/issues/3266), [#3271](https://github.com/simshanith/lit-ui-router/issues/3271), [#3277](https://github.com/simshanith/lit-ui-router/issues/3277), [#3284](https://github.com/simshanith/lit-ui-router/issues/3284)). No change in behaviour or in this package's exports.

[Release page](https://lit-ui-router.dev/releases/ui-router-effect/0.7.1/) · [Diff from 0.7.0](https://lit-ui-router.dev/releases/ui-router-effect/diff/0.7.0...0.7.1/)

## 0.7.0 (2026-12-28)

<!-- notes-through: 3647e094e79c62490b3e36ab11f9a843f7bb850b -->

### Features

* **ui-router-effect:** run transition hooks and resolves as Effects ([#2517](https://github.com/simshanith/lit-ui-router/issues/2517)) ([a181038](https://github.com/simshanith/lit-ui-router/commit/a181038ef3370c7b253aad4bd6ef197a6583651d))

[Release page](https://lit-ui-router.dev/releases/ui-router-effect/0.7.0/) · [Diff from 0.6.0](https://lit-ui-router.dev/releases/ui-router-effect/diff/0.6.0...0.7.0/)

## 0.6.0 (2026-12-27)

<!-- notes-through: 26da562fec8f263cf3483cc7f620a5e261a46958 -->

### Features

* **ui-router-effect:** add go, an interruptible navigation Effect with tagged errors ([#2503](https://github.com/simshanith/lit-ui-router/issues/2503)) ([a0c1418](https://github.com/simshanith/lit-ui-router/commit/a0c1418df80c68953ad7504a534f64447927acab))
* **ui-router-effect:** bind an Effect Scope to a state's active lifetime ([#2504](https://github.com/simshanith/lit-ui-router/issues/2504)) ([adeb4ab](https://github.com/simshanith/lit-ui-router/commit/adeb4ab796410d49ef9b6cf6559e816f59288c5a)), references [#3016](https://github.com/simshanith/lit-ui-router/issues/3016)

### Bug Fixes

* **ui-router-effect:** fail go when the navigation it was ignored for fails or the router moves ([#3083](https://github.com/simshanith/lit-ui-router/issues/3083)) ([26da562](https://github.com/simshanith/lit-ui-router/commit/26da562fec8f263cf3483cc7f620a5e261a46958)), references [#3082](https://github.com/simshanith/lit-ui-router/issues/3082) [#3087](https://github.com/simshanith/lit-ui-router/issues/3087)

[Release page](https://lit-ui-router.dev/releases/ui-router-effect/0.6.0/) · [Diff from 0.5.1](https://lit-ui-router.dev/releases/ui-router-effect/diff/0.5.1...0.6.0/)

## 0.5.1 (2026-12-23)

<!-- notes-through: 19f59dd7f158764cd12817f198bdb879a4ca9599 -->

### Bug Fixes

* **ui-router-effect:** make the `@uirouter/core` peer optional ([#3011](https://github.com/simshanith/lit-ui-router/issues/3011)) ([b18e824](https://github.com/simshanith/lit-ui-router/commit/b18e8242756d4f4dc6e045b086c418e01ebc5ce5))

### Peer Dependencies

* **ui-router-effect:** the `@uirouter/core` peer is now optional (^6.0.8).

[Release page](https://lit-ui-router.dev/releases/ui-router-effect/0.5.1/) · [Diff from 0.5.0](https://lit-ui-router.dev/releases/ui-router-effect/diff/0.5.0...0.5.1/)

## 0.5.0 (2026-12-20)

<!-- notes-through: 3a14c8e95a35bb0bd7bd95f2c0d02adcecdfbc10 -->

### Bug Fixes

* **shared:** accept undefined on optional structural router members ([#2838](https://github.com/simshanith/lit-ui-router/issues/2838)) ([3a14c8e](https://github.com/simshanith/lit-ui-router/commit/3a14c8e95a35bb0bd7bd95f2c0d02adcecdfbc10)), closes [#2818](https://github.com/simshanith/lit-ui-router/issues/2818)

[Release page](https://lit-ui-router.dev/releases/ui-router-effect/0.5.0/) · [Diff from 0.4.0](https://lit-ui-router.dev/releases/ui-router-effect/diff/0.4.0...0.5.0/)

## 0.4.0 (2026-12-14)

<!-- notes-through: 8f4218fbd9aed3b977a4d83c17f82148fed816df -->

### ⚠ BREAKING CHANGES

* **ui-router-effect:** RouteSnapshot's current, params and transition are the structural
  RouterStateDeclaration (with data typed unknown), RouterParams and RouterTransition, not
  `@uirouter/core`'s types; cast to reach core's members:
  (route.current as StateDeclaration | undefined)?.url, or
  route.transition as Transition | undefined. pendingRef and errorRef are generic over the
  router: a core router's refs keep core's Transition and Rejection, and a runtime router's
  carry the runtime's. SubscriptionRef is invariant in its value type, so a variable
  annotated SubscriptionRef\<RouterTransition | undefined> does not accept a core router's
  pendingRef; annotate it with core's types or let it infer.

### Features

* **ui-router-effect:** type routeRef and the transition refs against structural router shapes ([#2762](https://github.com/simshanith/lit-ui-router/issues/2762)) ([bc8a42b](https://github.com/simshanith/lit-ui-router/commit/bc8a42bba082a3c71eab4aae8425763d680a40eb)), closes [#2744](https://github.com/simshanith/lit-ui-router/issues/2744)

### Bug Fixes

* **route-snapshot:** type the supplied params in includes(), as core does ([#2759](https://github.com/simshanith/lit-ui-router/issues/2759)) ([2a2e3ea](https://github.com/simshanith/lit-ui-router/commit/2a2e3ea2a076172f7ed8fafa7dd14765f6d950ad)), closes [#2738](https://github.com/simshanith/lit-ui-router/issues/2738)

### Code Refactoring

* mirror RejectType in the shared router sources and put core class checks behind one module ([#2684](https://github.com/simshanith/lit-ui-router/issues/2684)) ([386dc2d](https://github.com/simshanith/lit-ui-router/commit/386dc2d5bbd56eb9bae2e4eec60780c72c56a311)), references [#2667](https://github.com/simshanith/lit-ui-router/issues/2667)

### Performance Improvements

* **ci:** avoid duplicating test alongside test:coverage in ci:pull_request ([#2755](https://github.com/simshanith/lit-ui-router/issues/2755)) ([f1cad62](https://github.com/simshanith/lit-ui-router/commit/f1cad6265f644d4ec6f106ecf92c02824011294d))

### Build System

* drop stale overrides, knip ignores and lint disables from the exception lists ([#1909](https://github.com/simshanith/lit-ui-router/issues/1909)) ([52faefd](https://github.com/simshanith/lit-ui-router/commit/52faefd28347d7437db68607d629f5a6f02c8ad7)), references [#721](https://github.com/simshanith/lit-ui-router/issues/721) [#1448](https://github.com/simshanith/lit-ui-router/issues/1448) [#1474](https://github.com/simshanith/lit-ui-router/issues/1474) [#1534](https://github.com/simshanith/lit-ui-router/issues/1534) [#1907](https://github.com/simshanith/lit-ui-router/issues/1907) [#1901](https://github.com/simshanith/lit-ui-router/issues/1901)

<details>
<summary>Also touched this package (2)</summary>

* **ui-router-mobx:** type RouterStore against structural router shapes ([#2760](https://github.com/simshanith/lit-ui-router/pull/2760))
* **www:** move the API reference to /reference/\<npm-name>/ ([#2028](https://github.com/simshanith/lit-ui-router/pull/2028))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-effect/0.4.0/) · [Diff from 0.3.0](https://lit-ui-router.dev/releases/ui-router-effect/diff/0.3.0...0.4.0/)

## 0.3.0 (2026-11-01)

### Features

* **ui-router-effect:** expose the last failed transition's rejection as a SubscriptionRef ([#1794](https://github.com/simshanith/lit-ui-router/issues/1794)) ([0a3eb1e](https://github.com/simshanith/lit-ui-router/commit/0a3eb1e43b95a6a7ea54ffe7fb0d0fe4b8501ac1))
* **ui-router-effect:** expose the pending transition as a SubscriptionRef ([#1786](https://github.com/simshanith/lit-ui-router/issues/1786)) ([8e9da60](https://github.com/simshanith/lit-ui-router/commit/8e9da607b6730d01b0e62ee76de40d901a0485c3))
* **ui-router-signals:** expose the last failed transition's rejection as a signal ([#1793](https://github.com/simshanith/lit-ui-router/issues/1793)) ([c302090](https://github.com/simshanith/lit-ui-router/commit/c3020907fbb587bbf2cf925505a08d5d670e098d))

### Documentation

* fix the ui-router-effect README's changes stream and declare NavLink's locked property ([#1665](https://github.com/simshanith/lit-ui-router/issues/1665)) ([21b660c](https://github.com/simshanith/lit-ui-router/commit/21b660cdc1c9ae29c4b63e0f015fb922ca1d54b6)), references [#1663](https://github.com/simshanith/lit-ui-router/issues/1663)

## 0.2.0 (2026-10-25)

### Features

* **ui-router-effect:** type routeRef's snapshot through a RouteTypes interface ([#1590](https://github.com/simshanith/lit-ui-router/issues/1590)) ([fd082b3](https://github.com/simshanith/lit-ui-router/commit/fd082b3cac9de42233a41caa7e2aac418211c14b))

## 0.1.2 (2026-10-15)

### Documentation

* show one npm install command per block and on the home hero ([#1262](https://github.com/simshanith/lit-ui-router/issues/1262)) ([d5c4bae](https://github.com/simshanith/lit-ui-router/commit/d5c4bae96b1918ac3a131b48cd6bb2c43f9bd8f2))
* **www:** add API reference pages for the signals and ui-router-effect packages ([#1265](https://github.com/simshanith/lit-ui-router/issues/1265)) ([1cf07fd](https://github.com/simshanith/lit-ui-router/commit/1cf07fddc1269b2e8ce1cb05b2f24ffa7b14cb32))

## 0.1.1 (2026-10-13)

Documentation-only release: the README now says that lit-ui-router-effect builds its Lit controllers on ui-router-effect and re-exports `routeRef`. No code or types changed.

### Code Refactoring

* **lit-ui-router-effect:** build the Lit controllers on ui-router-effect ([#1246](https://github.com/simshanith/lit-ui-router/issues/1246)) ([b8832be](https://github.com/simshanith/lit-ui-router/commit/b8832be1be883d81eb5500b3512b4199f287bed7)), closes [#1187](https://github.com/simshanith/lit-ui-router/issues/1187) [#1245](https://github.com/simshanith/lit-ui-router/issues/1245), references [#1215](https://github.com/simshanith/lit-ui-router/issues/1215)

## 0.1.0 (2026-10-13)

### Features

* **ui-router-effect:** add Effect bindings for @uirouter/core without Lit ([#1189](https://github.com/simshanith/lit-ui-router/issues/1189)) ([9c9ce92](https://github.com/simshanith/lit-ui-router/commit/9c9ce925b8a3d5f3b6bcbbcd915fc94e4c754157))
* **ui-router-effect:** wire the package into the release pipeline ([#1216](https://github.com/simshanith/lit-ui-router/issues/1216)) ([f08ab78](https://github.com/simshanith/lit-ui-router/commit/f08ab78d421b92aca63af10cdfbc4ef6313051ce)), references [#1189](https://github.com/simshanith/lit-ui-router/issues/1189) [#1185](https://github.com/simshanith/lit-ui-router/issues/1185)

### Documentation

* badge ui-router-effect's and ui-router-signals' coverage ([#1248](https://github.com/simshanith/lit-ui-router/issues/1248)) ([870b6c8](https://github.com/simshanith/lit-ui-router/commit/870b6c868595ff8b2084b96a4bcbea3aebed09f7))
