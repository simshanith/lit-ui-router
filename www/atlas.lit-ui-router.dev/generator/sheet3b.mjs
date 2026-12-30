import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { txt, schedule, arrow, isoBlock, isoPt, keyRow, npmUrl, dayOf } from './helpers.mjs';
import { assertPlots, depthSort, solidFaces } from './iso-hidden.mjs';

const P = 's3b';
// the origin stands low enough that the yard's tallest slab keeps its roof inside the frame
const OX = 400, OY = 250;

// ---- census: every mass and footprint comes from www/atlas.lit-ui-router.dev/data/census-mass3b.json,
// the checked-in snapshot written by census-mass3b.mjs from a bare
// `turbo run ci --dry=json` on an installed archive of the ref. Per-task:
//   footprint = files the task hashes (the dry-run `inputs` map, counted per task)
//   height    = command mass: the package.json script line (1 sloc) + the repo
//               script/bin file it executes, sloc'd like sheet 3 on scc 4.0.0's
//               `Code` basis (cites carried in the plate, printed in the schedule)
// Graph-level counts (nodes, real, edges) come from the ci pipeline of
// www/atlas.lit-ui-router.dev/data/census-plate.json. This file holds placement and prose only.
const PLATE = JSON.parse(readFileSync(new URL('../data/census-mass3b.json', import.meta.url), 'utf8'));
// the package quarters are the packages/ members, by name
const FILES_PKGS = new Set(JSON.parse(readFileSync(new URL('../data/census-files.json', import.meta.url), 'utf8')).members
  .filter((m) => m.dir.startsWith('packages/')).map((m) => m.name));
const GRAPH = JSON.parse(readFileSync(new URL('../data/census-plate.json', import.meta.url), 'utf8'));
const CI = GRAPH.pipelines.ci;
const MAIN = GRAPH.pipelines['ci:main'];
// the ci:main-only tasks, grouped by name, most first
const MAIN_ONLY_TXT = (() => {
  const inCi = new Map(CI.names.map((x) => [x.name, x.real]));
  const by = MAIN.names.map((x) => [x.name, x.real - (inCi.get(x.name) ?? 0)]).filter(([, n]) => n !== 0);
  if (by.some(([, n]) => n < 0) || by.reduce((a, [, n]) => a + n, 0) !== MAIN.real - CI.real) throw new Error(`sheet 3B: the plate's names give [${by}] for ${MAIN.real - CI.real} ci:main-only tasks`);
  const xs = by.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t, n]) => `<code>${t}</code>${n > 1 ? ` ×${n}` : ''}`);
  return xs.length > 2 ? `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}` : xs.join(' and ');
})();
// the chain the handoff probe files, end to end: eight stations, seven hops, the root task the fourth station
const CHAIN = JSON.parse(readFileSync(new URL('../data/census-handoff.json', import.meta.url), 'utf8')).chain;
const CHAIN_HOPS = CHAIN.length - 1;
if (CHAIN_HOPS !== 7 || CHAIN[3].file !== 'turbo.json') throw new Error(`sheet 3B: the notes land hop four of seven on //#lint:toml, and the handoff plate files ${CHAIN_HOPS} hops with ${CHAIN[3]?.file} fourth`);
const PHANTOM = CI.nodes - CI.real;
const PHPCT = ((PHANTOM / CI.nodes) * 100).toFixed(1);
// the homes the notes name: turbo's dry run, the counter, the binaries, the instruments and the lint plugin
const REPO = 'https://github.com/simshanith/lit-ui-router';
const HOME = {
  dryRun: 'https://turborepo.dev/docs/reference/run',
  scc: 'https://github.com/boyter/scc',
  tsc: 'https://www.typescriptlang.org/docs/handbook/compiler-options.html',
  oxlint: 'https://oxc.rs/docs/guide/usage/linter',
  dtsBacktest: `${REPO}/tree/main/tools/dts-backtest`,
  eslintPlugin: npmUrl('eslint-plugin-lit-ui-router'),
  repoChecks: `${REPO}/tree/main/tools/repo-checks`,
  knip: 'https://knip.dev/',
  dedupe: 'https://pnpm.io/cli/dedupe',
  taplo: 'https://taplo.tamasfe.dev/',
};
const TURBO = PLATE.wasAssociatedWith.find((a) => a.startsWith('turbo '));
const BASIS = `surveyed at ${PLATE.ref} @ ${PLATE.sha} (${dayOf(PLATE.generatedAtTime)})`;

const BY_ID = new Map(PLATE.rows.map((r) => [r.id, r]));
const BY_PKG = new Map();
for (const r of PLATE.rows) BY_PKG.set(r.pkg, [...(BY_PKG.get(r.pkg) ?? []), r]);
const TASK = new Map(PLATE.tasks.map((t) => [t.id, t]));

