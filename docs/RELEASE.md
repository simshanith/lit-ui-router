# Release Guide

This document describes the release workflow for `lit-ui-router`.

## Overview

The release process is automated through GitHub Actions with protected environments for security. Releases follow a multi-stage pipeline:

1. **Version Bump** - Create a release PR with version changes
2. **Build & Test** - Validate the PR on CI
3. **Merge** - Merge the release PR to main
4. **Tag** - A green main CI run automatically tags the release
5. **Publish** - Publish to NPM and create GitHub Release

## Tag and Branch Conventions

| Pattern                        | Purpose                    | Example                        |
| ------------------------------ | -------------------------- | ------------------------------ |
| `lit-ui-router@X.Y.Z`          | Package release tags       | `lit-ui-router@1.2.3`          |
| `release/lit-ui-router/vX.Y.Z` | Release prep branches      | `release/lit-ui-router/v1.2.3` |
| `main`                         | Primary integration branch | -                              |

## Protected Environments

The release workflows use GitHub protected environments to ensure proper authorization:

| Environment    | Purpose               | Required For                  |
| -------------- | --------------------- | ----------------------------- |
| `bump-version` | Version bump workflow | Creating release branches/PRs |
| `tag-release`  | Tagging workflow      | Pushing release tags          |
| `publish`      | NPM publishing        | Publishing to NPM registry    |

### Environment Secrets

- **`GH_PERSONAL_ACCESS_TOKEN`** - Used by `bump-version` and `tag-release` environments for:
  - Creating branches
  - Pushing tags
  - Creating PRs that trigger downstream workflows

