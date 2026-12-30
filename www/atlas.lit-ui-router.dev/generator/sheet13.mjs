import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { txt, schedule, leader, keyRow } from './helpers.mjs';
import { assertPlots, plotsOf } from './iso-hidden.mjs';

const P = 's13';

// ---- census: every date and count comes from www/atlas.lit-ui-router.dev/data/census-weather.json ----
// The plate is the checked-in snapshot census-weather.mjs writes: for every file
// in the shared city universe, first-commit date, last-touch date and touch count,
// from ONE `git log --name-status -M` pass walked newest→oldest with rename chains
// followed backwards (equivalent to --follow, batch).  Merge commits list no files
// under the default log, so touches = non-merge commits.  TODAY is the measured
// ref's own commit date, so ages are reproducible rather than wall-clock.
// Geometry (sloc) is read from www/atlas.lit-ui-router.dev/data/census-city.json — sheet 7's plate —
// so the two sheets share footprints by construction.  This file holds placement,
// bands and prose only.
const PLATE = JSON.parse(readFileSync(new URL('../data/census-weather.json', import.meta.url), 'utf8'));
const CITY = JSON.parse(readFileSync(new URL('../data/census-city.json', import.meta.url), 'utf8'));
const BASIS = `counted at ${PLATE.ref} @ ${PLATE.sha}`;
const TODAY = PLATE.today.slice(0, 10);
const days = (d) => Math.round((new Date(PLATE.today) - new Date(d)) / 86400000);

// ---- editorial bands: where the distribution cuts, not round numbers ------------
// The history is not continuous — source files are born in only three campaigns,
// separated by empty months — so age bins by SEASON.  Churn tiers are editorial
// cuts on touches per file; the notes print where the plate's blocks fall against
// them.  SEALED = idle past the empty stretch in the idle histogram.
const SEASON_EDGE = ['2026-01', '2026-07'];
const HOT = 6, COLD = 2, SEAL = 180;
const season = (first) => (first < SEASON_EDGE[0] ? 0 : first < SEASON_EDGE[1] ? 1 : 2);

const CROW = new Map(CITY.rows.map((r) => [r.member, r]));
const MROW = new Map(PLATE.members.map((m) => [m.member, m]));
const FROW = new Map(PLATE.rows.map((r) => [r.path, r]));
const byMember = new Map();
for (const r of PLATE.rows) {
  if (!byMember.has(r.member)) byMember.set(r.member, []);
  byMember.get(r.member).push(r);
}
const cityRow = (dir) => {
  const r = CROW.get(dir);
  if (!r) throw new Error(`sheet 13: member ${dir} is missing from www/atlas.lit-ui-router.dev/data/census-city.json`);
  return r;
};
const file = (path) => {
  const r = FROW.get(path);
  if (!r) throw new Error(`sheet 13: file ${path} is missing from www/atlas.lit-ui-router.dev/data/census-weather.json`);
  return r;
};
// a drawn block: file count, files born per season, total touches
const agg = (rs) => (rs.length
  ? [rs.length, [0, 1, 2].map((s) => rs.filter((r) => season(r.first) === s).length), rs.reduce((a, r) => a + r.touches, 0)]
  : null);
