import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { esc, txt, schedule, arrow, isoBlock, isoPt, keyRow, dayOf } from './helpers.mjs';
import { assertPlots, depthSort } from './iso-hidden.mjs';
import { homeLink, homeOf } from './slice-homes.mjs';

const P = 's3';
const OX = 360;

// ---- census: every number below comes from www/atlas.lit-ui-router.dev/data/census-yard.json -------
// Same basis as sheet 4: .ts/.tsx/.js/.mjs under each member's source dir,
// excluding *.d.ts, *.test-d.ts, *.{spec,test}.*, specs/ __tests__/ fixtures/.
// sloc = scc `Code` lines (string-aware: template-literal interiors count as
// code).  @tools/release hosts several instruments, so it is attributed by module
// prefix (see www/atlas.lit-ui-router.dev/generator/census-yard.mjs).
const PLATE = JSON.parse(readFileSync(new URL('../data/census-yard.json', import.meta.url), 'utf8'));
// every massed structure cites a plate row by instrument name — [files, sloc]
const C = (instrument) => {
  const r = PLATE.rows.find((x) => x.instrument === instrument);
  if (!r) throw new Error(`census-yard.json: no row for instrument ${instrument}`);
  return [r.files, r.sloc];
};
const COUNTED = `counted at ${PLATE.ref} @ ${PLATE.sha} (${dayOf(PLATE.generatedAtTime)})`;

// the inset's task-manager figures read the SAME plates sheet 3A draws from,
// so the two sheets cannot disagree about the machine
const HANDOFF = JSON.parse(readFileSync(new URL('../data/census-handoff.json', import.meta.url), 'utf8'));
const CIPLATE = JSON.parse(readFileSync(new URL('../data/census-plate.json', import.meta.url), 'utf8'));
const FILES = JSON.parse(readFileSync(new URL('../data/census-files.json', import.meta.url), 'utf8'));
// the homes the notes name: the repo's instruments, the counter, the checkers, the two task managers and the linters mise pins
const REPO = 'https://github.com/simshanith/lit-ui-router';
const HOME = {
  scc: 'https://github.com/boyter/scc',
  release: `${REPO}/tree/main/tools/release`,
  wintercg: `${REPO}/tree/main/tools/wintercg-globals`,
  dtsBacktest: `${REPO}/tree/main/tools/dts-backtest`,
  vitest: 'https://vitest.dev/',
  compatGuards: `${REPO}/tree/main/tools/compat-guards`,
  playwright: 'https://playwright.dev/',
  shared: `${REPO}/tree/main/tools/shared`,
  typedocPlugin: `${REPO}/tree/main/tools/typedoc-plugin-lit-ui-router`,
  pr449: `${REPO}/pull/449`,
  publint: 'https://publint.dev/',
  attw: 'https://arethetypeswrong.github.io/',
  actions: 'https://docs.github.com/en/actions',
  mise: 'https://mise.jdx.dev/',
  turbo: 'https://turborepo.dev/',
  aqua: 'https://aquaproj.github.io/',
  rumdl: 'https://github.com/rvben/rumdl',
  taplo: 'https://taplo.tamasfe.dev/',
  shellcheck: 'https://www.shellcheck.net/',
  actionlint: 'https://github.com/rhysd/actionlint',
  zizmor: 'https://docs.zizmor.sh/',
};
const PUBLISHED = FILES.members.filter((m) => !m.private).length;
const PKG_MEMBERS = FILES.members.filter((m) => m.dir.startsWith('packages/'));
const PKG_PRIVATE = PKG_MEMBERS.filter((m) => m.private).length;
const WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen'];
const word = (n) => { if (!WORD[n]) throw new Error(`sheet 3: no number word for ${n} — extend WORD`); return WORD[n]; };
const SRC_NOTE = `${word(PKG_MEMBERS.length - PKG_PRIVATE)} published${PKG_PRIVATE ? ` + ${word(PKG_PRIVATE)} private` : ''} — the material`;
// the sample-apps slab is every apps/ member but the e2e harness, named by its suffix
const APP_NOTE = FILES.members
  .filter((m) => m.dir.startsWith('apps/') && m.dir !== 'apps/sample-app-lit-e2e')
  .map((m) => m.name.replace(/^sample-app-(lit-)?/, ''))
  .join(' + ');
const TOOLS = FILES.members.filter((m) => m.dir.startsWith('tools/')).length;
const HW = HANDOFF.workflows, HM = HANDOFF.mise;
const CI_NODES = CIPLATE.pipelines.ci.nodes;

// ---- scale rule ---------------------------------------------------------------
const KS = 1.6;   // iso footprint SIDE = 1.6 · √sloc  (plan units — plan area ∝ sloc)
const KH = 1.5;   // block HEIGHT       = 1.5 px per authored file
const S = (sloc) => KS * Math.sqrt(sloc);
const H = (files) => Math.max(4, KH * files);
const fmt = (v) => v.toLocaleString('en-US');

// ---- gate severity lives in COLOR, never in height -----------------------------
const TIER = {
  halt:   { edge: 'skr', cap: 'fr',  hatch: null, side: `url(#${P}-hr)`, badge: 'skr fp', num: 'lblr' },
  pr:     { edge: 'skr', cap: 'fp',  hatch: 'hr', side: `url(#${P}-hr)`, badge: 'skr fp', num: 'lblr' },
  late:   { edge: 'ska', cap: 'fp',  hatch: 'ha', side: `url(#${P}-ha)`, badge: 'ska fp', num: 'lbla' },
  report: { edge: 'skf', cap: 'fp2', hatch: null, side: `url(#${P}-hx)`, badge: 'skf fp', num: 'lbls' },
  line:   { edge: 'sk',  cap: 'fp',  hatch: null, side: `url(#${P}-hx)`, badge: 'sk fp',  num: 'lbl' },
  art:    { edge: 'skg', cap: 'fg',  hatch: null, side: `url(#${P}-hx)`, badge: 'skg fp', num: 'lbl' },
  off:    { edge: 'sks', cap: 'fp2', hatch: null, side: `url(#${P}-hd)`, badge: 'sks fp', num: 'lbls' },
};
const TIER_TEXT = {
  halt: 'HALTS A PUBLISH', pr: 'STOPS THE PR LINE', late: 'gates a later stage',
  report: 'never gates', line: 'the line itself', art: 'the artifact', off: 'not massed',
};