This is a [Fine-Grained Personal Access Token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#fine-grained-personal-access-tokens) with **Read** and **Write** access to [artifact metadata](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens?apiVersion=2022-11-28#repository-permissions-for-artifact-metadata), [attestations api](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens?apiVersion=2022-11-28#repository-permissions-for-attestations), [code](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens?apiVersion=2022-11-28#repository-permissions-for-contents), and [pull requests](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens?apiVersion=2022-11-28#repository-permissions-for-pull-requests)

- **`CODECOV_TOKEN`** - Used for uploading coverage reports

The `publish` environment uses **OIDC Trusted Publishing** instead of NPM tokens. See [NPM Trusted Publishers](https://docs.npmjs.com/trusted-publishers) for setup.

### Repository Variables (Turbo Remote Cache)

The following [repository variables](https://docs.github.com/en/actions/reference/workflows-and-actions/variables) enable turborepo remote caching via Cloudflare R2:

| Variable     | Purpose                                      |
| ------------ | -------------------------------------------- |
| `TURBO_TEAM` | Team identifier (e.g., `team_lit-ui-router`) |

### Repository Secrets (Turbo Remote Cache)

| Secret        | Purpose                                 |
| ------------- | --------------------------------------- |
| `TURBO_API`   | Worker endpoint URL (no trailing slash) |
| `TURBO_TOKEN` | Authentication token for remote cache   |

These are consumed by `build-test.yml` and `publish-npm.yml` to enable remote caching during CI builds.

## Workflows

### 1. Build and Test (`build-test.yml`)

**Triggers:** Pull requests, `main` pushes, manual dispatch

[Actions ▸ Build and Test ▸ **Run workflow**](https://github.com/simshanith/lit-ui-router/actions/workflows/build-test.yml)

Runs the CI pipeline including:

- Build verification
- Unit tests with Vitest
- E2E tests with Playwright
- Lint, typecheck, format, and bundle checks
- Coverage reporting to Codecov
- PR coverage comments (on PRs)

Pushes to `main` run the same graph plus the main-only guards (turbo
`ci:main`): the Firefox/WebKit vitest engines pass (`test:engines`), the
pack-surface manifest check (`check:pack`), and the full dts-backtest
TypeScript matrix. A green main run then calls the Tag & push workflow — a
red run means no tag, hence no publish. Manual dispatch can run the
`ci:main` graph on demand against any ref via the `mainGraph` input
(combine with `force` to deflake the full main graph), and a branch named
`ci-main/<topic>` builds it on every push — so the guards that gate a
release can be smoke-tested before merge. Tagging stays push-to-`main`
only, so neither path can release.

**Security:** Only runs on first-party PRs (not forks) to protect secrets.

#### Companion files

The pipeline is one set of steps split across three files by trigger, so that
neither event can instantiate the other's jobs:

| File                    | Trigger                      | Reports                                                                                                                 |
| ----------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `build-test.yml`        | PRs, `main` pushes, dispatch | `build_and_test / run` and `build_and_test / e2e result` — required checks                                              |
| `build-test-branch.yml` | pushes to any other branch   | `build_and_test (signal gate)`, `build_and_test (branch) / run`, `/ plan`, `/ e2e (<suites>)` per group, `/ e2e result` |
| `build-test-run.yml`    | `workflow_call` only         | the jobs both callers share: `run`, `plan`, `e2e (<suites>)`, `e2e result`                                              |

`run` is the turbo graph. `plan` groups the default e2e suites
`suitesPerJob` at a time, and each `e2e (<suites>)` job runs one group on its own
runner. PRs and `main` use two suites per job, or the `E2E_SUITES_PER_JOB` repo
variable; the branch lane uses three, or `E2E_SUITES_PER_JOB_BRANCH`. `e2e result`
fails unless every suite succeeded, so the rulesets
require one e2e check however many suites there are.

Branch-head pushes are gated: `build_and_test (signal gate)` asks whether a
`pull_request` run will cover the SHA anyway, and skips the duplicate when it
will. It cannot skip when a base conflicts (GitHub builds no merge ref) or when
no PR is open, which are exactly the SHAs that would otherwise get no CI.

The split is what makes `build_and_test / run` and `build_and_test / e2e result` safe to require: a branch push
never runs `build-test.yml`, so it cannot report that name — and GitHub counts
a _skipped_ required check as passing.

### 2. Bump Version (`bump-version.yml`)

**Triggers:** Manual dispatch only

[Actions ▸ Bump version ▸ **Run workflow**](https://github.com/simshanith/lit-ui-router/actions/workflows/bump-version.yml)

Creates a release PR by:

1. Calculating the new version based on increment type
2. Creating a release branch (`release/lit-ui-router/vX.Y.Z`)
3. Committing version changes and, for a stable version, the version's
   section in the package's `CHANGELOG.md` (see [Release notes](#release-notes))
4. Opening a PR against `main`

**Inputs:**

- `increment` - Version bump type: `major`, `minor`, `patch`, `prerelease`, `other`, `none`
- `other` - Custom version string (when using `other`)
- `prBase` - Target branch (default: `main`)
- `branchPrefix` - Branch prefix (default: `release/lit-ui-router/v`)
- `autoMerge` - Enable squash auto-merge on the release PR (default: off)

With `autoMerge`, the workflow enables GitHub auto-merge on the PR it opens,
using the PAT so the merge still triggers tagging and publishing. The PR then
merges itself once the `main` ruleset's required checks pass; the ruleset
requires no approving review, so nothing else holds it. A `dryRun` only
reports that it would enable auto-merge. If GitHub refuses to enable it, for
example because the PR is already mergeable, the run fails with the PR left
open and unmerged; merge it by hand or enable auto-merge on the PR.

### 3. Tag & Push (`publish-gh.yml`)

**Triggers:** Called by Build and Test after a green `main` run (`workflow_call`); manual dispatch is the CI-bypass escape hatch

[Actions ▸ Tag & push ▸ **Run workflow**](https://github.com/simshanith/lit-ui-router/actions/workflows/publish-gh.yml)

When a release PR merges and main CI is green:

1. Uses release-it to create a git tag per package (`<package>@X.Y.Z`)
2. Pushes the tag to origin
3. Tag push triggers the publish workflow

**Note:** The tag and push steps classify their own idempotent outcomes (#674): a tag that already exists (locally at this commit, or on the remote at this or another commit) is skipped and the step succeeds. Any other failure, including a rejected push or a local tag on another commit, fails the run. A remote tag on an older commit is the steady state, not an anomaly: the workflow runs on every `main` push and tags the current manifest version, so the tag trails `HEAD` as soon as `main` advances past the release commit. That is why the skip is silent rather than a warning annotation.

### 4. Publish to NPM (`publish-npm.yml`)

**Triggers:** Tag push matching a published package tag (the `on.push.tags` list in `publish-npm.yml`); manual dispatch for dry runs

[Actions ▸ Publish to NPM ▸ **Run workflow**](https://github.com/simshanith/lit-ui-router/actions/workflows/publish-npm.yml)

The final release stage:

1. Builds the package
2. Creates a tarball
3. Generates build provenance attestation
4. Publishes to NPM using OIDC trusted publishing
5. Creates a draft GitHub Release with the tarball, its body read from the
   version's `CHANGELOG.md` section
6. Marks the GitHub Release as final

Before anything publishes, a stable version must have its `CHANGELOG.md`
section and pass the [Notes-Through check](#notes-through-check); either
failure stops the run. A dry run reports a failed Notes-Through check as a
warning.

After the publish, the job's last step runs
`mise run ledger_claim` ([`.config/mise/tasks/ledger_claim`](../.config/mise/tasks/ledger_claim)),
which posts `<pkg>@<version>` to the release ledger's `POST /claims` with an
OIDC id-token from the `publish` environment
([`www/release-ledger.lit-ui-router.dev`](../www/release-ledger.lit-ui-router.dev/README.md)).
On a dry run it mints the token and writes the claims the ledger checks to the
job summary, and posts nothing.
The step is `continue-on-error`: a failed claim leaves a warning annotation and
a job summary line, and the ledger's tag sweep records the release later.

The repository has GitHub immutable releases enabled: a published release's
assets and the tag it points at can never be edited or deleted, and npm
versions are equally permanent. A missing asset ships for good, and test or
canary publishes stay as evidence rather than cleanup. A stable release's
title and notes stay editable; its notes are corrected through its
`CHANGELOG.md` section ([Correcting published notes](#correcting-published-notes)).

### 5. Release signals (`release-signals.yml`)

**Triggers:** Pushes to `main`; dispatched by Publish to NPM after a publish; a daily schedule; manual dispatch

[Actions ▸ Release signals ▸ **Run workflow**](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml)

Non-gating per-package check runs on main's head — `published-diff (<pkg>)`
(does the pack surface differ from the published tarball on the dist-tag the
next publish would write?) and `peer-floor (<pkg>)` (is an adapter's published
peer floor stale?). The README badges read these check runs; `action_required`
renders orange, meaning a release or floor bump is owed — never a CI failure.
A floor bump raises the catalog the adapter's `lit-ui-router` peer names and
the matching `peerFloor*` pin in `pnpm-workspace.yaml`: `publishedPeerMobx`
and `peerFloorMobx` for mobx, `publishedPeerEffect` and `peerFloorEffect` for
effect, `publishedPeerSignals` and `peerFloorSignals` for signals, and
`publishedPeerSsr` and `peerFloorSsr` for ssr, which floors its
`ui-router-server` peer the same way. `lit-ui-router` itself,
`ui-router-registry` and `ui-router-server` floor their optional
`ui-router-runtime` peer through the same `publishedPeer` and `peerFloor`
entries, so raising them changes all three packages: each `ui-router-runtime`
minor needs a minor of each in the same round, and the `ui-router-server` minor
needs a `lit-ui-router-ssr` one behind it. `ui-router-server`'s
`test:published-runtime` runs its runtime specs on that `peerFloor` pin: it stays
on the old minor while the runtime's own bump is in flight, and moves to the new
one in the PR that narrows the peer, once that minor is on npm.

These run in the `release signals (npm)` job. A separate `release signals (cloudflare)`
job posts the `workers-builds (triggers)` and `worker-deploy (altitude-atlas)` check runs
([`www/DEPLOY.md`](../www/DEPLOY.md)), so a failure in one job never skips the other.

On the post-publish dispatch, Publish to NPM passes the new release as the
`release` input. npm's dist-tags lag a publish by minutes, and its tarball
downloads can lag the dist-tags, so `published-diff` first waits until a
dist-tag points at that version and at the workspace version of every other
package already on npm, and until a `HEAD` on each listed version's tarball
responds. It re-reads with the release ledger's policy, exponential and
jittered with a capped delay: reads come at most 30 seconds apart, for about
five minutes, unless npm rate-limits a read and names a longer wait. Each
post-publish run thus covers the whole batch of releases, and a bump whose
publish is still running or failed holds that run for the whole wait. Once
the wait runs out, the run fails naming each version npm lists but still
doesn't serve; otherwise it warns with each version npm still doesn't list
and compares against what npm lists. A push to `main` cancels a waiting run, and the push's own run does not
wait, so its verdict can be stale until the next run.

The cloudflare job also posts the `release-ledger` check run. It reads the
release ledger's `GET /ledger` with its OIDC id-token
([`www/release-ledger.lit-ui-router.dev`](../www/release-ledger.lit-ui-router.dev/README.md))
and compares every version against GitHub's tags and releases and npm. It only
reports: `action_required` when a source disagrees with the ledger or a step lags
past an hour, `neutral` when a source can't be read. A deprecation is a note in
the summary. On the post-publish dispatch, Publish to NPM passes the new release
as the `release` input, and the check also compares its `.tgz` asset with npm's
tarball.

The cloudflare job's last step posts the `changelog` check run, from the same
ledger read: each published package's `CHANGELOG.md` against the GitHub release
bodies the ledger stores for its stable releases, trailing whitespace aside.
It is `action_required` when a stored body has no section, a section's body
differs from its stored body, or a section has no published release, and
`neutral` when the ledger can't be read. A package's newest section, when its
version is above every release with a stored body, is a note instead: its
release PR has merged and the publish has not recorded the GitHub release yet.

`eslint-plugin-lit-ui-router` has no check run: its floor is a published eslint,
so `test:peer-floor` runs its rule suite on the `eslint-floor` alias in every PR.
An eslint floor bump raises `publishedPeer.eslint` and the `peerFloorEslintPlugin`
pin. The range's upper `||` leg is exercised by the plugin's own `eslint`
devDependency, which `floor-guard` requires to sit in it.

`floor-guard` proves a range leg by leg: the lowest by the `<dep>-floor` alias,
the top by the dev dependency, and each leg between by its own
`<dep>-<line>-floor` alias pinned to that leg's floor, such as
`ui-router-server-0.3-floor` for `^0.3.0`. Each leg alias needs its own
`typecheck:peer-floor` pass through a tsconfig that maps the dep onto it.
When a release moves a workspace dev dependency past a dependent's range, the
top leg falls back to its own `<dep>-<line>-floor` alias, and the guard notes
that the range needs widening. Adding that alias before the release keeps both
sides of the bump green. `linkWorkspacePackages: false` in `pnpm-workspace.yaml`
makes every alias resolve to the published package, even while the workspace
package sits at the alias's exact version; only `workspace:` specs link.
The alias's version must already be on npm.
The bump commit carries a lockfile re-resolved by
`pnpm install --lockfile-only --fix-lockfile` (a release-it `after:bump` hook
in `bumpArgs`, `tools/release/src/steps/release-it.core.ts`). `floor-guard`
fails on an alias the lockfile still links, and names that command.

A peer range on a 0.x workspace package covers the dep's current minor alone.
When the dep ships a new minor, the dependent narrows its range to that minor,
which ships as a minor of the dependent in the same release round, so the
`latest` of each package agrees. `floor-guard` still accepts the minor before,
and warns, without failing, on any leg older than that.

`published-diff` picks that tag from the workspace version by the same rule
release-it publishes under: a prerelease answers to its own channel tag,
everything else to `latest`. A channel the registry does not carry yet falls
back to `latest`, and the run names the missing tag.

### 6. Acceptance (`acceptance.yml`)

**Triggers:** Pull requests; pushes to `main`; manual dispatch against any ref; a daily schedule, for the links suite alone

[Actions ▸ Acceptance ▸ **Run workflow**](https://github.com/simshanith/lit-ui-router/actions/workflows/acceptance.yml)

Slower suites over the built site, on runners of their own outside
`build_and_test`. On a PR they are advisory, not required checks. Each suite is
one job and reports one check run on the commit, named `acceptance (<suite>)`:

- `acceptance (a11y)`: the axe pass (`mise run test_e2e a11y`), described in the
  [e2e README](../apps/sample-app-lit-e2e/README.md).
- `acceptance (bench)`: ui-router-server's tinybench timings on a short budget
  (`mise run bench_pulse`), reported as the job summary. It has no thresholds,
  so it goes red only when a bench crashes.
- `acceptance (links)`: lychee over the external URLs in the root and `docs/`
  Markdown, package READMEs and manifests, and the docs site's Markdown pages
  (`mise run check_links`, [`lychee.toml`](../lychee.toml)), with the broken ones
  listed per file in the job summary. `lit-ui-router.dev` URLs are left to the
  build's offline check. Only `main` saves lychee's cache, and its scheduled
  run requests every URL, so a run on any other event reads main's results and
  requests only the URLs missing from them: new links, and the ones that
  failed. A red run can be another server's timeout or rate limit.
- `acceptance (npm-diff)`: the patch the release-diffs worker stores against
  `npm diff`, byte for byte but for a final blank context line npm trims, for a few published version pairs (`mise run npm_diff_parity`).
  Both read the npm registry.

A red check is a real failure on that commit, unlike a release signal, but it
gates nothing: Tag & push needs only `build_and_test`. The README badges read
these check runs.

## Step-by-Step Release Process

### Choosing the increment

A change that breaks a program bumps the major in the release that carries it,
however small that release is. A planned major does not hold the number: if a
break lands first, it takes the next major and the planned work takes a later
one.

Three kinds of change ship in a minor:

- A break confined to surface the package documents as experimental, such as
  `lit-ui-router`'s runtime entries. Its release note starts with the
  surface's name, as in "experimental runtime entry: …", and gives the fix. A
  break that can reach a program importing nothing experimental is not
  confined.
- A narrowed peer range, which the notes still list under
  `⚠ BREAKING CHANGES` (see [Release notes](#release-notes)).
- Any break in a 0.x package.

When a break will sit on `main` unreleased for a while, the docs site can say so
on that package's pages: see `mainAhead` in
[www/DEPLOY.md](../www/DEPLOY.md).

### Standard Release

1. **Start the version bump:**
   - Preview the release notes first: in the package directory, on a clean
     working tree, `pnpm --silent changelog` runs the real release-it config,
     peer statement included (see [Release notes](#release-notes)). Add the
     version you mean to release to get the whole body, docs-site links
     included:
     `pnpm --silent changelog --plugins.@release-it/conventional-changelog.context.releaseVersion=<version>`
   - Go to Actions → "Bump version"
   - Click "Run workflow"
   - Select increment type (`patch`, `minor`, or `major`)
   - Tick `autoMerge` to have the release PR merge itself once its
     required checks pass; step 3 then needs no action
   - Run the workflow

2. **Review the release PR:**
   - Wait for CI to pass, including the
     [Notes-Through check](#notes-through-check)
   - Review version changes in `package.json`
   - Read the new section of the package's `CHANGELOG.md`; to change the
     notes, edit that section on the release branch

3. **Merge the release PR:**
   - Merge with squash commit
   - The merge runs main CI (including the main-only guards); a green run
     triggers tagging automatically
   - Release PRs for several packages can merge back to back. Each green main
     run tags every package at the version main carries, so a run evicted by
     a later push is tagged by the next green one (see
     [Tag workflow not running](#tag-workflow-not-running))

4. **Verify the release:**
   - Check Actions for tag-release workflow
   - Check Actions for publish-npm workflow
   - Verify on [npmjs.com/package/lit-ui-router](https://www.npmjs.com/package/lit-ui-router)
   - Check GitHub Releases page

5. **Refresh the frozen 1.x docs, once per release round:**
   - When the last package of the round has published, rebuild and redeploy
     the `/v1/` snapshot from that release's tag
     ([DEPLOY: Frozen 1.x docs](../www/DEPLOY.md#frozen-1x-docs-at-v1)).
     Nothing automates or checks this step

### Prerelease / Custom Version

To advance an existing prerelease line (`1.2.3-beta.0` → `1.2.3-beta.1`),
run "Bump version" with `increment`: `prerelease`.

To start a new line like `1.2.3-beta.0`:

1. Run "Bump version" workflow with:
   - `increment`: `other`
   - `other`: `1.2.3-beta.0` (your custom version)

2. Follow standard process from step 2

   The publish creates a dist-tag named after the prerelease identifier
   (`1.2.3-beta.0` → `beta`) automatically; `latest` is untouched.

3. Retire that dist-tag once the line ships — see [Dist-Tags](#dist-tags)

### First Publish (New Package)

A package cannot use OIDC trusted publishing until it exists on npm, and it
cannot be published by the workflow until trusted publishing is configured.
Break the cycle by hand, once, before adding the package to any workflow list:

1. **Seed the package manually** — from a scratch directory containing a
   **minimal hand-written `package.json`** (name and a throwaway prerelease
   version such as `0.0.1-alpha.0`, nothing else), run
   `npm publish --tag latest` with a real token.

   Publishing a stub rather than the real package is deliberate: a minimal
   manifest has no `workspace:` or `catalog:` specifiers, so none of the
   pack-time rewriting the pipeline relies on
   (`publishPath`, `check:pack`) has to be reproduced by hand. The seed only
   has to make the name exist. npm also records a `0.0.0-stage` version when
   it creates the name; like every npm version it is permanent, and it holds
   no dist-tag.

   **`--tag latest`, never a channel tag.** A package's first publish always
   takes `latest` regardless — npm requires that tag to exist — and npm 12
   refuses to publish a prerelease without an explicit `--tag`, so name the
   tag it would take anyway. `--tag alpha` cannot protect `latest`; it only
   points a _second_ tag at the seed, and that one strands as a fossil once the
   real release moves `latest` on. Both fossils this repo
   accumulated came from exactly that: `lit-ui-router-mobx` seeded at
   `0.1.0-rc.0` under `next` (superseded by `0.1.0` twenty minutes later, tag
   stranded for five weeks), and `ui-router-server` at `0.0.1-alpha.1` under
   `alpha`. Both have since been retired — every package now carries `latest`
   only, which is the steady state [Dist-Tags](#dist-tags) describes.

   The seed therefore holds `latest` until step 5 supersedes it. That is
   expected, and is why it should be a version nobody would want: short-lived
   and obviously prerelease.

   **When the first real release is itself a prerelease** (a package that opens
   at `1.0.0-rc.0`, say), step 5 does not supersede the seed: release-it
   publishes that version under its own channel tag, so the seed keeps `latest`
   until the first stable release. The channel tag is current for as long as
   that prerelease line lives, not a fossil. `published-diff` compares against
   that channel tag, so the signal is green against the live prerelease while
   `latest` still points at the stub. A maintainer who wants `latest` off the
   stub sooner can move it by hand with
   `npm dist-tag add <package>@<version> latest`.

2. **Configure the trusted publisher** on npmjs.com for the new package,
   pointing at `publish-npm.yml`. npm expires a trusted-publisher config that
   has not validated a publish within 48 hours of its creation, so configure
   it on release day; delete and re-add one that expired.

3. **Admit the tag** on the GitHub side: add `<package>@*` to the release
   tags ruleset and to the `publish` environment's deployment tag policies.
   Without the latter the tag run fails with "not allowed to deploy to
   publish due to environment protection rules"; fix the policy and rerun.

   ```bash
   gh api -X POST repos/simshanith/lit-ui-router/environments/publish/deployment-branch-policies \
     -f name='<package>@*' -f type=tag
   ```

4. **Add the package** to the `bump-version.yml`, `publish-gh.yml`, and
   `publish-npm.yml` package lists, and give it the release-it
   devDependencies and `.release-it.js` the other packages carry;
   `check:release-closure` in `tools/release` derives the publishable set
   from `packages/*` and fails on a package missing them. This lands last:
   `publish-gh.yml` tags the current version on the very next push to
   `main`.

   The manifest carries no `keywords` unless the package's ecosystem keys
   discovery on them, as eslint plugins do: `eslint-plugin-lit-ui-router`
   ships the `eslint` and `eslintplugin` pair.

5. **Cut the real release** through the standard process.

6. **Confirm the tag state** once the first stable release holds `latest`:

   ```bash
   npm view <package> dist-tags
   ```

   Expect `latest` only at that point. Anything else is a fossil from a `--tag`
   on the seed or from a prerelease bump; retire it — see
   [Dist-Tags](#dist-tags). Before the first stable release the live channel tag
   of an open prerelease line stays put.

### Dist-Tags

npm gives built-in meaning to exactly one tag: `latest`, the default install
target. `next`, `canary`, `alpha`, `beta` are conventions with no registry
semantics.

**Channel tags are created automatically — you never opt in.** Publishing any
prerelease version creates one, except on a package's very first publish, which
always takes `latest` regardless. release-it resolves the dist-tag from the
version itself (`lib/plugin/npm/npm.js`, `resolveTag`): a non-prerelease gets
`latest`, and a prerelease gets its own identifier — `1.8.0-canary.0` publishes
to `canary`, `0.2.0-beta.1` to `beta`. A prerelease with no identifier falls
back to any existing non-`latest` tag on the package, then to `next`.

Because the identifier becomes the tag, the channels this repo publishes under
are an allowlist — `alpha`, `beta`, `rc` (`PRERELEASE_CHANNELS` in
`tools/release/src/steps/release-prev-tag.core.ts`). A bump-version `other`
input and the `published-diff` check both reject anything else, so a typo fails
loudly instead of manufacturing a dist-tag.

Two consequences:

- Every prerelease line manufactures a tag that outlives it. Retiring the tag
  is a recurring step after each prerelease, not a one-off cleanup.
- A leftover tag can silently capture a later identifier-less prerelease
  through that fallback, republishing a channel nobody meant to revive.

**Policy: `latest` only in the steady state.** A channel tag exists solely
while a prerelease on that channel is live. Retiring it is the closing step of
the prerelease, not an optional cleanup.

**A channel tag must never resolve older than `latest`.** `npm i pkg@next`
pointing at an older version than `npm i pkg` is a silent downgrade for anyone
who opts into the channel. Prerelease versions don't match caret ranges, so a
stale tag can't leak into ordinary installs — the blast radius is limited to
people who explicitly ask for it, which is exactly the audience it misleads.

Retire a tag with:

```bash
npm dist-tag rm <package> <tag>
```

This does **not** unpublish. The version stays installable by exact version and
the tag can be re-added later. Note that dist-tag changes are not covered by
OIDC trusted publishing — they need a local npm token with write access, so
this is a manual maintainer step rather than something CI does.

Check the current state of every package with:

```bash
npm view <package> dist-tags
```

### Release-Machinery Changes

A PR that touches release machinery (release-it config, the bump, tag or
publish workflows, pack and publish paths) can change no shipped code and
still only be verifiable by a release. The maintainer verifies it in order:
merge it to `main`, dispatch the affected workflow with `dryRun` on `main`,
then let the next owed release exercise it for real. Dispatching from the PR
branch verifies a tip that will never ship, so it is not part of the
procedure. Merging such PRs ahead of an already-owed release makes that
release their end-to-end check.

A PR that changes where the bump writes release notes or where the publish
reads them must not merge while a release PR is open: that release PR was
bumped by the old drivers, so its notes are not where the new publish reads
them. Merge or close open release PRs first, or re-run their bump after the
change lands.

#### Testing the release install

The release workflows install with `mise run setup --release`: the workspace
root plus the packages selected by `release_closure` in
[`.config/mise/config.toml`](../.config/mise/config.toml). PR jobs don't use
that install, so a change that breaks it passes on the PR and fails on `main`.
These changes can break it:

- moving or removing a dependency in the root `package.json`: a script in a
  package without its own `node_modules` resolves through the root's
- moving a module between `tools/` packages, which changes what their
  importers have to declare
- adding a mise task to a release workflow from a package outside the closure

`check:release-closure` runs in the PR lane's `lint`. It fails when a job that
runs `setup --release` has a `mise run //<dir>:<task>` step whose package is
outside the closure, or when a selected package declares a workspace dependency
that is. It doesn't read imports, so it misses one the package never declares,
and it doesn't follow a root mise task into the tasks that one calls.

To cover those, commit the change and run the job's tasks on the same install.
Use a fresh worktree: packages linked by an earlier full install hide the
failure. Put it on a throwaway branch: a bump dry run fails on a detached `HEAD`,
where release-it finds no branch to check the push with.

```bash
git worktree add -b release-install-test ../release-install HEAD
cd ../release-install
mise trust
mise run setup --release
mise run //tools/turbo-summary:mark_session # the job's task, with its step's env
```

Take the task and its `env:` from the workflow step. The bump, tag, tag push and
publish tasks create commits, tags and releases, so pass them `--dry-run`, and set
`CI=true` to skip release-it's prompts. A bump dry run prints its `after:bump` hook
without running it, so the dependent floor gate stays untested. The scripts
that post the npm job's check runs take `--dry-run` when run directly:

```bash
CI=true mise run //tools/release:bump --package <package> --increment minor --pr-base main --dry-run
mise exec -- node tools/release/src/checks/peer-floor-check-runs.ts --dry-run
```

## Milestones

A milestone gates one package's release train and is named for it:
`<package>@<minor>` (`lit-ui-router@1.17`, `ui-router-server@0.3`), never a
bare version, since the packages version independently. Continuously deployed
surfaces such as `www/` get no milestone.

The description says what kind of release the train is, not which issues are
on it: a new minor copies the previous minor's wording with the version
changed. Per-issue detail belongs on the issue.

A minor's milestone closes with its x.0 train; no milestone tracks patches. A
`fix:` that ships as a patch of the current minor files under the next minor's
milestone, and the release, not the milestone, decides patch or minor.

Work that can only happen after publish still rides the train's milestone.
`examples/*` pin the published `lit-ui-router` range rather than
`workspace:*`, so bumping them to the new version is the train's last item
and the milestone closes only after that PR merges; `apps/sample-app-*` use
`workspace:*` and are not release-gated. List the pinned examples with
`grep -rln '"lit-ui-router"' examples --include=package.json`, then
regenerate each lock with `npm install --prefix examples/<name>`.
`mise run setup` only verifies afterwards: its examples `postinstall` runs `npm ci`,
which refuses a manifest that disagrees with its lock.

## Troubleshooting

### Build failing on PR

- Check Vitest and Playwright test output
- Ensure all dependencies are properly installed
- Verify TypeScript compilation passes

### Tag workflow not running

- Verify the PR was merged (not closed)
- Check that the main Build and Test run is green — tagging only fires after
  green main CI; `workflow_dispatch` on Tag & push is the escape hatch
- Check whether the run was **cancelled with zero jobs**. Main pushes share one
  concurrency group holding at most one running plus one pending run, so a
  third merge in quick succession evicts the queued one
  (`Canceling since a higher priority waiting request ... exists`). `tag_push`
  needs `build_and_test`, so an evicted run skips tagging with nothing marked
  red. Self-heals on the next green main run, since tagging uses
  `--no-increment` and tags whatever version main currently carries; force it
  sooner with `workflow_dispatch` on Tag & push
- Check that `GH_PERSONAL_ACCESS_TOKEN` has correct permissions
- Ensure the `tag-release` environment is configured

### NPM publish failing

- Verify OIDC trusted publishing is configured on npmjs.com
- Check that the `publish` environment exists
- Ensure tag format matches `lit-ui-router@*`
- `has no <version> section`: the tagged commit's `CHANGELOG.md` lacks the
  version. The bump writes it; the publish never regenerates it.
- A failed [Notes-Through check](#notes-through-check): a commit the notes
  would list reached `main` after the notes were rendered and before the
  release commit, and the release PR's check last ran before it landed. The
  version is tagged and unpublished; the maintainer decides how to recover.
  `no <version> section with a notes-through marker`: the marker line under
  the version's heading was removed or edited. Restore it from the release
  commit.

### Fork PRs not running CI

This is intentional. Fork PRs don't have access to repository secrets for security. Maintainers should:

1. Review the fork PR code
2. Pull the fork branch locally
3. Push to a first-party branch to run CI

## Release Configuration

Release behavior is configured once, in `@tools/release-config`
(`tools/release-config/src/release-it.ts`):

```js
export default {
  git: {
    tagName: '${npm.name}@${version}',
  },
  github: {
    releaseName: 'Release ${npm.name}@${version}',
  },
};
```

Each publishable package carries a one-line `.release-it.js` re-exporting it, so
release-it's cwd-based config lookup still resolves when the pipeline (or you)
runs it inside a package directory:

```js
export { default } from '@tools/release-config';
```

The config defaults most options to `false` so workflows can enable them explicitly via CLI flags.

A package's range is the commits that touched its directory, plus commits to
`pnpm-workspace.yaml` that changed a catalog entry its `dependencies`,
`peerDependencies` or `optionalDependencies` resolve through `catalog:` in the
manifest at that commit (`tools/release-config/src/catalog-commits.ts`).

The changelog lists its commit types explicitly, with the `conventionalcommits`
preset's section names. A package range made only of unlisted types opens
with the no-commits line described under [Release notes](#release-notes); a
range mixing listed and unlisted types silently omits the unlisted commits.
Preview with `pnpm --silent changelog` before a bump.

It is code rather than JSON because `conventional-changelog-writer` 9 takes
template partials as functions.

### Release notes

A stable release's notes live in its package's `CHANGELOG.md`, one
`## <version> (<YYYY-MM-DD>)` section per release
([file contract](../tools/changelog/README.md#file-contract)). The bump
renders them and writes the section, dated the bump day in UTC, from
release-it's `after:bump` hook, so it lands in the release commit (`bumpArgs`
in `tools/release/src/steps/release-it.core.ts`). The section opens with a
`<!-- notes-through: <sha> -->` marker naming the commit the release branch
was cut from, where the notes were rendered; the release commit and PR body
name the section. The marker rides in the file rather than the commit message
because a squash merge from some clients drops the commit body. The publish
passes `--github.releaseNotes` a command that prints the section without its
marker (`tools/changelog/src/extract.ts`), so the GitHub release body is the
section as merged. To change the notes, edit the section on the release branch
before merging, leaving the marker line in place.

#### Correcting published notes

A published stable release's notes are corrected file first, never on GitHub:

1. Open a PR that edits the release's section in `packages/<pkg>/CHANGELOG.md`.
   Once it merges, the `changelog` check run on `main`
   ([Release signals](#5-release-signals-release-signalsyml)) reports the
   section as differing from the published notes.
2. A maintainer runs Actions ▸ Release notes re-sync ▸ **Run workflow**
   ([`release-notes-resync.yml`](../.github/workflows/release-notes-resync.yml))
   with the package and version, as a dry run
   first. Its job summary lists each release whose GitHub body differs from
   its section, with a unified diff; unticking `dry_run` makes the edits,
   from `main` only.

The re-sync (`mise run //tools/release:notes_resync`,
`tools/release/src/steps/release-notes-resync.ts`) writes only with
`gh release edit <tag> --notes-file`, and only for an existing, non-draft,
stable release whose section exists. It passes `--latest` as the release
stands, since the update API's `make_latest` defaults to true, checks the
Latest marker after each edit, and stops after putting it back if it moved.
It sends no title, draft, prerelease or asset change.

Until the ledger's next daily tag sweep re-reads the edited releases, the
`release-ledger` check reports their notes as edited on GitHub and the
`changelog` check still compares against the old bodies; both clear once the
ledger records the new body. A manual claim through the ledger's `enqueue`
script ([`www/release-ledger.lit-ui-router.dev`](../www/release-ledger.lit-ui-router.dev/README.md#backfill--manual-claims))
records it sooner.

A prerelease has no section: its release commit carries the notes, and its
GitHub release body is the notes the publish renders from the same pinned
range.

The writer's `finalizeContext` and `footerPartial`
(`tools/release-config/src/notes.ts`) shape the notes:

- A `BREAKING CHANGE:` note ends at the first `* type(scope): …` line, so a
  squash body's sub-commit list stays out of the breaking block.
- A revert and the commit it reverts leave the main sections when both fall in
  the range. A revert names its target with a `Reverts: #N` trailer
  ([commit conventions](CONTRIBUTING.md#commit-conventions)), GitHub's
  `Reverts owner/repo#N` line, or git's `This reverts commit <sha>.`
  (`reverts.ts`). A revert of a revert restores the original.
- A commit whose scope names another workspace member (`scopes.ts`; short
  scopes such as `ssr` map through `SCOPE_ALIASES`) stays in the main sections
  only when it changed what this package ships: `src/` or `bin/` outside
  specs, a packed manifest field, or a catalog entry the package's shipped
  fields consume. Its breaking notes are dropped either way, since they
  describe the other package. Unscoped commits and scopes naming no member
  (`deps`) behave like the package's own.
- Commits that left the main sections close the notes in a collapsed
  `Also touched this package (N)` list, each revert pair annotated. When
  nothing else remains, the body opens with `No changes to this package's
  published code.`
- A range with no commits to list (none left after the path and type
  filters, as when only built output drifted, or only types the notes leave
  out) opens with `No commits to list for this package in this release.` The notes never
  render empty, since release-it would fall back to an unfiltered repo-wide
  `git log`. The generator can't tell why the release is owed, and a hidden
  type such as a `chore(deps)` bump can still change what ships, so name the
  cause on the release branch from the published diff.
- Peer changes come from the manifests (`peer-changes.ts`): the previous
  release tag's manifest and the manifest about to publish, each with its
  `catalog:` specs resolved through that revision's catalogs. A narrowed
  range, a new required peer, or an optional peer made required goes under
  `⚠ BREAKING CHANGES`; widened, removed, newly optional and non-semver
  changes go under `Peer Dependencies`. A statement a kept breaking note
  already makes (it names the peer and the new range) is left out.
- An `@name` (a JSDoc tag, npm scope or decorator) renders as code, never as a
  user link or a GitHub mention; only `#<digits>` references are linked. A `<`
  in commit text is escaped, so a placeholder such as `<name>` is not dropped
  as an HTML tag.
- The body ends with links to the release's page on lit-ui-router.dev and,
  after a package's first release in the lane, to the diff from the previous
  version (`/releases/<pkg>/<version>/`, `/releases/<pkg>/diff/<from>...<to>/`).

The drivers pass `context.releaseVersion` and `context.previousVersion` (the
previous tag in the lane, empty on a first release) through the
`changelogArgs` and `publishArgs` argv in `@tools/release`. Without
`previousVersion`, the notes compare against the package's latest stable tag,
as the drivers do for a stable release; a prerelease preview passes
`--plugins.@release-it/conventional-changelog.context.previousVersion=<version>`
too. Without `releaseVersion`, the links are left out.

#### Notes-Through check

A commit that lands on `main` after the bump rendered the notes and before
the release PR merges would ship in the tarball without appearing in any
notes. `tools/release/src/checks/check-notes-through.ts` reads the sha from
the version's section marker at the commit being checked and fails when
`<sha>..<tip>` holds a commit the notes would list: one in the
notes' path (`gitRawCommitsOpts.path`), of a listed type, breaking, a git
revert or carrying a `release-as:` line, and not skipped as an unconsumed
catalog change. Scopes are not consulted, since the notes list a foreign-scope
commit too, in `Also touched this package`. A test, chore or CI commit that is
none of those never trips it, and since `CHANGELOG.md` is outside the notes'
path, hand edits to the section never do either. The commit that wrote the
marker line, found by `git log -S`, is left out of the range, so a release
commit with a listed header (a squash title, say) does not trip it. It runs
twice:

- On release PRs (the `release` label), as the last step of
  `build_and_test / run`, against the base branch's tip
  (`mise run //tools/release:check_notes_through`).
- In the publish driver, against the tagged commit, before anything is
  published.

A section bumped before the marker existed has none; the check then falls
back to the newest commit that changed `CHANGELOG.md` and carries a
`Notes-Through: <sha>` trailer, the form those bumps wrote into the release
commit. A stable section with neither fails it. On a release PR, the
remedy is to close the PR, delete its branch and run the bump again, which
renders the notes through the new tip; carry over any hand edits to the
section.
