import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TOTAL, TOTAL_WORDS } from './chrome.mjs';
import { sheet1 } from './sheet1.mjs';
import { sheet1a, SHEET1A_VERDICT } from './sheet1a.mjs';
import { loopWalkedSection, sheet1i } from './sheet1i.mjs';
import { sheet2 } from './sheet2.mjs';
import { sheet2a, SHEET2A_VERDICT } from './sheet2a.mjs';
import { sheet2b, sheet2bPage, SHEET2B_VERDICT } from './sheet2b.mjs';
import { sheet2c, SHEET2C_SCALE, SHEET2C_VERDICT } from './sheet2c.mjs';
import { sheet2e, SHEET2E_SCALE, SHEET2E_VERDICT } from './sheet2e.mjs';
import { sheet2f, SHEET2F_SCALE, SHEET2F_VERDICT } from './sheet2f.mjs';
import { sheet2g, SHEET2G_SCALE, SHEET2G_VERDICT } from './sheet2g.mjs';
import { BUILDS_VERDICT } from './builds-scene.mjs';
import { sheet3 } from './sheet3.mjs';
import { sheet3a, SHEET3A_VERDICT } from './sheet3a.mjs';
import { sheet3b, SHEET3B_VERDICT } from './sheet3b.mjs';
import { sheet4, SHEET4_VERDICT } from './sheet4.mjs';
import { sheet5 } from './sheet5.mjs';
import { sheet6 } from './sheet6.mjs';
import { sheet7, SHEET7_VERDICT } from './sheet7.mjs';
import { sheet7a, SURVEY_META } from './sheet7a.mjs';
import { sheet7b, SHEET7B_VERDICT } from './sheet7b.mjs';
import { sheet8, SHEET8_VERDICT, SHEET8_TIMES } from './sheet8.mjs';
import { sheet9, SHEET9_VERDICT } from './sheet9.mjs';
import { sheet10, SHEET10_VERDICT, SHEET10_CORE_SHARE, SHEET10_ROUTER_SHARE } from './sheet10.mjs';
import { sheet11, SHEET11_VERDICT } from './sheet11.mjs';
import { sheet12, PHANTOM_PCT } from './sheet12.mjs';
import { register12iSection, sheet12i } from './sheet12i.mjs';
import { sheet13, SHEET13_VERDICT } from './sheet13.mjs';
import { sheet14, SHEET14_VERDICT } from './sheet14.mjs';
import { sheetA1 } from './sheetA1.mjs';
import { sheetA2 } from './sheetA2.mjs';
import { sheetA3, SHEETA3_VERDICT } from './sheetA3.mjs';
import { sheetA4, SHEETA4_VERDICT } from './sheetA4.mjs';
import { sheetA5, SHEETA5_VERDICT } from './sheetA5.mjs';
import { sheetA6, SHEETA6_VERDICT } from './sheetA6.mjs';
import { PIPELINE_VERDICT, pipelineSection, sheetA2i } from './pipeline-graph.mjs';
import { ATLAS } from './census-atlas.mjs';
import { LOOP } from './loop-walk.mjs';
import { emitApp } from './emit-app.mjs';
import { href, slugOfTitle } from '../app/src/routes.ts';
import { SLICES } from './slice-glb.mjs';
import { link, npmUrl, dayOf } from './helpers.mjs';

const OUT = process.argv[2];
if (!OUT) throw new Error('usage: node build.mjs <outdir>');
mkdirSync(OUT, { recursive: true });

const sheets = [sheet1, sheet1a, sheet2, sheet2a, sheet2c, sheet2e, sheet2f, sheet2g, sheet3, sheet3a, sheet3b, sheet4, sheet5, sheet6, sheet7, sheet7a, sheet7b, sheet8, sheet9, sheet10, sheet11, sheet12, sheet13, sheet14];
// The interactive lanes with a plate of their own — the plate count on the
// cover and in the README derives here.
const lanes = [sheet1i, sheet2b, sheet12i];
// THE APPENDIX — plates whose subject is the atlas itself rather than the
// codebase. Letter-prefixed ids, deliberately OUTSIDE `sheets`: the ascent
// order, the cover's plate count and the ← / → walk all read that array, and
// an appendix stands at no altitude.
const appendix = [sheetA1, sheetA2, sheetA3, sheetA4, sheetA5, sheetA6];
// The appendix's interactive lane: a plate of its own, and a row in `manifest.appendix`.
const appendixLanes = [sheetA2i];
const PLATES = sheets.length + lanes.length;
if (TOTAL !== Math.max(...sheets.map((s) => Number.parseInt(s.num, 10)))) throw new Error(`build: chrome.mjs TOTAL is ${TOTAL}, and the ascent's highest sheet is ${Math.max(...sheets.map((s) => Number.parseInt(s.num, 10)))}`);
const ALTITUDES = `${TOTAL_WORDS[0].toUpperCase()}${TOTAL_WORDS.slice(1)} altitudes`;
const SITE = 'https://atlas.lit-ui-router.dev';
const sheetPath = ({ num, title }) => href.sheet({ num: String(num), slug: slugOfTitle(title) });
// the colophon's homes: the atlas's files on its branch, each tool's own site
const REPO = 'https://github.com/simshanith/lit-ui-router';
const BRANCH = `${REPO}/tree/www/atlas`;
const atlasFile = (path, kind = 'blob') => `${REPO}/${kind}/www/atlas/www/atlas.lit-ui-router.dev/${path}`;
const HOME = {
  modelViewer: 'https://modelviewer.dev/',
  cytoscape: 'https://js.cytoscape.org/',
  chromium: 'https://www.chromium.org/Home/',
  din: 'https://fonts.adobe.com/fonts/din-2014',
  barlow: 'https://fonts.adobe.com/fonts/barlow-semi-condensed',
  claude: 'https://claude.com/product/overview',
  scc: 'https://github.com/boyter/scc',
  author: 'https://github.com/simshanith',
};