// ---- structure 1 is a lot: the plate splits its row by package, and each package stands as a tower ----
const SRC = 'src — packages/*/src';
if (!Array.isArray(PLATE.packages)) throw new Error('census-yard.json: no per-package split of structure 1 — rerun census-yard.mjs');
{
  const files = PLATE.packages.reduce((a, p) => a + p.files, 0), sloc = PLATE.packages.reduce((a, p) => a + p.sloc, 0);
  if (files !== C(SRC)[0] || sloc !== C(SRC)[1]) throw new Error(`sheet 3: the towers add to ${files} files / ${sloc} sloc and structure 1's row reads ${C(SRC)[0]} / ${C(SRC)[1]}`);
  const split = PLATE.packages.map((p) => `${p.member}${p.private ? ' (private)' : ''}`).sort().join(', ');
  const members = PKG_MEMBERS.map((m) => `${m.dir}${m.private ? ' (private)' : ''}`).sort().join(', ');
  if (split !== members) throw new Error(`sheet 3: census-yard.json splits structure 1 over [${split}] and census-files.json lists [${members}] under packages/`);
}
// the lot's east edge is the head of the conveyor; LOT is [west, north, east, south] in plan units
const LOT = [-287, -180, 228, 114];
// each tower's north corner by member, placed by hand and sized by the census: the tall ones west, the low ones toward the conveyor
const LOT_AT = {
  'packages/ui-router-server': [-276.5, -172],
  'packages/ui-router-runtime': [-279, -37.7],
  'packages/ui-router-devtools': [-134.7, -172],
  'packages/lit-ui-router-ssr': [-134.7, 10.8],
  'packages/eslint-plugin-lit-ui-router': [-46, 10.8],
  'packages/lit-ui-router': [47.5, -172],
  'packages/lit-ui-router-effect': [169.5, -172],
  'packages/ui-router-mobx': [169.5, -138],
  'packages/lit-ui-router-signals': [196, -138],
  'packages/ui-router-signals': [188, -50],
  'packages/lit-ui-router-mobx': [200.9, -172],
  'packages/ui-router-effect': [47.5, -50],
  // the private towers stand east of the Effect store, widest first
  'packages/shared/router-events': [128.5, -50],
  'packages/shared/router-url': [149.5, 31],
  'packages/shared/route-snapshot': [128.5, 9.5],
  'packages/shared/transition-status': [146.5, 9.5],
  'packages/shared/router-types': [163.5, 9.5],
  'packages/shared/state-params': [212, -50],
  'packages/shared/dev-gate': [212, -40],
  'packages/ui-router-registry': [47.5, 31],
  'packages/ui-router-otel': [172, -111],
  'packages/navigation-location-plugin': [100, 31],
};
const TOWERS = PLATE.packages.map((p) => {
  const at = LOT_AT[p.member];
  if (!at) throw new Error(`sheet 3: ${p.member} stands in census-yard.json and LOT_AT gives it no lot`);
  return { name: p.name, dir: p.member, private: p.private, tier: p.private ? 'report' : 'line', x: at[0], y: at[1], files: p.files, sloc: p.sloc, side: S(p.sloc), h: H(p.files) };
});
for (const dir of Object.keys(LOT_AT)) if (!TOWERS.some((t) => t.dir === dir)) throw new Error(`sheet 3: LOT_AT places ${dir} and census-yard.json carries no such package`);
// the published towers are lettered by mass, heaviest first; a private tower carries no letter
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LETTERED = TOWERS.filter((t) => !t.private).sort((a, b) => b.sloc * b.files - a.sloc * a.files || (a.name < b.name ? -1 : 1));
if (LETTERED.length > ABC.length) throw new Error(`sheet 3: ${LETTERED.length} published towers and ${ABC.length} letters`);
LETTERED.forEach((t, i) => { t.letter = ABC[i]; });
for (const t of TOWERS) t.id = t.letter ?? t.dir;
const UNLETTERED = TOWERS.filter((t) => t.private);
if (LETTERED.length !== PKG_MEMBERS.length - PKG_PRIVATE || UNLETTERED.length !== PKG_PRIVATE) throw new Error('sheet 3: the lot\'s published and private towers disagree with census-files.json');
const LOT_PAD = 8;
for (const t of TOWERS) {
  const over = [['west', LOT[0] + LOT_PAD - t.x], ['north', LOT[1] + LOT_PAD - t.y], ['east', t.x + t.side - (LOT[2] - LOT_PAD)], ['south', t.y + t.side - (LOT[3] - LOT_PAD)]].filter(([, d]) => d > 0.05);
  if (over.length) throw new Error(`sheet 3: tower ${t.name} overruns the lot [${LOT.join(' ')}] by ${over.map(([k, d]) => `${d.toFixed(1)} units ${k}`).join(', ')} (with ${LOT_PAD} units of air) — move the tower or redraw LOT`);
}
// the highest roof corner on the lot stands 36 px under the sheet's top
const OY = Math.max(200, Math.ceil(36 + Math.max(...TOWERS.map((t) => t.h - (t.x + t.y) / 2))));
// the lettering under the scale line moves with the drawing
const DY = OY - 200;
// the shed stands east of the lot by the run's trims and a unit of leg: 9 px off the lot's edge, the shed's height plus 1.15 × 11.5 at its wall
const SHED_X = Math.ceil(LOT[2] + 9 + H(C('build — @tools/oxc-emit')[0]) + 1.15 * 11.5 + 1);
// the packer stands east of the shed by the same rule
const PACK_X = Math.ceil(SHED_X + S(C('build — @tools/oxc-emit')[1]) + 9 + H(C('pack — packPublishTarball')[0]) + 1.15 * 11.5 + 1);
// the fleet stands at the yard's west end
const FLEET_Y = 209;
// the registry boundary stands 4 units east of the publish slab, the registry 62.6 beyond it
const PUB_X = 578.3;
const BOUNDARY_X = Math.ceil(PUB_X + S(C('publish — release-it')[1])) + 4;
const REG_X = BOUNDARY_X + 62.6;
// the harness clears published-diff's roof in projection, and the compat guards stand 4 units east of it
const HARNESS_X = 372;
const GUARDS_X = Math.ceil(HARNESS_X + S(C('tests — vitest harness')[1]) + 4);
// [n, name, tier, x, y, files, sloc, fixed side, fixed height, schedule note]
const M = [
  // --- the conveyor (packages/), one straight lane at y = 71 --------------------
  // structure 1 is the lot: its row is the plate's, its masses are TOWERS
  [1,  SRC,                         'line',   LOT[0], LOT[1], ...C(SRC), null, null, SRC_NOTE],
  [2,  'build — @tools/oxc-emit',   'line',   SHED_X, 63,    ...C('build — @tools/oxc-emit'), null, null, 'JS pass + d.ts pass, one emitter'],
  [3,  'pack — packPublishTarball', 'line',   PACK_X, 55.9,  ...C('pack — packPublishTarball'), null, null, 'the one packer (#449), cached'],
  [4,  'THE TARBALL',               'art',    426.8,  53,     0,    0,   36,   26, 'the one artifact every check reads'],
  [5,  'publish — release-it',      'line',   PUB_X,  49.6,  ...C('publish — release-it'), null, null, 'bump · tag · push · publish steps'],
  [6,  'npm registry',              'off',    REG_X,  36,     0,    0,   70,   32, 'immutable after publish'],
  // --- instrument yard, row A: the checks that stop a pull request --------------
  [7,  'tests — vitest harness',    'pr',     HARNESS_X, 215,    ...C('tests — vitest harness'), null, null, 'lit-test-env + happy-dom + router-oracle · 3 real browsers'],
  [8,  'compat-guards',             'pr',     GUARDS_X, 215,    ...C('compat-guards'), null, null, 'the lit 2 / mobx 6 / effect 3 / vite 7 lanes'],
  [9,  'dts-backtest',              'pr',     218,   215,    ...C('dts-backtest'), null, null, `${C('dts-backtest')[0]} file${C('dts-backtest')[0] === 1 ? '' : 's'} · ${fmt(C('dts-backtest')[1])} lines hold the TS 5.0 floor`],
  [10, 'check:exports',             'pr',     285,   215,    ...C('check:exports'), null, null, 'publint + attw over the raw pack'],
  [11, 'published-diff',            'halt',   313.9, 215,    ...C('published-diff'), null, null, 'diffs the live npm tarball · halts publishing'],
  // --- instrument yard, row B: the gates that fire later, and the reporters -----
  [12, 'peer-floor tier-2',         'late',   275,   330,    ...C('peer-floor tier-2'), null, null, 'gates version bumps, never a PR'],
  [13, 'peer-floor tier-1',         'report', 305,   330,    ...C('peer-floor tier-1'), null, null, 'reports check runs, never gates'],
  // the fleet stands at the yard's west end; the anti-slop rules east of it, south of row A's gates
  [14, 'lint & probe fleet',        'report',  10,   FLEET_Y,    ...C('lint & probe fleet'), null, null, 'templates · doc examples · axe · CI summary'],
  [15, '@tools/shared',             'report', 329,   320,    ...C('@tools/shared'), null, null, 'the library under every instrument'],
  [16, 'typedoc plugin',            'report', 378,   320,    ...C('typedoc plugin'), null, null, 'builds the API pages, gates nothing'],
  // --- proving ground & shopfront (apps/ + www/) --------------------------------
  [17, 'e2e — playwright',          'pr',     377.8, 420,    ...C('e2e — playwright'), null, null, 'drives the sample apps · stops the PR line'],
  [18, 'sample apps',               'line',   563,   390,    ...C('sample apps'), null, null, APP_NOTE],
  [19, 'docs deploy watch',         'late',   680,   400,    ...C('docs deploy watch'), null, null, 'workers-builds triggers · gates the deploy'],
  [20, 'anti-slop rules',           'report',  172,   309,    ...C('anti-slop — vendored oxlint rules'), null, null, 'vendored upstream · loaded by every oxlint lane'],
];
const F = (n) => M.find((r) => r[0] === n);      // [.., files, sloc, ..] by structure number
const nf = (n) => F(n)[5];                       // authored files of structure n
const nl = (n) => F(n)[6];                       // sloc of structure n
const nfl = (n) => `${nf(n)} files, ${fmt(nl(n))} lines`;
const PR_GATES = [7, 8, 9, 10, 17];
// every block the sheet draws: structures 2 and up by number, the lot's towers by letter (a private tower by its member)
const geom = new Map([
  ...M.filter(([n]) => n !== 1).map(([n, name, tier, x, y, files, sloc, fw, fh]) => {
    const side = fw ?? S(sloc);
    const h = fh ?? H(files);
    return [n, { n, name, tier, x, y, files, sloc, side, h, cx: x + side / 2, cy: y + side / 2 }];
  }),
  ...TOWERS.map((t) => [t.id, { n: t.id, name: t.name, tier: t.tier, x: t.x, y: t.y, files: t.files, sloc: t.sloc, side: t.side, h: t.h, cx: t.x + t.side / 2, cy: t.y + t.side / 2, letter: t.letter, tower: true }]),
]);
const g = (n) => geom.get(n);
const BLOCKS = [...geom.values()];
// mass = sloc × files, ranked from the plate over the blocks as drawn: each tower stands for itself, and the lot is no block
const RANK = BLOCKS.filter((b) => b.sloc).sort((a, b) => b.files * b.sloc - a.files * a.sloc).map((b) => b.n);
const HEAVY = RANK.slice(0, 3);
if (HEAVY.some((n) => PR_GATES.includes(n) || g(n).tier === 'halt' || g(n).tier === 'pr')) throw new Error('sheet 3: a gate is among the three heaviest masses — the mass paragraph says none is');
const heavyName = (n) => g(n).name.replace('&', '&amp;');
const heavyNfl = (n) => `${g(n).files} files, ${fmt(g(n).sloc)} lines`;
const RANKWORD = ['heaviest', 'second-heaviest', 'third-heaviest', 'fourth-heaviest', 'fifth-heaviest'];
const rankOf = (n) => RANKWORD[RANK.indexOf(n)] ?? `${RANK.indexOf(n) + 1}th-heaviest`;
// hand-placed against data-driven sides: neither the yard nor the lot may ship overlapped
assertPlots('sheet 3', BLOCKS.map((b) => ({ n: b.n, name: b.name, part: 'block', x: b.x, y: b.y, w: b.side, d: b.side })));
// the lot is its towers' ground alone
for (const b of BLOCKS.filter((b) => !b.tower)) {
  if (b.x < LOT[2] && b.x + b.side > LOT[0] && b.y < LOT[3] && b.y + b.side > LOT[1]) throw new Error(`sheet 3: structure ${b.n} ${b.name} stands on the lot [${LOT.join(' ')}] — move it or redraw LOT`);
}

