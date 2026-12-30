import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { txt, schedule, leader, keyRow, dayOf } from './helpers.mjs';
import { assertPlots, plotsOf } from './iso-hidden.mjs';
import { DISTRICT_BOUNDS, PLACED } from './sheet7.mjs';

const P = 's7a';

// ---- the survey: sheet 7's city, metered for test light -------------------------
// The spec annex is the LAMP, covered source is LIT, shadow means UNTESTED.
// Both series come from filed snapshots measured at the same ref, so the meter
// and the census cannot disagree:
//   footprints + annexes — www/atlas.lit-ui-router.dev/data/census-city.json (sheet 7's own plate)
//   cat, extent, line/branch/func, the lit footprint — www/atlas.lit-ui-router.dev/data/census-shadow.json,
//     written by census-shadow.mjs, which materializes the ref, installs it, and
//     meters every member under ITS OWN suite's meter (turbo run test:coverage
//     where the member declares one; node --test --experimental-test-coverage for
//     the node:test members; vitest run --coverage.enabled --coverage.provider=v8
//     for the vitest ones).  Placement, numbering, district and prose are all
//     that is left in this file.
const CITY = JSON.parse(readFileSync(new URL('../data/census-city.json', import.meta.url), 'utf8'));
const SHADOW = JSON.parse(readFileSync(new URL('../data/census-shadow.json', import.meta.url), 'utf8'));
const CITY_ROW = new Map(CITY.rows.map((r) => [r.member, r]));
const SH_ROW = new Map(SHADOW.rows.map((r) => [r.member, r]));
const cityOf = (dir) => {
  const r = CITY_ROW.get(dir);
  if (!r) throw new Error(`plate 7A: member ${dir} is missing from www/atlas.lit-ui-router.dev/data/census-city.json`);
  return r;
};
const shadowOf = (dir) => {
  const r = SH_ROW.get(dir);
  if (!r) throw new Error(`plate 7A: member ${dir} is missing from www/atlas.lit-ui-router.dev/data/census-shadow.json`);
  return r;
};
const BASIS = `metered at ${SHADOW.ref} @ ${SHADOW.sha} (${dayOf(SHADOW.generatedAtTime)})`;
const REPO = 'https://github.com/simshanith/lit-ui-router';
const PLATES = `${REPO}/blob/www/atlas/www/atlas.lit-ui-router.dev/data`;
// the notes link a member to its directory only if the census plate carries it
const dirLink = (dir, text) => `<a href="${REPO}/tree/main/${cityOf(dir).member}">${text}</a>`;
const srcLink = (path, text) => `<a href="${REPO}/blob/main/${path}">${text}</a>`;
const HOME = {
  turbo: 'https://turborepo.dev',
  nodeTest: 'https://nodejs.org/api/test.html',
  vitest: 'https://vitest.dev',
  v8: 'https://vitest.dev/guide/coverage',
  lcov: 'https://github.com/linux-test-project/lcov',
  happyDom: 'https://github.com/capricorn86/happy-dom',
  playwright: 'https://playwright.dev',
};
const fmt = (v) => (v == null ? '—' : v.toLocaleString('en-US'));
const pct1 = (h, f) => (f ? ((h / f) * 100).toFixed(1) : '—');

// ---- scale rule — sheet 7's, unchanged ------------------------------------------
const KS = 1.6, MIN = 12;
const S = (sloc) => Math.max(MIN, KS * Math.sqrt(sloc));
const AG = 10;

// ---- plan → screen (plan view: the same city seen from straight above) ----------
const K = 1.15, MX = 132;
// the packages district's north edge stands 94.3 px under the sheet's top, so a district grown north moves the plan down
const MY = Math.max(128, Math.ceil(94.3 - K * DISTRICT_BOUNDS.pkg[1]));
// the typed lettering under the light rule moves with the plan; the №1 callout keeps the top's air
const DY = MY - 128;
const X = (x) => (MX + K * x).toFixed(1);
const Y = (y) => (MY + K * y).toFixed(1);

// ---- brightness bands: how bright the lit part is = line coverage of what the
// suite loaded.  Hue + hatch together: full bright is open halo, paler light
// gains hatch — accent first, red where the light itself is failing.
const BAND = (line) => (line == null ? null : line >= 95 ? 'b1' : line >= 85 ? 'b2' : line >= 70 ? 'b3' : 'b4');
const BANDS = {
  b1: { fill: 'var(--halo)' },      // ≥95% — full bright, open glow
  b2: { fill: `url(#${P}-g2)` },    // 85–95% — bright, faint accent hatch
  b3: { fill: `url(#${P}-g3)` },    // 70–85% — pale, red hatch
  b4: { fill: `url(#${P}-g4)` },    // <70% — guttering, dense red
};
const CAT_BADGE = {
  m: { badge: 'sk fp', num: 'lbl' },    // metered
  e: { badge: 'ska fp', num: 'lbla' },  // e2e light only
  u: { badge: 'sks fp', num: 'lbls' },  // tests run, meter cannot attach
  n: { badge: 'skr fp', num: 'lblr' },  // untested — full shadow
  z: { badge: 'sks fp2', num: 'lbls' }, // no mass
};

// [n, name, dist, cat, x, y, srcFiles, srcSloc, specFiles, specSloc,
//  litFiles, litSloc, extent%, line%, branch%, func%]
// Placement, numbering and district come from sheet 7's PLACED table — the two
// plates overlay building for building because they are the same table; the
// counts come from the two plates.  extent = sloc of the src files the suite
// LOADED ÷ the member's src sloc, both measured at the same ref.
const M = PLACED.map(([n, name, dir, dist, , x, y]) => {
  const c = cityOf(dir), s = shadowOf(dir);
  return [n, name, dist, s.cat, x, y, c.srcFiles, c.srcSloc, c.specFiles, c.specSloc,
    s.litFiles ?? null, s.litSloc ?? null, s.extent ?? null, s.line ?? null, s.branch ?? null, s.func ?? null];
});
const SH = new Map(PLACED.map(([n, , dir]) => [n, shadowOf(dir)]));