// --- the cover ---
// THE INDEX — [num, ALTITUDE, FORM, FIT VERDICT]. Canonical for both the
// altitude wording and the verdict line: emitApp() maps it onto every manifest
// row, so the routed cards say exactly what this table says.
const verdicts = [
  ['1', 'ONE PACKAGE', 'CLOSED LOOP', 'strong fit — the render cycle is a genuine circuit'],
  ['1A', 'ONE PAGE', 'DIMENSIONED PLAN', SHEET1A_VERDICT],
  ['1i', 'ONE PACKAGE', 'INTERACTIVE CIRCUIT', `sheet 1's circuit with a pointer in it — ${LOOP.stations} stations, ${LOOP.legs} legs, and one click walked in ${LOOP.steps} steps, every step standing on the source lines the plate cites verbatim`],
  ['2', 'COMPANIONS', 'BRICK ASSEMBLY', "exploded, then seated: every coupling is a published stud, on core or on the brick below — and the server takes none of core's"],
  ['2A', 'COMPANIONS', 'COUPLING PLAN', SHEET2A_VERDICT],
  ['2B', 'COMPANIONS, CONTRACTED', 'COUPLING BENCH', SHEET2B_VERDICT],
  ['2C', SHEET2C_SCALE, 'BUILD INSTRUCTIONS', SHEET2C_VERDICT],
  ['2E', SHEET2E_SCALE, 'BUILD INSTRUCTIONS', SHEET2E_VERDICT],
  ['2F', SHEET2F_SCALE, 'BUILD INSTRUCTIONS', SHEET2F_VERDICT],
  ['2G', SHEET2G_SCALE, 'BRICK ASSEMBLY', SHEET2G_VERDICT],
  ['3', 'MONOREPO', 'ISOMETRIC CITY', 'the yard re-massed from sloc × files — gate severity in color: the smallest blocks stop the line; the task-manager inset reads the same plates as 3A, so the two cannot disagree'],
  ['3A', 'TWO TASK MANAGERS', 'COUPLING SCHEMATIC', SHEET3A_VERDICT],
  ['3B', 'CI TASK GRAPH', 'ISOMETRIC GRAPH CITY', SHEET3B_VERDICT],
  ['4', 'ECOSYSTEM', 'MASSED SPINE', SHEET4_VERDICT],
  ['5', 'JS ECOSYSTEM', 'POSITIONED CHART', 'no shared mechanism — position, not edges'],
  ['6', 'EVERYTHING', 'CORE SAMPLE', 'prose outranks pictures; one small column earns its place'],
  ['7', 'MONOREPO, MEASURED', 'MEASURED CITY', SHEET7_VERDICT],
  ['7A', 'MONOREPO, TESTED', 'SHADOW PLAN', `the shadow survey — the tests are the light: where a suite reaches it burns near-full — ${SURVEY_META.metered} members read under their own suites' meters at ${SURVEY_META.sha}, so the light and the census are one measurement`],
  ['7B', 'MONOREPO, RUNNING', 'WORKING CITY', SHEET7B_VERDICT],
  ['8', 'ONE CONSUMER', 'DELIVERED CITY', SHEET8_VERDICT],
  ['9', 'ONE DEPLOY', 'SHIPPED CITY', SHEET9_VERDICT],
  ['10', 'ONE BUNDLE', 'BUNDLED CITY', SHEET10_VERDICT],
  ['11', sheet11.scale, 'ENTRY QUARTERS', SHEET11_VERDICT],
  ['12', 'PR CI GRAPH', 'REGISTER PLATE', `the punched inventory — ${PHANTOM_PCT}% of the graph runs nothing, and the real→real edges that remain are a thin core inside a large node count`],
  ['13', 'WORKSPACE × TIME', 'WEATHERING MAP', SHEET13_VERDICT],
  ['14', 'CITY × COMMONS', 'UPSTREAM WORKS', SHEET14_VERDICT],
  ['12i', 'PR CI GRAPH', 'INTERACTIVE REGISTER', `sheet 12's punchcard with a pointer in it — the whole ci graph carried node by node, real subgraph by default, and one checkbox that floods the ${PHANTOM_PCT}% that runs nothing`],
  ['city', 'MONOREPO, IN THE ROUND', 'REAL 3D CITY IN THE ROUND', "sheet 7's city as 1 glTF binary in Google's model-viewer, written from the plate's computed geometry — opaque paper walls hatched in each tier's rake inside a girding frame, sheet 7A's test light as a second material lane, 1 rise clip from the ground, and a free-orbiting camera with 4 true diagonals"],
];
// The app-only plates in the round: same columns, read into INDEX_BY_NUM.
const appIdx = [
  ['plant', 'THE WORKING CITY, IN THE ROUND', 'REAL 3D CITY IN THE ROUND', "sheet 7's city as 1 glTF binary in Google's model-viewer, each mass crowned by a census-sized working plant — opaque paper walls hatched in each tier's rake inside a girding frame, sheet 7A's test light as a second material lane, and a free-orbiting camera with 4 true diagonals"],
  ['bricks', 'COMPANIONS, IN THE ROUND', 'REAL 3D BRICK ASSEMBLY', "sheet 2's finished model as 1 glTF binary in Google's model-viewer — the same parts on the same 2 ground levels, turned to the sheet's 3 drawn corners, with a half-again-higher explosion clip that lifts stacked bricks off their seats and drops each back down a dashed leader to its stud"],
  ['builds', 'ONE BOX, IN THE ROUND', 'REAL 3D BUILD INSTRUCTIONS', BUILDS_VERDICT],
];
// THE APPENDIX INDEX — same four columns. These rows are NOT in the ascent:
// `appendixIdx` is concatenated for the lookup the app reads.
const appendixIdx = [
  ['A1', 'THE ATLAS ITSELF', 'SPRITE STUDIES', 'meta — building-sprite design research across 15 blocks on one demo member: the working plant wins on path budget and channel independence (applied on sheet 7B), vines layer second, and the ledger roof stays parked for a close-up plate'],
  ['A2', 'THE CENSUS PIPELINE', 'FLOW GRAPH', `meta — the atlas measuring itself: 1 archive, ${ATLAS.stats.probes} probe stations, ${ATLAS.stats.plates} filed plates, and every station, plate, and edge introspected from the generator at build time`],
  ['A2i', 'THE CENSUS PIPELINE', 'INTERACTIVE GRAPH', PIPELINE_VERDICT],
  ['A3', 'THE ATLAS ITSELF', 'ISOMETRIC CITY', SHEETA3_VERDICT],
  ['A4', 'THE ATLAS ITSELF', 'SHIPPED CITY', SHEETA4_VERDICT],
  ['A5', 'THE ATLAS ITSELF', 'DIMENSIONED PLAN', SHEETA5_VERDICT],
  ['A6', 'THE ATLAS ITSELF', 'PAIRED SCHEMATIC', SHEETA6_VERDICT],
];
// the plates in the round, read off the app's own route table: one list for the cover, the colophon, and the README
const ROUND = { city: ['7', '7·3D'], plant: ['7B', '7B·3D'], bricks: ['2', '2·3D'], builds: ['2C', '2C·3D'] };
const APP_ROUTES = readFileSync(new URL('../app/src/routes.ts', import.meta.url), 'utf8');
const ROUND_ROUTES = ['city', ...appIdx.map((row) => row[0])].filter((id) => new RegExp(`name: 'atlas\\.${id}', url: '/${id}\\?`).test(APP_ROUTES));
if (ROUND_ROUTES.length !== Object.keys(ROUND).length || ROUND_ROUTES.some((id) => !ROUND[id])) throw new Error(`build: the prose lists ${Object.keys(ROUND)} in the round, and app/src/routes.ts routes ${ROUND_ROUTES}`);
const listOf = (xs) => `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}`;
const ROUND_SHEETS = listOf(Object.values(ROUND).map(([n]) => n).sort());
const ROUND_IDS = listOf(Object.values(ROUND).map(([, n]) => n).sort());
const ROUND_PATHS = Object.keys(ROUND).map((id) => `\`${id}\``).join(', ');
// the version the interactive lanes bundle, off the app's lockfile
const CYTOSCAPE = JSON.parse(readFileSync(new URL('../app/package-lock.json', import.meta.url), 'utf8')).packages['node_modules/cytoscape']?.version;
if (!CYTOSCAPE) throw new Error('build: app/package-lock.json locks no cytoscape');
/** The row for a sheet number — the app reads its altitude and verdict here. */
const INDEX_BY_NUM = Object.fromEntries([...verdicts, ...appIdx, ...appendixIdx].map((row) => [row[0], { scale: row[1], verdict: row[3] }]));
// The cover's own CSS: the stat bar, the general survey, the prose column and
// the colophon line ride the manifest as `cover.css`.
const surveyCss = `.stat-bar { display: grid; grid-template-columns: repeat(6, 1fr); gap: 1px; border: 1.5px solid var(--ink); margin-block: 22px 26px; margin-inline: 0; background: var(--ink); }
/* two ruled rows on a six-column field: the three one-line facts across the top
   at a third each, the two roster paragraphs at a half each below — nothing
   wraps to a row of its own and no cell is left half-empty */
.stat-bar > div { padding-block: 8px 10px; padding-inline: 16px; background: var(--paper-2); grid-column: span 2; }
.stat-bar > div:nth-child(n+4) { grid-column: span 3; }
@media (max-width: 760px) { .stat-bar { grid-template-columns: 1fr; } .stat-bar > div, .stat-bar > div:nth-child(n+4) { grid-column: auto; } }
.stat-bar .k { display: block; font-family: var(--data); font-size: 9.5px; letter-spacing: 0.16em; color: var(--ink-soft); margin-block-end: 3px; }
.stat-bar .v { font-family: var(--data); font-size: 14.5px; font-variant-numeric: tabular-nums; letter-spacing: 0.04em; }
.survey { border: 1.5px solid var(--ink); margin-block: 0 26px; margin-inline: 0; background: var(--paper); }
.survey h2 { font-family: var(--data); font-weight: 600; font-size: 10.5px; letter-spacing: 0.2em; color: var(--ink-soft);
  padding-block: 8px 7px; padding-inline: 14px; border-block-end: 1.5px solid var(--ink); background: var(--paper-2); }
.survey-tot { display: flex; flex-wrap: wrap; gap: 0; border-block-end: 1.5px solid var(--ink); }
.survey-tot > div { padding-block: 9px 11px; padding-inline: 14px; border-inline-end: 1px solid var(--line); flex: 1 1 auto; }
.survey-tot > div:last-child { border-inline-end: none; }
.survey-tot .k { display: block; font-family: var(--data); font-size: 9.5px; letter-spacing: 0.16em;
  color: var(--ink-soft); margin-block-end: 3px; }
.survey-tot .v { font-family: var(--data); font-size: 17.5px; font-variant-numeric: tabular-nums;
  letter-spacing: 0.03em; }
.survey-tot > div:first-child .v { color: var(--accent); }
.lang { width: 100%; border-collapse: collapse; }
.lang th { font-family: var(--data); font-size: 9.5px; letter-spacing: 0.16em; color: var(--ink-soft);
  text-align: end; padding-block: 7px 6px; padding-inline: 14px; border-block-end: 1px solid var(--line); }
.lang th:first-child { text-align: start; }
.lang .vh { position: absolute; width: 1px; height: 1px; overflow: clip; clip-path: inset(50%); white-space: nowrap; }
.lang td { font-family: var(--data); font-size: 12px; letter-spacing: 0.03em; padding: 5px 14px;
  border-block-end: 1px solid var(--line); text-align: end; font-variant-numeric: tabular-nums; }
.lang td:first-child { text-align: start; letter-spacing: 0.08em; }
.lang .bar { width: 40%; padding-inline-end: 0; }
.lang .bar span { display: block; height: 7px; background: var(--accent); }
.lang tr:last-child td { border-block-end: none; }
.survey .basis { font-family: var(--data); font-size: 10px; letter-spacing: 0.06em; color: var(--ink-faint);
  padding-block: 8px 9px; padding-inline: 14px; border-block-start: 1.5px solid var(--ink); background: var(--paper-2); }
.gal-body p { font-family: var(--prose); font-size: 16px; max-width: 72ch; margin-block-end: 11px; }`;
// SOURCES is a paragraph, not a schedule; the second selector outranks the app's
// `.prose p`, so in the reading column it stays a footnote under the body
const provenanceCss = `.provenance, .prose p.provenance { font-family: var(--prose); font-size: 13.5px;
  line-height: 1.5; color: var(--ink-soft); max-width: 68ch; margin-block: 0 40px; margin-inline: 0; padding: 0 4px; }`;