const BADGE_LEFT = new Set([9, 10, 11]);
const LETTER_R = 7;
// the big reporters stand in front of taller masses, so their badges sit on their own roofs
const BADGE_ON_ROOF = new Set([14, 20]);
const pt = (x, y, z = 0) => isoPt(OX, OY, x, y, z);
const p2 = (x, y, z = 0) => pt(x, y, z).map((v) => v.toFixed(1)).join(',');

// A block massed by its own census: footprint side ∝ √sloc, height ∝ authored
// files.  The gate tier paints the cap and the flank; it never touches the height.
function massBlock(n) {
  const { tier, x, y, side, h } = g(n);
  const t = TIER[tier];
  const body = isoBlock(P, OX, OY, x, y, side, side, h, { capCls: t.cap, edge: t.edge, sideFill: t.side });
  const top = [p2(x, y, h), p2(x + side, y, h), p2(x + side, y + side, h), p2(x, y + side, h)].join(' ');
  const wash = t.hatch ? `<polygon points="${top}" fill="url(#${P}-${t.hatch})"/>
<polygon points="${top}" class="${t.edge} fnone"/>` : '';
  // a tower's letter sits on its own roof in a small badge; a private tower carries none
  if (g(n).tower) {
    const [lx, ly] = pt(x + side / 2, y + side / 2, h);
    return { body: `${body}${wash}`, badge: g(n).letter ? `<circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="${LETTER_R}" class="${t.badge}"/>
${txt(lx.toFixed(1), (ly + 3.5).toFixed(1), g(n).letter, 'lbls', 'middle')}` : '' };
  }
  const lift = BADGE_ON_ROOF.has(n) ? 0 : 17;
  // Readers take a stub down their centre line, so their badge moves off it.
  const [bx, by] = BADGE_ON_ROOF.has(n) ? pt(x + side / 2, y + side / 2, h)
    : BADGE_LEFT.has(n) ? pt(x, y, h)
    : pt(x + side / 2, y, h);
  return { body: `${body}${wash}`, badge: `<circle cx="${bx.toFixed(1)}" cy="${(by - lift).toFixed(1)}" r="9.5" class="${t.badge}"/>
${txt(bx.toFixed(1), (by - lift + 3.6).toFixed(1), String(n), t.num, 'middle')}` };
}

