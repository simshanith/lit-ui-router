import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { esc, txt, schedule, leader, arrow, isoBlock, isoPt, keyRow, dayOf } from './helpers.mjs';
import { assertPlots, depthSort, plotsOf, solidFaces } from './iso-hidden.mjs';
import { SLICE_SLUGS, sliceAnchor, slugOfDir } from './slice-links.mjs';

const P = 's7';

// ---- census: every number below comes from www/atlas.lit-ui-router.dev/data/census-city.json ----
// The plate is the checked-in snapshot written by census-city.mjs: authored
// .ts/.tsx/.js/.jsx/.mjs under each member's source dir, excluding *.d.ts,
// *.test-d.ts, fixtures/, dist/, node_modules/; sloc = scc's `Code` count —
// string-aware, so the interior of a template literal counts as code rather
// than as one line.  Sheet 7 differs from sheet 3 on one point, deliberately:
// it does not throw test code away.  Files matching *.{spec,test,cy}.* or
// living under specs/ test/ tests/ __tests__/ cypress/ are the SECOND series,
// drawn as that member's annex.  This file holds placement and prose only.
const PLATE = JSON.parse(readFileSync(new URL('../data/census-city.json', import.meta.url), 'utf8'));
const ROW = new Map(PLATE.rows.map((r) => [r.member, r]));
const row = (dir) => {
  const r = ROW.get(dir);
  if (!r) throw new Error(`sheet 7: member ${dir} is missing from www/atlas.lit-ui-router.dev/data/census-city.json`);
  return r;
};
// road G's count: the members whose ci tasks wait on @tools/shared's, read off the plate's own graph
const CIG = JSON.parse(readFileSync(new URL('../data/census-plate.json', import.meta.url), 'utf8'));
const SHARED_IMP = [...new Set(CIG.graphEdges
  .filter(([d, t]) => CIG.graphNodes[d].pkg === '@tools/shared' && CIG.graphNodes[t].pkg !== '@tools/shared')
  .map(([, t]) => CIG.graphNodes[t].pkg))];
const SHARED_TOOLS = SHARED_IMP.filter((p) => p.startsWith('@tools/')).length;
if (!SHARED_IMP.includes('@tools/release')) throw new Error('sheet 7: road G runs to @tools/release, which no longer depends on @tools/shared');
const DTS = row('tools/dts-backtest');
if (DTS.srcFiles < 1) throw new Error('sheet 7: №14\'s note counts the files that hold the TS 5.0 floor, and the plate carries none');
// №28's note calls the member a config with no source of its own
if (row('tools/lint-elements').srcFiles !== 0) throw new Error('sheet 7: №28\'s note says @tools/lint-elements is a config with no source, and the plate carries source');
const SHIPPED_APPS = JSON.parse(readFileSync(new URL('../data/census-shipped.json', import.meta.url), 'utf8')).rows.map((r) => r.district).filter((d) => d.startsWith('app: '));
if (SHIPPED_APPS[4] !== 'app: signals') throw new Error(`sheet 7: №45's note calls the signals demo the fifth app shell the docs site serves, and census-shipped files ${SHIPPED_APPS.join(', ')}`);
const ratio = (dir) => (row(dir).specSloc / row(dir).srcSloc).toFixed(1);
const BASIS = `counted at ${PLATE.ref} @ ${PLATE.sha} (${dayOf(PLATE.generatedAtTime)})`;
const REPO = 'https://github.com/simshanith/lit-ui-router';
const ATLAS = `${REPO}/blob/www/atlas/www/atlas.lit-ui-router.dev`;
// the notes link a member to its directory only if the plate carries it
const dirLink = (dir, text) => `<a href="${REPO}/tree/main/${row(dir).member}">${text}</a>`;
const HOME = {
  plate: `${ATLAS}/data/census-city.json`,
  probe: `${ATLAS}/generator/census-city.mjs`,
  globs: `${REPO}/blob/main/tools/shared/src/globs.ts`,
  pr655: `${REPO}/pull/655`,
  scc: 'https://github.com/boyter/scc',
  turbo: 'https://turborepo.dev',
  playwright: 'https://playwright.dev',
};

// ---- scale rule ----------------------------------------------------------------
const KS = 1.6;   // footprint SIDE = 1.6 · √sloc  (plan area ∝ sloc)
const KH = 3.0;   // block HEIGHT   = 3.0 px per authored file
const MIN = 12;   // footprint floor, so the smallest instruments stay visible
// exported: appendix A3 masses the atlas on this ruler, so the two plates cannot disagree
export const S = (sloc) => Math.max(MIN, KS * Math.sqrt(sloc));
export const H = (files) => Math.max(4, KH * files);
export const AG = 10;    // gap between a src block and its annex
const fmt = (v) => v.toLocaleString('en-US');

// ---- gate severity lives in COLOR, never in height (shared with sheet 3) -------
const TIER = {
  halt:   { edge: 'skr', cap: 'fr',  hatch: null, side: `url(#${P}-hr)`, badge: 'skr fp', num: 'lblr' },
  pr:     { edge: 'skr', cap: 'fp',  hatch: 'hr', side: `url(#${P}-hr)`, badge: 'skr fp', num: 'lblr' },
  late:   { edge: 'ska', cap: 'fp',  hatch: 'ha', side: `url(#${P}-ha)`, badge: 'ska fp', num: 'lbla' },
  report: { edge: 'skf', cap: 'fp2', hatch: null, side: `url(#${P}-hx)`, badge: 'skf fp', num: 'lbls' },
  line:   { edge: 'sk',  cap: 'fp',  hatch: null, side: `url(#${P}-hx)`, badge: 'sk fp',  num: 'lbl' },
  off:    { edge: 'sks', cap: 'fp2', hatch: null, side: `url(#${P}-hd)`, badge: 'sks fp', num: 'lbls' },
};
const TIER_TEXT = {
  halt: 'HALTS A PUBLISH', pr: 'STOPS THE PR LINE', late: 'gates a later stage',
  report: 'never gates', line: 'the material', off: 'types only — not massed',
};

