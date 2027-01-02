# Turborepo Workflow Guide

This monorepo uses [Turborepo](https://turbo.build/) for orchestrating builds, tests, and other tasks across workspaces.

## Installation

Turbo is the workspace devDependency (pinned in the pnpm catalog), resolved from `node_modules/.bin`, which [mise](https://mise.jdx.dev) puts on `PATH` (see [`.config/mise/config.toml`](../.config/mise/config.toml) and [CONTRIBUTING.md](./CONTRIBUTING.md#development) for setup). After `mise install` and `mise run setup`, bare `turbo` runs the workspace-pinned version — no separate global install needed.

The installed package bundles version-matched docs in `node_modules/turbo/docs/`: `README.md` maps tasks to pages, and `reference/configuration.mdx` covers `turbo.json` fields. `"agentGuidance": false` in `turbo.json` stops turbo from writing its own managed block into the root `AGENTS.md` when it detects an agent, since that file already points at those docs. The flag does not remove a block that is already there, so a Turborepo block in an `AGENTS.md` diff came from turbo and can be deleted.

## Workspace Structure

Turbo manages these workspaces (defined in `pnpm-workspace.yaml`):

| Directory    | Purpose                                     | In CI               |
| ------------ | ------------------------------------------- | ------------------- |
| `packages/*` | Published libraries (lit-ui-router, etc.)   | Yes                 |
| `apps/*`     | Sample applications and e2e tests           | Yes                 |
| `tools/*`    | Internal build tools                        | Yes                 |
| `docs`       | Documentation site                          | Yes                 |
| `examples`   | Standalone tutorial apps (helloworld, etc.) | Only `build:embeds` |

The apps inside `examples/` (helloworld, hellogalaxy, hellosolarsystem) are intentionally outside the main turbo graph. They are standalone Vite dev servers meant for learning, and they use npm (not pnpm) for Stackblitz compatibility. The one turbo touchpoint is `examples#build:embeds` (see `examples/turbo.json`), which builds them as embeds for the docs site:

```bash
cd examples/helloworld
npm install
npm run dev
```

## Task Dependency Graph

### Root Configuration (`turbo.json`)

The root `turbo.json` defines shared task configurations inherited by all workspaces:

```text
ci:pull_request
├── build
├── test:ci                               (umbrella: `test`, or `test:coverage` where defined)
├── test:lit2-compat
├── test:mobx6-compat
├── test:effect3-compat
├── test:vite7-compat
├── test:model
├── lint                                  (umbrella)
│   ├── lint:oxlint
│   │   └── ^build:types
│   ├── //#lint:root
│   ├── //#lint:complexity
│   ├── //#lint:package-json
│   ├── //#lint:markdown
│   ├── //#lint:templates
│   ├── //#lint:doc-examples
│   ├── //#lint:md-examples
│   ├── //#lint:css
│   ├── //#lint:workflows                 (umbrella)
│   │   ├── //#lint:actionlint
│   │   ├── //#lint:zizmor
│   │   ├── //#lint:toml
│   │   └── //#lint:shellcheck
│   ├── @tools/repo-checks#check:patches
│   ├── @tools/repo-checks#check:dedupe
│   ├── @tools/repo-checks#check:single-version
│   ├── @tools/repo-checks#check:package-coverage
│   ├── @tools/repo-checks#check:graph-edges
│   ├── @tools/repo-checks#check:task-inputs
│   ├── @tools/repo-checks#check:knip
│   └── @tools/release#check:release-closure
├── typecheck                             (umbrella)
│   ├── typecheck:tsc
│   │   └── ^build:types
│   ├── //#typecheck:root
│   ├── typecheck:src
│   ├── typecheck:lit2
│   ├── typecheck:mobx6
│   ├── typecheck:effect3
│   └── typecheck:vite7
├── format:check                          (umbrella)
│   ├── format:check:oxfmt
│   ├── //#format:check:root
│   └── //#format:check:toml
├── check:bundle
└── codecov:bundle

ci:main
├── ci:pull_request
├── test:engines
├── @tools/release#check:pack
└── @tools/dts-backtest#test:matrix

build
├── ^build
├── build:js
└── build:types
    └── ^build:types

dev
└── ^build

e2e
├── ^build
├── ^docs
└── ^e2e

docs
├── ^build
└── ^docs:api
```

**Key concepts:**

- `^task` means "run this task on dependencies first"
- `dependsOn` defines execution order (every edge above)
- An umbrella has no script: turbo runs nothing for it, only its `dependsOn` (see [Umbrella and Leaf Tasks](#umbrella-and-leaf-tasks))
- `outputs` defines cacheable artifacts
- `inputs` scopes cache invalidation
- Every build output lives under a `dist/` dir, so every traversal ignore is one `**/dist/**` glob (no sibling `dist-*` patterns): single-output packages use plain `dist/`; multi-output packages namespace each variant as `dist/<variant>/` (disjoint outputs globs, each vite build empties only its own subdir)
- Nothing writes machinery under `dist/` — probe/scratch output lives in gitignored `.cache/` dirs (e.g. `.cache/bundle-stats/`), because anything under a `dist/` can be captured by build caching or pack staging mid-graph; shipped packages keep the `!dist/.*/**` files negation as a backstop, and `check:published-diff` backstops the boundary

Exceptions: `www/lit-ui-router.dev/reference/*/**` (generated VitePress content, not a bundle output) and `tools/release/.cache/**` (turbo-hashed input cache).

**Graph notes:**

- `ci:pull_request` is what every PR and branch push runs; `ci` is its back-compat alias. `ci:main` runs on main pushes only, adding the main-only guards.
- `test:engines` is the Firefox + WebKit full-suite vitest pass (every package with a vitest browser project); PR chromium correctness rides `test:coverage`.
- `@tools/dts-backtest#test:matrix` runs the full TS version matrix; PRs run only the current-TS `test` leg.
- `build` composes the two own-package passes: `build:js` (JS) and `build:types` (d.ts, self-chaining via `^build:types`).
- `check:bundle` holds the bundle invariants (size budgets, deps-none probes); `codecov:bundle` uploads bundle analysis, uncached. `@www/lit-ui-router.dev` has none: its build logs the search index's size and warns on any other client chunk over 500 kB, without failing.
- `dev`, `e2e`, and `docs` are persistent, uncached tasks. `e2e` is Playwright's UI mode, the interactive lane — not the headless suites, which are the `test:e2e:*` tasks under `//:test_e2e`: one cached task per Playwright suite, plus the uncached axe pass `test:e2e:a11y`, which runs only when named (the Acceptance workflow names it).
- Per-task `inputs`/`outputs` live in `turbo.json` itself — see [Cache Control](#cache-control).

**Deliberately outside both ci graphs:** `@www/lit-ui-router.dev#check:embeds` measures every built example in headless Chromium and checks the heights `examples/embeds.ts` reserves for their embeds. Text wraps at engine-specific metrics, so the measurement is host-dependent — a Linux runner and a macOS laptop do not have to agree — and gating on it would make the docs' reserved space a property of whoever ran it. Run it locally when an example's content changes.

That host-dependence is also why the task is uncached: the Chromium build and the font set decide the numbers, neither is nameable in `inputs`, and a cache hit would replay a measurement the current machine never took. Being uncacheable, it is not audited by `check-task-inputs` either — a task turbo will not hash-and-skip has no stale-cache failure mode.

`typecheck:peer-floor` typechecks an adapter against its published peer-floor version. The floor pin can only reference published versions, so putting it in the ci graph would break atomic core-API + adapter-adoption PRs. It runs as a non-gating per-package check run on main pushes (the Release signals workflow) and as a hard gate at bump time. Before tsc runs, `floor-types-guard` (`tools/compat-guards`) fails the task when a peer that `tsconfig.peer-floor.json` maps onto its `<peer>-floor` alias loads any file from the workspace copy, or none from the alias: a `paths` target that doesn't exist falls back to normal resolution silently.

`test:peer-floor` (eslint-plugin-lit-ui-router only) runs the rule suite with every `eslint` import resolved to the `eslint-floor` alias. That floor is a published eslint, never a workspace peer, so the lane gates PRs as a leaf of that package's `test` umbrella. It is a test rather than a typecheck because eslint 9.0.0 ships no types.

`test:published-runtime` (ui-router-server only) runs the specs that build a `ui-router-runtime` router with every `ui-router-runtime` import resolved to the `ui-router-runtime-floor` alias, the published floor of the package's runtime peer; `floor-guard` runs first and holds the two together. It gates PRs as a leaf of that package's `test:ci` umbrella. The alias always comes from npm, so a bump of the workspace runtime doesn't change what the lane runs. A server spec that needs an unreleased runtime change waits for that release and the narrowed peer.

### Umbrella and Leaf Tasks

`test:ci`, `lint`, `typecheck`, `format` and `format:check` are umbrellas: no package
defines a script by those names, so turbo runs nothing for them and only
schedules their `dependsOn`. The scripts live on leaves, each with its own cache
key and its own upstream edges (`^build:types` sits on `lint:oxlint` and
`typecheck:tsc`, not on the umbrella). Siblings under one umbrella run in
parallel, and a leaf's failure fails the run.

| Umbrella       | Per-package leaf          | Other leaves                                                                                                      |
| -------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `test:ci`      | `test` or `test:coverage` | —                                                                                                                 |
| `lint`         | `lint:oxlint`             | the `//#lint:*` lanes, `@tools/repo-checks#check:*`, `@tools/release#check:release-closure`                       |
| `typecheck`    | `typecheck:tsc`           | `//#typecheck:root`, `typecheck:src`, `typecheck:lit2`, `typecheck:mobx6`, `typecheck:effect3`, `typecheck:vite7` |
| `format`       | `format:oxfmt`            | `//#format:root`, `//#format:toml`                                                                                |
| `format:check` | `format:check:oxfmt`      | `//#format:check:root`, `//#format:check:toml`                                                                    |
| `gate`         | —                         | none of its own: the package's `build`, `typecheck`, `lint`, `test` and `format:check`                            |

Packages add their own leaves by overriding the umbrella: every package with a
`test:coverage` script overrides `test:ci` to depend on `test:coverage` instead
of plain `test` (enforced by `check:graph-edges`), and eslint-plugin-lit-ui-router
(`lint:docs`, `lint:rules`; its `test` umbrella over `test:unit`, `test:oxlint`,
`test:peer-floor`), `examples` (`lint:examples`), `ui-router-server`
(`typecheck:tests`, `typecheck:runtime-globals`; `test:published-runtime` under
`test:ci`), `ui-router-runtime`
(`typecheck:tests`) and `@www/lit-ui-router.dev`
(`typecheck:vue`, `typecheck:worker`, `typecheck:worker:tests`). A package
override **replaces** the root's `dependsOn`, so each one restates the root
umbrella's list before its own leaves.

`with` is only for persistent sidecars: `e2e` keeps `wrangler:dev` running
beside Playwright's UI mode. turbo stops a `with` sidecar when its parent
exits and does not count that as a failure, so on a finite task a sidecar that
outlives its parent is cut short and the run still reports green.
`check:graph-edges` fails on `with` under any non-persistent task.

Umbrellas are never root `package.json` scripts: the root's `lint`,
`typecheck`, `format` and `format:check` scripts call `turbo run <umbrella>`,
and turbo only runs a root script when a `//#`-qualified task names it.

### Workspace Extensions

Workspaces extend the root configuration using `"extends": ["//"]`:

| Workspace                                                                        | Custom Configuration                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/*` with `test:coverage` (including `packages/shared/*`)                | Overrides `test:ci` to depend on `test:coverage` instead of plain `test`; `check:graph-edges` enforces it                                                                                                                                                                                      |
| `packages/lit-ui-router`                                                         | Runs `build:custom-elements` with build; `test` and `test:coverage` add the own `build:js` and `build:types` (the runtime bundle spec reads `dist/`); adds `typecheck:tag-map`, and `lint:oxlint` adds the own `build:types` (the tag-map specs import `dist/`); configures `docs:api` outputs |
| `packages/lit-ui-router-mobx`                                                    | Configures `docs:api` outputs                                                                                                                                                                                                                                                                  |
| `packages/navigation-location-plugin`                                            | Configures `docs:api` outputs                                                                                                                                                                                                                                                                  |
| `packages/ui-router-server`                                                      | `test` and `test:coverage` add the own `build:js` (specs read `dist/`) to `^build`, and `bench` adds `^build` (their router factory imports `ui-router-runtime`'s dist); adds `typecheck:tests`, `typecheck:runtime-globals`                                                                   |
| `packages/ui-router-runtime`                                                     | `test` and `test:coverage` ride the `transit` chain plus the own `build:js` (the bundle-size spec reads `dist/`); adds `typecheck:tests`                                                                                                                                                       |
| `apps/sample-app-lit-vanilla`                                                    | `build` is an umbrella over `build:vanilla`, `build:hash` and `build:full-stack-app` (VITE\_\* env on each)                                                                                                                                                                                    |
| `apps/sample-app-lit-mobx`                                                       | Adds env vars for build (VITE\_\*)                                                                                                                                                                                                                                                             |
| `apps/sample-app-lit-effect`                                                     | Adds env vars for build (VITE\_\*)                                                                                                                                                                                                                                                             |
| `apps/sample-app-lit-signals`                                                    | Adds env vars for build (VITE\_\*)                                                                                                                                                                                                                                                             |
| `apps/sample-app-lit-runtime`                                                    | Adds env vars for build (VITE\_\*)                                                                                                                                                                                                                                                             |
| `apps/sample-app-lit-e2e`                                                        | One `test:e2e:*` task per suite (Playwright suites cached, the `a11y` axe pass uncached), reached via the `//:test_e2e` umbrella (which owns the dev server; `test:e2e:runtime` serves its own)                                                                                                |
| `apps/sample-app-native-effect-ui`                                               | `test` adds `^build` (it resolves `ui-router-effect` and `ui-router-runtime` through their dist)                                                                                                                                                                                               |
| `apps/sample-app-routes`, `apps/sample-app-shared`                               | Widens `test` inputs beyond the root's `src/**/*.ts` (non-TS/config surface); sample-app-routes' `bench` adds `^build` (it resolves through `ui-router-server`'s dist)                                                                                                                         |
| `@www/lit-ui-router.dev`                                                         | Adds `check:embeds`, `docs:preview`, `wrangler:dev`, worker tasks (`types:worker`, `typecheck:worker`, `typecheck:worker:tests`, `bundle:worker`); `test` runs the worker contract tests in node; requires `^docs:api` before build                                                            |
| `examples`                                                                       | Adds `build:embeds` (tutorial apps built as docs embeds)                                                                                                                                                                                                                                       |
| `tools/release`                                                                  | Adds `check:pack`, `resolve:published` (uncached registry read), `check:published-diff`                                                                                                                                                                                                        |
| `tools/workers-builds`                                                           | Adds `check` (live Cloudflare API diff; uncached); over-approximated `test` inputs                                                                                                                                                                                                             |
| `tools/pullfrog`                                                                 | Adds `pullfrog.yml`, whose job and step names the tests check, to the `test` inputs                                                                                                                                                                                                            |
| `tools/repo-checks`                                                              | Adds `check:patches`, `check:dedupe`, `check:single-version`, `check:package-coverage`, `check:graph-edges`, `check:task-inputs`, `check:knip` (config in root `knip.config.ts`), `check:shared-source`, each keyed on repo-wide `$TURBO_ROOT$` globs; over-approximated `test` inputs         |
| `tools/build_and_test`, `tools/turbo-summary`, `tools/shared`, `tools/happy-dom` | Over-approximated `test` inputs (`$TURBO_DEFAULT$`)                                                                                                                                                                                                                                            |

## Common Commands

```bash
# Build all packages
turbo build

# Run all tests
turbo test

# Run tests with coverage
turbo test:coverage

# CRAP hotspots from that coverage (report-only, in no ci:* graph)
turbo crap

# Lint all packages
turbo lint

# Check formatting
turbo format:check

# Fix formatting
turbo format

# PR CI pipeline (build + test + coverage + lint + typecheck + format:check
# + bundle checks); `ci` is the back-compat alias of `ci:pull_request`
turbo ci

# PR pipeline plus the main-only guards (Firefox/WebKit engines pass,
# check:pack, dts-backtest TS matrix)
turbo ci:main

# Development server (persistent)
turbo dev

# E2E tests
turbo e2e
```

### Filtering

```bash
# Single package
turbo build --filter=lit-ui-router

# Package and its dependencies
turbo build --filter=lit-ui-router...

# Package and its dependents
turbo build --filter=...lit-ui-router

# Only changed packages
turbo build --filter=[HEAD^1]

# Specific directory
turbo build --filter=./packages/*
```

### Cache Control

```bash
# Force rebuild (ignore cache)
turbo build --force

# Dry run (show what would run)
turbo build --dry-run

# Show cache status
turbo build --summarize
```

## CI Integration

The GitHub Actions workflow (`.github/workflows/build-test.yml`) runs the CI pipeline:

1. **Checkout** - Clone repository
2. **Setup** - mise installs Node.js (version pinned in `.nvmrc`) and pnpm (held equal to the `packageManager` pin); `mise run setup` installs dependencies
3. **Install browsers** - Playwright's browsers for the vitest browser specs (`run` job) and the e2e suites (`e2e` jobs), restored from one `actions/cache` entry keyed on the installed package version
4. **Build and Test** - the `run` job runs the turbo graph: PRs and branch pushes run `mise run ci_graph` (turbo `ci:pull_request`); main pushes, `mainGraph` dispatches and `ci-main/` branches run `mise run ci_main_graph` (turbo `ci:main`, adding the main-only guards). In parallel, a `plan` job groups the default e2e suites (`mise run e2e_plan`) and one `e2e (<suites>)` job per group runs `mise run test_e2e <suites>`. The `suitesPerJob` input sets the group size: PRs and main use the `E2E_SUITES_PER_JOB` repo variable, or 2 when it is unset (4 legs instead of 7, reducing runner-cap contention); the branch lane uses `E2E_SUITES_PER_JOB_BRANCH`, or 3 when it is unset. On every lane, the `e2e result` job is green only when the plan and every group are. Locally, `mise run ci` and `mise run ci_main` run the graph and then every suite
5. **Coverage reports** - Vitest coverage for PR comments, Codecov upload
6. **Tag** (main pushes only) - a green run calls the Tag & push workflow, so release tags fire only after green main CI

Manual dispatch of the workflow has two deflake inputs: `force` (`TURBO_FORCE`) bypasses the turbo cache, and `mainGraph` runs the `ci:main` superset on demand — combine them to deflake the full main graph without pushing a commit (tagging stays push-only). Dispatch takes a ref, so this is also how you run the main graph against an arbitrary branch.

### Smoke-testing the main graph before merge

The main-only guards (`test:engines`, `check:pack`, the full `dts-backtest` matrix) run after merge, so a break in them surfaces on main rather than on the PR. Two ways to pull that signal forward:

- **Per run** — dispatch **Build and Test** with `mainGraph: true` and pick the branch as the ref. Nothing needs to be pushed, and the branch needs no PR.
- **Per branch** — name the branch `ci-main/<topic>`. Every push to it builds `ci:main` instead of the PR graph, and it runs even when the branch merges cleanly (a `pull_request` run would only cover the PR graph). The prefix is the whole opt-in; there is no other flag.

The prefix affects the graph only. Tagging and publishing stay bound to pushes to `main`, so a `ci-main/` branch can never release.

### CI Environment Variables

```yaml
TURBO_TOKEN: ${{ secrets.TURBO_TOKEN }} # Remote cache auth
TURBO_API: ${{ secrets.TURBO_API }} # Cache API endpoint
TURBO_TEAM: ${{ vars.TURBO_TEAM }} # Team identifier
TURBO_REMOTE_CACHE_SIGNATURE_KEY: ${{ secrets.TURBO_REMOTE_CACHE_SIGNATURE_KEY }} # Artifact signing
```

### Task-to-CI Mapping

| Turbo Task                                           | CI Placement                                                                                                                                                                                                  |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `build`                                              | `ci:pull_request` (every PR and push)                                                                                                                                                                         |
| `test:ci`                                            | `ci:pull_request` — umbrella: runs `test:coverage` (feeding coverage reports) for packages that define it, and `test` for the rest                                                                            |
| `lint`                                               | `ci:pull_request`                                                                                                                                                                                             |
| `typecheck`                                          | `ci:pull_request`                                                                                                                                                                                             |
| `test:lit2-compat`, `typecheck:lit2`                 | `ci:pull_request` — unit suites and types against the lit-2 alias, separate tasks so a runtime failure never masks the typecheck; `typecheck:lit2` is a leaf of the `typecheck` umbrella                      |
| `test:mobx6-compat`, `typecheck:mobx6`               | `ci:pull_request` — same split against the mobx-6 alias (lit-ui-router-mobx and ui-router-mobx); `typecheck:mobx6` is likewise a leaf of `typecheck`                                                          |
| `test:effect3-compat`, `typecheck:effect3`           | `ci:pull_request` — same split against the effect-3 alias (lit-ui-router-effect only); `typecheck:effect3` is likewise a leaf of `typecheck`                                                                  |
| `test:vite7-compat`, `typecheck:vite7`               | `ci:pull_request` — the Vite-touching node suites and the vite seam types against the vite-7 alias (ui-router-server only), redirected by a resolve hook; `typecheck:vite7` is likewise a leaf of `typecheck` |
| `test:model`                                         | `ci:pull_request` — the TLA+ models in a package's `model/` folder, checked exhaustively with everystate (ui-router-navigation-location-plugin only)                                                          |
| `format:check`                                       | `ci:pull_request`                                                                                                                                                                                             |
| `check:bundle`, `codecov:bundle`                     | `ci:pull_request`                                                                                                                                                                                             |
| `test:engines`                                       | `ci:main` only — Firefox + WebKit vitest pass (every package with a vitest browser project)                                                                                                                   |
| `@tools/release#check:pack`                          | `ci:main` only                                                                                                                                                                                                |
| `@tools/dts-backtest#test:matrix`                    | `ci:main` only; PRs run the current-TS `#test` leg                                                                                                                                                            |
| `@www/lit-ui-router.dev#check:embeds`                | Neither ci graph — manual and uncached: measures the examples' embed heights (host-dependent font metrics)                                                                                                    |
| `typecheck:peer-floor`                               | Neither ci graph — Release signals check runs + bump gate                                                                                                                                                     |
| `bench`                                              | Neither ci graph — the advisory `acceptance (bench)` job (Acceptance workflow): `mise run bench_pulse`, uncached; its job summary is the ui-router-server bench pulse                                         |
| `@www/release-diffs.lit-ui-router.dev#test:npm-diff` | Neither ci graph — the advisory `acceptance (npm-diff)` job: `mise run npm_diff_parity`, uncached; reads the npm registry                                                                                     |
| `test:peer-floor`                                    | `ci:pull_request` — eslint-plugin-lit-ui-router's rule suite on the eslint-floor alias, a leaf of that package's `test` umbrella                                                                              |
| `test:published-runtime`                             | `ci:pull_request` — ui-router-server's runtime specs on the ui-router-runtime-floor alias, a leaf of that package's `test:ci` umbrella                                                                        |

## Remote Caching

Turborepo remote caching accelerates CI builds by sharing cached artifacts across runs.

**When to use remote cache:**

- CI builds - automatically enabled when `TURBO_TOKEN` is set
- Local development with slow rebuilds
- Team collaboration on large changes

**Setup:** See [REMOTE_CACHE.md](./REMOTE_CACHE.md) for detailed configuration.
Artifacts are signed: `remoteCache.signature` in `turbo.json` makes turbo tag
each upload with an HMAC and verify it on download, so a cache that serves
tampered or foreign artifacts fails the task instead of poisoning the build.
Optional and maintainer-only — the worker takes one shared token issued out of
band; without it turbo just uses the local cache.

**Quick start for local development:**

1. `mise run turbo_login` - prompts for the token and signature key, writes the gitignored `.config/mise/turbo.local.env` (values via shell builtins, never on a child process's argv)
2. Run `turbo build` - artifacts upload/download automatically

## Troubleshooting

### Cache Not Working

```bash
# Check what turbo sees as inputs
turbo build --dry-run --summarize

# Force fresh build
turbo build --force

# Clear local cache
rm -rf node_modules/.cache/turbo
```

### Task Ordering Issues

If tasks run in wrong order, check:

1. `dependsOn` in turbo.json
2. Workspace dependencies in `package.json`
3. Use `--dry-run` to verify execution order

### Unexpected Cache Hits

Tasks may cache unexpectedly if:

- `inputs` don't include all source files
- Environment variables aren't in `env` array
- Outputs aren't in `outputs` array

```bash
# Debug cache keys
TURBO_LOG_VERBOSITY=debug turbo build
```

### Stale Files Under `dist/`

Builds emit into `dist/` without emptying it (the vite site builds empty only
their own `dist/<variant>/`), and turbo hashes inputs, never the output
directory. Delete or rename a source file and its old `dist/` emit stays on
disk, invisible to every task, until a fresh checkout. A local `ci_main` can
therefore pass on a tree whose `dist/server.js` imports a chunk that no longer
exists. Before trusting `dist/` as shipped output, list the ignored files:

```bash
git clean -Xdn -- packages/*/dist tools/*/dist
```

then remove them:

```bash
git clean -Xdf -- packages/*/dist tools/*/dist
```

### `check:graph-edges` Exceeds maxBuffer

`check:graph-edges` and `check:task-inputs` read a `--dry-run=json` plan through
`defaultExec` in `tools/shared/src/exec.ts`, which caps stdout at 16 MiB. The
plan lists every hashed input file, and explicit root globs such as
`//#lint:markdown`'s `**/*.md` are not gitignore-pruned, so agent worktrees under
`.claude/worktrees/` land in it. A local `ERR_CHILD_PROCESS_STDIO_MAXBUFFER` from
either check means the checkout, not the repo: a clean tree plans at about 4 MB.
Measure with `turbo run ci ci:main --dry-run=json | wc -c` before blaming `main`.

### Comparing CI Timings

Job wall time is not a measure of what a PR costs CI. The remote cache keys on
content, so a squash-merge to `main` replays artifacts its PR run uploaded;
`main` runs the larger `ci:main` graph; and runner noise between identical runs
outweighs most real changes. Compare the `Tasks:` count in the turbo summary, the
`cache bypass` lines in the log, and turbo's own `Time:` line instead.

### E2E Tests Timing Out

E2E tasks (`e2e`, `dev`, `docs`) are `persistent: true` and don't cache:

```json
{
  "e2e": {
    "cache": false,
    "persistent": true
  }
}
```

Run these separately from cached tasks.

`e2e` here is Playwright's UI mode, the interactive lane. The headless suites are the
`test:e2e:*` tasks — not persistent, cached except the `a11y` axe pass, and reached through the
`//:test_e2e` mise task, which owns the dev server because turbo has no
lifecycle for one. If those hang, look at the server or the suite, not at a
persistent task.

### Root-Level Tasks Not Running

Root tasks use `//#` prefix and back onto scripts in root `package.json` —
except an umbrella with no script, which turbo runs nothing for and just
fans out via `dependsOn`:

- `//#lint:root` - lints root-level files (workspace directories excluded)
- `//#lint:package-json` - lints every `package.json` and `pnpm-workspace.yaml`
- `//#lint:css` - stylelint over `.css` files, `.vue` `<style>` blocks and lit `css` templates; [`stylelint.config.mjs`](../stylelint.config.mjs) maps each to its syntax
- `//#lint:workflows` - umbrella (no script) over the four per-tool tasks below
- `//#lint:actionlint` - actionlint over GitHub Actions workflows
- `//#lint:zizmor` - zizmor security audit over GitHub Actions workflows
- `//#lint:toml` - taplo lint over every tracked `.toml`
- `//#lint:shellcheck` - shellcheck over the repo shell surface (`*.sh`/`*.bash` + extensionless mise task scripts)
- `//#typecheck:root` - typechecks root-level scripts
- `//#format:root` - formats root-level files
- `//#format:check:root` - checks root-level formatting

These are leaves of the `lint`, `typecheck`, `format` and `format:check` umbrellas.

### Choosing an ESLint Formatter

`lint:package-json` prints findings only. Which manifests it covers is
`check:package-coverage`'s job
([`check-package-coverage.ts`](../tools/repo-checks/check-package-coverage.ts)):
it fails when a tracked manifest drops out of the lint outside its named
exclusions, and prints one row per manifest showing what lints it, workspace
membership, `catalogs.workspace` entry, and the turbo umbrellas its scripts
join. For a per-file list, append a formatter; any flag appended to the
script reaches eslint:

```bash
pnpm lint:package-json --format tap
```

Append it directly — **not** `pnpm lint:package-json -- --format tap`.
pnpm forwards the `--` itself, and eslint reads everything after it as a file
pattern (`No files matching the pattern "--format"`).