// exported: the 3D city lights from THIS survey, so the two lanes cannot drift
export const SURVEY = M.map(([n, , , cat, , , , , , , , , ext, line, branch, func]) =>
  ({ n, cat, ext, line, branch, func }));
// and the plate it was metered at, so the 3D lane's prose cites the same ref
export const SURVEY_META = {
  ref: SHADOW.ref, sha: SHADOW.sha, date: dayOf(SHADOW.generatedAtTime),
  metered: SHADOW.totals.metered, basis: BASIS,
};

const geom = new Map(M.map((r) => {
  const [n, name, dist, cat, x, y, , sl, , pl, , , ext] = r;
  const s = S(sl);
  const sa = pl ? S(pl) : 0;
  const ax = x + s + AG, ay = y + (s - sa) / 2;
  return [n, { n, name, dist, cat, x, y, s, sa, ax, ay, ext, r }];
}));
const g = (n) => geom.get(n);
// №16's callout ranks its line coverage among the metered members, off the plate
const PALE = M.filter((r) => r[3] === 'm' && r[13] !== null).sort((a, b) => a[13] - b[13]).map((r) => r[0]);
const PALE_W = ['the palest', 'the second-palest', 'the third-palest'][PALE.indexOf(16)] ?? 'a pale';
// the same plots as sheet 7, drawn in plan: assert them here too, under this plate's name
assertPlots('plate 7A', [...geom.values()].flatMap(plotsOf));

// The lamp sits east (the annex side); its light reaches a strip of the building
// from the east face inward.  Lit width = side · (sloc the suite loads ÷ src sloc);
// the remainder of the footprint stays in shadow.
function member(n) {
  const b = g(n);
  const { cat, x, y, s, sa, ax, ay } = b;
  const line = b.r[13];
  const R = (px, py, w, h, attrs) => `<rect x="${X(px)}" y="${Y(py)}" width="${(K * w).toFixed(1)}" height="${(K * h).toFixed(1)}" ${attrs}/>`;
  const cone = sa && cat !== 'n'
    ? `<polygon points="${X(ax)},${Y(ay)} ${X(x + s)},${Y(y)} ${X(x + s)},${Y(y + s)} ${X(ax)},${Y(ay + sa)}" class="fhalo"/>`
    : '';
  if (cat === 'z') return R(x, y, s, s, 'class="sks fnone" stroke-dasharray="2 3"');
  if (cat === 'n') {
    // no lamp anywhere — the whole building stands in shadow
    return `${R(x, y, s, s, 'class="sk fp"')}${R(x, y, s, s, `fill="url(#${P}-sh)"`)}${R(x, y, s, s, 'class="sk fnone"')}`;
  }
  if (cat === 'e') {
    // real light from the playwright rig, but no meter reads it — accent wash
    return `${cone}${R(x, y, s, s, 'class="sk fp"')}${R(x, y, s, s, `fill="url(#${P}-se)"`)}
${R(x, y, s, s, 'class="ska fnone" stroke-dasharray="5 4"')}`;
  }
  if (cat === 'u') {
    // tests run but no meter attaches — an outline of light, nothing painted
    const rays = sa
      ? `<line x1="${X(ax)}" y1="${Y(ay)}" x2="${X(x + s)}" y2="${Y(y)}" class="sks" stroke-dasharray="2 4"/>
<line x1="${X(ax)}" y1="${Y(ay + sa)}" x2="${X(x + s)}" y2="${Y(y + s)}" class="sks" stroke-dasharray="2 4"/>` : '';
    return `${rays}${R(x, y, s, s, 'class="sk fp"')}`;
  }
  // metered: lit strip from the lamp side, shadow strip beyond the light's reach
  const e = (b.ext ?? 0) / 100;
  const litW = s * e, shW = s - litW;
  // a lamp that lights nothing of its own — no cone, all shadow
  const lamp = b.ext === 0 ? '' : cone;
  const lit = litW > 0 ? R(x + shW, y, litW, s, `fill="${BANDS[BAND(line) ?? 'b1'].fill}"`) : '';
  const sh = shW > 0.01 ? R(x, y, shW, s, `fill="url(#${P}-sh)"`) : '';
  const term = litW > 0 && shW > 0.01
    ? `<line x1="${X(x + shW)}" y1="${Y(y)}" x2="${X(x + shW)}" y2="${Y(y + s)}" class="skf"/>` : '';
  return `${lamp}${R(x, y, s, s, 'class="sk fp"')}${lit}${sh}${term}${R(x, y, s, s, 'class="sk fnone"')}`;
}

function furniture(n) {
  const b = g(n);
  const t = CAT_BADGE[b.cat];
  // the annex is the lamp — drawn glowing, not ghosted
  const annex = b.sa
    ? `<rect x="${X(b.ax)}" y="${Y(b.ay)}" width="${(K * b.sa).toFixed(1)}" height="${(K * b.sa).toFixed(1)}" class="sks fhalo"/>`
    : '';
  const lift = BADGE_LIFT[n] ?? 0, dx = BADGE_DX[n] ?? 0;
  const bx = +X(b.x + b.s / 2 + dx), by = +Y(b.y) - 11 - lift;
  return `${annex}
<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="8.5" class="${t.badge}"/>
${txt(bx.toFixed(1), (by + 3.2).toFixed(1), String(n), t.num, 'middle')}`;
}
// 40 stands under the release tower: its badge sits on its own north edge
const BADGE_LIFT = { 40: -22 };
// 16 stands under the release tower's south-west corner: its badge steps west of it
// 61 stands under the runtime's annex: its badge steps west of it
const BADGE_DX = { 16: -9, 61: -50 };