const row = (id) => {
  const r = BY_ID.get(id);
  if (!r) throw new Error(`sheet 3B: task ${id} is missing from www/atlas.lit-ui-router.dev/data/census-mass3b.json`);
  return r;
};
// cited repo files, verbatim from the plate, basename only: "run.ts (291)"
const cited = (id) => row(id).cites.filter((c) => /\(\d+\)$/.test(c)).map((c) => c.replace(/^.*\//, ''));
const cite = (id, i = 0) => {
  const c = cited(id)[i];
  if (!c) throw new Error(`sheet 3B: task ${id} has no cite ${i} in www/atlas.lit-ui-router.dev/data/census-mass3b.json`);
  return c;
};
const slocOf = (id, i = 0) => Number(cite(id, i).match(/\((\d+)\)$/)[1]);
// the repo-checks tasks turbo.json's `lint` umbrella names in its `dependsOn` — a hand
// list held to the plate: every one a real task, the guards cited, the rest a bare
// script line, knip the block's widest lot
const LINT_WITH_GUARDS = ['check:task-inputs', 'check:graph-edges', 'check:patches', 'check:single-version', 'check:package-coverage'];
const LINT_WITH_LINES = ['check:knip', 'check:dedupe', 'check:shared-source'];
const LINT_WITH = [...LINT_WITH_GUARDS, ...LINT_WITH_LINES].map((t) => row(`@tools/repo-checks#${t}`));
const GN = GRAPH.graphNodes;
const LINT_DEPS = [...new Set(GRAPH.graphEdges.filter(([d, t]) => GN[d].pkg === '@tools/repo-checks' && GN[d].task.startsWith('check:') && GN[t].task === 'lint').map(([d]) => GN[d].task))].sort();
if (LINT_DEPS.join() !== LINT_WITH.map((r) => r.task).sort().join()) throw new Error(`sheet 3B: the lint umbrella takes ${LINT_DEPS.join(', ')} off the plate's graph, and the notes name ${LINT_WITH.map((r) => r.task).join(', ')}`);
if (LINT_WITH_LINES.some((t) => row(`@tools/repo-checks#${t}`).mass !== 1)) throw new Error('sheet 3B: a repo-checks lane the notes call one script line carries command mass');
if (LINT_WITH_GUARDS.some((t) => row(`@tools/repo-checks#${t}`).mass === 1)) throw new Error('sheet 3B: a repo-checks lane the notes call a guard is one script line');
if (Math.max(...(BY_PKG.get('@tools/repo-checks') ?? []).map((r) => r.inputs)) !== row('@tools/repo-checks#check:knip').inputs) throw new Error('sheet 3B: check:knip is no longer the widest lot in the guard house');
const TALL_GUARD = LINT_WITH_GUARDS.reduce((a, t) => (row(`@tools/repo-checks#${t}`).mass > row(`@tools/repo-checks#${a}`).mass ? t : a));
const NUMW = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'twenty-one', 'twenty-two', 'twenty-three', 'twenty-four'];
const numw = (n) => { if (!NUMW[n]) throw new Error(`sheet 3B: no number word for ${n} — extend NUMW`); return NUMW[n]; };
// direct graph degree of a real task (real and phantom neighbours alike)
const deg = (id, k) => {
  const t = TASK.get(id);
  if (!t) throw new Error(`sheet 3B: task ${id} is missing from the plate's task list`);
  return t[k];
};

const KS = 1.2;                      // footprint side = 1.2 · √(files hashed)
const KH = 0.45;                     // height = 0.45 px per command sloc
const S = (i) => Math.max(6, KS * Math.sqrt(i));
const H = (m) => Math.max(3, KH * m);
const fmt = (v) => v.toLocaleString('en-US');

// packages only — @tools/repo-checks is drawn whole as structure 1
const TERRACE = [
  '@tools/a11y', '@tools/bootstrap', '@tools/build_and_test', '@tools/bundle-probe', '@tools/changelog', '@tools/ci-logs', '@tools/cli', '@tools/cloudflare-api', '@tools/compat-guards', '@tools/crap', '@tools/doc-example-check', '@tools/embed-heights',
  '@tools/eslint', '@tools/eslint-ts-parser', '@tools/happy-dom', '@tools/lcov-rebase', '@tools/lint-elements', '@tools/lit-template-lint',
  '@tools/lit-test-env', '@tools/md-content-mapper', '@tools/oxc-emit', '@tools/oxlint-anti-slop', '@tools/pnpm', '@tools/postcss-lit-html', '@tools/release-config', '@tools/release-ledger', '@tools/router-oracle', '@tools/turbo-summary', '@tools/vue-check',
  '@tools/wintercg-globals', '@tools/workers-builds',
];
const APPS = [
  'sample-app-lit-e2e', 'sample-app-lit-effect', 'sample-app-lit-mobx', 'sample-app-lit-runtime', 'sample-app-lit-signals', 'sample-app-lit-vanilla',
  'sample-app-routes', 'sample-app-shared',
];
// the apps' one lane that carries more than its script line: the route-size gate
const APP_HEAVY = PLATE.rows.filter((r) => APPS.includes(r.pkg) && r.mass > 1);
if (APP_HEAVY.map((r) => r.id).join() !== 'sample-app-shared#check:bundle') throw new Error(`sheet 3B: the apps' note names sample-app-shared#check:bundle as their one built command, and the plate says [${APP_HEAVY.map((r) => r.id)}]`);
// the harbour holds the docs site, its two release workers and the frozen 1.x docs
const WWW = ['@www/lit-ui-router.dev', '@www/release-diffs.lit-ui-router.dev', '@www/release-ledger.lit-ui-router.dev', '@www/v1.versions.lit-ui-router.dev'];
const ROOT = BY_PKG.get('//') ?? [];
const SURFACE = row('//#lint:root').inputs;  // the shared root glob the equal slabs watch
// the tower's lot is the whole dts-backtest block, not just the task that stands on it
const TOWER = (BY_PKG.get('@tools/dts-backtest') ?? []).reduce((a, r) => a + r.inputs, 0);

// the quarters that ship docs:api into the harbour, off the plate
const DOCS_API = PLATE.rows.filter((r) => r.task === 'docs:api').map((r) => r.pkg);
// the private quarter's lanes are all bare script lines
const SNAP = BY_PKG.get('@repo/route-snapshot') ?? [];
if (!SNAP.length || SNAP.some((r) => r.mass !== 1)) throw new Error('sheet 3B: quarter 33\'s note says every lane is one script line, and the plate says otherwise');
// the package quarters, and the plugin's rank among them by watched files
const QUARTERS = [...FILES_PKGS];
const quarterFiles = (pkg) => (BY_PKG.get(pkg) ?? []).reduce((a, r) => a + r.inputs, 0);
const SIZE_ORD = ['the smallest', 'the second-smallest', 'the third-smallest', 'the fourth-smallest', 'the fifth-smallest', 'the sixth-smallest', 'the seventh-smallest', 'the eighth-smallest', 'the ninth-smallest', 'the tenth-smallest', 'the eleventh-smallest', 'the twelfth-smallest', 'the thirteenth-smallest', 'the fourteenth-smallest', 'the fifteenth-smallest', 'the sixteenth-smallest', 'the seventeenth-smallest'];
const NAV_RANK = QUARTERS.map(quarterFiles).sort((a, b) => a - b).indexOf(quarterFiles('ui-router-navigation-location-plugin'));
if (!SIZE_ORD[NAV_RANK]) throw new Error(`sheet 3B: the plugin ranks ${NAV_RANK + 1} by watched files among the quarters — extend SIZE_ORD`);
const NAV_SIZE_NOTE = `${SIZE_ORD[NAV_RANK]} quarter by watched files, same block shape`;
const MOBX_GUARDED = (BY_PKG.get('lit-ui-router-mobx') ?? []).filter((r) => r.cites.some((c) => /(lit2|mobx6)-compat-guard\.ts/.test(c))).length;

// the root glob's slabs stand at their own side plus 1.5, packed west from a hair under x 247, clear of the flagship's quarter at x 248
const PITCH = Math.ceil(S(SURFACE) + 1.5);
const COL = (k) => Math.floor(247 - S(SURFACE)) - (4 - k) * PITCH, ROW2 = PITCH + 1, ROW3 = 2 * PITCH + 1;
// [n, name, x, y, plate selector (task id, package, or packages), schedule note]
const M = [
  // --- the guard house: a package of its own, sited by what it gates -------------
  // south-west of the yard: at 10, 155 its roof stood in the plate's title block
  [1,  'repo-checks',           385,  555, '@tools/repo-checks', `the guard house — ${cite(`@tools/repo-checks#${TALL_GUARD}`)}, its tallest one-file guard`],
  // --- the root yard (`//`) — every //# task drawn alone -------------------------
  // the tall slabs take the north edge's east end, where nothing stands behind them
  [2,  '//#format:check:root', COL(0),    0, '//#format:check:root', `one oxfmt line · the ${fmt(SURFACE)}-file root glob`],
  [3,  '//#format:check:toml',   88, ROW3, '//#format:check:toml', `mise run + tasks/${cite('//#format:check:toml')} — plate 3A, seam C`],
  [4,  '//#lint:actionlint',    144, ROW3, '//#lint:actionlint', 'mise run + config.toml run line'],
  [5,  '//#lint:css',          COL(1), ROW2, '//#lint:css', `one stylelint line · the same ${fmt(SURFACE)}-file surface`],
  [6,  '//#lint:markdown',       56, ROW3, '//#lint:markdown', `mise run + tasks/${cite('//#lint:markdown')}`],
  [7,  '//#lint:package-json',  COL(3), ROW2, '//#lint:package-json', `one eslint line · the same ${fmt(SURFACE)}-file surface`],
  [8,  '//#lint:root',          COL(1),    0, '//#lint:root', `one oxlint line · the same ${fmt(SURFACE)}-file surface`],
  [9,  '//#lint:shellcheck',     28, ROW3, '//#lint:shellcheck', `mise run + tasks/${cite('//#lint:shellcheck')}`],
  [10, '//#lint:templates',    COL(4),    0, '//#lint:templates', `${cite('//#lint:templates')} lowers every lit template and type-checks it`],
  [11, '//#lint:toml',          116, ROW3, '//#lint:toml', `mise run + tasks/${cite('//#lint:toml')} — chain hop ④`],
  [12, '//#lint:zizmor',        172, ROW3, '//#lint:zizmor', 'mise run + config.toml run line'],
  [13, '//#typecheck:root',     COL(0), ROW2, '//#typecheck:root', `one tsc line · the same ${fmt(SURFACE)}-file surface`],
  [14, '//#lint:complexity',    COL(2), ROW2, '//#lint:complexity', `one eslint line · the same ${fmt(SURFACE)}-file surface`],
  // --- the package quarters — one block per packages/ member ----------------------
  [15, 'lit-ui-router',         248,   30, 'lit-ui-router', 'guards + oxc-emit + bundle-probe bins behind every task'],
  [16, 'lit-ui-router-mobx',    307.5, 30, 'lit-ui-router-mobx', `the lit2 and mobx6 guards ride ${numw(MOBX_GUARDED)} tasks`],
  [17, 'nav-location-plugin',   396.9, 30, 'ui-router-navigation-location-plugin', NAV_SIZE_NOTE],
  [18, 'ui-router-server',      334.5, 30, 'ui-router-server', 'node:test + runtime-globals lanes'],
  [19, 'eslint-plugin',         427, 30, 'eslint-plugin-lit-ui-router', 'the fifth quarter — rules, docs, and oxlint lanes'],
  // born 2026-09-12 (#833)
  [20, 'lit-ui-router-effect',  457.6, 30, 'lit-ui-router-effect', 'the sixth quarter — the effect bindings, running every lane'],
  // born 2026-09-14 (#806)
  [21, 'lit-ui-router-ssr',     485.8, 30, 'lit-ui-router-ssr', 'the seventh quarter — the prerender bridge'],
  // born 2026-10-12/13 (#1185): the row's east end, west of the release road's x 560 leg
  [30, 'lit-ui-router-signals', 532.7, 30, 'lit-ui-router-signals', 'the eighth quarter — the signals bindings'],
  [31, 'ui-router-signals',     559, 30, 'ui-router-signals', 'the ninth quarter — the framework-agnostic signal mirror'],
  [32, 'ui-router-effect',      576.9,   30, 'ui-router-effect', 'the tenth quarter — the framework-agnostic route ref and Effect hooks'],
  [33, '@repo/route-snapshot',   440,   78, '@repo/route-snapshot', `the eleventh quarter — private, ${numw(SNAP.length)} one-line lanes, nothing to build`],
  [34, 'ui-router-mobx',        504, 78, 'ui-router-mobx', 'the twelfth quarter — the framework-agnostic MobX store'],
  // the private and the small quarters stand in a second row south of the arteries, their badges south of them
  [35, '@repo/dev-gate',         462,   78, '@repo/dev-gate', `the thirteenth quarter — private, the two halves of each package's #dev-gate import`],
  [36, 'ui-router-registry',     528,   78, 'ui-router-registry', 'the fourteenth quarter — types only, no test lane'],
  [38, '@repo/transition-status', 491.7,  78, '@repo/transition-status', 'the fifteenth quarter — private, the transition status each agnostic core mirrors'],
  // born 2026-11-13 (#2069, #2104): the devtools east of the registry, the two small ones in the second row's gaps
  [41, 'ui-router-devtools',     552.6,   76, 'ui-router-devtools', 'the sixteenth quarter — the recorder, the panel, and its JSON schema'],
  [42, 'ui-router-otel',         470.5, 78, 'ui-router-otel', 'the seventeenth quarter — OpenTelemetry spans'],
  [43, '@repo/router-events',    448.5, 78, '@repo/router-events', 'the eighteenth quarter — private, the event adapter devtools and otel share, nothing to build'],
  // born 2026-12-10 (#2689, #2690): the runtime and the url code it shares with the server
  [44, 'ui-router-runtime',      640,   -80, 'ui-router-runtime', 'the nineteenth quarter — the dependency-free router runtime'],
  [45, '@repo/router-url',       507,    100, '@repo/router-url', 'the twentieth quarter — private, the url code the server and the runtime share'],
  [46, '@repo/router-types',     519,   100, '@repo/router-types', 'the twenty-first quarter — private, the router types the runtime and lit-ui-router share'],
  // born 2026-12-26 (#3104): the param walk beside the router types
  [47, '@repo/state-params',     495,   100, '@repo/state-params', 'the twenty-second quarter — private, the state param walk the server and the ssr bridge share'],
  // born 2026-11-09 (#1769, #1663): two more slabs on the root surface, each a checker of its own behind one bin
  [39, '//#lint:doc-examples',  COL(3),    0, '//#lint:doc-examples', `${cite('//#lint:doc-examples')} type-checks the @example blocks`],
  [40, '//#lint:md-examples',   COL(2),    0, '//#lint:md-examples', `${cite('//#lint:md-examples')} type-checks the Markdown ts fences`],
  // --- the instrument end of town -------------------------------------------------
  [22, '@tools/release',        606,   15, '@tools/release', `${cite('@tools/release#pack:all')} + ${cite('@tools/release#check:exports')} live here`],
  [23, '@tools/dts-backtest',   700,   40, '@tools/dts-backtest', `${cite('@tools/dts-backtest#test')} on a ${TOWER}-file footprint — the TS 5.0 floor`],
  [24, '@tools/shared',         600,   90, '@tools/shared', 'the library under the instruments — all one-liners'],
  [25, 'typedoc-plugin',        634,   96, '@tools/typedoc-plugin-lit-ui-router', `oxc-emit both passes — ${deg('@tools/typedoc-plugin-lit-ui-router#build:types', 'dependents')} nodes wait on build:types`],
  [26, 'instrument terrace',    690,  124, TERRACE, `${TERRACE.length} small tools × their style/test/typecheck rows`],
  // --- south of the river ---------------------------------------------------------
  [27, 'www — the harbor',     330,  205, WWW, `${numw(DOCS_API.length)} quarters ship docs:api here — its build waits on ${deg('@www/lit-ui-router.dev#build', 'deps')} nodes`],
  [28, 'examples — the plain',  420,  250, 'examples', `format:check:oxfmt hashes ${fmt(row('examples#format:check:oxfmt').inputs)}, lint:oxlint ${fmt(row('examples#lint:oxlint').inputs)}`],
  // south of the root yard and east of the guard house, clear of both in projection
  [29, `apps (${APPS.length} sample pkgs)`, 228, 282, APPS, `${APPS.length} packages, every command one line but the route-size gate: ${cite(APP_HEAVY[0].id)} + ${cite(APP_HEAVY[0].id, 1)}`],
];
// the root plots that watch the shared surface, in table order
const NO = (name) => { const r = M.find(([, nm]) => nm === name); if (!r) throw new Error(`sheet 3B: no structure named ${name}`); return r[0]; };
const SLABS = M.filter(([, , , , sel]) => typeof sel === 'string' && sel.startsWith('//#') && row(sel).inputs === SURFACE);
const andList = (xs) => (xs.length > 2 ? `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}` : xs.join(' and '));
const capW = (n) => numw(n)[0].toUpperCase() + numw(n).slice(1);

// Every structure resolves to plate rows; every plate row lands in exactly one
// structure — so the schedule totals reconcile the whole real graph or throw.
const claimed = new Set();
const rowsOf = (n, sel) => {
  const out = [];
  for (const s of [sel].flat()) {
    const rs = BY_ID.has(s) ? [BY_ID.get(s)] : (BY_PKG.get(s) ?? []);
    if (!rs.length) throw new Error(`sheet 3B: structure ${n} draws ${s}, absent from www/atlas.lit-ui-router.dev/data/census-mass3b.json`);
    for (const r of rs) {
      if (claimed.has(r.id)) throw new Error(`sheet 3B: ${r.id} is drawn twice (structure ${n})`);
      claimed.add(r.id);
      out.push(r);
    }
  }
  return out;
};
const CELL = new Map(M.map(([n, , , , sel]) => {
  const rs = rowsOf(n, sel);
  return [n, {
    tasks: rs.length,
    inputs: rs.reduce((a, r) => a + r.inputs, 0),
    mass: rs.reduce((a, r) => a + r.mass, 0),
  }];
}));
// the eslint-plugin quarter's lanes that carry more than their script line, off the plate
const EP_ROWS = BY_PKG.get('eslint-plugin-lit-ui-router') ?? [];
if (EP_ROWS.length !== CELL.get(NO('eslint-plugin')).tasks) throw new Error(`sheet 3B: plot ${NO('eslint-plugin')} draws ${CELL.get(NO('eslint-plugin')).tasks} tasks, the eslint-plugin package has ${EP_ROWS.length}`);
const EP_HEAVY = EP_ROWS.filter((r) => r.mass > 1);
const EP_NOTE = EP_HEAVY.length
  ? `all but ${andList(EP_HEAVY.map((r) => `<code>${r.task}</code> (${r.mass})`))} are one line apiece`
  : 'every lane is one line';
const unclaimed = PLATE.rows.filter((r) => !claimed.has(r.id));
if (unclaimed.length) {
  throw new Error(`sheet 3B: ${unclaimed.length} real task(s) no structure draws: ${unclaimed.map((r) => r.id).join(', ')}`);
}

const geom = new Map(M.map(([n, , x, y]) => {
  const side = S(CELL.get(n).inputs), h = H(CELL.get(n).mass);
  return [n, { n, x, y, side, h, cx: x + side / 2, cy: y + side / 2 }];
}));
const g = (n) => geom.get(n);
// hand-placed against data-driven sides: the graph city may not ship overlapped
assertPlots('sheet 3B', M.map(([n, name]) => ({ n, name, part: 'block', x: g(n).x, y: g(n).y, w: g(n).side, d: g(n).side })));
const pt = (x, y, z = 0) => isoPt(OX, OY, x, y, z);
const p2 = (x, y, z = 0) => pt(x, y, z).map((v) => v.toFixed(1)).join(',');

// one gate tier only: every block stops the PR, so the blocks stand in ink and the key states the tier
const massBlock = (n) => {
  const { x, y, side, h } = g(n);
  return solidFaces(isoBlock(P, OX, OY, x, y, side, side, h, { capCls: 'fp', edge: 'sk', sideFill: `url(#${P}-hx)` }));
};

function massBadge(n) {
  const { x, y, side, h } = g(n);
  // Badge seats: wide caps (side >= 26) carry it on the roof; smalls float it
  // north, south or east — whichever pocket their neighbours leave open.
  const MODE = { 3: 'S', 6: 'S', 9: 'S', 16: 'S', 25: 'S', 33: 'S', 35: 'S', 36: 'S', 37: 'S', 38: 'S', 46: 'S', 4: 'E', 11: 'E', 12: 'E' };
  const ADJ = { 5: [-4, 2], 19: [-10, 0], 30: [-4, -18] };
  const mode = MODE[n] ?? (side >= 26 ? 'C' : 'N');
  let bx, by;
  if (mode === 'C') { [bx, by] = pt(x + side / 2, y + side / 2, h); by -= 3; }
  else if (mode === 'N') { [bx, by] = pt(x + side / 2, y, h); by -= 16; }
  else if (mode === 'S') { [bx, by] = pt(x + side / 2, y + side, 0); by += 16; }
  else { [bx, by] = pt(x + side, y + side / 2, h / 2); bx += 14; }
  const [ax, ay] = ADJ[n] ?? [0, 0];
  bx += ax; by += ay;
  return `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="9" class="sk fp"/>
${txt(bx.toFixed(1), (by + 3.6).toFixed(1), String(n), 'lbl', 'middle')}`;
}

// Ghost pad: a vacant lot — outline + faint hatch, never massed.
const ghostPad = (x, y, w, d) => {
  const poly = [p2(x, y), p2(x + w, y), p2(x + w, y + d), p2(x, y + d)].join(' ');
  return `<polygon points="${poly}" fill="url(#${P}-hd)" opacity="0.35"/>
<polygon points="${poly}" class="sks fnone" stroke-dasharray="4 3"/>`;
};

// Ground road on the iso grid, trimmed at the ends.
function leg(wps, { mk = 'ai', cls = 'sk2', dash = '', t0 = 8, t1 = 10 } = {}) {
  const pts = wps.map(([x, y, z = 0]) => pt(x, y, z));
  const trim = (a, b, d) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    return [a[0] + (dx / L) * d, a[1] + (dy / L) * d];
  };
  if (t0) pts[0] = trim(pts[0], pts[1], t0);
  if (t1) pts[pts.length - 1] = trim(pts[pts.length - 1], pts[pts.length - 2], t1);
  const d = 'M' + pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' L');
  return mk ? arrow(P, d, mk, cls, dash) : `<path d="${d}" class="${cls}" ${dash ? `stroke-dasharray="${dash}"` : ''} fill="none"/>`;
}