// [n, name, plate member dir, district, tier, x, y, note] — counts come from the plate
// exported: plate 7B draws the same city, so it imports this table rather than copying it
export const PLACED = [
  // --- packages/ — the product -------------------------------------------------
  [1,  'lit-ui-router',            'packages/lit-ui-router',             'pkg',  'line',     -5,  34, `the subject of this set · annex ${ratio('packages/lit-ui-router')}× the source`],
  [2,  'ui-router-server',         'packages/ui-router-server',          'pkg',  'line',   357, 0, `the server adapter · annex ${ratio('packages/ui-router-server')}×`],
  // the bindings stand under the flagship and the server, each near the core it binds
  [3,  'lit-ui-router-mobx',       'packages/lit-ui-router-mobx',        'pkg',  'line',   30,  164, `the mobx companion · annex ${ratio('packages/lit-ui-router-mobx')}×`],
  [4,  'navigation-location-plugin','packages/navigation-location-plugin','pkg', 'line',   318, 219, `the location seat, core's pushStateLocation swapped out · annex ${ratio('packages/navigation-location-plugin')}×`],
  // --- apps/ — the proving ground ----------------------------------------------
  [5,  'sample-app-shared',        'apps/sample-app-shared',             'app',  'line',   791, 10, 'routes and views shared by every sample app'],
  [6,  'sample-app-lit-vanilla',   'apps/sample-app-lit-vanilla',        'app',  'line',   955, 10, 'the plain-lit demo'],
  [7,  'sample-app-lit-mobx',      'apps/sample-app-lit-mobx',           'app',  'line',   955, 90, 'the mobx demo'],
  [8,  'sample-app-routes',        'apps/sample-app-routes',             'app',  'line',   921, 150, 'the shared route table, server-side too'],
  [9,  'sample-app-lit-e2e',       'apps/sample-app-lit-e2e',            'app',  'pr',     801, 153, 'playwright · drives the docs build · its runtime suite serves №70 itself'],
  // --- www/ + examples/ — the shopfront ---------------------------------------
  [10, 'docs',                     'www/lit-ui-router.dev',              'site', 'line',   795, 355, 'VitePress and its serving worker'],
  [11, 'examples',                 'examples',                           'site', 'line',   795, 509, 'stackblitz-ready copies, own lockfiles'],
  // --- tools/ — the instrument yard --------------------------------------------
  // south-west off 20, 430, where the 150 px tower stands in front of dts-backtest,
  // eslint-ts-parser and lit-test-env on the 350 row; at y 452 it still hides none of them
  [12, '@tools/release',           'tools/release',                      'tool', 'halt',     0, 502, 'hosts published-diff — the one publish halt'],
  [13, '@tools/typedoc-plugin',    'tools/typedoc-plugin-lit-ui-router', 'tool', 'report', 486,  662, 'builds the API pages, gates nothing'],
  [14, '@tools/dts-backtest',      'tools/dts-backtest',                 'tool', 'pr',       1, 412, `${DTS.srcFiles} file${DTS.srcFiles === 1 ? '' : 's'} · ${DTS.srcSloc} lines hold the TS 5.0 floor`],
  [15, '@tools/build_and_test',   'tools/build_and_test',               'tool', 'report', 239,  556, 'the branch CI gate and the bundle-stats upload'],
  // south of workers-builds, so road G runs west and then north between 40 and compat-guards
  [16, '@tools/shared',            'tools/shared',                       'tool', 'report', 200, 698, 'the library under the instruments'],
  [17, '@tools/workers-builds',    'tools/workers-builds',               'tool', 'late',   220, 621, 'the docs deploy watch'],
  [18, '@tools/bundle-probe',      'tools/bundle-probe',                 'tool', 'report', 375, 612, 'size probe, advisory'],
  [19, '@tools/compat-guards',     'tools/compat-guards',                'tool', 'pr',     130, 622, 'the lit 2 / mobx 6 / peer-floor lanes'],
  [20, '@tools/oxc-emit',          'tools/oxc-emit',                     'tool', 'line',   234,  412, 'both build passes, one emitter'],
  [21, '@tools/release-config',    'tools/release-config',               'tool', 'line',   316,  412, 'the shared release-it config'],
  [22, '@tools/lit-template-lint', 'tools/lit-template-lint',            'tool', 'report', 490,  412, 'lit templates lowered to TypeScript and type-checked'],
  [23, '@tools/lit-test-env',      'tools/lit-test-env',                 'tool', 'pr',      85, 412, 'the browser harness every suite loads'],
  [24, '@tools/vue-check',         'tools/vue-check',                    'tool', 'report', 426,  412, 'vue-tsc over the docs components'],
  [25, '@tools/lcov-rebase',       'tools/lcov-rebase',                  'tool', 'report', 180, 457, 'coverage path rewriting'],
  [26, '@tools/happy-dom',         'tools/happy-dom',                    'tool', 'pr',     174,  412, 'the node-side DOM the unit suites run in'],
  [27, '@tools/wintercg-globals',  'tools/wintercg-globals',             'tool', 'off',    214,  412,'ambient types only — nothing to mass'],
  // --- born 2026-08-31 (#639) and 2026-08-16 (#557) --------------------------------
  // east off 380, 388 and 394 as bundle-probe's annex grew (to 398.2 at the c1b759a4 refresh)
  [28, '@tools/lint-elements',     'tools/lint-elements',                'tool', 'pr',     455, 612, 'the custom-element rules as an oxlint jsPlugins config the root extends'],
  [30, '@tools/eslint-ts-parser',  'tools/eslint-ts-parser',             'tool', 'report',  70, 412, 'a one-line parser shim — the smallest thing in the yard'],
  // --- the fifth published package (#676) — first drawn here --------------------
  [31, 'eslint-plugin-lit-ui-router', 'packages/eslint-plugin-lit-ui-router', 'pkg', 'line', 0, -400, `vendored uiSref lint rules · annex ${ratio('packages/eslint-plugin-lit-ui-router')}×`],
  // --- born 2026-09-04 (#703) ------------------------------------------------------
  [32, '@tools/embed-heights',     'tools/embed-heights',                'tool', 'report', 476,  570, 'docs embed heights measured in Chromium; outside CI'],
  // --- the hygiene block, born 2026-09-07/08 (#738, #741, #771) --------------------
  [33, '@tools/bootstrap',         'tools/bootstrap',                    'tool', 'report', 444,  412, 'zero-dep manifest reads — the one thing that runs before pnpm install'],
  [34, '@tools/eslint',            'tools/eslint',                       'tool', 'report', 514,  614, 'repo rule plugin, complexity ceiling, and Actions formatter composed by root eslint.config.ts'],
  [35, '@tools/repo-checks',       'tools/repo-checks',                  'tool', 'pr',     440,  496, 'graph edges, inputs, versions, coverage, patches, deps'],
  // --- the effect pair, born 2026-09-11/12 (#721, #833) ----------------------------
  [36, 'sample-app-lit-effect',    'apps/sample-app-lit-effect',         'app',  'line',   881, 98, 'the effect demo — the fourth app shell the docs site serves'],
  [37, 'lit-ui-router-effect',     'packages/lit-ui-router-effect',      'pkg',  'line',    25,  210, `the effect bindings · annex ${ratio('packages/lit-ui-router-effect')}×`],
  // --- the prerender package, born 2026-09-14 (#806) -------------------------------
  [38, 'lit-ui-router-ssr',        'packages/lit-ui-router-ssr',         'pkg',  'line',   0, -162, `the prerender bridge · verdicts in, @lit-labs/ssr pages out · annex ${ratio('packages/lit-ui-router-ssr')}×`],
  // --- born 2026-10-01 (#1056): the yard's south-east corner, west of the shopfront's towers ---
  [39, '@tools/crap',              'tools/crap',                         'tool', 'report', 560,  662, 'CRAP hotspots from coverage — reports, gates nothing'],
  // --- born 2026-10-09 (#1143): the yard's south-west corner, in front of the tower ---
  [40, '@tools/oxlint-anti-slop',  'tools/oxlint-anti-slop',             'tool', 'report',   0,  618, 'the vendored anti-slop rules every oxlint lane loads'],
  // --- the signals trio and the shared snapshot, born 2026-10-12/13 (#1185) ---------
  [41, 'lit-ui-router-signals',    'packages/lit-ui-router-signals',     'pkg',  'line',   357, 150, `the signals bindings · annex ${ratio('packages/lit-ui-router-signals')}×`],
  // the cores along the bindings' south edge, the private shared packages south of the server's annex, where nothing taller stands in front
  [42, 'ui-router-signals',        'packages/ui-router-signals',         'pkg',  'line',   30, 272, `the framework-agnostic signal mirror · annex ${ratio('packages/ui-router-signals')}×`],
  [43, 'ui-router-effect',         'packages/ui-router-effect',          'pkg',  'line',   483, 236, `the framework-agnostic route ref and Effect hooks · annex ${ratio('packages/ui-router-effect')}×`],
  [44, '@repo/route-snapshot',     'packages/shared/route-snapshot',     'pkg',  'line',   645, -292, `private · inlined into each consumer's dist by oxc-emit · annex ${ratio('packages/shared/route-snapshot')}×`],
  [45, 'sample-app-lit-signals',   'apps/sample-app-lit-signals',        'app',  'line',   811, 98, 'the signals demo — no test script, the fifth app shell the docs site serves'],
  [46, '@tools/a11y',              'tools/a11y',                         'tool', 'report', 540,  570, 'axe over the docs pages and app mounts — acceptance, gates nothing'],
  [47, 'ui-router-mobx',           'packages/ui-router-mobx',            'pkg',  'line',   190, 225, `the framework-agnostic MobX store · annex ${ratio('packages/ui-router-mobx')}×`],
  // --- born 2026-10-15/16 (#1388, #1409) --------------------------------------------
  // the yard's south row, east of @tools/shared's annex and south of bundle-probe
  [48, '@tools/ci-logs',           'tools/ci-logs',                      'tool', 'report', 295, 698, 'a CI run\'s task logs fetched into one file — run by hand, gates nothing'],
  [49, '@repo/dev-gate',           'packages/shared/dev-gate',           'pkg',  'line',   645, -392, `private · both halves of each package's #dev-gate import, inlined by oxc-emit · annex ${ratio('packages/shared/dev-gate')}×`],
  [50, 'ui-router-registry',       'packages/ui-router-registry',        'pkg',  'line',   645, -250, `typed state names and params · types only · annex ${ratio('packages/ui-router-registry')}×`],
  // the yard's south-east lot, east of ci-logs' annex and south of bundle-probe's
  [51, '@tools/release-ledger',    'tools/release-ledger',               'tool', 'report', 392, 656, 'the ledger\'s model — one fold over npm and GitHub'],
  [52, 'release-diffs',            'www/release-diffs.lit-ui-router.dev', 'site', 'line',  983, 526, 'npm diff between two published versions, cached in R2 after first build'],
  [53, 'release-ledger',           'www/release-ledger.lit-ui-router.dev', 'site', 'line', 917, 264, 'OIDC claims in, a D1 ledger of every release out'],
  // --- born 2026-11-01/09 (#1793, #1840, #1956, #1769, #1663) ---------------------------
  [54, '@repo/transition-status',  'packages/shared/transition-status',  'pkg',  'line',   645, -329, `private · the newest transition's status, inlined into each agnostic core by oxc-emit · annex ${ratio('packages/shared/transition-status')}×`],
  // the yard's middle, on the lot build_and_test held before the summary left it
  [55, '@tools/turbo-summary',     'tools/turbo-summary',                'tool', 'report', 236, 468, 'every CI turbo run reported to the step summary — reports, gates nothing'],
  // under the eslint plugin, west of the registry
  [56, '@tools/postcss-lit-html',  'tools/postcss-lit-html',             'tool', 'report', 520,  702, 'the PostCSS syntax stylelint reads lit templates through'],
  [57, '@tools/doc-example-check', 'tools/doc-example-check',            'tool', 'report', 319, 562, 'type-checks the @example blocks in the packages\' doc comments'],
  [58, '@tools/md-content-mapper', 'tools/md-content-mapper',            'tool', 'report', 393, 562, 'type-checks the Markdown ts fences flagged check'],
  // south of compat-guards, north of road G
  [59, '@tools/cloudflare-api',    'tools/cloudflare-api',               'tool', 'report', 130,  668, 'Cloudflare client for the deploy watch and ledger worker: redacting fetch and Workers Builds settings'],
  // the yard's east edge, south of a11y's annex and north of crap
  [60, '@tools/cli',               'tools/cli',                          'tool', 'report', 608, 618, 'the JSON output flags the tools\' command-line scripts share'],
  // --- born 2026-11-13 (#2069, #2104, #2128) -----------------------------------------
  // north of the flagship's and the server's annexes, the bridge's row beyond it
  [61, 'ui-router-devtools',       'packages/ui-router-devtools',        'pkg',  'line',   286, -217, `the transition recorder and the Lit panel the sample apps load · annex ${ratio('packages/ui-router-devtools')}×`],
  [62, 'ui-router-otel',           'packages/ui-router-otel',            'pkg',  'line',   0, -278, `one OpenTelemetry span per transition · annex ${ratio('packages/ui-router-otel')}×`],
  [63, '@repo/router-events',      'packages/shared/router-events',      'pkg',  'line',   141, -274, `private · the event adapter devtools and otel share, inlined by oxc-emit · annex ${ratio('packages/shared/router-events')}×`],
  // the yard's south edge, south of ci-logs' annex and west of the release ledger's
  [64, '@tools/changelog',         'tools/changelog',                    'tool', 'report', 380,  702, 'the published packages\' CHANGELOG.md files, read and written for the release tool'],
  // --- born 2026-11-16 (#2167): the shopfront's south-east lot, under the release diffs ---
  [65, 'v1.versions',              'www/v1.versions.lit-ui-router.dev',  'site', 'line',   983, 580, 'the frozen 1.x docs, served at /v1/'],
  // --- born 2026-12-10 (#2688, #2689, #2690): the runtime north of the devtools, the shared url code south of the server's annex, the oracle at the yard's south-east corner ---
  [66, 'ui-router-runtime',        'packages/ui-router-runtime',         'pkg',  'line',      215, -426, `the dependency-free router runtime, @uirouter/core's object model · annex ${ratio('packages/ui-router-runtime')}×`],
  [67, '@repo/router-url',         'packages/shared/router-url',         'pkg',  'line',   622, -193, `private · the url matcher and helpers the server and the runtime share, inlined by oxc-emit · annex ${ratio('packages/shared/router-url')}×`],
  [68, '@tools/router-oracle',     'tools/router-oracle',                'tool', 'pr',     605,  682, 'the differential harness: @uirouter/core as the oracle the runtime suites compare against'],
  // --- born 2026-12-15/22 (#2758, #2849, #2893) ---------------------------------------
  [69, '@repo/router-types',       'packages/shared/router-types',       'pkg',  'line',   645, -363, 'private · types only · the structural router shapes both cores satisfy, inlined by oxc-emit'],
  [70, 'sample-app-lit-runtime',   'apps/sample-app-lit-runtime',        'app',  'line',   1007, 98, 'the vanilla demo aliased onto the modular runtime — the docs site does not serve it'],
  // the yard's east edge, between the CLI flags and the oracle
  // --- born 2026-12-26 (#3104): the param walk at the head of the shared row --------------
  [72, '@repo/state-params',       'packages/shared/state-params',       'pkg',  'line',   645, -417, 'private · the state param walk the server and the ssr bridge share, on either router, inlined by oxc-emit'],
  [71, '@tools/pnpm',              'tools/pnpm',                         'tool', 'report', 608, 650, 'the pnpm workspace read through pnpm\'s own SDK: members, catalogs, and patches'],
];