const coverCss = `${surveyCss}\n${provenanceCss}`;
// --- general survey: every number on the cover comes from www/atlas.lit-ui-router.dev/data/census-files.json ---
// The plate is the checked-in master per-file snapshot census-scc.mjs writes at a named
// ref; the rollup below is census-overview.mjs's group-by-language query, recomputed here.
// Deliberately wider than any sheet (JSON, Markdown, config all count) and deliberately
// main, not this branch: the atlas's own drawings are a self-portrait, and appendix A3
// measures that on sheet 7's ruler from data/survey-self.json, and A4 its deploy on
// sheet 9's ruler from data/survey-shipped.json.
const PLATE = JSON.parse(readFileSync(new URL('../data/census-files.json', import.meta.url), 'utf8'));
const byLang = new Map();
for (const r of PLATE.rows) {
  const l = byLang.get(r.lang) ?? { name: r.lang, count: 0, lines: 0, blank: 0, comment: 0, code: 0 };
  l.count += 1; l.lines += r.lines; l.blank += r.blank; l.comment += r.comment; l.code += r.code;
  byLang.set(r.lang, l);
}
const SURVEY_LANGS = [...byLang.values()].sort((a, b) => b.code - a.code || b.count - a.count);
const ssum = (k) => SURVEY_LANGS.reduce((a, r) => a + r[k], 0);
const SURVEY_TOTAL = { files: ssum('count'), tracked: PLATE.tracked, lines: ssum('lines'),
  blank: ssum('blank'), comment: ssum('comment'), code: ssum('code') };
