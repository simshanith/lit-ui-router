# Changelog

Prereleases and canaries are not listed here; see [all releases](https://lit-ui-router.dev/releases/lit-ui-router-ssr/).

## 0.19.0 (2027-01-02)

<!-- notes-through: a536d4d2526c69cc583233b00a1830503868ea63 -->

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** the ui-router-server peer narrows from ^0.17.0 to ^0.18.0.

### Features

* **lit-ui-router-ssr:** make the `@uirouter/core` peer optional ([#3318](https://github.com/simshanith/lit-ui-router/issues/3318)) ([83c7dbc](https://github.com/simshanith/lit-ui-router/commit/83c7dbc354ae4e58f5055fc1bd98e32be2b917cf)), references [#3316](https://github.com/simshanith/lit-ui-router/issues/3316) [#2907](https://github.com/simshanith/lit-ui-router/issues/2907)
* **lit-ui-router-ssr:** narrow the ui-router-server peer to ^0.18.0 ([#3360](https://github.com/simshanith/lit-ui-router/issues/3360)) ([40e1680](https://github.com/simshanith/lit-ui-router/commit/40e1680ee2865f3fc1e1487b6a65747d75b5c4b3))
* **ui-router-server:** default SeedOptions to the structural transition type ([#3314](https://github.com/simshanith/lit-ui-router/issues/3314)) ([95d56ff](https://github.com/simshanith/lit-ui-router/commit/95d56fff0d115ab7556ed21e2434fa4abcfc8685)), references [#2916](https://github.com/simshanith/lit-ui-router/issues/2916)

### Build System

* **lit-ui-router-ssr:** build types before docs:api ([#3379](https://github.com/simshanith/lit-ui-router/issues/3379)) ([3428ecd](https://github.com/simshanith/lit-ui-router/commit/3428ecd63d124d02a2f33603e30e72968baed819))

### Peer Dependencies

* **lit-ui-router-ssr:** the `@uirouter/core` peer is now optional (^6.0.8).

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-ssr/0.19.0/) · [Diff from 0.18.0](https://lit-ui-router.dev/releases/lit-ui-router-ssr/diff/0.18.0...0.19.0/)

## 0.18.0 (2026-12-28)

<!-- notes-through: 5b81e83c32ee6c0501ed27f71c58a7af31d7287d -->

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** `renderToString()` throws when its template is a string, a `String` object, a
  promise or a `hono/jsx` element, each of which it used to write as text. Pass a lit template; a string
  or a hono element is already html and needs no render.
* **lit-ui-router-ssr:** `prerender()` fails the build, naming the hook and the page, when a hook
  returns an array that holds a promise or hono html, or a web `ReadableStream`. These used to be
  written wrong with no error. Await each item, and return one element, fragment or `html` result
  around the items.

### Features

* **lit-ui-router-ssr:** accept a hono JSX element from template, renderShell, head and document ([#3177](https://github.com/simshanith/lit-ui-router/issues/3177)) ([ae41184](https://github.com/simshanith/lit-ui-router/commit/ae411841a1f1344250ea43f4de55039f75c2b685)), closes [#3167](https://github.com/simshanith/lit-ui-router/issues/3167)
* **lit-ui-router-ssr:** fill each prerendered page's head from the default Vite document ([#3149](https://github.com/simshanith/lit-ui-router/issues/3149)) ([181ae76](https://github.com/simshanith/lit-ui-router/commit/181ae7671f45f6554ac46674ecea2390df36b3f2)), closes [#2134](https://github.com/simshanith/lit-ui-router/issues/2134), references [#3157](https://github.com/simshanith/lit-ui-router/issues/3157)
* **lit-ui-router-ssr:** let prerender's template return a string ([#3148](https://github.com/simshanith/lit-ui-router/issues/3148)) ([b0f34ce](https://github.com/simshanith/lit-ui-router/commit/b0f34ce116b2098301d95e9f5ed531cf50392882)), closes [#2133](https://github.com/simshanith/lit-ui-router/issues/2133)
* **lit-ui-router-ssr:** let template return a promise ([#3164](https://github.com/simshanith/lit-ui-router/issues/3164)) ([4fd2b28](https://github.com/simshanith/lit-ui-router/commit/4fd2b28a39f71c3e7ed698c41ec726aca2475c44))

### Bug Fixes

* **lit-ui-router-ssr:** accept a String object returned by document ([#3168](https://github.com/simshanith/lit-ui-router/issues/3168)) ([7b4ee9c](https://github.com/simshanith/lit-ui-router/commit/7b4ee9c48f2bbf6b3c39b23f42c7856163ed3e91)), references [#3163](https://github.com/simshanith/lit-ui-router/issues/3163)
* **lit-ui-router-ssr:** accept a String object returned by template ([#3157](https://github.com/simshanith/lit-ui-router/issues/3157)) ([4992e34](https://github.com/simshanith/lit-ui-router/commit/4992e344954549f71d6ebcdccabfacfc06c72243))

### Documentation

* **lit-ui-router-ssr:** recommend the tags file and warn about multi-page builds ([#3145](https://github.com/simshanith/lit-ui-router/issues/3145)) ([5fe33ad](https://github.com/simshanith/lit-ui-router/commit/5fe33ad0b647ad388fbb7675ce38c8e71fa9281d)), references [#3144](https://github.com/simshanith/lit-ui-router/issues/3144)

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-ssr/0.18.0/) · [Diff from 0.17.0](https://lit-ui-router.dev/releases/lit-ui-router-ssr/diff/0.17.0...0.18.0/)

## 0.17.0 (2026-12-27)

<!-- notes-through: d6e02eff54de56620c295758a44d36aefe9a6099 -->

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** the lit-ui-router peer narrows from ^1.26.0 to ^1.28.0.
* **lit-ui-router-ssr:** the ui-router-server peer narrows from ^0.16.0 to ^0.17.0.
* **lit-ui-router-ssr:** `lit-ui-router-ssr/register` no longer declares the `ui-view` and `ui-router` tag
  types. A core app that takes its element names only from `lit-ui-router/pure` loses them, e.g.
  `TS2339: Property 'fqn' does not exist on type 'Element'.` on `querySelector('ui-view')`. Add
  `import type {} from 'lit-ui-router/register'` to restore them. A runtime app that does not import
  `lit-ui-router/runtime/tag-map` loses them too: import it. Template linters: see the README's Tag
  types section. Types only; nothing changes at run time.
* **lit-ui-router-ssr:** `lit-ui-router-ssr/register` no longer loads
  `@uirouter/core`, so a `<ui-router>` already in the document when it runs
  gets no placeholder router: its `uiRouter` is `undefined` until the app
  assigns one or `bootstrap()` does. Code that reads
  `document.querySelector('ui-router').uiRouter` before then gets `undefined`.
  An element below it that asks for the router early with `subscribe: true`, as
  `TransitionController`, `SrefStatusController` and `srefHref` do, is answered
  once the router is assigned, which requires `lit-ui-router` 1.28.0. Its
  callback is called once, with the app's router, where it was called twice, with
  the placeholder first. A request without `subscribe` made before then gets no
  router, where it got the placeholder: subscribe instead.
* **lit-ui-router-ssr:** `lit-ui-router-ssr` and `lit-ui-router-ssr/vite` no
  longer bring the root `lit-ui-router` tag types into a program. A core app
  that otherwise imports only `lit-ui-router/pure` adds
  `import type {} from 'lit-ui-router/register'`.
* **lit-ui-router-ssr:** `lit-ui-router-ssr` no longer loads `lit-ui-router/pure`,
  which gives a plain `@uirouter/core` `UIRouter` wired for lit views by hand its
  resolves. If the app takes `LitViewConfig` from `lit-ui-router/view` or
  `lit-ui-router/runtime/pure` and loads `lit-ui-router/pure` nowhere, its views
  get no resolves: add `import 'lit-ui-router/pure'`. An app whose router is a
  `UIRouterLit` changes nothing.
* **lit-ui-router-ssr:** `renderToString`, `prerender`, its `template` and `payload`
  callbacks, `bootstrap` and `registerTraceCategory` in `lit-ui-router-ssr` are
  typed for the program's own router, `ContextRouter` from
  `lit-ui-router/context`, where they were typed for core's. Two kinds of
  program stop type-checking:

  - One that loads `lit-ui-router/runtime/tag-map` and passes a
    `@uirouter/core` router. If the app's router is core's, stop loading the tag
    map in that program. If it is the runtime's, import `UIRouterLit` from
    `lit-ui-router/runtime/pure` and `Transition` from `ui-router-runtime`.
  - One that narrows `RouterContextTypes.router` to its own router type and
    passes a plain `UIRouterLit` to `renderToString`, `prerender` or
    `bootstrap`. Pass a router of the narrowed type.
* **lit-ui-router-ssr:** `responder` is generic over its router. Code that derives
  types from it names the router: `Parameters<typeof responder<UIRouter>>`. A
  mock, injected function or wrapper typed `typeof responder` must take any
  router: type one that takes a core router `typeof responder<UIRouter>`.
* **lit-ui-router-ssr:** `ui-router-server` 0.17 changes what `lit-ui-router-ssr`
  re-exports from it. Types derived from `settle` and `redirectedTo` are no longer
  core's: use `typeof settle<UIRouter>`, and write `redirectedTo`'s core signature
  out. A wrapper around the `lit-ui-router-ssr/vite` plugin must forward its
  `buildStart` and `writeBundle` hooks, or the prerender is skipped without a
  message. The `ui-router-server` 0.17.0 changelog has the details.

### Features

* **lit-ui-router-ssr:** accept a ui-router-runtime router ([#3114](https://github.com/simshanith/lit-ui-router/issues/3114)) ([d6e02ef](https://github.com/simshanith/lit-ui-router/commit/d6e02eff54de56620c295758a44d36aefe9a6099))

### Bug Fixes

* **lit-ui-router-ssr:** sign only url params on a runtime router, without core values ([#3099](https://github.com/simshanith/lit-ui-router/issues/3099)) ([c2f5481](https://github.com/simshanith/lit-ui-router/commit/c2f548135aed3b398d8ab0402fd2ac862cf8d22c))
* **lit-ui-router-ssr:** stop declaring the ui-view and ui-router tag types in register ([#3109](https://github.com/simshanith/lit-ui-router/issues/3109)) ([102beff](https://github.com/simshanith/lit-ui-router/commit/102beffa5f95bffbc7c7682b1e89f3322abb6541)), closes [#3105](https://github.com/simshanith/lit-ui-router/issues/3105)

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-ssr/0.17.0/) · [Diff from 0.16.0](https://lit-ui-router.dev/releases/lit-ui-router-ssr/diff/0.16.0...0.17.0/)

## 0.16.0 (2026-12-24)

<!-- notes-through: da112fcdcf0f94c71e9470c109d558a09b960022 -->

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** the lit-ui-router peer narrows from ^1.20.0 to ^1.26.0.
* **lit-ui-router-ssr:** the ui-router-server peer narrows from ^0.15.0 to ^0.16.0.

### Features

* **lit-ui-router-ssr:** narrow the ui-router-server peer to ^0.16.0 ([#3065](https://github.com/simshanith/lit-ui-router/issues/3065)) ([7c5a3ee](https://github.com/simshanith/lit-ui-router/commit/7c5a3eecd02b68be2ed91ee79f35363862d305a3))
* **lit-ui-router-ssr:** warn when prerender draws an unbranded light-DOM element empty ([#2899](https://github.com/simshanith/lit-ui-router/issues/2899)) ([26d20d3](https://github.com/simshanith/lit-ui-router/commit/26d20d3b66f8ae8fc22fbbe7bc7f823c93d79cda))
* **ui-router-server:** load the prerender script through the app's Vite plugins ([#2822](https://github.com/simshanith/lit-ui-router/issues/2822)) ([cce9b04](https://github.com/simshanith/lit-ui-router/commit/cce9b0439136d5eadcdf88a78f14b9389de6f38e))

### Bug Fixes

* **lit-ui-router-ssr:** hydrate interactive fallback inside nested \<ui-view> ([#2814](https://github.com/simshanith/lit-ui-router/issues/2814)) ([ea62f74](https://github.com/simshanith/lit-ui-router/commit/ea62f74b5897f08866978a56633ae87737f89eb6)), closes [#2428](https://github.com/simshanith/lit-ui-router/issues/2428), references [#2428](https://github.com/simshanith/lit-ui-router/issues/2428)

### Code Refactoring

* **lit-ui-router:** move the served-slot capture into lit-ui-router-ssr ([#3064](https://github.com/simshanith/lit-ui-router/issues/3064)) ([69192a8](https://github.com/simshanith/lit-ui-router/commit/69192a8e7024c99b2fabe241bb90dbf12bb5bf69))

### Build System

* **lit-ui-router-ssr:** narrow the lit-ui-router peer to ^1.26.0 ([#3058](https://github.com/simshanith/lit-ui-router/issues/3058)) ([3184ba1](https://github.com/simshanith/lit-ui-router/commit/3184ba1540ccf72983ee13122e0eb31d2463f4ed)), closes [#2814](https://github.com/simshanith/lit-ui-router/issues/2814)

<details>
<summary>Also touched this package (1)</summary>

* **lit-ui-router:** follow a transition already in flight when an active-link directive arms ([#3027](https://github.com/simshanith/lit-ui-router/pull/3027))

</details>

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-ssr/0.16.0/) · [Diff from 0.15.1](https://lit-ui-router.dev/releases/lit-ui-router-ssr/diff/0.15.1...0.16.0/)

## 0.15.1 (2026-12-20)

<!-- notes-through: b1e1c74dd8e36872c74f5760a3c5fc7996745576 -->

### Code Refactoring

* return nothing from void functions on early exits ([#2780](https://github.com/simshanith/lit-ui-router/issues/2780)) ([cd42182](https://github.com/simshanith/lit-ui-router/commit/cd42182a98f86c9b537eba64c673c8d250ae4ab6))

### Performance Improvements

* **ci:** avoid duplicating test alongside test:coverage in ci:pull_request ([#2755](https://github.com/simshanith/lit-ui-router/issues/2755)) ([f1cad62](https://github.com/simshanith/lit-ui-router/commit/f1cad6265f644d4ec6f106ecf92c02824011294d))

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-ssr/0.15.1/) · [Diff from 0.15.0](https://lit-ui-router.dev/releases/lit-ui-router-ssr/diff/0.15.0...0.15.1/)

## 0.15.0 (2026-12-13)

<!-- notes-through: 7f3c1f27cfa89fd82fe3899829f289fd0bd5f404 -->

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** the ui-router-server peer narrows from ^0.14.0 to ^0.15.0.

### Features

* **lit-ui-router-ssr:** narrow the ui-router-server peer to ^0.15.0 ([#2717](https://github.com/simshanith/lit-ui-router/issues/2717)) ([7f3c1f2](https://github.com/simshanith/lit-ui-router/commit/7f3c1f27cfa89fd82fe3899829f289fd0bd5f404))

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-ssr/0.15.0/) · [Diff from 0.14.0](https://lit-ui-router.dev/releases/lit-ui-router-ssr/diff/0.14.0...0.15.0/)

## 0.14.0 (2026-12-10)

<!-- notes-through: 8153aca391692b3aa296fd8d3ad7299e6a36f381 -->

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** the ui-router-server peer narrows from ^0.13.0 to ^0.14.0.

### Features

* **lit-ui-router-ssr:** narrow the ui-router-server peer to ^0.14.0 ([#2687](https://github.com/simshanith/lit-ui-router/issues/2687)) ([8153aca](https://github.com/simshanith/lit-ui-router/commit/8153aca391692b3aa296fd8d3ad7299e6a36f381))
* **lit-ui-router-ssr:** re-export `isMalformedUrlError` from ui-router-server, to tell a url the route cannot decode apart when `settle` rejects ([#2662](https://github.com/simshanith/lit-ui-router/issues/2662)) ([7a35504](https://github.com/simshanith/lit-ui-router/commit/7a3550409ff3914afec00a738f2e38b3c675e876))

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-ssr/0.14.0/) · [Diff from 0.13.0](https://lit-ui-router.dev/releases/lit-ui-router-ssr/diff/0.13.0...0.14.0/)

## 0.13.0 (2026-12-09)

<!-- notes-through: 51d71ff95162606f7fc99e9065ced2d181e3317a -->

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** the ui-router-server peer narrows from ^0.12.0 to ^0.13.0.

### Features

* **lit-ui-router-ssr:** narrow the ui-router-server peer to ^0.13.0 ([#2658](https://github.com/simshanith/lit-ui-router/issues/2658)) ([51d71ff](https://github.com/simshanith/lit-ui-router/commit/51d71ff95162606f7fc99e9065ced2d181e3317a))

### Documentation

* pin the GitHub release badge color to blue ([#2625](https://github.com/simshanith/lit-ui-router/issues/2625)) ([5c71c4e](https://github.com/simshanith/lit-ui-router/commit/5c71c4edfcc7ea75ad984db3be0aa1cfb2b2109e))

<details>
<summary>Also touched this package (1)</summary>

* **lit-ui-router:** clear a served aria-current that srefAriaCurrent no longer applies on boot ([#2604](https://github.com/simshanith/lit-ui-router/pull/2604))

</details>

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-ssr/0.13.0/) · [Diff from 0.12.0](https://lit-ui-router.dev/releases/lit-ui-router-ssr/diff/0.12.0...0.13.0/)

## 0.12.0 (2026-12-06)

<!-- notes-through: f0f92648223eaa6fa697b6e54026d34e7621912d -->

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** the ui-router-server peer narrows from ^0.11.0 to ^0.12.0.

### Features

* **lit-ui-router-ssr:** narrow the ui-router-server peer to ^0.12.0 ([#2575](https://github.com/simshanith/lit-ui-router/issues/2575)) ([88f2116](https://github.com/simshanith/lit-ui-router/commit/88f211639c0d36c3446863205499c87d340b8c20))

### Bug Fixes

* **lit-ui-router-ssr:** mark the served view state for relative sref names ([#2558](https://github.com/simshanith/lit-ui-router/issues/2558)) ([a2a252d](https://github.com/simshanith/lit-ui-router/commit/a2a252dba17bbf7dbaff9a7bdc9a80babfa8e6bd)), closes [#2551](https://github.com/simshanith/lit-ui-router/issues/2551)

### Code Refactoring

* **lit-ui-router-ssr:** import resetRouter from ui-router-server and delete `@repo/router-reset` ([#2608](https://github.com/simshanith/lit-ui-router/issues/2608)) ([f0f9264](https://github.com/simshanith/lit-ui-router/commit/f0f92648223eaa6fa697b6e54026d34e7621912d))

<details>
<summary>Also touched this package (4)</summary>

* **lit-ui-router:** serve the status a router-discovering SrefStatusController hydrates with ([#2545](https://github.com/simshanith/lit-ui-router/pull/2545))
* **ui-router-server:** skip core's lazy load retry in redirectedTo ([#2544](https://github.com/simshanith/lit-ui-router/pull/2544))
* **lit-ui-router:** render a fresh routed class element when a served view falls back ([#2531](https://github.com/simshanith/lit-ui-router/pull/2531))
* **lit-ui-router:** keep routing into a ui-view after a trailing parent part swaps its fallback ([#2423](https://github.com/simshanith/lit-ui-router/pull/2423))

</details>

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-ssr/0.12.0/) · [Diff from 0.11.2](https://lit-ui-router.dev/releases/lit-ui-router-ssr/diff/0.11.2...0.12.0/)

## 0.11.2 (2026-11-22)

### Bug Fixes

* **lit-ui-router-ssr:** prerender each page with its own resolves when only a dynamic param changes ([#2356](https://github.com/simshanith/lit-ui-router/issues/2356)) ([454e43f](https://github.com/simshanith/lit-ui-router/commit/454e43fa99332174b8b405906dc015bc8c8aa4ae))

  `prerender` now enters every page from the router's root, so ancestor resolves run once per page instead of once per build, as on a client boot. The `baseHref` check also runs on pages it used to skip (those an earlier path had already navigated to), so a router with a wrong `baseHref` that built before can now throw.

### Documentation

* add plain-language opening sentences to package pages and READMEs ([#2315](https://github.com/simshanith/lit-ui-router/issues/2315)) ([7e298d1](https://github.com/simshanith/lit-ui-router/commit/7e298d119ce5acc6678a58bb83bfc49f820964e0))

<details>
<summary>Also touched this package (1)</summary>

* **lit-ui-router:** resolve a relative sref in a ui-view's fallback content against the parent state ([#2333](https://github.com/simshanith/lit-ui-router/pull/2333))

</details>

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-ssr/0.11.2/) · [Diff from 0.11.1](https://lit-ui-router.dev/releases/lit-ui-router-ssr/diff/0.11.1...0.11.2/)

## 0.11.1 (2026-11-14)

### Bug Fixes

* **lit-ui-router-ssr:** settle template on the path within its mount ([#2144](https://github.com/simshanith/lit-ui-router/issues/2144)) ([74fc4bb](https://github.com/simshanith/lit-ui-router/commit/74fc4bb9d4023c708dd7934970d04f2d8c1b8859))

### Documentation

* **lit-ui-router-ssr:** correct the peer ranges and the Quick Start tally ([#2148](https://github.com/simshanith/lit-ui-router/issues/2148)) ([f7d6121](https://github.com/simshanith/lit-ui-router/commit/f7d61210536be60048a8cd84d23d3ee26762da64))

<details>
<summary>Also touched this package (1)</summary>

* **ui-router-server:** report a redirectTo that lands where the router already stands ([#2142](https://github.com/simshanith/lit-ui-router/pull/2142))

</details>

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-ssr/0.11.1/) · [Diff from 0.11.0](https://lit-ui-router.dev/releases/lit-ui-router-ssr/diff/0.11.0...0.11.1/)

## 0.11.0 (2026-11-13)

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** the lit-ui-router peer narrows from ^1.19.0 to ^1.20.0.
* **lit-ui-router-ssr:** the ui-router-server peer narrows from ^0.10.0 to ^0.11.0.

### Features

* **lit-ui-router-ssr:** default the Vite prerender document to the built shell's <!--app--> marker ([#2058](https://github.com/simshanith/lit-ui-router/issues/2058)) ([a69d0db](https://github.com/simshanith/lit-ui-router/commit/a69d0dbff5067587e6a098181fa370a804c191fe))
* **lit-ui-router-ssr:** export shadowElementRenderers to render LitElement shadow roots in prerender ([#2055](https://github.com/simshanith/lit-ui-router/issues/2055)) ([921aff6](https://github.com/simshanith/lit-ui-router/commit/921aff63b6da240c59169b892905dcebc4072305))
* **lit-ui-router-ssr:** log hydration and prerender through core's trace categories ([#2044](https://github.com/simshanith/lit-ui-router/issues/2044)) ([fd5486f](https://github.com/simshanith/lit-ui-router/commit/fd5486ff5cd04ef266e5436a460d69af15915f06))
* **lit-ui-router-ssr:** narrow the ui-router-server peer to ^0.11.0 and lit-ui-router to ^1.20.0 ([#2111](https://github.com/simshanith/lit-ui-router/issues/2111)) ([603c60b](https://github.com/simshanith/lit-ui-router/commit/603c60b2505240b6ae525dcdbf6007aa5195ffd3)), closes [#2072](https://github.com/simshanith/lit-ui-router/issues/2072)
* **lit-ui-router-ssr:** register HYDRATION and PRERENDER trace categories through a core-shaped shim ([#2045](https://github.com/simshanith/lit-ui-router/issues/2045)) ([f79e17b](https://github.com/simshanith/lit-ui-router/commit/f79e17b955f9b422c388df756016a1850a9043c1)), references [#2044](https://github.com/simshanith/lit-ui-router/issues/2044)
* **lit-ui-router-ssr:** take a page template in prerender in place of the usual renderShell ([#2057](https://github.com/simshanith/lit-ui-router/issues/2057)) ([39760b0](https://github.com/simshanith/lit-ui-router/commit/39760b0e9f0b5de608eead274d8c0e33c85cca77))

<details>
<summary>Also touched this package (2)</summary>

* **ui-router-server:** redirect a request path that begins with // to its collapsed spelling ([#2096](https://github.com/simshanith/lit-ui-router/pull/2096))
* **lit-ui-router:** add uiViewProps beside a deprecated _uiViewProps ([#2071](https://github.com/simshanith/lit-ui-router/pull/2071))

</details>

[Release page](https://lit-ui-router.dev/releases/lit-ui-router-ssr/0.11.0/) · [Diff from 0.10.0](https://lit-ui-router.dev/releases/lit-ui-router-ssr/diff/0.10.0...0.11.0/)

## 0.10.0 (2026-11-11)

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** the ui-router-server peer narrows from ^0.9.0 to ^0.10.0. prerender relies on
  ui-router-server 0.10's `base` support, so upgrade ui-router-server to 0.10 with this release.

### Features

* **lit-ui-router-ssr:** prerender under Vite's base ([#2040](https://github.com/simshanith/lit-ui-router/issues/2040)) ([a325e6b](https://github.com/simshanith/lit-ui-router/commit/a325e6b9c97441d66c0323a812b9bdf3806be4a9)), references [#2017](https://github.com/simshanith/lit-ui-router/issues/2017) [#2037](https://github.com/simshanith/lit-ui-router/issues/2037) [#2010](https://github.com/simshanith/lit-ui-router/issues/2010)

## 0.9.0 (2026-11-10)

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** prerender's trailingSlash option is gone with ui-router-server 0.9, because
  PrerenderOptions extends the server's through Omit<...>. Drop trailingSlash: 'both' (the default;
  output unchanged). trailingSlash: 'exact' has no replacement. To canonicalize pages, set
  config.trailingSlash: { pages, responses } on the mount.
* **lit-ui-router-ssr:** the ui-router-server peer narrows from ^0.8.0 to ^0.9.0. prerender relies on
  ui-router-server 0.9's redirectedTo export and its redirectTo status at verdict and settle ([#1921](https://github.com/simshanith/lit-ui-router/issues/1921)).

### Features

* **lit-ui-router-ssr:** render one page to a string for hosts that own the request ([#1965](https://github.com/simshanith/lit-ui-router/issues/1965)) ([a29a8ec](https://github.com/simshanith/lit-ui-router/commit/a29a8ecfbd1544e3f55dc9e50d6d969ce9e93c8d))
* **lit-ui-router-ssr:** warn when prerender draws a shadow-DOM element as an empty tag ([#1964](https://github.com/simshanith/lit-ui-router/issues/1964)) ([95cb345](https://github.com/simshanith/lit-ui-router/commit/95cb345833356841a01ef17fe8167308c47bb4b3))
* **lit-ui-router-ssr:** write a rules line for a page whose redirectTo fired ([#1921](https://github.com/simshanith/lit-ui-router/issues/1921)) ([c205843](https://github.com/simshanith/lit-ui-router/commit/c20584351040bcb869f5ea6f78d1c1b0af5b1821))

### Bug Fixes

* **lit-ui-router-ssr:** track served views by what they report, so bootstrap sees shadow-root views ([#1943](https://github.com/simshanith/lit-ui-router/issues/1943)) ([a7347ea](https://github.com/simshanith/lit-ui-router/commit/a7347ea5dc5a96121967799d5dc5bb8af2870d28)), closes [#1930](https://github.com/simshanith/lit-ui-router/issues/1930) [#1934](https://github.com/simshanith/lit-ui-router/issues/1934) [#1929](https://github.com/simshanith/lit-ui-router/issues/1929)

### Build System

* drop stale overrides, knip ignores and lint disables from the exception lists ([#1909](https://github.com/simshanith/lit-ui-router/issues/1909)) ([52faefd](https://github.com/simshanith/lit-ui-router/commit/52faefd28347d7437db68607d629f5a6f02c8ad7)), references [#721](https://github.com/simshanith/lit-ui-router/issues/721) [#1448](https://github.com/simshanith/lit-ui-router/issues/1448) [#1474](https://github.com/simshanith/lit-ui-router/issues/1474) [#1534](https://github.com/simshanith/lit-ui-router/issues/1534) [#1907](https://github.com/simshanith/lit-ui-router/issues/1907) [#1901](https://github.com/simshanith/lit-ui-router/issues/1901)
* **lint:** type-check doc-comment `@example` blocks on the TypeScript 7.1 API ([#1769](https://github.com/simshanith/lit-ui-router/issues/1769)) ([cc4269e](https://github.com/simshanith/lit-ui-router/commit/cc4269eaaac9d93b993d634f9ce017b15efa64b5)), closes [#1756](https://github.com/simshanith/lit-ui-router/issues/1756)
* **lint:** type-check opted-in Markdown ts blocks on the TypeScript 7.1 API ([#1663](https://github.com/simshanith/lit-ui-router/issues/1663)) ([1ee0ce3](https://github.com/simshanith/lit-ui-router/commit/1ee0ce3464c1a66d3d4655e10c4ef17eab936566))

### Documentation

* add an Eleventy prerender guide and example ([#1935](https://github.com/simshanith/lit-ui-router/issues/1935)) ([c6433a1](https://github.com/simshanith/lit-ui-router/commit/c6433a1f83a920e5f86a5501a49382405b828968))

## 0.8.1 (2026-11-03)

### Bug Fixes

* **lit-ui-router-ssr:** type definePrerender's entry over this package's prerender result ([#1856](https://github.com/simshanith/lit-ui-router/issues/1856)) ([03df5f6](https://github.com/simshanith/lit-ui-router/commit/03df5f64fa04d482443b888f9e5932ca36e6986e))

### Build System

* **lit-ui-router-ssr:** build this package's own types before its type-aware lint ([#1874](https://github.com/simshanith/lit-ui-router/issues/1874)) ([b26f797](https://github.com/simshanith/lit-ui-router/commit/b26f797b8a927165ae311c0a6cc062d40d94e58b))

## 0.8.0 (2026-11-03)

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** the ui-router-server peer narrows from ^0.7.0 to ^0.8.0 ([#1848](https://github.com/simshanith/lit-ui-router/issues/1848)).

### Features

* **lit-ui-router-ssr:** accept dehydrate options on prerender so the payload hook is optional ([#1819](https://github.com/simshanith/lit-ui-router/issues/1819)) ([87669a1](https://github.com/simshanith/lit-ui-router/commit/87669a1790903fcb33bdadd0f0efae7727b355a9))
* **lit-ui-router-ssr:** report each page's payload size and unserializable resolves from prerender ([#1820](https://github.com/simshanith/lit-ui-router/issues/1820)) ([6363e5a](https://github.com/simshanith/lit-ui-router/commit/6363e5aad39f928cdc83cee586372b135ed4211a))
* **lit-ui-router-ssr:** wrap serverRouterPlugin in a lit-ui-router-ssr/vite subpath that sets up Lit for the prerender script ([#1848](https://github.com/simshanith/lit-ui-router/issues/1848)) ([a9e866a](https://github.com/simshanith/lit-ui-router/commit/a9e866ad6249d9f9d91fadac8bdeb9361848dedb))
* **ui-router-server:** prerender the built app from serverRouterPlugin after vite build ([#1811](https://github.com/simshanith/lit-ui-router/issues/1811)) ([8cb4d63](https://github.com/simshanith/lit-ui-router/commit/8cb4d63fcd4d9abc113d232879cf197e5c7405ef)), references [#1816](https://github.com/simshanith/lit-ui-router/issues/1816)
* **ui-router-server:** run the prerender entry in a worker with preload modules ([#1823](https://github.com/simshanith/lit-ui-router/issues/1823)) ([c279fb3](https://github.com/simshanith/lit-ui-router/commit/c279fb344182d55c0812ae63e7495280ba5028cf))

## 0.7.0 (2026-10-31)

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** the lit-ui-router peer narrows from ^1.16.1 to ^1.19.0. Served views render through
  core's `routedViewTemplate` helper, which lit-ui-router 1.19.0 exports ([#1693](https://github.com/simshanith/lit-ui-router/issues/1693)).
* **lit-ui-router-ssr:** the ui-router-server peer narrows from ^0.6.0 to ^0.7.0. Serving response states uses
  ui-router-server 0.7's response-state API ([#1695](https://github.com/simshanith/lit-ui-router/issues/1695)).

### Features

* **lit-ui-router-ssr:** add a testing subpath that counts retained server nodes ([#1710](https://github.com/simshanith/lit-ui-router/issues/1710)) ([f7d52dd](https://github.com/simshanith/lit-ui-router/commit/f7d52ddd5aeb85f6fcbe6784035226932d4015ce))
* **lit-ui-router-ssr:** adopt the prerendered resolves on boot ([#1692](https://github.com/simshanith/lit-ui-router/issues/1692)) ([94983cd](https://github.com/simshanith/lit-ui-router/commit/94983cdc3394e721dde003188282f6209606ba22)), closes [#1019](https://github.com/simshanith/lit-ui-router/issues/1019)
* **lit-ui-router-ssr:** pass named transporters through prerender and bootstrap ([#1707](https://github.com/simshanith/lit-ui-router/issues/1707)) ([7a2b0b4](https://github.com/simshanith/lit-ui-router/commit/7a2b0b439262298cf6c891e67a6f95c2e0835748))
* **lit-ui-router-ssr:** render served views through core's helper and adopt class views ([#1693](https://github.com/simshanith/lit-ui-router/issues/1693)) ([02fdf5b](https://github.com/simshanith/lit-ui-router/commit/02fdf5b98f11e70a71bcd379366e7fd7c1274ca7))
* **lit-ui-router-ssr:** serve response states after settle ([#1695](https://github.com/simshanith/lit-ui-router/issues/1695)) ([5c65da3](https://github.com/simshanith/lit-ui-router/commit/5c65da3eddecb81d6e36360f24f3bdc26d704571)), references [#1677](https://github.com/simshanith/lit-ui-router/issues/1677)
* **ui-router-server:** declare response states and prerender their bodies ([#1694](https://github.com/simshanith/lit-ui-router/issues/1694)) ([cc52724](https://github.com/simshanith/lit-ui-router/commit/cc527244014ae177ad9a11e48fdff9a3b204eba8))

### Bug Fixes

* **lit-ui-router-ssr:** render a view cold when its url params differ from the drawn ones ([#1699](https://github.com/simshanith/lit-ui-router/issues/1699)) ([77eb2de](https://github.com/simshanith/lit-ui-router/commit/77eb2defba50fb3d22538a9956c145f264ac41bd))

## 0.6.0 (2026-10-30)

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** the ui-router-server peer narrows from ^0.5.0 to ^0.6.0 ([#1681](https://github.com/simshanith/lit-ui-router/issues/1681)).

### Features

* **lit-ui-router-ssr:** add bootstrap() to boot the router and adopt or render the page ([#1654](https://github.com/simshanith/lit-ui-router/issues/1654)) ([19cf146](https://github.com/simshanith/lit-ui-router/commit/19cf146c3df5a37b3e1a164944bb43b549e1ceef))
* **lit-ui-router-ssr:** hydrate consumer light-DOM elements in place ([#1668](https://github.com/simshanith/lit-ui-router/issues/1668)) ([f328cf1](https://github.com/simshanith/lit-ui-router/commit/f328cf15674a09fba92d1e74299b475055e0b3f7)), references [#904](https://github.com/simshanith/lit-ui-router/issues/904) [#904](https://github.com/simshanith/lit-ui-router/issues/904) [#1527](https://github.com/simshanith/lit-ui-router/issues/1527) [#1528](https://github.com/simshanith/lit-ui-router/issues/1528) [#1653](https://github.com/simshanith/lit-ui-router/issues/1653)
* **lit-ui-router:** export the routed view's template helper and adopt served class elements ([#1653](https://github.com/simshanith/lit-ui-router/issues/1653)) ([c8e739d](https://github.com/simshanith/lit-ui-router/commit/c8e739d19ae7ced95f71a88539c25c4f3a45ac01)), references [#1527](https://github.com/simshanith/lit-ui-router/issues/1527) [#1528](https://github.com/simshanith/lit-ui-router/issues/1528)
* **ui-router-server:** add a delegate verdict that hands matching requests to host handlers ([#1438](https://github.com/simshanith/lit-ui-router/issues/1438)) ([1c2cac9](https://github.com/simshanith/lit-ui-router/commit/1c2cac9bf9ec82b6fbc3f17315354d2e1fed1c2b)), references [#1435](https://github.com/simshanith/lit-ui-router/issues/1435) [#1306](https://github.com/simshanith/lit-ui-router/issues/1306) [#1439](https://github.com/simshanith/lit-ui-router/issues/1439)
* **ui-router-server:** move the prerender loop into a ui-router-server/prerender entry ([#1657](https://github.com/simshanith/lit-ui-router/issues/1657)) ([9266018](https://github.com/simshanith/lit-ui-router/commit/92660184d9980e90964f7e785d5efeb5cae43b42)), references [#1586](https://github.com/simshanith/lit-ui-router/issues/1586)

### Bug Fixes

* **lit-ui-router-ssr:** leave a sticky class view empty for the client to render ([#1661](https://github.com/simshanith/lit-ui-router/issues/1661)) ([d2ba0d1](https://github.com/simshanith/lit-ui-router/commit/d2ba0d1bb19e9fce7addb8188e9cd0e0f67e6739))
* **lit-ui-router-ssr:** recognise a sticky class by core's brand, falling back to the result shape ([#1671](https://github.com/simshanith/lit-ui-router/issues/1671)) ([4fb04df](https://github.com/simshanith/lit-ui-router/commit/4fb04df0e356e5be2611d29a9eb63c94e69ae98d))

### Documentation

* **lit-ui-router-ssr:** document the delegate tally and delegated paths in prerender ([#1439](https://github.com/simshanith/lit-ui-router/issues/1439)) ([ae582f8](https://github.com/simshanith/lit-ui-router/commit/ae582f846d9f2944e451e632d181afa70d971b8c))

## 0.5.0 (2026-10-29)

### Features

* **lit-ui-router-ssr:** require ui-router-server 0.5 and re-export settle from ui-router-server/ssr ([#1647](https://github.com/simshanith/lit-ui-router/issues/1647)) ([8ad5880](https://github.com/simshanith/lit-ui-router/commit/8ad5880c4b45658e48103b774b31170493b6d4aa))

### Documentation

* link the package README release badges to each package's latest GitHub release ([#1501](https://github.com/simshanith/lit-ui-router/issues/1501)) ([9e96854](https://github.com/simshanith/lit-ui-router/commit/9e96854750595230146252667c85ea7b2fc1714d))

## 0.4.0 (2026-10-17)

### Features

* **lit-ui-router-ssr:** warn under node unless NODE_ENV is production ([#1409](https://github.com/simshanith/lit-ui-router/issues/1409)) ([0da93d5](https://github.com/simshanith/lit-ui-router/commit/0da93d5dd4621f06f17ab1df627064fec5eb288a)), references [package.json#imports](https://github.com/package.json/issues/imports) [package.json#imports](https://github.com/package.json/issues/imports) [#dev-gate](https://github.com/simshanith/lit-ui-router/issues/dev-gate) [#dev-gate](https://github.com/simshanith/lit-ui-router/issues/dev-gate)
* **ui-router-server:** share a mount's url config with any router ([#1335](https://github.com/simshanith/lit-ui-router/issues/1335)) ([4faf271](https://github.com/simshanith/lit-ui-router/commit/4faf271e2cce8234f084626d733395c8e0bd93f7))
* **ui-router-server:** warn about mounts whose bare base 404s, with diagnoseMounts(router) and per-mount ignoreDiagnostics ([#1383](https://github.com/simshanith/lit-ui-router/issues/1383)) ([1c0b785](https://github.com/simshanith/lit-ui-router/commit/1c0b785308dc39f0fd141f6b53cd4b01b52385f7)), closes [#805](https://github.com/simshanith/lit-ui-router/issues/805), references [#dev-gate](https://github.com/simshanith/lit-ui-router/issues/dev-gate) [#dev-gate](https://github.com/simshanith/lit-ui-router/issues/dev-gate) [#dev-gate](https://github.com/simshanith/lit-ui-router/issues/dev-gate) [#dev-gate](https://github.com/simshanith/lit-ui-router/issues/dev-gate) [#dev-gate](https://github.com/simshanith/lit-ui-router/issues/dev-gate)

### Documentation

* **lit-ui-router-ssr:** group the API reference by entry point ([#1381](https://github.com/simshanith/lit-ui-router/issues/1381)) ([f470168](https://github.com/simshanith/lit-ui-router/commit/f47016845d18667bf1fd0451bdbe56a385a5ff2d))

## 0.3.0 (2026-10-15)

### Bug Fixes

* **lit-ui-router-ssr:** require lit 3, @lit-labs/ssr 4.1 and @lit-labs/ssr-client 1.1.7 peers ([#1376](https://github.com/simshanith/lit-ui-router/issues/1376)) ([1f4cc4d](https://github.com/simshanith/lit-ui-router/commit/1f4cc4d8e1bb870312ca88088dd441bea69e336e))

## 0.2.3 (2026-10-15)

### Bug Fixes

* **lit-ui-router-ssr:** typecheck against the @uirouter/core and @lit-labs/ssr peer floors ([#1362](https://github.com/simshanith/lit-ui-router/issues/1362)) ([62b7803](https://github.com/simshanith/lit-ui-router/commit/62b7803d84f6a6ce7a91f388ac3dca9e56f592de)), closes [#1359](https://github.com/simshanith/lit-ui-router/issues/1359)

## 0.2.2 (2026-10-15)

### Bug Fixes

* **lit-ui-router-ssr:** pass NOWAIT resolves to server-rendered views as promises ([#1322](https://github.com/simshanith/lit-ui-router/issues/1322)) ([6f05b83](https://github.com/simshanith/lit-ui-router/commit/6f05b83b00517e97932f028b40489e5c2a32c7fd)), closes [#1316](https://github.com/simshanith/lit-ui-router/issues/1316)

### Documentation

* show one npm install command per block and on the home hero ([#1262](https://github.com/simshanith/lit-ui-router/issues/1262)) ([d5c4bae](https://github.com/simshanith/lit-ui-router/commit/d5c4bae96b1918ac3a131b48cd6bb2c43f9bd8f2))

## 0.2.1 (2026-10-10)

### Code Refactoring

* enable anti-slop no-runtime-typeof and decode or name each type check ([#1153](https://github.com/simshanith/lit-ui-router/issues/1153)) ([05accd8](https://github.com/simshanith/lit-ui-router/commit/05accd8644aa01086aa064c83f7d4d4df0a7d44a))
* enable the anti-slop type-assertion rules and retype or justify each cast ([#1152](https://github.com/simshanith/lit-ui-router/issues/1152)) ([643814f](https://github.com/simshanith/lit-ui-router/commit/643814f6ab4e2f976e4bb1746d9a44cb823ac327))
* enable the anti-slop typing rules and tighten the types they flag ([#1151](https://github.com/simshanith/lit-ui-router/issues/1151)) ([a16befb](https://github.com/simshanith/lit-ui-router/commit/a16befbf026033f0085bc0bd40cf671887861040))

### Build System

* vendor the anti-slop oxlint plugin as @tools/oxlint-anti-slop ([#1143](https://github.com/simshanith/lit-ui-router/issues/1143)) ([e1b60ed](https://github.com/simshanith/lit-ui-router/commit/e1b60ed326884cf7217eb195e0c82d33b4d738ba))

## 0.2.0 (2026-10-04)

### ⚠ BREAKING CHANGES

* **lit-ui-router-ssr:** the lit-ui-router peer narrows from ^1.16.0 to ^1.16.1. lit-ui-router 1.16.1 ships the
  placeholder-router upgrade fix that served pages need ([#1108](https://github.com/simshanith/lit-ui-router/issues/1108)).

### Features

* **lit-ui-router-ssr:** write a hydration signature the client reads before touching the DOM ([#1070](https://github.com/simshanith/lit-ui-router/issues/1070)) ([4891f02](https://github.com/simshanith/lit-ui-router/commit/4891f02ebca4f61d3c0fe10009ff9224cb6d4ee6)), closes [#908](https://github.com/simshanith/lit-ui-router/issues/908), references [#907](https://github.com/simshanith/lit-ui-router/issues/907)

### Bug Fixes

* **lit-ui-router-ssr:** report a throwing onAdopt through reportError ([#1115](https://github.com/simshanith/lit-ui-router/issues/1115)) ([c0731a9](https://github.com/simshanith/lit-ui-router/commit/c0731a945c670dbf7bbe655075269e63d24f95aa)), references [#1113](https://github.com/simshanith/lit-ui-router/issues/1113)

### Code Refactoring

* **lit-ui-router-ssr:** split prerender into module helpers ([#1062](https://github.com/simshanith/lit-ui-router/issues/1062)) ([6a3c4ea](https://github.com/simshanith/lit-ui-router/commit/6a3c4ea750e9974a51af72174113c64cfa4ba872))

### Build System

* **tools:** add a report-only crap task for CRAP hotspots ([#1056](https://github.com/simshanith/lit-ui-router/issues/1056)) ([d39b706](https://github.com/simshanith/lit-ui-router/commit/d39b7064f8d9d8036fac1257ca319618064b7f73)), references `crap-rs#193`
* **turbo:** replace with sidecars with umbrella tasks ([#1038](https://github.com/simshanith/lit-ui-router/issues/1038)) ([aec4ee8](https://github.com/simshanith/lit-ui-router/commit/aec4ee8a8a6a44c8a3c99a7e08abb789343ef8e0))

## 0.1.1 (2026-09-29)

### Bug Fixes

* **lit-ui-router-ssr:** mark @lit-labs/ssr-client as an optional peer ([#1027](https://github.com/simshanith/lit-ui-router/issues/1027)) ([c61b7e8](https://github.com/simshanith/lit-ui-router/commit/c61b7e819c3967e13f53670700f56004fde44d7c))

## 0.1.0 (2026-09-29)

### Features

* **lit-ui-router-ssr:** a served view reports its hydration outcome as a value ([#1020](https://github.com/simshanith/lit-ui-router/issues/1020)) ([c7ad220](https://github.com/simshanith/lit-ui-router/commit/c7ad22062f10192e5a5135a5085ac098963fc1c6)), references [#829](https://github.com/simshanith/lit-ui-router/issues/829)
* **lit-ui-router-ssr:** add the register entry that defines a served ui-view ([#940](https://github.com/simshanith/lit-ui-router/issues/940)) ([3c0e165](https://github.com/simshanith/lit-ui-router/commit/3c0e165cbf02e9f24a4d23dedbe850c528b3245a))
* **lit-ui-router-ssr:** prerender a static site from a mount table's verdicts ([#880](https://github.com/simshanith/lit-ui-router/issues/880)) ([3793133](https://github.com/simshanith/lit-ui-router/commit/379313376d645069e23100a11a654b35d766ce16)), closes [#806](https://github.com/simshanith/lit-ui-router/issues/806)
* **lit-ui-router-ssr:** settle a server router on a path before rendering ([#1010](https://github.com/simshanith/lit-ui-router/issues/1010)) ([b4dfda6](https://github.com/simshanith/lit-ui-router/commit/b4dfda65a552f71d50330e616003b06aca96910d)), closes [#885](https://github.com/simshanith/lit-ui-router/issues/885)
* **lit-ui-router-ssr:** ui-view renderer and the client hydration subpath ([#902](https://github.com/simshanith/lit-ui-router/issues/902)) ([cb03dc4](https://github.com/simshanith/lit-ui-router/commit/cb03dc404b091be626e1849dbc1675189cb1c17d)), references [#900](https://github.com/simshanith/lit-ui-router/issues/900) [#829](https://github.com/simshanith/lit-ui-router/issues/829) [#898](https://github.com/simshanith/lit-ui-router/issues/898)
* **lit-ui-router-ssr:** wire the package into the release pipeline ([#892](https://github.com/simshanith/lit-ui-router/issues/892)) ([4223ffc](https://github.com/simshanith/lit-ui-router/commit/4223ffc7f35e560e2fd119e3ea2bd98fc8a013eb))

### Bug Fixes

* **lit-ui-router-effect:** read the scoped router when no ui-router can be sought ([#994](https://github.com/simshanith/lit-ui-router/issues/994)) ([7d7489e](https://github.com/simshanith/lit-ui-router/commit/7d7489e449fb01ce92e05e77388a21742a8e4c67))
* **lit-ui-router-ssr:** clear the whole served interior on a mismatch ([#975](https://github.com/simshanith/lit-ui-router/issues/975)) ([5af4f32](https://github.com/simshanith/lit-ui-router/commit/5af4f329b26623465ab8894d5a6c9eb7753a392a))
* **lit-ui-router-ssr:** declare @oxc-project/runtime as a dependency ([#1024](https://github.com/simshanith/lit-ui-router/issues/1024)) ([efe38df](https://github.com/simshanith/lit-ui-router/commit/efe38dfe8715f73fd020c9e3dd75a821be57d2f8))
* **lit-ui-router-ssr:** uiViewSlot() inherits the renderLight flag from ssr-client's class ([#936](https://github.com/simshanith/lit-ui-router/issues/936)) ([dd3d08b](https://github.com/simshanith/lit-ui-router/commit/dd3d08bce73792f52ce3348a4c1434eae07d8d3e))
* **lit-ui-router:** name the class that holds the tag when a register module stands down ([#977](https://github.com/simshanith/lit-ui-router/issues/977)) ([56f9fb3](https://github.com/simshanith/lit-ui-router/commit/56f9fb3f81f023ebc79123a25d6ae521de86e748))
* **ssr:** warn when a prerender mount refuses the trailing slash static hosts add ([#1021](https://github.com/simshanith/lit-ui-router/issues/1021)) ([0446780](https://github.com/simshanith/lit-ui-router/commit/04467804b1a5630c9f269e117c629c587fe20db6)), closes [#807](https://github.com/simshanith/lit-ui-router/issues/807)
* **ssr:** warn when prerender() finds no `<ui-view>` registered ([#1022](https://github.com/simshanith/lit-ui-router/issues/1022)) ([6094bff](https://github.com/simshanith/lit-ui-router/commit/6094bff35c54072909fa9f828ba288e48c3b2668)), closes [#807](https://github.com/simshanith/lit-ui-router/issues/807) [#808](https://github.com/simshanith/lit-ui-router/issues/808)

### Code Refactoring

* **lit-ui-router:** lift the hydration seam out of ui-view into the ssr served view ([#941](https://github.com/simshanith/lit-ui-router/issues/941)) ([9672155](https://github.com/simshanith/lit-ui-router/commit/967215563733206a9d7364973268e67cc9316b58))

### Documentation

* **lit-ui-router-ssr:** a property binding emits nothing on the server ([#1008](https://github.com/simshanith/lit-ui-router/issues/1008)) ([9aa6a3d](https://github.com/simshanith/lit-ui-router/commit/9aa6a3db92f01427945378d43fb8291387128100))
* **lit-ui-router-ssr:** add lit-ui-router/pure recipe ([#971](https://github.com/simshanith/lit-ui-router/issues/971)) ([5a4f9bd](https://github.com/simshanith/lit-ui-router/commit/5a4f9bdd41cb2fdf1b5f3db24f5d11a5554f2f63)), closes [#969](https://github.com/simshanith/lit-ui-router/issues/969)