// ---- phantom flats: one vacant field, every phantom plot, never enumerated here --
const field = `<polygon points="${[p2(0, -100), p2(460, -100), p2(460, -65), p2(0, -65)].join(' ')}" fill="url(#${P}-hd)" opacity="0.3"/>
<polygon points="${[p2(0, -100), p2(460, -100), p2(460, -65), p2(0, -65)].join(' ')}" class="sks fnone" stroke-dasharray="7 5"/>`;

// ---- roads: the dependency arteries between districts ---------------------------
const roads = [
  leg([[300, 60, 0], [300, 160, 0], [345, 160, 0], [345, 205, 0]], {}),                       // quarters -> docs
  leg([[285, 60, 0], [285, 301, 0], [267, 301, 0]], {}),                                      // quarters -> apps
  // the two eastward arteries run south of the ssr quarter's flank and north of the second row; the release road turns up past the first row's east end
  leg([[388, 68, 0], [590, 68, 0], [590, 27, 0], [598, 27, 0]], { cls: 'sks' }),              // quarters -> release
  leg([[634, 104, 0], [608, 104, 0], [608, 114, 0], [420, 114, 0], [420, 84, 0], [386, 84, 0]], { cls: 'sks' }),            // typedoc -> quarters
  leg([[388, 72, 0], [660, 72, 0], [660, 43, 0], [696, 43, 0]], { cls: 'sks', dash: '5 4' }), // quarters -> dts tower
].join('\n');
const roadLabels = `${txt(572, 510, `${deg('@www/lit-ui-router.dev#build', 'deps')} ↦ the harbor`, 'lblf')}
${txt(740, 610, `${deg('@tools/typedoc-plugin-lit-ui-router#build:types', 'dependents')} ↤ typedoc`, 'lblf')}`;