const UNCLASSIFIED = SURVEY_TOTAL.tracked - SURVEY_TOTAL.files;
const PUBLISHED = PLATE.members.filter((m) => !m.private);
const INSTRUMENTS = PLATE.members.filter((m) => m.dir.startsWith('tools/')).length;
const SUBJECT = PUBLISHED.find((m) => m.name === 'lit-ui-router');
const COUNTED_AT = `${PLATE.ref} @ ${PLATE.sha}`;
const COUNTED_ON = dayOf(PLATE.generatedAtTime);
// the flagship's publish date comes from the registry plate, never a typed day
const DOORS = JSON.parse(readFileSync(new URL('../data/census-doors.json', import.meta.url), 'utf8'));
const DOOR_N = DOORS.rows.length;
const DOOR_PKGS = new Set(DOORS.rows.map((r) => r.pkg)).size;
const NPM = JSON.parse(readFileSync(new URL('../data/census-npm.json', import.meta.url), 'utf8'));
const SHIPPED = NPM.rows.find((r) => r.name === 'lit-ui-router');
// npm's `version` is the latest TAG: main may sit on a release candidate that `rc`
// carries, so the repo's version has to be one the registry serves under SOME tag
const MAIN_TAG = SHIPPED && Object.entries(SHIPPED.tags ?? {}).find(([, v]) => v === SUBJECT?.version)?.[0];
if (!SHIPPED || !MAIN_TAG) throw new Error('build: census-files.json carries a lit-ui-router version census-npm.json serves under no dist-tag');
const MAIN_AHEAD = MAIN_TAG === 'latest' ? '' : ` · main at ${SUBJECT.version} · ${MAIN_TAG}`;
const num = (v) => v.toLocaleString('en-US');
const TOP_CODE = SURVEY_LANGS[0].code;
const survey = `<section class="survey" aria-label="general survey of the repository">
  <h2>GENERAL SURVEY — THE WHOLE TRACKED REPOSITORY, AS SHIPPED ON MAIN</h2>
  <div class="survey-tot">
    <div><span class="k">SLOC (CODE)</span><span class="v">${num(SURVEY_TOTAL.code)}</span></div>
    <div><span class="k">FILES COUNTED</span><span class="v">${num(SURVEY_TOTAL.files)}</span></div>
    <div><span class="k">LINES</span><span class="v">${num(SURVEY_TOTAL.lines)}</span></div>
    <div><span class="k">BLANKS</span><span class="v">${num(SURVEY_TOTAL.blank)}</span></div>
    <div><span class="k">COMMENTS</span><span class="v">${num(SURVEY_TOTAL.comment)}</span></div>
  </div>
  <table class="lang">
    <thead><tr><th>LANGUAGE</th><th>FILES</th><th>SLOC</th><th class="bar"><span class="vh">SLOC, AS A BAR</span></th></tr></thead>
    <tbody>${SURVEY_LANGS.map((l) => `<tr><td>${l.name}</td><td>${num(l.count)}</td><td>${num(l.code)}</td>` +
      `<td class="bar"><span style="width:${((l.code / TOP_CODE) * 100).toFixed(1)}%"></span></td></tr>`).join('')}</tbody>
  </table>
  <p class="basis">BASIS — every tracked file on ${COUNTED_AT} (${num(SURVEY_TOTAL.tracked)} paths, ${num(SURVEY_TOTAL.files)} in languages scc recognizes; the other ${num(UNCLASSIFIED)} are binaries, dotfiles, and lockfiles) · scc 4.0.0 <code>Code</code> basis · counted ${COUNTED_ON} · imported from <code>www/atlas.lit-ui-router.dev/data/census-files.json</code> · broader than the sheets' authored-source census, and scoped to main so the atlas's own self-portrait (measured on appendix A3) stays separate.</p>
</section>`;

