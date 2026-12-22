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
// not a place.  Two machines, four seams drawn as gaskets, three service doors.

// ---- small builders -------------------------------------------------------------
const lf = (x, y, arr, lh = 12, cls = 'lblf', anchor = 'start') =>
  arr.map((s, i) => {
    const [str, c] = Array.isArray(s) ? s : [s, cls];
    return txt(x, y + i * lh, str, c, anchor);
  }).join('\n');
const clines = (x, y, rows, lh = 12.5) =>
  rows.map(([s, cls], i) => txt(x, y + i * lh, s, cls, 'middle')).join('\n');

// ---- the spine: derived from the DIN measure, never hand-set --------------------
// The horizontal spine is computed from the widest label each mass
// carries: five masses and two corridors sum to the 1320 between the margins, and
// each corridor is its seam caption's own measure plus air on both sides.
const GX = 40, GW = 168;                 // GITHUB ACTIONS — widest footnote 142
const MX = 344, MW = 330;                // MISE — two compartment columns + gutters
const C1 = 149, C2 = 151, CGAP = 6;      // columns sized to their own widest row
const SHX = 814, SHW = 546;              // phantom shroud (20 of wall each side)
const CX = 834, CW = 506, CPAD = 14;     // turbo core — the 472px PORTS line sets CW
const CL = CX + CPAD, CR = CX + CW - CPAD;
const SEAM_A = 276, SEAM_B = 744;        // corridor centre lines
const PW = 142, PGAP = 26;               // re-entrant port boxes
const portX = (i) => CL + (i % 3) * (PW + PGAP);
const DUCT_X = CL + PW + PGAP + PW / 2;  // door 1 enters and the duct leaves on one axis
const CACHE_X = 712, DX = 1120, DW = 240; // bottom band: three columns, even gutters
// One leading for every stacked label on the plate. The data face sets an 11px
// accent row 13.9 high, so 13 is the pitch that keeps a ★ line off the one below
// it; the old 10.5 was cut for a mono that stood 2px shorter.
const CLH = 13;
const compH = (n) => 27 + (n - 1) * CLH + 12;

// A coupling gasket: two bolted plates across a trunk.
function gasket(x, y, h, { hatch = null } = {}) {
  const plates = `${box(x, y, 5, h, 'sk fp2')}${box(x + 15, y, 5, h, 'sk fp2')}`;
  const band = hatch ? `<rect x="${x + 5}" y="${y + 4}" width="10" height="${h - 8}" fill="url(#${P}-${hatch})"/>` : '';
  const bolts = [[x + 2.5, y - 5], [x + 17.5, y - 5], [x + 2.5, y + h + 5], [x + 17.5, y + h + 5]]
    .map(([bx, by]) => `<circle cx="${bx}" cy="${by}" r="2.4" class="skf fnone"/>`).join('');
  return plates + band + bolts;
}