// [n, name, district, tier, x, y, srcFiles, srcSloc, specFiles, specSloc, note]
const WORDN = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen'];
const wordn = (n) => { if (!WORDN[n]) throw new Error(`sheet 7: no number word for ${n} — extend WORDN`); return WORDN[n]; };
const M = PLACED.map(([n, name, dir, dist, tier, x, y, note]) => {
  const c = row(dir);
  return [n, name, dist, tier, x, y, c.srcFiles, c.srcSloc, c.specFiles, c.specSloc, note];
});
const dsum = (d) => M.filter((r) => r[2] === d)
  .reduce((a, r) => ({ n: a.n + 1, f: a.f + r[6], sl: a.sl + r[7] }), { n: 0, f: 0, sl: 0 });
const DP = dsum('pkg'), DA = dsum('app'), DS = dsum('site'), DT = dsum('tool');
// a private packages/ member is drawn in the district but never counted as published
const FILES = JSON.parse(readFileSync(new URL('../data/census-files.json', import.meta.url), 'utf8'));
const MEMBER = new Map(FILES.members.map((m) => [m.dir, m]));
const PUB = PLACED.filter((p) => p[3] === 'pkg' && MEMBER.get(p[2]) && !MEMBER.get(p[2]).private);
const PUBLISHED_PKGS = PUB.length;
// each published package's slice, by its member number: the schedule links a name to it
const SLICE_OF_N = new Map(PUB.map((p) => [p[0], slugOfDir(p[2])]));
{ const lost = PUB.filter((p) => !slugOfDir(p[2])); if (lost.length) throw new Error(`sheet 7: ${lost.map((p) => p[1]).join(', ')} ${lost.length === 1 ? 'is' : 'are'} published and in no slice of census-slices.json`); }
const PRIV_SHARED = PLACED.filter((p) => p[2].startsWith('packages/shared/') && MEMBER.get(p[2])?.private).length;
// the road register's counts, off the members' own package.json: who declares a member, and what a member declares
const declares = (dir) => MEMBER.get(dir).workspaceDeps;
const declaring = (names, glob) => FILES.members.filter((m) => m.dir.startsWith(glob) && names.some((n) => m.workspaceDeps.includes(n))).map((m) => m.name);
const LIT_APPS = declaring(['lit-ui-router'], 'apps/');
const HARNESSED = declaring(['@tools/lit-test-env', '@tools/happy-dom'], 'packages/');
const DOCS_DEPS = declares('www/lit-ui-router.dev');
const DOCS_APPS = DOCS_DEPS.filter((n) => n.startsWith('sample-app-lit-'));
if (!DOCS_DEPS.includes('sample-app-routes') || !DOCS_DEPS.includes('ui-router-server')) throw new Error('sheet 7: road A continued says docs depends on sample-app-routes and ui-router-server, and its package.json does not');
if (!declaring(['ui-router-server'], 'apps/').includes('sample-app-routes')) throw new Error('sheet 7: road A runs ui-router-server into sample-app-routes, which no longer declares it');
// the lint umbrella's checks, off the plate's own graph
const REPO_CHECKS = [...new Set(CIG.graphEdges.filter(([d, t]) => CIG.graphNodes[d].pkg === '@tools/repo-checks' && CIG.graphNodes[d].task.startsWith('check:') && CIG.graphNodes[t].task === 'lint').map(([d]) => CIG.graphNodes[d].task.slice(6).replaceAll('-', ' ')))].sort();
if (REPO_CHECKS.length < 2) throw new Error('sheet 7: the notes list the repo-checks lanes under lint, and the plate carries none');
const oxford = (xs) => `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}`;
// road B: oxc-emit builds every published package, and the private packages that carry a build of their own
const OXC_BUILT = new Set(CIG.graphNodes.filter((n) => n.real && n.task === 'build:js').map((n) => n.pkg));
const PUB_NAMES = PUB.map((p) => MEMBER.get(p[2]).name);
if (PUB_NAMES.some((n) => !OXC_BUILT.has(n))) throw new Error('sheet 7: road B says oxc-emit builds every published package, and the plate says otherwise');
const BUILT_PRIVATE = PLACED.filter((p) => p[3] === 'pkg' && MEMBER.get(p[2])?.private && OXC_BUILT.has(MEMBER.get(p[2]).name)).map((p) => p[1]);
const OXC_ALSO = BUILT_PRIVATE.length ? ` and the private ${BUILT_PRIVATE.join(', ')}` : '';
// every census member stands on a lot, so no member drops silently off the city
const UNPLACED = PLATE.rows.filter((r) => !PLACED.some((p) => p[2] === r.member)).map((r) => r.member);
if (UNPLACED.length) throw new Error(`sheet 7: census-city.json carries ${UNPLACED.join(', ')} and PLACED gives ${UNPLACED.length === 1 ? 'it' : 'them'} no lot`);
// the packages lettering counts the bigger annexes; a smaller one is allowed only on a types-only package, whose type tests the census excludes
const TYPES_ONLY = ['packages/ui-router-registry'];
// a runtime package with a smaller annex is named with its own numbers, not excused as types
const THIN_ANNEX = ['packages/ui-router-devtools'];
if (THIN_ANNEX.length !== 1) throw new Error('sheet 7: the notes call the thin-annex package the one runtime package with a smaller annex — re-word them for ' + THIN_ANNEX.length);
const SMALL_ANNEX_ALL = PLACED.filter((p) => p[3] === 'pkg' && !(row(p[2]).specSloc > row(p[2]).srcSloc));
// the notes' claim is about shipped buildings; a private one with a smaller annex is named on its own
const SMALL_ANNEX = SMALL_ANNEX_ALL.filter((p) => PUB.includes(p));
const SMALL_PRIVATE = SMALL_ANNEX_ALL.filter((p) => !PUB.includes(p));
if (SMALL_ANNEX.some((p) => !TYPES_ONLY.includes(p[2]) && !THIN_ANNEX.includes(p[2])) || THIN_ANNEX.some((d) => !SMALL_ANNEX.some((p) => p[2] === d))) throw new Error(`sheet 7: ${SMALL_ANNEX.map((p) => p[1]).join(', ')} carries an annex no bigger than itself, and only a types-only package may`);
const BIG_ANNEX = PLACED.filter((p) => p[3] === 'pkg').length - SMALL_ANNEX_ALL.length;
if (M.filter((r) => r[3] === 'pr').length !== 8) throw new Error('sheet 7: the notes count eight members that can stop a pull request, and the tiers say otherwise');
// the broadest-block claims, ranked from the plate: examples first, then whoever follows
const SRC_RANK = M.slice().sort((a, b) => b[7] - a[7]);
const ORDW = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const ordw = (i) => { if (!ORDW[i]) throw new Error(`sheet 7: no ordinal for rank ${i + 1} — extend ORDW`); return ORDW[i]; };
const TOP = SRC_RANK[0];
const TOP_DIR = PLACED.find((p) => p[0] === TOP[0])[2];
const EX_RANK = SRC_RANK.findIndex((r) => r[0] === 11);
const SAS_RANK = ordw(SRC_RANK.findIndex((r) => r[0] === 5));
const OVER_TOP = M.filter((r) => r[9] > TOP[7]).map((r) => r[1]);
const OVER_SAS_SRC = SRC_RANK.filter((r) => r[0] !== 5 && r[7] > M.find((q) => q[0] === 5)[7]).map((r) => r[1]);
const OVER_SAS_ANNEX = M.filter((r) => r[9] > M.find((q) => q[0] === 5)[7]).length;
// the smallest structure that can stop a pull request — the node-side DOM harness
const HARNESS = M.find((r) => r[1] === '@tools/happy-dom');
if (!HARNESS) throw new Error('sheet 7: the harness member is missing from PLACED');
// the release callout ranks its block by height: over every source block, or, where one outside the tools reaches it, over every tool
const REL_H = H(M.find((q) => q[0] === 12)[6]);
const REL_OVER = M.filter((r) => r[0] !== 12 && H(r[6]) >= REL_H);
if (REL_OVER.some((r) => r[2] === 'tool')) throw new Error(`sheet 7: the release callout calls @tools/release the tallest tool, and ${REL_OVER.filter((r) => r[2] === 'tool').map((r) => r[1])} reaches it`);
// an annex level with it or over it narrows the claim to source blocks
const REL_TALLEST = REL_OVER.length ? 'the tallest tool on the sheet,' : M.some((r) => r[8] && H(r[8]) >= REL_H) ? 'the tallest source block here,' : 'the tallest block on the sheet,';
// the cover index's fit verdict, told from the plate's own tallies
export const SHEET7_VERDICT = `the census with districts and roads: tests as annexes, every edge cited—the ${HARNESS[7]}-line harness stops every PR across ${M.length} members on the scc ruler`;

