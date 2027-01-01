# Changelog

Prereleases and canaries are not listed here; see [all releases](https://lit-ui-router.dev/releases/ui-router-server/).

## 0.18.0 (2027-01-01)

<!-- notes-through: 455637829d388cc0c8b0d08bb026e0b26b416a4c -->

### ⚠ BREAKING CHANGES

* **ui-router-server:** a bare `SeedOptions` whose callback or options rely on
  `@uirouter/core`'s `Transition` type, including its stricter types for shared
  members such as `error()` and `treeChanges()`, no longer compiles. Write
  `SeedOptions<Transition>`.

### Features

* **ui-router-server:** add headless/runtime, a headless router on ui-router-runtime ([#3313](https://github.com/simshanith/lit-ui-router/issues/3313)) ([8e93e79](https://github.com/simshanith/lit-ui-router/commit/8e93e7951306334d5b3d00395ef36a08b2d1d392)), references [#2916](https://github.com/simshanith/lit-ui-router/issues/2916)
* **ui-router-server:** add location/runtime, a server location for ui-router-runtime ([#3311](https://github.com/simshanith/lit-ui-router/issues/3311)) ([fc14363](https://github.com/simshanith/lit-ui-router/commit/fc1436370bc83a0d877bef3c605682cc995edab6)), references [#2916](https://github.com/simshanith/lit-ui-router/issues/2916)
* **ui-router-server:** add strategies/simulate-runtime, a simulate strategy on ui-router-runtime ([#3322](https://github.com/simshanith/lit-ui-router/issues/3322)) ([be2e8de](https://github.com/simshanith/lit-ui-router/commit/be2e8de81b64536a926fe701d6dff3fc5a583456)), references [#2916](https://github.com/simshanith/lit-ui-router/issues/2916)
* **ui-router-server:** default SeedOptions to the structural transition type ([#3314](https://github.com/simshanith/lit-ui-router/issues/3314)) ([95d56ff](https://github.com/simshanith/lit-ui-router/commit/95d56fff0d115ab7556ed21e2434fa4abcfc8685)), references [#2916](https://github.com/simshanith/lit-ui-router/issues/2916)
* **ui-router-server:** export ServerStateFields to type states on ui-router-runtime ([#3310](https://github.com/simshanith/lit-ui-router/issues/3310)) ([c82a2fa](https://github.com/simshanith/lit-ui-router/commit/c82a2fa7d3e643c32862d9232fd67e96a073e369)), references [#2916](https://github.com/simshanith/lit-ui-router/issues/2916)

### Bug Fixes

* **ui-router-server:** apply guards that read custom state fields on simulate-router ([#3315](https://github.com/simshanith/lit-ui-router/issues/3315)) ([dd69c99](https://github.com/simshanith/lit-ui-router/commit/dd69c9974bb1aad25afef2276189810f3ccf6e57)), references [#2916](https://github.com/simshanith/lit-ui-router/issues/2916)
* **ui-router-server:** build a router for every request on simulate mounts ([#3324](https://github.com/simshanith/lit-ui-router/issues/3324)) ([c4e84b9](https://github.com/simshanith/lit-ui-router/commit/c4e84b983cb8650031bf43edf0cd789f3f1dc4be))
* **ui-router-server:** match core for hook criteria of other types on simulate-router ([#3335](https://github.com/simshanith/lit-ui-router/issues/3335)) ([369fe4e](https://github.com/simshanith/lit-ui-router/commit/369fe4e692463622d39d9e50e57ceaeb8cb04272)), references [#2916](https://github.com/simshanith/lit-ui-router/issues/2916)
* **ui-router-server:** reject a request whose setup hook throws on simulate-router ([#3321](https://github.com/simshanith/lit-ui-router/issues/3321)) ([e861d89](https://github.com/simshanith/lit-ui-router/commit/e861d89ec6d8c4cc66fe608de149195688530abe))
* **ui-router-server:** type the stateless entries without `@uirouter/core`'s types ([#3309](https://github.com/simshanith/lit-ui-router/issues/3309)) ([b42b31a](https://github.com/simshanith/lit-ui-router/commit/b42b31ab6ced9738e42cd9cefdd531b32a65619c)), references [#2916](https://github.com/simshanith/lit-ui-router/issues/2916)

### Performance Improvements

* **ui-router-server:** hold less memory per state on simulate-router ([#3326](https://github.com/simshanith/lit-ui-router/issues/3326)) ([52fc03b](https://github.com/simshanith/lit-ui-router/commit/52fc03b8d9a80010fd8c4de789922d89aa56d5a3))

### Build System

* **ui-router-server:** build runtime types before typecheck:runtime-globals ([#3330](https://github.com/simshanith/lit-ui-router/issues/3330)) ([28ac9b7](https://github.com/simshanith/lit-ui-router/commit/28ac9b71a844039f75eebee639f01364b3253f06))

### Documentation

* **ui-router-server:** deprecate the implicit StateDeclaration augmentation ([#3319](https://github.com/simshanith/lit-ui-router/issues/3319)) ([bfea16c](https://github.com/simshanith/lit-ui-router/commit/bfea16cbaba95cbdd3f5c2d9b46d8be377ae5cf4)), references [#2916](https://github.com/simshanith/lit-ui-router/issues/2916)
* **ui-router-server:** name the runtime versions that throw for other hook criteria ([#3356](https://github.com/simshanith/lit-ui-router/issues/3356)) ([92bcebc](https://github.com/simshanith/lit-ui-router/commit/92bcebc30193831a0d2e4ab604723a3a1e56f4bf)), references [#3338](https://github.com/simshanith/lit-ui-router/issues/3338)
* **ui-router-server:** state that the settle timeout is wall-clock time ([#3365](https://github.com/simshanith/lit-ui-router/issues/3365)) ([019bb61](https://github.com/simshanith/lit-ui-router/commit/019bb61cf544144f2620c63c2af8cdb2f6b2d00f))

### Peer Dependencies

* **ui-router-server:** adds the optional ui-router-runtime peer at ^0.10.0.

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.18.0/) · [Diff from 0.17.3](https://lit-ui-router.dev/releases/ui-router-server/diff/0.17.3...0.18.0/)

## 0.17.3 (2026-12-31)

<!-- notes-through: a8a1775f6a2838b933775138f450998d066e168b -->

### Features

* **ui-router-server:** read state data in simulate hooks as the type an app declares ([#3281](https://github.com/simshanith/lit-ui-router/issues/3281)) ([79b9f0a](https://github.com/simshanith/lit-ui-router/commit/79b9f0a8375843f5d00295ac97cbf10968020f02)), references [#3260](https://github.com/simshanith/lit-ui-router/issues/3260)

### Bug Fixes

* **ui-router-server:** accept a String object returned by redirectPages' page ([#3273](https://github.com/simshanith/lit-ui-router/issues/3273)) ([8faa712](https://github.com/simshanith/lit-ui-router/commit/8faa7127077a2d74df23cf9ae0dc7e19e4265e6f)), references [#3166](https://github.com/simshanith/lit-ui-router/issues/3166)
* **ui-router-server:** accept any object or unknown state data in routesFromStates ([#3279](https://github.com/simshanith/lit-ui-router/issues/3279)) ([6d2e437](https://github.com/simshanith/lit-ui-router/commit/6d2e43783520306cfd9c21e6a2f96e808d6f524f)), references [#3260](https://github.com/simshanith/lit-ui-router/issues/3260)
  - The parameter is wider, so some code built on the function's type needs a
    small edit. A one-row generic wrapper needs an assertion:
    `routesFromStates([r])[0][k] as R[K]`. A generic wrapper that assigns its own
    rows to the inferred result needs the annotation `StateRoutes<S>`. Code that
    names the returned type should use `ReturnType` of the function.
  - A `@ts-expect-error` over a call that is now accepted becomes unused.
* **ui-router-server:** settle on the pending transition when it enters and exits nothing ([#3265](https://github.com/simshanith/lit-ui-router/issues/3265)) ([e742860](https://github.com/simshanith/lit-ui-router/commit/e7428608840dbfca3c664a140c4388cde3f211ba)), closes [#3102](https://github.com/simshanith/lit-ui-router/issues/3102)
* **ui-router-server:** stop overlapping settle calls hanging on a null date param ([#3276](https://github.com/simshanith/lit-ui-router/issues/3276)) ([669eef0](https://github.com/simshanith/lit-ui-router/commit/669eef0adb07fed413f8397765c9efeb8d398fd7)), references [#3117](https://github.com/simshanith/lit-ui-router/issues/3117)

### Documentation

* **ui-router-server:** say to load the sticky-states and dsr types first ([#3285](https://github.com/simshanith/lit-ui-router/issues/3285)) ([0084f8e](https://github.com/simshanith/lit-ui-router/commit/0084f8eb66b440c0dc704aa71459e820e65791ae)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)

### Code Refactoring

* **ui-router-server:** the built `dist/shared/redaction.js`, `dist/shared/router-events.js` and `dist/shared/router-types.d.ts` changed, from the shared sources ([#3263](https://github.com/simshanith/lit-ui-router/issues/3263), [#3266](https://github.com/simshanith/lit-ui-router/issues/3266), [#3271](https://github.com/simshanith/lit-ui-router/issues/3271), [#3277](https://github.com/simshanith/lit-ui-router/issues/3277), [#3284](https://github.com/simshanith/lit-ui-router/issues/3284)). No change in behaviour or in this package's exports.

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.17.3/) · [Diff from 0.17.2](https://lit-ui-router.dev/releases/ui-router-server/diff/0.17.2...0.17.3/)

## 0.17.2 (2026-12-28)

<!-- notes-through: 7b4ee9c48f2bbf6b3c39b23f42c7856163ed3e91 -->

### Bug Fixes

* **ui-router-server:** accept a String object returned by render ([#3165](https://github.com/simshanith/lit-ui-router/issues/3165)) ([c56f443](https://github.com/simshanith/lit-ui-router/commit/c56f4435feaed7ed2c755cfeaec5d62596cc97d1))

### Documentation

* **ui-router-server:** tighten README copy ([#3159](https://github.com/simshanith/lit-ui-router/issues/3159)) ([fa65ae8](https://github.com/simshanith/lit-ui-router/commit/fa65ae8e386f6486b3ab2cabf152e95631551d67))

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.17.2/) · [Diff from 0.17.1](https://lit-ui-router.dev/releases/ui-router-server/diff/0.17.1...0.17.2/)

## 0.17.1 (2026-12-27)

<!-- notes-through: ff3ec521730658fe9538dd55993a48dcd2139842 -->

### Documentation

* **ui-router-server:** note what a reused router keeps, and drop a runtime version ([#3135](https://github.com/simshanith/lit-ui-router/issues/3135)) ([9420357](https://github.com/simshanith/lit-ui-router/commit/9420357c2ac8d82de43e5ab3e573a32a4809c066))

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.17.1/) · [Diff from 0.17.0](https://lit-ui-router.dev/releases/ui-router-server/diff/0.17.0...0.17.1/)

## 0.17.0 (2026-12-27)

<!-- notes-through: d44cfdae057924c7d008cf96522ac488cd1dc84f -->

### ⚠ BREAKING CHANGES

* **ui-router-server:** a `urlPattern()` group without a regexp matches only text
  that its param type's whole pattern matches. Other urls, such as
  `/planets/3abc` on an `int` param, answer 404 or go to a later state whose url
  matches. A group of the built-in `bool` type also takes `true` and `false`, and
  `/flags/false` now reads as false; it read as true.
  The text is tested still percent-encoded, as in a string url: a custom
  `/[a-z ]+/` type no longer matches `/x/a%20b`, the url its own `href()`
  builds, so write `/(?:[a-z]|%20)+/`, or `/(?:[a-z ]|%20)+/` for a type shared
  with an `@uirouter/angularjs` client. A replaced `path` type's pattern applies
  to groups that declare no type or `type: 'path'`. A type's regexp flags are
  not applied, and a pattern that is invalid without them throws when its state
  registers or its route compiles. `UrlPatternParam` on
  `ui-router-server/url-pattern/client` gains a required `type.pattern`.
* **ui-router-server:** types derived from the ssr functions are no longer core's.
  Direct calls with a core router compile as before. Each derived type, with
  its fix (`UIRouter` and `Transition` are from `@uirouter/core`):

  - `Awaited<ReturnType<typeof settle>>` is `SsrTransition`: use
    `Awaited<ReturnType<typeof settle<UIRouter>>>`, or `Transition`.
  - `Parameters<typeof settle>[0]` is `SsrRouter`: use
    `Parameters<typeof settle<UIRouter>>[0]`, or `UIRouter`.
  - A `(...args: Parameters<typeof settle>)` wrapper resolves with
    `SsrTransition`: use `Parameters<typeof settle<UIRouter>>`.
  - `Parameters<typeof dehydrate>[0]` is `SsrTransition`: use `Transition`.
  - `Parameters<typeof resetRouter>[0]` is `ResettableRouter`: use `UIRouter`.
  - `Parameters<typeof redirectedTo>` is `[SsrRouter, SsrTransition]`: use
    `[UIRouter, Transition]`.
  - `Parameters<typeof seed>[0]` and `[2]` are `SsrRouter` and
    `SeedOptions<SsrTransition>`: use `Parameters<typeof seed<UIRouter>>`.
  - A mock, injected function or wrapper typed `typeof settle` or `typeof seed`
    must take any router: type it `typeof settle<UIRouter>` or
    `typeof seed<UIRouter>`.
  - A mock typed `typeof dehydrate`, `typeof resetRouter` or
    `typeof redirectedTo` must take any router or transition: write core's
    signature out, such as
    `(t: Transition, o?: DehydrateOptions) => DehydrateResult`.
  - `settle(router)` with a router typed `any` resolves with `any`: type the
    router.

* **ui-router-server:** `serverRouterPlugin` prerenders only a client build that
  reached `writeBundle`. A wrapper around the plugin must forward its
  `buildStart` and `writeBundle` hooks, or the prerender is skipped without a
  message; `ServerRouterPlugin` gains both as required members. With
  `build.write: false` the prerender is skipped; it failed with `ENOENT`. ([#3119](https://github.com/simshanith/lit-ui-router/issues/3119))

### Features

* **ui-router-server:** accept a ui-router-runtime router in the ssr entries ([#3100](https://github.com/simshanith/lit-ui-router/issues/3100)) ([492f0dc](https://github.com/simshanith/lit-ui-router/commit/492f0dc92e14247bda44503844583c24a66d0997)), references [#2916](https://github.com/simshanith/lit-ui-router/issues/2916) [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)

### Bug Fixes

* **ui-router-server:** apply a param type's pattern to urlPattern() groups ([#3073](https://github.com/simshanith/lit-ui-router/issues/3073)) ([7807a83](https://github.com/simshanith/lit-ui-router/commit/7807a83e5901a9829b66f3f6450d4fdc17db8003)), closes [#3071](https://github.com/simshanith/lit-ui-router/issues/3071)
* **ui-router-server:** report the bundler's error when the client build fails ([#3119](https://github.com/simshanith/lit-ui-router/issues/3119)) ([d44cfda](https://github.com/simshanith/lit-ui-router/commit/d44cfdae057924c7d008cf96522ac488cd1dc84f)), closes [#3094](https://github.com/simshanith/lit-ui-router/issues/3094)

### Code Refactoring

* **ui-router-server:** split prerender into load and run ([#3060](https://github.com/simshanith/lit-ui-router/issues/3060)) ([da112fc](https://github.com/simshanith/lit-ui-router/commit/da112fcdcf0f94c71e9470c109d558a09b960022))

### Build System

* **ui-router-server:** build types before lint:oxlint ([#3081](https://github.com/simshanith/lit-ui-router/issues/3081)) ([a769155](https://github.com/simshanith/lit-ui-router/commit/a76915564bdcf23e1229beb2253542717f7f464a))

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.17.0/) · [Diff from 0.16.0](https://lit-ui-router.dev/releases/ui-router-server/diff/0.16.0...0.17.0/)

## 0.16.0 (2026-12-24)

<!-- notes-through: adeb4ab796410d49ef9b6cf6559e816f59288c5a -->

### ⚠ BREAKING CHANGES

* **ui-router-server:** `serverRouterPlugin`'s `prerender` script now loads
  through the app's Vite plugins, `resolve.alias`, `define` and `base`. To
  keep loading it as 0.15 did, upgrade `lit-ui-router-ssr` in the same step
  and set `prerender: { entry, loader: 'isolated' }`; the value is deprecated,
  and a later minor removes it. The script has a server environment of
  its own: match it with `environment.config.consumer === 'server'` in
  `applyToEnvironment` to include or leave out a plugin. Which lifecycle hooks
  run for it, and on which copy of a plugin, can change in a minor release, so
  set up plugin state on first use in `resolveId`, `load` or `transform`.
  Check that aliases and `define` values make sense in a server environment,
  and that a script using `import.meta.env.BASE_URL`, now the build's `base`,
  doesn't add the base twice. Code that builds a `ViteBuildContext` by hand
  must add `environment.getTopLevelConfig()`.
* **ui-router-server:** `UrlPatternMatcher#parameters()` and `parameter()` on
  `ui-router-server/url-pattern/client` return `UrlPatternParam`, a type this
  package declares, in place of `@uirouter/core`'s `Param`. Code that assigns
  the result to core's `Param`, calls `param.type.encode()` without a guard, or
  reads a member `UrlPatternParam` leaves out no longer compiles; cast with
  `as unknown as Param[]` where core's type is needed. Behaviour is unchanged.

### Features

* **ui-router-server:** load the prerender script through the app's Vite plugins ([#2822](https://github.com/simshanith/lit-ui-router/issues/2822)) ([cce9b04](https://github.com/simshanith/lit-ui-router/commit/cce9b0439136d5eadcdf88a78f14b9389de6f38e))
* **ui-router-server:** run simulate mounts and the server location on a ui-router-runtime router ([#3044](https://github.com/simshanith/lit-ui-router/issues/3044)) ([16bdc19](https://github.com/simshanith/lit-ui-router/commit/16bdc19954cf41c845b8e6b68e49fe5411795cce)), closes [#2835](https://github.com/simshanith/lit-ui-router/issues/2835), references [#3009](https://github.com/simshanith/lit-ui-router/issues/3009) [#3054](https://github.com/simshanith/lit-ui-router/issues/3054)
* **ui-router-server:** run urlPatternPlugin on a ui-router-runtime router ([#3008](https://github.com/simshanith/lit-ui-router/issues/3008)) ([87f720b](https://github.com/simshanith/lit-ui-router/commit/87f720b44b27aa431af4a2b5a052555ce986bed4)), closes [#2844](https://github.com/simshanith/lit-ui-router/issues/2844)

### Bug Fixes

* **ui-router-server:** print a rejected param default as core does ([#2974](https://github.com/simshanith/lit-ui-router/issues/2974)) ([7ca842c](https://github.com/simshanith/lit-ui-router/commit/7ca842c22f5b0d50cdaf9bffa994c0746d7ffd35)), references [#2926](https://github.com/simshanith/lit-ui-router/issues/2926)

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.16.0/) · [Diff from 0.15.3](https://lit-ui-router.dev/releases/ui-router-server/diff/0.15.3...0.16.0/)

## 0.15.3 (2026-12-22)

<!-- notes-through: 17e888f0d3556e1703becf3772cfd2db731bf8a6 -->

### Code Refactoring

* **ui-router-server:** add internal array fields to compiled params ([#2944](https://github.com/simshanith/lit-ui-router/issues/2944)) ([eb4c89e](https://github.com/simshanith/lit-ui-router/commit/eb4c89eb86f064ecadf0d483b763e46f89f196c7))

### Performance Improvements

* **ci:** scope ui-router-server test:vite7-compat to Vite-touching suites ([#2787](https://github.com/simshanith/lit-ui-router/issues/2787)) ([41bc763](https://github.com/simshanith/lit-ui-router/commit/41bc763311f9a0524403a143f9f7a1644ea1dcb4))

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.15.3/) · [Diff from 0.15.2](https://lit-ui-router.dev/releases/ui-router-server/diff/0.15.2...0.15.3/)

## 0.15.2 (2026-12-14)

<!-- notes-through: 8f4218fbd9aed3b977a4d83c17f82148fed816df -->

### Code Refactoring

* return nothing from void functions on early exits ([#2780](https://github.com/simshanith/lit-ui-router/issues/2780)) ([cd42182](https://github.com/simshanith/lit-ui-router/commit/cd42182a98f86c9b537eba64c673c8d250ae4ab6))

### Performance Improvements

* **ci:** avoid duplicating test alongside test:coverage in ci:pull_request ([#2755](https://github.com/simshanith/lit-ui-router/issues/2755)) ([f1cad62](https://github.com/simshanith/lit-ui-router/commit/f1cad6265f644d4ec6f106ecf92c02824011294d))

<details>
<summary>Also touched this package (1)</summary>

* **ui-router-runtime:** throw short error codes in production builds ([#2724](https://github.com/simshanith/lit-ui-router/pull/2724))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.15.2/) · [Diff from 0.15.1](https://lit-ui-router.dev/releases/ui-router-server/diff/0.15.1...0.15.2/)

## 0.15.1 (2026-12-13)

<!-- notes-through: 0a18ac0845e085f014c2cf000f2320a868cc972c -->

### Bug Fixes

* **ui-router-server:** accept hono 5 as a peer ([#2737](https://github.com/simshanith/lit-ui-router/issues/2737)) ([0a18ac0](https://github.com/simshanith/lit-ui-router/commit/0a18ac0845e085f014c2cf000f2320a868cc972c))
* **ui-router-server:** typecheck the hono entry against hono 4.0.0 ([#2736](https://github.com/simshanith/lit-ui-router/issues/2736)) ([b140419](https://github.com/simshanith/lit-ui-router/commit/b1404197738958d6f4a8f95f63df3fae961c8924))

### Peer Dependencies

* **ui-router-server:** the hono peer widens from ^4.0.0 to ^4.0.0 || ^5.0.0.

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.15.1/) · [Diff from 0.15.0](https://lit-ui-router.dev/releases/ui-router-server/diff/0.15.0...0.15.1/)

## 0.15.0 (2026-12-13)

<!-- notes-through: d9728ea869e6fac2e111046aa8d7a7ea1cd16121 -->

### Features

* **ui-router-runtime:** extract the headless runtime into its own package ([#2690](https://github.com/simshanith/lit-ui-router/issues/2690)) ([4907862](https://github.com/simshanith/lit-ui-router/commit/4907862a6e045b2027f3032eb974a73dd4e1ac50)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636) [#2697](https://github.com/simshanith/lit-ui-router/issues/2697)
* **ui-router-server:** move url-matcher, url-parts and state-url to `@repo/router-url` ([#2689](https://github.com/simshanith/lit-ui-router/issues/2689)) ([4590f10](https://github.com/simshanith/lit-ui-router/commit/4590f10152e592946854e264130041ef23f8131a)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)
  * `ui-router-server/url-matcher` now also exports the `UrlCompileConfig` and `RawParams` types, and `RouterUrlConfig` extends `UrlCompileConfig`.

### Deep `dist/` paths

These modules were reachable only through the undocumented `./dist/*` export.

* The 17 `dist/runtime-*` modules are removed, with their `dist/development/` twins: `glob`, `globals`, `hook-registry`, `location`, `params`, `path`, `promise`, `rejection`, `router`, `state-tree`, `target-state`, `transition-hook`, `transition-service`, `transition`, `url-matcher`, `url-rules` and `url-service`. They were `@internal`; the headless runtime now ships as `ui-router-runtime`.
* `dist/state-url.*` and `dist/url-parts.*`, with their `dist/development/` twins, moved to `dist/shared/`.
* `dist/shared/` also gains `compiled-param` and `url-format`: the inlined url matcher carries the `@repo/router-url` refactors from [#2702](https://github.com/simshanith/lit-ui-router/pull/2702), [#2703](https://github.com/simshanith/lit-ui-router/pull/2703) and [#2705](https://github.com/simshanith/lit-ui-router/pull/2705). The `ui-router-server/url-matcher` exports are unchanged by them.

<details>
<summary>Also touched this package (2)</summary>

* **ui-router-runtime:** split format-only url matcher from matching and sorting ([#2703](https://github.com/simshanith/lit-ui-router/pull/2703))
* **ui-router-runtime:** compile state urls lazily when a url plugin installs ([#2702](https://github.com/simshanith/lit-ui-router/pull/2702))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.15.0/) · [Diff from 0.14.0](https://lit-ui-router.dev/releases/ui-router-server/diff/0.14.0...0.15.0/)

## 0.14.0 (2026-12-10)

<!-- notes-through: 8ee558d07da6fcc03af6088e81617969f396c726 -->

### Features

* **ui-router-server:** read search params and the hash in url-matcher's exec ([#2671](https://github.com/simshanith/lit-ui-router/issues/2671)) ([81c60b0](https://github.com/simshanith/lit-ui-router/commit/81c60b009500c74579bd18533bcbdb0201cf4843)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)
* **ui-router-server:** run setup hooks on simulate mounts, with request locals and a denied shell ([#2666](https://github.com/simshanith/lit-ui-router/issues/2666)) ([c381f3d](https://github.com/simshanith/lit-ui-router/commit/c381f3d66de5ea40a75e1eb657e87d0a5918ae52))
* **ui-router-server:** serve the shell at 400 for a url its route cannot decode ([#2662](https://github.com/simshanith/lit-ui-router/issues/2662)) ([7a35504](https://github.com/simshanith/lit-ui-router/commit/7a3550409ff3914afec00a738f2e38b3c675e876))

### Bug Fixes

* **ui-router-server:** join an array path param value with dashes, as core's format does ([#2681](https://github.com/simshanith/lit-ui-router/issues/2681)) ([9282884](https://github.com/simshanith/lit-ui-router/commit/9282884977c0928451edf929cd9b025b35a669e1))
* **ui-router-server:** keep a request fragment out of the Connect redirect search ([#2661](https://github.com/simshanith/lit-ui-router/issues/2661)) ([f8503e6](https://github.com/simshanith/lit-ui-router/commit/f8503e66d1691c2275ab2f9a3ae9884e9591c782)), references [#2091](https://github.com/simshanith/lit-ui-router/issues/2091)
* **ui-router-server:** keep inherit and dynamic on array-wrapped param types ([#2669](https://github.com/simshanith/lit-ui-router/issues/2669)) ([90c88e3](https://github.com/simshanith/lit-ui-router/commit/90c88e3ec236a650d9045c0692a6be51cc1037fc))

<details>
<summary>Also touched this package (3)</summary>

* **ui-router-server:** add internal Rejection, TargetState and hook registry for modular runtime ([#2657](https://github.com/simshanith/lit-ui-router/pull/2657))
* **ui-router-server:** add the internal async Transition pipeline for the modular runtime ([#2664](https://github.com/simshanith/lit-ui-router/pull/2664))
* **ui-router-server:** add the internal StateService, plugins, memory location and url rules for the modular runtime ([#2672](https://github.com/simshanith/lit-ui-router/pull/2672))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.14.0/) · [Diff from 0.13.0](https://lit-ui-router.dev/releases/ui-router-server/diff/0.13.0...0.14.0/)

## 0.13.0 (2026-12-09)

<!-- notes-through: 00d9e6f0c69ea60b9a70a262f1004b926a4a1328 -->

### ⚠ BREAKING CHANGES

* **ui-router-server:** createServerRouter (and prerender) need a `simulate` loader,
  `() => import('ui-router-server/strategies/simulate')`, for any 'simulate'
  mount, and the ui-router-server/router/matcher subpath is removed; import
  createServerRouter from ui-router-server instead.
* **ui-router-server:** the ui-router-server/matcher subpath is now
  ui-router-server/url-matcher and ui-router-server/simulate is now
  ui-router-server/headless; the old subpaths are removed.

### Features

* **ui-router-server:** allow custom and overridden param types in route compilation ([#2649](https://github.com/simshanith/lit-ui-router/issues/2649)) ([8d67285](https://github.com/simshanith/lit-ui-router/commit/8d672857ed55ba210ea87fc95c6d55522dddeb8b))
* **ui-router-server:** export matcher-only urlPatternMatcherCompiler without client plugin ([#2647](https://github.com/simshanith/lit-ui-router/issues/2647)) ([bb8d30d](https://github.com/simshanith/lit-ui-router/commit/bb8d30d933172060f00d863ccb037d1474153e85))
* **ui-router-server:** inject simulate strategy and remove ./router/matcher ([#2642](https://github.com/simshanith/lit-ui-router/issues/2642)), closes [#2629](https://github.com/simshanith/lit-ui-router/issues/2629)
* **ui-router-server:** rename ./matcher to ./url-matcher and ./simulate to ./headless ([#2640](https://github.com/simshanith/lit-ui-router/issues/2640)), closes [#2485](https://github.com/simshanith/lit-ui-router/issues/2485)
* **ui-router-server:** type redirect and otherwise targets from as const routes ([#2645](https://github.com/simshanith/lit-ui-router/issues/2645)) ([130ed64](https://github.com/simshanith/lit-ui-router/commit/130ed6422bca92a7c25c15bcefa2b6e6e58dd603))

### Bug Fixes

* **ui-router-server:** honor a param declaration's raw setting when formatting ([#2638](https://github.com/simshanith/lit-ui-router/issues/2638)) ([f220f79](https://github.com/simshanith/lit-ui-router/commit/f220f798c12c7b05c626ea1dc3d80a4a3ede3717))
* **ui-router-server:** match core query array formatting and array defaults ([#2646](https://github.com/simshanith/lit-ui-router/issues/2646)) ([62ea337](https://github.com/simshanith/lit-ui-router/commit/62ea337251a1a30751f33585c307bfe28e0ce8c4))
* **ui-router-server:** scope settle() to the transition it started ([#2639](https://github.com/simshanith/lit-ui-router/issues/2639)) ([c959b65](https://github.com/simshanith/lit-ui-router/commit/c959b65584aaaf1cee1ca5047730e8bb68432b4a)), closes [#2518](https://github.com/simshanith/lit-ui-router/issues/2518)

### Documentation

* pin the GitHub release badge color to blue ([#2625](https://github.com/simshanith/lit-ui-router/issues/2625)) ([5c71c4e](https://github.com/simshanith/lit-ui-router/commit/5c71c4edfcc7ea75ad984db3be0aa1cfb2b2109e))

<details>
<summary>Also touched this package (3)</summary>

* **ui-router-server:** add internal mutable StateRegistry for modular runtime ([#2648](https://github.com/simshanith/lit-ui-router/pull/2648))
* **examples:** add a shared urlPattern() route table example ([#2617](https://github.com/simshanith/lit-ui-router/pull/2617))
* **www:** add a urlPattern() guide ([#2612](https://github.com/simshanith/lit-ui-router/pull/2612))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.13.0/) · [Diff from 0.12.0](https://lit-ui-router.dev/releases/ui-router-server/diff/0.12.0...0.13.0/)

## 0.12.0 (2026-12-06)

<!-- notes-through: 05e64b6bdfe4a4fe79e4350ea3c202abe3ffc53f -->

### ⚠ BREAKING CHANGES

* **ui-router-server:** a url param takes its config from the state whose url declares it, as
  @uirouter/core does. A descendant that redeclares an ancestor's url param no longer overrides
  it: under a parent `/:lang` that defaults to `en`, a child redeclaring `fr` formats as
  `/en/docs`, where it was `/fr/docs`. Move the declaration to the state whose url has the
  placeholder ([#2437](https://github.com/simshanith/lit-ui-router/issues/2437)).

### Features

* **ui-router-server:** add a ui-router-server/router/matcher entry for single-file bundles ([#2407](https://github.com/simshanith/lit-ui-router/issues/2407)) ([e1a3e43](https://github.com/simshanith/lit-ui-router/commit/e1a3e437558755ef7be1e62413b1289ece4462de)), references [#2309](https://github.com/simshanith/lit-ui-router/issues/2309)
* **ui-router-server:** add urlPattern() state urls matched by the platform URLPattern ([#2279](https://github.com/simshanith/lit-ui-router/issues/2279)) ([3116070](https://github.com/simshanith/lit-ui-router/commit/311607086e425df1fbd1f88ae9f8c03be9b39280)), closes [#2272](https://github.com/simshanith/lit-ui-router/issues/2272) [#2382](https://github.com/simshanith/lit-ui-router/issues/2382), references [#2437](https://github.com/simshanith/lit-ui-router/issues/2437)
* **ui-router-server:** coerce a urlPattern() url to its readable pattern ([#2589](https://github.com/simshanith/lit-ui-router/issues/2589)) ([05e64b6](https://github.com/simshanith/lit-ui-router/commit/05e64b6bdfe4a4fe79e4350ea3c202abe3ffc53f))
* **ui-router-server:** export resetRouter from ui-router-server/ssr ([#2595](https://github.com/simshanith/lit-ui-router/issues/2595)) ([2cbe2ea](https://github.com/simshanith/lit-ui-router/commit/2cbe2ea2369e3116d5817a0645fb59bc9795508d)), references [#2388](https://github.com/simshanith/lit-ui-router/issues/2388)
* **ui-router-server:** keep the pattern literal in urlPattern()'s return type ([#2590](https://github.com/simshanith/lit-ui-router/issues/2590)) ([10b2b90](https://github.com/simshanith/lit-ui-router/commit/10b2b905833836239ee7c4d5ade2a19121d68491)), references [#2274](https://github.com/simshanith/lit-ui-router/issues/2274)
* **ui-router-server:** serve the children of an abstract state that has a url ([#2212](https://github.com/simshanith/lit-ui-router/issues/2212)) ([06c1156](https://github.com/simshanith/lit-ui-router/commit/06c1156dd4fa68f6231fd2393819a8fd72135066))
* **ui-router-server:** take a urlPattern option on installServerLocation ([#2586](https://github.com/simshanith/lit-ui-router/issues/2586)) ([8f6129e](https://github.com/simshanith/lit-ui-router/commit/8f6129e09ac241fd1ce60476e263b99d05055ee3)), closes [#2581](https://github.com/simshanith/lit-ui-router/issues/2581)

### Bug Fixes

* **ui-router-server:** escape decoded-path spaces and refuse dot-segment hrefs in urlPattern() ([#2579](https://github.com/simshanith/lit-ui-router/issues/2579)) ([789ce49](https://github.com/simshanith/lit-ui-router/commit/789ce4954a9dadcff89aaba0bde79eb89bf0f849)), references [#2578](https://github.com/simshanith/lit-ui-router/issues/2578) [#2277](https://github.com/simshanith/lit-ui-router/issues/2277)
* **ui-router-server:** reject backslashes in urlPattern() so both URLPattern engines agree ([#2588](https://github.com/simshanith/lit-ui-router/issues/2588)) ([24de09c](https://github.com/simshanith/lit-ui-router/commit/24de09c168c24fd0fb41812e2e0153421aa66416)), references [#2578](https://github.com/simshanith/lit-ui-router/issues/2578) [#2584](https://github.com/simshanith/lit-ui-router/issues/2584)
* **ui-router-server:** skip core's lazy load retry in redirectedTo ([#2544](https://github.com/simshanith/lit-ui-router/issues/2544)) ([e8579dc](https://github.com/simshanith/lit-ui-router/commit/e8579dc48a63a20772ba63e4ee33017bc04a7286)), closes [#2542](https://github.com/simshanith/lit-ui-router/issues/2542)
* **ui-router-server:** take a url param's config from the state whose url declares it ([#2437](https://github.com/simshanith/lit-ui-router/issues/2437)) ([d0ff039](https://github.com/simshanith/lit-ui-router/commit/d0ff0394087224601bde41c0f8750e3df1862455))

### Code Refactoring

* **ui-router-server:** share the matcher's param code and mayMatchSlash for a second route kind ([#2278](https://github.com/simshanith/lit-ui-router/issues/2278)) ([1e881f5](https://github.com/simshanith/lit-ui-router/commit/1e881f5b361f15aff45048e6fc30a4237c4c874a)), references [#2272](https://github.com/simshanith/lit-ui-router/issues/2272)

<details>
<summary>Also touched this package (1)</summary>

* **ui-router-registry:** infer params from a urlPattern() url's literal ([#2591](https://github.com/simshanith/lit-ui-router/pull/2591))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.12.0/) · [Diff from 0.11.3](https://lit-ui-router.dev/releases/ui-router-server/diff/0.11.3...0.12.0/)

## 0.11.3 (2026-11-26)

<!-- notes-through: e211ca93457aca5140c1d4c678d64c633a786495 -->

### Bug Fixes

* **ui-router-server:** accept name[] params whose config sets array: false ([#2415](https://github.com/simshanith/lit-ui-router/issues/2415)) ([e211ca9](https://github.com/simshanith/lit-ui-router/commit/e211ca93457aca5140c1d4c678d64c633a786495))

### Documentation

* **ui-router-server:** document single-file bundles of matcher-only routers ([#2406](https://github.com/simshanith/lit-ui-router/issues/2406)) ([8f4a428](https://github.com/simshanith/lit-ui-router/commit/8f4a428fddc6a7248b1dd04fa2a3bca4526f7619))

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.11.3/) · [Diff from 0.11.2](https://lit-ui-router.dev/releases/ui-router-server/diff/0.11.2...0.11.3/)

## 0.11.2 (2026-11-22)

### Bug Fixes

* **lit-ui-router-ssr:** prerender each page with its own resolves when only a dynamic param changes ([#2356](https://github.com/simshanith/lit-ui-router/issues/2356)) ([454e43f](https://github.com/simshanith/lit-ui-router/commit/454e43fa99332174b8b405906dc015bc8c8aa4ae))

  In this package the router pool's reset now also deactivates active view configs, which is a no-op for its headless routers.

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.11.2/) · [Diff from 0.11.1](https://lit-ui-router.dev/releases/ui-router-server/diff/0.11.1...0.11.2/)

## 0.11.1 (2026-11-14)

### Bug Fixes

* **ui-router-server:** keep the shell asset's own Link header beside the canonical one ([#2146](https://github.com/simshanith/lit-ui-router/issues/2146)) ([d09fac8](https://github.com/simshanith/lit-ui-router/commit/d09fac8d594fab2cc02d55694a02f8d460362d61))
* **ui-router-server:** keep the vite preview page lookup inside outDir ([#2149](https://github.com/simshanith/lit-ui-router/issues/2149)) ([8e6c4f1](https://github.com/simshanith/lit-ui-router/commit/8e6c4f1511bccdbdf061fbe7a3aaa0235990242b))
* **ui-router-server:** pass a throw inside the Connect verdict callback to next(error) ([#2138](https://github.com/simshanith/lit-ui-router/issues/2138)) ([ca404e6](https://github.com/simshanith/lit-ui-router/commit/ca404e6d26cf5aa58227e4b0751f3558c6321b75))
* **ui-router-server:** reject a listed prerender path with a malformed percent-escape ([#2170](https://github.com/simshanith/lit-ui-router/issues/2170)) ([22271c1](https://github.com/simshanith/lit-ui-router/commit/22271c1e5df57fa363e340e317824107ff1dcdff))
* **ui-router-server:** report a redirectTo that lands where the router already stands ([#2142](https://github.com/simshanith/lit-ui-router/issues/2142)) ([d9e12f7](https://github.com/simshanith/lit-ui-router/commit/d9e12f7b8881413ec47cce4ec5982dee7f9eee7b))
* **ui-router-server:** serve the shell for a malformed percent-escape on matcher mounts ([#2140](https://github.com/simshanith/lit-ui-router/issues/2140)) ([52d3030](https://github.com/simshanith/lit-ui-router/commit/52d30303fe760d9706e7ca9570440257a5efc0fe))
* **ui-router-server:** write decoded prerender file names and encoded _redirects lines ([#2155](https://github.com/simshanith/lit-ui-router/issues/2155)) ([4d3e227](https://github.com/simshanith/lit-ui-router/commit/4d3e227c4a3d3ceb0f001c4f1c1630fa82b6fee4)), closes [#2154](https://github.com/simshanith/lit-ui-router/issues/2154)

### Documentation

* **ui-router-server:** note that the core-free entries' types reference `@uirouter/core` ([#2156](https://github.com/simshanith/lit-ui-router/issues/2156)) ([838ffc6](https://github.com/simshanith/lit-ui-router/commit/838ffc6e34a95fcebf7bf1d662b8227c34b359b9))

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.11.1/) · [Diff from 0.11.0](https://lit-ui-router.dev/releases/ui-router-server/diff/0.11.0...0.11.1/)

## 0.11.0 (2026-11-12)

### ⚠ BREAKING CHANGES

* **ui-router-server:** the Connect, fetch and Hono adapters' canonical Link on a
  status-less shell names the request's path, not the mount base.

### Features

* **ui-router-server:** derive a mount's routes from data-only state declarations ([#2056](https://github.com/simshanith/lit-ui-router/issues/2056)) ([6e811b6](https://github.com/simshanith/lit-ui-router/commit/6e811b68b1251bc7e9a6b23ec5a3718a5218bb14)), closes [#2053](https://github.com/simshanith/lit-ui-router/issues/2053)
* **ui-router-server:** export withBase from the prerender entry ([#2076](https://github.com/simshanith/lit-ui-router/issues/2076)) ([2838e5c](https://github.com/simshanith/lit-ui-router/commit/2838e5c30f17d2ca6ba9ea810b5e2eaf08526821))
* **ui-router-server:** report each prerendered page's status on EmittedPage ([#2061](https://github.com/simshanith/lit-ui-router/issues/2061)) ([1a03fc9](https://github.com/simshanith/lit-ui-router/commit/1a03fc9154875d5e1ef37d3861e8f30622da4fb6))
* **ui-router-server:** report seed adoption and prerendered paths through onSeed and onPath ([#2046](https://github.com/simshanith/lit-ui-router/issues/2046)) ([5f47d44](https://github.com/simshanith/lit-ui-router/commit/5f47d44fad38128d8d8fbdb97293b41adbac8025))

### Bug Fixes

* **ui-router-server:** keep a redirect verdict's Location on this origin ([#2083](https://github.com/simshanith/lit-ui-router/issues/2083)) ([9f4e0da](https://github.com/simshanith/lit-ui-router/commit/9f4e0da80993fbef2cc868add63ba6f57f0933b7)), closes [#2082](https://github.com/simshanith/lit-ui-router/issues/2082)
* **ui-router-server:** name the request's own path in the shell's canonical Link ([#2054](https://github.com/simshanith/lit-ui-router/issues/2054)) ([96a9111](https://github.com/simshanith/lit-ui-router/commit/96a91117c7f91c72b56f25bbd541bdc32283f6e9))
* **ui-router-server:** redirect a request path that begins with // to its collapsed spelling ([#2096](https://github.com/simshanith/lit-ui-router/issues/2096)) ([e94aad7](https://github.com/simshanith/lit-ui-router/commit/e94aad7100087af5476e21a46bd59e61b7672b0f)), closes [#2082](https://github.com/simshanith/lit-ui-router/issues/2082)

<details>
<summary>Also touched this package (1)</summary>

* **tools:** give the tools CLIs one --json and --json-out convention ([#2063](https://github.com/simshanith/lit-ui-router/pull/2063))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-server/0.11.0/) · [Diff from 0.10.0](https://lit-ui-router.dev/releases/ui-router-server/diff/0.10.0...0.11.0/)

## 0.10.0 (2026-11-11)

### Features

* **ui-router-server:** carry Vite's base into the adapters, plugin and prerender ([#2017](https://github.com/simshanith/lit-ui-router/issues/2017)) ([740888c](https://github.com/simshanith/lit-ui-router/commit/740888c2b2ba358c4dfa52a122e927df6a604b12)), closes [#2010](https://github.com/simshanith/lit-ui-router/issues/2010)

## 0.9.0 (2026-11-09)

### ⚠ BREAKING CHANGES

* **ui-router-server:** PrerenderOptions.trailingSlash is removed. Drop trailingSlash: 'both'; it was
  the default and the behaviour stays under the 'as-requested' policy. trailingSlash: 'exact' has
  no replacement: a redirect's line is always paired with its other spelling. To canonicalize
  pages, set config.trailingSlash on the mount instead.
* **ui-router-server:** ServerLocationOptions.strictMode is removed; `strictMode: x` becomes
  `urlConfig: { strict: x }`.

### Features

* **ui-router-server:** add a trailing-slash policy that matching and href formatting share ([#1959](https://github.com/simshanith/lit-ui-router/issues/1959)) ([c19674e](https://github.com/simshanith/lit-ui-router/commit/c19674eeb9f460f1e997020de9b5ab9dd923f44a)), closes [#1948](https://github.com/simshanith/lit-ui-router/issues/1948)
* **ui-router-server:** answer a redirectTo at its state's redirectStatusCode, at verdict and settle ([#1919](https://github.com/simshanith/lit-ui-router/issues/1919)) ([ef32683](https://github.com/simshanith/lit-ui-router/commit/ef3268359bc58e1ff5383cc14f67a8c3f3499260)), closes [#1916](https://github.com/simshanith/lit-ui-router/issues/1916)
* **ui-router-server:** nest routes under a search param, and accept dynamic in param declarations ([#1954](https://github.com/simshanith/lit-ui-router/issues/1954)) ([d684aa2](https://github.com/simshanith/lit-ui-router/commit/d684aa2910cb208cc765ddda3d09d2a8d73fe889))
* **ui-router-server:** write client-side redirect pages for hosts without redirect rules ([#1958](https://github.com/simshanith/lit-ui-router/issues/1958)) ([26720fe](https://github.com/simshanith/lit-ui-router/commit/26720fe0f2451fecbad0f11443f52ef098fe19f0)), closes [#1918](https://github.com/simshanith/lit-ui-router/issues/1918)

### Bug Fixes

* **ui-router-server:** flush the prerender worker's output before the build fails on an entry error ([#1939](https://github.com/simshanith/lit-ui-router/issues/1939)) ([2f15eee](https://github.com/simshanith/lit-ui-router/commit/2f15eee6acdd474223df669b04df2bd502c9c960))
* **ui-router-server:** register a copy of each state declaration on routers it builds ([#1942](https://github.com/simshanith/lit-ui-router/issues/1942)) ([7bdd3cf](https://github.com/simshanith/lit-ui-router/commit/7bdd3cf0bd48783ba4e25f2357e52538c6e515f1))

### Code Refactoring

* **ui-router-server:** remove the deprecated strictMode shorthand ([#1957](https://github.com/simshanith/lit-ui-router/issues/1957)) ([68c6670](https://github.com/simshanith/lit-ui-router/commit/68c66706af41f764608a5cc66fda9f6e8a020b8f))

### Build System

* drop stale overrides, knip ignores and lint disables from the exception lists ([#1909](https://github.com/simshanith/lit-ui-router/issues/1909)) ([52faefd](https://github.com/simshanith/lit-ui-router/commit/52faefd28347d7437db68607d629f5a6f02c8ad7)), references [#721](https://github.com/simshanith/lit-ui-router/issues/721) [#1448](https://github.com/simshanith/lit-ui-router/issues/1448) [#1474](https://github.com/simshanith/lit-ui-router/issues/1474) [#1534](https://github.com/simshanith/lit-ui-router/issues/1534) [#1907](https://github.com/simshanith/lit-ui-router/issues/1907) [#1901](https://github.com/simshanith/lit-ui-router/issues/1901)
* **lint:** type-check doc-comment `@example` blocks on the TypeScript 7.1 API ([#1769](https://github.com/simshanith/lit-ui-router/issues/1769)) ([cc4269e](https://github.com/simshanith/lit-ui-router/commit/cc4269eaaac9d93b993d634f9ce017b15efa64b5)), closes [#1756](https://github.com/simshanith/lit-ui-router/issues/1756)
* **lint:** type-check opted-in Markdown ts blocks on the TypeScript 7.1 API ([#1663](https://github.com/simshanith/lit-ui-router/issues/1663)) ([1ee0ce3](https://github.com/simshanith/lit-ui-router/commit/1ee0ce3464c1a66d3d4655e10c4ef17eab936566))

## 0.8.1 (2026-11-03)

### Bug Fixes

* **ui-router-server:** flush the prerender worker's output before it posts the result ([#1857](https://github.com/simshanith/lit-ui-router/issues/1857)) ([162a417](https://github.com/simshanith/lit-ui-router/commit/162a417a3aa846cfc25c999e1b9603eabc8ac22d))

## 0.8.0 (2026-11-03)

### Features

* **ui-router-server:** prerender the built app from serverRouterPlugin after vite build ([#1811](https://github.com/simshanith/lit-ui-router/issues/1811)) ([8cb4d63](https://github.com/simshanith/lit-ui-router/commit/8cb4d63fcd4d9abc113d232879cf197e5c7405ef)), references [#1816](https://github.com/simshanith/lit-ui-router/issues/1816)
* **ui-router-server:** run the prerender entry in a worker with preload modules ([#1823](https://github.com/simshanith/lit-ui-router/issues/1823)) ([c279fb3](https://github.com/simshanith/lit-ui-router/commit/c279fb344182d55c0812ae63e7495280ba5028cf))
* **ui-router-server:** support Vite 7 for the prerender build step ([#1812](https://github.com/simshanith/lit-ui-router/issues/1812)) ([302c744](https://github.com/simshanith/lit-ui-router/commit/302c7445e01a74b04b5a3ce9ad49d8d4c1a96c49))

### Build System

* **turbo:** order ui-router-server tests after its own build:js ([#1719](https://github.com/simshanith/lit-ui-router/issues/1719)) ([a86aa6c](https://github.com/simshanith/lit-ui-router/commit/a86aa6ced5275cb7126d6c44220c83e3e126b410))

### Documentation

* fix doc examples the TypeScript 7.1 checker spikes flag ([#1808](https://github.com/simshanith/lit-ui-router/issues/1808)) ([9bd5fb4](https://github.com/simshanith/lit-ui-router/commit/9bd5fb4270687400d5ae0aca8b9464db371262e8))
* fix five doc-comment examples that don't type-check ([#1776](https://github.com/simshanith/lit-ui-router/issues/1776)) ([0007855](https://github.com/simshanith/lit-ui-router/commit/0007855eaeaa3b4a08298d774474addb0d972026)), references [#1665](https://github.com/simshanith/lit-ui-router/issues/1665) [#1769](https://github.com/simshanith/lit-ui-router/issues/1769)

## 0.7.1 (2026-10-31)

### Bug Fixes

* **ui-router-server:** accept 0 and "" as a transporter's encoding ([#1712](https://github.com/simshanith/lit-ui-router/issues/1712)) ([967443f](https://github.com/simshanith/lit-ui-router/commit/967443fbee4fe282dd9c367f03bf6af0302888ad))

### Documentation

* name response states now that ui-router-server 0.7 ships them ([#1709](https://github.com/simshanith/lit-ui-router/issues/1709)) ([1db6b2d](https://github.com/simshanith/lit-ui-router/commit/1db6b2dc2aef3e2f56c540aefda44dfebd61a741))

## 0.7.0 (2026-10-31)

### Features

* **ui-router-server:** declare response states and prerender their bodies ([#1694](https://github.com/simshanith/lit-ui-router/issues/1694)) ([cc52724](https://github.com/simshanith/lit-ui-router/commit/cc527244014ae177ad9a11e48fdff9a3b204eba8))
* **ui-router-server:** keep a resolve out of the dehydrated payload with shouldDehydrate ([#1690](https://github.com/simshanith/lit-ui-router/issues/1690)) ([a9f4d27](https://github.com/simshanith/lit-ui-router/commit/a9f4d27bcaf07bc94caab3ce5bcb6fbc0b799a40))
* **ui-router-server:** let dehydrate and seed carry custom types through named transporters ([#1703](https://github.com/simshanith/lit-ui-router/issues/1703)) ([0627f9d](https://github.com/simshanith/lit-ui-router/commit/0627f9d9bf2f8c18f5a380e19d9db62a95d8900f))

## 0.6.0 (2026-10-30)

### Features

* **ui-router-server:** add a delegate verdict that hands matching requests to host handlers ([#1438](https://github.com/simshanith/lit-ui-router/issues/1438)) ([1c2cac9](https://github.com/simshanith/lit-ui-router/commit/1c2cac9bf9ec82b6fbc3f17315354d2e1fed1c2b)), references [#1435](https://github.com/simshanith/lit-ui-router/issues/1435) [#1306](https://github.com/simshanith/lit-ui-router/issues/1306) [#1439](https://github.com/simshanith/lit-ui-router/issues/1439)
* **ui-router-server:** move the prerender loop into a ui-router-server/prerender entry ([#1657](https://github.com/simshanith/lit-ui-router/issues/1657)) ([9266018](https://github.com/simshanith/lit-ui-router/commit/92660184d9980e90964f7e785d5efeb5cae43b42)), references [#1586](https://github.com/simshanith/lit-ui-router/issues/1586)

### Bug Fixes

* **ui-router-server:** keep serveShell required and let every mount own its paths ([#1675](https://github.com/simshanith/lit-ui-router/issues/1675)) ([a83b79b](https://github.com/simshanith/lit-ui-router/commit/a83b79b48f242ecd698382b1957d6bd5a9e98e88))
* **ui-router-server:** let delegate-only mounts pass through and keep delegate keys checked ([#1673](https://github.com/simshanith/lit-ui-router/issues/1673)) ([3ab9092](https://github.com/simshanith/lit-ui-router/commit/3ab90929a8d23dda96e259d7396a274c5b05398e)), references [#1435](https://github.com/simshanith/lit-ui-router/issues/1435)

### Performance Improvements

* **ui-router-server:** merge route params into one object per route ([#1666](https://github.com/simshanith/lit-ui-router/issues/1666)) ([26b5b65](https://github.com/simshanith/lit-ui-router/commit/26b5b65be7f5d638999155515194df74bea68460))

### Documentation

* **ui-router-server:** add a when-to-use section ([#1674](https://github.com/simshanith/lit-ui-router/issues/1674)) ([bfef92b](https://github.com/simshanith/lit-ui-router/commit/bfef92b943f2fba0e781e0578ca269420c1270a9))
* **ui-router-server:** link the when-to-use section to the 404 guidance ([#1678](https://github.com/simshanith/lit-ui-router/issues/1678)) ([0175f16](https://github.com/simshanith/lit-ui-router/commit/0175f167f4503f9101985ef5daafa1f9d5169606))

## 0.5.0 (2026-10-29)

### Features

* **ui-router-server:** add settle on a lit-free ssr entry ([#1579](https://github.com/simshanith/lit-ui-router/issues/1579)) ([001045e](https://github.com/simshanith/lit-ui-router/commit/001045e66d8523d3be276d45777da24752a1cc97)), references [#1028](https://github.com/simshanith/lit-ui-router/issues/1028) [#1586](https://github.com/simshanith/lit-ui-router/issues/1586)
* **ui-router-server:** compose matcher urls along parent, as core does ([#1636](https://github.com/simshanith/lit-ui-router/issues/1636)) ([abf6fa1](https://github.com/simshanith/lit-ui-router/commit/abf6fa1233a4cfbc8dfa61745cfc62f2cd26169f)), closes [#1635](https://github.com/simshanith/lit-ui-router/issues/1635)
* **ui-router-server:** dehydrate and seed the resolve payload ([#1580](https://github.com/simshanith/lit-ui-router/issues/1580)) ([1cd9545](https://github.com/simshanith/lit-ui-router/commit/1cd954559604dabdcb4d0a419ac42b07b38f0fba)), references [#1028](https://github.com/simshanith/lit-ui-router/issues/1028) [#1019](https://github.com/simshanith/lit-ui-router/issues/1019) [#1586](https://github.com/simshanith/lit-ui-router/issues/1586)

### Documentation

* link the package README release badges to each package's latest GitHub release ([#1501](https://github.com/simshanith/lit-ui-router/issues/1501)) ([9e96854](https://github.com/simshanith/lit-ui-router/commit/9e96854750595230146252667c85ea7b2fc1714d))

## 0.4.0 (2026-10-16)

### Features

* **ui-router-server:** implement a trie route matcher ([#1285](https://github.com/simshanith/lit-ui-router/issues/1285)) ([b35db79](https://github.com/simshanith/lit-ui-router/commit/b35db797f2f67702c6c826c89b57f61b297ae2a9)), references [#1282](https://github.com/simshanith/lit-ui-router/issues/1282)
* **ui-router-server:** let a mount match with the route trie ([#1412](https://github.com/simshanith/lit-ui-router/issues/1412)) ([1af02cb](https://github.com/simshanith/lit-ui-router/commit/1af02cb3bb5f17260d317fdd890f59580bb496d6)), references [#1285](https://github.com/simshanith/lit-ui-router/issues/1285) [#1282](https://github.com/simshanith/lit-ui-router/issues/1282)
* **ui-router-server:** share a mount's url config with any router ([#1335](https://github.com/simshanith/lit-ui-router/issues/1335)) ([4faf271](https://github.com/simshanith/lit-ui-router/commit/4faf271e2cce8234f084626d733395c8e0bd93f7))
* **ui-router-server:** warn about mounts whose bare base 404s, with diagnoseMounts(router) and per-mount ignoreDiagnostics ([#1383](https://github.com/simshanith/lit-ui-router/issues/1383)) ([1c0b785](https://github.com/simshanith/lit-ui-router/commit/1c0b785308dc39f0fd141f6b53cd4b01b52385f7)), closes [#805](https://github.com/simshanith/lit-ui-router/issues/805), references [#dev-gate](https://github.com/simshanith/lit-ui-router/issues/dev-gate) [#dev-gate](https://github.com/simshanith/lit-ui-router/issues/dev-gate) [#dev-gate](https://github.com/simshanith/lit-ui-router/issues/dev-gate) [#dev-gate](https://github.com/simshanith/lit-ui-router/issues/dev-gate) [#dev-gate](https://github.com/simshanith/lit-ui-router/issues/dev-gate)

### Bug Fixes

* **ui-router-server:** reject strictMode in installServerLocation after states are registered ([#1346](https://github.com/simshanith/lit-ui-router/issues/1346)) ([5360dc3](https://github.com/simshanith/lit-ui-router/commit/5360dc384e74a94d8d89fbc19ec8650413bfcbf0))

## 0.3.1 (2026-10-15)

### Bug Fixes

* **ui-router-server:** apply the mount's defaultSquashPolicy to simulate routers ([#1329](https://github.com/simshanith/lit-ui-router/issues/1329)) ([b87bf04](https://github.com/simshanith/lit-ui-router/commit/b87bf040adcd2afc064e1908cfbbe40c528b1ea2))
* **ui-router-server:** apply the mount's strict and caseInsensitive config to simulate routers ([#1324](https://github.com/simshanith/lit-ui-router/issues/1324)) ([0b8ccf8](https://github.com/simshanith/lit-ui-router/commit/0b8ccf8fe6af966ee10ded55735ce47f0bd5733b)), closes [#1315](https://github.com/simshanith/lit-ui-router/issues/1315)

## 0.3.0 (2026-10-15)

### Features

* **lit-ui-router-effect:** support effect 4 alongside effect 3 ([#1135](https://github.com/simshanith/lit-ui-router/issues/1135)) ([65b83a8](https://github.com/simshanith/lit-ui-router/commit/65b83a8ace14d7480c192476babe751f6818f745))
* **ui-router-server:** prewarm the router pool for simulate mounts ([#1301](https://github.com/simshanith/lit-ui-router/issues/1301)) ([b84303a](https://github.com/simshanith/lit-ui-router/commit/b84303ae033a21d01a63b9c3f15cc910b0e586a9))

### Bug Fixes

* **ui-router-server:** clear the simulate settle timer ([#1287](https://github.com/simshanith/lit-ui-router/issues/1287)) ([21de18a](https://github.com/simshanith/lit-ui-router/commit/21de18adfbf5c9e300fe454379509aa5d6b536a3))

### Code Refactoring

* **ui-router-server:** avoid rebuilding the headless router on every simulate request ([#1288](https://github.com/simshanith/lit-ui-router/issues/1288)) ([4cd9b97](https://github.com/simshanith/lit-ui-router/commit/4cd9b976144779571469f9bac9e879505a5b4eb7))
* **ui-router-server:** match each pathname once in the matcher strategy ([#1283](https://github.com/simshanith/lit-ui-router/issues/1283)) ([1404a01](https://github.com/simshanith/lit-ui-router/commit/1404a01d9d55eaf279446bc0ced1fb5ac72b3e9a)), closes [#1280](https://github.com/simshanith/lit-ui-router/issues/1280)

### Performance Improvements

* **ui-router-server:** benchmark route resolution as the route count grows ([#1284](https://github.com/simshanith/lit-ui-router/issues/1284)) ([9ee5f83](https://github.com/simshanith/lit-ui-router/commit/9ee5f83a5cc9c8de38cf37f3f53a1831c35e463f)), closes [#1278](https://github.com/simshanith/lit-ui-router/issues/1278)

### Documentation

* **ui-router-server:** note that a string squash policy is regexp source ([#1289](https://github.com/simshanith/lit-ui-router/issues/1289)) ([59d6119](https://github.com/simshanith/lit-ui-router/commit/59d61193df5b6737f6c087ea43297ef2400ff252)), references [#1286](https://github.com/simshanith/lit-ui-router/issues/1286)

## 0.2.2 (2026-10-10)

### Bug Fixes

* **server:** resolve built-in param types from own keys only ([#1150](https://github.com/simshanith/lit-ui-router/issues/1150)) ([9fc06ab](https://github.com/simshanith/lit-ui-router/commit/9fc06ab9c91f873f919a35d63e3a9f4c629e7bca))

## 0.2.1 (2026-10-10)

### Code Refactoring

* enable anti-slop no-runtime-typeof and decode or name each type check ([#1153](https://github.com/simshanith/lit-ui-router/issues/1153)) ([05accd8](https://github.com/simshanith/lit-ui-router/commit/05accd8644aa01086aa064c83f7d4d4df0a7d44a))
* enable the anti-slop type-assertion rules and retype or justify each cast ([#1152](https://github.com/simshanith/lit-ui-router/issues/1152)) ([643814f](https://github.com/simshanith/lit-ui-router/commit/643814f6ab4e2f976e4bb1746d9a44cb823ac327))
* enable the anti-slop typing rules and tighten the types they flag ([#1151](https://github.com/simshanith/lit-ui-router/issues/1151)) ([a16befb](https://github.com/simshanith/lit-ui-router/commit/a16befbf026033f0085bc0bd40cf671887861040))

### Build System

* **turbo:** replace with sidecars with umbrella tasks ([#1038](https://github.com/simshanith/lit-ui-router/issues/1038)) ([aec4ee8](https://github.com/simshanith/lit-ui-router/commit/aec4ee8a8a6a44c8a3c99a7e08abb789343ef8e0))

## 0.2.0 (2026-09-14)

### Features

* **lit-ui-router-ssr:** prerender a static site from a mount table's verdicts ([#880](https://github.com/simshanith/lit-ui-router/issues/880)) ([3793133](https://github.com/simshanith/lit-ui-router/commit/379313376d645069e23100a11a654b35d766ce16)), closes [#806](https://github.com/simshanith/lit-ui-router/issues/806)
* **lit-ui-router:** the sref directives render from the scoped router ([#872](https://github.com/simshanith/lit-ui-router/issues/872)) ([d9af90b](https://github.com/simshanith/lit-ui-router/commit/d9af90b3c22b4891e7ef05372d68f456db3204d9)), references [#829](https://github.com/simshanith/lit-ui-router/issues/829) [#838](https://github.com/simshanith/lit-ui-router/issues/838) [#887](https://github.com/simshanith/lit-ui-router/issues/887)
* **ui-router-server:** a location subpath for server hrefs ([#882](https://github.com/simshanith/lit-ui-router/issues/882)) ([2ec35b8](https://github.com/simshanith/lit-ui-router/commit/2ec35b8d57ba2b548749eb65718efdda8fff1cbe)), references [#829](https://github.com/simshanith/lit-ui-router/issues/829)

## 0.1.2 (2026-09-13)

### Build System

* **docs:** move the site to www/lit-ui-router.dev with its wrangler config ([#717](https://github.com/simshanith/lit-ui-router/issues/717)) ([53d3a7c](https://github.com/simshanith/lit-ui-router/commit/53d3a7c30a8fdcddc29de4fc77b50b36fde1678b))
* **release:** range a first stable's changelog from the repo root ([#734](https://github.com/simshanith/lit-ui-router/issues/734)) ([fccb746](https://github.com/simshanith/lit-ui-router/commit/fccb746d50c6125a4774b384c341ede7d8f97ca3)), references [#733](https://github.com/simshanith/lit-ui-router/issues/733) [#302](https://github.com/simshanith/lit-ui-router/issues/302) [#423](https://github.com/simshanith/lit-ui-router/issues/423) [#673](https://github.com/simshanith/lit-ui-router/issues/673)
* **turbo:** schedule tests on the build graph, not on ^test ([#780](https://github.com/simshanith/lit-ui-router/issues/780)) ([62b310f](https://github.com/simshanith/lit-ui-router/commit/62b310f4e219494b3a43c4bff44dd4e4e409da34))
* **workspace:** declare oxlint and oxfmt in every package that runs them ([#586](https://github.com/simshanith/lit-ui-router/issues/586)) ([daa7ff8](https://github.com/simshanith/lit-ui-router/commit/daa7ff8b36c2dd98119a4da4a256ac8327f40db0))

### Documentation

* **typedoc-plugin:** migrate [[X]] links to `{@link}` and drop the symbol tables ([#832](https://github.com/simshanith/lit-ui-router/issues/832)) ([b59e8de](https://github.com/simshanith/lit-ui-router/commit/b59e8dee22b2b8cbb61303004d933f02e54dc651)), references [#827](https://github.com/simshanith/lit-ui-router/issues/827) [#830](https://github.com/simshanith/lit-ui-router/issues/830)
* **ui-router-server:** enable typedoc validation.notDocumented ([#852](https://github.com/simshanith/lit-ui-router/issues/852)) ([2efda8d](https://github.com/simshanith/lit-ui-router/commit/2efda8d191d92abb34c668453f751aff0725b682)), closes [#834](https://github.com/simshanith/lit-ui-router/issues/834)

## 0.1.1 (2026-08-14)

### Bug Fixes

* **ui-router-server:** keep the merged query ahead of a redirect fragment ([#567](https://github.com/simshanith/lit-ui-router/issues/567)) ([83dac32](https://github.com/simshanith/lit-ui-router/commit/83dac32a0b2cb364146ff836d3555a6d92552d64))

### Code Refactoring

* **compat:** read catalogs via the pnpm SDK, split the lit2 lane ([#525](https://github.com/simshanith/lit-ui-router/issues/525)) ([9c17b2b](https://github.com/simshanith/lit-ui-router/commit/9c17b2b128416ee0e58215c71d65b6c5a7325c5f))

### Build System

* **ui-router-server:** opt into runtime globals via tsconfig types ([#540](https://github.com/simshanith/lit-ui-router/issues/540)) ([a440fe6](https://github.com/simshanith/lit-ui-router/commit/a440fe69f90d756c0eaa63ef73c389ea977ad950))

## 0.1.0 (2026-08-01)

* docs(readme): link npm badges to npmx.dev (#494) (b862dc7)