// A leg routed on the iso grid and trimmed in SCREEN space at both ends.  A block's
// roof floats exactly h px above the ground point a leg aims at, so clearing the
// silhouette at the arrival costs h + 1.15·gap — computed from the census, never
// guessed.  A leg leaves from the base of a front face, which hides nothing beyond
// it, so the departure clears by the gap alone; a height there would swallow a
// short leg and flip it.
const clearance = (n, gap) => (n == null ? gap : g(n).h + 1.15 * gap);
function leg(wps, { to = null, t0 = null, t1 = null, mk = 'ai', cls = 'sk2', dash = '' } = {}) {
  const pts = wps.map(([x, y, z = 0]) => pt(x, y, z));
  const trim = (a, b, d) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    return [a[0] + (dx / L) * d, a[1] + (dy / L) * d];
  };
  const d0 = t0 ?? 9;
  const d1 = t1 ?? clearance(to, 11.5);
  const L = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
  if (pts.length === 2 && d0 + d1 >= L) throw new Error(`sheet 3: a leg of ${L.toFixed(1)}px cannot clear ${d0 + d1}px of trims`);
  if (d0) pts[0] = trim(pts[0], pts[1], d0);
  if (d1) pts[pts.length - 1] = trim(pts[pts.length - 1], pts[pts.length - 2], d1);
  const d = 'M' + pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' L');
  return mk ? arrow(P, d, mk, cls, dash) : `<path d="${d}" class="${cls}" ${dash ? `stroke-dasharray="${dash}"` : ''} fill="none"/>`;
}

// ---- the conveyor: one straight run along the y = 71 lane -----------------------
const LANE = 71;
const runLeg = (a, b) => leg([[g(a).x + g(a).side, LANE], [g(b).x, LANE]], { to: b });
// the run leaves the lot's east edge
const conveyor = [leg([[LOT[2], LANE], [g(2).x, LANE]], { to: 2 }), runLeg(2, 3), runLeg(3, 4), runLeg(4, 5), runLeg(5, 6)].join('\n');

// ---- the tarball bus: one cached pack, three readers ----------------------------
const BUS = 130;
const READERS = [11, 10, 9];
const busTrunk = leg(
  [[g(4).cx, g(4).y + g(4).side], [g(4).cx, BUS], [g(READERS.at(-1)).cx, BUS]],
  { mk: null, cls: 'sks', dash: '5 4', t1: 0 },
);
const busStubs = READERS
  .map((n) => leg([[g(n).cx, BUS], [g(n).cx, g(n).y]], { to: n, t0: 0, mk: 'as', cls: 'sks', dash: '5 4' }))
  .join('\n');

// ---- the return: published-diff reads the LIVE tarball back out of the registry --
const RET = 545;
const ret = leg(
  [[g(6).cx, g(6).y + g(6).side], [g(6).cx, RET], [g(11).cx, RET], [g(11).cx, g(11).y + g(11).side]],
  { mk: 'aa', cls: 'ska', dash: '7 4', t1: 11 },
);

// ---- e2e drives the sample apps ---------------------------------------------------
const DRIVE = 515;
const drive = leg(
  [[g(17).cx, g(17).y + g(17).side], [g(17).cx, DRIVE], [g(18).cx, DRIVE], [g(18).cx, g(18).y + g(18).side]],
  { t0: 9, t1: 11, mk: 'ai', cls: 'sks', dash: '4 3' },
);

// ---- districts --------------------------------------------------------------------
const district = (x1, y1, x2, y2) =>
  `<polygon points="${[[x1, y1], [x2, y1], [x2, y2], [x1, y2]].map(([px, py]) => p2(px, py)).join(' ')}" class="skf fnone" stroke-dasharray="5 4"/>`;