const geom = new Map(M.map(([n, name, dist, tier, x, y, sf, sl, pf, pl]) => {
  const s = S(sl), h = H(sf);
  const sa = pf ? S(pl) : 0, ha = pf ? H(pf) : 0;
  const ax = x + s + AG, ay = y + (s - sa) / 2;
  return [n, { n, name, dist, tier, x, y, s, h, sa, ha, ax, ay, sf, sl, pf, pl,
    x2: pf ? ax + sa : x + s, y1: pf ? Math.min(y, ay) : y, y2: pf ? Math.max(y + s, ay + sa) : y + s }];
}));
const g = (n) => geom.get(n);
// road F and tag A stand a lane east of the packages' easternmost annex; road A's continuation a lane west of sample-app-routes
const LANE_F = Math.round(Math.max(...M.filter((r) => r[2] === 'pkg').map((r) => g(r[0]).x2)) + 17);
const LANE_DOCS = g(8).x - 20;
// hand placement against live footprints: the drawing may not ship overlapped
assertPlots('sheet 7', [...geom.values()].flatMap(plotsOf));

// exported: the 3D city renders THIS geometry, so a mass can never drift from the sheet
export const CITY = [...geom.values()];

// ---- districts, derived from what was actually placed ----------------------------
// exported: plates 7A and 7B frame their districts from this plan, so the three cannot drift
export const DISTRICT_PAD = 16;
const DIST = ['pkg', 'app', 'site', 'tool'].map((d) => [d, DISTRICT_PAD]);
const bounds = (d) => {
  const bs = M.filter((r) => r[2] === d).map((r) => g(r[0]));
  return [Math.min(...bs.map((b) => b.x)), Math.min(...bs.map((b) => b.y1)),
    Math.max(...bs.map((b) => b.x2)), Math.max(...bs.map((b) => b.y2))];
};
export const DISTRICT_BOUNDS = Object.fromEntries(DIST.map(([d, pad]) => {
  const [x1, y1, x2, y2] = bounds(d);
  return [d, [x1 - pad, y1 - pad, x2 + pad, y2 + pad]];
}));
// the packages district's north-west corner stands 73 px under the sheet's top and the highest roof corner 58, under the scale line,
// so a district or a roof grown north moves the city down
export const ROOF = Math.max(...[...geom.values()].flatMap((b) => [b.h - (b.x + b.y) / 2, b.ha - (b.ax + b.ay) / 2]));
const OY = Math.max(96, Math.ceil(73 - (DISTRICT_BOUNDS.pkg[0] + DISTRICT_BOUNDS.pkg[1]) / 2), Math.ceil(58 + ROOF));
// the lettering under the scale line moves with the city
const DY = OY - 96;
// the west-most district corner stands 7 px inside the sheet's left edge, so a district grown south moves the city east
const OX = Math.max(600, Math.ceil(7 - 0.866 * Math.min(...Object.values(DISTRICT_BOUNDS).map(([x1, , , y2]) => x1 - y2))));
// the lettering on the city's west side moves with it
const DX = OX - 600;
// the packages district's east corner stands 7 px inside the sheet's right edge, so a district grown north or east widens the sheet; 7B draws in the same frame
export const VB_W = Math.max(1560, Math.ceil(OX + 0.866 * (DISTRICT_BOUNDS.pkg[2] - DISTRICT_BOUNDS.pkg[1])) + 7);

const pt = (x, y, z = 0) => isoPt(OX, OY, x, y, z);
const p2 = (x, y, z = 0) => pt(x, y, z).map((v) => v.toFixed(1)).join(',');
// a leader runs from its lettering to a plan point, so a moved mass carries the leader's end
const lead = (x1, y1, x, y, z = 0) => leader(x1, y1, ...pt(x, y, z));

