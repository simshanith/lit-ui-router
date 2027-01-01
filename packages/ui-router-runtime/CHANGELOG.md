# Changelog

Prereleases and canaries are not listed here; see [all releases](https://lit-ui-router.dev/releases/ui-router-runtime/).

## 0.10.3 (2027-01-01)

<!-- notes-through: bf868288c78d029dc6717796ec1eff50fc8c0881 -->

### Bug Fixes

* **ui-router-runtime:** accept options in the target objects url rules take ([#3348](https://github.com/simshanith/lit-ui-router/issues/3348)) ([bf1c745](https://github.com/simshanith/lit-ui-router/commit/bf1c74526ec9cadefb6a5f8cfdb256d37744a79a))
* **ui-router-runtime:** log an aborted transition's end in the trace plugin ([#3350](https://github.com/simshanith/lit-ui-router/issues/3350)) ([bf86828](https://github.com/simshanith/lit-ui-router/commit/bf868288c78d029dc6717796ec1eff50fc8c0881))
* **ui-router-runtime:** match core for hook criteria of other types ([#3338](https://github.com/simshanith/lit-ui-router/issues/3338)) ([236fd90](https://github.com/simshanith/lit-ui-router/commit/236fd9076fcffd162dc54caeb6683cc5b2623fe1))

### Documentation

* **ui-router-runtime:** list the built-in objects every router shares ([#3353](https://github.com/simshanith/lit-ui-router/issues/3353)) ([2ec66ec](https://github.com/simshanith/lit-ui-router/commit/2ec66ec959798ff3d7391b0bef72b2bbbdfef166))

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.10.3/) · [Diff from 0.10.2](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.10.2...0.10.3/)

## 0.10.2 (2027-01-01)

<!-- notes-through: e861d89ec6d8c4cc66fe608de149195688530abe -->

### Performance Improvements

* **ui-router-runtime:** hold less memory per router ([#3327](https://github.com/simshanith/lit-ui-router/issues/3327)) ([8dd5b06](https://github.com/simshanith/lit-ui-router/commit/8dd5b06be5a632cbd9ddb460085df28121fc3ab7))

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.10.2/) · [Diff from 0.10.1](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.10.1...0.10.2/)

## 0.10.1 (2027-01-01)

<!-- notes-through: 64a3b7cb9a1f6c137a2f36d51c3542eb8f3f5528 -->

### Bug Fixes

* **ui-router-runtime:** run a hook registered with null or undefined criteria ([#3323](https://github.com/simshanith/lit-ui-router/issues/3323)) ([84aeb59](https://github.com/simshanith/lit-ui-router/commit/84aeb59a10355ca415fb263ebc7b28b2be20935f)), references [#2916](https://github.com/simshanith/lit-ui-router/issues/2916)

### Documentation

* **ui-router-runtime:** list hook criteria that differ from core ([#3325](https://github.com/simshanith/lit-ui-router/issues/3325)) ([64a3b7c](https://github.com/simshanith/lit-ui-router/commit/64a3b7cb9a1f6c137a2f36d51c3542eb8f3f5528)), references [#2916](https://github.com/simshanith/lit-ui-router/issues/2916)

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.10.1/) · [Diff from 0.10.0](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.10.0...0.10.1/)

## 0.10.0 (2026-12-31)

<!-- notes-through: ac03ca5339f1d817f2037c799152dbe9ba916809 -->

### Features

* **ui-router-runtime:** add core's missing url members to compat ([#3269](https://github.com/simshanith/lit-ui-router/issues/3269)) ([9711e3e](https://github.com/simshanith/lit-ui-router/commit/9711e3e92187f4596ce5fe1ca0e48229d6295c64)), closes [#2924](https://github.com/simshanith/lit-ui-router/issues/2924)
  - `ParamFactory` gains `fromConfig` as a required member, as in core. A typed
    mock of it needs one once the program loads `ui-router-runtime/compat`.
* **ui-router-runtime:** let an app declare the type of state data ([#3264](https://github.com/simshanith/lit-ui-router/issues/3264)) ([417c6b5](https://github.com/simshanith/lit-ui-router/commit/417c6b5ae06517345c4766f9510140a5bf2f4140)), references [#3260](https://github.com/simshanith/lit-ui-router/issues/3260)
  - Move `ui-router-runtime` and the companion packages you use to releases from
    this round together before declaring a type. With an older one, TypeScript may
    reject the router or leave `data` as `unknown`.
* **ui-router-runtime:** support function param defaults and replace configs in compat ([#3274](https://github.com/simshanith/lit-ui-router/issues/3274)) ([ea86b9e](https://github.com/simshanith/lit-ui-router/commit/ea86b9e3f88d3860df0e6d75402509ee89548429)), closes [#2920](https://github.com/simshanith/lit-ui-router/issues/2920)
  - Two production error codes change meaning. `UIR19` was a `replace` config; it
    is now a function default or a `replace` config that needs compat. `UIR20` was
    any function default; it is now a default that declares parameters. Check any
    log filter or alert on either code.
* **ui-router-runtime:** warn when a sticky state isn't kept ([#3282](https://github.com/simshanith/lit-ui-router/issues/3282)) ([b70b20b](https://github.com/simshanith/lit-ui-router/commit/b70b20b78b5b966c5b92f7a248c0258af4e5a593)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)
* **transition-status:** read a state's data as the type an app declares ([#3263](https://github.com/simshanith/lit-ui-router/issues/3263)) ([0dabc3f](https://github.com/simshanith/lit-ui-router/commit/0dabc3f0e0ae06b1c1d07060ce1c8a63a282eaaa)), references [#3260](https://github.com/simshanith/lit-ui-router/issues/3260)

### Bug Fixes

* **ui-router-runtime:** accept lib.dom's intercept options in intercept callbacks ([#3278](https://github.com/simshanith/lit-ui-router/issues/3278)) ([ee972e7](https://github.com/simshanith/lit-ui-router/commit/ee972e74eac9d4ecf9486c11858e9221e801adf2)), closes [#3091](https://github.com/simshanith/lit-ui-router/issues/3091)
  - The `intercept` and `interceptTraverse` options have a wider type. Code that
    calls one itself may need a cast to pass the result to `event.intercept()`.
* **ui-router-runtime:** match core's dynamic() when a sticky state replaces another ([#3283](https://github.com/simshanith/lit-ui-router/issues/3283)) ([17981ad](https://github.com/simshanith/lit-ui-router/commit/17981ad6e2499ae830192c1fa3a67dc65009c6fd))

### Documentation

* **ui-router-runtime:** explain why data and detail are typed unknown ([#3257](https://github.com/simshanith/lit-ui-router/issues/3257)) ([ffd57a5](https://github.com/simshanith/lit-ui-router/commit/ffd57a50eac1a44ebfcc690378a022faf4b8ed2b)), references [#3215](https://github.com/simshanith/lit-ui-router/issues/3215) [#3050](https://github.com/simshanith/lit-ui-router/issues/3050)
* **ui-router-runtime:** say what replaces each core member ([#3280](https://github.com/simshanith/lit-ui-router/issues/3280)) ([e9f3e8d](https://github.com/simshanith/lit-ui-router/commit/e9f3e8d61972c2ba701222581ca9b523bdd5a0ae)), closes [#3097](https://github.com/simshanith/lit-ui-router/issues/3097)

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.10.0/) · [Diff from 0.9.1](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.9.1...0.10.0/)

## 0.9.1 (2026-12-30)

<!-- notes-through: f11e0be40e1eaa23d19340717ca696b43f852631 -->

### Bug Fixes

* **ui-router-runtime:** reject a navigation a newer one has already overtaken ([#3237](https://github.com/simshanith/lit-ui-router/issues/3237)) ([19d9698](https://github.com/simshanith/lit-ui-router/commit/19d96980d23c4b66b48a572f0613f742b03aff3c)), closes [#3086](https://github.com/simshanith/lit-ui-router/issues/3086)

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.9.1/) · [Diff from 0.9.0](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.9.0...0.9.1/)

## 0.9.0 (2026-12-30)

<!-- notes-through: b1ec0eb174898bee236811cf9acde6a914735c24 -->

### ⚠ BREAKING CHANGES

* **ui-router-runtime:** `urlService.config.type(name, definition, fn)` throws
  `Injected type definitions are not supported by the runtime` at registration
  when the third argument is a function, core's array form of one, or any other
  truthy value. On 0.8.0 the call ran and the argument was ignored. Drop the
  third argument and put everything the type needs in `definition`.

### Features

* **ui-router-runtime:** load the sticky-states plugin through compat ([#3218](https://github.com/simshanith/lit-ui-router/issues/3218)) ([12022d0](https://github.com/simshanith/lit-ui-router/commit/12022d014dfa3378a61c4e67a52c35ca436f6376)), references [#3050](https://github.com/simshanith/lit-ui-router/issues/3050)
  - With `ui-router-runtime/compat` imported anywhere in the program, event names
    are typed as strings, and an app's own `sticky` member on a state must match
    the plugin's type, `boolean`.

### Bug Fixes

* **ui-router-runtime:** accept a type argument on transition params() ([#3205](https://github.com/simshanith/lit-ui-router/issues/3205)) ([be11396](https://github.com/simshanith/lit-ui-router/commit/be11396eeea55c85cbb12b449e647b360fd18a27))
  - A hand-written stand-in for `Transition#params()` whose
    parameter has no type annotation, as in `{ params: (p) => ({ p }) }` typed
    `Pick<Transition, 'params'>`, no longer compiles under `noImplicitAny`
    (TS7006). Annotate the parameter: `(p?: string) => ({ p })`.
* **ui-router-runtime:** give a view entered under a reactivated state its whole path ([#3219](https://github.com/simshanith/lit-ui-router/issues/3219)) ([36c7950](https://github.com/simshanith/lit-ui-router/commit/36c7950a496d5a299c3d3df2a7b4ded5eada7035)), closes [#3049](https://github.com/simshanith/lit-ui-router/issues/3049)
* **ui-router-runtime:** throw when urlService.config.type() is given a definition function ([#3201](https://github.com/simshanith/lit-ui-router/issues/3201)) ([bd22d14](https://github.com/simshanith/lit-ui-router/commit/bd22d1423fc3bab3a4a8bc6933353d4347870df0)), closes [#3200](https://github.com/simshanith/lit-ui-router/issues/3200)

### Documentation

* **ui-router-runtime:** tighten README copy ([#3160](https://github.com/simshanith/lit-ui-router/issues/3160)) ([4f5053c](https://github.com/simshanith/lit-ui-router/commit/4f5053cd2cdc9a40af3ace1d29ebb8c69c9762d9))

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.9.0/) · [Diff from 0.8.0](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.8.0...0.9.0/)

## 0.8.0 (2026-12-27)

<!-- notes-through: 7b820d01d9ea27d55bd186f48706145702aff17e -->

### ⚠ BREAKING CHANGES

* **ui-router-runtime:** `router.plugin()` checks options against the plugin's declared
  options alone, so some calls that compiled now error. `UIRouterLit` from
  `lit-ui-router/runtime` inherits the check. Types only; nothing changes at runtime.

  - An unknown option beside a valid one errors: remove it or fix its spelling.
  - A plugin that declares no options takes none.
  - A plugin typed `any` or `never` takes no options: cast it to a runtime plugin
    type, such as `(router: UIRouter, options?: MyOptions) => UIRouterPlugin`.
  - A plugin written inline as a `function` expression, or passed straight from a
    generic helper or `.bind()`, can reject valid options: declare it as a `const`
    first, with its parameters annotated.
  - An overloaded plugin is checked against its last overload: put the one with
    the options last, or pass the type arguments.
  - An object literal with more members than a generic plugin's constraint needs
    the type argument: `router.plugin(itemsPlugin<Item>, { items: [...] })`.
  - With `strictFunctionTypes` off, options that may lack a required member error.

### Features

* **ui-router-runtime:** add an opt-in to start a same-target go after abort ([#3077](https://github.com/simshanith/lit-ui-router/issues/3077)) ([a8d086e](https://github.com/simshanith/lit-ui-router/commit/a8d086e8d6cc03d92fa3735579076b2f53b1f53b)), closes [#3066](https://github.com/simshanith/lit-ui-router/issues/3066)

### Bug Fixes

* **ui-router-runtime:** check plugin() options against the plugin alone ([#3033](https://github.com/simshanith/lit-ui-router/issues/3033)) ([40c1621](https://github.com/simshanith/lit-ui-router/commit/40c162199af1de1ded3fbffea5af7486c336ff08))

### Build System

* **ui-router-runtime:** build types before lint:oxlint ([#3084](https://github.com/simshanith/lit-ui-router/issues/3084)) ([5f0c2fb](https://github.com/simshanith/lit-ui-router/commit/5f0c2fb84dab6a17d682e287eac403374dad161d))

<details>
<summary>Also touched this package (1)</summary>

* **examples:** use the navigation plugin's fallback option ([#3035](https://github.com/simshanith/lit-ui-router/pull/3035))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.8.0/) · [Diff from 0.7.0](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.7.0...0.8.0/)

## 0.7.0 (2026-12-23)

<!-- notes-through: b18e8242756d4f4dc6e045b086c418e01ebc5ce5 -->

### ⚠ BREAKING CHANGES

* **ui-router-runtime:** `UrlMatcher#parameters()` returns `Param[]`, as core's does,
  in place of the compiled params. `isSearch` is now a method, so `param.isSearch`
  is always truthy: call `param.isSearch()`, or compare `param.location` with
  `'search'`. `raw` and `replace` move to `ui-router-runtime/compat`, and
  `defaultValue` becomes `param.value()`.
* **ui-router-runtime:** a registered state's `abstract` is undefined, as in core,
  when its declaration sets none. It was false. A truthy value other than true is
  kept too, so a state with a url and `abstract: 'yes'` gets no url rule, as in core.
* **ui-router-runtime:** urlService.match() returns null, not undefined, when rules exist and none
  matches, and its type is MatchResult | null | undefined.

### Features

* **ui-router-runtime:** accept a UrlMatcher state url from a url decorator ([#3000](https://github.com/simshanith/lit-ui-router/issues/3000)) ([eb61614](https://github.com/simshanith/lit-ui-router/commit/eb61614d94e18ea8c2dc9c4c8d7aa255b829df44))
* **ui-router-runtime:** add a custom-url-matchers plugin for root-entry routers ([#3002](https://github.com/simshanith/lit-ui-router/issues/3002)) ([9a0d3cf](https://github.com/simshanith/lit-ui-router/commit/9a0d3cf657f3424f5a221f8eebe272df51ed5f09))
* **ui-router-runtime:** add an opt-in trace plugin ([#2982](https://github.com/simshanith/lit-ui-router/issues/2982)) ([df1eb49](https://github.com/simshanith/lit-ui-router/commit/df1eb4979a6ca60738dead898487c65e85995194)), closes [#2836](https://github.com/simshanith/lit-ui-router/issues/2836)
* **ui-router-runtime:** cancel rejected navigations before commit in the navigation location ([#2999](https://github.com/simshanith/lit-ui-router/issues/2999)) ([c0f5712](https://github.com/simshanith/lit-ui-router/commit/c0f5712abc2e3c4fd93fb692c87cff11558ff749)), closes [#2976](https://github.com/simshanith/lit-ui-router/issues/2976)
* **ui-router-runtime:** export HrefOptions and TransitionPromise from the root entry ([#2970](https://github.com/simshanith/lit-ui-router/issues/2970)) ([dd20b5b](https://github.com/simshanith/lit-ui-router/commit/dd20b5b04f94f59425f1c91f8f521d05712c381b))
* **ui-router-runtime:** export isFunction and StateOrName from ./compat ([#2971](https://github.com/simshanith/lit-ui-router/issues/2971)) ([ecf66a8](https://github.com/simshanith/lit-ui-router/commit/ecf66a8c8f3c29b40964e5b4f91cab606984a151))
* **ui-router-runtime:** take a baseHref option on the memory location ([#2972](https://github.com/simshanith/lit-ui-router/issues/2972)) ([7da76af](https://github.com/simshanith/lit-ui-router/commit/7da76aff94999eab263e119067f4867843b2e33a))
* **ui-router-runtime:** type installed services as present ([#2979](https://github.com/simshanith/lit-ui-router/issues/2979)) ([c5ab0f6](https://github.com/simshanith/lit-ui-router/commit/c5ab0f672fb67add74bdc7ac28cbc870f93e5e1c)), closes [#2949](https://github.com/simshanith/lit-ui-router/issues/2949)

### Bug Fixes

* **ui-router-runtime:** give compat's states and matcher the rest of core's members ([#2973](https://github.com/simshanith/lit-ui-router/issues/2973)) ([7b8d7cd](https://github.com/simshanith/lit-ui-router/commit/7b8d7cde01074e64f1d29a66f7a0d556d8dbffdd))
* **ui-router-runtime:** return null from match() when no rule matches ([#2985](https://github.com/simshanith/lit-ui-router/issues/2985)) ([1df514f](https://github.com/simshanith/lit-ui-router/commit/1df514f23e38b9b3e3345733f3eb3d089cc459ae)), closes [#2926](https://github.com/simshanith/lit-ui-router/issues/2926)
* **ui-router-runtime:** stop registering a __uiRouterState class as a state named after it ([#2998](https://github.com/simshanith/lit-ui-router/issues/2998)) ([cad2fb9](https://github.com/simshanith/lit-ui-router/commit/cad2fb9127b63eddc0f17477fa660924eda95ba5))

### Code Refactoring

* **ui-router-runtime:** rename the custom-url-matchers types to the CustomUrlMatcher stem ([#3010](https://github.com/simshanith/lit-ui-router/issues/3010)) ([c3a44d5](https://github.com/simshanith/lit-ui-router/commit/c3a44d570994c11f63023069419e54f474931ebc))

### Documentation

* **ui-router-runtime:** state that compat leaves out core's deprecated router.urlRouter ([#2995](https://github.com/simshanith/lit-ui-router/issues/2995)) ([c3b5143](https://github.com/simshanith/lit-ui-router/commit/c3b5143cd621cef0c256e26874d1fe3856408902))

<details>
<summary>Also touched this package (1)</summary>

* **ui-router-server:** print a rejected param default as core does ([#2974](https://github.com/simshanith/lit-ui-router/pull/2974))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.7.0/) · [Diff from 0.6.0](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.6.0...0.7.0/)

## 0.6.0 (2026-12-22)

<!-- notes-through: 17e888f0d3556e1703becf3772cfd2db731bf8a6 -->

### Features

* **ui-router-runtime:** add a ./transition-status entry ([#2905](https://github.com/simshanith/lit-ui-router/issues/2905)) ([54352a1](https://github.com/simshanith/lit-ui-router/commit/54352a17248baf0004c04bce3518e7e7469934dd))
* **ui-router-runtime:** add hash-url locations on the History and Navigation APIs ([#2886](https://github.com/simshanith/lit-ui-router/issues/2886)) ([3a2fbae](https://github.com/simshanith/lit-ui-router/commit/3a2fbaefc8d3a4a62132ced22216b31bb5d8e2a8)), closes [#2824](https://github.com/simshanith/lit-ui-router/issues/2824)
* **ui-router-runtime:** register future states and run lazyLoad ([#2928](https://github.com/simshanith/lit-ui-router/issues/2928)) ([6da4ec5](https://github.com/simshanith/lit-ui-router/commit/6da4ec5b416fdcc40da8b1b7f6cf5d94cb34cf23)), closes [#2840](https://github.com/simshanith/lit-ui-router/issues/2840), references [#2840](https://github.com/simshanith/lit-ui-router/issues/2840)
* **ui-router-runtime:** support array params ([#2930](https://github.com/simshanith/lit-ui-router/issues/2930)) ([17e888f](https://github.com/simshanith/lit-ui-router/commit/17e888f0d3556e1703becf3772cfd2db731bf8a6))

### Bug Fixes

* **ui-router-runtime:** abort a transition when the router is disposed as it starts ([#2929](https://github.com/simshanith/lit-ui-router/issues/2929)) ([7f1a073](https://github.com/simshanith/lit-ui-router/commit/7f1a073759b9c859a3de858716e89f69759958e5))
* **ui-router-runtime:** resolve from a ResolveContext built over a hand-made PathNode ([#2931](https://github.com/simshanith/lit-ui-router/issues/2931)) ([d2abfef](https://github.com/simshanith/lit-ui-router/commit/d2abfef03bce6107ce35f44ae84860435f9b78c4))

<details>
<summary>Also touched this package (1)</summary>

* **ui-router-server:** add internal array fields to compiled params ([#2944](https://github.com/simshanith/lit-ui-router/pull/2944))

</details>

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.6.0/) · [Diff from 0.5.1](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.5.1...0.6.0/)

## 0.5.1 (2026-12-20)

<!-- notes-through: b1e1c74dd8e36872c74f5760a3c5fc7996745576 -->

### Bug Fixes

* **ui-router-runtime:** refresh the active path's params when url rules install late ([#2837](https://github.com/simshanith/lit-ui-router/issues/2837)) ([be9cb78](https://github.com/simshanith/lit-ui-router/commit/be9cb787d7bbe1ea6e07001a4290a0e48a936230))

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.5.1/) · [Diff from 0.5.0](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.5.0...0.5.1/)

## 0.5.0 (2026-12-19)

<!-- notes-through: a4ad19d6c4a71aa97d5982e2fec857461ec7d278 -->

### Features

* **ui-router-runtime:** add a hash location plugin ([#2820](https://github.com/simshanith/lit-ui-router/issues/2820)) ([f7e448d](https://github.com/simshanith/lit-ui-router/commit/f7e448d22fc94e348b285a41e61388b4c2431882))
* **ui-router-runtime:** add a resolves plugin ([#2811](https://github.com/simshanith/lit-ui-router/issues/2811)) ([4388a12](https://github.com/simshanith/lit-ui-router/commit/4388a12483d7b4c02856c72d8a4072b0a584b5c4))
* **ui-router-runtime:** add urlService.listen() ([#2819](https://github.com/simshanith/lit-ui-router/issues/2819)) ([76b1bbf](https://github.com/simshanith/lit-ui-router/commit/76b1bbf5629e34c606b9703df6edda9d30e8bb96))

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.5.0/) · [Diff from 0.4.0](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.4.0...0.5.0/)

## 0.4.0 (2026-12-15)

<!-- notes-through: 704e24d9d614487e3e5743c08dc8520daebea2e7 -->

### Features

* **ui-router-runtime:** add navigation location plugin with native rollback hook ([#2713](https://github.com/simshanith/lit-ui-router/issues/2713)) ([ac838ff](https://github.com/simshanith/lit-ui-router/commit/ac838ff6f461c7811d7a3e326174b159548799dd))
* **ui-router-runtime:** add push-state location plugin and LocationServices.rollback hook ([#2712](https://github.com/simshanith/lit-ui-router/issues/2712)) ([86a6baa](https://github.com/simshanith/lit-ui-router/commit/86a6baaed719de8070b4f8ff21f0db28696a3586))

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.4.0/) · [Diff from 0.3.0](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.3.0...0.4.0/)

## 0.3.0 (2026-12-14)

<!-- notes-through: 8f4218fbd9aed3b977a4d83c17f82148fed816df -->

### ⚠ BREAKING CHANGES

* **ui-router-runtime:** `dequeue()`, `size()`, `remove()` and `peekHead()` on
  the globals' `transitionHistory` and `successfulTransitions` queues move
  to `ui-router-runtime/compat`.
* **ui-router-runtime:** `StateObject#parameters()` and
  `StateObject#parameter()` move to `ui-router-runtime/compat`; the root
  entry exports `stateParameters(state, opts)` and `stateParameter(state,
  id, opts)` instead.
* **ui-router-runtime:** `StateService#onInvalid()` moves to the
  `onInvalidPlugin` from `ui-router-runtime/on-invalid`, which
  `ui-router-runtime/compat` also installs; without either, a transition
  to an unknown state rejects with INVALID straight away.
* **ui-router-runtime:** `TargetState.isDef` and `Rejection.isRejectionPromise`
  move to `ui-router-runtime/compat`; the root entry exports
  `isTargetStateDef()` and `isRejectionPromise()` instead.
* **ui-router-runtime:** `toString()` on `Transition`, `TargetState` and `Param`
  moves to `ui-router-runtime/compat`, and without compat the production
  `Rejection#toString()` leaves out the detail.
* **ui-router-runtime:** `Transition#entering()`, `exiting()`, `retained()`,
  `originalTransition()`, `is()`, `paramsChanged()` and `dynamic()` move
  to `ui-router-runtime/compat`.
* **ui-router-runtime:** memoryLocationPlugin no longer compiles state urls. With
  it alone, from the root or location/memory entries:
  - router.urlMatcherFactory is undefined;
  - state.url stays null, stateService.href() returns null, and a
    transition leaves the url as it is;
  - params declared only in a state's url pattern are not state params:
    go('user', { id: '5' }) on url '/user/:id' drops id, and is() ignores it;
  - named url types in params (int, bool, date, string, path, query) throw
    UIR21 when the state registers;
  - the matcher settings on urlService.config (type, caseInsensitive,
    strictMode, defaultSquashPolicy) throw UIR25;
  - a bad url pattern throws when urlRulesPlugin installs, not when the
    state registers.
  Install urlRulesPlugin alongside it, in either order, for 0.2's
  behaviour, or import memoryLocationPlugin from ui-router-runtime/compat.
* **ui-router-runtime:** ui-router-runtime's production build, which every
  export condition but `development` and `node` resolves, throws short
  codes (`UIR1` to `UIR42`) in place of core's error messages, and a
  rejection's `message` is its type's name, such as `INVALID`; the
  README's Development and production builds section maps each code to its
  message.

### Features

* recognise transition rejections and redirect targets by origin, not instanceof ([#2695](https://github.com/simshanith/lit-ui-router/issues/2695)) ([d9728ea](https://github.com/simshanith/lit-ui-router/commit/d9728ea869e6fac2e111046aa8d7a7ea1cd16121)), references [#2667](https://github.com/simshanith/lit-ui-router/issues/2667)
* **ui-router-runtime:** add views plugin and stateRegistry.decorator() ([#2709](https://github.com/simshanith/lit-ui-router/issues/2709)) ([8f4218f](https://github.com/simshanith/lit-ui-router/commit/8f4218fbd9aed3b977a4d83c17f82148fed816df)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)
* **ui-router-runtime:** decouple UrlMatcherFactory from memoryLocationPlugin ([#2706](https://github.com/simshanith/lit-ui-router/issues/2706)) ([9f566a7](https://github.com/simshanith/lit-ui-router/commit/9f566a7e5df970354ddb258e7540727e1f271823)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)
* **ui-router-runtime:** move onInvalid() to a plugin ([#2732](https://github.com/simshanith/lit-ui-router/issues/2732)) ([cf23d03](https://github.com/simshanith/lit-ui-router/commit/cf23d0304a658538d3042842652c65367319cc24))
* **ui-router-runtime:** move seven Transition members to compat ([#2728](https://github.com/simshanith/lit-ui-router/issues/2728)) ([b5ed218](https://github.com/simshanith/lit-ui-router/commit/b5ed21802f4384ddf7a360e41c9185a83d15a490))
* **ui-router-runtime:** move StateObject.parameters() and parameter() to compat ([#2727](https://github.com/simshanith/lit-ui-router/issues/2727)) ([d1e2a98](https://github.com/simshanith/lit-ui-router/commit/d1e2a98cb3e06af9646ca83dc679213f828cddcd)), references [#2697](https://github.com/simshanith/lit-ui-router/issues/2697)
* **ui-router-runtime:** move TargetState.isDef and Rejection.isRejectionPromise to compat ([#2726](https://github.com/simshanith/lit-ui-router/issues/2726)) ([2e7fcdc](https://github.com/simshanith/lit-ui-router/commit/2e7fcdc3585f1445dd73f354ac855a0d7fc61c37))
* **ui-router-runtime:** move the debug toStrings to compat ([#2729](https://github.com/simshanith/lit-ui-router/issues/2729)) ([feef6d9](https://github.com/simshanith/lit-ui-router/commit/feef6d9b9ab83338c139245493842851d7c39ae7))
* **ui-router-runtime:** throw short error codes in production builds ([#2724](https://github.com/simshanith/lit-ui-router/issues/2724)) ([d284b22](https://github.com/simshanith/lit-ui-router/commit/d284b228f349fb4c59ff0173b8991dd50f0cfef1))
* **ui-router-runtime:** trim the globals queue to what the router uses ([#2730](https://github.com/simshanith/lit-ui-router/issues/2730)) ([d5d546e](https://github.com/simshanith/lit-ui-router/commit/d5d546ec5f4a183492677967bb3b76e07bee2dba)), references [#2709](https://github.com/simshanith/lit-ui-router/issues/2709)

### Bug Fixes

* carry `@uirouter/core`'s notice for the code the runtime and the navigation plugin derive from it ([#2722](https://github.com/simshanith/lit-ui-router/issues/2722)) ([92d9cf6](https://github.com/simshanith/lit-ui-router/commit/92d9cf66741f6f6792b834469219836753043a52)), references [#2686](https://github.com/simshanith/lit-ui-router/issues/2686)

### Performance Improvements

* **ci:** avoid duplicating test alongside test:coverage in ci:pull_request ([#2755](https://github.com/simshanith/lit-ui-router/issues/2755)) ([f1cad62](https://github.com/simshanith/lit-ui-router/commit/f1cad6265f644d4ec6f106ecf92c02824011294d))
* **ui-router-runtime:** trim the hook registry and transition hooks ([#2723](https://github.com/simshanith/lit-ui-router/issues/2723)) ([0feb2a8](https://github.com/simshanith/lit-ui-router/commit/0feb2a8c59b339355d07ace5131d93e2812f4d80)), references [#2695](https://github.com/simshanith/lit-ui-router/issues/2695)

### Build System

* **lint:** fail on unused disable directives ([#2778](https://github.com/simshanith/lit-ui-router/issues/2778)) ([3253bf2](https://github.com/simshanith/lit-ui-router/commit/3253bf2ad92b6a343d3f92c8125585e297c8a564))

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.3.0/) · [Diff from 0.2.0](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.2.0...0.3.0/)

## 0.2.0 (2026-12-11)

<!-- notes-through: df86108c9099937d62bdbf166ac027711ca2885d -->

### Features

* **ui-router-runtime:** compile state urls lazily when a url plugin installs ([#2702](https://github.com/simshanith/lit-ui-router/issues/2702)) ([23519d5](https://github.com/simshanith/lit-ui-router/commit/23519d5fbbee527d5c9852d6031b96a31c7db047)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)
* **ui-router-runtime:** split format-only url matcher from matching and sorting ([#2703](https://github.com/simshanith/lit-ui-router/issues/2703)) ([38f09e8](https://github.com/simshanith/lit-ui-router/commit/38f09e8fddc19a5566ec19f485fd6cf290e6baf5)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636) [#2702](https://github.com/simshanith/lit-ui-router/issues/2702)

### Performance Improvements

* **ui-router-runtime:** replace core stringify with compact formatter ([#2701](https://github.com/simshanith/lit-ui-router/issues/2701)) ([3d1dfec](https://github.com/simshanith/lit-ui-router/commit/3d1dfeca0193ce90e634e02cf01d27b902a84df4)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)
* **ui-router-runtime:** tighten url-format, url-service and headless modules ([#2705](https://github.com/simshanith/lit-ui-router/issues/2705)) ([df86108](https://github.com/simshanith/lit-ui-router/commit/df86108c9099937d62bdbf166ac027711ca2885d)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636) [#2703](https://github.com/simshanith/lit-ui-router/issues/2703)

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.2.0/) · [Diff from 0.1.0](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.1.0...0.2.0/)

## 0.1.0 (2026-12-10)

<!-- notes-through: 4907862a6e045b2027f3032eb974a73dd4e1ac50 -->

### Features

* **ui-router-runtime:** extract the headless runtime into its own package ([#2690](https://github.com/simshanith/lit-ui-router/issues/2690))
* **ui-router-runtime:** wire the package into the release pipeline ([#2691](https://github.com/simshanith/lit-ui-router/issues/2691))

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.1.0/)