const AIR = 4;
// the yard's east edge clears the compat guards by its air
const YARD = [6, 172, Math.max(445, Math.ceil(GUARDS_X + S(C('compat-guards')[1]) + AIR)), 410];
const YARD_MEMBERS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 20];
for (const n of YARD_MEMBERS) {
  const { x, y, side } = g(n), [x1, y1, x2, y2] = YARD;
  const over = [['west', x1 + AIR - x], ['north', y1 + AIR - y], ['east', x + side - (x2 - AIR)], ['south', y + side - (y2 - AIR)]]
    .filter(([, d]) => d > 0);
  if (over.length) throw new Error(`sheet 3: structure ${n} ${F(n)[1]} overruns the yard district [${YARD.join(' ')}] by ${over.map(([k, d]) => `${d.toFixed(1)} units ${k}`).join(', ')} (with ${AIR} units of air) — move the lot or redraw YARD`);
}

// ---- occlusion: no later-painted block may cover a gate's roof ----------------------
// silhouette = convex hull of a block's eight projected corners, roof = projected top face; SAT depth over 0.5 px throws, so touching edges pass
const projHull = (n, top = false) => {
  const { x, y, side, h } = g(n);
  const pts = [];
  for (const [px, py] of [[x, y], [x + side, y], [x + side, y + side], [x, y + side]]) {
    pts.push(pt(px, py, h));
    if (!top) pts.push(pt(px, py, 0));
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const chain = (list) => list.reduce((hull, q) => {
    while (hull.length >= 2 && cross(hull.at(-2), hull.at(-1), q) <= 0) hull.pop();
    hull.push(q);
    return hull;
  }, []);
  const lo = chain(pts), hi = chain([...pts].reverse());
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
};
const overlapDepth = (A, B) => {
  let depth = Infinity;
  for (const poly of [A, B]) {
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
      const nx = by - ay, ny = ax - bx, L = Math.hypot(nx, ny);
      const span = (P) => P.map(([px, py]) => (px * nx + py * ny) / L);
      const a = span(A), b = span(B);
      depth = Math.min(depth, Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)));
    }
  }
  return depth;
};
const GATES = [...PR_GATES, 11];

// ---- registry boundary --------------------------------------------------------------
const [bx1, by1] = pt(BOUNDARY_X, -40), [bx2, by2] = pt(BOUNDARY_X, 150);
const boundary = `<line x1="${bx1.toFixed(1)}" y1="${by1.toFixed(1)}" x2="${bx2.toFixed(1)}" y2="${by2.toFixed(1)}" class="sks" stroke-dasharray="9 5"/>`;

// ---- bodies, painted back to front, then every badge above them ----------------------
const ORDER = depthSort(BLOCKS.map((b) => ({ n: b.n, x: b.x, y: b.y, w: b.side, d: b.side }))).map((m) => m.n);
for (const n of GATES) {
  const roof = projHull(n, true);
  for (const m of ORDER.slice(ORDER.indexOf(n) + 1)) {
    const d = overlapDepth(roof, projHull(m));
    if (d > 0.5) throw new Error(`sheet 3: structure ${m} ${g(m).name} covers gate ${n} ${F(n)[1]}'s roof by ${d.toFixed(1)} px in projection — move one lot`);
  }
}
// no later-painted block may cover a tower's letter: the badge is a disc on the roof's centre
for (const t of LETTERED) {
  const [cx, cy] = pt(g(t.id).cx, g(t.id).cy, t.h);
  const disc = Array.from({ length: 12 }, (_, i) => [cx + LETTER_R * Math.cos((i * Math.PI) / 6), cy + LETTER_R * Math.sin((i * Math.PI) / 6)]);
  for (const m of ORDER.slice(ORDER.indexOf(t.id) + 1)) {
    const d = overlapDepth(disc, projHull(m));
    if (d > 0) throw new Error(`sheet 3: ${g(m).name} covers tower ${t.letter} ${t.name}'s letter by ${d.toFixed(1)} px in projection — move one lot`);
  }
}
const drawn = ORDER.map(massBlock);
const bodies = `${drawn.map((b) => b.body).join('\n')}\n${drawn.map((b) => b.badge).join('\n')}`;

// ---- schedule, set as a table under the figure ---------------------------------------
const massed = M.filter((r) => r[6] > 0);
const TOT_F = massed.reduce((a, r) => a + r[5], 0);
const TOT_L = massed.reduce((a, r) => a + r[6], 0);
const schedRow = ([n, name, tier, , , files, sloc, , , note]) => [n, name, sloc > 0 ? files : '—', sloc > 0 ? sloc : '—', TIER_TEXT[tier], note];
const SCHEDULE = schedule('STRUCTURE SCHEDULE — authored source per structure · files (f) · sloc · gate tier',
  ['#', 'structure', 'files', 'sloc', 'gate tier', 'note'], M.map(schedRow),
  `TOTAL — ${massed.length} massed structures · ${TOT_F} authored files · ${fmt(TOT_L)} sloc · ${COUNTED} · gate tier is color, never height`);
// the lot's own register: a row per tower, the published by letter and linked into their slices
const LETTER_SPAN = `${LETTERED[0].letter} to ${LETTERED.at(-1).letter}`;
const LOT_SCHEDULE = schedule(`STRUCTURE 1, THE LOT — one tower per package · files (f) · sloc · lettered by mass`,
  ['', 'package', 'files', 'sloc', 'standing', 'slice'],
  [...LETTERED, ...[...UNLETTERED].sort((a, b) => b.sloc * b.files - a.sloc * a.files)].map((t) => [t.letter ?? '—', t.private ? t.name : { html: homeLink(t.name, esc(t.name)) }, t.files, t.sloc, t.private ? 'private' : 'published', t.private ? '—' : homeOf(t.name).slug]),
  `TOTAL — ${TOWERS.length} towers · ${nf(1)} authored files · ${fmt(nl(1))} sloc, the whole of structure 1's row · ${LETTERED.length} published, lettered ${LETTER_SPAN} by mass (sloc × files) · ${UNLETTERED.length} private, unlettered`);
// structure 1's outline on the ground, its number at the east corner and its lettering beside the number
const LOT_E = pt(LOT[2], LOT[1]);
const lot = `<polygon points="${[[LOT[0], LOT[1]], [LOT[2], LOT[1]], [LOT[2], LOT[3]], [LOT[0], LOT[3]]].map(([px, py]) => p2(px, py)).join(' ')}" class="sks fnone"/>`;
const lotBadge = `<circle cx="${(LOT_E[0] + 16).toFixed(1)}" cy="${LOT_E[1].toFixed(1)}" r="9.5" class="sk fp"/>
${txt((LOT_E[0] + 16).toFixed(1), (LOT_E[1] + 3.6).toFixed(1), '1', 'lbl', 'middle')}`;
const LOT_TX = Math.round(LOT_E[0] + 34), LOT_TY = Math.round(LOT_E[1]);
// the return's lettering is the lowest line on the plate; the figure ends 20 px under it
const RETURN_Y = 900 + DY, VH = RETURN_Y + 20;