// A member: src block massed by its own census, plus the spec annex it carries.
// Tier paints the src cap and flank; annexes are always the same test-mass material.
// Each is its own mass — the annex is not always in front of the block it belongs to.
function srcMass(n) {
  const b = g(n);
  const t = TIER[b.tier];
  const src = solidFaces(isoBlock(P, OX, OY, b.x, b.y, b.s, b.s, b.h, { capCls: t.cap, edge: t.edge, sideFill: t.side }));
  const top = [p2(b.x, b.y, b.h), p2(b.x + b.s, b.y, b.h), p2(b.x + b.s, b.y + b.s, b.h), p2(b.x, b.y + b.s, b.h)].join(' ');
  const wash = t.hatch
    ? `<polygon points="${top}" fill="url(#${P}-${t.hatch})"/>\n<polygon points="${top}" class="${t.edge} fnone"/>`
    : '';
  return { x: b.x, y: b.y, w: b.s, d: b.s, svg: `${src}${wash}` };
}
const annexMass = (n) => {
  const b = g(n);
  return { x: b.ax, y: b.ay, w: b.sa, d: b.sa,
    svg: solidFaces(isoBlock(P, OX, OY, b.ax, b.ay, b.sa, b.sa, b.ha, { edge: 'sks', capCls: 'fp2', sideFill: `url(#${P}-hd)` })) };
};
// Badges ride above the roofline in clear air, so they are painted after the city.
function badge(n) {
  const b = g(n);
  const t = TIER[b.tier];
  const onRoof = BADGE_ON_ROOF.has(n);
  const [bx, by] = pt(b.x + b.s / 2, b.y + (onRoof ? b.s / 2 : 0), b.h);
  const lift = onRoof ? 0 : BADGE_LIFT[n] ?? 15;
  return `<circle cx="${bx.toFixed(1)}" cy="${(by - lift).toFixed(1)}" r="9" class="${t.badge}"/>
${txt(bx.toFixed(1), (by - lift + 3.4).toFixed(1), String(n), t.num, 'middle')}`;
}
// badges that would land on a neighbouring roof edge get lifted into clear air
const BADGE_LIFT = { 1: 20, 2: 30, 6: 35, 16: 30, 20: 26, 23: 34, 27: 34 };
// badges whose air above is a neighbour's mass sit centred on their own roof instead
const BADGE_ON_ROOF = new Set([5, 10, 11, 16, 19, 32, 34, 40, 59]);

// ---- roads ----------------------------------------------------------------------
// Routed on the iso grid and trimmed in SCREEN space at both ends.  A block's roof
// floats exactly h px above the ground point a road aims at, so clearing the
// silhouette costs h + 1.15·gap — derived from the census, never guessed.
const clr = (n, gap, annex = false) => (n == null ? gap : (annex ? g(n).ha : g(n).h) + 1.15 * gap);
function road(wps, { from = null, to = null, toAnnex = false, t0 = null, t1 = null, mk = 'ai', cls = 'sk2', dash = '' } = {}) {
  const pts = wps.map(([x, y, z = 0]) => pt(x, y, z));
  const trim = (a, b, d) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    return [a[0] + (dx / L) * d, a[1] + (dy / L) * d];
  };
  const d0 = t0 ?? clr(from, 9);
  const d1 = t1 ?? clr(to, 11.5, toAnnex);
  if (d0) pts[0] = trim(pts[0], pts[1], d0);
  if (d1) pts[pts.length - 1] = trim(pts[pts.length - 1], pts[pts.length - 2], d1);
  const d = 'M' + pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' L');
  return mk ? arrow(P, d, mk, cls, dash) : `<path d="${d}" class="${cls}" ${dash ? `stroke-dasharray="${dash}"` : ''} fill="none"/>`;
}

const BUILDS = { mk: 'ai', cls: 'sk2' };
const TESTS = { mk: 'as', cls: 'sks', dash: '5 4' };
const READS = { mk: 'aa', cls: 'ska', dash: '7 4' };
const LIB = { mk: 'as', cls: 'sks', dash: '1 4' };

const roads = [
  // 1 · packages ship into the apps: sample-app-shared depends on lit-ui-router and
  //    ui-router-navigation-location-plugin; the two demos depend on lit-ui-router
  //    (+ -mobx).  turbo: build dependsOn ^build.
  //    the arrow stops where sample-app-shared's mass starts to hide the road.
  road([[g(2).x2, 45], [g(5).x, 45]], { ...BUILDS, t1: g(5).y + g(5).s - 45 + 8 }),
  // 2 · apps ship into the shopfront: docs depends on sample-app-lit-vanilla,
  //    -mobx and -routes (and on ui-router-server).  turbo: docs dependsOn ^build.
  road([[LANE_DOCS, g(8).y2], [LANE_DOCS, g(10).y]], { ...BUILDS, t0: 9, to: 10 }),
  // 3 · @tools/oxc-emit is a devDependency of every packages/ member and runs both
  //    build passes (turbo build:js / build:types); drawn to the nearest of them,
  //    the eslint plugin, turning west under its annex to reach the src block,
  //    east of the harness lane's turn on the same row.
  road([[238, g(20).y], [238, 335], [g(31).x + g(31).s - 4, 335], [g(31).x + g(31).s - 4, g(31).y + g(31).s]], { ...BUILDS, t0: 0, to: 31 }),
  // 4 · typecheck reads BOTH series: turbo typecheck dependsOn ^build:types, and
  //    its inputs are $TURBO_DEFAULT$ — every tracked file of the package, src and
  //    specs alike.  Two stubs, one trunk, into the consumer that reads the types.
  road([[27, g(1).y + g(1).s], [27, 115]], { ...READS, from: 1, mk: null }),
  road([[108, g(1).ay + g(1).sa], [108, 115]], { ...READS, t0: clr(1, 9, true), mk: null }),
  road([[27, 115], [LANE_F, 115], [LANE_F, g(10).y + 5], [g(10).x, g(10).y + 5]], { ...READS, t0: 0, to: 10 }),
  // 5 · @tools/dts-backtest depends on the four runtime packages and backtests
  //    their emitted d.ts against the TS 5.0 floor (turbo: #test dependsOn ^build).
  //    the lane moved 33 -> 20 when member 37 took the lot at x 30: the old lane ran
  //    straight through its footprint, and 20 is west of every plot on the way down
  road([[20, g(1).y + g(1).s], [20, g(14).y]], { ...TESTS, from: 1, to: 14 }),
  // 6 · the harness under the annexes: every vitest package devDepends on
  //    @tools/lit-test-env and @tools/happy-dom (turbo test inputs vitest.setup.ts).
  //    the lane runs north between the bindings' annexes and the eslint plugin.
  road([[91, g(23).y], [91, 335], [123, 335]], { ...TESTS, t0: 9, t1: 0, mk: null }),
  road([[g(26).x + 6, g(26).y], [g(26).x + 6, 335], [125, 335]], { ...TESTS, t0: 9, t1: 0, mk: null }),
  road([[124, 335], [124, g(1).ay + g(1).sa]], { ...TESTS, t0: 0, to: 1, toAnnex: true }),
  // 7 · the docs build is what playwright drives: sample-app-lit-e2e depends on docs;
  //    turbo e2e dependsOn ^build, with @www/lit-ui-router.dev#wrangler:dev.
  road([[g(10).x, g(10).y + 12], [g(9).x + 26, g(10).y + 12], [g(9).x + 26, g(9).y2]], { ...TESTS, t0: 9, to: 9, toAnnex: true }),
  // 8 · @tools/shared has SHARED_IMP.length dependents; the road to the largest,
  //    run north between member 40 and compat-guards into the tower's annex.
  road([[g(16).x - 6, g(16).y + 15], [115, g(16).y + 15], [115, g(12).ay + g(12).sa]], { ...LIB, t0: 9, to: 12, toAnnex: true }),
];

const districts = DIST.map(([d]) => {
  const [x1, y1, x2, y2] = DISTRICT_BOUNDS[d];
  const pts = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]].map(([px, py]) => p2(px, py)).join(' ');
  return `<polygon points="${pts}" class="skf fnone" stroke-dasharray="5 4"/>`;
}).join('\n');
// dashed district bounds keep AIR plan units clear of each other, so a grown member stops the build
export const DISTRICT_AIR = 16;
const AIR = DISTRICT_AIR;
for (const [i, [a]] of DIST.entries()) for (const [b] of DIST.slice(i + 1)) {
  const [ax1, ay1, ax2, ay2] = DISTRICT_BOUNDS[a], [bx1, by1, bx2, by2] = DISTRICT_BOUNDS[b];
  const ox = Math.min(ax2, bx2) - Math.max(ax1, bx1), oy = Math.min(ay2, by2) - Math.max(ay1, by1);
  if (ox > -AIR && oy > -AIR) throw new Error(`sheet 7: the ${a} and ${b} district bounds ${ox > 0 && oy > 0 ? `overlap by ${ox.toFixed(1)} × ${oy.toFixed(1)} plan units` : `stand ${(-Math.min(ox, oy)).toFixed(1)} plan units apart`}, under the ${AIR}-unit air between districts — move a district`);
}

// ---- bodies, painted back to front ------------------------------------------------
// Order is topological on the plan-axis separation, not a distance guess: with the
// faces are opaque, so a front mass hides the rear edges of everything behind it.
const masses = depthSort(M.flatMap(([n]) => (g(n).sa ? [srcMass(n), annexMass(n)] : [srcMass(n)])))
  .map((m) => m.svg).join('\n');
const bodies = `${masses}\n${M.map(([n]) => badge(n)).join('\n')}`;

