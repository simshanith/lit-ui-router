# dts-backtest

Backtests the published packages' declaration output against the oldest
TypeScript a consumer might use, so this repo's own TypeScript can be
upgraded without raising the `.d.ts` floor for consumers.

## What it checks

`run.ts` typechecks the [consumer fixtures](./fixtures) — real-world usage
of `lit-ui-router`, `lit-ui-router-mobx`,
`ui-router-navigation-location-plugin`, and `ui-router-server` — under a
matrix of:

- **TypeScript versions**: the classic-API legs in `API_VERSIONS` and the
  native TypeScript 7.0 and 7.1 legs in `NATIVE_LEGS` (`run.ts`). The 7.1 leg
  is the repo's own `typescript`, the current leg; every other leg is a pinned
  `typescript-*` devDependency alias in `package.json`, so it doesn't track the
  catalog. The first classic leg is the consumer floor. The
  6.x leg rides the shared `typescript6` catalog (also vue-check's, for
  Volar), so bumping that catalog bumps both consumers deliberately.
- **module resolution modes**: `bundler` and `NodeNext`

A module augmentation reaches the whole program, so the [registered
consumer](./registered), which registers states and loads the
`ui-router-registry` adapter entry points, is a second program with its own
`tsconfig.fixture*.json` pair. So is the [`ui-router-registry/runtime`
consumer](./registry-runtime), which registers states without importing the
registry's root; its `one-import.ts` registers nothing and still sees them. So is
the [compat consumer](./compat): importing
`ui-router-runtime/compat` types its members on the root entry's classes, so
the base program checks the root surface alone. It emits declarations, so the url
members' inferred types must be nameable. The [root-entry
consumer](./runtime-root) emits them too, from `ui-router-runtime` alone. So are the [tag-map
consumers](./tag-map): `runtime` loads `lit-ui-router/runtime/tag-map`, and
`conflict`, which also loads the root entry's tag map, must fail with the
TS2717 redeclarations `EXPECTED_CODES` in `run.ts` names. `root-first` and
`runtime-first` load both under `skipLibCheck: true`: `RuntimeTagMapCheck`
must fail in the first and pass in the second. `types` and the other `types-*`
programs repeat these on `lit-ui-router/runtime/types`, the same declarations under
the entry's other name, and `types-both-names` loads both names and must check
clean. `registered` narrows the context's router to the app's own plugins.
`signals` and `mobx` add `lit-ui-router-signals` and `lit-ui-router-mobx` to the
`runtime` program. `ssr` hands a runtime router to every
`lit-ui-router-ssr` entry but `vite` and `testing`, with no cast. `ssr-mixed`
hands them a core router beside the runtime's tag map, and pins the error each
such line reports. `ssr-narrowed` narrows the context's router to a core app's
own type, and pins the errors a plain core router then reports. The other
`ssr-*` consumers load `lit-ui-router-ssr`, its client and its `register`, none
of which declares tag types: a runtime app with
its tag map first (`ssr-tag-map-first`) or last (`ssr-register-first`), each
also with `skipLibCheck` on, or not at all (`ssr-no-tag-map`), a core app that
imports the root entry (`ssr-core-root`), and one on `lit-ui-router/pure` alone,
without the tag types (`ssr-core-pure`, one `@ts-expect-error` per line) and
with them (`ssr-core-pure-typed`). The [view consumers](./view) render through
`lit-ui-router/view`, `root` on the root entry's router and `runtime` on the
runtime's, whose tag map types `UiView`'s router. Both emit declarations, so what
the entry's guards narrow to must be nameable. `mixed` loads that tag map and
holds a core router, and pins the errors each such line reports. The [coreless
consumers](./coreless) load `ui-router-devtools`, `ui-router-effect`,
`ui-router-mobx`, `ui-router-otel` and `ui-router-signals`, whose
`@uirouter/core` peer is optional, on a `ui-router-runtime` router, with core
unresolvable for every file in the program. `server` loads every
`ui-router-server` entry but `headless` and `location`, whose declarations name
core, the same way, with hono and vite installed. `ssr` loads
`lit-ui-router-ssr/register` and `lit-ui-router-ssr/testing`, which check clean.
`ssr-pending` loads that package's root, `client` and `vite` entries beside the
runtime's tag map. It must report exactly the errors `PENDING_ERRORS` in
`run.ts` lists, one line each, all in `lit-ui-router` declarations that still
import core: a new one fails the run, and so does a listed one that is gone,
until its line is deleted. The [runtimeless
consumer](./runtimeless) is its reverse: every entry but `headless/runtime`,
`location/runtime` and `strategies/simulate-runtime`, on core, with
`ui-router-runtime` unresolvable. `registry-registered` and
`registry-unregistered` load every `ui-router-registry` entry without core, each
also with `skipLibCheck` on, where a core type with no stand-in would read as
`any` and report nothing. So they compare types by identity, and read each one
wrong under `@ts-expect-error`. The [barrels](./barrels)
re-export the registry's root beside each sibling package. They must report
exactly the TS2308 errors `SHARED_EXPORTS` in `run.ts` lists, so a new root
export that takes a sibling's name fails. The [routed consumers](./routed), whose
`lit-ui-router` components read the registry they're registered in, are three
more, one per table:

- `classes` and `templates` check `TypedLitStateDeclaration`. `MIN_VERSION`
  in `run.ts` skips `templates` on legs older than TypeScript 5.5.
- `legacy` must fail: `EXPECTED_CODES` in `run.ts` names the circularity
  errors `LitStateDeclaration` reports there.

The [declared-data consumers](./declared-data) each fill the global
`UIRouterAppTypes` interface in one way, or leave it empty, and check what a
state's `data` reads as through `ui-router-signals`, `ui-router-mobx`,
`ui-router-effect` and `ui-router-server`'s simulate hooks. Each runs under
`strict`, with `exactOptionalPropertyTypes` (`exact`) and without
`strictNullChecks` (`loose`). `to-runtime` hands a simulate hook's state
declaration to `ui-router-runtime` under `exact`.

The [`node10` program](./node10) runs on the TypeScript 5.x legs only. It checks
`RouterSignalController` and `RouterReactionController` under
`moduleResolution: "node"`, where an unresolved import in our declarations would
turn the router types into `any`. It guards that one import in each and doesn't
make the mode a supported one.

The [app-data consumers](./app-data) each declare the global `UIRouterAppTypes`
in their own way, or not at all, and check what `ui-router-runtime`'s reads of a
state's `data` come out as. Each also runs with `exactOptionalPropertyTypes` on
and with `strictNullChecks` off. `undeclared-emit` sets `declaration`: types
inferred from the runtime must stay nameable in an app that declares nothing.

The [registry-emit consumers](./registry-emit) set `declaration` and export
functions whose inferred types hold the registry's route snapshot, with states
registered and without. `registered-spread` copies `includes` out of a registered
snapshot, whose inferred type is too long to serialize: it must fail with TS7056,
and `MIN_VERSION` skips it on the classic legs, which run out of memory or time on
it.

The [effect-emit consumer](./effect-emit) sets `declaration` too. It exports
literals spread from `ui-router-effect`'s `effectResolve` and `provideResolve`,
states that hold them, and functions that return them.

The [route-transition consumers](./route-transition) each declare
`ui-router-effect`'s `RouteTypes.transition`, and read `routeRef`'s snapshot with
it: `runtime` declares nothing else, `registry` declares it beside
`ui-router-registry/effect`, and `snapshot` beside a hand-written union. Each sets
`declaration`. `runtime` also runs on Effect 3. `undeclared` leaves `RouteTypes`
empty and checks that the snapshot is the structural one.

