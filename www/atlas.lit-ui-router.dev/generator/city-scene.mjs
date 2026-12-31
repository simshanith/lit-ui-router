// THE CITY, IN THE ROUND: sheet 7's census city as a glTF binary in Google's
// <model-viewer>, and its working twin with every mass crowned by its plant.
//
// Nothing is re-derived: city-glb.mjs writes sheet7.mjs's computed CITY into
// city.glb, city-tests.glb and plant.glb and hands back the layout beside them (pins,
// pick boxes, district labels, the rise schedule), which this module ships as a JSON island.
// One body wires both plates; the island's `plant` field is the switch. The city's island
// carries a second city, its test files, whose model loads when it is asked for. The plates
// are app-only: no bare plate draws a copy.
import { dayOf } from './helpers.mjs';
import { readFileSync } from 'node:fs';
import { PROJECT_MARK, articleTitle } from './chrome.mjs';
import { CITY_JS, FOCUS_JS } from './focus.mjs';
import { CITY, PLACED } from './sheet7.mjs';
import { SURVEY, SURVEY_META } from './sheet7a.mjs';
import { PLANT_RULES } from './city-plant.mjs';
import {
  CITY_GLB, DRESS_JS, FACES, HATCH, LIT, NUDGED, PLANT_GLB, PX, RISE_SECONDS, TESTS_GLB, TEST_CITY, TIERS, TINT, cityModel, lotOf, materialPlan,
} from './city-glb.mjs';
import { FOV, ISO_POLAR, fovAttrs, frameCss, mvJs, orbitAt, partsCss, partsMarkup, pinCss } from './mv-kit.mjs';
import { SLICE_SLUGS, sliceAnchor, sliceHref, slugOfDir } from './slice-links.mjs';
import { BASE } from '../app/src/routes.ts';

export const REV = 'L';
export const PLANT_REV = 'D';

// the members panel's corners, clockwise from ENLARGE's; the top-left is the open-paper probe's
const PARTS_CORNERS = ['ne', 'se', 'sw'];
// the stage, not the viewport, sizes the panel: two columns uncapped on a wide stage, folded into the plan's empty
// south-west corner on a small one; open past the fold, it keeps its own strip beside the viewer
const PARTS_WIDE = '(min-width: 1400px) and (min-height: 700px)';
const PARTS_FOLD = [900, 480, 'sw'];

const PLATE = JSON.parse(readFileSync(new URL('../data/census-city.json', import.meta.url), 'utf8'));
const BASIS = `${PLATE.ref} @ ${PLATE.sha} (${dayOf(PLATE.generatedAtTime)})`;
// each published package's slice, by its member number: census-slices.json's subject rows
const SLICES = JSON.parse(readFileSync(new URL('../data/census-slices.json', import.meta.url), 'utf8'));
if (SLICES.sha !== PLATE.sha) throw new Error(`city-scene: census-slices.json stands at ${SLICES.sha}, the city at ${PLATE.sha}: run census-slices.mjs`);
const SLICE_OF = Object.fromEntries(PLACED.filter((p) => slugOfDir(p[2])).map((p) => [p[0], slugOfDir(p[2])]));
if (Object.keys(SLICE_OF).length !== SLICES.published) throw new Error(`city-scene: ${Object.keys(SLICE_OF).length} members have a slice, and ${SLICES.published} packages are published`);
// the panel's link down, a routed one, written here so the wiring carries no url of its own
const SLICE_LINK = Object.fromEntries(Object.entries(SLICE_OF).map(([n, slug]) => [n, sliceAnchor(slug, n, `Open in the ${slug} slice`)]));
const APP_PKG = JSON.parse(readFileSync(new URL('../app/package.json', import.meta.url), 'utf8'));
const MV_VERSION = APP_PKG.dependencies['@google/model-viewer'].replace(/^[^\d]*/, '');

// sheet 7's own vocabulary, verbatim: the panel must read like the flat schedule
const TIER_TEXT = {
  halt: 'HALTS A PUBLISH', pr: 'STOPS THE PR LINE', late: 'gates a later stage',
  report: 'never gates', line: 'the material', off: 'types only — not massed',
};
const DIST_TEXT = { pkg: 'packages/', app: 'apps/', site: 'www/ + examples/', tool: 'tools/' };
const DIST_LABEL = { pkg: 'PACKAGES/', app: 'APPS/', site: 'DOCS + EXAMPLES/', tool: 'TOOLS/' };

const LEGEND = ['halt', 'pr', 'late', 'report', 'line', 'annex'].map((k) => [k, TIERS[k].label]);
const LIGHT_LEGEND = ['b1', 'b2', 'b3', 'sh', 'e2e', 'lamp'].map((k) => [k, LIT[k].label]);
const lgHtml = (rows) => rows
  .map(([k, d]) => `<span class="lg"><i class="sw sw-${k}"></i>${d}</span>`).join('\n      ');

// each city keys what it draws: the source city no annex and no lamp, the test city its blocks and its empty lots
const bar = (rows, k) => rows.filter(([key]) => key !== k);
const EMPTY = ['empty', 'empty lot — no spec file'];
const CITY_KEYS = {
  source: { tier: lgHtml(bar(LEGEND, 'annex')), light: lgHtml(bar(LIGHT_LEGEND, 'lamp')) },
  tests: { tier: lgHtml([['annex', 'a block per spec file'], EMPTY]), light: lgHtml([['lamp', 'lamp = a block per spec file'], EMPTY]) },
};

// Every mass must have a survey row: sheet 7A numbers from sheet 7's own PLACED table.
const SURVEY_BY_N = Object.fromEntries(SURVEY.map((r) => [r.n, r]));
for (const b of CITY) {
  if (!SURVEY_BY_N[b.n]) throw new Error(`city-scene: member ${b.n} has no row in sheet 7A's SURVEY`);
}

/** The camera: the four diagonals at the iso polar, the home field of view, and how far a pin frames. */
const HOME_FOV = FOV.home;
const CORNERS = [45, 135, 225, 315];
// the home pose aims at the ground's centre; its radius is set on load to the stage's aspect
const HOME_TARGET = 'auto 0m auto';
const ISO_RAD = (ISO_POLAR * Math.PI) / 180;
// The plan seen down each diagonal, orthographically: the padded ground's corners and
// every member's box, as a half width across the screen and a half height up it, each
// over the share of the stage the home pose gives it.
const homeSpan = ({ extent: [hx, hz], members }) => {
  const points = [[-hx, 0, -hz], [hx, 0, -hz], [hx, 0, hz], [-hx, 0, hz]];
  for (const m of members) for (const [x0, y0, z0, x1, y1, z1] of m.boxes)
    for (const x of [x0, x1]) for (const y of [Math.max(0, y0), y1]) for (const z of [z0, z1]) points.push([x, y, z]);
  let right = 0, up = 0;
  for (const az of CORNERS) {
    const t = (az * Math.PI) / 180;
    for (const [x, y, z] of points) {
      right = Math.max(right, Math.abs(x * Math.cos(t) - z * Math.sin(t)));
      up = Math.max(up, Math.abs(y * Math.sin(ISO_RAD) - (x * Math.sin(t) + z * Math.cos(t)) * Math.cos(ISO_RAD)));
    }
  }
  return [+(right / 0.94).toFixed(2), +(up / 0.92).toFixed(2)];
};
const PIN_FOV = HOME_FOV / 1.8;
// the plan's width over its height at home, with a sixth more height for the stage's corner controls
const planAspect = ([right, up]) => +((right / up) / 1.16).toFixed(3);
// below this share of the plan's home scale on a desktop stage, the unpinned pins fold to dots
const DOTS = 0.62;