// The city alone — districts and masses, no roads, badges or lettering — cropped
// to its own extent: the routed cover's key image, drawn from the same geometry.
export function cityHero() {
  const box = (x, y, s, h) => [[x, y, 0], [x + s, y, 0], [x + s, y + s, 0], [x, y + s, 0], [x, y, h], [x + s, y, h], [x + s, y + s, h], [x, y + s, h]];
  // The hero draws the district frames as well as the masses, so the extent has to
  // take their corners too — measuring the masses alone cropped the yard's west
  // corner off the plate once the frames grew past the blocks they gird.
  const corners = [
    ...M.flatMap(([n]) => {
      const b = g(n);
      return [...box(b.x, b.y, b.s, b.h), ...(b.sa ? box(b.ax, b.ay, b.sa, b.ha) : [])];
    }),
    ...DIST.flatMap(([d, dpad]) => {
      const [x1, y1, x2, y2] = bounds(d);
      return [[x1 - dpad, y1 - dpad, 0], [x2 + dpad, y1 - dpad, 0], [x2 + dpad, y2 + dpad, 0], [x1 - dpad, y2 + dpad, 0]];
    }),
  ].map(([x, y, z]) => pt(x, y, z));
  const pad = 34;
  const x1 = Math.min(...corners.map((c) => c[0])) - pad, x2 = Math.max(...corners.map((c) => c[0])) + pad;
  const y1 = Math.min(...corners.map((c) => c[1])) - pad, y2 = Math.max(...corners.map((c) => c[1])) + pad;
  return `<svg viewBox="${x1.toFixed(0)} ${y1.toFixed(0)} ${(x2 - x1).toFixed(0)} ${(y2 - y1).toFixed(0)}" role="img" aria-label="Sheet 7's census city, massed from the same census as the plate: ${M.length} members in four dashed districts, footprint by source lines, height by authored files, gate severity in color.">
${defs(P)}
${districts}
${masses}
</svg>`;
}

// the packages lettering stands off the runtime annex roof's east corner, the district's north-east roof
const PKG_NE = pt(g(66).ax + g(66).sa, g(66).ay, g(66).ha);
// the shopfront lettering stands off the district's north-east corner and names its workers
const SITE_NE = pt(DISTRICT_BOUNDS.site[2], DISTRICT_BOUNDS.site[1]);
const RELEASE_WORKERS = PLACED.filter((p) => p[3] === 'site' && p[2].startsWith('www/release-'));
const OTHER_SITES = PLACED.filter((p) => p[3] === 'site' && ![10, 11, 65].includes(p[0]) && !RELEASE_WORKERS.includes(p));
if (OTHER_SITES.length) throw new Error(`sheet 7: the shopfront lettering names docs, its release workers, the frozen 1.x docs and examples, and PLACED also carries ${OTHER_SITES.map((p) => p[1]).join(', ')}`);
const SHOPFRONT = [`docs, its ${wordn(RELEASE_WORKERS.length)} release workers,`, 'the frozen 1.x docs and examples'];
// ---- schedules, set as tables under the figure ----------------------------------------
const TOT_SF = M.reduce((a, r) => a + r[6], 0), TOT_SL = M.reduce((a, r) => a + r[7], 0);
const TOT_PF = M.reduce((a, r) => a + r[8], 0), TOT_PL = M.reduce((a, r) => a + r[9], 0);
const MASSED = M.filter((r) => r[6]).length;
const SCHEDULES = [
  schedule('STRUCTURE SCHEDULE — authored source per member · files · sloc · spec annex · gate tier',
    ['#', 'member', 'files', 'sloc', 'annex files', 'annex sloc', 'gate tier', 'note'],
    M.map(([n, name, , tier, , , sf, sl, pf, pl, note]) => [n, SLICE_OF_N.has(n) ? { html: sliceAnchor(SLICE_OF_N.get(n), n, esc(name)) } : name, sf || '—', sf ? sl : '—', pf || '—', pf ? pl : '—', TIER_TEXT[tier], note]),
    `TOTAL — ${M.length} members, ${MASSED} massed · ${TOT_SF} authored files · ${fmt(TOT_SL)} sloc · plus ${TOT_PF} spec files · ${fmt(TOT_PL)} sloc of annex · ${BASIS} (sloc = scc Code)`),
  schedule('ROAD REGISTER — NO ROAD IS DRAWN THAT THE REPO DOES NOT CARRY',
    ['road', 'kind', 'the edge in the repo'],
    [
      ['A', 'builds into', `packages/* → the sample apps · lit-ui-router → ${LIT_APPS.length} of ${DA.n}, ui-router-server → routes`],
      ['B', 'builds into', `@tools/oxc-emit → all ${wordn(PUBLISHED_PKGS)} published packages${OXC_ALSO} · devDep of each · runs build:js + build:types`],
      ['C', 'tests exercise', '@tools/dts-backtest → the runtime packages it deps on, and ui-router-registry · #test dependsOn ^build'],
      ['D', 'tests exercise', `@tools/lit-test-env + @tools/happy-dom → the annex · one or both declared by ${HARNESSED.length} members of packages/`],
      ['E', 'tests exercise', 'sample-app-lit-e2e → docs · workspace dep · e2e dependsOn ^build, with @www/lit-ui-router.dev#wrangler:dev · the runtime suite serves sample-app-lit-runtime itself'],
      ['F', 'typecheck reads', 'lit-ui-router src AND specs → docs · tsconfig include src/** · turbo dependsOn ^build:types'],
      ['G', 'library under', `@tools/shared → @tools/release · one of ${SHARED_IMP.length} dependents; only this road is drawn`],
    ],
    `apps → docs is road A continued: docs depends on ${wordn(DOCS_APPS.length)} lit sample apps, on sample-app-routes, and on ui-router-server`),
];

// the figure ends 24 px under the nearest district corner; the yard's lettering must stand above it
const VH = Math.ceil(Math.max(...Object.values(DISTRICT_BOUNDS).map(([, , x2, y2]) => pt(x2, y2)[1]))) + 24;
if (VH < 616 + DY) throw new Error(`sheet 7: the figure ends at y ${VH}, above the yard's lettering at ${603 + DY}`);