// ---- the chain: hops ③ -> ④ pass through this city (plate 3A traces them all) ----
const chain = leg([[20, 230, 0], [119, 230, 0], [119, 118, 0]], { mk: 'aa', cls: 'ska', dash: '3 3', t0: 0, t1: 8 });

// ---- ci:main annex: outside this survey, drawn unmassed -------------------------
// seated in the gap between the harbour note above and the plain's lettering below
const AXY = 170;
const annex = `${solidFaces(isoBlock(P, OX, OY, 740, AXY, 34, 18, 5, { capCls: 'fp', edge: 'ska', sideFill: `url(#${P}-ha)` }))}
<polygon points="${[p2(740, AXY, 5), p2(774, AXY, 5), p2(774, AXY + 18, 5), p2(740, AXY + 18, 5)].join(' ')}" fill="url(#${P}-ha)"/>`;

// ---- bodies painted back to front ----------------------------------------------
const bodies = depthSort(M.map(([n]) => {
  const b = g(n);
  return { x: b.x, y: b.y, w: b.side, d: b.side, svg: massBlock(n) };
})).map((m) => m.svg).join('\n')
  + '\n' + M.map(([n]) => massBadge(n)).join('\n');

// ---- structure schedule, set as a table under the figure ---------------------------------------------------------
const TOT_I = PLATE.rows.reduce((a, r) => a + r.inputs, 0);
const TOT_M = PLATE.rows.reduce((a, r) => a + r.mass, 0);
const FLAT = PLATE.rows.filter((r) => r.mass === 1).length;
// the skyline's one spire, read off the plate rather than pinned in prose
const TALLEST = PLATE.rows.reduce((a, r) => (r.mass > a.mass ? r : a));
if (TALLEST.id !== '//#lint:templates') throw new Error(`sheet 3B: the tower caption names //#lint:templates the tallest command, and the plate says ${TALLEST.id}`);
const TALL_FILE = cite(TALLEST.id).replace(/ \(\d+\)$/, '');
// the aria names the row's east end off the table
const EAST_Q = M.filter(([, , , , sel]) => typeof sel === 'string' && FILES_PKGS.has(sel)).reduce((a, r) => (r[2] > a[2] ? r : a));
// the cover index's fit verdict, told from the plate's own tallies
export const SHEET3B_VERDICT = `footprint = watched files, height = command sloc — ${FLAT} of ${PLATE.rows.length} tasks are one-line pads; the tallest is the ${TALLEST.mass}-sloc ${TALLEST.id} tower`;
const schedRow = ([n, name, , , , note]) => {
  const { tasks, inputs, mass } = CELL.get(n);
  return [n, name, tasks, inputs, mass, note];
};
const SCHEDULE = schedule('STRUCTURE SCHEDULE — tasks (t) · watched files (per-task inputs, summed) · command sloc · every mass cited in data/census-mass3b.json',
  ['#', 'structure', 'tasks', 'watched files', 'command sloc', 'note'], M.map(schedRow),
  `TOTALS — ${M.length} massed structures reconcile all ${CI.real} real tasks · ${fmt(TOT_I)} task-file hashes · ${fmt(TOT_M)} command sloc · +1 vacant twin lot (//#lint:workflows, phantom) · ${fmt(PHANTOM)} phantom plots · ${BASIS} · ROADS — five district arteries drawn, the graph's heaviest degrees: @www/lit-ui-router.dev#build waits on ${deg('@www/lit-ui-router.dev#build', 'deps')} nodes · typedoc-plugin#build:types unblocks ${deg('@tools/typedoc-plugin-lit-ui-router#build:types', 'dependents')} · lit-ui-router#build:types ${deg('lit-ui-router#build:types', 'dependents')} · release#check:exports ${deg('@tools/release#check:exports', 'dependents')}; ${fmt(CI.realEdges)} of the graph's ${fmt(CI.edges)} edges join two real tasks, the rest are local streets itemized in the dry-run JSON`);
// the examples plain lettering is the lowest line on the plate; the figure ends 20 px under its second line
const PLAIN_Y = 818, VH = PLAIN_Y + 13 + 20;

// ---- assemble -------------------------------------------------------------------
const svg = `<svg viewBox="0 0 1400 ${VH}" role="img" aria-label="Isometric city of the lit-ui-router pull-request CI task graph, the second alternate plate at altitude 3. Behind the city lies a hatched vacant field: ${fmt(PHANTOM)} phantom plots, the ${PHPCT}% of the graph that runs nothing. The root yard at the northwest holds every root-scoped task as its own pad: ${numw(SLABS.length)} equal slabs watching the same ${fmt(SURFACE)} root files—led by the city's tallest command, ${TALLEST.id} at ${TALLEST.mass} sloc—plus a cluster of small pads including the taplo pad where the deepest chain enters, and one vacant lot for the phantom lint:workflows twin. Off the yard's west edge stands the guard house, @tools/repo-checks: one block for all ${CELL.get(NO('repo-checks')).tasks} tasks, ${CELL.get(NO('repo-checks')).mass} sloc of command over ${fmt(CELL.get(NO('repo-checks')).inputs)} watched files, ${LINT_WITH.length} of them checks the lint umbrella depends on. The ${numw(QUARTERS.length)} package quarters stand in a center row, massed by their watched files and the guard and emitter scripts behind their tasks; the easternmost is ${EAST_Q[1]}. To the east sits the instrument end of town: the release works, the typedoc plugin annotated with its fan-out, a terrace of ${TERRACE.length} small tools, and the dts-backtest tower—${slocOf('@tools/dts-backtest#test')} lines of run.ts on a ${TOWER}-file footprint. South of the river sit the apps block, the harbor ${numw(DOCS_API.length)} quarters ship API docs into, and the examples plain—${fmt(CELL.get(NO('examples — the plain')).inputs)} watched files under ${CELL.get(NO('examples — the plain')).mass} lines of command. Every massed block is drawn in ink because every one stops the PR, so gate severity is uniform and stated in the key. Roads trace the dependency arteries with degree counts; an accent dashed road marks where plate 3A's ${CHAIN_HOPS}-hop chain passes through. A structure schedule reconciles all ${CI.real} real tasks, their ${fmt(TOT_I)} task-file hashes, and ${fmt(TOT_M)} command sloc.">
${defs(P)}

${txt(1360, 34, 'SCALE — footprint side = 1.2·√(files the task hashes) · height = 0.45 px per command sloc (floor 3)', 'lbls', 'end')}
${txt(1360, 48, 'wall-clock and cache-rate excluded by design — run-confounded; the drawing is static and citable', 'lblf', 'end')}

${field}
${ghostPad(198, 112, 12, 12)}
${roads}
${roadLabels}
${chain}
${annex}
${bodies}

<!-- lettering -->
${txt(1030, 230, `PHANTOM FLATS — ${fmt(PHANTOM)} vacant plots (${PHPCT}%)`, 'lbls')}
${txt(1030, 243, 'no command — hash carriers for script-less', 'lblf')}
${txt(1030, 256, 'packages · punched hole-by-hole on SHEET 12', 'lblf')}

${txt(626, 64, `THE TOWER — ${TALLEST.id}`, 'lbls')}
${txt(626, 77, `${slocOf(TALLEST.id)}-sloc ${TALL_FILE} on the ${fmt(TALLEST.inputs)}-file root surface:`, 'lblf')}
${txt(626, 90, `the tallest command in the city (${NO(TALLEST.id)})`, 'lblf')}

${txt(1080, 560, `FAN-OUT — typedoc-plugin#build:types (${NO('typedoc-plugin')})`, 'lbla')}
${txt(1080, 573, `unblocks ${deg('@tools/typedoc-plugin-lit-ui-router#build:types', 'dependents')} nodes — every docs:api waits on it;`, 'lblf')}
${txt(1080, 586, `only lit-ui-router#build:types reaches wider (${deg('lit-ui-router#build:types', 'dependents')})`, 'lblf')}

${txt(1080, 620, `MAIN-LINE ANNEX — ci:main adds ${MAIN.real - CI.real} real`, 'lbls')}
${txt(1080, 633, `tasks (${MAIN.nodes}/${MAIN.real} nodes) · outside this`, 'lblf')}
${txt(1080, 646, 'survey, drawn unmassed · accent tier', 'lblf')}

${txt(40, 210, `THE ROOT YARD — ${ROOT.length + 1} //# plots`, 'lblb')}
${txt(40, 223, `${numw(SLABS.length)} equal slabs watch the same`, 'lblf')}
${txt(40, 236, `${fmt(SURFACE)} root files (${SLABS.map(([n]) => n).join('·')})`, 'lblf')}
${txt(40, 249, `the guard house (${NO('repo-checks')}) is a package`, 'lblf')}

${txt(40, 428, '①②③ mise → turbo run ci', 'lbla')}
${txt(40, 441, 'enter here — hop ④ lands on', 'lblf')}
${txt(40, 453, `//#lint:toml (${NO('//#lint:toml')}), then leaves:`, 'lblf')}
${txt(40, 465, '⑤⑥⑦ run back inside mise via', 'lblf')}
${txt(40, 477, 'the cache gasket (PLATE 3A)', 'lblf')}
<line x1="282" y1="432" x2="224" y2="384" class="skf"/>

${txt(1030, 300, 'VACANT TWIN LOT — //#lint:workflows,', 'lbls')}
${txt(1030, 313, 'the dependsOn umbrella (plate 3A’s twin):', 'lblf')}
${txt(1030, 326, 'a plot with no building, even here', 'lblf')}
<path d="M1024,312 L760,312 L496,410" class="skf" fill="none"/>

${txt(430, PLAIN_Y, `THE EXAMPLES PLAIN — ${fmt(CELL.get(NO('examples — the plain')).inputs)} files watched by ${CELL.get(NO('examples — the plain')).mass} sloc of command (${NO('examples — the plain')}):`, 'lblb')}
${txt(430, PLAIN_Y + 13, `format:check:oxfmt hashes ${fmt(row('examples#format:check:oxfmt').inputs)} files, lint:oxlint ${fmt(row('examples#lint:oxlint').inputs)} — the examples file set, watched as CI surface`, 'lblf')}

${txt(560, 740, `the harbor (${NO('www — the harbor')}): the site's build waits on ${deg('@www/lit-ui-router.dev#build', 'deps')} nodes — where the city drains`, 'lblf')}

</svg>`;

export const sheet3b = {
  num: '3B', id: 'graphcity', rev: 'V',
  title: 'THE WATCHED CITY',
  sub: `ALTITUDE 3 · ALTERNATE PLATE B — PR ci graph as a city · ${CI.real} real tasks in ${M.length} massed structures · ${fmt(TOT_I)} task-file hashes (footprint) · ${fmt(TOT_M)} command sloc (height) · ${fmt(PHANTOM)} phantom plots · ${BASIS} (census-mass3b.json)`,
  scale: 'THE CI TASK GRAPH',
  form: 'ISOMETRIC GRAPH CITY',
  svg,
  schedule: SCHEDULE,
  caption: `The pull-request CI graph is overwhelmingly flat: ${FLAT} of ${CI.real} real tasks run a single script line riding an external binary. Massing each task by watched files (footprint) and repo-written command sloc (height) isolates the exceptions—a ${slocOf(TALLEST.id)}-line template checker over the ${fmt(TALLEST.inputs)}-file root surface, and a ${fmt(CELL.get(NO('examples — the plain')).inputs)}-file examples plain patrolled by ${CELL.get(NO('examples — the plain')).mass} lines of command.`,
  notes: `
<p><strong>How footprint and height are measured.</strong> Every mass and footprint is read from <code>www/atlas.lit-ui-router.dev/data/census-mass3b.json</code>, generated by <code>census-mass3b.mjs</code> from bare <a href="${HOME.dryRun}"><code>turbo run ci --dry=json</code></a> on an installed archive of the ref (${BASIS}, ${TURBO}: ${CI.nodes} nodes, ${CI.real} real, ${fmt(CI.edges)} edges, and ${CI.realEdges} real→real). Any structure whose tasks leave the plate throws at build time, and the schedule totals sum the plate directly. <em>Footprint</em> encodes each task's <code>inputs</code> map—the hashed files that form its cache key—at <code>1.2 · √files</code> per side. <em>Height</em> encodes command mass: the <code>package.json</code> script line plus any repo-written script or binary it runs, counted on <a href="${HOME.scc}"><code>scc</code></a> 4.0.0's <code>Code</code> basis (guards, emitters, and mise task files are cited in the schedule; external binaries such as <a href="${HOME.tsc}"><code>tsc</code></a> and <a href="${HOME.oxlint}"><code>oxlint</code></a> contribute only their 1 script line). Wall-clock time and cache-hit rates are omitted because they measure individual runs, whereas this plate measures static graph geometry.</p>
<p><strong>Most tasks are flat one-liners.</strong> ${FLAT} of ${CI.real} real tasks have command mass 1—one script line handing work to a pinned binary. Across the whole city, ${fmt(TOT_M)} sloc of repo-written command watches ${fmt(TOT_I)} task-file hashes. The outliers stand out against that plain: <code>${TALLEST.id}</code>, the tallest command in the city, runs a ${slocOf(TALLEST.id)}-line <code>${TALL_FILE}</code> over the ${fmt(TALLEST.inputs)}-file root surface, and <a href="${HOME.dtsBacktest}"><code>@tools/dts-backtest#test</code></a> runs a ${slocOf('@tools/dts-backtest#test')}-line <code>run.ts</code> on a ${TOWER}-file lot. At the other extreme, the examples plain watches ${fmt(CELL.get(NO('examples — the plain')).inputs)} files (<code>format:check:oxfmt</code> hashes ${fmt(row('examples#format:check:oxfmt').inputs)} and <code>lint:oxlint</code> hashes ${fmt(row('examples#lint:oxlint').inputs)}) under ${CELL.get(NO('examples — the plain')).mass} lines of command. The eslint-plugin quarter is ${EP_HEAVY.length ? 'nearly flat' : 'flat throughout'}: <a href="${HOME.eslintPlugin}"><code>eslint-plugin-lit-ui-router</code></a> carries ${CELL.get(NO('eslint-plugin')).tasks} tasks and ${CELL.get(NO('eslint-plugin')).mass} sloc, and ${EP_NOTE}.</p>
<p><strong>Root tasks share one surface, patrolled by a separate guard house.</strong> All ${ROOT.length + 1} <code>//#</code> plots stand individually, and ${numw(SLABS.length)} of them—${andList(SLABS.map(([, , , , sel]) => `<code>${sel.slice(3)}</code>`))}—are equal slabs watching one identical ${fmt(SURFACE)}-file root surface. The guards that patrol that surface live in their own package: <a href="${HOME.repoChecks}"><code>@tools/repo-checks</code></a> is drawn whole as the guard house (${NO('repo-checks')}) southwest of the yard, and ${numw(LINT_WITH.length)} of its ${CELL.get(NO('repo-checks')).tasks} tasks—${andList(LINT_WITH.map((r) => `<code>${r.task}</code>`))}—sit in the <code>lint</code> umbrella's <code>dependsOn</code> list, so any lint run executes them. ${capW(LINT_WITH_GUARDS.length)} of the ${numw(LINT_WITH.length)} are tall single-file guards (${andList(LINT_WITH_GUARDS.map((t) => slocOf(`@tools/repo-checks#${t}`)))} lines of TypeScript apiece); the other ${numw(LINT_WITH_LINES.length)} are one-line commands—<a href="${HOME.knip}"><code>knip</code></a> hashing ${fmt(row('@tools/repo-checks#check:knip').inputs)} files (the block's widest lot), <a href="${HOME.dedupe}"><code>pnpm dedupe --check</code></a> hashing ${fmt(row('@tools/repo-checks#check:dedupe').inputs)}, and <code>check:shared-source</code> hashing ${fmt(row('@tools/repo-checks#check:shared-source').inputs)}. The <a href="${HOME.taplo}">taplo</a> pad (${NO('//#lint:toml')}) is where plate 3A's ${CHAIN_HOPS}-hop chain touches ground: hops ①–③ arrive from <code>mise run ci_graph</code>, hop ④ lands on this block, and hops ⑤–⑦ return into mise through the cache gasket. One lot in the yard stays vacant: <code>//#lint:workflows</code> is a scriptless umbrella and carries no command.</p>
<p><strong>Every real task in this graph stops a PR.</strong> Sheet 3's severity tiers collapse to a constant here, so every massed block in the <code>ci</code> graph stands in ink and the key states the tier. The ${MAIN.real - CI.real} <code>ci:main</code>-only tasks (${MAIN_ONLY_TXT}) sit outside the survey on an unmassed accent annex (${MAIN.nodes}/${MAIN.real} nodes when included). Behind the city, the ${fmt(PHANTOM)} phantom plots—${PHPCT}% of the graph, covering transit nodes, <code>^build</code> hash carriers, and the scriptless <code>lint</code>, <code>typecheck</code>, and <code>format:check</code> umbrellas—form the vacant field inventoried hole by hole on sheet 12.</p>
<p><strong>Five district arteries carry the graph's heaviest fan-out.</strong> Five arteries link district pairs, labeled with node degree rather than wire counts: <code>@www/lit-ui-router.dev#build</code> waits on ${deg('@www/lit-ui-router.dev#build', 'deps')} nodes (${numw(DOCS_API.length)} quarters ship <code>docs:api</code> into the harbor alongside worker types and app fixtures, making it the city's sink), <code>@tools/typedoc-plugin-lit-ui-router#build:types</code> unblocks ${deg('@tools/typedoc-plugin-lit-ui-router#build:types', 'dependents')}, <code>@tools/release#check:exports</code> unblocks ${deg('@tools/release#check:exports', 'dependents')} (<code>pack:all</code> and <code>check:exports</code> read every published quarter), and <code>lit-ui-router#build:types</code> has the graph's widest fan-out at ${deg('lit-ui-router#build:types', 'dependents')}. Only ${CI.realEdges} of the graph's ${fmt(CI.edges)} edges join two real tasks directly; the rest route through phantom transit nodes.</p>`,
  key: [
    keyRow(`<polygon points="6,10 24,2 42,10 24,18" class="sk fp"/><polygon points="6,10 24,2 42,10 24,18" fill="url(#${P}-hx)"/>`, 'massed task block, in ink — every one stops the PR line, one tier'),
    keyRow('<polygon points="6,12 24,4 42,12 24,20" class="sk fp"/><rect x="21" y="1" width="6" height="8" class="sk fp"/>', 'height = command sloc — script line + the file behind it'),
    keyRow('<polygon points="2,14 24,4 46,14 24,24" class="sk fp"/>', 'footprint = watched files — the task’s hashed inputs'),
    keyRow(`<polygon points="6,10 24,2 42,10 24,18" class="ska fp"/><polygon points="6,10 24,2 42,10 24,18" fill="url(#${P}-ha)"/>`, 'ci:main annex — gates main, not the PR; unmassed'),
    keyRow('<polygon points="6,10 24,2 42,10 24,18" class="sks fnone" stroke-dasharray="4 3"/>', 'vacant plot — phantom node, runs nothing'),
    keyRow(`<rect x="6" y="4" width="36" height="10" fill="url(#${P}-hd)" opacity="0.35"/><rect x="6" y="4" width="36" height="10" class="sks fnone" stroke-dasharray="5 4"/>`, `the phantom flats — ${fmt(PHANTOM)} plots (see sheet 12)`),
    keyRow(`<path d="M2,9 L40,9" class="sk2" marker-end="url(#${P}-ai)"/>`, 'artery — real dependsOn edges, count labeled'),
    keyRow(`<path d="M2,9 L40,9" class="ska" stroke-dasharray="3 3" marker-end="url(#${P}-aa)"/>`, 'the deepest chain passing through (plate 3A, hops ③④)'),
  ].join('\n'),
};