// what the panel says with nothing pinned
const PIN_HINT = "Each pin carries the member's sheet 7 number. Tap to pin a member into the URL; tap it again or tap the ground to clear.";
const HINTS = {
  plant: `Hover or tap any mass to inspect its member: district, gate tier, authored source, and spec annex. ${PIN_HINT}`,
  source: `Hover or tap any mass to inspect its member: district, gate tier, authored source, and spec files. ${PIN_HINT}`,
  tests: `Hover or tap any lot to inspect its member: district, gate tier, authored source, and spec files. ${PIN_HINT}`,
};

// The two cities of one island: what the page swaps when the switch turns. Both stand on one plan, so one home pose
// frames them; the test city's rows carry only the geometry that differs.
const twoCities = () => {
  const both = [cityModel({ plant: false }).layout, cityModel({ plant: false, tests: true }).layout];
  const spans = both.map(homeSpan);
  return {
    span: spans[0].map((v, i) => Math.max(v, spans[1][i])),
    cities: {
      source: { src: `${BASE}${CITY_GLB}`, alt: ALTS.source, hint: HINTS.source, legend: CITY_KEYS.source },
      tests: {
        src: `${BASE}${TESTS_GLB}`, alt: ALTS.tests, hint: HINTS.tests, legend: CITY_KEYS.tests,
        rows: Object.fromEntries(both[1].members.map((m) => [m.n, { h: m.h, top: m.top, cap: m.cap, centre: m.centre, boxes: m.boxes }])),
      },
    },
  };
};

const island = (plant) => {
  const { layout } = cityModel({ plant });
  const two = plant ? null : twoCities();
  const byN = new Map(layout.members.map((m) => [m.n, m]));
  return {
    plant,
    end: layout.end,
    crowns: layout.crowns,
    lift: layout.lift,
    home: { fov: HOME_FOV, pin: +PIN_FOV.toFixed(3), dots: +(DOTS / PX).toFixed(4), corners: CORNERS, span: two ? two.span : homeSpan(layout) },
    rows: CITY.map((b) => {
      const m = byN.get(b.n);
      return {
        n: b.n, name: b.name, dist: b.dist, tier: b.tier, sf: b.sf, sl: b.sl, pf: b.pf, pl: b.pl,
        h: m.h, top: m.top, cap: m.cap, centre: m.centre, boxes: m.boxes, rise: m.rise,
      };
    }),
    districts: layout.districts,
    // the schedule's own note line, keyed by member number: the plate's prose, not new prose
    notes: Object.fromEntries(PLACED.map(([n, , , , , , , note]) => [n, note])),
    survey: SURVEY_BY_N,
    slices: SLICE_LINK,
    tierText: TIER_TEXT,
    distText: DIST_TEXT,
    M: materialPlan(plant),
    ...(two ? { cities: two.cities } : { hint: HINTS.plant, legend: { tier: lgHtml(LEGEND), light: lgHtml(LIGHT_LEGEND) } }),
  };
};

const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

// the members panel groups them by district in the plate's district order, each keeping its own number
const partsItems = (data) => [
  ...data.districts.map(({ d }) => ({ group: d, label: DIST_LABEL[d], items: data.rows.filter((b) => b.dist === d) })),
  // the way down: each family of published packages opened into rooms
  { group: 'slices', label: 'SLICES', items: SLICE_SLUGS.map((slug) => ({ go: `data-slice="${slug}"`, href: sliceHref(slug), name: `${slug} slice` })) },
];

const MASSED = CITY.filter((b) => b.tier !== 'off').length;
const ANNEXES = CITY.filter((b) => b.sa).length;
const LOTS = CITY.map((b) => ({ ...lotOf(b.n), n: b.n, name: b.name }));
const BLOCKS = LOTS.flatMap((l) => l.blocks);
const EMPTIES = LOTS.filter((l) => !l.blocks.length).length;
const TALLEST = Math.max(...BLOCKS.map((k) => k.h));

// The model's alt text, one per drawing.
const MASS_ALT = "each an opaque paper box inside its girding frame, its right wall hatched at its gate tier's rake, footprint proportional to √sloc and height 3 units per authored file";
const PIN_ALT = "Each member carries a numbered pin matching sheet 7's schedule. A TEST LIGHT switch relights the city from sheet 7A's shadow survey";
const SPLIT_ALT = 'each metered mass splits along its footprint, the suite-loaded share lit from the';
const ALTS = {
  plant: `Sheet 7's census city in 3 dimensions: ${MASSED} massed workspace members in 4 districts, each crowned by a working plant of stacks, tanks, vents, and pipes sized from its census, and ${MASS_ALT}, with ${ANNEXES} dashed spec annexes beside them. ${PIN_ALT}: ${SPLIT_ALT} annex side and the rest washed toward black, with spec annexes glowing as lamps.`,
  source: `Sheet 7's census city in 3 dimensions, its source: ${MASSED} massed workspace members in 4 districts, ${MASS_ALT}. The ground of their spec annexes stands empty. ${PIN_ALT}: ${SPLIT_ALT} east side and the rest washed toward black.`,
  tests: `Sheet 7's census city in 3 dimensions, its tests: ${BLOCKS.length} spec files in 4 districts, a low paper block each, packed on ${ANNEXES} lots that stand where their members' source masses stand, the largest file at the north. ${EMPTIES} members with no spec file keep an empty outlined lot. The scale is the test city's own, so its bulk does not compare with the source city's. ${PIN_ALT}, and every block glows as a lamp.`,
};
const num = (v) => v.toLocaleString('en-US');
const SLOC = { source: num(CITY.reduce((a, b) => a + b.sl, 0)), tests: num(CITY.reduce((a, b) => a + b.pl, 0)) };
const LOT_SHARE = Math.round(TEST_CITY.lot ** 2 * 100);
const MOVED = Object.keys(NUDGED).map((n) => `<code>${CITY.find((b) => b.n === Number(n)).name}</code>`);
const BARE = CITY.filter((b) => b.pf && SURVEY_BY_N[b.n].cat === 'n').map((b) => `<code>${b.name}</code>'s`);

// The plates' own identity, shared: the gallery letters them and emit-app.mjs
// files them in the app's manifest, so the routed card cannot drift from the page.
export const CITY_META = {
  id: 'city',
  head: 'SHEET 7 · 3D',
  rev: REV,
  title: 'THE CITY, IN THE ROUND',
  sub: `sheet 7's census city in the round, as 2 cities on 1 plan, source ⇄ tests · ${CITY.length} members · ${MASSED} massed by source · ${BLOCKS.length} spec files, a block each on ${ANNEXES} lots, on a scale of their own · 4 districts · 2 glTF binaries · 1 clip raises each from the ground, raise ⇄ ground · free-orbiting camera with 4 true diagonals · second lane relights the city from sheet 7A's shadow plate`,
  /** App-only: no bare plate of it. */
};

// The same city at work: sheet 7B's twin in the round.
export const PLANT_META = {
  id: 'plant',
  head: 'SHEET 7B · 3D',
  rev: PLANT_REV,
  title: 'THE WORKING CITY, IN THE ROUND',
  sub: `sheet 7's census city in the round, at work · ${CITY.length} members · ${MASSED} massed · each crowned by a census-sized working plant · ${ANNEXES} spec annexes · 4 districts · 1 glTF binary · 1 clip raises and crowns it, raise ⇄ ground · free-orbiting camera with 4 true diagonals · second lane relights the city from sheet 7A's shadow plate`,
  /** App-only: no bare plate of it. */
};