const svg = `<svg viewBox="0 0 ${VB_W} ${VH}" role="img" aria-label="Isometric census city of the lit-ui-router workspace in four dashed districts. Each member is massed from measured source (footprint side proportional to the square root of authored lines, height 3 px per authored file), with test suites drawn beside their source as hatched annexes on the same rule. Upper left is the packages district: lit-ui-router and ui-router-server stand beside annexes wider than themselves; the mobx and effect bindings, the signals core, and the eslint plugin sit under the flagship; the other two framework-agnostic cores, the signals bindings, and the location plugin sit along the south row; north of the flagship stand the prerender bridge, the OpenTelemetry reporter, and the shared event adapter; ui-router-devtools stands north of the server with ui-router-runtime behind it; and the types-only registry and ${wordn(PRIV_SHARED - 1)} of the ${wordn(PRIV_SHARED)} private shared packages line the district's east edge. Right is the apps district, led by sample-app-shared at ${g(5).sf} files and ${fmt(g(5).sl)} lines. Below it sits the shopfront of ${SHOPFRONT.join(' ')}—examples is ${EX_RANK === 0 ? 'the broadest' : `the ${ordw(EX_RANK)}-broadest`} source block on the sheet at ${fmt(g(11).sl)} lines. Lower left is the instrument yard of ${DT.n} tools, dominated by the red release tower at ${g(12).sf} files and ${fmt(g(12).sl)} lines, the only structure that halts a publish. Gate severity lives in color, never height: solid red halts a publish, red hatch stops pull requests, accent hatch gates a later stage, and faint blocks never gate. Roads trace repository edges: solid for build dependencies, dashed soft for tests, and accent leaving both source and annex where typecheck reads both. Tables below list all ${M.length} members and the repository edge behind each lettered road.">
${defs(P)}

${txt(VB_W - 40, 34, 'SCALE — footprint side = 1.6 · √sloc (plan area ∝ sloc) · height = 3 px per authored file · mass = sloc × files', 'lbls', 'end')}
${txt(VB_W - 40, 48, 'footprint floored at 12 plan units so the smallest instruments stay visible · annexes massed on the same rule from spec files', 'lblf', 'end')}

${districts}
${roads.join('\n')}
${bodies}

<!-- road tags: each keys a row of the road register under the figure -->
${[['A', ...pt(LANE_F - 1, 45), -4, -8], ['B', ...pt(196, 275), -12, 3], ['C', ...pt(20, 290), -13, 18], ['D', ...pt(124, 300), 7, 4], ['E', ...pt(g(9).x + 26, 222), -9, 2], ['F', ...pt(LANE_F, 200), 8, 4], ['G', ...pt(165, g(16).y + 15), -3, 13]]
  .map(([k, x, y, dx, dy]) => txt((x + dx).toFixed(0), (y + dy).toFixed(0), k, 'lbl')).join('\n')}

<!-- district lettering, off the geometry, leaders where the gap is wide -->
<!-- north-east of the runtime annex roof's east corner -->
${txt(VB_W - 20, PKG_NE[1] - 108, 'packages/ — THE PRODUCT', 'lblb', 'end')}
${txt(VB_W - 20, PKG_NE[1] - 95, `${DP.n} members, ${PUBLISHED_PKGS} published · ${DP.f} files · ${fmt(DP.sl)} sloc`, 'lblf', 'end')}
${txt(VB_W - 20, PKG_NE[1] - 81, BIG_ANNEX === DP.n ? 'every one carries a bigger annex than itself' : `${BIG_ANNEX} of ${DP.n} carry a bigger annex than themselves`, 'lblf', 'end')}
${lead(VB_W - 20, PKG_NE[1] - 74, g(66).ax + 0.8 * g(66).sa, g(66).ay + 0.25 * g(66).sa, g(66).ha)}

${txt(VB_W - 20, 351 + DY, `sample-app-shared — ${g(5).sf}f · ${fmt(g(5).sl)} sloc`, 'lblb', 'end')}
${txt(VB_W - 20, 364 + DY, 'the proving ground’s broadest block —', 'lblf', 'end')}
${txt(VB_W - 20, 378 + DY, `outbuilt by ${wordn(OVER_SAS_SRC.length)} source blocks`, 'lblf', 'end')}
${txt(VB_W - 20, 391 + DY, `and ${wordn(OVER_SAS_ANNEX)} spec annexes`, 'lblf', 'end')}
${lead(VB_W - 260, 368 + DY, g(5).x + g(5).s, g(5).y + 0.32 * g(5).s, 0.8 * g(5).h)}

${txt(VB_W - 20, 416 + DY, 'apps/ — THE PROVING GROUND', 'lblb', 'end')}
${txt(VB_W - 20, 429 + DY, `${DA.n} members · ${DA.f} files · ${fmt(DA.sl)} sloc`, 'lblf', 'end')}
${txt(VB_W - 20, 443 + DY, 'the proving ground gates nothing but e2e', 'lblf', 'end')}
${lead(VB_W - 264, 450 + DY, DISTRICT_BOUNDS.app[2], DISTRICT_BOUNDS.app[1])}

${txt(VB_W - 20, SITE_NE[1] + 84, 'www/ + examples/ — THE SHOPFRONT', 'lblb', 'end')}
${txt(VB_W - 20, SITE_NE[1] + 97, `${DS.n} members · ${DS.f} files · ${fmt(DS.sl)} sloc`, 'lblf', 'end')}
${txt(VB_W - 20, SITE_NE[1] + 111, SHOPFRONT[0], 'lblf', 'end')}
${txt(VB_W - 20, SITE_NE[1] + 124, SHOPFRONT[1], 'lblf', 'end')}
${lead(VB_W - 20, SITE_NE[1] + 72, DISTRICT_BOUNDS.site[2], DISTRICT_BOUNDS.site[1])}

${txt(4 + DX, 614 + DY, 'tools/ — THE INSTRUMENT YARD', 'lblb')}
${txt(4 + DX, 627 + DY, `${DT.n} members · ${DT.f} files · ${fmt(DT.sl)} sloc`, 'lblf')}
${txt(4 + DX, 641 + DY, `${M.filter((r) => r[2] === 'tool' && S(r[7]) === MIN).length} of its masses sit on this drawing’s minimum footprint`, 'lblf')}
${leader(246 + DX, 599 + DY, 276 + DX, 569 + DY)}

<!-- callouts -->
${txt(60 + DX, 84, 'lit-ui-router — THE PACKAGE THIS SET IS ABOUT', 'lbla')}
${txt(60 + DX, 98, `${g(1).sf} authored files · ${fmt(g(1).sl)} sloc`, 'lblf')}
${txt(60 + DX, 112, `its annex — ${g(1).pf} files · ${fmt(g(1).pl)} sloc, ${ratio('packages/lit-ui-router')}× the source`, 'lblf')}
${txt(60 + DX, 126, 'the biggest thing this district ever built is a test', 'lblf')}
${lead(346 + DX, 92, g(1).x + 0.24 * g(1).s, g(1).y + g(1).s, 0.41 * g(1).h)}

${txt(-22 + DX, 526 + DY, `@tools/release — ${g(12).sf}f · ${fmt(g(12).sl)} sloc`, 'lblr')}
${txt(-22 + DX, 539 + DY, REL_TALLEST, 'lblf')}
${txt(-22 + DX, 553 + DY, 'and the only publish halt', 'lblf')}
${lead(136 + DX, 521 + DY, g(12).x + g(12).s, g(12).y + g(12).s / 2, (g(12).ha + g(12).h) / 2)}
</svg>`;