// structure 19's lettering stands beside its number; the return may not come within 6 px of it
const DOCS_LABEL = 'docs deploy — gates the site';
const [DOCS_BX, DOCS_BY] = pt(g(19).cx, g(19).y, g(19).h);
const DOCS_X = DOCS_BX + 16, DOCS_Y = DOCS_BY - 17 + 3.6;
{
  const [x1, x2, y1, y2] = [DOCS_X - 6, DOCS_X + DOCS_LABEL.length * 4.2 + 6, DOCS_Y - 9 - 6, DOCS_Y + 3 + 6];
  const box = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
  const corners = [pt(g(6).cx, g(6).y + g(6).side), pt(g(6).cx, RET), pt(g(11).cx, RET), pt(g(11).cx, g(11).y + g(11).side)];
  for (let i = 1; i < corners.length; i++) {
    if (overlapDepth(box, [corners[i - 1], corners[i]]) > 0) throw new Error(`sheet 3: the return crosses "${DOCS_LABEL}" — move the lettering or RET`);
  }
}

// ---- inset: the two task managers, drawn FLAT because the shape is a loop --------
// Every figure read from the same two plates sheet 3A draws: census-handoff.json
// (workflows, mise tasks) and census-plate.json (the ci graph).  Non-iso: plumbing.
const ibox = (x, y, w, h, name, count) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="sk fp"/>
${txt(x + w / 2, count ? y + 15 : y + h / 2 + 3.5, name, 'lbls', 'middle')}${count ? `\n${txt(x + w / 2, y + 27, count, 'lblf', 'middle')}` : ''}`;
const iflow = (d, cls = 'sk', mk = 'ai') => arrow(P, d, mk, cls);

// the inset hangs top right, where the conveyor leaves air: its frame, with 8 px of margin, may cover no mass
const cap = (w) => w[0].toUpperCase() + w.slice(1);
const ROOT_REENTRY = HANDOFF.reentry.filter((e) => e.file === 'package.json').length;
const INSET_DX = 700, INSET_DY = 58;
const INSET_FRAME = [[32, 18], [648, 18], [648, 190], [32, 190]].map(([x, y]) => [x + INSET_DX, y + INSET_DY]);
for (const { n } of BLOCKS) {
  const d = overlapDepth(INSET_FRAME, projHull(n));
  if (d > 0) throw new Error(`sheet 3: structure ${n} ${g(n).name} stands ${d.toFixed(1)} px into the task-manager inset's frame — move the inset`);
}
const inset = `<g transform="translate(${INSET_DX} ${INSET_DY})">
<rect x="40" y="26" width="600" height="156" class="skf fnone"/>
${txt(52, 43, 'TWO TASK MANAGERS, ONE RE-ENTRANT LOOP', 'lbls')}
${txt(52, 55, 'mise — node-free umbrella · turbo — cached fan-out (remote R2) · neither sits above the other', 'lblf')}

${ibox(52, 74, 104, 32, 'GITHUB ACTIONS', `${HW.calling} workflows`)}
${ibox(254, 74, 166, 32, 'mise', `${HM.tasks} tasks · ${HM.withDepends} declare depends`)}
${ibox(498, 74, 126, 32, 'turbo', `ci = ${fmt(CI_NODES)} task nodes`)}
${ibox(52, 128, 214, 32, 'AQUA TOOL BELT', 'rumdl · taplo · shellcheck · actionlint · zizmor')}

${iflow('M160,90 L250,90')}
${iflow('M424,90 L494,90')}
${iflow('M561,106 L561,124 L300,124 L300,107', 'ska', 'aa')}
${iflow('M280,106 L280,144 L272,144', 'sks', 'as')}

${txt(205, 71, `${HW.callSites} call sites · ${HW.targets} distinct tasks`, 'lblf', 'middle')}
${txt(459, 71, `${HM.shellTurbo} tasks shell turbo`, 'lblf', 'middle')}
${txt(540, 139, `${ROOT_REENTRY} root scripts shell mise run`, 'lbls', 'middle')}
${txt(540, 151, 'cache key over tools node never installs', 'lblf', 'middle')}
${txt(272, 120, 'mise/aqua provisions them', 'lblf', 'end')}
</g>`;