const statBar = `<div class="stat-bar" role="group" aria-label="set statistics">
    <div><span class="k">REPOSITORY</span><span class="v">lit-ui-router · simshanith</span></div>
    <div><span class="k">INSTRUMENTS (tools/*)</span><span class="v">${INSTRUMENTS}</span></div>
    <div><span class="k">LATEST SHIPPED</span><span class="v">${SHIPPED.version} · ${dayOf(SHIPPED.published)}${MAIN_AHEAD}</span></div>
    <div><span class="k">PUBLISHABLE PACKAGES</span><span class="v">${PUBLISHED.length} · ${PUBLISHED.map((m) => `${m.name} ${m.version}`).join(' · ')}</span></div>
    <div><span class="k">SHEETS</span><span class="v">${TOTAL} altitudes · ${PLATES} plates · ${appendix.length + appendixLanes.length} in the appendix · whole plate cabinet counted at ${COUNTED_AT}</span></div>
  </div>`;

const galBody = `<div class="gal-body">
    <p>The source image—an isometric block city over a strategy-breeding harness—works because of 3 decisions, only one of which is the city: it maps <em>roles in a mechanism</em> rather than files, spends its 1 visual scalar (height) on a true quantity, and carries a CONDITION field stating what is currently wrong. This set keeps those 3 decisions and lets the form change with altitude.</p>
    <p>The result is an argument about form: a loop where a genuine cycle exists (sheet 1), bricks where packages are too small to be cities (sheet 2), a full city where the measurement thesis holds (sheet 3), a massed spine where the family shares one core without touching limbs (sheet 4), a chart where edges would be fiction (sheet 5), and mostly prose where only a definition survives (sheet 6). Fitness peaks in the middle altitudes and collapses at both ends.</p>
    <p>Above altitude 6, the set shifts from form to measurement. Sheets 7–10 form a survey quartet counting the same subject at 4 boundaries: what the repository holds (monorepo mass), what npm delivers (the sample app's <code>node_modules</code>, ${SHEET8_TIMES}× the app it serves), what the browser downloads (the docs deploy on the wire, where prerendered prose tops the skyline and fonts outweigh every routed app), and what remains after tree-shaking (<code>@uirouter/core</code> takes ${SHEET10_CORE_SHARE} of the bundle; the router itself, ${SHEET10_ROUTER_SHARE}). Sheet 11 slices the same wire by entry point, pricing ${DOOR_PKGS} package quarters and ${DOOR_N} doors individually. Sheet 12 maps the pull-request CI task graph as a punched register plate. Sheet 13 ages the city by commit date, and sheet 14 maps its upstream commons—the external pull requests, issues, and bug reports cited in the repo's record alongside the home work that cites them. Sheet 1A brings sheet 1 down to reading size, dimensioning the sample app's contacts view in a browser. Interactive lanes (1i, 2B, and 12i) walk their companion plates, and the routed app renders sheets ${ROUND_SHEETS} in the round. The appendix covers the atlas itself: building-sprite research (appendix A1); the introspected census pipeline (appendix A2 and its live lane A2i); the atlas massed on sheet 7's ruler beside the codebase (appendix A3); the atlas deploy weighed on sheet 9's ruler beside the docs deploy (appendix A4); the sheet chrome dimensioned in codes (appendix A5); and the atlas's drawing rules broken beside their valid forms (appendix A6).</p>
  </div>`;