export const sheet7 = {
  num: 7, id: 'census', rev: 'W',
  title: 'THE MEASURED CITY',
  sub: `ALTITUDE 3½ — the same city as sheet 3, surveyed by mass · ${M.length} members in 4 districts, footprint ∝ √sloc, height ∝ authored files, spec mass drawn as an annex, gate severity in color · ${BASIS}`,
  scale: 'WHOLE WORKSPACE',
  form: 'MEASURED CITY',
  svg,
  schedules: SCHEDULES,
  caption: `All ${M.length} workspace members are massed by authored code (footprint ∝ √sloc, height ∝ files), with test suites drawn as annexes, gate severity in color, and workspace or turbo edges as roads. Published packages carry the repo’s heaviest test annexes, while mass and gate severity diverge—a ${HARNESS[7]}-line DOM harness can stop every pull request.`,
  notes: `
<p><strong>Method.</strong> Every count is imported at build time from <a href="${HOME.plate}"><code>www/atlas.lit-ui-router.dev/data/census-city.json</code></a>, written by <a href="${HOME.probe}"><code>census-city.mjs</code></a> at a named ref (${BASIS}); an unplaced or missing member stops the build. Authored source counts <code>.ts</code>, <code>.tsx</code>, <code>.js</code>, <code>.jsx</code>, and <code>.mjs</code> under each member's source directory, excluding <code>*.d.ts</code>, <code>*.test-d.ts</code>, fixtures, <code>dist/</code>, and <code>node_modules/</code>. <em>sloc</em> is <a href="${HOME.scc}"><code>scc</code></a>'s string-aware <code>Code</code> count, so template-literal interiors count as code rather than single lines. Unlike sheet 3, which omits tests, this census groups files matching <code>*.{spec,test,cy}.*</code> or living under <code>specs/</code>, <code>test/</code>, <code>tests/</code>, <code>__tests__/</code>, or <code>cypress/</code> into a second series drawn beside each member as its annex. Across ${M.length} members, the census totals ${TOT_SF} authored files and ${fmt(TOT_SL)} sloc of source plus ${TOT_PF} spec files and ${fmt(TOT_PL)} sloc of annex. The packages district's ${DP.n} buildings reconcile exactly with sheet 3's source slab (${DP.f} files, ${fmt(DP.sl)} lines) because both query one snapshot.</p>
<p><strong>Test mass concentrates in published packages.</strong> Every published building${SMALL_ANNEX.length ? ` except ${SMALL_ANNEX.map((p) => `<code>${p[1]}</code>`).join(' and ')}` : ''} carries an annex larger than itself: ${dirLink('packages/lit-ui-router', '<code>lit-ui-router</code>')} (${fmt(g(1).sl)} vs ${fmt(g(1).pl)}, ${ratio('packages/lit-ui-router')}×), ${dirLink('packages/ui-router-server', '<code>ui-router-server</code>')} (${fmt(g(2).sl)} vs ${fmt(g(2).pl)}, ${ratio('packages/ui-router-server')}×), ${dirLink('packages/lit-ui-router-mobx', '<code>lit-ui-router-mobx</code>')} (${fmt(g(3).sl)} vs ${fmt(g(3).pl)}, ${ratio('packages/lit-ui-router-mobx')}×), ${dirLink('packages/eslint-plugin-lit-ui-router', '<code>eslint-plugin-lit-ui-router</code>')} (${fmt(g(31).sl)} vs ${fmt(g(31).pl)}, ${ratio('packages/eslint-plugin-lit-ui-router')}×), ${dirLink('packages/lit-ui-router-effect', '<code>lit-ui-router-effect</code>')} (${fmt(g(37).sl)} vs ${fmt(g(37).pl)}, ${ratio('packages/lit-ui-router-effect')}×), ${dirLink('packages/lit-ui-router-ssr', '<code>lit-ui-router-ssr</code>')} (${fmt(g(38).sl)} vs ${fmt(g(38).pl)}, ${ratio('packages/lit-ui-router-ssr')}×), ${dirLink('packages/navigation-location-plugin', '<code>navigation-location-plugin</code>')} (${fmt(g(4).sl)} lines in ${g(4).sf} file${g(4).sf === 1 ? '' : 's'} under ${g(4).pf} spec files, ${ratio('packages/navigation-location-plugin')}×), ${oxford([41, 42, 43, 47, 62, 66].map((n) => `${dirLink(PLACED.find((p) => p[0] === n)[2], `<code>${g(n).name}</code>`)} (${fmt(g(n).sl)} vs ${fmt(g(n).pl)}, ${ratio(PLACED.find((p) => p[0] === n)[2])}×)`))}. ${SMALL_ANNEX.map((p) => (TYPES_ONLY.includes(p[2]) ? `${dirLink(p[2], `<code>${p[1]}</code>`)} ships types only: ${fmt(row(p[2]).srcSloc)} lines against a ${fmt(row(p[2]).specSloc)}-line fixture (${ratio(p[2])}×), because the census excludes its <code>*.test-d.ts</code> assertions` : `${dirLink(p[2], `<code>${p[1]}</code>`)} is the one runtime package whose annex is smaller than its source: ${fmt(row(p[2]).srcSloc)} authored lines against ${fmt(row(p[2]).specSloc)} of spec (${ratio(p[2])}×)`)).join('. ')}${SMALL_ANNEX.length ? '. ' : ''}${SMALL_PRIVATE.length ? `Among private packages, ${SMALL_PRIVATE.map((p) => `${dirLink(p[2], `<code>${p[1]}</code>`)} carries a smaller annex: ${fmt(row(p[2]).srcSloc)} lines against ${fmt(row(p[2]).specSloc)} of spec (${ratio(p[2])}×)`).join('; ')}. ` : ''}Test mass concentrates in <code>packages/*</code> at ratios no other district matches.</p>
<p><strong>Each published package opens into rooms.</strong> The ${PUBLISHED_PKGS} published packages stand in ${SLICE_SLUGS.length} slices of this city, one per family: ${SLICE_SLUGS.map((slug) => sliceAnchor(slug, undefined, slug)).join(', ')}. A slice opens its packages into a room per file, with the packages they build on and the tools their tasks run standing by; in the structure schedule a published member's name links to its slice.</p>
<p><strong>Every road traces a real dependency or task edge.</strong> Solid roads mark build dependencies backed by <a href="${HOME.turbo}">turbo</a>'s <code>^build</code>: <code>packages/*</code> into the sample apps, the apps into ${dirLink('www/lit-ui-router.dev', '<code>docs</code>')}, and ${dirLink('tools/oxc-emit', '<code>@tools/oxc-emit</code>')} into all ${PUBLISHED_PKGS} published packages${OXC_ALSO}. Dashed soft roads mark test edges: ${dirLink('tools/dts-backtest', '<code>@tools/dts-backtest</code>')} checks the runtime packages' emitted <code>.d.ts</code> against the TS 5.0 floor; ${dirLink('tools/lit-test-env', '<code>@tools/lit-test-env</code>')} and ${dirLink('tools/happy-dom', '<code>@tools/happy-dom</code>')} feed <code>lit-ui-router</code>'s annex as its test harness, one road for the ${HARNESSED.length} members of <code>packages/</code> that declare one or both; and ${dirLink('apps/sample-app-lit-e2e', '<code>sample-app-lit-e2e</code>')} depends on <code>docs</code> with <code>@www/lit-ui-router.dev#wrangler:dev</code> so <a href="${HOME.playwright}">Playwright</a> drives the built worker rather than a vite dev server; its <code>runtime</code> suite alone serves ${dirLink('apps/sample-app-lit-runtime', '<code>sample-app-lit-runtime</code>')}'s own build, which docs does not mount. The accent road leaves both the source block and its spec annex because <code>typecheck</code> includes <code>src/**</code> (only <code>typecheck:src</code> excludes specs), while <code>^build:types</code> carries declarations to downstream districts. One faint road represents ${SHARED_IMP.length} dependents of ${dirLink('tools/shared', '<code>@tools/shared</code>')} (${SHARED_TOOLS} of them instruments), whose <a href="${HOME.globs}"><code>src/globs.ts</code></a> (<a href="${HOME.pr655}">#655</a>) holds the custom-element glob shared by two lint lanes; drawing all ${SHARED_IMP.length} would obscure the yard.</p>
<p><strong>Gate severity rarely tracks size.</strong> Sheet 3's gate tiers apply here to whole members. ${dirLink('tools/release', '<code>@tools/release</code>')} is solid red because it hosts <code>published-diff</code>, the sole publish halt. Red hatch marks the 8 members that stop pull requests: Playwright <code>e2e</code>, <code>dts-backtest</code>, ${dirLink('tools/compat-guards', '<code>compat-guards</code>')}, <code>lit-test-env</code>, <code>happy-dom</code>, ${dirLink('tools/router-oracle', '<code>router-oracle</code>')}, ${dirLink('tools/lint-elements', '<code>lint-elements</code>')} (running at <code>--max-warnings 0</code>), and ${dirLink('tools/repo-checks', '<code>repo-checks</code>')} (${REPO_CHECKS.length} checks—${oxford(REPO_CHECKS)}—on the lint lane). Accent hatch marks ${dirLink('tools/workers-builds', '<code>@tools/workers-builds</code>')}, which gates only the docs deploy. Mass and severity align on <code>release</code> and diverge everywhere else: the ${g(26).sl}-line <code>@tools/happy-dom</code> harness sits on the minimum footprint yet can stop every pull request.</p>
<p><strong>${DP.sl > Math.max(DT.sl, DA.sl) ? 'The product is the heaviest district.' : 'The heaviest district sits outside the product.'}</strong> The product spans ${DP.n} buildings (${fmt(DP.sl)} lines) against ${fmt(DT.sl)} in the instrument yard and ${fmt(DA.sl)} in the proving ground. The broadest source block is ${dirLink(TOP_DIR, `<code>${TOP[1]}</code>`)} at ${fmt(TOP[7])} lines${TOP[0] === 11 ? ' of StackBlitz copies' : ''}, ${SRC_RANK[1][0] === 5 ? `followed by ${dirLink('apps/sample-app-shared', '<code>sample-app-shared</code>')} (unshipped and ungated) at ${fmt(g(5).sl)}` : `followed by <code>${SRC_RANK[1][1]}</code>${SRC_RANK[1][0] === 11 ? '\'s StackBlitz copies' : ''} at ${fmt(SRC_RANK[1][7])}, with ${dirLink('apps/sample-app-shared', '<code>sample-app-shared</code>')} (unshipped and ungated) ${SAS_RANK} at ${fmt(g(5).sl)}`}; ${OVER_TOP.length === 1 ? `only <code>${OVER_TOP[0]}</code>'s spec annex has a wider footprint than <code>${TOP[1]}</code>` : `${OVER_TOP.length} spec annexes have wider footprints than <code>${TOP[1]}</code>`}. ${dirLink('tools/wintercg-globals', '<code>@tools/wintercg-globals</code>')} lies flat on the floor with zero mass: it holds ambient types only, and the census keeps empty members visible.</p>`,
  key: [
    keyRow('<rect x="6" y="3" width="36" height="12" class="sk fp"/>', 'a member, massed — footprint ∝ √sloc, height ∝ files'),
    keyRow('<rect x="8" y="3" width="18" height="12" class="sks fp2"/><rect x="8" y="3" width="18" height="12" fill="url(#s7-hd)"/>', 'its spec annex — the test mass, same rule'),
    keyRow('<rect x="6" y="3" width="36" height="12" class="fr"/><rect x="6" y="3" width="36" height="12" class="skr fnone"/>', 'halts a publish (@tools/release)'),
    keyRow('<rect x="6" y="3" width="36" height="12" class="fp"/><rect x="6" y="3" width="36" height="12" fill="url(#s7-hr)"/><rect x="6" y="3" width="36" height="12" class="skr fnone"/>', 'stops the PR line'),
    keyRow('<rect x="6" y="3" width="36" height="12" class="fp"/><rect x="6" y="3" width="36" height="12" fill="url(#s7-ha)"/><rect x="6" y="3" width="36" height="12" class="ska fnone"/>', 'gates a later stage (the docs deploy)'),
    keyRow('<rect x="6" y="3" width="36" height="12" class="skf fp2"/>', 'never gates — reporters, libraries, the material'),
    keyRow('<line x1="2" y1="9" x2="44" y2="9" class="sk2"/>', 'builds into — a workspace dep feeding a build'),
    keyRow('<line x1="2" y1="9" x2="44" y2="9" class="sks" stroke-dasharray="5 4"/>', 'tests exercise — harness in, backtest out'),
    keyRow('<line x1="2" y1="9" x2="44" y2="9" class="ska" stroke-dasharray="7 4"/>', 'typecheck reads — from src AND annex'),
    keyRow('<line x1="2" y1="9" x2="44" y2="9" class="sks" stroke-dasharray="1 4"/>', 'library under the instruments'),
    keyRow('<rect x="4" y="2" width="26" height="13" class="skf fnone" stroke-dasharray="4 3"/>', 'district (workspace glob)'),
  ].join('\n'),
};