// ---- districts: sheet 7's padded plan bounds, imported ---------------------------
// each district's drawn edge in screen units, so lettering can key off it
const EDGE = Object.fromEntries(Object.entries(DISTRICT_BOUNDS).map(([d, [x1, y1, x2, y2]]) =>
  [d, { x1: +X(x1), y1: +Y(y1), x2: +X(x2), y2: +Y(y2) }]));
const districts = Object.values(EDGE).map(({ x1, y1, x2, y2 }) =>
  `<rect x="${x1}" y="${y1}" width="${(x2 - x1).toFixed(1)}" height="${(y2 - y1).toFixed(1)}" class="skf fnone" stroke-dasharray="5 4"/>`).join('\n');

// a callout stands in clear air: off every mass, and cut by no district edge
const EM = { lblr: 9.5, lblf: 10, lbls: 10 };
function assertClear(who, x, baselines, lines) {
  const w = Math.max(...lines.map(([s, cls]) => s.length * EM[cls] * 0.46));
  const c = { x1: x, y1: baselines[0] - 10, x2: x + w, y2: baselines.at(-1) + 3 };
  const apart = (r) => c.x2 <= r.x1 || r.x2 <= c.x1 || c.y2 <= r.y1 || r.y2 <= c.y1;
  const inside = (r) => c.x1 >= r.x1 && c.x2 <= r.x2 && c.y1 >= r.y1 && c.y2 <= r.y2;
  const at = `[${c.x1.toFixed(1)} ${c.y1.toFixed(1)} → ${c.x2.toFixed(1)} ${c.y2.toFixed(1)}]`;
  for (const b of geom.values()) {
    const r = { x1: +X(b.x), y1: +Y(Math.min(b.y, b.sa ? b.ay : b.y)), x2: +X(b.sa ? b.ax + b.sa : b.x + b.s), y2: +Y(Math.max(b.y + b.s, b.sa ? b.ay + b.sa : 0)) };
    if (!apart(r)) throw new Error(`sheet 7A: ${who}'s callout ${at} lands on №${b.n} ${b.name}`);
  }
  for (const [d, r] of Object.entries(EDGE)) {
    if (!apart(r) && !inside(r)) throw new Error(`sheet 7A: ${who}'s callout ${at} is cut by the ${d} district's edge`);
  }
}

const bodies = M.map(([n]) => member(n)).join('\n');
const furn = M.map(([n]) => furniture(n)).join('\n');

// ---- aggregates, all derived from the two plates --------------------------------
const T = SHADOW.totals;
const dRows = (d) => M.filter((r) => r[2] === d);
const dAgg = (d) => {
  const rows = dRows(d), met = rows.filter((r) => r[3] === 'm');
  const s = (f) => rows.reduce((a, r) => a + f(r), 0);
  const ms = (f) => met.reduce((a, r) => a + f(r), 0);
  return {
    n: rows.length, metered: met.length,
    sloc: s((r) => r[7]), litSloc: ms((r) => r[11] ?? 0), meteredSloc: ms((r) => r[7]),
    lines: ms((r) => SH.get(r[0]).lines ?? 0), linesHit: ms((r) => SH.get(r[0]).linesHit ?? 0),
    branches: ms((r) => SH.get(r[0]).branches ?? 0), branchesHit: ms((r) => SH.get(r[0]).branchesHit ?? 0),
  };
};
const DP = dAgg('pkg'), DA = dAgg('app'), DT = dAgg('tool');
// the spread of spec-to-source ratios across the district, read off the same rows
const PKG_RATIOS = M.filter((r) => r[2] === 'pkg' && r[3] === 'm' && r[7] && r[9]).map((r) => r[9] / r[7]);
// the product's dark corners: only a types-only package, which no runtime meter can light, may stand there
const DARK_PKG = M.filter((r) => r[2] === 'pkg' && r[3] === 'n');
const TYPES_ONLY = ['ui-router-registry', '@repo/router-types'];
if (DARK_PKG.some((r) => !TYPES_ONLY.includes(r[1]))) throw new Error(`sheet 7A: the notes call the product's dark corners types only, and ${DARK_PKG.map((r) => r[1]).join(', ')} stand in shadow`);
const ANNEX_RANGE = `${Math.min(...PKG_RATIOS).toFixed(1)}–${Math.max(...PKG_RATIOS).toFixed(1)}×`;
// the yard's habit, counted rather than asserted: source a metered suite never loads
const wrapperSloc = M.filter((r) => r[2] === 'tool' && r[3] === 'm')
  .reduce((a, r) => a + (r[7] - (r[11] ?? 0)), 0);
const wrapperFiles = M.filter((r) => r[2] === 'tool' && r[3] === 'm')
  .reduce((a, r) => a + (r[6] - (r[10] ?? 0)), 0);

// ---- schedule --------------------------------------------------------------------
const CAT_TEXT = {
  m: 'metered', e: 'e2e light only', u: 'tests run, no meter', n: 'FULL SHADOW — no suite', z: 'no mass',
};
// the plugin's note counts its own full meters off the plate
const NAV_FULL = ['line', 'branch', 'func'].filter((k) => SH.get(4)[k] === 100).length;
const guardFail = (n, said) => { throw new Error(`sheet 7A: №${n}'s note says ${said}, and the plate says otherwise`); };
// a package whose only dark file is its barrel
const barrelOnly = (n, lit) => (SH.get(n).shadow?.length === 1 && SH.get(n).shadow[0] === 'src/index.ts'
  ? `${lit} lit; the barrel in shadow` : guardFail(n, 'only the barrel is in shadow'));
