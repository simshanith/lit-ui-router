# www/atlas.lit-ui-router.dev/ — The Altitude Atlas

A drawing set surveying the `lit-ui-router` monorepo at every altitude. Fourteen altitudes
on 27 plates—the numbered sheets, their A/B alternates, and 3 interactive lanes—each
in the form that altitude earns, with sheets 2, 2C, 7, and 7B rendered in the round in the routed app, plus an appendix of 7 plates about the atlas itself. Sheets 7–10 form a survey
quartet (workspace mass, a consumer's `node_modules`, a deploy on the wire, and the inside of
one bundle); sheet 11 prices every published entry point alone; appendix A2 draws the census pipeline that
measured the rest; A3 masses the atlas on sheet 7's ruler beside the codebase; A4 weighs its deploy
on sheet 9's ruler beside the docs deploy; A5 dimensions the sheet chrome; and A6 pairs the atlas's drawing rules broken beside their valid forms. The form riffs on an isometric codebase visualization seen in the wild; each sheet's notes
argue where that form fits and where it lies.

| Sheet | Altitude | Form |
| --- | --- | --- |
| [1](https://atlas.lit-ui-router.dev/sheet/render-loop/) | ONE PACKAGE | ISO CIRCUIT |
| [1A](https://atlas.lit-ui-router.dev/sheet/document-dimensioned/) | ONE PAGE | DIMENSIONED PLAN |
| [1i](https://atlas.lit-ui-router.dev/sheet/render-loop-walked/) | ONE PACKAGE | INTERACTIVE CIRCUIT |
| [2](https://atlas.lit-ui-router.dev/sheet/brick-assembly/) | TEN PACKAGES | BRICK ASSEMBLY |
| [2A](https://atlas.lit-ui-router.dev/sheet/coupling-plan/) | TEN PACKAGES | COUPLING PLAN |
| [2B](https://atlas.lit-ui-router.dev/sheet/coupling-bench/) | 17 NODES · 32 DRAWN CONTRACTS | INTERACTIVE COUPLING GRAPH |
| [2C](https://atlas.lit-ui-router.dev/sheet/alternate-builds/) | ONE BOX, SIXTEEN BUILDS | BUILD INSTRUCTIONS |
| [2E](https://atlas.lit-ui-router.dev/sheet/consumer-builds/) | TWENTY-NINE CONSUMERS | BUILD INSTRUCTIONS |
| [2F](https://atlas.lit-ui-router.dev/sheet/pinned-builds/) | TWENTY-NINE CONSUMERS, PIN BY PIN | BUILD INSTRUCTIONS |
| [2G](https://atlas.lit-ui-router.dev/sheet/shift/) | FIFTEEN PACKAGES, TWO MACHINES | BRICK ASSEMBLY |
| [3](https://atlas.lit-ui-router.dev/sheet/instrument-yard/) | THE MONOREPO | ISOMETRIC CITY |
| [3A](https://atlas.lit-ui-router.dev/sheet/handoff-works/) | TWO TASK MANAGERS | COUPLING SCHEMATIC |
| [3B](https://atlas.lit-ui-router.dev/sheet/watched-city/) | THE CI TASK GRAPH | ISOMETRIC GRAPH CITY |
| [4](https://atlas.lit-ui-router.dev/sheet/family-spine/) | UI-ROUTER ECOSYSTEM | MASSED SPINE |
| [5](https://atlas.lit-ui-router.dev/sheet/design-space/) | JS ECOSYSTEM | POSITIONED CHART |
| [6](https://atlas.lit-ui-router.dev/sheet/routing-strata/) | EVERYTHING | CORE SAMPLE |
| [7](https://atlas.lit-ui-router.dev/sheet/measured-city/) | WHOLE WORKSPACE | MEASURED CITY |
| [7A](https://atlas.lit-ui-router.dev/sheet/shadow-survey/) | WHOLE WORKSPACE | SHADOW PLAN |
| [7B](https://atlas.lit-ui-router.dev/sheet/working-city/) | WHOLE WORKSPACE | WORKING CITY |
| [8](https://atlas.lit-ui-router.dev/sheet/delivered-city/) | ONE CONSUMER | DELIVERED CITY |
| [9](https://atlas.lit-ui-router.dev/sheet/shipped-city/) | ONE DEPLOY | SHIPPED CITY |
| [10](https://atlas.lit-ui-router.dev/sheet/bundled-city/) | ONE BUNDLE | BUNDLED CITY |
| [11](https://atlas.lit-ui-router.dev/sheet/entry-quarters/) | FIFTEEN PACKAGES | ENTRY QUARTERS |
| [12](https://atlas.lit-ui-router.dev/sheet/register-plate/) | PR CI GRAPH | REGISTER PLATE |
| [12i](https://atlas.lit-ui-router.dev/sheet/register-walked/) | PR CI GRAPH | INTERACTIVE REGISTER |
| [13](https://atlas.lit-ui-router.dev/sheet/weathering-map/) | WORKSPACE × TIME | WEATHERING MAP |
| [14](https://atlas.lit-ui-router.dev/sheet/upstream-works/) | CITY × COMMONS | UPSTREAM WORKS |

## Appendix — plates about the atlas, not the codebase

| Plate | Subject | Form |
| --- | --- | --- |
| [A1](https://atlas.lit-ui-router.dev/sheet/sprite-study/) | THE ATLAS ITSELF | SPRITE STUDIES |
| [A2](https://atlas.lit-ui-router.dev/sheet/survey-office/) | THE CENSUS PIPELINE | FLOW GRAPH |
| [A3](https://atlas.lit-ui-router.dev/sheet/atlas-measured/) | THE ATLAS ITSELF | ISOMETRIC CITY |
| [A4](https://atlas.lit-ui-router.dev/sheet/atlas-shipped/) | THE ATLAS ITSELF | SHIPPED CITY |
| [A5](https://atlas.lit-ui-router.dev/sheet/sheet-dimensioned/) | THE ATLAS ITSELF | DIMENSIONED PLAN |
| [A6](https://atlas.lit-ui-router.dev/sheet/incorrect-uses/) | THE ATLAS ITSELF | PAIRED SCHEMATIC |
| [A2i](https://atlas.lit-ui-router.dev/sheet/survey-office-interactive/) | THE CENSUS PIPELINE | INTERACTIVE GRAPH |

**Build and host.** `generator/ship.mjs` runs shipment one named step per call from the repo root, in order:

```bash
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs build     # the generator: fragments, models, manifest, and this README
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs app       # typecheck, then the vite build and prerender
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs audit     # the frame audit, then light and dark photographs under tmp/shots/
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs stage     # dist/: the app at /, its _redirects merged
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs deploy    # the branch, tree, and kit checks, then the Worker upload
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs verify    # 2 live fetches agree; 7 status codes match; the models arrive br
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs artifact  # the single-file build published as a claude.ai Artifact
```

`docs/SHIPPING.md` documents the full run.

**The card pictures.** Every cover card carries a 300×400 picture of its
plate—`app/public/thumbs/<id>.webp` and `<id>-dark.webp`, one per theme, tracked
generated files beside the fragments. `generator/thumbs.mjs` shoots them from
the built app in headless Chromium (Playwright via
`tools/embed-heights`, with Cytoscape served from `app/node_modules`): each sheet's bare plate
at `/plate/<num>/`, and the 4 3D cards (`city`, `plant`, `bricks`, `builds`) from `/city/`,
`/plant/`, `/bricks/`, and `/builds/`, each `<model-viewer>` on a transparent clear with pins hidden. The
models (`app/public/models/city.glb`, `city-tests.glb`, `plant.glb`, `bricks.glb`, and one `builds/<slug>.glb` per build) are tracked generated files
written by `build.mjs` (`generator/city-glb.mjs`, `brick-glb.mjs`, and `builds-glb.mjs` on `glb.mjs`). `build.mjs` refuses to emit a manifest whose card has no picture, so a new
plate takes the full order:

```bash
node www/atlas.lit-ui-router.dev/generator/build.mjs www/atlas.lit-ui-router.dev   # writes the fragments, then stops on the missing picture
npm --prefix www/atlas.lit-ui-router.dev/app run build                             # the app the cards are shot from
node www/atlas.lit-ui-router.dev/generator/thumbs.mjs www/atlas.lit-ui-router.dev  # photographs it
node www/atlas.lit-ui-router.dev/generator/build.mjs www/atlas.lit-ui-router.dev   # green
npm --prefix www/atlas.lit-ui-router.dev/app run build                             # the app with every picture
```

The picture acts as the card's backdrop: the whole plate laid at
card width, top-anchored and transparent outside its ink, letting the card's gradient
ground show under the head window while the opaque text panel sits below. Where the default reads as
gray at card width, the plate takes a row in `thumbs.mjs`'s `TUNING` table (`zoom` to
enlarge into a detail, `x`/`focus` to position the crop, `fit: 'contain'` to letterbox
the full drawing, `crop` to fit the drawing band alone, `target` for a lane's
canvas). To preview a row without touching
tracked pictures: `thumbs.mjs <outdir> --only <ids> --out <dir> --tuning <file.json>`.

Live at <https://atlas.lit-ui-router.dev/>—the app owns the site (`/`, `/sheet/measured-city/`, `/city/`,
`/plant/`, `/bricks/`, `/builds/`, `/log`). `/plate/<num>` serves each sheet as a bare plate with no
client bundle, prerendered from the same route table (`app/prerender.ts`), and legacy standalone URLs redirect
there; the frame audit (`generator/audit-frames.mjs`, `shoot.mjs`) and card pictures read those bare plates
from `app/dist/plate/`. Interactive lanes (1i, 2B, 12i, and A2i) bundle Cytoscape 3.35.1,
and app-only 3D plates (2C·3D, 2·3D, 7B·3D, and 7·3D) and the 7 slices under `/slice/<slug>/` bundle `@google/model-viewer`. `app/` is the drawing set as a prerendered
`lit-ui-router` app (see `app/README.md`); `HISTORY.md` is the verbatim revision record, parsed
into `/log` at build time. This file is generated by `build.mjs`; edit the emitter, not the output.

**The cabinet.** Every figure on every plate is read from `data/*.json`, written by
`generator/census-*.mjs` probes at one ref—currently origin/main @ 05edf0b9—on the scc 4.0.0
`Code` basis. Lookups throw on missing rows. Three plates stand outside the
cabinet: `data/survey-self.json` and `data/survey-shipped.json` (`generator/survey-self.mjs` and
`generator/survey-shipped.mjs`, measuring an archive of the atlas branch for appendices A3 and
A4) and `data/survey-chrome.json` (`generator/survey-chrome.mjs`, measuring the built app for
appendix A5), because main does not hold the atlas. `INITIATIVES.md` records
pipeline design and refresh traps. `docs/ISOMETRIC.md` holds the shared isometric recipe,
`docs/SHIPPING.md` the shipment run, and `docs/COPY.md` the prose rules; the skills under `.agents/skills/` point to them.

**Type and theme.** Plates use the data face (DIN 2014 on the site's kit, Barlow Semi
Condensed off it); monospace is reserved for code. Light is graphite-on-vellum; dark is
cyanotype. Drawn by Claude (Anthropic) with the maintainer, 2026-08-16 onward.