export const CSS = `
.cs { margin-block: 0 40px; margin-inline: 0; }
.cs-bar { display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: center; justify-content: space-between;
  border: 1.5px solid var(--ink); border-block-end: none; background: var(--paper-2); padding: 8px 14px; }
.cs-legend { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: center; }
.cs-legend .lg { display: inline-flex; align-items: center; gap: 7px; font-family: var(--data); font-size: 10.5px;
  letter-spacing: 0.06em; color: var(--ink-soft); }
.cs-legend .sw { display: block; flex: none; width: 20px; height: 12px; border: 1.2px solid var(--ink); }
.cs-legend .sw-annex, .cs-legend .sw-lamp { border-color: var(--ink-soft); border-style: dashed; }
.cs-ctl { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; font-family: var(--data); font-size: 10.5px;
  letter-spacing: 0.1em; color: var(--ink-soft); }
.cs-ctl .grp { display: inline-flex; gap: 6px; }
.cs-ctl button { font: inherit; letter-spacing: inherit; color: var(--ink); background: var(--paper);
  border: 1px solid var(--ink); padding: 4px 9px; cursor: pointer; }
@media (hover: hover) and (pointer: fine) { .cs-ctl button:hover { background: var(--paper-2); } }
.cs-ctl button:not(:disabled):active { transform: scale(0.97); }
@media (prefers-reduced-motion: no-preference) { .cs-ctl button { transition: transform 160ms var(--ease-out, ease-out); } }
.cs-ctl button[aria-pressed="true"] { background: var(--ink); color: var(--paper); }
.cs-ctl label { display: inline-flex; gap: 5px; align-items: center; cursor: pointer; }
.cs-ctl input[type=range] { flex: none; width: 130px; accent-color: var(--accent); }
/* the button keeps the wider label's width, so the slider after it never shifts under a drag */
#cs-play::after { content: "GROUND"; display: block; height: 0; overflow: clip; visibility: hidden; }
.cs-ctl .touch { display: none; }
@media (pointer: coarse) { .cs-ctl .mouse { display: none; } .cs-ctl .touch { display: inline; } }
${frameCss('cs', 'cs-info', ['bar', 'stage', 'read'])}
/* the stage holds the viewer's height so the members panel can query its size; filled, the frame's grid sizes it */
.cs-stage { position: relative; container: cs-stage / size; block-size: clamp(520px, 80vh, 1400px); border: 1.5px solid var(--ink); background: var(--paper); }
.cs-frame:fullscreen .cs-stage, .cs-frame.is-filled .cs-stage { block-size: auto; }
.cs-stage:focus-within { outline: max(2px, 0.08em) solid var(--accent); outline-offset: -2px; }
.cs-view { display: block; width: auto; height: 100%; margin-inline: var(--parts-start, 0px) var(--parts-end, 0px); background: var(--paper);
  --poster-color: transparent; --progress-bar-color: var(--accent); }
.cs-stage.over .cs-view { cursor: pointer; }
${pinCss('cs-pin', 22, 11)}
${partsCss('cs-parts', { side: 'end', top: 40, cols: 1, font: 10.5, fit: { container: 'cs-stage', cap: 56, wide: PARTS_WIDE } })}
.cs-pin { --hue: var(--ink-soft); }
@media (prefers-reduced-motion: no-preference) { .cs-pin { transition: width 0.15s, height 0.15s, transform 160ms var(--ease-out, ease-out); } }
.cs-pin.on { background: var(--accent); border-color: var(--accent); color: var(--paper); }
.cs-stage.far .cs-pin:not(.on) { width: 9px; height: 9px; font-size: 0; border-width: 1.5px; }
.cs-dist { font-family: var(--data); font-size: 11px; font-weight: 600; letter-spacing: 0.16em; color: var(--ink-soft);
  white-space: nowrap; pointer-events: none; }
/* THE CAPTION STRIP. Three kinds of text, each in its own role: the member's identity
   (its pin number as the cards set theirs, its name in the code face — a bare identifier
   is the one place that face earns its keep), a ledger line in the data face at the key
   block's size, and sentences in the prose face at the running text's. Two columns once
   the strip is wide enough to carry them: identity left, sentences right. */
.cs-info { border: 1.5px solid var(--ink); border-block-start: none; background: var(--paper-2); padding-block: 14px 16px; padding-inline: 18px;
  display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px 36px; align-items: start; align-content: start;
  min-height: 92px; color: var(--ink); --rd-head: 16px; --rd-data: 12px; --rd-prose: 16px;
  /* a name, two ledger lines and four lines of prose in two paragraphs at the sizes below; filled, the frame holds the panel to it */
  --read-reserve: calc(1.3 * var(--rd-head) + 3px + 2 * 1.5 * var(--rd-data) + 8px + 4 * 1.5 * var(--rd-prose) + 4px); }
.cs-info h3 { font-family: var(--code); font-size: var(--rd-head); font-weight: 600; letter-spacing: 0.04em;
  line-height: 1.3; margin: 0; word-break: break-all; }
.cs-info h3 .n { font-family: var(--data); font-size: 11px; font-weight: 600; letter-spacing: 0.16em;
  color: var(--accent); margin-inline-end: 10px; vertical-align: 0.12em; white-space: nowrap; }
.cs-info .ledger { font-family: var(--data); font-size: var(--rd-data); letter-spacing: 0.08em; line-height: 1.5;
  color: var(--ink-soft); margin-block: 3px 0; margin-inline: 0; word-break: break-word; }
.cs-info .txt { display: grid; gap: 4px; }
.cs-info .note, .cs-info .lamp, .cs-info .hint { font-family: var(--prose); font-size: var(--rd-prose); line-height: 1.5;
  color: var(--ink); max-width: 66ch; margin: 0; }
.cs-info .lamp, .cs-info .hint { color: var(--ink-soft); }
@media (min-width: 900px) {
  .cs-info { grid-template-columns: 300px minmax(0, 1fr); }
  .cs-info > .hint { grid-column: 1 / -1; }
}
/* beside the bar, the panel is one column */
@media (min-width: 1100px) { .cs-frame:fullscreen .cs-info, .cs-frame.is-filled .cs-info { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 560px) {
  .cs-info { padding-block: 12px 14px; padding-inline: 14px; --rd-head: 15px; --rd-prose: 15px; }
}
/* the plate's general notes, set to the sheets' notes measure: 18/1.8 prose in columns
   no narrower than 24em (48ch) and, because the next column lands first, never past 74ch */
.cs-basis { font-family: var(--prose); font-size: 18px; line-height: 1.8; color: var(--ink);
  border: 1.5px solid var(--ink); border-block-start: none; background: var(--paper-2);
  padding-block: 16px 4px; padding-inline: 22px; column-width: 24em; column-gap: 44px; column-rule: 1px solid var(--line); }
/* a note never splits across columns; the cap only bites in the single-column band */
.cs-basis p { margin-block: 0 1.1em; margin-inline: 0; max-width: 70ch; break-inside: avoid; }
/* the label is a key, not a sentence: data face, tracked caps, its own line */
.cs-basis p > strong:first-child { display: block; font-family: var(--data); font-size: 11.5px;
  font-weight: 600; letter-spacing: 0.16em; line-height: 1.4; text-transform: uppercase;
  color: var(--ink-soft); margin-block: 0 4px; margin-inline: 0; }
/* chip on --paper because the strip is --paper-2; a chip never breaks at desktop */
.cs-basis code { font-family: var(--code); font-size: 0.88em; color: var(--ink); background: var(--paper);
  padding: 0 3px; border-radius: 2px; white-space: nowrap; }
/* nowrap does not hold the <wbr> chipBreaks writes after a slash */
.cs-basis code wbr { display: none; }
@media (max-width: 560px) {
  .cs-basis { font-size: 16px; line-height: 1.65; padding-block: 14px 2px; padding-inline: 14px; }
  .cs-basis code { white-space: normal; overflow-wrap: anywhere;
    -webkit-box-decoration-break: clone; box-decoration-break: clone; }
  .cs-basis code wbr { display: inline; }
}
/* below 1100 the legend and the controls each take a row: one bar, two lines */
@media (max-width: 1100px) {
  .cs-bar { flex-direction: column; align-items: stretch; gap: 8px; }
  .cs-ctl { justify-content: flex-start; }
}
/* a narrow stage takes the plan's own proportion of the frame's width, so the city fills it without a band of empty paper */
.cs-frame { container: cs-frame / inline-size; }
@media (max-width: 860px) { .cs-stage { block-size: clamp(240px, 100cqi / var(--plan-aspect, 1), clamp(420px, 62vh, 620px)); } }`;

