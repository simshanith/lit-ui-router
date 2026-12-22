import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { txt, box, arrow, keyRow, schedule } from './helpers.mjs';

const P = 's3a';

// ---- census: IMPORTED (INITIATIVES.md I5) ---------------------------------------
// census-handoff.mjs is a T1 tree probe: workflows / mise tasks / turbo
// definitions counted from the archive.  The turbo GRAPH is
// census-plate.json's ci + ci:main dry-runs.  Nothing
// numeric is hand-pasted here; the prose is editorial, and the task-name lists are
// held to the plate's own.  This plate promotes the sheet-3 "two task managers"
// inset to a full sheet; the inset stays.
const HANDOFF = JSON.parse(readFileSync(new URL('../data/census-handoff.json', import.meta.url), 'utf8'));
const PLATE = JSON.parse(readFileSync(new URL('../data/census-plate.json', import.meta.url), 'utf8'));

const W = HANDOFF.workflows;
const M = HANDOFF.mise;
const T = HANDOFF.turbo;
const H = (file) => {
  const r = HANDOFF.miseHomes.find((h) => h.home === file);
  if (!r) throw new Error(`plate 3A: mise home ${file} is missing from www/atlas.lit-ui-router.dev/data/census-handoff.json`);
  return r;
};
const pipe = (n) => {
  const p = PLATE.pipelines[n];
  if (!p) throw new Error(`plate 3A: pipeline ${n} is missing from www/atlas.lit-ui-router.dev/data/census-plate.json`);
  return p;
};
const CI = pipe('ci');
const MAIN = pipe('ci:main');
const PHANTOM = CI.nodes - CI.real;
// the homes the notes name: the files the census cites, the linters mise pins, the deploy's host and its corepack
const BLOB = 'https://github.com/simshanith/lit-ui-router/blob/main';
const HOME = {
  miseConfig: 'https://github.com/simshanith/lit-ui-router/tree/main/.config/mise',
  turboJson: `${BLOB}/turbo.json`,
  releaseTurbo: `${BLOB}/tools/release/turbo.json`,
  taplo: 'https://taplo.tamasfe.dev/',
  rumdl: 'https://github.com/rvben/rumdl',
  shellcheck: 'https://www.shellcheck.net/',
  actionlint: 'https://github.com/rhysd/actionlint',
  zizmor: 'https://docs.zizmor.sh/',
  deflake: `${BLOB}/.github/workflows/deflake-e2e.yml`,
  workersBuilds: 'https://developers.cloudflare.com/workers/ci-cd/builds/',
  corepack: 'https://github.com/nodejs/corepack#readme',
  cloudflareBuild: `${BLOB}/tools/workers-builds/cloudflare-build.ts`,
  buildAndTest: `${BLOB}/tools/build_and_test/mise.toml`,
  configToml: `${BLOB}/.config/mise/config.toml`,
};
const PHANTOM_PCT = ((PHANTOM / CI.nodes) * 100).toFixed(1);
const fmt = (n) => n.toLocaleString('en-US');
const sentence = (xs) => `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}`;
const TURBO_V = PLATE.wasAssociatedWith.find((t) => t.startsWith('turbo'));
const BASIS = `counted at ${HANDOFF.ref} @ ${HANDOFF.sha} (${HANDOFF.generatedAtTime.slice(0, 10)})`;
// The ★ / ↩ partition, read off the task bodies and the package scripts: the mise
// tasks that shell turbo, and the ones turbo re-enters. The loop is a DAG only while the two are disjoint.
const STAR = new Set(HANDOFF.miseHomes.flatMap((h) => h.shellsTurbo.map((t) => t.name)));
const BACK = new Set(HANDOFF.reentry.map((e) => e.task));
const SHELLS = STAR.size, REENTERS = BACK.size;
if ([...STAR].some((t) => BACK.has(t))) throw new Error('plate 3A: a mise task both shells turbo and is re-entered by it, so the loop is no DAG');
const ROOT_PORTS = HANDOFF.reentry.filter((e) => e.file === 'package.json');
const MEMBER_PORTS = HANDOFF.reentry.filter((e) => e.file !== 'package.json');
if (MEMBER_PORTS.length !== 1 || MEMBER_PORTS[0].task !== 'check_release_closure') throw new Error(`plate 3A: the seventh port is release's closure check alone, and the plate carries [${MEMBER_PORTS.map((e) => e.task)}]`);
// a task is lettered with its own mark, so a marked row is never typed
const mark = (t) => `${STAR.has(t) ? '★ ' : BACK.has(t) ? '↩ ' : ''}${t}`;
const CI_LANES = HANDOFF.turboRows.find((t) => t.root).ciLanes;
// one fewer hop than the texts the probe finds: turbo's task and the root script it runs are one hop, and the pin is the binary's
const CHAIN_HOPS = HANDOFF.chain.length - 1;
const GRAPH_BASIS = `surveyed at ${PLATE.ref} @ ${PLATE.sha} (${PLATE.generatedAtTime.slice(0, 10)}) · ${TURBO_V}`;