const provenance = `<p class="provenance">SOURCES — module inventory and manifests read from ${link(BRANCH, 'branch www/atlas')} · npm dates from ${link(atlasFile('data/census-npm.json'), 'www/atlas.lit-ui-router.dev/data/census-npm.json')} (registry-read date printed on sheet 4) · every plate in ${link(atlasFile('data', 'tree'), 'www/atlas.lit-ui-router.dev/data/')} counted at ${COUNTED_AT} in one pass, including plate 7A's test light metered by ${link(atlasFile('generator/census-shadow.mjs'), 'www/atlas.lit-ui-router.dev/generator/census-shadow.mjs')} · cover general survey = ${COUNTED_AT}, counted ${COUNTED_ON}, from ${link(atlasFile('data/census-files.json'), 'www/atlas.lit-ui-router.dev/data/census-files.json')} · ${link(npmUrl('eslint-plugin-lit-ui-router'), 'eslint-plugin-lit-ui-router')} is counted on every plate and drawn or scheduled on sheets 2, 4, 7, 7A, 7B, 11, 12, and 13 · sheet 5 positions are editorial. FILES — ${link(atlasFile('app', 'tree'), 'www/atlas.lit-ui-router.dev/app/')} routes every plate as one ${link(npmUrl('lit-ui-router'), 'lit-ui-router')} app. DRAWN BY FABLE (${link(HOME.claude, 'CLAUDE')}, AI) FOR ${link(HOME.author, 'SHANE DANIEL')}.</p>`;