// hottest wall, named short: member prefix and src/ dropped
const shortPath = (p, dir) => (p.startsWith(`${dir}/`) ? p.slice(dir.length + 1) : p).replace(/^src\//, '');

// ---- geometry: sheet 7's plan footprints, flattened -----------------------------
// Same placements, same side = 1.6·√sloc rule, same sloc plate — reused as pure
// geometry so the two sheets reconcile by eye.
const KS = 1.6, MIN = 12, K = 1.6, OX = 46;
const S = (sloc) => Math.max(MIN, KS * Math.sqrt(sloc));
const AG = 10;
const X = (x) => OX + K * x, Y = (y) => OY + K * y;

// [n, name, plate member dir, district, x, y] — every number comes from the plates
const PLACED = [
  // sheet 7's lots; the yard and the shopfront stand 30 south of them and the release-diffs worker east of examples, so the
  // lettering between the districts and the sheet's east edge both clear; 9 and 40 a step south, their badges clear of 45 and 12
  [1, 'lit-ui-router', 'packages/lit-ui-router', 'pkg', -5, 34],
  [2, 'ui-router-server', 'packages/ui-router-server', 'pkg', 357, 0],
  [3, 'lit-ui-router-mobx', 'packages/lit-ui-router-mobx', 'pkg', 30, 164],
  [4, 'navigation-location-plugin', 'packages/navigation-location-plugin', 'pkg', 318, 219],
  [5, 'sample-app-shared', 'apps/sample-app-shared', 'app', 791, 10],
  [6, 'sample-app-lit-vanilla', 'apps/sample-app-lit-vanilla', 'app', 955, 10],
  [7, 'sample-app-lit-mobx', 'apps/sample-app-lit-mobx', 'app', 955, 90],
  [8, 'sample-app-routes', 'apps/sample-app-routes', 'app', 921, 150],
  [9, 'sample-app-lit-e2e', 'apps/sample-app-lit-e2e', 'app', 801, 160],
  [10, 'docs', 'www/lit-ui-router.dev', 'site', 795, 387],
  [11, 'examples', 'examples', 'site', 795, 541],
  [12, '@tools/release', 'tools/release', 'tool', 0, 502],
  [13, '@tools/typedoc-plugin', 'tools/typedoc-plugin-lit-ui-router', 'tool', 486, 662],
  [14, '@tools/dts-backtest', 'tools/dts-backtest', 'tool', 1, 412],
  [15, '@tools/build_and_test', 'tools/build_and_test', 'tool', 239, 562],
  [16, '@tools/shared', 'tools/shared', 'tool', 200, 698],
  [17, '@tools/workers-builds', 'tools/workers-builds', 'tool', 220, 621],
  [18, '@tools/bundle-probe', 'tools/bundle-probe', 'tool', 375, 612],
  [19, '@tools/compat-guards', 'tools/compat-guards', 'tool', 130, 622],
  [20, '@tools/oxc-emit', 'tools/oxc-emit', 'tool', 234, 412],
  [21, '@tools/release-config', 'tools/release-config', 'tool', 316, 412],
  [22, '@tools/lit-template-lint', 'tools/lit-template-lint', 'tool', 490, 412],
  [23, '@tools/lit-test-env', 'tools/lit-test-env', 'tool', 85, 412],
  [24, '@tools/vue-check', 'tools/vue-check', 'tool', 426, 412],
  [25, '@tools/lcov-rebase', 'tools/lcov-rebase', 'tool', 180, 457],
  [26, '@tools/happy-dom', 'tools/happy-dom', 'tool', 174, 412],
  [27, '@tools/wintercg-globals', 'tools/wintercg-globals', 'tool', 214, 412],
  [28, '@tools/lint-elements', 'tools/lint-elements', 'tool', 455, 612],
  [30, '@tools/eslint-ts-parser', 'tools/eslint-ts-parser', 'tool', 70, 412],
  [31, 'eslint-plugin-lit-ui-router', 'packages/eslint-plugin-lit-ui-router', 'pkg', 0, -400],
  [32, '@tools/embed-heights', 'tools/embed-heights', 'tool', 476, 576],
  [33, '@tools/bootstrap', 'tools/bootstrap', 'tool', 444, 412],
  [34, '@tools/eslint', 'tools/eslint', 'tool', 514, 614],
  [35, '@tools/repo-checks', 'tools/repo-checks', 'tool', 440, 496],
  [36, 'sample-app-lit-effect', 'apps/sample-app-lit-effect', 'app', 881, 106],
  [37, 'lit-ui-router-effect', 'packages/lit-ui-router-effect', 'pkg', 25, 210],
  [38, 'lit-ui-router-ssr', 'packages/lit-ui-router-ssr', 'pkg', 0, -162],
  [39, '@tools/crap', 'tools/crap', 'tool', 560, 662],
  [40, '@tools/oxlint-anti-slop', 'tools/oxlint-anti-slop', 'tool', 0, 624],
  [41, 'lit-ui-router-signals', 'packages/lit-ui-router-signals', 'pkg', 357, 150],
  [42, 'ui-router-signals', 'packages/ui-router-signals', 'pkg', 190, 272],
  [43, 'ui-router-effect', 'packages/ui-router-effect', 'pkg', 483, 236],
  [44, '@repo/route-snapshot', 'packages/shared/route-snapshot', 'pkg', 645, -292],
  [45, 'sample-app-lit-signals', 'apps/sample-app-lit-signals', 'app', 811, 106],
  [46, '@tools/a11y', 'tools/a11y', 'tool', 540, 570],
  [47, 'ui-router-mobx', 'packages/ui-router-mobx', 'pkg', 190, 225],
  [48, '@tools/ci-logs', 'tools/ci-logs', 'tool', 295, 698],
  [49, '@repo/dev-gate', 'packages/shared/dev-gate', 'pkg', 645, -392],
  [50, 'ui-router-registry', 'packages/ui-router-registry', 'pkg', 645, -250],
  [51, '@tools/release-ledger', 'tools/release-ledger', 'tool', 392, 656],
  [52, 'release-diffs', 'www/release-diffs.lit-ui-router.dev', 'site', 983, 558],
  [53, 'release-ledger', 'www/release-ledger.lit-ui-router.dev', 'site',  1023, 294],
  [54, '@repo/transition-status', 'packages/shared/transition-status', 'pkg', 645, -329],
  [55, '@tools/turbo-summary', 'tools/turbo-summary', 'tool', 236, 468],
  [56, '@tools/postcss-lit-html', 'tools/postcss-lit-html', 'tool', 520, 702],
  [57, '@tools/doc-example-check', 'tools/doc-example-check', 'tool', 319, 562],
  [58, '@tools/md-content-mapper', 'tools/md-content-mapper', 'tool', 393, 562],
  // a step south of sheet 7's lot, its badge clear of 19's ticks
  [59, '@tools/cloudflare-api', 'tools/cloudflare-api', 'tool', 130, 675],
  [60, '@tools/cli', 'tools/cli', 'tool', 608, 618],
  [61, 'ui-router-devtools', 'packages/ui-router-devtools', 'pkg', 286, -217],
  [62, 'ui-router-otel', 'packages/ui-router-otel', 'pkg', 0, -278],
  [63, '@repo/router-events', 'packages/shared/router-events', 'pkg', 141, -274],
  // west of sheet 7's lot, clear of the typedoc plugin's callout
  [64, '@tools/changelog', 'tools/changelog', 'tool', 105, 702],
  [65, 'v1.versions', 'www/v1.versions.lit-ui-router.dev', 'site', 983, 612],
  // north of the devtools, as on sheet 7
  [66, 'ui-router-runtime', 'packages/ui-router-runtime', 'pkg', 215, -426],
  [67, '@repo/router-url', 'packages/shared/router-url', 'pkg', 622, -193],
  [68, '@tools/router-oracle', 'tools/router-oracle', 'tool', 605, 682],
  [69, '@repo/router-types', 'packages/shared/router-types', 'pkg', 645, -363],
  [72, '@repo/state-params', 'packages/shared/state-params', 'pkg', 645, -417],
  [70, 'sample-app-lit-runtime', 'apps/sample-app-lit-runtime', 'app', 1007, 98],
  [71, '@tools/pnpm', 'tools/pnpm', 'tool', 608, 650],
];
// every census member stands on a lot, so the totals and the blocks cannot disagree
const UNPLACED = CITY.rows.filter((r) => !PLACED.some((p) => p[2] === r.member)).map((r) => r.member);
if (UNPLACED.length) throw new Error(`sheet 13: census-city.json carries ${UNPLACED.join(', ')} and PLACED gives ${UNPLACED.length === 1 ? 'it' : 'them'} no lot`);
// the packages district's north edge stands at plan y -13.3 or the sheet moves down by what grew north of it
const NORTH = Math.min(...PLACED.filter((p) => p[3] === 'pkg').map(([, , dir, , , y]) => {
  const c = cityRow(dir);
  return c.specSloc ? Math.min(y, y + (S(c.srcSloc) - S(c.specSloc)) / 2) : y;
}));
const OY = Math.max(110, Math.ceil(110 + K * (-13.3 - NORTH)));
// the typed lettering and the timeline move with the city
const DY = OY - 110;

// [n, name, dist, x, y, srcSloc, specSloc,
//  src:[n, seasons[I,II,III], t], spec or null,
//  born, medIdle, hot 'file×n', sealed]
const D = PLACED.map(([n, name, dir, dist, x, y]) => {
  const c = cityRow(dir), m = MROW.get(dir), rs = byMember.get(dir) ?? [];
  const born = rs.length ? rs.reduce((a, r) => (r.first < a ? r.first : a), '9999-99-99') : '—';
  return [n, name, dist, x, y, c.srcSloc, c.specSloc,
    agg(rs.filter((r) => !r.spec)), agg(rs.filter((r) => r.spec)),
    born, m?.medIdle ?? 0, m?.hotFile ? `${shortPath(m.hotFile, dir)}×${m.hotTouches}` : '—',
    rs.filter((r) => days(r.last) > SEAL).length];
});
const fmt = (v) => v.toLocaleString('en-US');

// ---- weather rendering ----------------------------------------------------------
// Age lives in the FILL as strata (oldest at the bottom, like masonry courses):
//   Season I = dense ink hatch · II = accent hatch · III = plain paper.
// Churn intensity lives on the EDGE + a tick gauge under the block:
//   HOT (≥6 t/f) = red edge, tall red ticks · COLD (<2) = faint edge, short faint
//   ticks · else ink.  Hue and weight move together so both themes read.
const tier = (t, n) => (t / n >= HOT ? 'hot' : t / n < COLD ? 'cold' : 'mid');
const EDGE = { hot: 'skr', mid: 'sk', cold: 'skf' };
const SFILL = [`url(#${P}-w1)`, `url(#${P}-w2)`, null]; // I, II, III(plain)

function block(x, y, side, [n, seasons, t], { edgeOverride = null, gauge = true } = {}) {
  const tr = tier(t, n);
  const edge = edgeOverride ?? EDGE[tr];
  // strata bottom-up: I, II, III — shares by file count
  let cy = y + side;
  let strata = '';
  for (let s = 0; s < 3; s++) {
    const h = (seasons[s] / n) * side;
    if (!h) continue;
    cy -= h;
    if (SFILL[s]) strata += `<rect x="${x.toFixed(1)}" y="${cy.toFixed(1)}" width="${side.toFixed(1)}" height="${h.toFixed(1)}" fill="${SFILL[s]}"/>\n`;
    if (cy > y + 0.5) strata += `<line x1="${x.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(x + side).toFixed(1)}" y2="${cy.toFixed(1)}" class="skf"/>\n`;
  }
  // churn gauge: one tick per touch-per-file (rounded), under the bottom edge
  const ticks = Math.round(t / n);
  const th = tr === 'hot' ? 8 : tr === 'cold' ? 4 : 6;
  const tc = tr === 'hot' ? 'skr' : tr === 'cold' ? 'skf' : 'sks';
  const gy = y + side + 4;
  const g = gauge
    ? Array.from({ length: ticks }, (_, i) =>
        `<line x1="${(x + 1 + i * 5).toFixed(1)}" y1="${gy}" x2="${(x + 1 + i * 5).toFixed(1)}" y2="${(gy + th)}" class="${tc}"/>`).join('')
    : '';
  return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${side.toFixed(1)}" height="${side.toFixed(1)}" class="fp"/>
${strata}<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${side.toFixed(1)}" height="${side.toFixed(1)}" class="${edge} fnone"/>
${g}`;
}

const geom = new Map(D.map(([n, , , px, py, ssl, psl, src, spec]) => {
  const s = K * S(ssl), x = X(px), y = Y(py);
  const sa = spec ? K * S(psl) : 0;
  const ax = x + s + K * AG, ay = y + (s - sa) / 2;
  return [n, { x, y, s, sa, ax, ay, src, spec,
    x2: spec ? ax + sa : x + s, y1: spec ? Math.min(y, ay) : y, y2: spec ? Math.max(y + s, ay + sa) : y + s }];
}));
const g = (n) => geom.get(n);
// this sheet keeps its own copy of the placements: assert its plots on their own
assertPlots('sheet 13', D.flatMap(([n, name]) => plotsOf({ n, name, ...g(n) })));

// 61 stands under the runtime's annex: its badge steps west of it
const BADGE_DX = { 61: -44 };
// 16 and 48 stand close under 17 and its annex: their badges sit on their own north edges
const BADGE_LIFT = { 2: 12, 6: 14, 16: -12, 21: 14, 23: 14, 24: 14, 27: 14, 48: -12 };
const bodies = D.map((r) => {
  const [n, , , , , , , src, spec, , , , sealed] = r;
  const b = g(n);
  if (!src) { // wintercg-globals: nothing to date
    return `<rect x="${b.x}" y="${b.y}" width="${b.s.toFixed(1)}" height="${b.s.toFixed(1)}" class="sks fnone" stroke-dasharray="3 3"/>
<circle cx="${(b.x + b.s / 2).toFixed(1)}" cy="${(b.y - (BADGE_LIFT[n] ?? 12)).toFixed(1)}" r="9" class="sks fp"/>
${txt((b.x + b.s / 2).toFixed(1), (b.y - (BADGE_LIFT[n] ?? 12) + 3.4).toFixed(1), String(n), 'lbls', 'middle')}`;
  }
  const srcSvg = block(b.x, b.y, b.s, src);
  const specSvg = spec ? block(b.ax, b.ay, b.sa, spec, { edgeOverride: 'sks', gauge: false }) : '';
  const seal = sealed
    ? `<line x1="${b.x.toFixed(1)}" y1="${b.y.toFixed(1)}" x2="${(b.x + b.s).toFixed(1)}" y2="${(b.y + b.s).toFixed(1)}" class="sks" stroke-dasharray="4 3"/>
<line x1="${(b.x + b.s).toFixed(1)}" y1="${b.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${(b.y + b.s).toFixed(1)}" class="sks" stroke-dasharray="4 3"/>`
    : '';
  const lift = BADGE_LIFT[n] ?? 12, bx = (b.x + b.s / 2 + (BADGE_DX[n] ?? 0)).toFixed(1);
  const tr = tier(src[2], src[0]);
  const badgeCls = tr === 'hot' ? 'skr fp' : 'sk fp';
  const numCls = tr === 'hot' ? 'lblr' : 'lbl';
  return `${srcSvg}${specSvg}${seal}
<circle cx="${bx}" cy="${(b.y - lift).toFixed(1)}" r="9" class="${badgeCls}"/>
${txt(bx, (b.y - lift + 3.4).toFixed(1), String(n), numCls, 'middle')}`;
}).join('\n');

// ---- districts (same membership as sheet 7) --------------------------------------
const DIST = [
  ['pkg', 20, 'packages/ — THE PRODUCT'],
  ['app', 20, 'apps/ — THE PROVING GROUND'],
  ['site', 18, 'www/ + examples/ — THE SHOPFRONT'],
  ['tool', 22, 'tools/ — THE INSTRUMENT YARD'],
];
const districts = DIST.map(([d, pad]) => {
  const bs = D.filter((r) => r[2] === d).map((r) => g(r[0]));
  const x1 = Math.min(...bs.map((b) => b.x)) - pad, y1 = Math.min(...bs.map((b) => b.y1)) - pad - 14;
  const x2 = Math.max(...bs.map((b) => b.x2)) + pad, y2 = Math.max(...bs.map((b) => b.y2)) + pad + 8;
  return `<rect x="${x1.toFixed(1)}" y="${y1.toFixed(1)}" width="${(x2 - x1).toFixed(1)}" height="${(y2 - y1).toFixed(1)}" class="skf fnone" stroke-dasharray="5 4"/>`;
}).join('\n');

// ---- city-wide roll-ups the prose and the schedule quote ----------------------
const SEASON_N = [0, 1, 2].map((s) => PLATE.rows.filter((r) => season(r.first) === s).length);
const SEASON_TPF = [0, 1, 2].map((s) => {
  const rs = PLATE.rows.filter((r) => season(r.first) === s);
  return (rs.reduce((a, r) => a + r.touches, 0) / rs.length).toFixed(1);
});
const SEASON_FIRST = [0, 1, 2].map((s) => PLATE.rows.filter((r) => season(r.first) === s)
  .reduce((a, r) => (r.first < a ? r.first : a), '9999-99-99'));
const TOT_F = PLATE.rows.length;
const TOT_T = PLATE.rows.reduce((a, r) => a + r.touches, 0);
const ONCE = PLATE.rows.filter((r) => r.touches === 1).length;
const SUMMER_PCT = Math.round((SEASON_N[2] / TOT_F) * 100);
// the cover index's fit verdict, told from the plate's own seasons
export const SHEET13_VERDICT = `${SUMMER_PCT}% of the city is summer stone — and the port’s original masonry, ${SEASON_N[0]} files from ${SEASON_FIRST[0]}, carries the hottest edges`;
const HOT_BLOCKS = D.filter((r) => r[7] && tier(r[7][2], r[7][0]) === 'hot').length;
const SEALED_ROWS = PLATE.rows.filter((r) => days(r.last) > SEAL);
const SEALED_F = SEALED_ROWS.length;
if (!SEALED_ROWS.every((r) => r.path.startsWith('examples/'))) throw new Error('sheet 13: a sealed file stands outside examples/ — the notes say every one is there');
const SEALED_WINTER = SEALED_ROWS.every((r) => season(r.first) === 1);
const SEALED_VITE = SEALED_ROWS.filter((r) => r.path.endsWith('/vite.config.ts')).length;
const SEALED_BLOCKS = D.filter((r) => r[12]).map((r) => r[1]);
const DATED_BLOCKS = D.filter((r) => r[7]).length;
const PER_FILE = PLATE.rows.map((r) => r.touches).sort((a, b) => a - b);
const PER_FILE_MED = PER_FILE[Math.floor(PER_FILE.length / 2)];
const NUMW = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const dayN = (n) => `${n} day${n === 1 ? '' : 's'}`;
// the empty band the SEAL threshold sits in: last idle day before it, first after
const IDLE_SORTED = [...new Set(PLATE.rows.map((r) => days(r.last)))].sort((a, b) => a - b);
const IDLE_GAP = [IDLE_SORTED.filter((d) => d < SEAL).at(-1), IDLE_SORTED.find((d) => d > SEAL)];
const distSloc = (d) => D.filter((r) => r[2] === d).reduce((a, r) => a + r[5], 0);
const tpf = (n) => (g(n).src[2] / g(n).src[0]).toFixed(1);
const row = (n) => D.find((r) => r[0] === n);

// ---- timeline: every calendar month the plate spans, most of them silent ----------
const monthRange = () => {
  const keys = Object.keys(PLATE.months).sort();
  const out = [];
  let [y, m] = keys[0].split('-').map(Number);
  for (;;) {
    const k = `${y}-${String(m).padStart(2, '0')}`;
    out.push(k);
    if (k === keys[keys.length - 1]) return out;
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
};
const MONTHS = monthRange();
const ALIVE = MONTHS.filter((mo) => PLATE.months[mo]).length;
const TOUCH = PLATE.months;
const total = (mo) => (TOUCH[mo] ? TOUCH[mo].pkg + TOUCH[mo].app + TOUCH[mo].site + TOUCH[mo].tool : 0);
// ROWH clears the tallest bar plus its value label — no bar climbs into the row above:
// each scale is capped by the plate's own busiest month, and the four districts share one
// the timeline's title stands 36 px under the yard's frame, or where it stood
const YARD_FOOT = Math.max(...D.filter((r) => r[2] === 'tool').map((r) => g(r[0]).y2)) + 22 + 8;
const TLX = 232, TLW = 75, TLY = Math.max(1296 + DY, Math.ceil(YARD_FOOT + 54)), ROWH = 56, BAR_MAX = ROWH - 22;
const DIST_PEAK = Math.max(...MONTHS.flatMap((mo) => ['pkg', 'app', 'site', 'tool'].map((k) => TOUCH[mo]?.[k] ?? 0)));
const ALL_PEAK = Math.max(...MONTHS.map(total));
const SC_ALL = Math.min(0.075, BAR_MAX / ALL_PEAK), SC_DIST = Math.min(0.19, BAR_MAX / DIST_PEAK);
const ROWS = [
  ['all', 'ALL DISTRICTS', SC_ALL],
  ['pkg', 'packages/', SC_DIST],
  ['app', 'apps/', SC_DIST],
  ['site', 'www+examples', SC_DIST],
  ['tool', 'tools/', SC_DIST],
];
const timeline = `
${txt(60, TLY - 18, 'THE FOUR SEASONS — activity by month · a bar is source-file touches in that district; the top row is all four together', 'lbls')}
${txt(60, TLY - 4, `${MONTHS.length - ALIVE} of ${MONTHS.length} months are silent — the city is built in campaigns, not tended daily`, 'lblf')}
${ROWS.map(([key, label, sc], ri) => {
  const by = TLY + ri * ROWH + ROWH - 8; // baseline
  const bars = MONTHS.map((mo, i) => {
    const v = key === 'all' ? total(mo) : (TOUCH[mo]?.[key] ?? 0);
    if (!v) return `<line x1="${TLX + i * TLW + 8}" y1="${by}" x2="${TLX + i * TLW + TLW - 24}" y2="${by}" class="skf"/>`;
    const h = Math.max(3, v * sc);
    return `<rect x="${TLX + i * TLW + 8}" y="${(by - h).toFixed(1)}" width="${TLW - 32}" height="${h.toFixed(1)}" class="${key === 'all' ? 'fa' : 'fp2'}"/>
<rect x="${TLX + i * TLW + 8}" y="${(by - h).toFixed(1)}" width="${TLW - 32}" height="${h.toFixed(1)}" class="${key === 'all' ? 'ska' : 'sks'} fnone"/>
${txt(TLX + i * TLW + 8 + (TLW - 32) / 2, (by - h - 4).toFixed(1), String(v), 'lblf', 'middle')}`;
  }).join('');
  return txt(60, by - 2, label, 'lbls') + bars;
}).join('\n')}
<line x1="${TLX}" y1="${TLY + 5 * ROWH + 4}" x2="${TLX + MONTHS.length * TLW - 16}" y2="${TLY + 5 * ROWH + 4}" class="sk"/>
${MONTHS.map((mo, i) => txt(TLX + i * TLW + 8, TLY + 5 * ROWH + 20, mo.replace('20', "'"), 'lblf')).join('')}
${txt(TLX + MONTHS.indexOf('2025-07') * TLW + 8, TLY + 5 * ROWH + 38, 'THE PORT', 'lbls')}
${txt(TLX + MONTHS.indexOf('2026-01') * TLW + 8, TLY + 5 * ROWH + 38, 'WINTER WORKS', 'lbls')}
${txt(TLX + MONTHS.indexOf('2026-07') * TLW + 8, TLY + 5 * ROWH + 38, 'THE SUMMER', 'lbls')}`;

// ---- schedule --------------------------------------------------------------------
const seasonsOf = (r) => {
  const s = [0, 1, 2].map((i) => (r[7]?.[1][i] ?? 0) + (r[8]?.[1][i] ?? 0));
  return s.join('/');
};
const filesOf = (r) => (r[7]?.[0] ?? 0) + (r[8]?.[0] ?? 0);
const touchesOf = (r) => (r[7]?.[2] ?? 0) + (r[8]?.[2] ?? 0);
const schedRow = (r) => {
  const [n, name, , , , , , src, , born, medIdle, hot, sealed] = r;
  if (!src) return [n, name, '—', '—', '—', '—', '—', '—', '—', 'no dated source (ambient types only)'];
  const f = filesOf(r), t = touchesOf(r);
  return [n, name, f, born, seasonsOf(r), t, (t / f).toFixed(1), medIdle, sealed ? `${sealed} SEALED` : '—', hot];
};
const SCHEDULE = schedule('STRUCTURE SCHEDULE — weathering per member · files · first-commit date · files born per season I/II/III · touches (per file) · median days since last touch',
  ['#', 'member', 'files', 'first commit', 'born I/II/III', 'touches', 'per file', 'idle (d)', 'sealed', 'hottest file'], D.map(schedRow),
  `TOTAL — ${fmt(TOT_F)} dated files (sheet 7's plate counts the same ${fmt(TOT_F)}) · ${fmt(TOT_T)} touches · seasons ${SEASON_N.join(' / ')} · mean touches per file by birth season I ×${SEASON_TPF[0]} · II ×${SEASON_TPF[1]} · III ×${SEASON_TPF[2]} · TODAY = ${TODAY} · ${BASIS}`);

// ---- callouts --------------------------------------------------------------------
const SREF = file('packages/lit-ui-router/src/ui-sref.ts');
const DCFG = file('www/lit-ui-router.dev/.vitepress/config.ts');
const SOLAR = file('examples/hellosolarsystem/vite.config.ts');
const HELLO = file('examples/helloworld/src/main.ts');
// symbols/ — this map's old sealed wing — left the tree with #831/#832; the citation
// relocates to the plugin's surviving winter wall rather than widening
const SYM = file('tools/typedoc-plugin-lit-ui-router/src/index.ts');
const PORT_LUR = (byMember.get('packages/lit-ui-router') ?? []).filter((r) => !r.spec && season(r.first) === 0);
// the plugin's walls and its block's rank by touches per file, all off the plates
const NAV_IDX = file('packages/navigation-location-plugin/src/index.ts');
const NAV_REST = (byMember.get('packages/navigation-location-plugin') ?? []).filter((r) => !r.spec && r.path !== NAV_IDX.path);
const MONTH = (d) => new Date(`${d}T00:00:00Z`).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
const NAV_RANK = D.filter((r) => r[7]).map((r) => r[7][2] / r[7][0]).sort((a, b) => b - a).indexOf(g(4).src[2] / g(4).src[0]) + 1;
const ORD = ['', 'the highest', 'the second-highest', 'the third-highest', 'the fourth-highest', 'the fifth-highest', 'the sixth-highest', 'the seventh-highest', 'the eighth-highest'];
const NAV_RANK_TXT = ORD[NAV_RANK] ?? `number ${NAV_RANK}`;
const SIZE_ORD = ['the smallest', 'the second-smallest', 'the third-smallest', 'the fourth-smallest', 'the fifth-smallest', 'the sixth-smallest', 'the seventh-smallest', 'the eighth-smallest', 'the ninth-smallest', 'the tenth-smallest', 'the eleventh-smallest', 'the twelfth-smallest'];
const NAV_SIZE_RANK = D.filter((r) => r[2] === 'pkg').sort((a, b) => a[5] - b[5]).findIndex((r) => r[0] === 4);
const NAV_SIZE_TXT = SIZE_ORD[NAV_SIZE_RANK];
if (!NAV_SIZE_TXT) throw new Error(`sheet 13: navigation-location-plugin ranks ${NAV_SIZE_RANK + 1} by size among the packages — extend SIZE_ORD`);
// the docs callout and the notes call config.ts the most-weathered wall in the city
if (PLATE.rows.some((r) => r.touches > DCFG.touches)) throw new Error('sheet 13: the docs callout calls .vitepress/config.ts the most-weathered wall, and the plate has a file touched more');
const BY_MASS = ['pkg', 'app', 'site', 'tool'].sort((a, b) => distSloc(b) - distSloc(a));
if (BY_MASS[0] !== 'pkg' || BY_MASS[1] !== 'tool') throw new Error(`sheet 13: the notes call the instrument yard the second-largest district by mass, behind the packages, and the plate ranks ${BY_MASS}`);
// the examples callout hangs under its block, below the district's frame
const EXB = g(11);
const EX_X = EXB.x, EX_Y = EXB.y2 + 70;
const EX_LINES = [
  [EX_Y - 26, 'examples/ — THE OLDEST UNTOUCHED STONE', 'lbls'],
  [EX_Y - 12, `${NUMW[SEALED_VITE]} vite configs sealed ${days(SOLAR.last)} days,`, 'lblf'],
  [EX_Y + 1, `${days(HELLO.last) > SEAL ? `helloworld/main.ts sealed ${days(HELLO.last)} — ` : ''}${SEALED_WINTER ? `${SEALED_F === 2 ? 'both' : `all ${SEALED_F}`} winter-built` : 'not all of them winter stone'}`, 'lblf'],
];
// no bbox helper exists: each line's rect is estimated at 6.3 px per character, a margin over the data face
const LINE_H = { lbls: 10.5, lblf: 10 };
// the docs callout stands inside the shopfront's frame, in the band between the ledger worker and docs
const SITE_B = D.filter((r) => r[2] === 'site').map((r) => g(r[0]));
const SITE_LEFT = Math.min(...SITE_B.map((b) => b.x)) - 18, SITE_TOP = Math.min(...SITE_B.map((b) => b.y1)) - 32;
// the apps lettering hangs under its district's frame
const APP_BOTTOM = Math.max(...D.filter((r) => r[2] === 'app').map((r) => g(r[0]).y2)) + 28;
const APP_LEFT = Math.min(...D.filter((r) => r[2] === 'app').map((r) => g(r[0]).x)) - 14;
const DOC_X = SITE_LEFT + 6, DOC_Y = g(10).y - 54;
const DOC_LINES = [
  [DOC_Y, `.vitepress/config.ts ×${DCFG.touches}`, 'lblr'],
  [DOC_Y + 14, 'the most-weathered wall in the city —', 'lblf'],
  [DOC_Y + 26, `${days(DCFG.first)} days old, repainted ${DCFG.touches} times, idle ${days(DCFG.last)}d`, 'lblf'],
];
if (shortPath(DCFG.path, 'www/lit-ui-router.dev') !== '.vitepress/config.ts') throw new Error('sheet 13: the docs callout letters .vitepress/config.ts, and the plate names another wall');
for (const [x, set, what] of [[EX_X, EX_LINES, 'examples'], [DOC_X, DOC_LINES, 'docs']]) for (const [y, s, cls] of set) {
  const r = { x1: x, y1: y - (LINE_H[cls] ?? 10.5), x2: x + s.length * 6.3, y2: y + 3 };
  const hit = D.find(([n]) => { const b = g(n); return r.x1 < b.x2 && b.x < r.x2 && r.y1 < b.y2 && b.y1 < r.y2; });
  if (hit) throw new Error(`sheet 13: the ${what} callout line "${s}" lands on №${hit[0]} ${hit[1]} — move it`);
}
const callouts = `
${txt(60, 520 + DY, 'lit-ui-router —', 'lbla')}
${txt(60, 534 + DY, 'THE ORIGINAL MASONRY', 'lbla')}
${txt(60, 548 + DY, `${PORT_LUR.length} of ${g(1).src[0]} src walls laid ${SREF.first},`, 'lblf')}
${txt(60, 560 + DY, `the first day — mean ×${(PORT_LUR.reduce((a, r) => a + r.touches, 0) / PORT_LUR.length).toFixed(1)} touches each,`, 'lblf')}
${txt(60, 572 + DY, `still under the chisel: ui-sref.ts ×${SREF.touches}, last touched ${SREF.last}`, 'lblf')}
${leader(58, 510 + DY, 56, 242 + DY)}

${DOC_LINES.map(([y, s, cls]) => txt(DOC_X, y, s, cls)).join('\n')}
${leader(DOC_X + 2, DOC_Y + 31, g(10).x + 5, g(10).y - 2)}

${EX_LINES.map(([y, s, cls]) => txt(EX_X, y, s, cls)).join('\n')}
${leader(EX_X + 60, EX_Y - 38, EXB.x + EXB.s * 0.4, EXB.y2 + 14)}

${txt(g(13).x2, g(13).y2 + 24, '@tools/typedoc-plugin —', 'lbls', 'end')}
${txt(g(13).x2, g(13).y2 + 37, 'THE YARD’S ONE WINTER WALL', 'lbls', 'end')}
${txt(g(13).x2, g(13).y2 + 51, `index.ts laid ${SYM.first},`, 'lblf', 'end')}
${txt(g(13).x2, g(13).y2 + 63, 'still under the chisel —', 'lblf', 'end')}
${txt(g(13).x2, g(13).y2 + 75, `×${SYM.touches}, idle ${days(SYM.last)}d`, 'lblf', 'end')}

${txt(g(14).x + g(14).s + 14, g(12).y - 56, `@tools/release — ${filesOf(row(12))} walls,`, 'lbl')}
${txt(g(14).x + g(14).s + 14, g(12).y - 43, 'every one summer-built;', 'lbl')}
${txt(g(14).x + g(14).s + 14, g(12).y - 30, `the yard’s largest building is ${days(row(12)[9])} days old`, 'lblf')}
${leader(214, g(12).y - 26, 226, g(12).y - 2)}

${txt(g(4).x - 92, 632 + DY, `navigation-location-plugin — ×${tpf(4)}/f`, 'lbls')}
${txt(g(4).x - 92, 646 + DY, `its ${MONTH(NAV_IDX.first)} index.ts chiseled ${NAV_IDX.touches} times;`, 'lblf')}
${txt(g(4).x - 92, 658 + DY, NAV_REST.length === 1 ? `one ${MONTH(NAV_REST[0].first)} wall beside it, touched ${NAV_REST[0].touches}×` : `${NAV_REST.length} younger walls beside it`, 'lblf')}
${leader(g(4).x + g(4).s / 2, 621 + DY, g(4).x + g(4).s / 2, g(4).y + g(4).s + 16)}`;

// ---- assemble --------------------------------------------------------------------
// the figure ends 20 px under the timeline's season lettering
const H = TLY + 5 * ROWH + 58;
// the frame holds every block's district pad and the timeline's axis, 40 px clear
const VB_W = Math.max(1560, Math.ceil(Math.max(...D.map((r) => g(r[0]).x2)) + 22 + 40), TLX + MONTHS.length * TLW + 24);
const svg = `<svg viewBox="0 0 ${VB_W} ${H}" role="img" aria-label="A flat plan-view weathering map of the lit-ui-router workspace: the same city as sheet 7, with the same four dashed districts and footprints, where each building is colored by when its files were first committed and edged by how often they are touched. Each footprint is striped like masonry courses, oldest at the base: dense ink hatch for Season I (the July 2025 port), accent hatch for Season II (the January 2026 winter works), and plain paper for Season III (the summer campaign that built ${fmt(SEASON_N[2])} of the ${fmt(TOT_F)} files since ${SEASON_FIRST[2]}). Under each building a tick gauge counts touches per file; ${HOT_BLOCKS} buildings carry red hot edges at ${HOT} or more touches per file, and buildings touched fewer than ${COLD} times are drawn faint. Dashed crosses seal ${SEALED_BLOCKS.length === 1 ? `the ${SEALED_BLOCKS[0]} slab` : `${NUMW[SEALED_BLOCKS.length]} slabs`}, where ${NUMW[SEALED_F] ?? SEALED_F} files stand untouched for over ${SEAL} days. A ${MONTHS.length}-month timeline below shows all activity concentrated in ${ALIVE} months separated by silence, and a structure schedule below the drawing dates every member. Mean touches per file falls from ${SEASON_TPF[0]} for the port cohort to ${SEASON_TPF[2]} for the summer cohort—the oldest walls are the most chiseled.">
${defs(P)}
<defs>
  <pattern id="${P}-w1" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <line x1="0" y1="0" x2="0" y2="4" stroke="var(--ink)" stroke-width="1.1" opacity="0.65"/>
  </pattern>
  <pattern id="${P}-w2" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
    <line x1="0" y1="0" x2="0" y2="6" stroke="var(--accent)" stroke-width="1.2" opacity="0.6"/>
  </pattern>
</defs>

${txt(VB_W - 40, 34, 'DATING — first-commit and last-touch per file from one pass over the history behind the measured ref, renames followed', 'lbls', 'end')}

${districts}
${bodies}
${callouts}

<!-- the district's north row stands under its north wall, so the note sits above it -->
${txt(X(0), Y(NORTH) - 52, 'packages/ — THE PRODUCT', 'lblb')}
${txt(X(0), Y(NORTH) - 39, 'the only district with stone from all three seasons', 'lblf')}

${txt(APP_LEFT, APP_BOTTOM + 14, 'apps/ — THE PROVING GROUND', 'lblb')}
${txt(APP_LEFT, APP_BOTTOM + 27, 'port-born shell, summer-rebuilt interior', 'lblf')}

${txt(SITE_LEFT + 6, SITE_TOP - 7, 'www/ + examples/ — THE SHOPFRONT', 'lblb')}

${txt(60, 703 + DY, 'tools/ — THE INSTRUMENT YARD', 'lblb')}
${txt(60, 717 + DY, 'zero touches before 2026 · all but the typedoc plugin summer-built', 'lblf')}

${timeline}
</svg>`;

// the homes the notes name: git's log reference and this repository's paths
const GIT_LOG = 'https://git-scm.com/docs/git-log';
const REPO = 'https://github.com/simshanith/lit-ui-router';
const tree = (path) => `${REPO}/tree/main/${path}`;
const blob = (path) => `${REPO}/blob/main/${path}`;

export const sheet13 = {
  num: 13, id: 'weathering', rev: 'V',
  title: 'THE WEATHERING MAP',
  sub: `ALTITUDE t — the same city as sheet 7, surveyed in time · ${fmt(TOT_F)} files dated from the whole history · three construction seasons, ${MONTHS.length - ALIVE} silent months · ${BASIS}`,
  scale: 'WORKSPACE × TIME',
  form: 'WEATHERING MAP',
  svg,
  schedule: SCHEDULE,
  caption: `Age and churn run in opposite directions across this ${fmt(TOT_F)}-file workspace: ${SUMMER_PCT}% of the city is summer-built and lightly touched, while the port's original masonry carries the hottest edges on the map. Using sheet 7's districts and footprints, fills encode birth season across three construction campaigns separated by ${MONTHS.length - ALIVE} silent months, and borders encode touches per file.`,
  notes: `
<p><strong>Method.</strong> Every date reads at build time from <code>www/atlas.lit-ui-router.dev/data/census-weather.json</code> (${BASIS}). Each file in the shared city universe is dated from one <a href="${GIT_LOG}"><code>git log --name-status -M</code></a> pass walked newest to oldest with rename chains followed backward—equivalent to per-file <code>--follow</code> (spot-verified against it, including <code>tools/shared/workspace.ts</code>, which a plain path log misdates by a week) in one process instead of ${fmt(TOT_F)}. Merge commits list no files under the default log, so each touch is a non-merge commit. <code>TODAY</code> is the measured ref's commit date (${TODAY}), keeping every age and idle count reproducible from the SHA. Footprints come from sheet 7's <code>www/atlas.lit-ui-router.dev/data/census-city.json</code>, so both sheets reconcile visually and by count (${fmt(TOT_F)} dated files on each).</p>
<p><strong>The city was built in three campaigns separated by silent months.</strong> The age distribution falls into three sharp spikes—files born around day ${days('2025-07-21')} (2025-07), around day ${days('2026-01-11')} (2026-01), and within the last ${days(SEASON_FIRST[2])} days—because the repository records source births or touches in only ${ALIVE} of its ${MONTHS.length} calendar months. The map bins by those natural breaks: Season I (the port), ${SEASON_N[0]} files from 2025-07-21 carrying the upstream sample-app lineage; Season II (winter works), ${SEASON_N[1]} files including the <a href="${tree('tools/typedoc-plugin-lit-ui-router')}">typedoc plugin</a> and <a href="${tree('examples')}">examples</a>; and Season III (the summer), ${fmt(SEASON_N[2])} files (${SUMMER_PCT}% of the city), none older than ${SEASON_FIRST[2]}. Churn tiers are editorial cuts on touches per file: HOT is ≥${HOT} (${HOT_BLOCKS} of ${DATED_BLOCKS} dated blocks), COLD is &lt;${COLD} (under the per-file median of ${PER_FILE_MED}), and SEALED is idle &gt;${SEAL} days—the idle histogram is empty from ${IDLE_GAP[0]} to ${IDLE_GAP[1]}, with ${SEALED_F} files beyond the gap.</p>
<p><strong>The oldest walls weather the most.</strong> Mean touches per file drop with each younger cohort—×${SEASON_TPF[0]} for the port, ×${SEASON_TPF[1]} for winter, and ×${SEASON_TPF[2]} for summer—and ${fmt(ONCE)} of ${fmt(TOT_F)} files (${Math.round((ONCE / TOT_F) * 100)}%) have been touched a single time. Port-era files remain the most active masonry: <code>${SREF.path.split('/').pop()}</code> stands at ×${SREF.touches} (last touched ${SREF.last}), and the two most-weathered walls in the city are the port-era <a href="${tree('www/lit-ui-router.dev/.vitepress')}"><code>www/lit-ui-router.dev/.vitepress</code></a> pair—<a href="${blob('www/lit-ui-router.dev/.vitepress/config.ts')}"><code>config.ts</code></a> at ×${DCFG.touches} and <a href="${blob('www/lit-ui-router.dev/.vitepress/vite.config.ts')}"><code>vite.config.ts</code></a> at ×${file('www/lit-ui-router.dev/.vitepress/vite.config.ts').touches}.</p>
<p><strong>Each district has its own weathering pattern.</strong> The instrument yard—${fmt(distSloc('tool'))} sloc, the city's second-largest district by mass behind packages' ${fmt(distSloc('pkg'))}—logged zero touches before 2026 and is nearly all summer stone; its single winter building is the <a href="${tree('tools/typedoc-plugin-lit-ui-router')}">typedoc plugin</a>, whose <code>index.ts</code> was laid ${SYM.first} and sits idle ${dayN(days(SYM.last))}. Every sealed file on this map stands in <a href="${tree('examples')}"><code>examples/</code></a>. The shopfront splits: <code>docs</code> holds the city's most-weathered wall (<code>.vitepress/config.ts</code>, repainted ${DCFG.touches} times), while <code>examples</code> holds the oldest untouched stone (${NUMW[SEALED_VITE]} Vite configs idle ${dayN(days(SOLAR.last))}). Meanwhile, ${NAV_SIZE_TXT} package on the map runs hot: <a href="${tree('packages/navigation-location-plugin')}"><code>navigation-location-plugin</code></a>'s ${MONTH(NAV_IDX.first)} <code>index.ts</code> has been chiseled ${NAV_IDX.touches} times, and its ${g(4).src[0]}-file block averages ×${tpf(4)}/f (${NAV_RANK_TXT} on the map), reflecting its role as an extracted plugin touched by routing changes.</p>
<p><strong>Why this map stays flat while sheet 7B uses sprites.</strong> This map encodes age and churn flat as fills and borders so dating stays legible at city scale. Appendix A1 develops the sprited encoding of the same two measurements (wreck and ruin ↔ shine and splendor), and sheet 7B applies its recommendation.</p>
<p><strong>Measurement limits.</strong> Dates are author dates (<a href="${GIT_LOG}"><code>%as</code></a>), which equal PR merge dates under this repository's squash-merge convention. Rename detection uses git's <code>-M</code> heuristic, so a file moved and heavily rewritten in one commit can register as a fresh birth—affecting July 2026 <code>scripts/ → tools/</code> graduations where git detected no rename. Generated and vendored trees are excluded under the shared city rules; nothing else is omitted.</p>`,
  key: [
    keyRow(`<rect x="6" y="3" width="36" height="12" class="fp"/><rect x="6" y="3" width="36" height="12" fill="url(#${P}-w1)"/><rect x="6" y="3" width="36" height="12" class="sk fnone"/>`, `SEASON I stone — born 2025-07, the port · ${SEASON_N[0]} files`),
    keyRow(`<rect x="6" y="3" width="36" height="12" class="fp"/><rect x="6" y="3" width="36" height="12" fill="url(#${P}-w2)"/><rect x="6" y="3" width="36" height="12" class="sk fnone"/>`, `SEASON II stone — born 2026-01, winter works · ${SEASON_N[1]} files`),
    keyRow('<rect x="6" y="3" width="36" height="12" class="sk fp"/>', `SEASON III stone — born since ${SEASON_FIRST[2]}, the summer · ${fmt(SEASON_N[2])} files`),
    keyRow('<rect x="6" y="3" width="36" height="12" class="skr fnone"/><line x1="10" y1="15" x2="10" y2="17" class="skr"/><line x1="15" y1="15" x2="15" y2="17" class="skr"/><line x1="20" y1="15" x2="20" y2="17" class="skr"/>', `HOT — ≥${HOT} touches/file · red edge + tall ticks`),
    keyRow('<rect x="6" y="3" width="36" height="12" class="skf fnone"/><line x1="10" y1="15" x2="10" y2="16" class="skf"/>', `COLD — <${COLD} touches/file · faint edge, short tick`),
    keyRow('<rect x="6" y="3" width="36" height="12" class="sk fnone"/><line x1="10" y1="15" x2="10" y2="17" class="sks"/><line x1="15" y1="15" x2="15" y2="17" class="sks"/>', `MID — ${COLD}–${HOT - 1} touches/file · ink edge, the working stock`),
    keyRow('<rect x="6" y="3" width="36" height="12" class="sks fnone"/><line x1="6" y1="3" x2="42" y2="15" class="sks" stroke-dasharray="3 2"/><line x1="42" y1="3" x2="6" y2="15" class="sks" stroke-dasharray="3 2"/>', `SEALED — contains files idle >${SEAL} days`),
    keyRow('<rect x="8" y="3" width="18" height="12" class="sks fnone"/>', 'spec annex — same strata, own weather'),
    keyRow('<rect x="6" y="3" width="14" height="12" class="fp2"/><rect x="6" y="3" width="14" height="12" class="sks fnone"/><rect x="24" y="6" width="14" height="9" class="fa"/>', 'timeline bars — district touches · all four together'),
    keyRow('<rect x="4" y="2" width="26" height="13" class="skf fnone" stroke-dasharray="4 3"/>', 'district (sheet 7’s)'),
  ].join('\n'),
};
