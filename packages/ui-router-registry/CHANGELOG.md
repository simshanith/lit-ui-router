# Changelog

Prereleases and canaries are not listed here; see [all releases](https://lit-ui-router.dev/releases/ui-router-registry/).

## 0.14.0 (2027-01-02)

<!-- notes-through: 6169e121348ee7f988877b15941506b58ab26c74 -->

### ⚠ BREAKING CHANGES

* **ui-router-registry:** the ui-router-effect peer narrows from ^0.7.0 to ^0.9.0.
* **ui-router-registry:** `@uirouter/core` is now an optional peer. An app that had core
  only through this package must list it. An app without core that compiled with
  skipLibCheck had these types as any; they are now checked, so it can see type
  errors on members the stand-ins leave out, on undeclared data and on skipped
  null checks.

### Features

* **ui-router-registry:** make the `@uirouter/core` peer optional ([#3349](https://github.com/simshanith/lit-ui-router/issues/3349)) ([4556378](https://github.com/simshanith/lit-ui-router/commit/455637829d388cc0c8b0d08bb026e0b26b416a4c))
* **ui-router-registry:** read a declared transition type in route snapshots ([#3372](https://github.com/simshanith/lit-ui-router/issues/3372)) ([de64957](https://github.com/simshanith/lit-ui-router/commit/de64957ba2a69499e5e4f00e5f99f08ccaf8baf1)), references [#3359](https://github.com/simshanith/lit-ui-router/issues/3359)

### Bug Fixes

* **ui-router-registry:** fix a declaration error for apps without `strictNullChecks` ([#3363](https://github.com/simshanith/lit-ui-router/issues/3363)) ([f0b3d73](https://github.com/simshanith/lit-ui-router/commit/f0b3d73d1224951159a0a4fdc80fe76938ebd4c9))

### Build System

* **lit-ui-router-effect:** narrow the ui-router-effect peer to ^0.9.0 ([#3373](https://github.com/simshanith/lit-ui-router/issues/3373)) ([1845806](https://github.com/simshanith/lit-ui-router/commit/18458067d8c34fabb64b0ea367d97a3839251621))
* resolve floor aliases to the published packages ([#3297](https://github.com/simshanith/lit-ui-router/issues/3297)) ([9511a03](https://github.com/simshanith/lit-ui-router/commit/9511a039b26d4ebd2d7ffd3c3bae4ab61686e4fe))
* **ui-router-registry:** narrow the ui-router-effect peer to ^0.9.0 ([#3374](https://github.com/simshanith/lit-ui-router/issues/3374)) ([6169e12](https://github.com/simshanith/lit-ui-router/commit/6169e121348ee7f988877b15941506b58ab26c74))

### Peer Dependencies

* **ui-router-registry:** the `@uirouter/core` peer is now optional (^6.0.8).

[Release page](https://lit-ui-router.dev/releases/ui-router-registry/0.14.0/) · [Diff from 0.13.0](https://lit-ui-router.dev/releases/ui-router-registry/diff/0.13.0...0.14.0/)

## 0.13.0 (2026-12-31)

<!-- notes-through: a8a1775f6a2838b933775138f450998d066e168b -->

### ⚠ BREAKING CHANGES

* **ui-router-registry:** the ui-router-runtime peer narrows from ^0.9.0 to ^0.10.0.
  An app on `ui-router-runtime` upgrades the packages it uses together:
  `npm install ui-router-runtime@latest lit-ui-router@latest ui-router-registry@latest`.
  Leave out a package you don't use. `npm update` refuses. An app on `@uirouter/core` has nothing to do.

### Features

* **ui-router-registry:** re-export the root entry's types from ui-router-registry/runtime ([#3270](https://github.com/simshanith/lit-ui-router/issues/3270)) ([ac03ca5](https://github.com/simshanith/lit-ui-router/commit/ac03ca5339f1d817f2037c799152dbe9ba916809)), closes [#3092](https://github.com/simshanith/lit-ui-router/issues/3092)
* **ui-router-registry:** read a snapshot's data as the type an app declares ([#3294](https://github.com/simshanith/lit-ui-router/issues/3294)) ([cf30925](https://github.com/simshanith/lit-ui-router/commit/cf30925ae41841f8752b214facec532a9dea2d4d)), references [#3260](https://github.com/simshanith/lit-ui-router/issues/3260)

### Bug Fixes

* **ui-router-registry:** let functions that return a route snapshot emit declarations ([#3275](https://github.com/simshanith/lit-ui-router/issues/3275)) ([520201d](https://github.com/simshanith/lit-ui-router/commit/520201d20fe1b4eee207ed9754998cd94ab4e92f))
  - A snapshot narrowed by `includes(name)` now fits `Record<string, unknown>`, so an
    overload that tests for that can pick its other branch.

### Build System

* **lit-ui-router:** narrow the ui-router-runtime peer to ^0.10.0 ([#3296](https://github.com/simshanith/lit-ui-router/issues/3296)) ([45f91ce](https://github.com/simshanith/lit-ui-router/commit/45f91ce3f6d0385f20717ab8a7d90002fa9a2332))

[Release page](https://lit-ui-router.dev/releases/ui-router-registry/0.13.0/) · [Diff from 0.12.0](https://lit-ui-router.dev/releases/ui-router-registry/diff/0.12.0...0.13.0/)

## 0.12.0 (2026-12-30)

<!-- notes-through: 9e0f9a9b03ec494006e924dfb63c718be8f7548b -->

### ⚠ BREAKING CHANGES

* **ui-router-registry:** the ui-router-runtime peer narrows from ^0.8.0 to ^0.9.0.

### Build System

* **lit-ui-router:** narrow the ui-router-runtime peer to ^0.9.0 ([#3229](https://github.com/simshanith/lit-ui-router/issues/3229)) ([13a2514](https://github.com/simshanith/lit-ui-router/commit/13a25141f6c4d3ac7c9c99c9b56c6d4d0aeb84e2))

[Release page](https://lit-ui-router.dev/releases/ui-router-registry/0.12.0/) · [Diff from 0.11.0](https://lit-ui-router.dev/releases/ui-router-registry/diff/0.11.0...0.12.0/)

## 0.11.0 (2026-12-28)

<!-- notes-through: 9a05b37db306ce2b511c8bdbaf3c605c1da24b59 -->

### ⚠ BREAKING CHANGES

* **ui-router-registry:** the ui-router-effect peer narrows from ^0.6.0 to ^0.7.0.

### Build System

* **lit-ui-router-effect:** narrow the ui-router-effect peer to ^0.7.0 ([#3195](https://github.com/simshanith/lit-ui-router/issues/3195)) ([5030d33](https://github.com/simshanith/lit-ui-router/commit/5030d3313b3254f81b8e6a407495669c1d07bf62))

[Release page](https://lit-ui-router.dev/releases/ui-router-registry/0.11.0/) · [Diff from 0.10.0](https://lit-ui-router.dev/releases/ui-router-registry/diff/0.10.0...0.11.0/)

## 0.10.0 (2026-12-27)

<!-- notes-through: 357b7499f18d034e2df88ce9e4fbd4f1dd74009d -->

### ⚠ BREAKING CHANGES

* **ui-router-registry:** the ui-router-effect peer narrows from ^0.5.0 to ^0.6.0.
* **ui-router-registry:** the ui-router-runtime peer narrows from ^0.7.0 to ^0.8.0.

### Build System

* **lit-ui-router-effect:** narrow the ui-router-effect peer to ^0.6.0 ([#3132](https://github.com/simshanith/lit-ui-router/issues/3132)) ([eab38b3](https://github.com/simshanith/lit-ui-router/commit/eab38b3b4fc241a3ea1d209069cede5665039ca7))
* **lit-ui-router:** narrow the ui-router-runtime peer to ^0.8.0 ([#3133](https://github.com/simshanith/lit-ui-router/issues/3133)) ([ff3ec52](https://github.com/simshanith/lit-ui-router/commit/ff3ec521730658fe9538dd55993a48dcd2139842))

<details>
<summary>Also touched this package (1)</summary>

* **ui-router-effect:** add go, an interruptible navigation Effect with tagged errors ([#2503](https://github.com/simshanith/lit-ui-router/pull/2503))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-registry/0.10.0/) · [Diff from 0.9.0](https://lit-ui-router.dev/releases/ui-router-registry/diff/0.9.0...0.10.0/)

## 0.9.0 (2026-12-24)

<!-- notes-through: adeb4ab796410d49ef9b6cf6559e816f59288c5a -->

### Features

* **ui-router-registry:** type a ui-router-runtime router's state service ([#3056](https://github.com/simshanith/lit-ui-router/issues/3056)) ([72b8e96](https://github.com/simshanith/lit-ui-router/commit/72b8e96f6b767304f05a999fe9c66056b7fe19c6)), references [#2843](https://github.com/simshanith/lit-ui-router/issues/2843) [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)

### Peer Dependencies

* **ui-router-registry:** adds the optional ui-router-runtime peer at ^0.7.0.

[Release page](https://lit-ui-router.dev/releases/ui-router-registry/0.9.0/) · [Diff from 0.8.0](https://lit-ui-router.dev/releases/ui-router-registry/diff/0.8.0...0.9.0/)

## 0.8.0 (2026-12-21)

<!-- notes-through: 8b87ab7c0c2c64296bed85b6440f6bc35b00786b -->

### ⚠ BREAKING CHANGES

* **ui-router-registry:** the ui-router-effect peer narrows from ^0.4.0 to ^0.5.0.
* **ui-router-registry:** the ui-router-mobx peer narrows from ^0.3.0 || ^0.4.0 to ^0.5.0.
* **ui-router-registry:** the ui-router-signals peer narrows from ^0.4.0 to ^0.5.0.

### Build System

* **lit-ui-router-effect:** narrow the ui-router-effect peer to ^0.5.0 ([#2876](https://github.com/simshanith/lit-ui-router/issues/2876)) ([2c7631c](https://github.com/simshanith/lit-ui-router/commit/2c7631c28c338254df9867824289e950a2f06bad))
* **lit-ui-router-signals:** narrow the ui-router-signals peer to ^0.5.0 ([#2877](https://github.com/simshanith/lit-ui-router/issues/2877)) ([a012878](https://github.com/simshanith/lit-ui-router/commit/a012878b4c3126b8f42e6fe150fe0ccdbe1897b5))
* **ui-router-registry:** narrow the ui-router-mobx peer to ^0.5.0 ([#2878](https://github.com/simshanith/lit-ui-router/issues/2878)) ([8b87ab7](https://github.com/simshanith/lit-ui-router/commit/8b87ab7c0c2c64296bed85b6440f6bc35b00786b))
* **ui-router-registry:** prove the ui-router-mobx 0.4 leg with its own floor alias ([#2864](https://github.com/simshanith/lit-ui-router/issues/2864)) ([f8c26bb](https://github.com/simshanith/lit-ui-router/commit/f8c26bb55a69cd17b6d246bf720d81884a7a23f6)), references [#2858](https://github.com/simshanith/lit-ui-router/issues/2858)

<details>
<summary>Also touched this package (1)</summary>

* **lit-ui-router-mobx:** keep core's Transition and Rejection on RouterReactionController ([#2767](https://github.com/simshanith/lit-ui-router/pull/2767))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-registry/0.8.0/) · [Diff from 0.7.0](https://lit-ui-router.dev/releases/ui-router-registry/diff/0.7.0...0.8.0/)

## 0.7.0 (2026-12-15)

<!-- notes-through: 704e24d9d614487e3e5743c08dc8520daebea2e7 -->

### ⚠ BREAKING CHANGES

* **ui-router-registry:** the ui-router-effect peer narrows from ^0.3.0 to ^0.4.0.
* **ui-router-registry:** the ui-router-signals peer narrows from ^0.3.0 to ^0.4.0.

### Bug Fixes

* **ui-router-registry:** accept ui-router-mobx 0.4 alongside 0.3 ([#2801](https://github.com/simshanith/lit-ui-router/issues/2801)) ([704e24d](https://github.com/simshanith/lit-ui-router/commit/704e24d9d614487e3e5743c08dc8520daebea2e7))

### Peer Dependencies

* **ui-router-registry:** the ui-router-mobx peer widens from ^0.3.0 to ^0.3.0 || ^0.4.0.

<details>
<summary>Also touched this package (3)</summary>

* **lit-ui-router-effect:** take ui-router-effect 0.4's structural RouteSnapshot ([#2766](https://github.com/simshanith/lit-ui-router/pull/2766))
* **lit-ui-router-signals:** keep core's Transition and Rejection on RouterSignalController ([#2765](https://github.com/simshanith/lit-ui-router/pull/2765))
* **ui-router-mobx:** type RouterStore against structural router shapes ([#2760](https://github.com/simshanith/lit-ui-router/pull/2760))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-registry/0.7.0/) · [Diff from 0.6.0](https://lit-ui-router.dev/releases/ui-router-registry/diff/0.6.0...0.7.0/)

## 0.6.0 (2026-12-06)

<!-- notes-through: 872ab9a1fc7cb470a36130c8274f99c243285dad -->

### Features

* **ui-router-registry:** infer params from a urlPattern() url's literal ([#2591](https://github.com/simshanith/lit-ui-router/issues/2591)) ([3b323cb](https://github.com/simshanith/lit-ui-router/commit/3b323cbcce2aa2846c4ed03fcf0b1170742c61a5)), references [#2274](https://github.com/simshanith/lit-ui-router/issues/2274) [#2577](https://github.com/simshanith/lit-ui-router/issues/2577)

[Release page](https://lit-ui-router.dev/releases/ui-router-registry/0.6.0/) · [Diff from 0.5.0](https://lit-ui-router.dev/releases/ui-router-registry/diff/0.5.0...0.6.0/)

## 0.5.0 (2026-11-30)

<!-- notes-through: 4b155c8f9b32163b0a65682720b7310b1f8a6eab -->

### ⚠ BREAKING CHANGES

* **ui-router-registry:** a param whose default is a function returning null now
  reads back, and takes, null as core does.
* **ui-router-registry:** ResolvedParamsOf (and the reactive packages' narrowed
  snapshot.params) for a state that redeclares an ancestor's param now types it
  as the state's own declaration instead of the intersection of all of them.
* **ui-router-registry:** a query param in core's auto array mode (its name does
  not end in `[]` and its config does not set `array` to `true` or `false`) now
  takes one value or an array. One declared `array: 'auto'` reads back as one
  value or an array, as core returns it, so code that read it as a single value
  has to narrow. ([#2472](https://github.com/simshanith/lit-ui-router/issues/2472))
* **ui-router-registry:** an array path param whose type matches an empty url
  segment (untyped, or `string`, `path`, `json`, `any`, `query` or `hash`) now
  reads back as an array or `undefined`, unless a default fills it in. A default
  that is, or returns, `undefined` counts as no default, so a query param with
  one is optional to read. ([#2421](https://github.com/simshanith/lit-ui-router/issues/2421))

### Features

* **ui-router-registry:** type auto-mode query params as a value or an array ([#2472](https://github.com/simshanith/lit-ui-router/issues/2472)) ([9c12f3b](https://github.com/simshanith/lit-ui-router/commit/9c12f3b983d574bf2f5a203cb57e410f49669475)), closes [#2392](https://github.com/simshanith/lit-ui-router/issues/2392)

### Bug Fixes

* **ui-router-registry:** read a redeclared param back as its nearest declaration ([#2481](https://github.com/simshanith/lit-ui-router/issues/2481)) ([4b155c8](https://github.com/simshanith/lit-ui-router/commit/4b155c8f9b32163b0a65682720b7310b1f8a6eab)), closes [#2475](https://github.com/simshanith/lit-ui-router/issues/2475)
* **ui-router-registry:** type an empty array path param as undefined on read-back ([#2421](https://github.com/simshanith/lit-ui-router/issues/2421)) ([4e5a730](https://github.com/simshanith/lit-ui-router/commit/4e5a7309d46322591edf15076da8eae9cd807f8d))
* **ui-router-registry:** type null for a default function that returns null ([#2478](https://github.com/simshanith/lit-ui-router/issues/2478)) ([cff3737](https://github.com/simshanith/lit-ui-router/commit/cff3737a1e9d798b7c66e07ddbe1a7ceb10594e4))

<details>
<summary>Also touched this package (1)</summary>

* **www:** build the ui-router-registry page from its README ([#2374](https://github.com/simshanith/lit-ui-router/pull/2374))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-registry/0.5.0/) · [Diff from 0.4.2](https://lit-ui-router.dev/releases/ui-router-registry/diff/0.4.2...0.5.0/)

## 0.4.2 (2026-11-22)

### Bug Fixes

* **ui-router-registry:** read url params the way core's UrlMatcher does ([#2361](https://github.com/simshanith/lit-ui-router/issues/2361)) ([d8fad4b](https://github.com/simshanith/lit-ui-router/commit/d8fad4b8967fcf6204b5ecdccedbb46123172022))

  `ParamsOf` keys change wherever the old scanner misread a url, so code that compiled against the wrong keys can stop compiling:

  - a catch-all `*path` param is now a key, and required in `go()`;
  - params inside a segment (`/item-:itemId`, `/raw/{rest:[^/]*}`) are now keys, and required;
  - `:docId.json` yields `docId` instead of `docId.json`, and `{from}-{to}` yields `from` and `to`;
  - in a query, `?b=c` yields `b` and `c`, and `?:page` yields `page`;
  - `{n: int}` types `n` as `number` instead of `string`.

* **ui-router-registry:** type array params as arrays ([#2358](https://github.com/simshanith/lit-ui-router/issues/2358)) ([1ae8af3](https://github.com/simshanith/lit-ui-router/commit/1ae8af33714b9714fbd4c1130cddc7895541c191)), closes [#2361](https://github.com/simshanith/lit-ui-router/issues/2361)

  A param declared `array: true`, or a `name[]` id whose config leaves `array` unset, now reads back as an array (`T[]`) instead of `T`, so code that read it as a single value stops compiling. `go()`, `href()` and sref params take one value or an array, readonly arrays included.

### Documentation

* add plain-language opening sentences to package pages and READMEs ([#2315](https://github.com/simshanith/lit-ui-router/issues/2315)) ([7e298d1](https://github.com/simshanith/lit-ui-router/commit/7e298d119ce5acc6678a58bb83bfc49f820964e0))

[Release page](https://lit-ui-router.dev/releases/ui-router-registry/0.4.2/) · [Diff from 0.4.1](https://lit-ui-router.dev/releases/ui-router-registry/diff/0.4.1...0.4.2/)

## 0.4.1 (2026-11-13)

### Build System

* drop stale overrides, knip ignores and lint disables from the exception lists ([#1909](https://github.com/simshanith/lit-ui-router/issues/1909)) ([52faefd](https://github.com/simshanith/lit-ui-router/commit/52faefd28347d7437db68607d629f5a6f02c8ad7)), references [#721](https://github.com/simshanith/lit-ui-router/issues/721) [#1448](https://github.com/simshanith/lit-ui-router/issues/1448) [#1474](https://github.com/simshanith/lit-ui-router/issues/1474) [#1534](https://github.com/simshanith/lit-ui-router/issues/1534) [#1907](https://github.com/simshanith/lit-ui-router/issues/1907) [#1901](https://github.com/simshanith/lit-ui-router/issues/1901)
* **lint:** type-check opted-in Markdown ts blocks on the TypeScript 7.1 API ([#1663](https://github.com/simshanith/lit-ui-router/issues/1663)) ([1ee0ce3](https://github.com/simshanith/lit-ui-router/commit/1ee0ce3464c1a66d3d4655e10c4ef17eab936566))

### Documentation

* **ui-router-registry:** stop naming the optional peers' range in prose ([#1826](https://github.com/simshanith/lit-ui-router/issues/1826)) ([0855342](https://github.com/simshanith/lit-ui-router/commit/0855342d60613e49c9e2d9d51f3726f7f46d0c03))

<details>
<summary>Also touched this package (2)</summary>

* **lit-ui-router:** add uiViewProps beside a deprecated _uiViewProps ([#2071](https://github.com/simshanith/lit-ui-router/pull/2071))
* **www:** move the API reference to /reference/\<npm-name>/ ([#2028](https://github.com/simshanith/lit-ui-router/pull/2028))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-registry/0.4.1/) · [Diff from 0.4.0](https://lit-ui-router.dev/releases/ui-router-registry/diff/0.4.0...0.4.1/)

## 0.4.0 (2026-11-02)

### Features

* **lit-ui-router-effect:** require ui-router-effect 0.3 ([#1801](https://github.com/simshanith/lit-ui-router/issues/1801)) ([f89f6b3](https://github.com/simshanith/lit-ui-router/commit/f89f6b352c10077b69870fb34568f1343a61eaad))
* **lit-ui-router-mobx:** require ui-router-mobx 0.3 ([#1802](https://github.com/simshanith/lit-ui-router/issues/1802)) ([7745244](https://github.com/simshanith/lit-ui-router/commit/77452443cab7120ddfaff1125f23b0e8cf56e40a))
* **lit-ui-router-signals:** require ui-router-signals 0.3 ([#1800](https://github.com/simshanith/lit-ui-router/issues/1800)) ([ea4ef1d](https://github.com/simshanith/lit-ui-router/commit/ea4ef1d5df9adb6a9c4d6499f722d80f52bfd63c))

## 0.3.0 (2026-10-29)

### Features

* **lit-ui-router:** add TypedLitStateDeclaration to check state tables without inferring render() ([#1615](https://github.com/simshanith/lit-ui-router/issues/1615)) ([a270950](https://github.com/simshanith/lit-ui-router/commit/a270950a2534a04c9803884de3c2d51cfd852614)), references [#1448](https://github.com/simshanith/lit-ui-router/issues/1448)
* **ui-router-registry:** export a check for states that collide across modules ([#1627](https://github.com/simshanith/lit-ui-router/issues/1627)) ([88b6ce3](https://github.com/simshanith/lit-ui-router/commit/88b6ce31414b2d2fcd7cf05c1d79b070998c235c))
* **ui-router-registry:** make TypedStateService assignable to StateService ([#1624](https://github.com/simshanith/lit-ui-router/issues/1624)) ([869fae2](https://github.com/simshanith/lit-ui-router/commit/869fae23de2bfc3e73acee7829a0f1c98ea2dcfb)), references [#1525](https://github.com/simshanith/lit-ui-router/issues/1525)
* **ui-router-registry:** register states per module through a name-keyed interface ([#1626](https://github.com/simshanith/lit-ui-router/issues/1626)) ([df5646c](https://github.com/simshanith/lit-ui-router/commit/df5646c82d382f661a660624979f79fe8676fd65))

## 0.2.0 (2026-10-26)

### Features

* **lit-ui-router-effect:** ui-router-effect 0.2 as a peer ([#1598](https://github.com/simshanith/lit-ui-router/issues/1598)) ([2432d40](https://github.com/simshanith/lit-ui-router/commit/2432d40a690c2472e5352d5a1eeb1f830417ade3))
* **lit-ui-router-mobx:** ui-router-mobx 0.2 as a peer ([#1600](https://github.com/simshanith/lit-ui-router/issues/1600)) ([d1710bb](https://github.com/simshanith/lit-ui-router/commit/d1710bbd1cc9644ab4186640640a81f8de58a5a2))
* **lit-ui-router-signals:** ui-router-signals 0.2 as a peer ([#1599](https://github.com/simshanith/lit-ui-router/issues/1599)) ([9b74380](https://github.com/simshanith/lit-ui-router/commit/9b74380a616fdc5fa30f4ed95e36b56066e85dfc))
* **ui-router-registry:** fill the signals, effect and mobx RouteTypes from subpaths ([#1606](https://github.com/simshanith/lit-ui-router/issues/1606)) ([da19a60](https://github.com/simshanith/lit-ui-router/commit/da19a60f44588f334e3a0bd8933b82f562fbfae8)), references [#1605](https://github.com/simshanith/lit-ui-router/issues/1605)
* **ui-router-registry:** type TypedStateService's reload over registered names ([#1607](https://github.com/simshanith/lit-ui-router/issues/1607)) ([317e2f5](https://github.com/simshanith/lit-ui-router/commit/317e2f5869fbc689983a4fff8d657e7359adc4ee))

## 0.1.1 (2026-10-24)

### Bug Fixes

* **ui-router-registry:** accept the bare self ref '.' in TypedStateService ([#1591](https://github.com/simshanith/lit-ui-router/issues/1591)) ([ee48fde](https://github.com/simshanith/lit-ui-router/commit/ee48fdec9211478daa0ab76e35c5767929f2f079)), closes [#1582](https://github.com/simshanith/lit-ui-router/issues/1582)
* **ui-router-registry:** type a value: null default as null on url and typed params ([#1592](https://github.com/simshanith/lit-ui-router/issues/1592)) ([124d970](https://github.com/simshanith/lit-ui-router/commit/124d9704a2d948dd56e432959bb5c21e79c033e6)), closes [#1583](https://github.com/simshanith/lit-ui-router/issues/1583)

## 0.1.0 (2026-10-24)

### Features

* **ui-router-registry:** add typed state names and params for @uirouter/core ([#1441](https://github.com/simshanith/lit-ui-router/issues/1441)) ([5b82c4d](https://github.com/simshanith/lit-ui-router/commit/5b82c4d02bf2bd73a0e881d0c6690258e63989ac)), references [#1306](https://github.com/simshanith/lit-ui-router/issues/1306) [#1306](https://github.com/simshanith/lit-ui-router/issues/1306)
* **ui-router-registry:** wire the package into the release pipeline ([#1446](https://github.com/simshanith/lit-ui-router/issues/1446)) ([629930a](https://github.com/simshanith/lit-ui-router/commit/629930a229b91a1c115fd1463db916d395d03710))

### Documentation

* **ui-router-registry:** drop the rc tag from the install line ([#1575](https://github.com/simshanith/lit-ui-router/issues/1575)) ([7e14c04](https://github.com/simshanith/lit-ui-router/commit/7e14c04a2c57587f63744511492b3ec5a98e7861))