// --- README for the folder ---
// THESIS and GEN_NOTES ride the manifest as HTML for the routed app's colophon.
const THESIS = `Riffs on an isometric codebase-visualization form seen in the wild; the
notes on each sheet argue where that form fits and where it lies.`;
const GEN_NOTES = `Plates written by ${link(atlasFile('generator/build.mjs'), '`node generator/build.mjs .`')} from this directory: one chrome-less fragment
per sheet, a manifest for ${link(atlasFile('app', 'tree'), '`app/`')} (the prerendered ${link(npmUrl('lit-ui-router'), 'lit-ui-router')} app), and glTF binaries for its
${ROUND_ROUTES.length} plates in the round (${ROUND_PATHS}) and the ${SLICES.length} slices of sheet 7's city (${SLICES.map((s) => `\`${s.slug}\``).join(', ')}), rendered in Google's ${link(HOME.modelViewer, 'model-viewer')}. The frame audit and
card pictures read each sheet as a bare plate under \`app/dist/plate/\`, written by the prerender. The interactive
lanes (1i, 2B, 12i, and appendix A2i) bundle ${link(HOME.cytoscape, 'cytoscape')} ${CYTOSCAPE}. ${link(atlasFile('generator/check-scenes.mjs'), '`generator/check-scenes.mjs`')} checks the
models and drives the built app's 3D plates in headless ${link(HOME.chromium, 'Chromium')}. The published site is the app alone:
\`/\`, \`/sheet/measured-city/\`, \`/city/\`.
Light theme is graphite-on-vellum; dark is cyanotype.
Plate labels are set in the data face (${link(HOME.din, 'DIN 2014')}, ${link(HOME.barlow, 'Barlow Semi Condensed')} off the kit); monospace is reserved for code.
Generated 2026-08-16 by Fable (${link(HOME.claude, 'Claude')}, AI).
Every plate in ${link(atlasFile('data', 'tree'), '`data/`')}—versions, dates, and all—is counted at ${COUNTED_AT} in one pass,
including plate 7A's test light metered by ${link(atlasFile('generator/census-shadow.mjs'), '`generator/census-shadow.mjs`')}. The cover's general survey—every
tracked file on the ${link(HOME.scc, 'scc')} 4.0.0 \`Code\` basis at ${COUNTED_AT}—comes from
${link(atlasFile('data/census-files.json'), '`data/census-files.json`')}, written by ${link(atlasFile('generator/census-scc.mjs'), '`generator/census-scc.mjs`')};
${link(atlasFile('generator/census-overview.mjs'), '`generator/census-overview.mjs`')} prints the same rollup in the terminal.`;
/** The same prose as one HTML paragraph: line breaks flow, \`code\` becomes <code>. */
const mdLine = (md) => md.replace(/\n/g, ' ').replace(/`([^`]+)`/g, '<code>$1</code>');

writeFileSync(join(OUT, 'README.md'), `# www/atlas.lit-ui-router.dev/ — The Altitude Atlas