// a renderer-free package whose dark files are its barrel and its route-types module
const barrelAndTypes = (n, lit) => (SH.get(n).shadow?.join() === 'src/index.ts,src/route-types.ts'
  ? `${lit} lit; barrel and route types in shadow` : guardFail(n, 'only the barrel and the route types are in shadow'));
// the apps lettering names what lives on e2e light alone: the rig and the demos it drives
const E_APPS = M.filter((r) => r[2] === 'app' && r[3] === 'e');
if (!E_APPS.some((r) => r[0] === 9)) throw new Error('sheet 7A: the apps lettering says the rig lives on e2e light alone, and the plate says otherwise');
const E_DEMOS = `${['no', 'one', 'two', 'three', 'four', 'five'][E_APPS.length - 1]} demo${E_APPS.length === 2 ? '' : 's'}`;
// prose only — every figure in the schedule is computed from the two plates
const NOTE = {
  1: SH.get(1).shadow?.join() === 'src/index.ts,src/interface.ts,src/pure.ts,src/register.ts,src/runtime-interface.ts,src/runtime-tag-map.ts,src/runtime-types.ts' ? 'in shadow: barrels + type modules' : guardFail(1, 'only barrels and type modules are in shadow'),
  2: SH.get(2).shadow?.join() === 'src/mount-hooks.ts,src/prerender-thread.ts,src/ssr-router.ts' ? 'in shadow: the prerender worker thread and two type modules' : guardFail(2, 'only the prerender worker thread, the simulate hook types, and the ssr router types are in shadow'),
  3: SH.get(3).shadow?.join() === 'src/index.ts,src/router-store.ts' ? 'in shadow: the barrel and the router-store.ts re-export' : guardFail(3, 'the barrel and the router-store.ts re-export are in shadow'),
  4: NAV_FULL === 3 ? 'all three meters read 100' : `${['no', 'one', 'two'][NAV_FULL]} of three meters read 100`,
  5: 'tests pass · no provider in browser mode',
  6: 'lit only by the Playwright rig',
  7: 'lit only by the Playwright rig',
  8: 'route table lit (no functions to meter)',
  9: 'the rig itself — its sloc are support code',
  10: 'worker lit · the site sees only e2e light',
  11: 'StackBlitz copies stay dark',
  12: 'cores lit, CLI wrappers in shadow',
  13: 'builds the API pages, tests nothing',
  14: 'no self-suite — it IS the d.ts test',
  15: SH.get(15).shadow?.join() === 'src/branch-ci-gate.ts,src/upload-bundle-stats.ts' ? 'the gate\'s core lit, both CLI wrappers in shadow' : guardFail(15, 'both CLI wrappers are in shadow and the gate\'s core is lit'),
  16: `${SH.get(16).shadow.map((f) => f.replace(/^src\//, '')).join(' + ')} in shadow · the rest lit`,
  17: SH.get(17).shadow?.join() === 'preview-deployment.ts' ? 'the deploy watch lit; the preview-deployment CLI in shadow' : guardFail(17, 'only preview-deployment.ts is in shadow'),
  18: 'size probe, advisory · its cores lit',
  19: 'ranges.ts lit; the CI guards unmetered',
  20: 'the check lane, lit by its own suite',
  21: SH.get(21).shadow?.join() === 'src/test-repo.ts' ? 'the release-it config and its notes lit; the test-repo helper in shadow' : guardFail(21, 'only the test-repo helper is in shadow'),
  22: SH.get(22).shadow?.length === 0 ? 'the template checker, lit wall to wall' : guardFail(22, 'lit wall to wall'),
  23: 'the spec helpers lit, the setup in shadow',
  24: 'wrapper only',
  25: 'rebase.ts lit · CLI wrapper in shadow',
  26: 'canary lights inner-html.ts, not append.ts',
  27: 'ambient types — nothing to light',
  28: SH.get(28).cat === 'z' && SH.get(28).srcFiles === 0 ? 'an oxlint config and its glob test — no source to light' : guardFail(28, 'there is no source to light'),
  30: 'a one-line parser shim — nothing to light',
  31: 'vendored rules, lit wall to wall',
  32: 'reserve lit — driver + CLI in shadow',
  33: 'the manifest reads lit, types.ts in shadow',
  34: SH.get(34).litFiles === 2 && SH.get(34).shadow.every((f) => f.startsWith('rules/')) ? 'the formatter and the complexity ceiling lit · the repo rules in shadow' : guardFail(34, 'only the repo rules are in shadow'),
  35: 'the lint-lane guards, half lit',
  36: 'the effect demo — e2e light only',
  37: 'the bindings lit; the barrel in shadow',
  38: 'the bridge lit, its own barrel dark',
  39: 'report.ts lit, the crap-report CLI in shadow',
  40: 'vendored rules with no suite of their own',
  41: barrelOnly(41, 'the bindings'),
  42: barrelAndTypes(42, 'the signal mirror'),
  43: SH.get(43).shadow?.join() === 'src/hook-types.ts,src/index.ts,src/route-types.ts' ? 'the SubscriptionRef and the hooks lit; barrel and two type modules in shadow' : guardFail(43, 'only the barrel, the hook types, and the route types are in shadow'),
  44: SH.get(44).shadow?.length === 0 ? 'private · the inlined snapshot, lit wall to wall' : guardFail(44, 'lit wall to wall'),
  45: SH.get(45).cat === 'n' ? 'the signals demo — no test script' : guardFail(45, 'no test script'),
  46: `${SH.get(46).shadow.map((f) => f.replace(/^src\//, '')).join(' + ')} in shadow · the rest lit`,
  47: barrelAndTypes(47, 'the store'),
  48: SH.get(48).shadow?.join() === 'src/ci-logs.ts' ? 'the CLI wrapper in shadow, the cores lit' : guardFail(48, 'only the CLI wrapper is in shadow'),
  49: SH.get(49).shadow?.length === 0 && SH.get(49).litFiles === 2 ? 'private · both halves of the gate lit' : guardFail(49, 'both halves are lit'),
  50: SH.get(50).cat === 'm' && SH.get(50).litFiles === 0 ? 'types only, dark by design — its node tests light no source, its type tests run under typecheck' : guardFail(50, 'its node tests light no source'),
  51: SH.get(51).shadow?.length === 0 ? 'the ledger model and its fixtures, lit wall to wall' : guardFail(51, 'lit wall to wall'),
  52: SH.get(52).shadow?.length === 0 ? 'the diff worker, every file lit' : guardFail(52, 'every file is lit'),
  53: SH.get(53).shadow?.length === 0 ? 'the ledger worker, every file lit' : guardFail(53, 'every file is lit'),
  54: SH.get(54).shadow?.length === 0 ? 'private · the status mirror, lit wall to wall' : guardFail(54, 'lit wall to wall'),
  55: SH.get(55).shadow?.length && SH.get(55).shadow.every((f) => !f.endsWith('.core.ts')) ? `${SH.get(55).shadow.length} CLI wrappers in shadow, the cores lit` : guardFail(55, 'only CLI wrappers are in shadow'),
  56: SH.get(56).shadow?.length === 0 ? 'the syntax, lit wall to wall' : guardFail(56, 'lit wall to wall'),
  57: SH.get(57).shadow?.length === 0 ? 'the example checker, every file lit' : guardFail(57, 'every file is lit'),
  58: `${SH.get(58).shadow.map((f) => f.replace(/^src\//, '')).join(' + ')} in shadow · the rest lit`,
  59: SH.get(59).shadow?.length === 0 ? 'the Cloudflare client, every file lit' : guardFail(59, 'every file is lit'),
  60: SH.get(60).shadow?.length === 0 ? 'the JSON output flags, lit wall to wall' : guardFail(60, 'lit wall to wall'),
  61: `${SH.get(61).shadow.map((f) => f.replace(/^src\//, '')).join(' + ')} in shadow · the recorder and the panel lit`,
  62: barrelOnly(62, 'the span reporter'),
  63: SH.get(63).shadow?.join() === 'src/observable-router.ts' ? 'private · the event adapter lit; its router types in shadow' : guardFail(63, 'only the router types are in shadow'),
  64: SH.get(64).shadow?.join() === 'src/backfill.ts' ? 'the backfill CLI wrapper in shadow, the readers and writers lit' : guardFail(64, 'only the backfill CLI wrapper is in shadow'),
  65: SH.get(65).cat === 'n' ? 'the frozen 1.x docs worker — config only, no test script' : guardFail(65, 'no test script'),
  66: SH.get(66).shadow?.join() === 'src/resolve-types.ts' ? 'its resolve types alone in shadow, the eleven doors and the runtime behind them lit' : guardFail(66, 'only the resolve types are in shadow'),
  67: SH.get(67).shadow?.length === 0 ? 'private · the shared url code, lit wall to wall' : guardFail(67, 'lit wall to wall'),
  68: SH.get(68).cat === 'n' ? 'the differential harness — the runtime suites run it, no test script of its own' : guardFail(68, 'no test script'),
  69: SH.get(69).cat === 'n' ? 'private · the router types the runtime and lit-ui-router share, held by type tests, no test script' : guardFail(69, 'no test script'),
  70: SH.get(70).cat === 'n' ? 'the runtime demo — no test script; the e2e rig’s runtime suite drives its build' : guardFail(70, 'no test script'),
  71: SH.get(71).shadow?.length === 0 ? 'the pnpm workspace readers, every file loaded by its suite' : guardFail(71, 'no file in shadow'),
  72: SH.get(72).shadow?.length === 0 ? 'private · the state param walk, lit wall to wall' : guardFail(72, 'lit wall to wall'),
};
const pctS = (v) => (v == null ? '—' : `${v}%`);
// №12's callout stands under the shopfront district and east of the yard's edge; its leader ends on the lamp's east face
const C12 = { x: EDGE.tool.x2 + 12, y: [14, 27, 39, 51].map((d) => EDGE.site.y2 + d) };
C12.lines = [
  ['№12 @tools/release — the yard in one building:', 'lblr'],
  [`${g(12).r[10]} files lit at ${pctS(g(12).r[13])} bright; ${g(12).r[6] - g(12).r[10]} in shadow, ${fmt(g(12).r[7] - g(12).r[11])} sloc —`, 'lblf'],
  ['the publish halt is lit at its core', 'lblf'],
  ['and dark at its process edge', 'lblf'],
];
assertClear('№12', C12.x, C12.y, C12.lines);
// №26's callout stands on the product district's south strip, over the lamp it names
const C26 = { x: +X(g(42).ax + g(42).sa) + 7, y: [29, 17, 5].map((d) => EDGE.pkg.y2 - d) };
C26.lines = [
  ['№26 happy-dom — a lamp half on itself:', 'lbls'],
  [`its canary spec lights ${g(26).r[11]} of ${g(26).r[7]} sloc, the innerHTML`, 'lblf'],
  ['workaround; append.ts is lit from №1’s lamp', 'lblf'],
];
assertClear('№26', C26.x, C26.y, C26.lines);
// №5's callout stands east of the proving ground; its leader runs back between №6 and №7 to the lamp's east face
const C5 = { x: EDGE.app.x2 + 14, y: [-12, 0, 12].map((d) => (+Y(g(6).y + g(6).s) + +Y(g(7).y)) / 2 - 11 + d) };
C5.lines = [
  ['№5 sample-app-shared — an outline of light:', 'lbls'],
  ['its unit tests pass, but browser-mode vitest cannot', 'lblf'],
  ['load a meter the repo never installed', 'lblf'],
];
assertClear('№5', C5.x, C5.y, C5.lines);
const schedRow = ([n, name, , cat, , , sf, sl, , , lf, ls, ext, line, br, fn]) => {
  if (!NOTE[n]) throw new Error(`sheet 7A: member ${n} has no NOTE row`);
  return cat === 'm'
    ? [n, name, `${lf} / ${sf}`, `${fmt(ls)} / ${fmt(sl)}`, pctS(ext), pctS(line), pctS(br), pctS(fn), NOTE[n]]
    : [n, name, '—', '—', '—', '—', '—', '—', `${CAT_TEXT[cat]} · ${NOTE[n]}`];
};
const TOTAL_LINE = `TOTAL — ${T.metered} members metered: ${fmt(T.linesHit)} of ${fmt(T.lines)} metered lines lit (${pct1(T.linesHit, T.lines)}%)`
  + ` · branches ${fmt(T.branchesHit)}/${fmt(T.branches)} (${pct1(T.branchesHit, T.branches)}%)`
  + ` · functions ${fmt(T.funcsHit)}/${fmt(T.funcs)} (${pct1(T.funcsHit, T.funcs)}%)`
  + ` · lit extent ${fmt(T.litSloc)}/${fmt(T.meteredSrcSloc)} sloc (${pct1(T.litSloc, T.meteredSrcSloc)}%) · ${BASIS}`;
