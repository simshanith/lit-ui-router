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
- **The data is public and live, read with no token.** The package names are the
  workspace's published packages. Their versions, dates and `latest` come from
  the npm registry. One version's page comes from
  `lit-ui-router.dev/releases/<pkg>/<version>/`, which answers
  `Accept: application/json` with what the ledger recorded; the index and the
  package pages serve HTML only ([www/DEPLOY.md](../../www/DEPLOY.md)). The full
  list, `GET /ledger`, takes a GitHub Actions OIDC token, so the app never calls
  it.
- **It contacts two hosts and no other**: `registry.npmjs.org` and
  `lit-ui-router.dev`, the constants at the top of `src/sources.ts`. Every request
  is an HTTPS GET built there from one of them and encoded path segments, so a
  name or version from an answer stays inside its segment. No redirect is
  followed, not even on the same host: it fails, naming the host it pointed at.
- **npm decides what is listed.** A version the ledger has and npm lacks, such as
  one tagged whose publish failed, is not in the list; its page still opens from
  the command line. A version npm has and the ledger lacks is listed, and opening
  it says there is no ledger row: placeholders from before a package's first
  release, and a release still being recorded.
- **Each document is read once a run.** Restart to see a new release. A failed
  read names the host and the reason on the bottom line, and is tried again when
  you next open the page.
- **There is no `--json`.** Output for scripts belongs to the command-line tool
  planned in [#1431](https://github.com/simshanith/lit-ui-router/issues/1431).
- **The tests never reach the network.** `src/fixture-http.ts` answers the HTTP
  client from `src/ledger.fixture.json`, a few versions of four packages recorded
  on 2027-01-01, through the site's own version-document mapper.
- **Two kinds of screen test.** `src/app.test.ts` drives keys against an element tree,
  for the route, focus and cursor. `src/frames.test.ts` compares whole frames the
  native library draws into memory, so an `@opentui/core` bump that changes how a
  list or border looks fails there.
- **Two pins to keep up.** `@effect/ui-opentui` is pinned to the release whose
  `effect` peer the catalog installs; move the two together. `@opentui/core` is
  0.x, so any minor can break, and it pins `diff` exactly, which is why
  `check:single-version` allows two versions of `diff`.
