# Agent guide

This file is an index. The details live in [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md),
[docs/TURBO.md](docs/TURBO.md), [docs/REMOTE_CACHE.md](docs/REMOTE_CACHE.md),
[docs/RELEASE.md](docs/RELEASE.md), [www/DEPLOY.md](www/DEPLOY.md) and
[apps/sample-app-lit-e2e/README.md](apps/sample-app-lit-e2e/README.md).

## Setup and commands

- Bootstrap with `mise trust`, `mise install`, `mise run setup` ([CONTRIBUTING: Development](docs/CONTRIBUTING.md#development)). A fresh checkout or worktree needs `mise trust` first.
- `mise run ci` is the full local gate: the turbo graph the PR lane's `run` job runs, then every e2e suite, which CI runs as parallel jobs. Locally it, like any e2e run, holds the CPU for minutes; tread lightly, and check in only when you judge it matters. The scoped gate is `turbo run gate --filter=<pkg>`.
- Run bare `turbo` in a mise-activated shell and `mise exec -- turbo` in a non-activated one (agent tool shells, unless opted in with `mise run agent_hook`; [CONTRIBUTING: Agent shells](docs/CONTRIBUTING.md#agent-shells)), never `pnpm turbo` or `pnpm exec turbo`. Run it in the foreground; a backgrounded run can die without an error.
- If a failure lands in a package your diff doesn't touch, rerun that task with `--force` before believing it; an aborted examples `npm ci` leaves `node_modules` half-written.
- The release workflows install with `mise run setup --release`, a narrowed closure (`release_closure` in `.config/mise/config.toml`) that no PR job uses, so breaking it goes red only on `main`. Moving or removing a root `package.json` dependency, moving a module between `tools/` packages, or adding a mise task to a release workflow can break it.
- `check:release-closure` proves the packages those workflows call are installed, not that their imports resolve. After such a change, run the affected task on a `--release` install in a fresh worktree ([RELEASE: Testing the release install](docs/RELEASE.md#testing-the-release-install)).
- `dist/` is never emptied by a build. Clear stale emit before reading `dist/` as shipped output ([CONTRIBUTING: Running Tests](docs/CONTRIBUTING.md#running-tests)).

## Layout

- Everything under `packages/` ships in a registry tarball: `packages/*` are the published packages, and `packages/shared/*` is private `@repo/*` source that `@tools/oxc-emit` inlines into their `dist/` ([packages/shared/README.md](packages/shared/README.md)). Code that ships in no tarball lives in other folders under other scopes: `tools/` as `@tools/*`, `www/` as `@www/*`. `.npmrc` blocks the private scopes from public npm.
- Tooling that can't ask a package manager takes the repo root from `tools/bootstrap/src/root.ts`, never `../..` arithmetic.
- A new docs example is one entry in `examples/embeds.ts`.
- `www/lit-ui-router.dev` is the production docs site, deployed by Cloudflare Workers Builds ([www/DEPLOY.md](www/DEPLOY.md)).
- Docs Vue components with named slots need an `<llm-exclude>`/`<llm-only>` pre-transform in `www/lit-ui-router.dev/.vitepress/llms.ts`; `llms.test.ts` guards every authored page.
- The Workers under `www/` send traces to Honeycomb and keep logs in Cloudflare; every config carries the same `observability` block ([www/OBSERVABILITY.md](www/OBSERVABILITY.md)).
- Cloudflare account changes go through the `cf` CLI: find the command with `cf cli search "<task>"` (no names or IDs in the query) and run it with `--dry-run` first.
- CLI scripts under `tools/` use a flat `main` with early exits and a one-line `import.meta.main` guard; see `tools/workers-builds/cloudflare-build.ts`. JSON output takes `--json`/`--json-out` through `tools/cli/src/json-output.ts` ([CONTRIBUTING: JSON output from tools scripts](docs/CONTRIBUTING.md#json-output-from-tools-scripts)).
- A module goes in `@tools/shared` only when two or more packages import it; with one consumer it lives in that package. A module whose dependencies would outweigh the rest of `@tools/shared` gets its own package: the pnpm SDK readers live in `@tools/pnpm`.
- pnpm links a package's `bin` into its dependents only, never its own `.bin`. A package's own task execs the file directly (0755 plus shebang), as `tools/build_and_test/mise.toml` does.
- `.config/` holds config only for tools that search it natively (mise, rumdl, taplo). Others keep their conventional location.

## mise

- mise tasks run node-free standalone jobs; turbo `//#` tasks are the cached fan-out. Keep the split.
- package.json scripts delegate with `mise run`, never `mise exec`.
- A nested `mise run` is a fresh process and re-runs the inner task's `depends`. Don't satisfy one edge from both sides.
- Name the tools when running `mise lock <tool>`; an unscoped run rewrites unrelated lock entries.
- Per-checkout overrides (such as `WWW_DEV_PORT`) go in a gitignored `.config/mise/config.local.toml`.

## Turbo

- Read [docs/TURBO.md](docs/TURBO.md) before editing `turbo.json`. turbo ships version-matched docs in `node_modules/turbo/docs/`: `README.md` maps tasks to pages, `reference/configuration.mdx` covers `turbo.json` fields. Check them before relying on a flag.
- `^task` reaches direct dependencies only; a task that must order across the whole graph self-chains (see `build:types`).
- `with:` is a co-scheduling hint, not an edge: it is unordered and gives the sidecar no dependents.
- A task that rewrites its own inputs (`format`) or measures the host (browser, fonts) is `cache: false`.
- `env` hashes the ambient environment; a variable set inline in the package.json script hashes as unset.
- Never add a workspace dependency just to give `^task` an edge. Use a `<pkg>#task` edge; `check:graph-edges` guards these. `check:knip` catches declared-but-unused deps.
- Inputs over-approximate with `$TURBO_DEFAULT$`; `check:task-inputs` fails a cacheable task whose key drops a tracked file.
- Scripts that exec turbo pin `cwd` to the workspace root; turbo narrows a run to the package it's invoked from.
- When a run fails, the stream prints `ELIFECYCLE` for cancelled tasks too. `--summarize` JSON names the real failure.
- `TURBO_FORCE` and remote cache modes: [docs/REMOTE_CACHE.md](docs/REMOTE_CACHE.md).

## pnpm and dependencies

- The mise pnpm pin must equal `packageManager`; `tools/repo-checks/pnpm-pin.test.ts` holds them together.
- Add workspace packages to `catalogs.workspace` in `pnpm-workspace.yaml` and depend on them as `catalog:workspace`.
- Bump by editing the catalog entry, then `mise run setup`. Don't run `pnpm update` for routine bumps; it rewrites catalog ranges.
- `tools/repo-checks/pnpm-workspace.test.ts` holds `pnpm-workspace.yaml` bare and its overrides to `parent>child`. Rationale goes in the commit or PR. Exact override pins can turn from floors into vulnerable ceilings; test one by deleting it.
- Peer floors live in the `peerFloor*` and `publishedPeer*` catalogs. `pnpm-workspace.test.ts` fails a released package's peer range that admits a prerelease.
- A peer range on a 0.x workspace package narrows to the dep's new minor alone, in a minor of the dependent released the same round; `floor-guard` warns on an older leg ([RELEASE](docs/RELEASE.md)).
- Dependabot edits to reject (a narrowed `@oxc-project/runtime` floor, `oxlint` without `eslint-plugin-oxlint`) fail `pnpm-workspace.test.ts`. Pins that must move together are in the `ignore` list in `.github/dependabot.yml`.
- Accepted audit advisories go under `audit:` ([CONTRIBUTING: Dependency audit](docs/CONTRIBUTING.md#dependency-audit)).

## Lint and format

- oxlint config is `.oxlintrc.json`. `!` negations in an override's `files` are ignored (use `excludeFiles`), a later override replaces a rule's config instead of merging, and `no-restricted-imports` `regex` has no lookaround. Misconfiguration is silent, so prove a new override fires with a temporary violation.
- `.js`/`.mjs`/`.cjs` files have type-aware rules off; renaming one to `.ts` turns them on. `lint:root` ignores `tools/`, so run `turbo run lint`.
- oxlint doesn't count `{@link X}` as a use. Link without a doc-only import: `{@link "@uirouter/core"!StateService | StateService}`.
- `//#lint:templates` (`tools/lit-template-lint`) lowers lit `html` templates to TypeScript and checks them on the 7.1 API of the catalog's default `typescript`. `<!-- @ts-expect-error -->` in a template suppresses the next element's checks, and an unused one fails. Events come from lib.dom's event maps plus the element class's `@fires` tags and literal `dispatchEvent` calls; an event dispatched through a factory needs `@fires`.
- `//#lint:doc-examples` (`tools/doc-example-check`) type-checks every `ts` block in a published `@example` tag as its own module, on the same compiler, against built `dist` types. Write each example self-contained: its imports, plus `declare const router: UIRouterLit;` for names the app supplies. Flag a genuine fragment, such as a bare state literal, with ` ```ts nocheck `. The blocks of every package are checked in one shared program, so a block that augments a module (`declare module`) applies to every other block: fence it ` ```ts nocheck ` too.
- `//#lint:md-examples` (`tools/md-content-mapper`) type-checks the Markdown `ts` fences flagged ` ```ts check ` as their own modules, through a 7.1 content mapper run by `tsc --runExternalCode`. It is opt-in because most docs fences are fragments; flag a fence that is complete on its own, imports included. All flagged fences share one program, so leave a fence that augments a module (`declare module`) unflagged.
- stylelint (`//#lint:css`, `stylelint.config.mjs`) owns CSS validity in `.css`, `.vue` and lit `css` blocks, and in `<style>` elements of lit `html` templates through the `@tools/postcss-lit-html` syntax in `tools/`. Suppress with `/* stylelint-disable-next-line <rule> -- <reason> */`; a disable without a reason, or one that suppresses nothing, fails the lane.
- oxfmt formats `.md`, YAML and `package.json` too, and owns top-level key order. rumdl lints Markdown (`mise run lint_markdown`); taplo owns TOML.
- In Markdown, never put a Vue tag's closing `>` on its own line: CommonMark parses it as a blockquote and `oxfmt` inserts a blank line before it, breaking VitePress compilation. Keep `>` on the last attribute line or keep the opening tag single-line.
- Suppressions are fine when justified; prefer clean code when possible. oxlint and the ESLint lanes that read disable comments fail one that suppresses nothing. oxlint also reads `eslint-disable` comments, so it fails one naming an ESLint-only rule in a file it lints.
- Complexity has two levels. oxlint's `complexity` (max 15) gates every workspace package, `examples/` and `.vue` included; by convention a waiver is `eslint-disable-next-line complexity -- <reason>` where a split would read worse, and a split lands well under 15. `//#lint:complexity` (`tools/eslint/complexity-ceiling.ts`, max 25; vendored code gets a per-file limit there) ignores disable comments and covers JS/TS outside gitignored paths; `.vue` files are outside it.

## Testing and e2e

- The PR lane runs chrome only. Specs in `browserOnlySpecs` (vitest config) first meet Firefox and WebKit on `main`.
- happy-dom doesn't retarget composed events and calls `dispatchEvent` once per phase; count events with `addEventListener`, not a spy.
- Re-render specs build templates from one factory; two `html` literals are two templates and rebuild the element.
- e2e serves on port 8787 by default, shared across checkouts; see the e2e README to move one. `wrangler dev` crashes are a known flake; rerun first.
- Test effort goes to `packages/*` before the docs site.
- Prove a change at the lowest test level that can, before writing a slow e2e spec: [CONTRIBUTING: Choosing a test level](docs/CONTRIBUTING.md#choosing-a-test-level).
- Tests of rendered HTML parse it before asserting: [CONTRIBUTING: Testing HTML output](docs/CONTRIBUTING.md#testing-html-output).
- Codecov failures: [CONTRIBUTING: Reproducing a Codecov failure](docs/CONTRIBUTING.md#reproducing-a-codecov-failure).

## lit runtime traps

- `AsyncDirective.reconnected()` runs while a `cache()`'d fragment is still detached. Defer DOM traversal to a task.
- A property set before upgrade replays in the first update, not at `connectedCallback`.
- Core stays minimal; SSR and hydration costs live in `lit-ui-router-ssr`.
- Opinionated runtime integrations (cache, data layers) prove out in a sample app first, then a companion package; never in `lit-ui-router`.

## TypeScript and build

- Published `.d.ts` must stay valid under TypeScript 5.0 ([CONTRIBUTING: TypeScript authoring](docs/CONTRIBUTING.md#typescript-authoring)).
- `@tools/oxc-emit` owns the JS and declaration passes. Declaration emit is syntactic: derive exported types from `as const` data, never from objects of imported values.
- TypeScript 7 has no classic compiler API (`typescript/sync` is a different surface). Members that import the compiler (typedoc, vite-plugin-checker) use the `typescript6-compat` catalog.
- A package's `tsc` bin is its highest-versioned TypeScript dependency or alias, so a package whose `typescript` is the `typescript6-compat` copy type-checks on 7.x through its `typescript-7` alias.
- TypeScript 6+ defaults `types` to `[]`; list ambient types explicitly in new tsconfigs.
- Settle an entry's public exports before its first publish; prefer named re-exports over `export *`.

## PRs, commits, releases

- Squash-only: the PR title is the commit subject, so one PR is one changelog entry. Split changes of different types ([CONTRIBUTING: Commit conventions](docs/CONTRIBUTING.md#commit-conventions)).
- Once the local gate passes, ask for one Pullfrog review on the draft, wait for its PR review (no check appears), then address or answer each finding. Ask again only after a content change, never a mechanical merge of `main`. An "out of credit" or deferred run reruns itself; don't ask again ([CONTRIBUTING: Automated review](docs/CONTRIBUTING.md#automated-review)).
- Release and Dependabot PRs get no Pullfrog review.
- After a stack's base squash-merges, check siblings for silent reverts before merging.
- The `release` label belongs to bump-version PRs only.
- Releases: [docs/RELEASE.md](docs/RELEASE.md).

## Maintainer-owned actions

Agents take these only when the user asks in the current conversation. The request should be explicit and unambiguous; confirm when unclear before agents:

- merge PRs, or enable auto-merge;
- mark PRs ready for review.

Agents never:

- dispatch release workflows;
- push to `dependabot/*` branches; redo the bump on their own branch instead;
- edit or delete GitHub releases, or unpublish npm versions. Release assets and tags are immutable and canary releases stay as evidence; notes are corrected through `CHANGELOG.md` and the maintainer-run re-sync ([RELEASE](docs/RELEASE.md#correcting-published-notes));
- create labels. Label PRs by subject from the existing set;
- force-push, except `--force-with-lease` on their own branch.

## Conventions

- Code comments: one line stating the constraint, or none. The story goes in the commit or PR.
- Docs describe the present state and point at config files and schemas rather than restating them.
- Match existing conventions and their vocabulary. Check `git log`/`git blame` before reversing a pattern.
- No `isRecord`-style shape guards: validate with valibot, or cast honestly and fail loudly.
- Tooling reads JSONC through `@tools/shared/jsonc.ts` and `pnpm-workspace.yaml` through `@tools/pnpm/workspace.ts` (text from a past revision through `workspace-yaml.ts`); only code that runs before install (the Workers Builds build command) reads its own.
- Reproduce a CI failure locally before speculating about it ([CONTRIBUTING: Reproducing a CI failure](docs/CONTRIBUTING.md#reproducing-a-ci-failure)).
- Upstream issues, PRs and comments written by an agent carry a footer naming the agent and model.
- Save long command output to a file, check the exit code, and search the file. Never re-run a command to `head` or `tail` it differently, and never truncate a state-changing command such as `git push`.
- Answer questions about repo state from a freshly fetched `origin/main`, not the working tree.
- Titles and commit subjects use a plain verb (restore, fix, re-enable), never a borrowed slogan.
- Prefer the ecosystem-standard action or tool over custom CI code. When custom code is unavoidable, name the standard alternative in the PR.
- Read manifests and registry data with node tooling (`npm pkg get`, a narrowed `npm view`) before reaching for another language.
- Judge a tool by its maintenance cost, not its language; a mise-installed binary is cheap.
- Open-PR triage looks for interactions git won't flag: one PR's new code referencing what another PR renames or removes.

## Skills

Skills live in `.agents/skills/<name>/SKILL.md`. Claude Code reads only `.claude/skills/`, so each skill also gets a relative symlink there (`.claude/skills/<name> -> ../../.agents/skills/<name>`).

A skill stays thin: when to use it and what an unattended run needs, linking the doc or package README that owns the recipe.

Dependencies can ship skills too. pnpm links each one approved under `permissions` in `pnpm-workspace.yaml` into both folders under the skill's own name, or as `pnpm-<package>-<skill>` when that name is taken. pnpm owns a `# pnpm` block in each folder's `.gitignore` that keeps those links out of git.

- `ci-failure-repro`: reproduce a red GitHub Actions run locally from its `repro:` line.
- `ci-log-sweep`: sweep a green run's task-log artifacts for warnings and odd timings.
- `playwright-sample-app`: run a sample app on a vite dev server and drive it with one Playwright spec or `playwright-cli`.