const SCHEDULE = schedule('SHADOW SCHEDULE — per member: files and sloc the suite lights / authored · L line · B branch · F function coverage of the lit files',
  ['#', 'member', 'files lit', 'sloc lit', 'extent', 'L', 'B', 'F', 'note'], M.map(schedRow), TOTAL_LINE);
// the figure ends 20 px under the lowest of the district edges, the yard's lettering and №12's callout
// the yard's lettering and №16's callout stand under the yard's south edge
const YARD_Y = EDGE.tool.y2 + 18;
const VH = Math.ceil(Math.max(...Object.values(EDGE).map((d) => d.y2), YARD_Y + 25, C12.y.at(-1))) + 20;

// the shopfront's lettering stands east of its edge, 195 px at its widest
const VB_W = Math.max(1560, Math.ceil(EDGE.site.x2 + 195), Math.ceil(C5.x + 250));
const svg = `<svg viewBox="0 0 ${VB_W} ${VH}" role="img" aria-label="Plan view of sheet 7's census city—all ${M.length} workspace members in the same four dashed districts—with each member's spec annex drawn as a lamp casting its own test suite's coverage onto the footprint. The lit strip shows the share of source files loaded from the lamp side, its brightness encodes line coverage of loaded files, and unloaded source stays in dark shadow hatch. Across ${T.metered} metered members, the packages district glows nearly wall to wall, while the instrument yard lights its .core.ts files brightly and leaves CLI wrappers in shadow (notably release, build_and_test, workers-builds, and lcov-rebase). Red badges mark members with no test suite; accent hatch marks ${E_DEMOS} and the Playwright host, which run under unmetered end-to-end tests; and tools/happy-dom's canary spec lights only the workaround it guards. A shadow schedule below gives exact per-member figures.">
${defs(P)}
<defs>
  <!-- shadow must darken in BOTH themes: a black wash (never ink, which is light
       in cyanotype) carrying a faint ink hatch for texture -->
  <pattern id="${P}-sh" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="4" height="4" fill="rgba(0,0,0,0.38)"/>
    <line x1="0" y1="0" x2="0" y2="4" stroke="var(--ink)" stroke-width="1" opacity="0.30"/>
  </pattern>
  <pattern id="${P}-g2" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="5" height="5" fill="var(--halo)"/>
    <line x1="0" y1="0" x2="0" y2="5" stroke="var(--accent)" stroke-width="1" opacity="0.45"/>
  </pattern>
  <pattern id="${P}-g3" width="5.5" height="5.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="5.5" height="5.5" fill="var(--halo)"/>
    <line x1="0" y1="0" x2="0" y2="5.5" stroke="var(--red)" stroke-width="1.1" opacity="0.7"/>
  </pattern>
  <pattern id="${P}-g4" width="3.5" height="3.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <line x1="0" y1="0" x2="0" y2="3.5" stroke="var(--red)" stroke-width="1"/>
  </pattern>
  <pattern id="${P}-se" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
    <line x1="0" y1="0" x2="0" y2="6" stroke="var(--accent)" stroke-width="1" opacity="0.55"/>
  </pattern>
</defs>

${txt(VB_W - 40, 34, 'LIGHT RULE — lit strip = side · (sloc the suite loads ÷ src sloc), from the lamp side · brightness = line coverage of what it loads', 'lbls', 'end')}
${districts}
${bodies}
${furn}

<!-- district lettering + aggregates -->
<!-- over the district's north edge: the district is full to its walls -->
${txt(120, EDGE.pkg.y1 - 47, 'packages/ — THE PRODUCT', 'lblb')}
${txt(120, EDGE.pkg.y1 - 33, `lit ${pct1(DP.litSloc, DP.meteredSloc)}% of metered district sloc`, 'lblf')}
${txt(120, EDGE.pkg.y1 - 21, `${pct1(DP.linesHit, DP.lines)}% of ${fmt(DP.lines)} lines, branches ${pct1(DP.branchesHit, DP.branches)}%`, 'lblf')}
${txt(120, EDGE.pkg.y1 - 9, `bought by sheet 7's ${ANNEX_RANGE} annexes`, 'lblf')}