// ---- mise's compartments, stacked ------------------------------------------------
// the release home letters each task once, its check-run reporters counted on one line
const RELEASE_RUNS = H('tools/release/mise.toml').names.filter((n) => n.endsWith('_check_runs'));
const RELEASE_ROWS = [
  ['git_user · package_info', 'lblf'], ['pack · check_tarball', 'lblf'],
  ['reconcile · tag · tag_push', 'lblf'], ['publish · bump', 'lblf'],
  ['peer_floor_gate', 'lblf'], ['dependent_floor_gate', 'lblf'], [`${RELEASE_RUNS.length}× *_check_runs`, 'lblf'],
  ['notes_resync', 'lblf'], ['check_notes_through', 'lblf'],
  [mark('check_pack'), 'lbla'], [mark('published_diff'), 'lbla'],
  ['   (runs turbo ×2)', 'lblf'], [mark('check_release_closure'), 'lblf'],
];
const RELEASE_DRAWN = [...RELEASE_ROWS.filter(([r]) => !/^\d+× |^ *\(/.test(r)).flatMap(([r]) => r.replace(/^[★↩] /, '').split(' · ')), ...RELEASE_RUNS].sort().join();
if (RELEASE_DRAWN !== [...H('tools/release/mise.toml').names].sort().join()) throw new Error(`plate 3A: the release compartment letters [${RELEASE_DRAWN}], and the plate carries [${[...H('tools/release/mise.toml').names].sort()}]`);
if (H('tools/release/mise.toml').shellsTurbo.find((t) => t.name === 'published_diff')?.invocations !== 2) throw new Error('plate 3A: published_diff no longer runs turbo twice');
const FILE_ROWS = [
  ['⑥ taplo · rumdl', 'lblf'], ['shellcheck · read_secret', 'lblf'],
  ['③ pause_commands', 'lblf'], [mark('turbo_backfill'), 'lbla'],
  ['agent_env · agent_hook', 'lblf'], ['turbo_login', 'lblf'],
  ['turbo_pin_worktree', 'lblf'], ['turbo_force_guard', 'lblf'],
  ['turbo_cache_probe', 'lblf'], ['ledger_claim', 'lblf'],
  ['cloudflare_item_create', 'lblf'], ['§ check_workers_builds', 'lblf'],
  ['§ = the one mise→pnpm→', 'lblf'], ['   turbo loop (manual)', 'lblf'],
];
const CONFIG_ROWS = [
  [`② ${mark('ci_graph')}`, 'lbla'], [mark('ci_main_graph'), 'lbla'],
  [`${mark('build')} · ${mark('build_www')}`, 'lbla'], [mark('codecov_bundle'), 'lbla'],
  [mark('bench_pulse'), 'lbla'], [mark('npm_diff_parity'), 'lbla'],
  [mark('dts_backtest_matrix'), 'lbla'],
  ['ci · ci_main · test_e2e', 'lblf'], ['e2e_plan · check_links', 'lblf'],
  [`⑤ ${mark('lint_toml')}`, 'lblf'], [mark('lint_markdown'), 'lblf'],
  [mark('lint_shellcheck'), 'lblf'], [mark('lint_actionlint'), 'lblf'],
  [mark('lint_zizmor'), 'lblf'], [mark('format_check_toml'), 'lblf'],
  [`${mark('format_toml')} (writer)`, 'lblf'], ['⌂ lint_workflows (dep×4)', 'lblf'],
  ['setup · cloudflare_login', 'lblf'],
];
const WB_ROWS = [['preview_deployment', 'lblf'], ['retire_preview_deployments', 'lblf']];
const TS_ROWS = [['mark_session', 'lblf'], ['format_patch', 'lblf'], ['turbo_summary', 'lblf'], ['bench_summary', 'lblf']];
const BT_ROWS = [['branch_ci_gate', 'lblf'], ['playwright_version', 'lblf'], ['playwright', 'lblf'], ['playwright_deps_engines', 'lblf']];
const stackY = (y0, gap, ...lens) => lens.reduce((ys, n) => [...ys, ys.at(-1) + compH(n) + gap], [y0]);
const LEFT = stackY(212, 9, BT_ROWS.length, TS_ROWS.length, RELEASE_ROWS.length, WB_ROWS.length, 1);
const RIGHT = stackY(212, 9, FILE_ROWS.length, CONFIG_ROWS.length);
const COL_BOT = Math.max(LEFT.at(-1), RIGHT.at(-1)) - 9;

// ---- GITHUB ACTIONS panel -------------------------------------------------------
// rows, counts and the no-mise list all read from the plate; ① marks the chain head
const CHAIN_WF = 'build-test-run';
const WF = HANDOFF.workflowRows.filter((w) => w.callSites)
  .sort((a, b) => b.callSites - a.callSites || (a.name < b.name ? -1 : 1));
const NO_MISE = HANDOFF.workflowRows.filter((w) => !w.callSites).map((w) => w.name);
// the no-mise list outgrew the panel wall, so it wraps to the panel's own measure
const NO_MISE_LINES = NO_MISE.slice(1).reduce((ls, n) => {
  const i = ls.length - 1;
  if (`${ls[i]} · ${n}`.length <= 26) ls[i] += ` · ${n}`;
  else ls.push(n);
  return ls;
}, [`no mise: ${NO_MISE[0]}`]);
// the rows close up as workflows join, down to a 30 pitch; past that the no-mise rule drops under the last box
const RULE_Y = Math.max(468, 162 + (WF.length - 1) * 30 + 26 + 8);
const WF_STEP = Math.min(37, Math.floor((RULE_Y - 8 - 26 - 162) / Math.max(1, WF.length - 1)));
if (WF_STEP < 30) throw new Error(`sheet3a: ${WF.length} mise-calling workflows no longer fit the GITHUB ACTIONS panel`);
const wfRowY = (i) => 162 + i * WF_STEP;
// the branch-gate footnote rides below however many lines the no-mise list takes
const NOTE_Y = Math.max(532 + RULE_Y - 468, RULE_Y + 14 + (NO_MISE_LINES.length - 1) * 12 + 16);
// both machines stand on the panel's floor or under mise's taller column, and the duct band and caption band drop with them
const MACH_BOT = Math.max(577, NOTE_Y + 28, COL_BOT + 12), DUCT_Y = MACH_BOT + 43, BAND_Y = MACH_BOT + 75;
if (NOTE_Y + 24 > MACH_BOT - 4) throw new Error(`sheet3a: the no-mise list (${NO_MISE_LINES.length} lines) pushes the branch-gate footnote past the panel floor`);
const ghPanel = `${box(GX, 110, GW, MACH_BOT - 110, 'sk2 fp')}
${txt(GX + 12, 130, 'GITHUB ACTIONS', 'lblb')}
${txt(GX + 12, 143, `${W.files} workflows · ${W.calling} call mise`, 'lblf')}
${WF.map(({ name, callSites }, i) => {
  const y = wfRowY(i);
  return `${box(GX + 12, y, GW - 24, 26, name === CHAIN_WF ? 'ska fp' : 'sk fp')}
${txt(GX + 20, y + 17, name, 'lbls')}
${txt(GX + GW - 20, y + 17, `·${callSites}`, 'lblf', 'end')}`;
}).join('\n')}
<line x1="${GX + 12}" y1="${RULE_Y}" x2="${GX + GW - 12}" y2="${RULE_Y}" class="skf"/>
${lf(GX + 12, RULE_Y + 14, NO_MISE_LINES)}
${lf(GX + 12, NOTE_Y, [
  ['branch_ci_gate needs', 'lbls'],
  ['NO setup — node builtins', 'lbls'],
  '(build-test-branch.yml)',
])}`;

// ---- SEAM A — workflow → mise ---------------------------------------------------
// door 1 leaves its workflow's row across the corridor: the caption starts under that run where the row stands this low
const D1_ROW = WF.findIndex((w) => w.name === 'deflake-e2e');
if (D1_ROW < 0) throw new Error('sheet3a: door 1 leaves deflake-e2e, which no longer calls mise');
const D1_Y = wfRowY(D1_ROW) + 13; // the door sits on the panel edge, mid-row
const SEAM_A_Y = D1_Y > 340 ? D1_Y + 22 : 362;
if (SEAM_A_Y + 9 * 12.5 > MACH_BOT - 8) throw new Error('sheet3a: seam A\'s caption runs past the machines\' floor under door 1');
const seamA = `${arrow(P, `M${GX + GW},285 L${MX - 8},285`, 'ai', 'sk2')}
<path d="M${GX + GW},291 L${MX - 8},291" class="ska" stroke-dasharray="3 3" fill="none"/>
${txt(GX + GW + 14, 278, '①', 'lbla')}
${gasket(SEAM_A - 10, 240, 90)}
${clines(SEAM_A, SEAM_A_Y, [
  ['SEAM A', 'lbla'], ['WORKFLOW → MISE', 'lbls'],
  [`${W.callSites} call sites`, 'lblf'], [`${W.targets} distinct targets`, 'lblf'],
  ['args cross as env —', 'lblf'], ['step env: satisfies', 'lblf'],
  ['$usage_* flags; no', 'lblf'], ['${{ }} in run lines', 'lblf'],
  ['buys: pinned tools +', 'lblf'], ['node-free bootstrap', 'lblf'],
])}`;

// ---- MISE machine ---------------------------------------------------------------
// a compartment that letters its home's tasks one by one names every task the plate carries, and no other
const named = (home, rows) => {
  const drawn = rows.filter(([s]) => !/^ |^§ =/.test(s)).flatMap(([s]) => s.replace(/ \(.*\)$/, '').split(' · ').map((t) => t.replace(/^[①-⑨] /, '').replace(/^[★↩⌂§] /, ''))).sort().join();
  if (drawn !== [...H(home).names].sort().join()) throw new Error(`plate 3A: the ${home} compartment letters [${drawn}], and the plate carries [${[...H(home).names].sort()}]`);
  return rows;
};
const HOME_WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
if (!HOME_WORD[M.homes]) throw new Error(`plate 3A: no number word for ${M.homes} mise homes`);
const comp = (x, y, w, rows, head) =>
  `${box(x, y, w, compH(rows.length), 'sk fp')}
${txt(x + 8, y + 14, head, 'lbls')}
${rows.map(([s, cls], i) => txt(x + 8, y + 27 + i * CLH, s, cls)).join('\n')}`;

const mise = `${box(MX, 110, MW, MACH_BOT - 110, 'sk2 fp')}
${txt(MX + 12, 130, 'MISE — THE NODE-FREE UMBRELLA', 'lblb')}
${txt(MX + 12, 143, `${M.tasks} tasks · ${M.homes} homes · ${M.withDepends} use depends · ${M.withUsage} with $usage_* specs`, 'lblf')}
${box(MX + 12, 155, MW - 24, 48, 'sk fp2')}
${txt(MX + 20, 169, 'TOOL BELT — aqua pins, mise.lock checksums', 'lbls')}
${txt(MX + 20, 183, '⑦ taplo 0.10.0 · rumdl · shellcheck · pnpm (bootstrap)', 'lblf')}
${txt(MX + 20, 195, 'actionlint · zizmor — node never installs these', 'lblf')}
${[['tools/build_and_test/mise.toml', BT_ROWS], ['tools/turbo-summary/mise.toml', TS_ROWS], ['tools/release/mise.toml', RELEASE_ROWS], ['tools/workers-builds/mise.toml', WB_ROWS], ['www/lit-ui-router.dev/mise.toml', [['serve', 'lblf']]]]
  .map(([home, rows], i) => comp(MX + 12, LEFT[i], C1, rows === RELEASE_ROWS ? rows : named(home, rows), `${H(home).label} — ${H(home).count}`)).join('\n')}
${[['.config/mise/tasks/*', FILE_ROWS], ['.config/mise/config.toml', CONFIG_ROWS]]
  .map(([home, rows], i) => comp(MX + 12 + C1 + CGAP, RIGHT[i], C2, named(home, rows), `${H(home).label} — ${H(home).count}`)).join('\n')}
${txt(MX, MACH_BOT + 15, `★ shells turbo (${SHELLS}) · ↩ turbo re-enters (${REENTERS})`, 'lblf')}`;

// ---- SEAM B — mise → turbo ------------------------------------------------------
// Both trunks run on one datum at y=285, so the sheet reads as the single left-to-
// right pass it claims to be, and seam B's caption clears its own gasket.
const seamB = `${arrow(P, `M${MX + MW},285 L${SHX - 8},285`, 'ai', 'sk2')}
<path d="M${MX + MW},291 L${SHX - 8},291" class="ska" stroke-dasharray="3 3" fill="none"/>
${gasket(SEAM_B - 10, 263, 46)}
${clines(SEAM_B, 122, [
  ['SEAM B', 'lbla'], ['MISE → TURBO', 'lbls'],
  [`${SHELLS} tasks`, 'lblf'], [`${M.turboInvocations} invocations`, 'lblf'],
  ['TURBO_* credentials', 'lblf'], ['cross as env, never', 'lblf'],
  ['as flags', 'lblf'], ['buys: remote', 'lblf'],
  ['cache + summary', 'lblf'],
], CLH)}`;

// ---- TURBO machine: phantom shroud wall + real core -----------------------------
const wall = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${P}-hd)" opacity="0.45"/>`;
const PORTS = [
  ['//#lint:actionlint'], ['//#lint:zizmor'], ['④ //#lint:toml'],
  ['//#lint:shellcheck'], ['//#lint:markdown'], ['//#format:check:toml'],
];
const CI_PORTS = ROOT_PORTS.filter((e) => e.script !== 'format:toml').map((e) => `//#${e.script}`).sort().join();
if (PORTS.map(([p]) => p.replace(/^④ /, '')).sort().join() !== CI_PORTS) throw new Error(`plate 3A: the core letters ports that are not [${CI_PORTS}]`);
// the lanes under ci:pull_request, two columns west of the return duct
const LANE_ROWS = Math.ceil(CI_LANES.length / 2);
const LANE_Y = MACH_BOT - 34 - (LANE_ROWS - 1) * CLH;
if (LANE_Y - 18 < 540) throw new Error(`plate 3A: ${CI_LANES.length} ci lanes no longer fit the core's foot`);
const lanes = `${txt(CL, LANE_Y - 18, `THE ${CI_LANES.length} LANES UNDER ci:pull_request`, 'lbls')}
${CI_LANES.map((l, i) => txt(CL + Math.floor(i / LANE_ROWS) * 118, LANE_Y + (i % LANE_ROWS) * CLH, l.replace('@tools/', ''), 'lblf')).join('\n')}`;
const turbo = `<rect x="${SHX}" y="110" width="${SHW}" height="${MACH_BOT - 110}" class="sks fnone" stroke-dasharray="7 5"/>
${wall(SHX + 1, 111, SHW - 2, 19)}${wall(SHX + 1, MACH_BOT - 19, SHW - 2, 18)}${wall(SHX + 1, 130, 19, MACH_BOT - 149)}${wall(SHX + SHW - 20, 130, 19, MACH_BOT - 149)}
${box(CX, 130, CW, MACH_BOT - 150, 'sk2 fp')}
${txt(CL, 152, 'TURBO — THE CACHED FAN-OUT', 'lblb')}
${lf(CL, 168, [
  `ci graph: ${CI.nodes} nodes · ${CI.real} real · ${fmt(CI.edges)} edges · ${CI.realEdges} real→real`,
  `${T.files} turbo.json files · ${T.definitions} task definitions (${T.rootDefinitions} root + ${T.memberDefinitions} member)`,
  `ci:main overlay: ${MAIN.nodes} nodes · ${MAIN.real} real (+${MAIN.real - CI.real} real tasks)`,
  `${T.cacheFalse} cache:false tasks repo-wide — ${CI.cacheFalse.length === 0 ? 'ZERO' : CI.cacheFalse.length} reachable from ci`,
  `counted from bare \`turbo run ci --dry=json\` · ${PLATE.generatedAtTime.slice(0, 10)}`,
], 13)}
${box(CL, 244, 140, 26, 'sk fp2')}${txt(CL + 70, 261, 'ci → ci:pull_request', 'lbls', 'middle')}
${box(CR - 206, 244, 206, 26, 'sk fp2')}${txt(CR - 103, 261, `ci:main = ci:pr + ${MAIN.nodes - CI.nodes} nodes, ${MAIN.real - CI.real} real`, 'lbls', 'middle')}
${txt(CL, 291, `ci:pull_request hangs ${CI_LANES.length} dependsOn lanes, lettered at the core's foot`, 'lblf')}
${txt(CL, 315, `PHANTOM SHROUD — ${PHANTOM} of ${CI.nodes} nodes run nothing (${PHANTOM_PCT}%)`, 'lbls')}
${txt(CL, 328, 'transit, ^build carriers, umbrellas — punched hole-by-hole on SHEET 12', 'lblf')}
<line x1="${CX + 10}" y1="320" x2="${CX - 6}" y2="320" class="skf"/>
${box(CL, 346, 200, 26, 'ska fp')}${txt(CL + 100, 363, '//#lint:workflows — umbrella ×4', 'lbls', 'middle')}
${txt(CL + 210, 363, '← the turbo twin', 'lblf')}
${txt(CL, 400, 'RE-ENTRANT PORTS — six root //# scripts whose command is `mise run …` + 1 member port ↓', 'lblf')}
${PORTS.map(([name], i) => {
  const x = portX(i), y = 410 + Math.floor(i / 3) * 34;
  return `${box(x, y, PW, 24, 'sk fp2')}${txt(x + PW / 2, y + 16, name, 'lbls', 'middle')}`;
}).join('\n')}
${lanes}
${lf(CR - 172, 494, ['the seven results cache in turbo,', 'keyed on files mise owns ↓', '7th: release#check:release-closure'])}`;

// ---- SEAM C — the return duct + the cache gasket (the star finding) -------------
const RET_X = MX + 12 + C1 + CGAP + C2 / 2;
const duct = `${arrow(P, `M${DUCT_X},476 L${DUCT_X},${DUCT_Y} L${RET_X},${DUCT_Y} L${RET_X},${MACH_BOT + 6}`, 'ai', 'sk2')}
<path d="M${DUCT_X - 6},482 L${DUCT_X - 6},${DUCT_Y - 6} L${RET_X + 6},${DUCT_Y - 6} L${RET_X + 6},${MACH_BOT + 6}" class="ska" stroke-dasharray="3 3" fill="none"/>
${gasket(770, DUCT_Y - 20, 40, { hatch: 'ha' })}`;

// ---- twins link -----------------------------------------------------------------
const twins = `${arrow(P, `M${CL},359 L${SEAM_B},359 L${SEAM_B},452 L${MX + MW + 6},452`, 'aa', 'ska', '5 4')}
${clines(SEAM_B, 474, [
  ['HAND-SYNCED TWINS', 'lbls'], ['⌂ lint_workflows', 'lblf'],
  ['in config.toml', 'lblf'], ['∥ //#lint:workflows', 'lblf'],
  ['in turbo.json', 'lblf'], ['same 4 legs, kept', 'lblf'],
  ['in sync by hand', 'lblf'],
])}`;

// ---- door 1 route (bare turbo over the umbrella) --------------------------------
const D1_X = GX + GW + 28;
const door1 = `${box(GX + GW - 8, D1_Y - 7, 8, 14, 'skr fp')}<rect x="${GX + GW - 8}" y="${D1_Y - 7}" width="8" height="14" fill="url(#${P}-hr)"/>
${arrow(P, `M${GX + GW},${D1_Y} L${D1_X},${D1_Y} L${D1_X},102 L${DUCT_X},102 L${DUCT_X},108`, 'ar', 'skr', '6 4')}
${txt((D1_X + DUCT_X) / 2, 94, 'DOOR 1 — deflake-e2e.yml · bare `turbo run build --filter=…` — over the umbrella, straight into turbo (PATH still mise)', 'lblr', 'middle')}`;

// ---- bottom captions ------------------------------------------------------------
const chainCap = `${txt(40, BAND_Y, `THE DEEPEST CHAIN — ${CHAIN_HOPS} HOPS · runs on every PR, ×4 tool lanes`, 'lbla')}
${lf(40, BAND_Y + 18, [
  '① build-test-run.yml — `mise run ci_graph` (env: TURBO_FORCE · TURBO_TOKEN/API/TEAM)',
  '② mise ci_graph — `mise run pause_commands -- turbo run ci …` (config.toml)',
  '③ file task pause_commands — holds GitHub\'s workflow commands, then runs `turbo run ci`',
  '④ turbo //#lint:toml — executes the root script `mise run lint_toml` (package.json)',
  '⑤ mise lint_toml — `mise run taplo lint` (config.toml)',
  '⑥ file task taplo — exec taplo over `git ls-files -- *.toml`',
  '⑦ taplo 0.10.0 — pinned in config.toml · terminal: a binary, not a task',
])}
${txt(40, BAND_Y + 108, 'why it never recurses: the ★ set and the ↩ set are disjoint — mise→turbo→mise is a DAG in a loop costume', 'lbls')}`;
if (CHAIN_HOPS !== 7) throw new Error(`plate 3A: seven hops are lettered, and the probe stands ${CHAIN_HOPS}`);

const cacheCap = `${txt(CACHE_X, BAND_Y + 8, 'DETAIL — THE CACHE GASKET: TURBO CACHES MISE', 'lbla')}
${lf(CACHE_X, BAND_Y + 26, [
  'every //#lint:* port hashes mise.lock, and beside it',
  'the task file or config.toml that holds its command',
  'a pin bump moves mise.lock, so each of these lanes reruns',
  'turbo holds the cache; mise holds the versions; the gasket',
  'hashes one machine against the other',
])}
<line x1="${CACHE_X + 30}" y1="${BAND_Y - 2}" x2="772" y2="${DUCT_Y - 18}" class="skf"/>`;

const doorsBox = `${box(DX, BAND_Y - 16, DW, 152, 'skr fp')}
<rect x="${DX + DW - 60}" y="${BAND_Y - 16}" width="60" height="20" fill="url(#${P}-hr)"/>
<rect x="${DX}" y="${BAND_Y - 16}" width="${DW}" height="20" class="skr fnone"/>
${txt(DX + 10, BAND_Y - 2, 'SERVICE DOORS — 3 BYPASSES', 'lblr')}
${lf(DX + 10, BAND_Y + 18, [
  ['1 deflake-e2e.yml — bare turbo', 'lblr'],
  ['  build --filter (skips mise tasks)', 'lblf'],
  ['2 deflake-e2e.yml — deflake runs', 'lblr'],
  ['  OUTSIDE turbo: a cached test task', 'lblf'],
  ['  would replay attempt 1 logs', 'lblf'],
  ['3 cloudflare-build.ts — the', 'lblr'],
  ['  PRODUCTION docs deploy path:', 'lblf'],
  ['  npm -g pnpm@<pin> replaces corepack,', 'lblf'],
  ['  then npx turbo — NO mise —', 'lblf'],
  ['  @www/lit-ui-router.dev#build', 'lblf'],
])}`;

// ---- seam schedule --------------------------------------------------------------
const SCHEDULE = schedule('SEAM SCHEDULE — every crossing between the two machines · what crosses · what the boundary buys · cite',
  ['seam', 'crossing', 'count', 'what crosses', 'what the boundary buys', 'cite'],
  [
    ['A', 'workflow → mise', `${W.callSites} call sites · ${W.targets} targets · ${W.calling} workflow files`, 'env, never argv (no ${{ }} in run lines)', 'pinned tools + node-free bootstrap', '—'],
    ['B', 'mise → turbo', `${SHELLS} tasks · ${M.turboInvocations} invocations`, 'TURBO_* ambient env', 'remote cache + --summarize', 'config.toml · tasks/turbo_backfill · tools/release/mise.toml'],
    ['C', 'turbo → mise', `${ROOT_PORTS.length} root scripts + ${MEMBER_PORTS.length} member script (${PORTS.length + MEMBER_PORTS.length} in ci)`, 'script body `mise run …`', 'TURBO CACHES MISE — inputs hash mise.lock and the task definitions', 'turbo.json · tools/release/turbo.json'],
    ['D', 'mise → pnpm → turbo', '1 (check_workers_builds, manual)', '—', 'only env passthrough + addressing — the turbo leg is cache:false', 'tasks/check_workers_builds'],
    ['D2', 'mise → mise', `${M.dependsEdges} depends edges from ${M.withDepends} tasks + ${M.delegations} run-line delegations`, '—', '—', 'eg. turbo_login → mise run read_secret · tasks/turbo_login'],
    ['E', 'bypasses', '3, all deliberate', '—', '—', 'deflake-e2e.yml (bare turbo, then pnpm outside turbo) · cloudflare-build.ts (npm -g pnpm + npx turbo, no mise — production)'],
  ],
  `TOTALS — ${M.tasks} mise tasks · ${M.withUsage} with $usage_* specs · ${T.definitions} turbo definitions · ci ${CI.nodes} nodes / ${CI.real} real · ${BASIS} · graph via ${TURBO_V}`);
// the figure ends 20 px under the service doors' box, the lowest frame on the plate
const VH = BAND_Y + 156;

// ---- assemble -------------------------------------------------------------------
const svg = `<svg viewBox="0 0 1400 ${VH}" role="img" aria-label="Flat coupling schematic of the two task managers in the lit-ui-router monorepo, promoted from the inset on sheet 3. On the left, a GitHub Actions panel lists ${W.files} workflows, ${W.calling} calling mise across ${W.callSites} call sites. A trunk crosses a bolted gasket labeled seam A into mise, drawn as a node-free umbrella housing ${M.tasks} tasks in ${HOME_WORD[M.homes]} compartments under a tool belt of aqua-pinned binaries: ${HANDOFF.miseHomes.map((h) => `${h.count} in ${h.label}`).join(', ')}. ${SHELLS} starred tasks shell out to turbo, while ${REENTERS} tasks marked with return arrows are re-entered from turbo; the two sets are disjoint. A second gasket, seam B, crosses into turbo, drawn as a real core of ${CI.real} tasks inside a hatched phantom shroud representing the ${PHANTOM} nodes that run nothing (inventoried on sheet 12). Six root re-entrant ports at the bottom of the core return through a duct fitted with the cache gasket: turbo caches mise because the lint tasks hash the mise lockfile and task definitions. Circled digits and an accent thread trace the deepest chain—${CHAIN_HOPS} hops from workflow YAML to the pinned taplo binary. A red dashed service-door route arcs over the umbrella for the bare-turbo bypass, and a red box catalogues all 3 deliberate bypasses, including the mise-free production docs deploy. A seam schedule below the drawing lists every crossing with counts and citations.">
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
${chainCap}
${cacheCap}
${doorsBox}
</svg>`;

// the cover index's fit verdict, told from the plate's own tallies
export const SHEET3A_VERDICT = `turbo caches mise, and the loop is a DAG in disguise: the ${SHELLS} mise tasks that shell turbo and the ${REENTERS} turbo re-enters are disjoint (${T.definitions} turbo definitions across ${T.files} files)`;

export const sheet3a = {
  num: '3A', id: 'handoff', rev: 'I',
  title: 'THE HANDOFF WORKS',
  sub: `ALTITUDE 3 · ALTERNATE PLATE — sheet 3's task-manager inset at full size · ${W.calling} of ${W.files} workflows · ${M.tasks} mise tasks in ${M.homes} homes · turbo ci ${CI.nodes} nodes (${CI.real} real) · 4 seam types · 3 service doors · ${BASIS} (census-handoff.json + census-plate.json)`,
  scale: 'TWO TASK MANAGERS',
  form: 'COUPLING SCHEMATIC',
  svg,
  schedule: SCHEDULE,
  caption: `Turbo caches mise, and the apparent workflow → mise → turbo → mise loop is a DAG: the ${SHELLS} mise tasks that shell turbo and the ${REENTERS} tasks turbo re-enters are disjoint. Six root re-entrant lanes hash mise.lock through a cache gasket, so a pinned-tool bump reruns the checks it could change; three red service doors mark the deliberate bypasses.`,
  notes: `
<p><strong>How the handoff is counted.</strong> Every count on this plate is imported: <code>www/atlas.lit-ui-router.dev/data/census-handoff.json</code> supplies the workflow, mise, and turbo-definition counts, and <code>census-plate.json</code> supplies the graph. Both probes read a materialized archive of the ref—the ${W.files} workflow files, the ${T.files} <code>turbo.json</code> files, <a href="${HOME.miseConfig}"><code>.config/mise/**</code></a>, and the member <code>mise.toml</code> files—with graph counts taken from bare <code>turbo run ci --dry=json</code> on an installed archive. The ★ and ↩ sets are read off the task bodies and the package scripts; prose is editorial. Basis: ${BASIS}; graph ${GRAPH_BASIS}.</p>
<p><strong>Turbo caches mise.</strong> Six root <code>//#</code> scripts in the <code>ci</code> graph run <code>mise run …</code> as their command, and their turbo <code>inputs</code> (<a href="${HOME.turboJson}">turbo.json</a>) hash <code>.config/mise/mise.lock</code> beside the task file or <code>config.toml</code> that holds the command; a seventh port, <code>@tools/release#check:release-closure</code>, re-enters from a member script and hashes <code>config.toml</code> (<a href="${HOME.releaseTurbo}">tools/release/turbo.json</a>). Mise owns the pinned non-node binaries (<a href="${HOME.taplo}">taplo</a>, <a href="${HOME.rumdl}">rumdl</a>, <a href="${HOME.shellcheck}">shellcheck</a>, <a href="${HOME.actionlint}">actionlint</a>, and <a href="${HOME.zizmor}">zizmor</a>), turbo owns the cache, and the gasket hashes one against the other so a pin bump reruns every lane that reads the lockfile and nothing else.</p>
<p><strong>The loop is a DAG because the task sets never overlap.</strong> Although the workflow → mise → turbo → mise circuit appears re-entrant, the ${M.tasks} mise tasks partition cleanly. The ${SHELLS} tasks that shell turbo (★—${sentence([...STAR].map((t) => `<code>${t}</code>`))}) are called only from workflows, humans, and other mise tasks, while the ${REENTERS} tasks turbo re-enters (↩—the lint and format tasks plus <code>check_release_closure</code>) only exec pinned binaries, file tasks, or a manifest reader. No edge leads from the second set back to the first. The deepest chain runs ${CHAIN_HOPS} hops on every PR across 4 tool lanes in parallel: workflow YAML → <code>mise run ci_graph</code> → the <code>pause_commands</code> file task → turbo's <code>//#lint:toml</code> → <code>mise run lint_toml</code> → the <code>taplo</code> file task → the pinned binary.</p>
<p><strong>Three service doors bypass the machines on purpose.</strong> Each red hatched bypass gives up one guarantee: (1) <a href="${HOME.deflake}">deflake-e2e.yml</a> runs bare <code>turbo run build --filter=…</code>, skipping mise task wrappers while keeping mise's <code>PATH</code>; (2) the same workflow runs flake retries through pnpm <em>outside</em> turbo so a cached test task cannot replay attempt 1's logs; and (3) the production docs deploy bypasses mise altogether—<a href="${HOME.workersBuilds}">Cloudflare Workers Builds</a> clears <a href="${HOME.corepack}">corepack</a>'s shims and installs the <code>packageManager</code> pin of pnpm globally via npm before running <code>npx turbo @www/lit-ui-router.dev#build</code> (<a href="${HOME.cloudflareBuild}">tools/workers-builds/cloudflare-build.ts</a>), because the hosted image's corepack shim cannot materialize pnpm 12.</p>
<p><strong>One duplicated umbrella and a shroud of phantom nodes.</strong> One umbrella exists twice: mise's <code>lint_workflows</code> (a 4-leg <code>depends</code>, <a href="${HOME.configToml}">config.toml</a>) and turbo's <code>//#lint:workflows</code> (an umbrella whose <code>dependsOn</code> fans out to the same 4 checks, <a href="${HOME.turboJson}">turbo.json</a>) are maintained in parallel by hand—the one place the two schedulers duplicate each other. Around turbo's core, the ${PHANTOM} of ${CI.nodes} nodes that exist solely to carry hashes appear as wall thickness here; sheet 12 inventories them hole by hole.</p>`,
  key: [
    keyRow(`<path d="M2,9 L40,9" class="sk2" marker-end="url(#${P}-ai)"/>`, 'trunk — the handoff, in flow direction'),
    keyRow('<rect x="14" y="2" width="4" height="14" class="sk fp2"/><rect x="26" y="2" width="4" height="14" class="sk fp2"/><circle cx="16" cy="1" r="2" class="skf fnone"/><circle cx="28" cy="17" r="2" class="skf fnone"/>', 'coupling gasket — a seam between the machines'),
    keyRow(`<rect x="14" y="2" width="4" height="14" class="sk fp2"/><rect x="18" y="4" width="8" height="10" fill="url(#${P}-ha)"/><rect x="26" y="2" width="4" height="14" class="sk fp2"/>`, 'the cache gasket — turbo hashes mise-owned files'),
    keyRow(`<path d="M2,9 L34,9" class="ska" stroke-dasharray="3 3"/><text x="38" y="13" class="lbla" font-size="11">①</text>`, `the deepest chain — ${CHAIN_HOPS} hops, circled digits`),
    keyRow(`<rect x="6" y="3" width="36" height="12" class="fp"/><rect x="6" y="3" width="36" height="12" fill="url(#${P}-hr)"/><rect x="6" y="3" width="36" height="12" class="skr fnone"/>`, 'service door — a deliberate bypass'),
    keyRow('<text x="4" y="13" class="lbl" font-size="11">★ / ↩</text>', 'shells turbo / re-entered by turbo — disjoint sets'),
    keyRow(`<rect x="6" y="3" width="36" height="12" fill="url(#${P}-hd)" opacity="0.45"/><rect x="6" y="3" width="36" height="12" class="sks fnone" stroke-dasharray="4 3"/>`, `phantom shroud — ${PHANTOM} nodes that run nothing (sheet 12)`),
  ].join('\n'),
};