// The plate is FLAT on purpose, like the inset it grows from: a task manager is
// not a place.  Three machines on one datum, the seams drawn as gaskets, one service
// door.  The drawing keeps the argument; the schedules under it take the roll call.

// ---- small builders -------------------------------------------------------------
const clines = (x, y, rows, lh = 13) =>
  rows.map(([s, cls], i) => txt(x, y + i * lh, s, cls, 'middle')).join('\n');

// ---- the spine ---------------------------------------------------------------------
const TOP = 120, BOT = 380, DATUM = 250;  // the machines' roof and floor, and the one datum both trunks run on
const GX = 40, GW = 210;                  // GITHUB ACTIONS
const MX = 400, MW = 340;                 // MISE
const SHX = 890, SHW = 470;               // phantom shroud (20 of wall each side)
const CX = 910, CW = 430, CPAD = 14;      // turbo core
const CL = CX + CPAD, CR = CX + CW - CPAD;
const SEAM_A = 325, SEAM_B = 815;         // corridor centre lines
const DUCT_Y = BOT + 43;

// A coupling gasket: two bolted plates across a trunk.
function gasket(x, y, h, { hatch = null } = {}) {
  const plates = `${box(x, y, 5, h, 'sk fp2')}${box(x + 15, y, 5, h, 'sk fp2')}`;
  const band = hatch ? `<rect x="${x + 5}" y="${y + 4}" width="10" height="${h - 8}" fill="url(#${P}-${hatch})"/>` : '';
  const bolts = [[x + 2.5, y - 5], [x + 17.5, y - 5], [x + 2.5, y + h + 5], [x + 17.5, y + h + 5]]
    .map(([bx, by]) => `<circle cx="${bx}" cy="${by}" r="2.4" class="skf fnone"/>`).join('');
  return plates + band + bolts;
}

// ---- the roll call, read from the plate ---------------------------------------------
const CHAIN_WF = 'build-test-run', DOOR_WF = 'deflake-e2e', NO_SETUP_WF = 'build-test-branch';
const WF = HANDOFF.workflowRows.filter((w) => w.callSites)
  .sort((a, b) => b.callSites - a.callSites || (a.name < b.name ? -1 : 1));
const NO_MISE = HANDOFF.workflowRows.filter((w) => !w.callSites).sort((a, b) => (a.name < b.name ? -1 : 1));
if (WF.length !== W.calling || WF.length + NO_MISE.length !== W.files) throw new Error('plate 3A: the workflow rows disagree with the plate\'s workflow tallies');
if (WF.reduce((n, w) => n + w.callSites, 0) !== W.callSites) throw new Error('plate 3A: the workflow rows\' call sites do not add to the plate\'s');
const WF_NOTE = {
  [CHAIN_WF]: '① heads the deepest chain',
  [DOOR_WF]: 'service doors 1 and 2 leave here',
  [NO_SETUP_WF]: 'branch_ci_gate needs no setup — node builtins',
};
for (const name of Object.keys(WF_NOTE)) if (!WF.some((w) => w.name === name)) throw new Error(`plate 3A: ${name} is noted and no longer calls mise`);
if (WF[0].name !== CHAIN_WF) throw new Error(`plate 3A: the chain's head is drawn as the busiest caller, and ${WF[0].name} leads`);