<!-- over the district's north edge: the shopfront's north row leaves no air under it -->
${txt(EDGE.app.x1, EDGE.app.y1 - 29, 'apps/ — THE PROVING GROUND', 'lblb')}
${txt(EDGE.app.x1, EDGE.app.y1 - 15, `${DA.metered} metered member${DA.metered === 1 ? '' : 's'} · ${E_DEMOS} + the rig`, 'lblf')}
${txt(EDGE.app.x1, EDGE.app.y1 - 3, 'live on e2e light alone · №5 tests pass with no meter', 'lblf')}

<!-- east of the district's edge -->
${txt(EDGE.site.x2 + 14, 545 + DY, 'www/ + examples/ —', 'lblb')}
${txt(EDGE.site.x2 + 14, 560 + DY, 'THE SHOPFRONT', 'lblb')}
${txt(EDGE.site.x2 + 14, 573 + DY, 'the worker: fully lit —', 'lblf')}
${txt(EDGE.site.x2 + 14, 585 + DY, `a ${fmt(g(10).r[11])}-sloc sliver of ${fmt(g(10).r[7])}`, 'lblf')}
${txt(EDGE.site.x2 + 14, 597 + DY, `examples: ${fmt(g(11).r[11] ?? 0)} of ${fmt(g(11).r[7])} sloc lit,`, 'lblf')}
${txt(EDGE.site.x2 + 14, 609 + DY, 'the copies dark', 'lblf')}
${leader(EDGE.site.x2 + 8, 569 + DY, EDGE.site.x2, 569 + DY)}