// the city's own rules, kept off the plant and the slices, which share the sheet above
const TWO_CSS = `
.cs-legend .sw-annex { background: repeating-linear-gradient(90deg, transparent 0 5px, var(--ink-soft) 5px 6px), repeating-linear-gradient(0deg, transparent 0 4px, var(--ink-soft) 4px 5px), var(--paper-2); }
.cs-legend .sw-annex, .cs-legend .sw-lamp, .cs-legend .sw-empty { border: 1px solid var(--ink-soft); }
/* the bar leaves as its model lands, not a second after it */
.cs-view::part(default-progress-bar) { transition: transform 0.09s, opacity 0.15s; }`;

// The scene, as a module for the app: handed the resolved <model-viewer> module
// and the opening pin and city, it returns { dispose, select }.
const BODY = `${FOCUS_JS}${CITY_JS}${mvJs({ corners: PARTS_CORNERS, fold: PARTS_FOLD })}  ${DRESS_JS}
  var mv = root.querySelector('#cs-viewer');
  var island = root.querySelector('#cs-city');
  if (!mv || !island || !viewer) return undefined;
  var D = JSON.parse(island.textContent);
  var stage = root.querySelector('.cs-stage');
  var info = root.querySelector('#cs-info');
  var laneBox = root.querySelector('#cs-lane');
  var legend = root.querySelector('.cs-legend');
  var corners = Array.prototype.slice.call(root.querySelectorAll('[data-az]'));
  var reset = root.querySelector('#cs-reset');
  var play = root.querySelector('#cs-play');
  var slider = root.querySelector('#cs-t');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var ac = new AbortController();
  var on = function (el, type, fn, capture) { el.addEventListener(type, fn, { signal: ac.signal, capture: Boolean(capture) }); };
  var END = D.end, t = END, clock = 0, loaded = false, lane = 'tier', litN = null, pinN = null, pal = null, homeR = 0, homeFov = D.home.fov, raf = 0;
  // homed while the camera stands at the home fit; fitAt is the viewer size that fit was measured at
  var homed = false, fitAt = '', refits = 0, fitting = Promise.resolve();
  var byN = {}, pins = {};
  D.rows.forEach(function (b) {
    byN[b.n] = b;
    pins[b.n] = mv.querySelector('[slot="hotspot-' + b.n + '"]');
  });
  var order = D.rows.filter(function (b) { return b.tier !== 'off'; })
    .map(function (b) { return b.n; }).sort(function (a, b) { return a - b; });
  // the city on the stage and the one asked for; a swap runs while they differ. The plant has one city
  var CITIES = D.cities, shown = 'source', want = CITIES && atlasCityRead(city) === 'tests' ? 'tests' : 'source', held = null, failed = false;
  var switches = Array.prototype.slice.call(root.querySelectorAll('[data-city]'));
  if (CITIES) CITIES.source.rows = Object.fromEntries(D.rows.map(function (b) { return [b.n, { h: b.h, top: b.top, cap: b.cap, centre: b.centre, boxes: b.boxes }]; }));
  function idle() { return '<p class="hint">' + D.hint + '</p>'; }

  // ---- the dress: every material recomputed from the page's tokens, in linear light ----
  var TOK = { paper: '--paper', paper2: '--paper-2', ink: '--ink', soft: '--ink-soft', faint: '--ink-faint',
    line: '--line', accent: '--accent', red: '--red', redHatch: '--red-hatch', green: '--green', halo: '--halo' };
  function palette() {
    var c = { black: [0, 0, 0] };
    Object.keys(TOK).forEach(function (k) { c[k] = tokenRgb(tokColor(TOK[k])); });
    c.redHatch = c.redHatch || c.red;
    c.green = c.green || c.accent;
    // --halo is an rgba: its color rides alone, the depth comes from D.M.lit's own factors
    c.halo = c.halo || c.accent;
    return c;
  }
  function frameOf(n) {
    var r = D.M.frames.filter(function (f) { return f[0] === n; })[0];
    return r ? pal[lane === 'light' ? r[2] : r[1]] : pal.ink;
  }
  function retint() {
    pal = palette();
    var rows = cityDress(pal, D.M, lane).map(function (row) {
      return litN !== null && row[0] === 'frame-' + litN ? [row[0], pal.accent, 1] : row;
    });
    return paint(mv, rows);
  }
  // a member drawn hot: its frame takes the accent
  function light(n, hot) {
    if (n === null || !pal) return;
    void paint(mv, [['frame-' + n, hot ? pal.accent : frameOf(n), 1]]);
  }

  // ---- reading ----
  function fmt(v) { return String(v).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ','); }
  function plural(n) { return n === 1 ? ' file' : ' files'; }
  // the light lane's sentence: sheet 7A's own numbers, unrounded
  function survey(b) {
    var sv = D.survey[b.n];
    if (sv.cat === 'z') return 'no mass — nothing to light';
    if (sv.cat === 'n') return 'FULL SHADOW — no suite';
    if (sv.cat === 'e') return 'e2e light only — no meter reads it';
    if (sv.cat === 'u') return 'tests run — no meter attaches';
    var s = 'suite lights ' + sv.ext + '% of the source';
    if (sv.line != null) s += ' · line ' + sv.line;
    if (sv.branch != null) s += ' · branch ' + sv.branch;
    if (sv.func != null) s += ' · func ' + sv.func;
    return sv.ext ? s : s + ' — the lamp is lit, pointed elsewhere';
  }
  function describe(b) {
    var line = D.distText[b.dist] + ' · ' + D.tierText[b.tier] + ' — '
      + (b.sf ? fmt(b.sl) + ' src sloc in ' + b.sf + plural(b.sf) : 'no authored source');
    if (b.pf) line += (D.plant ? ' · spec annex ' : ' · tests ') + fmt(b.pl) + ' sloc in ' + b.pf + plural(b.pf);
    else if (shown === 'tests') line += ' · no spec file';
    var tail = lane === 'light' ? '<p class="lamp">' + survey(b) + '</p>' : '';
    // a published package opens into rooms on its family's slice
    if (D.slices[b.n]) tail += '<p class="hint">' + D.slices[b.n] + '</p>';
    return '<div class="id"><h3><span class="n">' + b.n + '</span>' + b.name + '</h3>'
      + '<p class="ledger">' + line + '</p></div><div class="txt"><p class="note">'
      + (D.notes[b.n] || '') + '</p>' + tail + '</div>';
  }
  function show(n) {
    if (n === litN) return;
    if (litN !== null) light(litN, false);
    litN = n;
    if (litN !== null) light(litN, true);
    info.innerHTML = litN === null ? idle() : describe(byN[litN]);
  }
  // a member number, or null for anything that names none
  function member(v) {
    var n = v === null || v === undefined || v === '' ? NaN : Number(v);
    return byN[n] ? n : null;
  }

  // ---- the camera ----
  function vec(p) { return p[0] + 'm ' + p[1] + 'm ' + p[2] + 'm'; }
  // a landing model takes the viewer's camera back to its attributes, so a move made while one loads is held for it too
  function aim(prop, value) { mv[prop] = value; if (held) held[prop] = value; }
  function settle() { if (reduce.matches) mv.jumpCameraToGoal(); }
  // a pin from the url or the keyboard brings its member in; a clear goes back to the home target and field
  function frame(n) {
    if (n === null) {
      aim('cameraTarget', ${JSON.stringify(HOME_TARGET)});
      aim('fieldOfView', D.home.fov + 'deg');
    } else {
      homed = false;
      aim('cameraTarget', vec(byN[n].centre));
      aim('fieldOfView', Math.min(mv.getFieldOfView(), D.home.pin) + 'deg');
    }
    settle();
  }
  function turnTo(az) {
    var o = mv.getCameraOrbit();
    aim('cameraOrbit', az + 'deg ${ISO_POLAR}deg ' + o.radius + 'm');
    settle();
  }
  // the home radius frames the plan's diagonal at this stage's aspect; the viewer widens a narrow stage's field itself
  function home() {
    var r = mv.getBoundingClientRect(), tv = Math.tan(homeFov * Math.PI / 360);
    fitAt = sizeOf();
    homeR = Math.max(D.home.span[0] / ((r.width / r.height) * tv), D.home.span[1] / tv);
    aim('cameraOrbit', ${JSON.stringify(`${CORNERS[0]}deg ${ISO_POLAR}deg `)} + homeR + 'm');
    settle();
  }
  function sizeOf() { return mv.clientWidth + 'x' + mv.clientHeight; }
  // the viewer widens the field itself on a narrow stage, so the home field is read back at this size before the radius is fit
  function refit(jump) {
    var k = ++refits;
    fitting = nextFrames(2).then(function () {
      if (k !== refits) return undefined;
      mv.fieldOfView = D.home.fov + 'deg';
      mv.jumpCameraToGoal();
      return nextFrames(2);
    }).then(function () {
      if (k !== refits) return;
      homeFov = mv.getFieldOfView();
      home();
      homed = true;
      if (jump) mv.jumpCameraToGoal();
    });
    return fitting;
  }
  // how large the city stands against its home pose: the radius and the field of view both zoom
  function scale() {
    var o = mv.getCameraOrbit();
    if (!homeR || !o.radius) return 1;
    return (homeR * Math.tan(homeFov * Math.PI / 360)) / (o.radius * Math.tan(mv.getFieldOfView() * Math.PI / 360));
  }
  // css px per model unit on screen: the hatch and the strokes are drawn for PX of them at home
  function density() {
    var o = mv.getCameraOrbit();
    if (!o.radius) return 1;
    return (mv.getBoundingClientRect().height / 2) / (o.radius * Math.tan(mv.getFieldOfView() * Math.PI / 360));
  }
  function onCamera() {
    stage.classList.toggle('far', density() < D.home.dots);
    var o = mv.getCameraOrbit(), az = ((o.theta * 180 / Math.PI) % 360 + 360) % 360;
    corners.forEach(function (c) {
      var d = Math.abs(az - Number(c.getAttribute('data-az')));
      c.setAttribute('aria-pressed', String(Math.min(d, 360 - d) < 0.5));
    });
  }

  // ---- the rise: one clock for the pose, the pins riding it, and the controls that read it ----
  function grown(at, span) { return 0.001 + 0.999 * Math.min(1, Math.max(0, (at - span[0]) / (span[1] - span[0]))); }
  function pinAt(b) {
    var y = b.h * grown(t, b.rise) + (D.crowns ? (b.top - b.h) * grown(t, D.crowns) : 0) + D.lift;
    return b.cap[0] + 'm ' + y.toFixed(3) + 'm ' + b.cap[2] + 'm';
  }
  function pose(next) {
    t = Math.min(END, Math.max(0, next));
    // a hair short of the end: three clamps a LoopOnce action that reaches it, and a clamped action ignores later seeks
    if (loaded) mv.currentTime = Math.min(t, END - 1e-4);
    slider.value = String(t);
    play.textContent = t >= END ? 'GROUND' : 'RAISE';
    D.rows.forEach(function (b) { mv.updateHotspot({ name: 'hotspot-' + b.n, position: pinAt(b) }); });
  }
  function stop() {
    if (clock) cancelAnimationFrame(clock);
    clock = 0;
  }
  // forward or back at the clip's own speed; reduced motion lands at once
  function run(to) {
    stop();
    if (reduce.matches) { pose(to); return; }
    var dir = to > t ? 1 : -1, last = performance.now();
    function tick(now) {
      clock = 0;
      var next = t + dir * (now - last) / 1000;
      last = now;
      if (dir > 0 ? next >= to : next <= to) { pose(to); return; }
      pose(next);
      clock = requestAnimationFrame(tick);
    }
    clock = requestAnimationFrame(tick);
  }

  // ---- the two cities: one stage, one camera, one pin; the model, the rows' geometry and the key swap ----
  // everything read off a city's plan, taken before its model shows
  function dress(name, served) {
    var C = CITIES[name];
    shown = name;
    D.rows.forEach(function (b) { Object.assign(b, C.rows[b.n]); });
    D.legend = C.legend;
    D.hint = C.hint;
    mv.alt = C.alt;
    // the page is served with the source city's key, and a boot keeps what it was served
    if (!served) legend.innerHTML = D.legend[lane];
    info.innerHTML = litN === null ? idle() : describe(byN[litN]);
  }
  function mark() { switches.forEach(function (s) { s.setAttribute('aria-pressed', String(s.getAttribute('data-city') === want)); }); }
  function hold() {
    held = { cameraOrbit: mv.getCameraOrbit().toString(), cameraTarget: mv.getCameraTarget().toString(), fieldOfView: mv.getFieldOfView() + 'deg' };
  }
  function swap() {
    hold();
    loaded = false;
    stage.setAttribute('aria-busy', 'true');
    mv.src = CITIES[want].src;
  }
  // a second press while a model loads only moves the wish: the landing model answers it
  function toCity(name) {
    if (!CITIES || name === want) return false;
    want = name;
    failed = false;
    mark();
    if (loaded) swap();
    return true;
  }
  function landed() {
    var to = mv.src === CITIES.tests.src ? 'tests' : 'source';
    Object.keys(held).forEach(function (k) { mv[k] = held[k]; });
    mv.jumpCameraToGoal();
    held = null;
    loaded = true;
    dress(to);
    mv.play({ repetitions: 1 });
    mv.pause();
    pose(t);
    if (want !== to) { swap(); return; }
    stage.removeAttribute('aria-busy');
    void retint().then(onCamera);
  }
  // a model that cannot load leaves the city that stands, in the key, the switch and the url
  function lost() {
    if (!held || failed) return;
    failed = true;
    want = shown;
    mark();
    atlasCityPush(mv, pinN === null ? null : String(pinN), want === 'source' ? null : want);
    mv.src = CITIES[shown].src;
  }

  // ---- pins: one tab stop, on the pinned member or the first ----
  function rove() {
    var stop = pinN !== null ? pinN : order[0];
    order.forEach(function (k) { pins[k].tabIndex = k === stop ? 0 : -1; });
  }
  // idempotent, so the url's echo of a pick lands on a no-op
  function pin(n) {
    if (n === pinN) return false;
    pinN = n;
    D.rows.forEach(function (b) {
      pins[b.n].classList.toggle('on', b.n === n);
      pins[b.n].setAttribute('aria-pressed', String(b.n === n));
    });
    parts.light(n);
    rove();
    show(n);
    return true;
  }
  // a tap pins; the pinned member or the ground clears it, and the url follows
  function tap(n) {
    var next = n === pinN ? null : n;
    if (!pin(next)) return;
    atlasFocusPush(mv, next === null ? null : String(next));
  }
  // the keyboard's pin also frames, and carries the focus along the pins
  function key(n) {
    var was = pinN, focused = document.activeElement && document.activeElement.classList.contains('cs-pin');
    tap(n);
    if (pinN === was) return;
    frame(pinN);
    if (focused && pinN !== null) pins[pinN].focus();
  }

  // ---- picking: model-viewer's own hit test, against the island's boxes ----
  function pick(e) {
    var hit = mv.positionAndNormalFromPoint(e.clientX, e.clientY);
    if (!hit) return null;
    var p = hit.position;
    for (var i = 0; i < D.rows.length; i++) {
      var bx = D.rows[i].boxes;
      for (var j = 0; j < bx.length; j++) {
        var q = bx[j];
        if (p.x >= q[0] && p.x <= q[3] && p.y >= q[1] && p.y <= q[4] && p.z >= q[2] && p.z <= q[5]) return D.rows[i].n;
      }
    }
    return null;
  }
  var down = null;
  on(mv, 'pointerdown', function (e) { down = { x: e.clientX, y: e.clientY, moved: 0 }; });
  on(mv, 'pointermove', function (e) {
    if (down && e.buttons) {
      down.moved = Math.max(down.moved, Math.hypot(e.clientX - down.x, e.clientY - down.y));
      return;
    }
    // hover is a reading aid, not a fight with the camera: not mid-drag, not under a finger
    if (e.pointerType === 'touch' || !loaded || raf) return;
    // a pin reads its own member, never the mass behind it
    if (e.target.closest && e.target.closest('.cs-pin')) return;
    var cx = e.clientX, cy = e.clientY;
    raf = requestAnimationFrame(function () {
      raf = 0;
      var n = pick({ clientX: cx, clientY: cy });
      stage.classList.toggle('over', n !== null);
      show(n !== null ? n : pinN);
    });
  });
  on(mv, 'pointerup', function (e) {
    var d = down;
    down = null;
    if (!d || d.moved >= 4 || !loaded || e.target !== mv) return;
    tap(pick(e));
  });
  on(mv, 'pointerleave', function () {
    stage.classList.remove('over');
    show(pinN);
  });
  // a chip pins and frames its member, as a pin pressed from the keyboard does
  var parts = partsPanel(root, 'cs-parts', on, key);
  D.rows.forEach(function (b) {
    var n = b.n;
    on(pins[n], 'click', function (e) {
      tap(n);
      // a pin pressed from the keyboard frames its member, as the arrows do
      if (e.detail === 0 && pinN !== null) frame(pinN);
    });
    on(pins[n], 'pointerenter', function () {
      cancelAnimationFrame(raf);
      raf = 0;
      show(n);
    });
  });
  pinKeys(stage, on, {
    step: function (d) { key(walk(order, pinN, d)); },
    enter: function (e) {
      if (e.target && e.target.closest && e.target.closest('.cs-pin, .cs-parts')) return false;
      key(litN !== null ? litN : pinN !== null ? pinN : order[0]);
      return true;
    },
    escape: function () { if (pinN === null) return false; key(pinN); return true; },
  });
  wheelGate(stage, on);
  corners.forEach(function (c) { on(c, 'click', function () { turnTo(Number(c.getAttribute('data-az'))); }); });
  on(reset, 'click', function () {
    frame(null);
    if (sizeOf() !== fitAt) { void refit(false); return; }
    home();
    homed = true;
  });
  on(laneBox, 'change', function () {
    lane = laneBox.checked ? 'light' : 'tier';
    mv.variantName = lane === 'light' ? 'test-light' : null;
    legend.innerHTML = D.legend[lane];
    info.innerHTML = litN === null ? idle() : describe(byN[litN]);
    void retint();
  });
  switches.forEach(function (s) {
    on(s, 'click', function () {
      if (toCity(s.getAttribute('data-city'))) atlasCityPush(mv, pinN === null ? null : String(pinN), want === 'source' ? null : want);
    });
  });
  on(play, 'click', function () { run(t >= END ? 0 : END); });
  on(slider, 'input', function () { stop(); pose(Number(slider.value)); });
  on(mv, 'camera-change', function (e) {
    if (e.detail && e.detail.source === 'user-interaction') {
      homed = false;
      if (held) hold();
    }
    onCamera();
  });
  // a stage that changes size, the parts panel's strip included, refits a camera still at home
  var resized = new ResizeObserver(function () {
    if (loaded && homed && sizeOf() !== fitAt) void refit(true);
  });
  resized.observe(mv);
  on(window, 'resize', onCamera);
  var themeOff = onTheme(retint, on);

  var ready = new Promise(function (resolve) {
    function boot() {
      loaded = true;
      homeFov = mv.getFieldOfView();
      home();
      homed = pinN === null;
      mv.jumpCameraToGoal();
      // LoopOnce, so the clip's last frame is the raised city rather than a wrap to the ground
      mv.play({ repetitions: 1 });
      mv.pause();
      play.disabled = false;
      slider.disabled = false;
      pose(t);
      onCamera();
      revealPainted(mv, retint).then(resolve);
    }
    if (mv.loaded) boot();
    var booted = mv.loaded;
    on(mv, 'load', function () {
      if (held) landed();
      else if (!booted) { booted = true; boot(); if (want !== shown) swap(); }
    });
    on(mv, 'error', lost);
  });
  if (CITIES) {
    dress(want, want === 'source');
    mark();
    mv.src = CITIES[want].src;
  } else info.innerHTML = idle();
  rove();
  pin(member(atlasFocusRead(focus)));
  if (pinN !== null) frame(pinN);

  // verification hook: the pose, the pin, the lane, and a clean frame for the card photograph
  window.__cityScene = {
    ready: ready,
    plant: D.plant,
    city: function () { return shown; },
    busy: function () { return !loaded; },
    pinned: function () { return pinN; },
    hovered: function () { return litN; },
    lane: function () { return lane; },
    layers: function () { return laidN; },
    orbit: function () { return mv.getCameraOrbit().toString(); },
    fov: function () { return mv.getFieldOfView(); },
    scale: scale,
    density: density,
    target: function () { return mv.getCameraTarget().toString(); },
    panel: function () { return info.textContent; },
    pick: function (x, y) { return pick({ clientX: x, clientY: y }); },
    animations: function () { return mv.availableAnimations; },
    time: function () { return t; },
    pose: function (v) { stop(); pose(v); },
    // hidden, the panel gives its strip back; the promise settles when the camera has refit the full stage
    photo: function () {
      Array.prototype.forEach.call(mv.querySelectorAll('[slot^="hotspot-"]'), function (el) { el.style.visibility = 'hidden'; });
      parts.hide();
      return nextFrames(2).then(function () { return fitting; }).then(function () { return nextFrames(3); });
    },
  };

  return {
    select: function (n, name) {
      toCity(name === 'tests' ? 'tests' : 'source');
      if (pin(member(n))) frame(pinN);
    },
    dispose: function () {
      stop();
      refits += 1;
      resized.disconnect();
      parts.dispose();
      if (raf) cancelAnimationFrame(raf);
      themeOff();
      ac.abort();
      delete window.__cityScene;
    },
  };
`;