const svg = `<svg viewBox="0 0 1400 ${VH}" role="img" aria-label="Isometric map of the lit-ui-router monorepo as an industrial site massed from measured source. A build conveyor runs along one straight isometric lane from upper left to lower right: a lot where the ${word(LETTERED.length)} published packages stand as towers lettered ${LETTER_SPAN} by mass beside ${word(UNLETTERED.length)} faint private ones, the oxc-emit build shed, the packer, a green crate representing the single tarball, the publish hall, and the npm registry beyond a dashed boundary. Below and to the left stands the instrument yard: two large reporter masses at its west end, and the small gates and reporters in two rows to their east. Below that stands a proving ground of sample apps, end-to-end tests, and the docs deploy watch. Every structure is massed from its census—footprint side proportional to the square root of authored source lines, height 1.5 pixels per authored file—so none of the three heaviest masses on the sheet (${HEAVY.map((n) => `${heavyName(n)} at ${heavyNfl(n)}`).join(', ')}) is a gate. Color and hatch carry gate severity: ${PR_GATES.length} small red-hatched pads stop the pull-request line—the vitest harness, compat-guards, dts-backtest, check:exports, and Playwright end-to-end; one solid red block, published-diff, halts publishing outright; two accent-hatched blocks gate later stages, version bumps and the docs deploy; and faint unhatched blocks never gate. A dashed trunk carries the single cached tarball from the green crate to the three checks that read it, and a long accent return runs from the registry around the front of the site back into published-diff, closing the circuit. A structure schedule below the drawing lists all ${M.length} structures with file counts, line counts, and gate tiers, and a second lists the lot's ${TOWERS.length} towers. In the upper right corner, a flat schematic shows the two task managers as a re-entrant loop: GitHub Actions enters mise at ${HW.callSites} call sites across ${HW.calling} workflows, mise holds ${HM.tasks} tasks with ${HM.withDepends} declaring dependencies, ${word(HM.shellTurbo)} mise tasks shell turbo whose CI graph expands to ${fmt(CI_NODES)} task nodes, and an accent return arrow runs from turbo back into mise, where ${word(ROOT_REENTRY)} root scripts shell mise for the aqua-provisioned linters—rumdl, taplo, shellcheck, actionlint, and zizmor—that node never installs.">
${defs(P)}

${inset}

${txt(1360, 34, 'SCALE — footprint side = 1.6 · √sloc (plan area ∝ sloc) · height = 1.5 px per authored file · mass = sloc × files', 'lbls', 'end')}
${txt(1360, 48, 'the tarball, the registry, and the boundary are diagrammatic, not to scale', 'lblf', 'end')}

<!-- districts and the lot -->
${district(...YARD)}
${lot}

${boundary}
${conveyor}
${busTrunk}
${busStubs}
${ret}
${drive}
${bodies}
${lotBadge}

<!-- lettering: every label in its own pocket, leaders where the gap is wide -->
${txt(LOT_TX, LOT_TY - 2, 'PACKAGES/* — THE MATERIAL', 'lblb')}
${txt(LOT_TX, LOT_TY + 11, `${nf(1)} authored files · ${fmt(nl(1))} sloc on one lot`, 'lblf')}
${txt(LOT_TX, LOT_TY + 23, `${word(LETTERED.length)} published towers, ${LETTER_SPAN} by mass · ${word(UNLETTERED.length)} private, faint`, 'lblf')}

${txt(742, 398 + DY, 'THE TARBALL', 'lblb')}
${txt(742, 411 + DY, 'one packer · many readers · never re-packed', 'lblf')}
<line x1="736" y1="${404 + DY}" x2="712" y2="${424 + DY}" class="skf"/>

${txt(1060, 600 + DY, 'NPM REGISTRY', 'lblb')}
${txt(1060, 613 + DY, 'beyond the boundary a release is immutable', 'lblf')}
${txt(1060, 625 + DY, 'and only published-diff still reads it', 'lblf')}
<line x1="1054" y1="${596 + DY}" x2="1037" y2="${593 + DY}" class="skf"/>

${txt(604, 535 + DY, 'published-diff —', 'lblr')}
${txt(604, 548 + DY, 'the only halt', 'lblr')}
${txt(604, 561 + DY, `${nf(11)} files, ${fmt(nl(11))} sloc`, 'lblf')}
<line x1="598" y1="${532 + DY}" x2="455" y2="${499 + DY}" class="skf"/>

${txt(DOCS_X.toFixed(1), DOCS_Y.toFixed(1), DOCS_LABEL, 'lbls')}

${txt(614, 645 + DY, `SAMPLE APPS — ${nf(18)}f · ${fmt(nl(18))} sloc`, 'lblb')}
${txt(614, 658 + DY, `the ${rankOf(18)} mass on the sheet`, 'lblf')}
${txt(614, 670 + DY, 'gates nothing at all', 'lblf')}
<line x1="608" y1="${652 + DY}" x2="582" y2="${712 + DY}" class="skf"/>

${txt(90, 555 + DY, 'e2e — playwright · stops the line', 'lblr')}
${txt(90, 568 + DY, 'and drives the apps beside it', 'lblf')}
<line x1="278" y1="${559 + DY}" x2="300" y2="${588 + DY}" class="skf"/>

${txt(620, RETURN_Y, 'the return: published-diff reads the LIVE npm tarball — the registry is inside the circuit, not at the end of it', 'lbla', 'middle')}

<!-- district lettering -->
${txt(700, 300 + DY, 'packages/ — the conveyor: source in, one tarball out', 'lblf')}
${txt(40, 520 + DY, 'tools/ — the instrument yard', 'lblf')}
${txt(40, 532 + DY, `${TOOLS} packages, mostly measurement`, 'lblf')}
${txt(700, 830 + DY, 'apps/ + www/ — proving ground & shopfront', 'lblf')}

</svg>`;

