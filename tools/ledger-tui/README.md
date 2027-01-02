# @tools/ledger-tui

The release ledger in a terminal: every package, one package's releases, one
release. Effect UI's OpenTUI renderer draws it, and `ui-router-effect` routes it
on a headless `ui-router-runtime` with its memory location. It is the terminal
half of [#3342](https://github.com/simshanith/lit-ui-router/issues/3342), which
looks at UI-Router beyond the browser. No workflow runs it.

```bash
mise exec -- ./tools/ledger-tui/src/main.ts
mise exec -- ./tools/ledger-tui/src/main.ts /ui-router-effect/0.7.1
```

Enter or → opens the selected row, Esc, Backspace or ← goes up, `q` quits.

- **Node prints an `ExperimentalWarning` about FFI to stderr.** OpenTUI's native
  library loads through `node:ffi`, which the repo's Node offers without a flag.
  The warning comes before the app takes over the screen and is still there
  after it quits. It stays visible: hiding it would hide every other warning of
  its kind.
- **The data is a recording.** `src/ledger.fixture.json` holds a few versions of
  four packages, rebuilt on 2027-01-01 from the public
  `lit-ui-router.dev/releases/<pkg>/<version>/` JSON and decoded with
  `LedgerSnapshotSchema`. Those documents carry no release notes, so `gh_body`
  is `null`, and each dist-tag's `updated_at` is its version's publish time. The
  live `GET /ledger` takes a GitHub Actions OIDC token.
- **Two kinds of test.** `src/app.test.ts` drives keys against an element tree,
  for the route, focus and cursor. `src/frames.test.ts` compares whole frames the
  native library draws into memory, so an `@opentui/core` bump that changes how a
  list or border looks fails there.
- **Two pins to keep up.** `@effect/ui-opentui` is pinned to the release whose
  `effect` peer the catalog installs; move the two together. `@opentui/core` is
  0.x, so any minor can break, and it pins `diff` exactly, which is why
  `check:single-version` allows two versions of `diff`.