/** emit-app.mjs writes this to app/src/generated/city-init.js. */
export function cityInitModule() {
  return `// GENERATED by www/atlas.lit-ui-router.dev/generator/city-scene.mjs — do not edit.
// Sheet 7's city in the round: wires the fragment's <model-viewer> to its lane, corners
// and pins once the routed state has loaded the element; returns { dispose, select }.
export async function initCity(root, viewer, focus, city) {
${BODY}}
`;
}

export const CITY_INIT_DTS = `// GENERATED by www/atlas.lit-ui-router.dev/generator/emit-app.mjs — do not edit.
/** The wired model: its teardown, and the pin and the city the url carries as \`focus\` and \`city\`. */
export interface CityScene {
  dispose(): void;
  /** Pins member \`n\`; null, or a number no member carries, clears the pin. \`city\` 'tests' shows the test city, anything else the source. */
  select(n: number | null, city: string | null): void;
}
/** Wires the model inside \`root\`, opening on the \`focus\` pin in \`city\`.
 *  Undefined when there was nothing to wire — no plate, or no viewer. */
export declare function initCity(
  root: Element,
  viewer: unknown,
  focus: string | null,
  city: string | null,
): Promise<CityScene | undefined>;
`;

const pct = (v) => Math.round(v * 100);
// The basis notes: running prose under the stage, present state only, one note per concern.
// The plant sheet adds PLANT after HATCH.
const BASIS_NOTES = (plant) => [
  ['BASIS', `${plant ? 'The' : 'The source'} model masses sheet 7's exact geometry: every footprint, height, and position comes from <code>generator/sheet7.mjs</code>'s <code>CITY</code> export, derived from <code>data/census-city.json</code> (${BASIS}). <code>generator/city-glb.mjs</code> compiles it into one glTF binary (<code>${plant ? PLANT_GLB : CITY_GLB}</code>) at 1 plan unit per model unit, with a node per mass${plant ? ', per annex, and per plant' : ''}, so the 3D masses cannot drift from the flat plate. ${plant ? '' : 'The ground sheet 7 gives each spec annex stands empty here: the annexes are the test city. '}<code>@google/model-viewer</code> ${MV_VERSION} and the model load only on this page,${plant ? '' : ` the test city's model (<code>${TESTS_GLB}</code>) only when TESTS is picked,`} and the viewer renders only during motion.`],
  ...(plant ? [] : [
    ['SCALES', `SOURCE and TESTS are 2 cities drawn on different scales, so bulk does not compare across the switch: a test block the size of a source mass does not hold the same code. A source mass covers ground in proportion to its member's sloc and rises 3 units per authored file. A test lot covers ${LOT_SHARE}% of the ground sheet 7 gives the member's annex, and a block on it rises ${TEST_CITY.rise}·√sloc. The panel's line counts compare: ${SLOC.source} sloc of source against ${SLOC.tests} of tests.`],
    ['TEST CITY', `Each lot is its member's sheet 7 annex at ${TEST_CITY.lot} of the side, centered where the member's source mass stands and cut into 1 block per spec file as a squarified plan: ${BLOCKS.length.toLocaleString('en-US')} blocks on ${ANNEXES} lots, sized from <code>data/census-files.json</code>. A block's share of its lot is its file's share of the member's test sloc, counting a file under ${TEST_CITY.share} sloc as ${TEST_CITY.share}, and about ${TEST_CITY.gap} units part it from its neighbors. Its height has a floor of ${TEST_CITY.min} units, and the tallest stands ${TALLEST}. ${MOVED.length} lots stand off their mass's center, clear of a larger neighbor: ${MOVED.slice(0, -1).join(', ')}, and ${MOVED.at(-1)}. The ${EMPTIES} members with no spec file keep an empty lot, outlined at the size of their source footprint on the same scale. A lot's outline takes its member's gate tier; the blocks share 1 paper and 1 hatch.`],
  ]),
  ['PAPER', `Masses match the flat plates' graphic rules: opaque faces occlude what stands behind them, caps take the tier's fill, and walls take <code>--paper-2</code> stone tinted ${pct(TINT)}% toward the tier's hue and graded slightly darker toward the base. Materials are unlit and baked in the vellum palette, then recomputed from CSS tokens on load and on theme changes so cyanotype renders on navy paper. Each frame strokes the tier's edge color from the plate ladder (red, accent, <code>--line</code>, soft, ink) as strips on both faces along each edge.`],
  ['HATCH', `Hatching sits in world space: a pattern tile repeats over the +x and −z walls at ${HATCH.hx.sp} CSS px across the rake at home zoom, scaling naturally as the camera moves in. Gate severity sets the rake: halt and PR hatches run opposite to neutral, and halt caps fill red. The <code>pr</code> and <code>late</code> tiers carry sheet 7's roof wash, taking the side hatch on the cap. The <code>off</code> tier draws frame-only because it has no mass.`],
  ...(plant ? [['PLANT', `Each massed member carries a Factorio-inspired working plant driven by its census row, positioned at the roof corners clear of the center pin. Stacks line the west edge—1 per 10 authored files up to 4—sized by footprint and banded in the tier's edge color. Tanks line the north edge from the northeast corner (1 at 150 sloc, 2 at 600, 3 at 1,800, as many as fit), joined by a header pipe, with 1 vent per 5 files (up to 6) in the remaining space. Footprints ≥45 units add an east-edge portal gantry; ≥28 units add a catwalk rail. Walls ≥20 units add an east-face riser (2 at ≥60), and masses ≥40 units add perimeter decks every ${PLANT_RULES.deckEvery} units. Spec annexes connect via a pipe rack and carry 3 module lamps lit green by sheet 7A's line coverage (3 at ≥95%, 2 at ≥85%, 1 below or unmetered, 0 with no suite). Layout choices such as vent cells use a seed from the member's name for deterministic builds. Solids are 1 or 2 boxes (octagons for stacks and tanks), merged per material on each roof and shaded top to base.`]] : []),
  ['CAMERA', `Perspective at a ${HOME_FOV}° field of view keeps verticals nearly parallel so the city reads like the isometric plates. The camera orbits freely with damping, and 4 buttons snap to the true diagonals (${CORNERS.join('°, ')}° at the 54.736° isometric polar angle), jumping immediately under <code>prefers-reduced-motion</code>.${plant ? '' : ' SOURCE ⇄ TESTS keeps the camera, the pin, and the lane where they are, and the URL carries the city as <code>?city=tests</code>.'} Plain scrolling moves the page; wheel zoom activates after clicking or tapping the plate.`],
  ['LETTERING', `Each member carries a numbered pin matching sheet 7 over its ${plant ? 'plant' : 'cap, or over the block at the middle of its lot,'} in the page's data face and colors. When the plan shrinks below ${pct(DOTS)}% of its home size on desktop, unpinned pins collapse to dots so distant and phone-sized views stay legible. District names sit on their ground plates, and the reading panel prints the matching schedule row.`],
  ['RISE', `${plant ? 'The model carries' : 'Each model carries'} one animation clip, <code>rise</code> (${RISE_SECONDS} s): ${plant ? 'masses and annexes' : 'masses, or the blocks of a lot,'} rise in sheet 7's schedule order, district by district${plant ? ', with plants growing onto their roofs over the final 0.4 s' : ''}. The plate opens raised and never auto-plays. RAISE ⇄ GROUND runs the clip and the slider scrubs it with pins tracking the roofs; under <code>prefers-reduced-motion</code> the button snaps immediately.`],
  ['TEST LIGHT', `${plant ? "The model's" : "Each model's"} <code>test-light</code> variant relights the same geometry from <code>data/census-shadow.json</code> (${SURVEY_META.basis}), with ${SURVEY_META.metered} members metered by their own test suites at the same ref. Every mass requires a matching survey row; any missing row fails the build.`],
  ['POLARITY', `Polarity matches sheet 7A: covered source is LIT, unloaded source is SHADOW, and ${plant ? 'the spec annex is the LAMP' : `a spec file is a LAMP. The lane is therefore close to uniform in the test city: the survey meters source, never a test, so every block takes the one lamp stone, outlined in that stone darkened${BARE.length ? `, save ${BARE.join(' and ')}, whose member the survey records with no suite` : ''}`}. Each metered mass splits along its footprint—the lit slab (side × metered extent from the east${plant ? ' annex' : ''} side) steps through line-coverage tints, while the shadow slab uses sheet 7A's black wash blended toward black rather than <code>--ink</code> so shadows stay dark in cyanotype.`],
];

/** A plate: style, section and the JSON island — no init script. */
function markup(plant) {
  const meta = plant ? PLANT_META : CITY_META;
  const data = island(plant);
  // swatch fills follow the same tints the model uses, in page tokens
  const HUE = { red: '--red', accent: '--accent', halo: '--accent', soft: '--ink-soft',
    ink: '--ink', faint: '--ink-faint', black: '#000' };
  const swatch = (k, t) => {
    const hue = HUE[t.hue];
    const paint = hue.startsWith('--') ? `var(${hue})` : hue;
    return `.cs-legend .sw-${k} { background: color-mix(in srgb, ${paint} ${Math.round(t.f * 100)}%, var(--paper)); }`;
  };
  // A tier key draws what a tier's wall draws: the cap's stone with the tier's hue a breath
  // in, and the side's hatch over it at the side's own rake.
  const STROKE = { line: '--line', soft: '--ink-soft', redHatch: '--red-hatch', accent: '--accent', ink: '--ink' };
  const tierSwatch = (k) => {
    const f = FACES[k];
    const h = HATCH[f.a[1]];
    const stone = f.cap[0] === 'red'
      ? 'var(--red)'
      : `color-mix(in srgb, var(${HUE[TIERS[k].hue]}) ${Math.round(TIERS[k].f * TINT * 100)}%, var(--${f.cap[0] === 'paper2' ? 'paper-2' : 'paper'}))`;
    const ink = `color-mix(in srgb, var(${STROKE[h.tok]}) ${Math.round(h.a * 100)}%, transparent)`;
    const rake = h.rake > 0 ? 135 : 45;
    return `.cs-legend .sw-${k} { background: repeating-linear-gradient(${rake}deg, ${ink} 0 1px, transparent 1px ${h.sp}px), ${stone}; }`;
  };
  const swatchCss = LEGEND.map(([k]) => tierSwatch(k))
    .concat(LIGHT_LEGEND.map(([k]) => swatch(k, LIT[k]))).join('\n');
  const r4 = (p) => p.map((v) => `${v}m`).join(' ');
  const pins = data.rows.map((b) =>
    `        <button type="button" class="cs-pin" slot="hotspot-${b.n}" data-position="${r4(b.cap)}" data-normal="0m 1m 0m" aria-pressed="false" tabindex="-1" aria-label="Member ${b.n}, ${b.name}">${b.n}</button>`).join('\n');
  const labels = data.districts.map((d) =>
    `        <span class="cs-dist" slot="hotspot-district-${d.d}" data-position="${r4(d.at)}" data-normal="0m 1m 0m" aria-hidden="true">${DIST_LABEL[d.d]}</span>`).join('\n');

  return `<style>${CSS}
${swatchCss}${plant ? '' : TWO_CSS}</style>
<section class="sheet cs" id="${meta.id}-scene" aria-label="${plant ? 'The Working City in the round—sheet 7 in 3 dimensions, each mass crowned by a working plant' : 'The City in the round—sheet 7 in 3 dimensions'}, with a second material lane relighting it from sheet 7A's shadow survey">
  <div class="sheet-head"><span class="proj">${PROJECT_MARK} — INTERACTIVE PLATE</span><span class="shno">${meta.head} · REV ${meta.rev}</span></div>
  <h1 class="sheet-title">${articleTitle(meta.title)}</h1>
  <p class="sheet-sub">${meta.sub}</p>
  <div class="cs-frame fillable" id="cs-frame"><button type="button" class="fill" data-fill aria-label="Enlarge this figure, or leave it"></button>
    <div class="cs-bar">
      <div class="cs-legend">
        ${(plant ? data : data.cities.source).legend.tier}
      </div>
      <div class="cs-ctl">
        <span class="mouse">DRAG TO ORBIT · HOVER TO READ · TAP TO PIN · ← → STEP · ENTER PINS · ESC CLEARS</span><span class="touch">A FINGER ACROSS ORBITS · PINCH TO ZOOM · TAP TO PIN</span>
        <span class="grp" role="group" aria-label="Camera corner">
${CORNERS.map((az, i) => `          <button type="button" data-az="${az}" aria-pressed="${i === 0}">${az}°</button>`).join('\n')}
        </span>
${plant ? '' : `        <span class="grp" role="group" aria-label="Which city">
          <button type="button" data-city="source" aria-pressed="true">SOURCE</button>
          <button type="button" data-city="tests" aria-pressed="false">TESTS</button>
        </span>
`}        <label><input type="checkbox" id="cs-lane"> TEST LIGHT</label>
        <button type="button" id="cs-play" disabled>GROUND</button>
        <label>GROUND <input type="range" id="cs-t" min="0" max="${RISE_SECONDS}" step="0.01" value="${RISE_SECONDS}" disabled aria-label="The rise, from the ground to the raised city"> RAISED</label>
        <button type="button" id="cs-reset">RESET</button>
      </div>
    </div>
    <div class="cs-stage" style="--plan-aspect: ${planAspect(data.home.span)}">
      <model-viewer id="cs-viewer" class="cs-view"${plant ? ` src="${BASE}${PLANT_GLB}"` : ''} loading="eager" reveal="manual" camera-controls disable-tap touch-action="pan-y" interaction-prompt="none" camera-orbit="${orbitAt(CORNERS[0])}" camera-target="${HOME_TARGET}" max-camera-orbit="Infinity 88deg 160%" ${fovAttrs} tone-mapping="none" exposure="1" shadow-intensity="0" animation-name="rise" alt="${plant ? ALTS.plant : ALTS.source}">
${pins}
${labels}
      </model-viewer>
${partsMarkup('cs-parts', 'Members', partsItems(data), data.rows.length)}
    </div>
    <aside class="cs-info" id="cs-info" aria-live="polite"></aside>
  </div>
  <div class="cs-basis">
${BASIS_NOTES(plant).map(([k, v]) => `    <p><strong>${k}</strong> ${v}</p>`).join('\n')}
  </div>
</section>
<script type="application/json" id="cs-city">${json(data)}</script>`;
}

/** The measured city's plate. */
export const cityMarkup = () => markup(false);

/** The working city's plate: the same plate with its plants raised. */
export const plantMarkup = () => markup(true);