export const sheet3 = {
  num: 3, id: 'monorepo', rev: 'U',
  title: 'THE INSTRUMENT YARD',
  sub: `ALTITUDE 3 — ${PUBLISHED} publishable packages · ${TOOLS} tools · ${HANDOFF.turbo.distinctNames} turbo task names · ${TOT_F} authored files, ${fmt(TOT_L)} sloc across ${massed.length} massed structures, structure 1 a lot of ${TOWERS.length} package towers · ${COUNTED} (census-yard.json, scc Code lines) · task-manager inset from sheet 3A's plates`,
  scale: 'THE MONOREPO',
  form: 'ISOMETRIC CITY',
  svg,
  schedules: [SCHEDULE, LOT_SCHEDULE],
  caption: `Gate authority does not track code volume: the three heaviest blocks on the sheet gate nothing, while the ${PR_GATES.length} blocks that stop a pull request total ${PR_GATES.reduce((a, n) => a + nf(n), 0)} files between them. The ${word(LETTERED.length)} published packages stand as towers on one lot at the head of a short conveyor that turns their source into one cached tarball, among ${TOOLS} tools that measure it; each block's footprint scales as √sloc and its height as authored files, leaving color and hatch to carry gate severity.`,
  notes: `
<p><strong>How the blocks are counted.</strong> Every massed structure comes from this repo's authored source, ${COUNTED} in <code>www/atlas.lit-ui-router.dev/data/census-yard.json</code>—the same basis as sheet 4. The census counts <code>.ts</code>, <code>.tsx</code>, <code>.js</code>, and <code>.mjs</code> under each member's source directory, excluding <code>*.d.ts</code>, <code>*.test-d.ts</code>, <code>*.spec.*</code>, <code>*.test.*</code>, <code>specs/</code>, <code>__tests__/</code>, and fixtures. <em>sloc</em> is <a href="${HOME.scc}"><code>scc</code></a>'s string-aware <code>Code</code> count, so template-literal interiors count line by line. Because <a href="${HOME.release}"><code>@tools/release</code></a> hosts several instruments, its files are split by module prefix—<code>check-published-diff*</code> to structure 11, <code>check-exports*</code> to 10, pack modules to 3, and release steps to 5—so every file lands in one structure with no double counting. Structure 1 is a lot: the plate splits its row by package, and each package stands as a tower at the sheet's one rule. The ${word(LETTERED.length)} published towers are lettered ${LETTER_SPAN} by mass, the ${word(UNLETTERED.length)} private <code>packages/shared</code> members stand faint and unlettered, and the towers' files and lines add to the row. Totals: ${M.length} structures, ${massed.length} massed, ${TOT_F} authored files, and ${fmt(TOT_L)} lines. One member is excluded by that rule: <a href="${HOME.wintercg}"><code>@tools/wintercg-globals</code></a> is a single <code>globals.d.ts</code> declaration file. The tarball, the registry, and the boundary are diagrammatic.</p>
<p><strong>Code volume does not predict gate authority.</strong> Footprint side is <code>1.6 · √sloc</code> (plan area tracks lines) and height is <code>1.5 px</code> per authored file, so block volume equals <code>sloc × files</code>. Rank compares the blocks as drawn, so each tower on the lot stands for itself. The three heaviest masses on the sheet gate nothing: ${HEAVY.map((n) => `${heavyName(n)} (${heavyNfl(n)})`).join(', ')}. By contrast, the ${PR_GATES.length} structures that stop a PR total ${PR_GATES.reduce((a, n) => a + nf(n), 0)} files between them—including <a href="${HOME.dtsBacktest}"><code>dts-backtest</code></a> at ${nfl(9)}—showing that a gate's authority is independent of its code size.</p>
<p><strong>Color and hatch carry gate severity.</strong> Red hatch across cap and flank marks the ${PR_GATES.length} PR gates: the <a href="${HOME.vitest}">vitest</a> harness (7), <a href="${HOME.compatGuards}"><code>compat-guards</code></a> (8), <code>dts-backtest</code> (9), <code>check:exports</code> (10), and <a href="${HOME.playwright}">Playwright</a> <code>e2e</code> (17). Solid red marks <code>published-diff</code> (11), the sole block that halts publishing outright; it pulls the <em>live</em> npm tarball back for comparison, putting the registry inside the circuit. Accent hatch marks later-stage gates: <code>peer-floor</code> tier-2 (12) gates version bumps, and the workers-builds watch (19) gates the docs deploy. Faint unhatched blocks never gate—<code>peer-floor</code> tier-1 reports check runs, the lint and probe fleet is advisory, and <a href="${HOME.shared}"><code>@tools/shared</code></a>, <a href="${HOME.typedocPlugin}">the typedoc plugin</a>, and the vendored anti-slop rules (20) are libraries, and the lot's ${word(UNLETTERED.length)} faint towers are private <code>@repo/*</code> source the published packages share. Hatching distinguishes every tier independently of hue (solid red, red hatch, accent hatch, and unhatched), so the encoding holds in both themes.</p>
<p><strong>One packer, many readers (<a href="${HOME.pr449}">#449</a>).</strong> The dashed trunk leaving the green crate is literal: <code>check:exports</code> (<a href="${HOME.publint}">publint</a> and <a href="${HOME.attw}">attw</a>), <code>dts-backtest</code>, and <code>published-diff</code> all read one cached <code>packPublishTarball</code> output. No check re-packs, so every drift verdict inspects the exact artifact that ships. One failure mode is not drawn here: a poisoned remote cache entry can replay a stale verdict, cleared with <code>--force</code>.</p>
<p><strong>Two task managers form a re-entrant loop.</strong> The top-right inset stays flat because task managers are plumbing, and their coupling is re-entrant. <a href="${HOME.actions}">GitHub Actions</a> enters <a href="${HOME.mise}">mise</a> at ${HW.callSites} call sites across ${HW.calling} workflows (${HW.targets} distinct tasks); mise stays nearly graphless—${HM.tasks} tasks with ${HM.withDepends} declaring <code>depends</code> (${HM.dependsEdges} edges, including <code>lint_workflows</code> → its four linters and <code>setup</code> → <code>turbo_pin_worktree</code>)—delegating fan-out to <a href="${HOME.turbo}">turbo</a>. ${cap(word(HM.shellTurbo))} mise tasks shell turbo, whose <code>ci</code> graph expands to ${fmt(CI_NODES)} task nodes. The loop then closes: ${word(ROOT_REENTRY)} root <code>package.json</code> scripts shell <code>mise run</code>, so turbo's <code>//#lint:markdown</code> node runs <code>mise run lint_markdown</code>. That return is the point: mise and <a href="${HOME.aqua}">aqua</a> pin the versions of non-node tools (<a href="${HOME.rumdl}">rumdl</a>, <a href="${HOME.taplo}">taplo</a>, <a href="${HOME.shellcheck}">shellcheck</a>, <a href="${HOME.actionlint}">actionlint</a>, and <a href="${HOME.zizmor}">zizmor</a>), and turbo calls back into mise to get a cache key over tools node never installs. Neither scheduler sits above the other.</p>`,
  key: [
    keyRow('<rect x="6" y="3" width="36" height="12" class="fr"/><rect x="6" y="3" width="36" height="12" class="skr fnone"/>', 'halts a publish (published-diff alone)'),
    keyRow('<rect x="6" y="3" width="36" height="12" class="fp"/><rect x="6" y="3" width="36" height="12" fill="url(#s3-hr)"/><rect x="6" y="3" width="36" height="12" class="skr fnone"/>', 'stops the PR line'),
    keyRow('<rect x="6" y="3" width="36" height="12" class="fp"/><rect x="6" y="3" width="36" height="12" fill="url(#s3-ha)"/><rect x="6" y="3" width="36" height="12" class="ska fnone"/>', 'gates a later stage (bump · release · deploy)'),
    keyRow('<rect x="6" y="3" width="36" height="12" class="skf fp2"/>', 'never gates — reporters, libraries, and the lot\'s private packages'),
    keyRow('<polygon points="6,10 24,2 42,10 24,18" class="sk fp"/>', 'mass — footprint ∝ √sloc, height ∝ files · rank compares blocks as drawn'),
    keyRow('<polygon points="4,10 24,1 44,10 24,19" class="sks fnone"/><circle cx="24" cy="10" r="6.5" class="sk fp"/><text x="24" y="13.5" class="lbls" text-anchor="middle">A</text>', `structure 1, the lot — one tower per package, the published lettered ${LETTER_SPAN} by mass`),
    keyRow('<rect x="10" y="4" width="28" height="11" class="skg fg"/>', 'the artifact (one tarball)'),
    keyRow('<line x1="2" y1="9" x2="44" y2="9" class="sks" stroke-dasharray="5 4"/>', 'checks reading the cached tarball'),
    keyRow('<line x1="2" y1="9" x2="44" y2="9" class="ska" stroke-dasharray="7 4"/>', 'the return from the live registry'),
  ].join('\n'),
};