<!-- under the district's south edge -->
${txt(96, YARD_Y, 'tools/ — THE INSTRUMENT YARD', 'lblb')}
${txt(96, YARD_Y + 13, `${DT.metered} metered members: ${pct1(DT.linesHit, DT.lines)}% of ${fmt(DT.lines)} lines lit — the lamps reach ${pct1(DT.litSloc, DT.sloc)}% of the yard’s ${fmt(DT.sloc)} sloc`, 'lblf')}
${txt(96, YARD_Y + 25, 'the habit, visible from the air: every .core.ts lit, every CLI wrapper left in shadow', 'lblf')}

<!-- callouts -->
${txt(620, 56, `№1 lit-ui-router — ${pctS(g(1).r[12])} of the footprint lit, ${pctS(g(1).r[13])} bright`, 'lbla')}
${txt(620, 70, `in shadow: ${g(1).r[6] - g(1).r[10]} files, ${fmt(g(1).r[7] - g(1).r[11])} sloc — the barrels`, 'lblf')}
${txt(620, 82, 'and modules of type declarations', 'lblf')}
${leader(612, 78, X(g(1).ax + g(1).sa * 0.4), Y(g(1).ay + 20))}

${C5.lines.map(([s, cls], i) => txt(C5.x, C5.y[i], s, cls)).join('\n')}
${leader(C5.x - 6, C5.y[1] - 3, X(g(5).ax + g(5).sa), C5.y[1] - 3)}

${C26.lines.map(([s, cls], i) => txt(C26.x, C26.y[i], s, cls)).join('\n')}
${leader(C26.x + 40, C26.y[2] + 5, X(g(26).x + g(26).s / 2), Y(g(26).y) - 22)}

${C12.lines.map(([s, cls], i) => txt(C12.x, C12.y[i], s, cls)).join('\n')}
${leader(C12.x - 6, C12.y[1] + 5, X(g(12).ax + g(12).sa), Y(g(12).ay + g(12).sa / 2))}

${txt(600, YARD_Y, `№16 @tools/shared — ${PALE_W} light thrown: ${pctS(g(16).r[13])} line, ${pctS(g(16).r[15])} function`, 'lbls')}
${txt(600, YARD_Y + 13, `${SH.get(16).shadow.map((f) => f.replace(/^src\//, '')).join(', ')} stand in shadow; the rest is lit`, 'lblf')}
${leader(594, YARD_Y - 4, X(g(16).x + g(16).s / 2), +Y(g(16).y + g(16).s) + 2)}

</svg>`;

export const sheet7a = {
  num: '7A', id: 'shadow', rev: 'U',
  title: 'THE SHADOW SURVEY',
  sub: `ALTITUDE 3½ — ALTERNATE PLATE TO SHEET 7: the measured city under its own test light · same city as sheet 7, ${M.length} members · reach = the source each suite loads, brightness = line coverage of what it loads · ${BASIS}`,
  scale: 'WHOLE WORKSPACE',
  form: 'SHADOW PLAN',
  svg,
  schedule: SCHEDULE,
  caption: `Across ${T.metered} metered members of sheet 7’s city, test coverage is bright far more often than it is wide. Each member’s own suite runs under a coverage meter and projects two quantities onto its footprint: reach (the share of source files loaded) and brightness (line coverage of the loaded files).`,
  notes: `