A drawing set surveying the \`lit-ui-router\` monorepo at every altitude. ${ALTITUDES}
on ${PLATES} plates—the numbered sheets, their A/B alternates, and 3 interactive lanes—each
in the form that altitude earns, with sheets ${ROUND_SHEETS} rendered in the round in the routed app, plus an appendix of ${appendix.length + appendixLanes.length} plates about the atlas itself. Sheets 7–10 form a survey
quartet (workspace mass, a consumer's \`node_modules\`, a deploy on the wire, and the inside of
one bundle); sheet 11 prices every published entry point alone; appendix A2 draws the census pipeline that
measured the rest; A3 masses the atlas on sheet 7's ruler beside the codebase; A4 weighs its deploy
on sheet 9's ruler beside the docs deploy; A5 dimensions the sheet chrome; and A6 pairs the atlas's drawing rules broken beside their valid forms. The form riffs on an isometric codebase visualization seen in the wild; each sheet's notes
argue where that form fits and where it lies.

| Sheet | Altitude | Form |
| --- | --- | --- |
${[...sheets, ...lanes].sort((a, b) => parseInt(a.num, 10) - parseInt(b.num, 10) || String(a.num).localeCompare(String(b.num)))
  .map((s) => `| [${s.num}](${SITE}${sheetPath(s)}) | ${s.scale} | ${s.form} |`).join('\n')}

## Appendix — plates about the atlas, not the codebase

| Plate | Subject | Form |
| --- | --- | --- |
${[...appendix, ...appendixLanes].map((s) => `| [${s.num}](${SITE}${sheetPath(s)}) | ${s.scale} | ${s.form} |`).join('\n')}

**Build and host.** \`generator/ship.mjs\` runs shipment one named step per call from the repo root, in order:

\`\`\`bash
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs build     # the generator: fragments, models, manifest, and this README
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs app       # typecheck, then the vite build and prerender
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs audit     # the frame audit, then light and dark photographs under tmp/shots/
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs stage     # dist/: the app at /, its _redirects merged
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs deploy    # the branch, tree, and kit checks, then the Worker upload
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs verify    # 2 live fetches agree; 7 status codes match; the models arrive br
mise exec -- node www/atlas.lit-ui-router.dev/generator/ship.mjs artifact  # the single-file build published as a claude.ai Artifact
\`\`\`

\`docs/SHIPPING.md\` documents the full run.

**The card pictures.** Every cover card carries a 300×400 picture of its
plate—\`app/public/thumbs/<id>.webp\` and \`<id>-dark.webp\`, one per theme, tracked
generated files beside the fragments. \`generator/thumbs.mjs\` shoots them from
the built app in headless Chromium (Playwright via
\`tools/embed-heights\`, with Cytoscape served from \`app/node_modules\`): each sheet's bare plate
at \`/plate/<num>/\`, and the 4 3D cards (\`city\`, \`plant\`, \`bricks\`, \`builds\`) from \`/city/\`,
\`/plant/\`, \`/bricks/\`, and \`/builds/\`, each \`<model-viewer>\` on a transparent clear with pins hidden. The
models (\`app/public/models/city.glb\`, \`city-tests.glb\`, \`plant.glb\`, \`bricks.glb\`, and one \`builds/<slug>.glb\` per build) are tracked generated files
written by \`build.mjs\` (\`generator/city-glb.mjs\`, \`brick-glb.mjs\`, and \`builds-glb.mjs\` on \`glb.mjs\`). \`build.mjs\` refuses to emit a manifest whose card has no picture, so a new
plate takes the full order:

\`\`\`bash
node www/atlas.lit-ui-router.dev/generator/build.mjs www/atlas.lit-ui-router.dev   # writes the fragments, then stops on the missing picture
npm --prefix www/atlas.lit-ui-router.dev/app run build                             # the app the cards are shot from
node www/atlas.lit-ui-router.dev/generator/thumbs.mjs www/atlas.lit-ui-router.dev  # photographs it
node www/atlas.lit-ui-router.dev/generator/build.mjs www/atlas.lit-ui-router.dev   # green
npm --prefix www/atlas.lit-ui-router.dev/app run build                             # the app with every picture
\`\`\`

The picture acts as the card's backdrop: the whole plate laid at
card width, top-anchored and transparent outside its ink, letting the card's gradient
ground show under the head window while the opaque text panel sits below. Where the default reads as
gray at card width, the plate takes a row in \`thumbs.mjs\`'s \`TUNING\` table (\`zoom\` to
enlarge into a detail, \`x\`/\`focus\` to position the crop, \`fit: 'contain'\` to letterbox
the full drawing, \`crop\` to fit the drawing band alone, \`target\` for a lane's
canvas). To preview a row without touching
tracked pictures: \`thumbs.mjs <outdir> --only <ids> --out <dir> --tuning <file.json>\`.

Live at <${SITE}/>—the app owns the site (\`/\`, \`/sheet/measured-city/\`, \`/city/\`,
\`/plant/\`, \`/bricks/\`, \`/builds/\`, \`/log\`). \`/plate/<num>\` serves each sheet as a bare plate with no
client bundle, prerendered from the same route table (\`app/prerender.ts\`), and legacy standalone URLs redirect
there; the frame audit (\`generator/audit-frames.mjs\`, \`shoot.mjs\`) and card pictures read those bare plates
from \`app/dist/plate/\`. Interactive lanes (1i, 2B, 12i, and A2i) bundle Cytoscape ${CYTOSCAPE},
and app-only 3D plates (${ROUND_IDS}) and the ${SLICES.length} slices under \`/slice/<slug>/\` bundle \`@google/model-viewer\`. \`app/\` is the drawing set as a prerendered
\`lit-ui-router\` app (see \`app/README.md\`); \`HISTORY.md\` is the verbatim revision record, parsed
into \`/log\` at build time. This file is generated by \`build.mjs\`; edit the emitter, not the output.

**The cabinet.** Every figure on every plate is read from \`data/*.json\`, written by
\`generator/census-*.mjs\` probes at one ref—currently ${COUNTED_AT}—on the scc 4.0.0
\`Code\` basis. Lookups throw on missing rows. Three plates stand outside the
cabinet: \`data/survey-self.json\` and \`data/survey-shipped.json\` (\`generator/survey-self.mjs\` and
\`generator/survey-shipped.mjs\`, measuring an archive of the atlas branch for appendices A3 and
A4) and \`data/survey-chrome.json\` (\`generator/survey-chrome.mjs\`, measuring the built app for
appendix A5), because main does not hold the atlas. \`INITIATIVES.md\` records
pipeline design and refresh traps. \`docs/ISOMETRIC.md\` holds the shared isometric recipe,
\`docs/SHIPPING.md\` the shipment run, and \`docs/COPY.md\` the prose rules; the skills under \`.agents/skills/\` point to them.

**Type and theme.** Plates use the data face (DIN 2014 on the site's kit, Barlow Semi
Condensed off it); monospace is reserved for code. Light is graphite-on-vellum; dark is
cyanotype. Drawn by Claude (Anthropic) with the maintainer, 2026-08-16 onward.
`);

// --- app/ — the same set, cut into fragments for the lit-ui-router SPA ---
const appSheets = emitApp({
  sheets,
  appendix,
  interactive: [[sheet1i, loopWalkedSection], [sheet2b, sheet2bPage], [sheet12i, register12iSection]],
  appendixInteractive: [[sheetA2i, pipelineSection]],
  // The cover, as build.mjs renders it: the app draws the same bytes rather
  // than a paraphrase.
  index: INDEX_BY_NUM,
  cover: { css: coverCss, statBar, survey, prose: galBody, provenance, thesis: mdLine(THESIS), notes: mdLine(GEN_NOTES) },
  outDir: OUT,
});

// PLATES counts the three interactive lanes with a plate of their own
console.log('built', PLATES, 'sheets +', appendix.length + appendixLanes.length, 'appendix · README →', OUT);
console.log('emitted', appSheets, 'app fragments + manifest →', join(OUT, 'app/public'));