// a task's marks beside its name: its hop on the chain, and what the drawing's signs say of it
const HOP = { ci_graph: '②', pause_commands: '③', lint_toml: '⑤', taplo: '⑥' };
const ASIDE = {
  published_diff: 'runs turbo ×2',
  format_toml: 'writer',
  lint_workflows: '⌂ depends ×4',
  check_workers_builds: '§ the one mise → pnpm → turbo loop, manual',
};
const ALL_TASKS = new Set(HANDOFF.miseHomes.flatMap((h) => h.names));
for (const t of [...Object.keys(HOP), ...Object.keys(ASIDE), ...STAR, ...BACK]) if (!ALL_TASKS.has(t)) throw new Error(`plate 3A: ${t} is marked and no mise home carries it`);
if (H('tools/release/mise.toml').shellsTurbo.find((t) => t.name === 'published_diff')?.invocations !== 2) throw new Error('plate 3A: published_diff no longer runs turbo twice');
if (HANDOFF.miseHomes.length !== M.homes || HANDOFF.miseHomes.some((h) => h.names.length !== h.count) || ALL_TASKS.size !== M.tasks) throw new Error('plate 3A: the mise homes\' names disagree with the plate\'s task tallies');
const taskCell = (t) => `${HOP[t] ? `${HOP[t]} ` : ''}${mark(t)}${ASIDE[t] ? ` (${ASIDE[t]})` : ''}`;
const HOME_WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
if (!HOME_WORD[M.homes]) throw new Error(`plate 3A: no number word for ${M.homes} mise homes`);
// the pin the chain ends on, read off the probe's last text
const TAPLO_V = HANDOFF.chain.at(-1).text.match(/taplo" = "([^"]+)"/)?.[1];
if (!TAPLO_V) throw new Error('plate 3A: the chain no longer ends on the taplo pin');

// the ports: every script whose command is mise run, and which of them stand in ci
const CI_ROOT_PORTS = ROOT_PORTS.filter((e) => e.script !== 'format:toml');
if (CI_ROOT_PORTS.length !== ROOT_PORTS.length - 1) throw new Error('plate 3A: format:toml, the one writer among the root ports, is gone from the plate');
if (!CI_ROOT_PORTS.some((e) => e.script === 'lint:toml')) throw new Error('plate 3A: //#lint:toml, the chain\'s fourth hop, is no root port');
const CI_PORTS = CI_ROOT_PORTS.length + MEMBER_PORTS.length;
if (CHAIN_HOPS !== 7) throw new Error(`plate 3A: seven hops are lettered, and the probe stands ${CHAIN_HOPS}`);

// ---- GITHUB ACTIONS ---------------------------------------------------------------
const D1_Y = 313;
const wfBox = (y, name, accent) => {
  const w = WF.find((r) => r.name === name);
  return `${box(GX + 12, y, GW - 24, 26, accent ? 'ska fp' : 'sk fp')}
${txt(GX + 20, y + 17, name, 'lbls')}
${txt(GX + GW - 20, y + 17, `·${w.callSites}`, 'lblf', 'end')}`;
};
const ghPanel = `${box(GX, TOP, GW, BOT - TOP, 'sk2 fp')}
${txt(GX + 12, TOP + 22, 'GITHUB ACTIONS', 'lblb')}
${txt(GX + 12, TOP + 36, `${W.files} workflows · ${W.calling} call mise`, 'lblf')}
${wfBox(DATUM - 13, CHAIN_WF, true)}
${wfBox(D1_Y - 13, DOOR_WF, false)}
${txt(GX + 12, 354, `+ ${W.calling - 2} more call mise · ${NO_MISE.length} do not`, 'lblf')}`;

// ---- SEAM A — workflow → mise ---------------------------------------------------
const seamA = `${arrow(P, `M${GX + GW},${DATUM} L${MX - 8},${DATUM}`, 'ai', 'sk2')}
<path d="M${GX + GW},${DATUM + 6} L${MX - 8},${DATUM + 6}" class="ska" stroke-dasharray="3 3" fill="none"/>
${txt(GX + GW + 8, DATUM - 7, '①', 'lbla')}
${gasket(SEAM_A - 10, DATUM - 45, 90)}
${clines(SEAM_A, 330, [
  ['SEAM A', 'lbla'], ['WORKFLOW → MISE', 'lbls'],
  [`${W.callSites} call sites`, 'lblf'], [`${W.targets} distinct targets`, 'lblf'],
])}`;

// ---- MISE ------------------------------------------------------------------------
const RET_X = MX + 12 + 75;
const mise = `${box(MX, TOP, MW, BOT - TOP, 'sk2 fp')}
${txt(MX + 12, TOP + 22, 'MISE — THE NODE-FREE UMBRELLA', 'lblb')}
${txt(MX + 12, TOP + 36, `${M.tasks} tasks · ${M.homes} homes · ${M.withDepends} use depends`, 'lblf')}
${box(MX + 12, 172, MW - 24, 26, 'sk fp2')}
${txt(MX + MW / 2, 189, 'TOOL BELT — aqua pins · ⑦ taplo', 'lbls', 'middle')}
${box(MX + MW - 12 - 176, DATUM - 24, 176, 48, 'ska fp')}
${txt(MX + MW - 180, DATUM - 6, `★ SHELLS TURBO — ${SHELLS}`, 'lbla')}
${txt(MX + MW - 180, DATUM + 12, '② ci_graph heads the chain', 'lblf')}
${box(MX + 12, 316, 150, 48, 'sk fp')}
${txt(MX + 20, 334, `↩ TURBO RE-ENTERS — ${REENTERS}`, 'lbls')}
${txt(MX + 20, 352, '⑤ lint_toml', 'lblf')}
${box(MX + MW - 12 - 150, 316, 150, 48, 'ska fp')}
${txt(MX + MW - 154, 334, '⌂ lint_workflows', 'lbls')}
${txt(MX + MW - 154, 352, 'depends ×4', 'lblf')}`;

// ---- SEAM B — mise → turbo ------------------------------------------------------
const seamB = `${arrow(P, `M${MX + MW},${DATUM} L${SHX - 8},${DATUM}`, 'ai', 'sk2')}
<path d="M${MX + MW},${DATUM + 6} L${SHX - 8},${DATUM + 6}" class="ska" stroke-dasharray="3 3" fill="none"/>
${gasket(SEAM_B - 10, DATUM - 23, 46)}
${clines(SEAM_B, 150, [
  ['SEAM B', 'lbla'], ['MISE → TURBO', 'lbls'],
  [`${SHELLS} tasks`, 'lblf'], [`${M.turboInvocations} invocations`, 'lblf'],
])}`;

// ---- TURBO: phantom shroud wall + real core ---------------------------------------
const wall = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${P}-hd)" opacity="0.45"/>`;
const PORT_W = 186, DUCT_X = CR - PORT_W / 2;  // door 1 enters and the duct leaves on one axis
const TWIN_Y = 296;
const turbo = `<rect x="${SHX}" y="${TOP}" width="${SHW}" height="${BOT - TOP}" class="sks fnone" stroke-dasharray="7 5"/>
${wall(SHX + 1, TOP + 1, SHW - 2, 19)}${wall(SHX + 1, BOT - 19, SHW - 2, 18)}${wall(SHX + 1, TOP + 20, 19, BOT - TOP - 39)}${wall(SHX + SHW - 20, TOP + 20, 19, BOT - TOP - 39)}
${box(CX, TOP + 20, CW, BOT - TOP - 40, 'sk2 fp')}
${txt(CL, TOP + 42, 'TURBO — THE CACHED FAN-OUT', 'lblb')}
${txt(CL, TOP + 56, `ci graph: ${CI.nodes} nodes · ${CI.real} real · ${T.definitions} definitions in ${T.files} files`, 'lblf')}
${txt(CL, TOP + 82, `PHANTOM SHROUD — ${PHANTOM} of ${CI.nodes} nodes run nothing (${PHANTOM_PCT}%)`, 'lbls')}
<line x1="${CX + 10}" y1="${TOP + 87}" x2="${CX - 6}" y2="${TOP + 87}" class="skf"/>
${box(CL, DATUM - 13, 196, 26, 'sk fp2')}${txt(CL + 98, DATUM + 4, `ci → ci:pull_request · ${CI_LANES.length} lanes`, 'lbls', 'middle')}
${box(CL, TWIN_Y, 200, 26, 'ska fp')}${txt(CL + 100, TWIN_Y + 17, '//#lint:workflows — umbrella ×4', 'lbls', 'middle')}
${box(CR - PORT_W, 284, PORT_W, 62, 'sk fp2')}
${txt(CR - PORT_W + 8, 302, `RE-ENTRANT PORTS — ${CI_PORTS}`, 'lbls')}
${txt(CR - PORT_W + 8, 320, '④ //#lint:toml', 'lblf')}
${txt(CR - PORT_W + 8, 333, `${CI_ROOT_PORTS.length} root, ${MEMBER_PORTS.length} member`, 'lblf')}`;

// ---- SEAM C — the return duct + the cache gasket (the star finding) -------------
const duct = `${arrow(P, `M${DUCT_X},346 L${DUCT_X},${DUCT_Y} L${RET_X},${DUCT_Y} L${RET_X},${BOT + 6}`, 'ai', 'sk2')}
<path d="M${DUCT_X - 6},352 L${DUCT_X - 6},${DUCT_Y - 6} L${RET_X + 6},${DUCT_Y - 6} L${RET_X + 6},${BOT + 6}" class="ska" stroke-dasharray="3 3" fill="none"/>
${gasket(SEAM_B - 10, DUCT_Y - 20, 40, { hatch: 'ha' })}
${txt(SEAM_B + 28, DUCT_Y + 26, 'THE CACHE GASKET — TURBO CACHES MISE', 'lbla')}
${txt(SEAM_B + 28, DUCT_Y + 39, 'each port hashes mise.lock beside its command\'s file', 'lblf')}
<line x1="${SEAM_B + 24}" y1="${DUCT_Y + 19}" x2="${SEAM_B + 13}" y2="${DUCT_Y + 10}" class="skf"/>`;

// ---- twins link -------------------------------------------------------------------
const twins = `${arrow(P, `M${CL},${TWIN_Y + 13} L${SEAM_B},${TWIN_Y + 13} L${SEAM_B},340 L${MX + MW + 6},340`, 'aa', 'ska', '5 4')}
${clines(SEAM_B, 358, [['HAND-SYNCED TWINS', 'lbls'], ['same 4 legs', 'lblf']], 12.5)}`;

// ---- door 1 route (bare turbo over the umbrella) --------------------------------
const D1_X = GX + GW + 28;
const door1 = `${box(GX + GW - 8, D1_Y - 7, 8, 14, 'skr fp')}<rect x="${GX + GW - 8}" y="${D1_Y - 7}" width="8" height="14" fill="url(#${P}-hr)"/>
${arrow(P, `M${GX + GW},${D1_Y} L${D1_X},${D1_Y} L${D1_X},102 L${DUCT_X},102 L${DUCT_X},${TOP - 2}`, 'ar', 'skr', '6 4')}
${txt((D1_X + DUCT_X) / 2, 94, 'DOOR 1 — deflake-e2e.yml runs bare turbo: over the umbrella, straight into turbo', 'lblr', 'middle')}`;

// ---- the argument's two closing lines -------------------------------------------------
const closing = `${txt(40, DUCT_Y + 29, 'why it never recurses: the ★ set and the ↩ set are disjoint — mise→turbo→mise is a DAG in a loop costume', 'lbls')}
${txt(40, DUCT_Y + 47, 'SERVICE DOORS — 3 bypasses, door 1 drawn', 'lblr')}`;

// ---- schedules: the roll call ------------------------------------------------------
const SEAMS = schedule('SEAM SCHEDULE — every crossing between the machines · what crosses · what the boundary buys · cite',
  ['seam', 'crossing', 'count', 'what crosses', 'what the boundary buys', 'cite'],
  [
    ['A', 'workflow → mise', `${W.callSites} call sites · ${W.targets} targets · ${W.calling} workflow files`, 'args as env, never argv: step env satisfies the $usage_* flags, and no ${{ }} stands in a run line', 'pinned tools + node-free bootstrap', '—'],
    ['B', 'mise → turbo', `${SHELLS} tasks · ${M.turboInvocations} invocations`, 'TURBO_* credentials as ambient env, never as flags', 'remote cache + --summarize', 'config.toml · tasks/turbo_backfill · tools/release/mise.toml'],
    ['C', 'turbo → mise', `${ROOT_PORTS.length} root scripts + ${MEMBER_PORTS.length} member script (${CI_PORTS} in ci)`, 'script body `mise run …`', 'TURBO CACHES MISE — inputs hash mise.lock and the task definitions', 'turbo.json · tools/release/turbo.json'],
    ['D', 'mise → pnpm → turbo', '1 (check_workers_builds, manual)', '—', 'only env passthrough + addressing — the turbo leg is cache:false', 'tasks/check_workers_builds'],
    ['D2', 'mise → mise', `${M.dependsEdges} depends edges from ${M.withDepends} tasks + ${M.delegations} run-line delegations`, '—', '—', 'eg. turbo_login → mise run read_secret · tasks/turbo_login'],
    ['E', 'bypasses', '3, all deliberate', '—', '—', 'deflake-e2e.yml (bare turbo, then pnpm outside turbo) · cloudflare-build.ts (npm -g pnpm + npx turbo, no mise — production)'],
  ],
  `TOTALS — ${M.tasks} mise tasks · ${M.withUsage} with $usage_* specs · ${T.definitions} turbo definitions · ci ${CI.nodes} nodes / ${CI.real} real · ${BASIS} · graph via ${TURBO_V}`);
const WORKFLOWS = schedule('WORKFLOWS — every workflow file and its mise call sites',
  ['#', 'workflow', 'call sites', 'note'],
  [...WF, ...NO_MISE].map((w, i) => [i + 1, w.file, w.callSites || '—', WF_NOTE[w.name] ?? (w.callSites ? '' : 'no mise')]),
  `TOTAL — ${W.files} workflows · ${W.calling} call mise · ${W.callSites} call sites · ${W.targets} distinct targets`);
const TASKS = schedule('MISE TASKS BY HOME — ★ shells turbo · ↩ turbo re-enters · circled digits are hops of the deepest chain',
  ['#', 'home', 'tasks', 'names'],
  HANDOFF.miseHomes.map((h, i) => [i + 1, h.label, h.count, h.names.map(taskCell).join(' · ')]),
  `TOTAL — ${M.tasks} tasks in ${M.homes} homes · ${M.withDepends} use depends · ${M.withUsage} with $usage_* specs · ★ ${SHELLS} · ↩ ${REENTERS} · tool belt: aqua pins with mise.lock checksums — ⑦ taplo ${TAPLO_V}, rumdl, shellcheck, actionlint, zizmor, and pnpm (bootstrap); node installs none of them`);
const CHAIN = schedule(`THE DEEPEST CHAIN — ${CHAIN_HOPS} hops · runs on every PR, ×4 tool lanes`,
  ['hop', 'where', 'what runs'],
  [
    ['①', 'build-test-run.yml', '`mise run ci_graph` (env: TURBO_FORCE · TURBO_TOKEN/API/TEAM)'],
    ['②', 'mise ci_graph', '`mise run pause_commands -- turbo run ci …` (config.toml)'],
    ['③', 'file task pause_commands', 'holds GitHub\'s workflow commands, then runs `turbo run ci`'],
    ['④', 'turbo //#lint:toml', 'executes the root script `mise run lint_toml` (package.json)'],
    ['⑤', 'mise lint_toml', '`mise run taplo lint` (config.toml)'],
    ['⑥', 'file task taplo', 'exec taplo over `git ls-files -- *.toml`'],
    ['⑦', `taplo ${TAPLO_V}`, 'pinned in config.toml · terminal: a binary, not a task'],
  ],
  'why it never recurses: the ★ set and the ↩ set are disjoint — mise → turbo → mise is a DAG in a loop costume');
const PORTS = schedule('RE-ENTRANT PORTS — every script whose command is `mise run …`',
  ['#', 'turbo task', 'script file', 'mise task', 'in ci'],
  HANDOFF.reentry.map((e, i) => [i + 1, `${e.script === 'lint:toml' ? '④ ' : ''}${e.file === 'package.json' ? '//' : 'release'}#${e.script}`, e.file, `↩ ${e.task}`, CI_ROOT_PORTS.includes(e) || MEMBER_PORTS.includes(e) ? 'yes' : 'no — the writer']),
  `TOTAL — ${ROOT_PORTS.length} root scripts + ${MEMBER_PORTS.length} member script · ${CI_PORTS} in ci, their results cached in turbo and keyed on files mise owns · each root ci port hashes mise.lock beside the task file or config.toml that holds its command; the member port hashes config.toml`);
const LANES = schedule(`THE ${CI_LANES.length} LANES UNDER ci:pull_request — ci → ci:pull_request`,
  ['#', 'lane'],
  CI_LANES.map((l, i) => [i + 1, l.replace('@tools/', '')]),
  `ci graph: ${CI.nodes} nodes · ${CI.real} real · ${fmt(CI.edges)} edges · ${CI.realEdges} real→real · ${T.files} turbo.json files · ${T.definitions} task definitions (${T.rootDefinitions} root + ${T.memberDefinitions} member) · ci:main = ci:pull_request + ${MAIN.nodes - CI.nodes} nodes, ${MAIN.real - CI.real} real (${MAIN.nodes} nodes · ${MAIN.real} real) · ${T.cacheFalse} cache:false tasks repo-wide, ${CI.cacheFalse.length === 0 ? 'ZERO' : CI.cacheFalse.length} reachable from ci · counted from bare \`turbo run ci --dry=json\` · ${PLATE.generatedAtTime.slice(0, 10)}`);
const DOORS = schedule('SERVICE DOORS — 3 bypasses, all deliberate',
  ['door', 'where', 'what it does', 'what it gives up'],
  [
    [1, 'deflake-e2e.yml', 'bare `turbo run build --filter=…`: over the umbrella, straight into turbo', 'the mise task wrappers; PATH is still mise\'s'],
    [2, 'deflake-e2e.yml', 'the deflake runs go through pnpm, outside turbo', 'turbo\'s cache: a cached test task would replay attempt 1\'s logs'],
    [3, 'cloudflare-build.ts', 'the production docs deploy path: `npm -g pnpm@<pin>` replaces corepack, then `npx turbo @www/lit-ui-router.dev#build`', 'mise altogether'],
  ],
  'door 1 is the one drawn');
const VH = DUCT_Y + 62;

// ---- assemble -------------------------------------------------------------------
const svg = `<svg viewBox="0 0 1400 ${VH}" role="img" aria-label="Flat coupling schematic of the task managers in the lit-ui-router monorepo, promoted from the inset on sheet 3: three machines on one line, read left to right. On the left, a GitHub Actions panel counts ${W.files} workflows, ${W.calling} calling mise, and names two: build-test-run, the head of the deepest chain, and deflake-e2e. A trunk crosses a bolted gasket, seam A, with ${W.callSites} call sites and ${W.targets} distinct targets, into mise, the node-free umbrella of ${M.tasks} tasks in ${HOME_WORD[M.homes]} homes under a tool belt of aqua-pinned binaries. Inside mise stand three boxes: the ${SHELLS} starred tasks that shell turbo, the ${REENTERS} tasks turbo re-enters, and lint_workflows. A second gasket, seam B, with ${SHELLS} tasks and ${M.turboInvocations} invocations, crosses into turbo, drawn as a real core of ${CI.real} tasks inside a hatched phantom shroud for the ${PHANTOM} nodes that run nothing (inventoried on sheet 12). From the core's ${CI_PORTS} re-entrant ports a duct returns under the machines into mise through the cache gasket: turbo caches mise, because each port hashes the mise lockfile beside its command's file. A dashed accent link ties turbo's lint:workflows umbrella to mise's lint_workflows, the hand-synced twins. Circled digits and an accent thread mark hops of the deepest chain, ${CHAIN_HOPS} from workflow YAML to the pinned taplo binary. One red dashed service door leaves deflake-e2e and arcs over the umbrella straight into turbo. Seven schedules below the drawing carry the roll call: the seams, every workflow, every mise task by home, the chain, the ports, the ${CI_LANES.length} ci lanes, and the 3 service doors.">
${defs(P)}

${txt(1360, 34, 'READ LEFT TO RIGHT — every PR enters at a workflow, crosses two gaskets, and returns through the cache gasket', 'lbls', 'end')}

${door1}
${ghPanel}
${seamA}
${mise}
${seamB}
${turbo}
${duct}
${twins}
${closing}
</svg>`;

// the cover index's fit verdict, told from the plate's own tallies
export const SHEET3A_VERDICT = `turbo caches mise, and the loop is a DAG in disguise: the ${SHELLS} mise tasks that shell turbo and the ${REENTERS} turbo re-enters are disjoint (${T.definitions} turbo definitions across ${T.files} files)`;

export const sheet3a = {
  num: '3A', id: 'handoff', rev: 'J',
  title: 'THE HANDOFF WORKS',
  sub: `ALTITUDE 3 · ALTERNATE PLATE — sheet 3's task-manager inset at full size · ${W.calling} of ${W.files} workflows · ${M.tasks} mise tasks in ${M.homes} homes · turbo ci ${CI.nodes} nodes (${CI.real} real) · 4 seam types · 3 service doors · ${BASIS} (census-handoff.json + census-plate.json)`,
  scale: 'TWO TASK MANAGERS',
  form: 'COUPLING SCHEMATIC',
  svg,
  schedules: [SEAMS, WORKFLOWS, TASKS, CHAIN, PORTS, LANES, DOORS],
  caption: `Turbo caches mise, and the apparent workflow → mise → turbo → mise loop is a DAG: the ${SHELLS} mise tasks that shell turbo and the ${REENTERS} tasks turbo re-enters are disjoint. ${HOME_WORD[CI_ROOT_PORTS.length][0].toUpperCase()}${HOME_WORD[CI_ROOT_PORTS.length].slice(1)} root re-entrant ports hash mise.lock through a cache gasket, so a pinned-tool bump reruns the checks it could change. The drawing keeps the three machines, their seams, and one service door; the schedules under it list every workflow, task, port, lane, and bypass.`,
  notes: `
<p><strong>How the handoff is counted.</strong> Every count on this plate is imported: <code>www/atlas.lit-ui-router.dev/data/census-handoff.json</code> supplies the workflow, mise, and turbo-definition counts, and <code>census-plate.json</code> supplies the graph. Both probes read a materialized archive of the ref—the ${W.files} workflow files, the ${T.files} <code>turbo.json</code> files, <a href="${HOME.miseConfig}"><code>.config/mise/**</code></a>, and the member <code>mise.toml</code> files—with graph counts taken from bare <code>turbo run ci --dry=json</code> on an installed archive. The ★ and ↩ sets are read off the task bodies and the package scripts; prose is editorial. The drawing names only what its lines point at, and the schedules under it carry the roll call: the seams, every workflow, every mise task by home, the deepest chain, the ports, the ci lanes, and the service doors. Basis: ${BASIS}; graph ${GRAPH_BASIS}.</p>
<p><strong>Turbo caches mise.</strong> ${HOME_WORD[CI_ROOT_PORTS.length][0].toUpperCase()}${HOME_WORD[CI_ROOT_PORTS.length].slice(1)} root <code>//#</code> scripts in the <code>ci</code> graph run <code>mise run …</code> as their command, and their turbo <code>inputs</code> (<a href="${HOME.turboJson}">turbo.json</a>) hash <code>.config/mise/mise.lock</code> beside the task file or <code>config.toml</code> that holds the command; a seventh port, <code>@tools/release#check:release-closure</code>, re-enters from a member script and hashes <code>config.toml</code> (<a href="${HOME.releaseTurbo}">tools/release/turbo.json</a>). Mise owns the pinned non-node binaries (<a href="${HOME.taplo}">taplo</a>, <a href="${HOME.rumdl}">rumdl</a>, <a href="${HOME.shellcheck}">shellcheck</a>, <a href="${HOME.actionlint}">actionlint</a>, and <a href="${HOME.zizmor}">zizmor</a>), turbo owns the cache, and the gasket hashes one against the other so a pin bump reruns every lane that reads the lockfile and nothing else.</p>
<p><strong>The loop is a DAG because the task sets never overlap.</strong> Although the workflow → mise → turbo → mise circuit appears re-entrant, the ${M.tasks} mise tasks partition cleanly. The ${SHELLS} tasks that shell turbo (★—${sentence([...STAR].map((t) => `<code>${t}</code>`))}) are called only from workflows, humans, and other mise tasks, while the ${REENTERS} tasks turbo re-enters (↩—the lint and format tasks plus <code>check_release_closure</code>) only exec pinned binaries, file tasks, or a manifest reader. No edge leads from the second set back to the first. The deepest chain runs ${CHAIN_HOPS} hops on every PR across 4 tool lanes in parallel: workflow YAML → <code>mise run ci_graph</code> → the <code>pause_commands</code> file task → turbo's <code>//#lint:toml</code> → <code>mise run lint_toml</code> → the <code>taplo</code> file task → the pinned binary.</p>
<p><strong>Three service doors bypass the machines on purpose.</strong> Each bypass gives up one guarantee, and door 1 is the one drawn: (1) <a href="${HOME.deflake}">deflake-e2e.yml</a> runs bare <code>turbo run build --filter=…</code>, skipping mise task wrappers while keeping mise's <code>PATH</code>; (2) the same workflow runs flake retries through pnpm <em>outside</em> turbo so a cached test task cannot replay attempt 1's logs; and (3) the production docs deploy bypasses mise altogether—<a href="${HOME.workersBuilds}">Cloudflare Workers Builds</a> clears <a href="${HOME.corepack}">corepack</a>'s shims and installs the <code>packageManager</code> pin of pnpm globally via npm before running <code>npx turbo @www/lit-ui-router.dev#build</code> (<a href="${HOME.cloudflareBuild}">tools/workers-builds/cloudflare-build.ts</a>), because the hosted image's corepack shim cannot materialize pnpm 12.</p>
<p><strong>One duplicated umbrella and a shroud of phantom nodes.</strong> One umbrella exists twice: mise's <code>lint_workflows</code> (a 4-leg <code>depends</code>, <a href="${HOME.configToml}">config.toml</a>) and turbo's <code>//#lint:workflows</code> (an umbrella whose <code>dependsOn</code> fans out to the same 4 checks, <a href="${HOME.turboJson}">turbo.json</a>) are maintained in parallel by hand—the one place the two schedulers duplicate each other. Around turbo's core, the ${PHANTOM} of ${CI.nodes} nodes that exist solely to carry hashes (transit, <code>^build</code> carriers, and umbrellas) appear as wall thickness here; sheet 12 inventories them hole by hole.</p>`,
  key: [
    keyRow(`<path d="M2,9 L40,9" class="sk2" marker-end="url(#${P}-ai)"/>`, 'trunk — the handoff, in flow direction'),
    keyRow('<rect x="14" y="2" width="4" height="14" class="sk fp2"/><rect x="26" y="2" width="4" height="14" class="sk fp2"/><circle cx="16" cy="1" r="2" class="skf fnone"/><circle cx="28" cy="17" r="2" class="skf fnone"/>', 'coupling gasket — a seam between the machines'),
    keyRow(`<rect x="14" y="2" width="4" height="14" class="sk fp2"/><rect x="18" y="4" width="8" height="10" fill="url(#${P}-ha)"/><rect x="26" y="2" width="4" height="14" class="sk fp2"/>`, 'the cache gasket — turbo hashes mise-owned files'),
    keyRow(`<path d="M2,9 L34,9" class="ska" stroke-dasharray="3 3"/><text x="38" y="13" class="lbla" font-size="11">①</text>`, `the deepest chain — ${CHAIN_HOPS} hops; a circled digit is a hop of the chain schedule`),
    keyRow(`<rect x="6" y="3" width="36" height="12" class="fp"/><rect x="6" y="3" width="36" height="12" fill="url(#${P}-hr)"/><rect x="6" y="3" width="36" height="12" class="skr fnone"/>`, 'service door — a deliberate bypass'),
    keyRow('<text x="4" y="13" class="lbl" font-size="11">★ / ↩</text>', 'shells turbo / re-entered by turbo — disjoint sets'),
    keyRow(`<rect x="6" y="3" width="36" height="12" fill="url(#${P}-hd)" opacity="0.45"/><rect x="6" y="3" width="36" height="12" class="sks fnone" stroke-dasharray="4 3"/>`, `phantom shroud — ${PHANTOM} nodes that run nothing (sheet 12)`),
  ].join('\n'),
};
