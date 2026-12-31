# www/atlas.lit-ui-router.dev/app — The Altitude Atlas, routed

The drawing set in `www/atlas.lit-ui-router.dev/` as one `lit-ui-router` single-page app. Shaped like the repo's
tutorial examples (`examples/helloworld`, `examples/hellosolarsystem-mobx`): plain `npm`, its own
`package-lock.json`, and every dependency taken from the **published** registry — no workspace links.

```bash
npm install
npm run dev            # vite, with ui-router-server answering real 302s / 404s
npm run build          # vite build, which runs prerender.ts after the client build
npm run build:artifact # vite build --mode artifact + node artifact.ts
npm run preview
npm run typecheck
npm run typecheck:tsrs # the same program on tsrs
npm run lint           # oxlint, then eslint
```

`typecheck:tsrs` is a trial of [`tsrs`](https://npmx.dev/package/tsrs), the Rust port of the
TypeScript 7 compiler, pinned to an exact prerelease. It checks the same `tsconfig.json` as
`tsc --noEmit`, and the ship `app` step runs both, so a diagnostic one reports and the other does not
stops the run.

Lint is the split `eslint-plugin-lit-ui-router`'s README recommends for running both linters:
`.oxlintrc.json` loads the published plugin as an oxlint JS plugin and owns its six rules, and
`eslint.config.js` runs `eslint-plugin-lit-a11y`'s recommended set with `lit-a11y/anchor-is-valid`
turned off by hand, behind `eslint-plugin-oxlint`'s de-duplication of the native rules. The ESLint
parser is `@typescript-eslint/parser`, so `typescript` is the `@typescript/typescript6` alias: the
parser calls the TypeScript 6 API, and `tsc --noEmit` runs on the same install.

The content is generated, never transcribed. `node generator/build.mjs .` from `www/atlas.lit-ui-router.dev/` — the
seam is `generator/emit-app.mjs` — writes `public/sheets/<id>.html` (one chrome-less fragment per
plate), `public/sheets/atlas.css`, `src/generated/city-init.js`, `src/generated/bricks-init.js`,
`public/models/bricks.glb`, `city.glb`, `city-tests.glb` and `plant.glb` (sheet 2's seated model and
sheet 7's city: its source, its tests, and at work, as glTF binaries), `public/models/slices/<slug>.glb` with
`public/sheets/slice-<slug>.html` and `src/generated/slice-init.js` (the city cut to one family of
published packages a page), and `public/manifest.json`: one row
per plate (title, rev, ALTITUDE wording, FIT VERDICT line, census plates read, cross-sheet
references), an `issueLog` array, and a `cover` object carrying the gallery's stat bar, survey,
prose column, and colophon as rendered HTML. The rows sit in three lists: `sheets`, the `appendix`
(the plates about the atlas itself, ids letter-first), and the `extras`, one per plate in the round.
A fourth list, `slices`, carries the slices: the rail and the index seat them after the city's plates
in the round (`ascent()`), and they walk their own order (`sliceWalk()`); the sheet count, the
sheets' ← / → walk and the issue log never read it.

## The routes

[`src/routes.ts`](./src/routes.ts) is the one route table: every state, its url, and its params.
[`src/router.ts`](./src/router.ts) gives each its view and resolves. The plates in the round,
`atlas.city`, `atlas.plant`, `atlas.bricks`, and `atlas.builds`, resolve a `viewer` beside the
fragment.

A sheet's address is its name: its title without the leading THE, lowercased and hyphenated, so sheet
3A is `/sheet/handoff-works/`. `slugOfTitle()` in `src/routes.ts` is the one rule, and the generator
writes each `slug` into the manifest. The number stays the sheet's identity in the drawing set: the
rail, the titles, and the cross-references read it, and `/plate/<num>/` and the fragments are filed
under it. Every number answers with a 302 to the name, its query kept: `/sheet/3A/`, `/sheet/3a/`,
and the alias `/sheet/14i/`; `/office` redirects to `/sheet/survey-office/`. `sheetSpellings()` lists
them for the client's guard, the mount, and `_redirects` alike. The build stops on a slug two sheets
share, on one that reads as a number, and on one that differs from the checked-in manifest's with no
row in `RETIRED_SLUGS`, which keeps a retitled sheet's old address answering.

`atlas.log` is the set's issue record — every REV across every plate, latest first — read from the
manifest. The megacanvas is not a state: the prerender writes `/megacanvas` and `/megacanvas/` → `/`
301 into `_redirects`.

The manifest's **`appendix`** array is the third list, beside `sheets` and `extras`: a plate whose
subject is the atlas itself, at no altitude. Its id is letter-FIRST, which is what marks it, and it is deliberately out of `sheets`, so
the rail's ascent block, the ← / → walk and the gallery's main card grid never pick it up; it rides
its own `APPENDIX` section and card grid. `mountsFor()` is fed BOTH lists, so `/sheet/sprite-study/`
is in the server's `/sheet/{slug:…}` alternation and `/sheet/a1` 302s to it exactly as `/sheet/2a` does
to its own. `allSheets()`, `findSheet()` and `isAppendix()` in `src/manifest.ts` own it.

`atlas.city` is sheet 7's city in the round and, with `atlas.plant`, its working twin (the same city
with every mass crowned by a working plant): a `<model-viewer>` loading `public/models/city.glb` or
`plant.glb` (`/city?city=tests`, the plate's SOURCE ⇄ TESTS switch, loads `city-tests.glb` in its place), with a `test-light` material variant for sheet 7A's lane, one clip (`rise`), four corner
buttons and a numbered pin per member. Both load `@google/model-viewer` on entry (see
**Dependencies on demand**). Neither is a sheet: no sheet number, in the manifest's `extras` rather than
its `sheets`, and so invisible to the ascent order, the ← / → walk and the server's narrowed
`/sheet/{slug:…}` — a rail entry and a cover card, nothing more.

`atlas.slice` is a slice of that city, `/slice/<slug>/`: one family of published packages, its
packages opened into a room per file, the packages they build on and the tools their tasks run
standing by as plain masses. `<atlas-slice>` extends the city's element and calls
`src/generated/slice-init.js`; its `focus` is a member's number or a room's `<number>.<path>`. A slice
has a rail entry (`7·S1` to `7·S7`, after the working city in the round) and a card on the index at the
same seat, and no sheet number. Its page walks PREV and NEXT through the family order, picks any slice
from the row under the bar, and links to the city, the working city and sheet 7. The city's and the
plant's panels link down to it, sheet 7's and sheet 2G's schedules link each published package to it,
and its own panels link back; each of those is an `a.xref` with `data-slice` or `data-round`, routed by
the same delegated click as a sheet reference (`src/fragment.ts`). `mountsFor()` takes the manifest's `slices` as its third argument and
narrows `/slice/{slug:…}` to the slugs that were cut, so another slug answers 404, as the client's
`onBefore` guard has it. `atlas.package`, `/package/<name>/`, is never entered: the server answers a
published package's name with a redirect into its family's slice focused on it, and the client's
guard does the same.

`atlas.bricks` is the third `extras` row, seated after 2B in the rail and the index: sheet 2's finished model in the
round, a `<model-viewer>` loading `public/models/bricks.glb`, with the sheet's exploded view as its
one clip (`assemble`), three corner buttons and a numbered badge per brick. `<atlas-bricks>`
extends `<atlas-city>` and keeps its pin seam and teardown; only the generated module it calls
differs.

`atlas.specimen` is a **bench, not a plate**: a type specimen that draws ONE mock sheet from the
set's own chrome and swaps every role token (`--display`, `--title`, `--rail-title`, `--data`,
`--prose`, `--hand`, `--code`) on its root by inline style, so six candidate pairings plus eight
independent knobs can be judged on real copy in both themes. It opens on `5 · THE ATLAS SET`, the
pairing the set ships; the other five are the record of what it was chosen against. It carries no
sheet number, is not in the manifest, and rides at the bottom of the rail as `S0·T`. It is the
second state to load something on entry: `src/specimen.ts` is a `resolve`, and its FIRST KNOB TOUCH
injects a Google Fonts `<link>` for the CANDIDATE stand-ins, on demand and on no other page.

**One font host per page.** `atlas.css` declares `--display` / `--title` / `--data` / `--prose` /
`--code` / `--hand` with the Adobe family first and the Google stand-in second (the PLATES keep
`--mono`, whose advance every SVG label is hand-placed against), and `index.html` carries the
Google links. On the site,
`generator/stage-site.mjs` injects the typekit `<link>` into **every staged page, the bare plates included**,
when `VITE_ADOBE_FONTS_KIT` is set — it sits beside the GA id in the gitignored
`.config/mise/cloudflare.local.env` — **and strips the Google links**, so a staged page never
references `fonts.googleapis.com` or `fonts.gstatic.com`. Unset, the stage logs
`Adobe Fonts kit: none` and the stand-ins draw everywhere. The artifact build never passes through
the stager and keeps the Google links: its host allows that origin and no other. The specimen's
LOADED FACES readout reports which family actually rendered (ADOBE / STAND-IN / SYSTEM), and its
GLYPH SIZE readout measures the data face against the mono it replaces.

**The article, and the wordmark.** Almost every title in the set begins with THE. On a sheet
title and on a cover card it is drawn as `sup.art` (in `sheets/atlas.css`, from
`generator/chrome.mjs`): the word kept, set as a lowercase superior in the data face at 0.6em, soft
ink — no kit glyph, so the site and the artifact draw it identically. The plates'
title block is the one exception: its SHEET TITLE field uses `.art-inline` instead, the same word at
the value's own size on its own baseline, because a ledger field is read as a value, not a headline.

The atlas's own name has ONE form: plain uppercase `THE ALTITUDE ATLAS` in the display face, nothing
set apart. The rail head and the cover title carry it as text. The ledger sites — every sheet-head
PROJECT line (`THE ALTITUDE ATLAS — DRAWING SET` / `— INTERACTIVE PLATE`) and the title block's
PROJECT value — draw the same name wrapped in `.project-mark`, at a measured 1.06em so its cap sits
on the ledger line's; only the size differs by site. The mark needs no kit glyph beyond the display
face, so it draws alike on the site and the artifact. (An HWT Catchwords glyph, and
then a superior `the`, were both tried for the ledger article and dropped.) `titles.ts`, `<title>`
and every aria name keep the same plain `THE ALTITUDE ATLAS`.

## Where it lives

The app owns the site root of atlas.lit-ui-router.dev: `/`, `/sheet/measured-city`, `/city`, `/bricks`, `/specimen`,
`/log`, `/about`, `/office`. `/plate/<num>` serves each sheet as one plate in a bare document with no
client bundle: a top-level `plate` state in the same route table, which `prerender.ts` answers with the
sheet's fragment and the client knows only as the crumb's STANDALONE PLATE link. `src/routes.ts` holds
the ONE base constant (`MOUNT`, `BASE`, and the
`href` table the views and the prerender share). The mount table is keyed by it and
`createServerRouter({ base, mounts })` declares it, so the plugin sets vite's `base` from the router
and the prerender writes it onto every `_redirects` line; `<base href>` (via `%BASE_URL%`) and
the generator's fragment links derive from the same constant.
`generator/stage-site.mjs` assembles `dist/`: this app at the root and one merged `_redirects` (the
prerender's lines, each retired standalone url → its bare plate, and `/app/*` → `/:splat`). It also writes `sitemap.xml` from the pages' own canonical links, a
`robots.txt` that names it, and a `_headers` that caches the content-hashed `/assets/*` as immutable.

## Spans

The router reports each transition as an OpenTelemetry span, with a child span per phase and per
resolve, through [`ui-router-otel`](https://npmx.dev/package/ui-router-otel). Two things ask for
them, and a page with neither loads nothing; the artifact build never does.

- **The DEVTOOLS switch** in PREFS (`src/prefs.ts`; `?feature-enable-devtools=true` forces it)
  loads [`ui-router-devtools`](https://npmx.dev/package/ui-router-devtools) and its `lit-ui-router`
  view locator as one chunk and `src/telemetry-spans.ts` as another, which holds the plugin and a
  tracer provider whose `DevtoolsSpanProcessor` feeds the panel's Timeline. Stored on, both attach
  before the boot, so the panel holds the first transition.
- **An OTLP/HTTP receiver** named in `globalThis.__OTLP_TRACES__` (`{ endpoint, headers? }`),
  which `src/telemetry.ts` reads before the boot: `src/telemetry-otlp.ts` adds a batching exporter
  to the same provider, and the spans carry `service.name` `altitude-atlas`.

`generator/stage-site.mjs` writes that global onto every staged page from
`VITE_OTLP_TRACES_ENDPOINT` and `VITE_OTLP_TRACES_HEADERS` (`name=value` pairs joined by commas),
so the receiver's header is readable in the page source: give it an ingest-only key. A span
carries the `slug`, `num`, `focus` and `build` params, and an error message only while no receiver is
named.

## Base vs experimental

The app is deliberately two layers, and they do not mix.

**Base — `src/*.ts`.** Exemplary, boring `lit-ui-router` on its `runtime` entry, over a
`ui-router-runtime` router: a route table (`routes.ts`) projected as
data and shared with the server, states with `component` and `resolve` (`router.ts`), an abstract
`atlas` shell whose view renders the nav rail and a nested `<ui-view>` (`views.ts`), the
attribute-part link forms — `srefHref` in the `href`, `srefActiveClass` in the `class`,
`srefAriaCurrent` in `aria-current` — on every link, `redirectTo` for `/office` → appendix A2, a url-less `atlas.notFound` as
the `otherwise` target, the runtime's Navigation API location plugin with a `pushState` fallback, document
titles set on `onSuccess` from `titles.ts` (the same strings the prerender writes), and the cover's
key index carried as typed query params on `atlas.gallery` — every chip a `uiSref`, every filtered
index a link. Every card and every plate page's `.plate-data` strip then draws the same
`keyBlock`: FORM's keys as a miniature of the plates' own title block (hairline cells, the data
face, no field names — position is the key), subject and the basis qualifier down the left,
a drawn projection glyph and the interactive lamp down the right. A carried slot is a `srefHref`
back into the filtered index and `srefActiveClass` echoes the applied filter on it. Two slots are
asymmetric on purpose: the mode lamp is drawn only when a plate is interactive (twenty STATIC
badges in twenty-five is noise) and `basis` holds its slot with an em dash off the city group.
The card is therefore an `<article>`, not an `<a>`: the `h3`'s link is the one primary link and
stretches over the card through a `::after`, and the key block sits above it on `z-index`, so
nothing interactive is nested inside a link. One finding from that: `rules.initial({ state })` targets the state with no params and
erases a first-load query; the function form hands `url.search` through (`router.ts`). The page
owns one Effect `ManagedRuntime` (`runtime.ts`) over one layer, the `DrawingSet` service: the
manifest, read once per runtime, and any plate's fragment. Every `manifest` and `fragment` resolve,
the notFound guard and the experimental layer read through it. The boot awaits the router's first
successful transition (`main.ts`), and the shell, the gallery, the sheet and the keyboard walk read
the settled route from `router.globals`, the same read on the server and in the browser.
`<atlas-city>` holds the route controller: `lit-ui-router-effect`'s `RefController` over
`ui-router-effect`'s `routeRef(router)`, which derives the city's `focus` pin, calls back on each
change and forks its subscription on the page's runtime, so the page holds one ref per router and
the one place a derived route value drives a callback is the one place the ref is read. The shell's
`<atlas-status>` holds the other: one `RefController` over `pendingRef(router)` and
`errorRef(router)`, the transition in flight and the last resolve that threw. Idle it renders
nothing, so the served page and the boot match; a slow fragment names the page coming after a
250 ms reveal, and a refused one names the page that did not load and links it again, since the
router stays on the page it had. `generator/check-scenes.mjs` slows then refuses sheet 7's fragment
and reads both lines and the retry. The prerender's
route-ref guard hands `RouterRefController` no router and reads the one `withRouterSync` scopes,
so a served render exercises the same scoped-router path the sref directives take. Nothing in `src/*.ts` imports anything from `src/experimental/`. This
layer is meant to be liftable into `examples/` as-is.

Three base-layer details a Playwright pass against the deployed site taught, each with a comment at
the line:

- `applyUrlConfig(router, URL_CONFIG)` (`router.ts`), with
  `URL_CONFIG = { strict: false, trailingSlash: { pages: 'always' } }` from `routes.ts`. Cloudflare
  Pages serves `dist/sheet/measured-city/index.html` at `/sheet/measured-city/`, so the slash is every page's canonical
  spelling: the route table spells none, `href()` and each url a transition pushes come out with
  it, and `/sheet/measured-city` answers 308 onto it from a line the prerender writes. The server
  mount's `config` and the prerender's own `applyUrlConfig` take the same object, so the three
  compile urls alike.
- The Navigation API plugin's `intercept` option (`router.ts`). The plugin intercepts the
  `navigation.navigate()` calls it makes, so every click is a same-document navigation; the app's
  option returns `scroll: 'manual'` and `focusReset: 'manual'` for an in-place change — a key-index
  filter, or a `focus` pick — so a chip or a pin keeps the reader's place and a focused plate keeps
  its keys, while every other navigation lands at the top.
- Names are canonical (`/sheet/coupling-plan/`). `/sheet/2A` and `/sheet/2a` redirect to it on both sides: an `onBefore`
  guard in the browser, which pushes the name for a link and replaces the entry for a typed url, a redirect rule in the mount, and therefore a `_redirects` line from the
  prerender.

**Experimental — `src/experimental/`.** Optional motion, wired in by a single call in `main.ts`.
Delete the directory and that one line and the base app is unchanged.

| Module                | What it does                                                                                                                                           | Router hook                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `view-transitions.ts` | slideshow between sheets (View Transitions API, CSS keyframe fallback)                                                                                 | `onBefore` for the snapshot; `transition.promise` + `viewRendered()` for the release |
| `view-rendered.ts`    | the missing "view has re-rendered" promise: lit's `updateComplete` on every `<ui-view>`, then on the `<atlas-plate>` it rendered                       | none — shared by the two below                                                       |
| `keyboard.ts`         | ← / → walk the set, and the slices on a slice; focus lands on the arriving title                                                                                          | none — reads `snapshotRoute(router)`                                                 |
| `analytics.ts`        | only the `page_view`s gtag cannot see for itself (below), and only if the staged page carries gtag (`VITE_GOOGLE_ANALYTICS_TRACKING_ID` at stage time) | `onSuccess`                                                                          |

**The analytics rule.** The atlas shares the flagship's GA stream, whose enhanced measurement counts
"page changes based on browser history events", so gtag already owns the initial `page_view` _and_
every pushState / replaceState / popstate. The one thing it cannot see is `navigation.navigate()`,
which the Navigation API location plugin uses and which never touches `history.pushState`.
`analytics.ts` therefore sends on `onSuccess` only when the router took that plugin
(`NAVIGATION_API`, exported from `router.ts`) AND the `navigate` event was a `push` or `replace` — a
`traverse` is back/forward, which fires popstate and is gtag's, and under the pushState fallback
nothing is sent. Verified in Playwright with a stubbed `gtag`.

**Dependencies on demand.** `atlas.city`, `atlas.plant`, `atlas.bricks`, and `atlas.builds` are the states that load
a library when they are entered:
`resolve: [{ token: 'viewer', resolveFn: () => import('@google/model-viewer') }]`. Vite gives that
dynamic import its own chunk (model-viewer and the three.js it carries; `three` stays in
`package.json` as model-viewer's peer, held to one copy by the `overrides` entry), and
`generator/check-scenes.mjs` confirms from a request log that `/sheet/measured-city/` fetches neither the element
nor a model while `/city/` fetches `city.glb` once and `city-tests.glb` only on the switch — the router is the loader, and the view is handed
the module as a resolve like any other value; the prerender stands `undefined` in for it. The wiring
is a generated ES module — `src/generated/city-init.js`, `initCity(root, viewer, focus, city)`, and
`src/generated/bricks-init.js` — because the app cannot run an inserted `<script type="module">`
(see `src/fragment.ts`); each returns a teardown. **`<atlas-city>` (`views.ts`) owns that
teardown**, not a router hook: the wiring holds observers, a media listener, listeners, pending
frames and a window hook, the experimental layer is deletable by design and this is not optional,
and the element that created the wiring is the one thing whose lifetime matches it. Model-viewer
keeps one renderer for every viewer on the page, so a visit leaves no context behind.

Why `onBefore` for the slideshow: `document.startViewTransition()` snapshots the document at the
moment it is called, so it must run **before** any resolve starts — `onStart` fires after resolves
are already in flight, and a slow fetch would then be frozen inside the old snapshot. Why
`transition.promise` + `updateComplete` for the release: ui-router has no "the view has re-rendered"
hook. `onSuccess` fires when the _transition_ succeeded and `<ui-view>` swaps its component in a lit
update after that, so releasing there cross-fades to the old content; releasing two
`requestAnimationFrame`s later instead froze the page for four seconds per sheet, because rendering
is suspended while the snapshot is held and the frames never fire. `<ui-view>` is a `LitElement`, so
its `updateComplete` is the promise that was missing; `view-rendered.ts` awaits it, then the plate's
— a package-level ask in [`SSR-VERDICT.md`](./SSR-VERDICT.md).

Every animation is inside `@media (prefers-reduced-motion: no-preference)`, and each module also
checks `matchMedia('(prefers-reduced-motion: reduce)')` before doing any work.

## Artifact build

`npm run build:artifact` emits `dist-artifact/index.html`, the condensed atlas as ONE file
(~6 MB) for a claude.ai Artifact: the gallery, with its card pictures and its key index, and the
colophon. Every sheet card, rail entry, the hero, the issue log and the plates in the round link
out to the live site, `https://atlas.lit-ui-router.dev/<path>/`, in a new tab. The host is strict,
and each constraint is a line in the build:

- **One file, no fetches — not even same-origin.** `artifact.ts` bakes `public/manifest.json` and
  the card pictures (WebP `data:` urls) into a `<script type="application/json" id="atlas-data">`
  island (every `<` escaped) and inlines `atlas.css` as a `<style>`; `src/manifest.ts` reads the
  island when present and falls back to the fetches the site uses. No fragment and no model ships,
  and `artifact.ts` throws on an inlined model or a file over 8 MB.
- **Two routes.** In this mode `src/router.ts` registers the shell, `atlas.gallery` and
  `atlas.about` only, and any other url is replaced by the gallery's, so `#/builds` or
  `#/sheet/measured-city` lands on `#/`. `goHref`, `goSheet`, `goSlice`, `goClass` and `goCurrent` in `src/views.ts` write a link
  to any other page: the router's link and marks on the site, the live site's url here.
  `vite.config.ts` resolves `@google/model-viewer`, `cytoscape`, the `ui-router-devtools` entries
  and the two span modules to an empty module, since only pages on the live site load them.
- **The host owns the document skeleton.** The published file must carry no
  `<!DOCTYPE>`/`<html>`/`<head>`/`<body>` of its own, and only its first 8KB is scanned for
  `<title>`, so `artifact.ts` strips the wrapper and moves the title to byte 0.
- **The page sits on an opaque origin path**, so path routing is out: `src/router.ts` takes
  `hashLocationPlugin` instead of the Navigation API/pushState pair, and the gallery's filters
  and the colophon live at `#/?subject=city` and `#/about`. `srefHref` asks the router for the
  url, so the hash comes out of the location plugin and not out of a string prefix. The one
  `to()` in `views.ts` is for the key box's `<form action>`, which is a plain GET target and
  takes no directive.

`src/mode.ts` is the one flag (`import.meta.env.MODE === 'artifact'`) the readers share; analytics
is skipped in this mode. Nothing above changes the site build, which prerenders 68 pages +
`404.html` and 64 redirects.

## Server side

`src/routes.ts` is the one route table. `ui-router-server` compiles it into a mount at the site root
and is used twice:

- **`vite.config.ts`** — `serverRouterPlugin` from `lit-ui-router-ssr/vite`, on a server router that
  declares the base, which is where vite's `base` comes from; `vite dev` and
  `vite preview` answer the same 302 for `/office` and the same honest 404 for `/sheet/99` the
  deployed site does. Its `prerender` option names `prerender.ts`, which the plugin runs after the
  client build in a worker with the DOM shim and `lit-ui-router-ssr/register` loaded first.
  Preview then serves the prerendered `dist/<subpath>/index.html` for a shell verdict at the
  slash, a 308 onto it for the bare path, and `404.html` for a path the otherwise rule catches,
  so what you curl is what Pages serves.
- **`prerender.ts`** — its default export, from the plugin's `definePrerender`, hands the mount
  table, one router and the views in `src/views.ts` to `lit-ui-router-ssr`'s `prerender()`, which
  resolves every listed path to a verdict: `shell` writes `dist/<subpath>/index.html` with server-rendered markup, `redirect`
  becomes a line in `dist/_redirects` (both spellings of the path), each page gets a 308 line
  from its bare spelling, and the `otherwise` projection becomes `dist/404.html`. The mount here takes the `simulate` tier with `prewarm: 1`: one pooled
  headless `ui-router-runtime` router, built before the first path, replays the whole list. Dev and
  preview take the default `matcher` tier; both tiers read the mount's `config`, so a path
  verdicts the same on either. This file supplies the shell html and the titles, registers the same
  route table with the client's components and its own disk-backed resolves, and drives the router
  to each path; the render is `views.page(router)`, and `UiViewRenderer` draws each `<ui-view>`'s
  routed component into the element's light DOM. Once each page's router settles, a
  `RefController` over `routeRef(router)` on a host that never connects must read the same route
  as `router.globals`, or the build throws (`SSR-VERDICT.md` §8).

The same table is the app's type registry. `routes` is `as const`, and `src/routes.ts` extends
`ui-router-registry`'s `RegisteredStates` with `StatesOf<typeof routes>`, and
`AssertNoCollisions` (`AtlasStates`) fails the typecheck if a row is not the one registered
under its name. Every `stateService.go`, `href`, `target` and
`includes` in the app takes a registered name and that state's params: `slug` required, `focus` and
`enlarge` as `string | null`, `'.'` for the state itself. Its `ui-router-registry/effect` entry
fills `ui-router-effect`'s `RouteTypes`, so the route ref's snapshot narrows on `includes` to a
state's params: the city's pin reads `params.focus` as `string | null` when the route is one of
its states. `src/router.ts` checks each client state with `satisfies TypedLitStateDeclaration`
from `lit-ui-router`, which checks a component without inferring its template, and registers
them as `LitStateDeclaration[]`. `src/registry.test-d.ts` holds the assertions and
`npm run typecheck` runs them. The package emits no JavaScript, so the site build is unchanged.

**The resolve payload (`prerender.ts`).** Each shell page carries the resolves it was drawn with in
its hydration signature: `prerender()`'s `dehydrate` option draws it from the transition
`settle()` lands, and the signature block carries the `resolves` beside `version`, `state` and
`params`. The payload carries the per-page `sheet` and `extra`, 14 to 1,859 bytes added to the
signature as written. `shouldDehydrate` keeps three tokens out: `fragment`, the page's own
HTML, which the body already holds and which the page's head preloads (`prerender.ts` writes a
`<link rel="preload" as="fetch" crossorigin>` for the fragment each plate page's client reads);
`specimen`, a stand-in on the server for the bench the client
imports; and `manifest`, the 146 KB index every page shares, which the shell's
`<link rel="preload" as="fetch" crossorigin>` in `index.html` starts beside the document and the
browser keeps in its cache between pages. `viewer` resolves `undefined` and `dehydrate()` lists it
as unserializable. The build reads each page's `payload` off `prerender()`'s result, prints its
size and the resolves that re-run on the client, and throws on an unserializable resolve other than
`viewer`. The script runs in the plugin's worker, which flushes its output before it posts the
result. The bare plate pages carry none.

**The boot (`src/main.ts`).** One `bootstrap(router, root, page(router), { onAdopt })` from
`lit-ui-router-ssr/client` seeds the boot transition with the signature's resolves, starts the
router, awaits the transition that lands, then adopts: the walk wakes every served `<ui-view>`,
which adopts the nodes it already holds, and the call returns when every awake view has updated.
A seeded boot runs two resolves: the shell's `manifest`, which picks up the preloaded
`manifest.json`, and the fragment. The `atlas.sheet` guard and the experimental slideshow and
arrow keys read the shell's resolved `manifest` off the transition rather than calling
`loadManifest()`, so a page makes one `manifest.json` request. A cold container —
the dev server, the artifact build — is emptied and the same template rendered into it.
`<html data-boot>` records the result as `outcome:signature`, `adopted:matched` on every
prerendered page. `generator/check-scenes.mjs` proves the adoption with the round-trip helpers
from `lit-ui-router-ssr/testing`: an init script stamps every served element under the body
before the module script runs, and after the boot `countRetained` reports `removed: 0` on the
cover, a sheet, a city page and the 404, with the `<ui-router>` slot and the viewer's own
elements as the only additions.

**The light-DOM elements.** `<atlas-themer>`, `<atlas-copy-link>` and `<atlas-prefs>` extend
`LightDomHydrating(LitElement)` and sit at their use sites with `lightSlot()` as their child, so
`prerender()`'s default `LightElementRenderer` draws them into the page and each one adopts its
served markup in place. The server draws the defaults (`auto`, both switches off); the stored
theme and switches land in the first client `willUpdate`, after the wake has adopted, since a
hydrate keeps the served attribute values.

**The theme before first paint (`src/theme.ts`, `test/theme.test.ts`).** A module script runs
after the document has parsed, and the browser can paint before then, so the stored theme is also
applied by one classic inline script in `<head>`, ahead of the stylesheets that read `data-theme`:
`vite.config.ts` puts `prepaintTheme` there with `toString()`, at the `theme:prepaint` marker in
`index.html`, in the site and the artifact build alike. It takes the storage key as its argument
and reads nothing but `document` and `localStorage`: a stored `light` or `dark` is set, a stored
`auto` is removed, and with nothing stored a `data-theme` the host stamped is kept, which is how
the claude.ai Artifact pins the viewer's theme. `npm test` runs the inline text with only those
two names in scope and `readTheme` + `applyTheme` over the same stored values and stamps, and
asserts the one attribute; the ship `app` step runs it after the typecheck. The themer's underline
follows the root's `data-theme` through each button's `data-choice`, so it stands under the pinned
choice from the first frame too; the served `aria-pressed` reads `auto` until the client renders.

**Enlarge (`src/lightbox.ts`).** Every figure — a plate, a lane's stage, the frame of the city,
the plant or the bricks — is a `.fillable` box with one `.fill` button reading ENLARGE, and the
document's one `<atlas-lightbox>`, seated on `<body>` by `installLightbox()`, answers them all
with one delegated click. A plate's SVG is copied into the lightbox, which covers the viewport on
the page's `--paper` and zooms and pans the copy with a transform: wheel or pinch about the
pointer, drag, double-click, arrow keys, and the −, +, FIT and 1:1 buttons; it opens fitted. A
stage keeps its own camera, so it is enlarged in place as the `.is-filled` overlay and the
lightbox lays only its bar over it. A model plate's frame holds its viewer, its key and control
bar and its read panel, so all three fill the window together: the viewer takes the height the
others leave, and from 1100px the panel stands beside the bar (`frameCss` in
`generator/mv-kit.mjs`). Both carry CLOSE and, where the browser allows it, FULL
SCREEN; Escape closes, Tab stays inside, and focus returns to the button. `html.has-filled`
locks the page's scroll, and the box hears `atlas-fill` and the window a `resize` on the way in
and out, which is how a cytoscape lane refits and a canvas resizes. One instance serves the
document because the scroll lock, the focus trap and the delegated click are document-wide.

The enlarged figure is the url's `?enlarge=`, a dynamic, uninherited param beside `?focus` on
every figure state (`FOCUS_PARAMS` in `src/routes.ts`), so `/bricks?focus=5&enlarge=bk-frame` is
a link. Its value is the box's own id where it has one (`bk-frame`, `cs-frame`, `lw-stage`), else
its sheet section's (`sheet-7`, `sheet-12i`, `coupling-bench`, `pipeline-graph`). The button
pushes the param; CLOSE and Escape go back when the entry beneath is the same page without it,
and replace it away otherwise; Back closes. `installLightbox(router)` runs once the page is
adopted and syncs the lightbox from each successful transition, so a deep link opens on load and
an id no figure carries is replaced away. Each move carries the other param, `focus` and
`enlarge` both being uninherited. The CSS is `atlas.css`'s, from `generator/chrome.mjs`.

What rendered, what did not, and what the package would need to close the gap is in
[`SSR-VERDICT.md`](./SSR-VERDICT.md).