<p><strong>Method.</strong> Footprints, annexes, and districts come from sheet 7's plate (<a href="${PLATES}/census-city.json"><code>census-city.json</code></a>), and coverage light comes from <a href="${PLATES}/census-shadow.json"><code>census-shadow.json</code></a> (${BASIS}), so census and meter measure one tree at one ref. ${T.metered} of the ${M.length} members carry a meter. Without editing repo files, the probe meters members with <code>test:coverage</code> via <a href="${HOME.turbo}"><code>turbo run test:coverage</code></a>, <a href="${HOME.nodeTest}"><code>node:test</code></a> suites via <code>--experimental-test-coverage</code> and the <a href="${HOME.lcov}">lcov</a> reporter, and <a href="${HOME.vitest}"><code>vitest</code></a> suites via <a href="${HOME.v8}"><code>--coverage.enabled --coverage.provider=v8</code></a>. Because V8 remaps to executable lines while Node counts raw lines, brightness bands stay per-meter on the drawing and are summed only in the schedule total. A file is lit if the suite executes it; extent is lit-file sloc divided by member source sloc.</p>
<p><strong>Published packages are lit almost wall to wall.</strong> Published packages meter ${pct1(DP.linesHit, DP.lines)}% of ${fmt(DP.lines)} lines across ${pct1(DP.litSloc, DP.meteredSloc)}% of their metered source. What stays unlit is mostly entry barrels and modules of type declarations, which no runtime meter executes.${DARK_PKG.map((r) => ` ${dirLink(PLACED.find((p) => p[0] === r[0])[2], `<code>${r[1]}</code>`)} stands dark for the same reason: it ships types only, has no test script, and runs its type tests under <code>typecheck</code>.`).join('')} Sheet 7's ${ANNEX_RANGE} product annexes buy near-total coverage where the repo prioritizes it.</p>
<p><strong>Bright cores, dark wrappers.</strong> Across the instrument yard—${dirLink('tools/release', '<code>@tools/release</code>')}, ${dirLink('tools/build_and_test', '<code>build_and_test</code>')}, ${dirLink('tools/workers-builds', '<code>workers-builds</code>')}, and ${dirLink('tools/lcov-rebase', '<code>lcov-rebase</code>')}—<code>.core.ts</code> logic is heavily lit while CLI wrappers stay dark. ${fmt(wrapperSloc)} sloc across ${wrapperFiles} process-edge files is never loaded by any suite, while the underlying logic meters ${pct1(DT.linesHit, DT.lines)}%. ${dirLink('tools/compat-guards', '<code>compat-guards</code>')} takes the split to its extreme: only ${srcLink('tools/compat-guards/src/ranges.ts', '<code>ranges.ts</code>')} is unit-lit, while its guard lanes run in CI without a meter. ${dirLink('tools/happy-dom', '<code>@tools/happy-dom</code>')} splits its light differently: its conformance canary targets <a href="${HOME.happyDom}">happy-dom upstream</a> and lights ${srcLink('tools/happy-dom/src/inner-html.ts', '<code>inner-html.ts</code>')}, leaving ${srcLink('tools/happy-dom/src/append.ts', '<code>append.ts</code>')} lit only indirectly from ${dirLink('packages/lit-ui-router', '<code>lit-ui-router</code>')}'s suite.</p>
<p><strong>The plate distinguishes unmetered suites from untested code.</strong> The ${E_DEMOS} and the <a href="${HOME.playwright}">Playwright</a> host carry accent hatch rather than brightness bands: end-to-end tests exercise the built docs site but emit no lcov, so the plate marks them as unmetered light. That classification is the probe's sole judgment call, guarded by a throw if the rig stops being a Playwright suite. ${dirLink('apps/sample-app-shared', '<code>sample-app-shared</code>')} passes its unit tests, but browser-mode vitest cannot load an uninstalled coverage provider; its light draws as an outline, verified by a second run without the meter. Fully dark members have no suite of their own, though ${dirLink('tools/dts-backtest', '<code>dts-backtest</code>')} and ${dirLink('tools/lit-test-env', '<code>lit-test-env</code>')} execute inside other members' suites.</p>`,
  key: [
    keyRow('<rect x="6" y="3" width="36" height="12" class="sk fp"/>', 'a member’s footprint — sheet 7’s census, plan view'),
    keyRow('<rect x="14" y="3" width="18" height="12" class="sks fhalo"/>', 'its spec annex — the LAMP: the light falls from the tests'),
    keyRow('<rect x="6" y="3" width="36" height="12" fill="var(--halo)"/><rect x="6" y="3" width="36" height="12" class="sk fnone"/>', 'lit ≥95% line — full bright'),
    keyRow('<rect x="6" y="3" width="36" height="12" fill="url(#s7a-g2)"/><rect x="6" y="3" width="36" height="12" class="sk fnone"/>', 'lit 85–95% — bright, faint accent hatch'),
    keyRow('<rect x="6" y="3" width="36" height="12" fill="url(#s7a-g3)"/><rect x="6" y="3" width="36" height="12" class="skr fnone"/>', 'lit 70–85% — pale, red hatch'),
    keyRow('<rect x="6" y="3" width="36" height="12" fill="url(#s7a-g4)"/><rect x="6" y="3" width="36" height="12" class="skr fnone"/>', 'lit below 70% — guttering, dense red'),
    keyRow('<rect x="6" y="3" width="36" height="12" fill="url(#s7a-se)"/><rect x="6" y="3" width="36" height="12" class="ska fnone" stroke-dasharray="5 4"/>', 'e2e light — real, no meter reads it'),
    keyRow('<line x1="4" y1="4" x2="44" y2="4" class="sks" stroke-dasharray="2 4"/><line x1="4" y1="14" x2="44" y2="14" class="sks" stroke-dasharray="2 4"/>', 'an outline of light — tests run, no meter attaches'),
    keyRow('<rect x="6" y="3" width="36" height="12" fill="url(#s7a-sh)"/><rect x="6" y="3" width="36" height="12" class="sk fnone"/>', 'SHADOW — source no suite ever loads'),
    keyRow('<circle cx="24" cy="9" r="7" class="skr fp"/><text x="24" y="12" class="lblr" text-anchor="middle" font-size="9">n</text>', 'fully dark, red badge — no suite at all'),
    keyRow('<rect x="4" y="3" width="24" height="12" class="sk fp"/><rect x="18" y="3" width="10" height="12" fill="var(--halo)"/><rect x="4" y="3" width="14" height="12" fill="url(#s7a-sh)"/><rect x="32" y="5" width="9" height="8" class="sks fhalo"/>', 'lit strip = share of source the suite loads · light from the lamp side'),
  ].join('\n'),
};
