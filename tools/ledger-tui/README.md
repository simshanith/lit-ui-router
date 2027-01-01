# @tools/ledger-tui

A spike for
[#3342](https://github.com/simshanith/lit-ui-router/issues/3342): the release
ledger in a terminal, drawn by Effect UI's OpenTUI renderer and routed by
`ui-router-effect` on a headless `ui-router-runtime` with its memory location.

```bash
mise exec node@26 -- ./tools/ledger-tui/src/main.ts
mise exec node@26 -- ./tools/ledger-tui/src/main.ts /ui-router-effect/0.7.1
```

Enter or → opens the selected row, Esc, Backspace or ← goes up, `q` quits.

- **It needs Node 26.4 or later**, for `node:ffi`; the repo's own Node is older.
  The tests draw to an element tree without the native library, so they run on
  the repo's Node. They check text, not the terminal's layout.
- **The data is a recording.** `src/ledger.fixture.json` holds a few versions of
  four packages, rebuilt on 2027-01-01 from the public
  `lit-ui-router.dev/releases/<pkg>/<version>/` JSON and decoded with
  `LedgerSnapshotSchema`. Those documents carry no release notes, so `gh_body`
  is `null`, and each dist-tag's `updated_at` is its version's publish time. The
  live `GET /ledger` takes a GitHub Actions OIDC token.
- `@effect/ui-opentui` is pinned to the release whose `effect` peer the catalog
  installs; move the two together.