The [registry-data consumers](./registry-data) each declare the global
`UIRouterAppTypes` in their own way, or not at all, and check what the registry's
route snapshot reads a state's `data` as. Each also runs with
`exactOptionalPropertyTypes` on and with `strictNullChecks` off.

The [registry-transition consumers](./registry-transition) check the `transition`
of the registry's snapshots, narrowed or not. All but `effectless` add a
`transition` member to `ui-router-effect`'s `RouteTypes` beside
`ui-router-registry/effect`: `runtime` declares the runtime's `Transition` with
core installed, `coreless` is the same consumer without core, `core` declares
core's, `structural` declares `ResolveTransition`, and `unregistered` registers no
states. `effectless` has no `ui-router-effect` to declare it in, and must read
core's type. Each sets `declaration`.

The [registry-loose consumer](./registry-loose) loads every `ui-router-registry`
entry with `strict` off.

The [emit program](./emit) loads no package. It sets `declaration`, and it must
fail with TS4023, an error only declaration emit reports. That proves every leg
collects those errors, so any fixture that sets `declaration` also checks that
the types it infers from our packages can be named.

[`emit-text.ts`](./emit-text.ts) covers what no diagnostic reports. It emits the
[spread consumers](./emit-text) with each version's `tsc` and reads the text: with
nothing declared, a state's `data` must print as `unknown`, not as an import of a
package's `dist/shared` file. It emits the coreless registry consumers and the `runtime` and
`coreless` registry-transition ones too, whose
text must name no file in a package's `dist`.

The fixture compiles with `skipLibCheck: false`, so the packages' built
`dist/*.d.ts` are themselves fully parsed **and** typechecked under each
version — new declaration-emit syntax that an older TypeScript cannot handle
fails the run. Diagnostics originating in third-party declarations (lit,
mobx, `@uirouter/core`, hono, `lib.dom`) are counted but tolerated, matching what
a consumer running `skipLibCheck: true` would experience while still holding
our own declarations to the strict bar.

Every run starts with a **self-test** proving the harness can fail. It
compiles a probe `.d.ts` alongside the fixtures; the shipped `dist/` is
never touched. The classic legs' probe uses `NoInfer<>`
(TypeScript 5.4+ syntax): the floor must reject it and the newest classic
version accept it. The native legs share their own ownership filter
and their own probe, an unresolvable type name the 7.1 leg must report as
ours. That probe lives in an in-memory file system layer, so it writes
nothing to disk; `--versions=current` runs it with the 7.1 leg. A green matrix therefore can't be
the result of a broken diagnostic filter silently classifying everything as
third-party. See `selftest` and `selftestNative` in `run.ts`.

## Running

```sh
turbo run test --filter=@tools/dts-backtest          # current-TS leg (PR CI)
turbo run test:matrix --filter=@tools/dts-backtest   # full version matrix (main-push CI)
```

Both build the packages first. `node run.ts` defaults to the full matrix,
running each leg in a parallel child process and replaying output in leg order;
`--versions=current` restricts it to the repo-current (native TS 7.1, the repo's
`typescript`) leg in
process. The old-TS legs only guard shipped packages, so the full matrix runs
on main pushes — still ahead of any release — while PRs get fast current-TS
feedback.

## Authoring rule for the published packages

The floor constrains only what surfaces in the emitted `dist/*.d.ts` —
public API signatures and exported types. Implementation code may use any
feature of the repo's current TypeScript; a newer-TS construct is only a
problem when it leaks into a declaration (e.g. `NoInfer<T>` in an exported
signature). When `@tools/dts-backtest#test` fails on your change, either keep the
construct out of the public surface, or you are proposing a floor raise —
see below.

## Raising the floor

Bumping the supported consumer floor is a semver-major signal for the
published packages: change the `typescript-5.0` devDependency alias (and
`API_VERSIONS` in `run.ts`) and rename accordingly. If the new floor is ≥ 5.4
the self-test's `NoInfer` probe no longer discriminates — swap it for a
construct the new floor still rejects.
