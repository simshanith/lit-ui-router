---
name: release-follow
description: Follow a release from its merged release PR to published and reconciled. Use when asked to watch, verify or report on a release, or before merging to main while one is publishing.
---

# Follow a release

The finished condition lives in
[docs/RELEASE.md](../../../docs/RELEASE.md#following-a-release), under the
[Release signals](../../../docs/RELEASE.md#5-release-signals-release-signalsyml)
workflow it depends on. This skill adds only what an unattended run needs.

1. A tag or a green `Publish to NPM` run is not the finish. Follow the chain to
   its last link: main's `Build and Test` tags, the tag publishes, and the
   publish dispatches `Release signals`.
2. Read each link once with `gh run list --workflow <file>`: `build-test.yml`
   with `--branch main`, `publish-npm.yml` (its branch column is the tag), then
   `release-signals.yml` with `--event workflow_dispatch`. The signals run
   doesn't name its release; match it by its start, just after the publish
   step ends.
3. To wait, use `gh run watch <run-id> --exit-status` on the run in progress.
   Never loop over the npm registry or `git ls-remote`: the signals run waits
   for npm with its own backoff.
4. Don't push or merge to `main` until that run completes; a push cancels it.
   The other release PRs of the same round are the exception, since the last
   publish's run covers the batch.
5. Read the verdicts on main's head with the command below.
   `published-diff (<pkg>)` must name the new version in its title. A green
   `release-ledger` alone proves little: it lists a step missing for under an
   hour as a note. No check runs yet means a newer push's run is still going.
6. If the signals run was cancelled, look for a newer run and read the verdicts
   again. If they still name the old version, report what refreshes them (the
   doc lists it) and stop. Don't dispatch or rerun a release workflow, and
   don't push to trigger one:
   [AGENTS.md: Maintainer-owned actions](../../../AGENTS.md#maintainer-owned-actions).
7. `action_required` is never a CI failure. On `published-diff` it means a
   release is owed, on `peer-floor` a floor bump, on `release-ledger` or
   `changelog` a disagreement to explain. `neutral` means the check couldn't
   read a source. A red signals run is a real failure; read its log.

```sh
gh api --paginate 'repos/simshanith/lit-ui-router/commits/main/check-runs?per_page=100' \
  --jq '.check_runs[] | select(.name | test("^(published-diff|peer-floor|release-ledger|changelog)")) | [.name, .conclusion, .output.title] | @tsv'
```

Report each package's version, the publish and signals run URLs with their
conclusions, the check states with their titles, and anything still owed.
