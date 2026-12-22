import { defs } from './chrome.mjs';
import { txt, lines, box, arrow, keyRow, schedule } from './helpers.mjs';
import { ATLAS } from './census-atlas.mjs';

const P = 'sA2';

// ---------------------------------------------------------------------------
// DATA — nothing on this plate is hand-listed.  census-atlas.mjs introspects
// www/atlas.lit-ui-router.dev/generator/ and www/atlas.lit-ui-router.dev/data/ at build time: probes are the
// census-*.mjs files that WRITE a plate, tiers come from which basis.mjs
// primitive each one calls, and readers come from every data-plate URL the
// generator constructs.  It throws if a plate has anything other than exactly
// one writer, if a probe writes a plate that is not filed, if a drawing reads
// a plate that is not filed, or if the cabinet's plates disagree about the ref
// they were measured at.  This file holds placement, the short basis labels,
// and prose only.
// ---------------------------------------------------------------------------
const A = ATLAS;
const S = A.stats;
const MASTER = A.rows.find((r) => r.file === A.master);
const REST = A.rows.filter((r) => r.file !== A.master);
const MASTER_QUERIES = MASTER.queriedBy;
const COVER = A.drawings.find((d) => d.num === null);
const SHEETS = A.drawings.filter((d) => d.num !== null);
const OVERVIEW = A.queries[0];

// short drawing labels for the introspected basis strings; an unknown basis is
// a new kind of station and must be given a label, not silently drawn blank
const BASIS_SHORT = new Map([
  ['archive', 'archive + scc'],
  ['master plate', 'query · master plate'],
  ['master plate + git log', 'plate + git log'],
  ['installed archive', 'installed archive'],
  ['live registry', 'live registry'],
]);
for (const r of A.rows) {
  if (!BASIS_SHORT.has(r.basis)) throw new Error(`appendix A2: basis "${r.basis}" (${r.writer}) has no short label`);
}

const fmt = (v) => v.toLocaleString('en-US');
const WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'twenty-one'];
const word = (n) => { if (!WORD[n]) throw new Error(`appendix A2: no number word for ${n} — extend WORD`); return WORD[n]; };
const BASIS = `${A.ref} @ ${A.sha} · commit ${A.commitDate}`;

// ---------------------------------------------------------------------------
// GEOMETRY — four columns, left to right: the basis, the stations by tier,
// the plate cabinet, the sheet rack.  Station row i and drawer row i are the
// same probe, so every «writes» edge is horizontal and none of them cross.
// ---------------------------------------------------------------------------
const SX = 66, SW = 310;              // station column
const DX = 440, DW = 230;             // drawer (cabinet) column
const RX = 860, RW = 280;             // sheet rack column
const RH = 22;                        // row box height
const MY = 214;                       // the master row (archive → scc → master plate → cover)
const BUSX = 52, BUSY = 246;          // the master-plate bus, down the left margin
const RAILX = 38;                     // the one-basis rail

// tier bands: head label, then rows on a 30px pitch
const BANDS = [
  ['T1', 'T1 · PURE TREE — the archive measured once, or a query over the master plate'],
  ['T2', 'T2 · HISTORY — one git log over the same ref (historyLog); no working tree, no hard-coded today'],
  ['T3', 'T3 · EXECUTION — the ref materialized AND installed; the tree measures itself'],
];
const ROWY = new Map();
const HEADY = new Map();
{
  let y = 272;
  for (const [tier] of BANDS) {
    HEADY.set(tier, y - 14);
    if (tier === 'T3') y += 58;                     // room for the install-harness bar
    for (const r of REST.filter((x) => x.tier === tier)) { ROWY.set(r.file, y); y += 30; }
    y += 18;                                        // air between bands
  }
}
const LASTROW = Math.max(...ROWY.values());
const OVY = LASTROW + 44;                           // the query station that files nothing
const RELICY = OVY + 32;                            // the old regime's last instrument
const TABY = (i) => 272 + i * 36;                   // rack pitch, independent of the cabinet
// the rail's label sits level under its foot, below the last struck-through station
const RAIL_LABEL_Y = RELICY + 11 + Math.max(0, A.unwired.length - 1) * 30 + 22;

// ---------------------------------------------------------------------------
// THE BASIS BLOCK + THE MASTER ROW
// ---------------------------------------------------------------------------
const basisBlock = `${box(SX, 96, SW, 84, 'sk fp2')}
${txt(SX + 10, 116, 'THE ONE BASIS', 'lblb')}
${lines(SX + 10, 130, [
  'materialize(ref) — basis.mjs',
  `git archive ${A.ref} @ ${A.sha}`,
  '| tar -x → tmpdir, relative walk',
  `${fmt(A.tracked)} tracked paths · ${A.commitDate}`,
], 'lbl', 'start', 13.5)}`;

const rail = `<path d="M${SX + 4},180 L${RAILX},180 L${RAILX},${RELICY + 6}" class="sks" stroke-dasharray="4 4" opacity="0.65" fill="none"/>
${txt(RAILX, RAIL_LABEL_Y, 'ONE BASIS — EVERY STATION RE-MATERIALIZES THIS REF', 'lbls')}`;

const masterRow = `${arrow(P, `M${SX + 120},180 L${SX + 120},${MY - 11}`)}
${box(SX, MY - 11, SW, RH, 'ska fp')}
${txt(SX + 10, MY + 4, MASTER.writer, 'lbla')}
${txt(SX + SW - 10, MY + 4, 'scc --by-file', 'lblf', 'end')}
${arrow(P, `M${SX + SW},${MY} L${DX - 4},${MY}`, 'aa', 'ska')}
<rect x="${DX}" y="${MY - 15}" width="${DW}" height="30" rx="4" fill="url(#${P}-ha)"/>
<rect x="${DX}" y="${MY - 15}" width="${DW}" height="30" rx="4" class="ska fnone"/>
${txt(DX + 10, MY - 2, A.master, 'lbla')}
${txt(DX + 10, MY + 10, `${fmt(A.masterRows)} rows — the one measurement`, 'lbls')}
${arrow(P, `M${DX + DW},${MY} L${RX - 4},${MY}`, 'aa', 'ska')}
${box(RX, MY - 11, RW, RH, 'ska fp')}
${txt(RX + 10, MY + 4, 'build.mjs — GALLERY COVER SURVEY', 'lbla')}
${txt(RX + RW - 10, MY + 4, `×${COVER.reads.length}`, 'lblf', 'end')}`;

// the hero: the master plate read back by every station that is a view of it
const stationY = (probeFile) => (probeFile === OVERVIEW.file ? OVY : ROWY.get(REST.find((r) => r.writer === probeFile).file));
const busStops = MASTER_QUERIES.map(stationY).sort((a, b) => a - b);
const BUSEND = busStops[busStops.length - 1];
const bus = `<path d="M${DX + 20},${MY + 15} L${DX + 20},${BUSY} L${BUSX},${BUSY} L${BUSX},${BUSEND}" class="ska" fill="none"/>
${busStops.map((y) => arrow(P, `M${BUSX},${y} L${SX - 4},${y}`, 'aa', 'ska')).join('\n')}
${txt(SX + 40, BUSY - 6, `reads — ${word(MASTER_QUERIES.length + 1)} consumers query the one measurement`, 'lbla')}`;

// ---------------------------------------------------------------------------
// STATIONS + DRAWERS
// ---------------------------------------------------------------------------
const bandHeads = BANDS.map(([tier, label]) => txt(SX, HEADY.get(tier), label, 'lbls')).join('\n');

const HARNESS_Y = HEADY.get('T3') + 16;
const harness = `${box(SX + 18, HARNESS_Y, SW - 18, 32, 'sk fp2')}
${txt(SX + 28, HARNESS_Y + 14, 'installDeps(basis) — THE INSTALL HARNESS', 'lbl')}
${txt(SX + 28, HARNESS_Y + 26, 'mise-provisioned pnpm --frozen-lockfile → .bin/turbo', 'lbls')}
<path d="M${SX + 26},${HARNESS_Y + 32} L${SX + 26},${ROWY.get(REST.filter((r) => r.tier === 'T3')[0].file) - 11}" class="sks" stroke-dasharray="3 3" fill="none"/>`;

const stations = REST.map((r) => {
  const y = ROWY.get(r.file);
  return `${box(SX, y - 11, SW, RH)}
${box(SX, y - 11, 30, RH, 'sk fp2')}
${txt(SX + 15, y + 4, r.tier, 'lbl', 'middle')}
${txt(SX + 40, y + 4, r.writer, 'lbl')}
${txt(SX + SW - 8, y + 4, BASIS_SHORT.get(r.basis), 'lbls', 'end')}
${arrow(P, `M${SX + SW},${y} L${DX - 4},${y}`)}
${box(DX, y - 11, DW, RH, 'sk fp', 4)}
${txt(DX + 10, y + 4, r.file, 'lbl')}
${txt(DX + DW - 10, y + 4, `×${r.readers.length}`, 'lblf', 'end')}`;
}).join('\n');

// the two stations that file nothing at all
const OUT = `${box(SX, OVY - 11, SW, RH, 'sks fp2')}
${txt(SX + 10, OVY + 4, OVERVIEW.file, 'lbl')}
${txt(SX + SW - 8, OVY + 4, 'query · files nothing', 'lbls', 'end')}
${A.unwired.map((f, i) => `${box(SX, RELICY - 11 + i * 30, SW, RH, 'sks fnone')}
${txt(SX + 10, RELICY + 4 + i * 30, f, 'lbls')}
${txt(SX + SW - 8, RELICY + 4 + i * 30, 'imported by nothing', 'lbls', 'end')}
<line x1="${SX + 4}" y1="${RELICY - 11 + i * 30}" x2="${SX + SW - 4}" y2="${RELICY + 11 + i * 30}" class="skr" opacity="0.8"/>`).join('\n')}`;

// ---------------------------------------------------------------------------
// THE SHEET RACK + THE READ EDGES
// ---------------------------------------------------------------------------
const TABI = new Map(SHEETS.map((d, i) => [d.file, i]));
const rack = SHEETS.map((d, i) => {
  const y = TABY(i);
  return `${box(RX, y - 11, RW, RH, 'sk fp')}
${box(RX, y - 11, 40, RH, 'sk fp2')}
${txt(RX + 20, y + 4, `${/^[A-Z]/.test(d.num) ? '' : 'S'}${d.num}`, 'lbl', 'middle')}
${txt(RX + 50, y + 4, d.title, 'lbl')}
${txt(RX + RW - 10, y + 4, `×${d.reads.length}`, 'lblf', 'end')}`;
}).join('\n');

// one thin curve per (plate, drawing) pair; the schedule below carries the truth
const readEdges = A.plates.flatMap((p) => p.readers
  .filter((d) => TABI.has(d.file))
  .map((d) => {
    const y0 = ROWY.get(p.file) ?? MY;
    const y1 = TABY(TABI.get(d.file));
    return { span: Math.abs(y1 - y0), d: `M${DX + DW},${y0} C${DX + DW + 90},${y0} ${RX - 90},${y1} ${RX - 4},${y1}` };
  }))
  .sort((a, b) => b.span - a.span)
  .map((e) => `<path d="${e.d}" class="sks" opacity="0.5" fill="none" marker-end="url(#${P}-as)"/>`)
  .join('\n');

const readsN = A.plates.reduce((s, p) => s + p.readers.filter((d) => TABI.has(d.file)).length, 0);
const readLabel = `${txt((DX + DW + RX) / 2, 262, `reads — ${readsN} imports`, 'lbls', 'middle')}`;

// ---------------------------------------------------------------------------
// THE EXTERNAL INSTRUMENT LEDGER (from the plates' own PROV-O fields)
// ---------------------------------------------------------------------------
const TLY = TABY(SHEETS.length - 1) + 26;
// One column, not two: at the data face a 140px half-column clipped every
// instrument that carries a version or a source, so ten of the eleven read as
// ellipses.  The full 260px measure lets all but the tarball URL stand whole.
const toolHalf = A.tools.length;
const TOOL_CH = 42;
const toolsBox = `${box(RX, TLY, RW, 44 + toolHalf * 15, 'sk fnone')}
${txt(RX + 10, TLY + 18, `EXTERNAL INSTRUMENTS — ${A.tools.length}`, 'lbl')}
${txt(RX + 10, TLY + 30, 'from each plate’s wasAssociatedWith', 'lblf')}
${A.tools.map((t, i) => txt(RX + 10, TLY + 50 + i * 15, t.label.length > TOOL_CH ? `${t.label.slice(0, TOOL_CH - 1)}…` : t.label, 'lbls')).join('\n')}`;

// ---------------------------------------------------------------------------
// THE SCHEDULE — plate | tier | writer | basis | readers
// ---------------------------------------------------------------------------
const SCHEDULE = schedule(
  'PLATE SCHEDULE — EVERY FILED PLATE, ITS ONE WRITER, AND EVERY DRAWING THAT READS IT',
  ['#', 'plate', 'tier', 'writer', 'basis', 'read by'],
  A.rows.map((r, i) => [i + 1, r.file, r.tier, r.writer, r.basis,
    [...r.readers.map((d) => (d.num === null ? 'gallery cover' : `sheet ${d.num}`)),
      ...r.queriedBy.map((f) => f.replace('census-', '').replace('.mjs', ''))].join(', ') || 'filed, awaiting a drawing']),
  `TOTALS — ${S.plates} plates · ${S.probes} probes (T1 ${S.byTier.T1} · T2 ${S.byTier.T2} · T3 ${S.byTier.T3}) · ${S.writes} writes · ${S.reads} reads · ${A.unread.length} plates unread · every plate pinned to ${BASIS} · graph: ${S.nodes} nodes / ${S.edges} edges`,
);

// the drawing ends at the deeper of the station column's foot and the tools ledger
const H = Math.max(RAIL_LABEL_Y + 6, TLY + 44 + toolHalf * 15) + 20;

const ARIA = `The census pipeline drawn as a left-to-right dataflow graph. `
  + `At far left stands one basis station: git archive ${A.ref} at ${A.sha} extracted to a temporary directory, ${fmt(A.tracked)} tracked paths, `
  + `with a dashed rail down the margin showing that every station re-materializes this same ref. `
  + `Next to it, the master station ${MASTER.writer} runs one scc pass and files ${A.master}, ${fmt(A.masterRows)} rows—the single source of per-file measurement. `
  + `An accent bus carries that plate down the left margin into ${MASTER_QUERIES.length} stations that query it, and straight right into the gallery cover. `
  + `Below, ${S.probes - 1} probe stations sit in 3 tiers—`
  + `${S.byTier.T1} pure-tree, ${S.byTier.T2} history, and ${S.byTier.T3} execution, the last fed by an install harness running mise-provisioned pnpm with a frozen lockfile and the tree's own turbo binary. `
  + `Each station writes one drawer of the plate cabinet in the middle column, keeping every writes edge horizontal and uncrossed. `
  + `From the cabinet, ${readsN} thin read curves fan into a rack of ${SHEETS.length} numbered atlas sheets at the right. `
  + `Two stations file nothing: the overview query, which only prints, and ${A.unwired.join(', ')}, drawn struck through as an unimported working-tree walker. `
  + `A plate schedule below the drawing lists all ${A.plates.length} plates with writer, tier, basis, and readers.`;

const svg = `<svg viewBox="0 20 1160 ${H - 20}" role="img" aria-label="${ARIA}">
${defs(P)}

${txt(30, 46, 'THE SURVEY OFFICE — THE PIPELINE THAT DRAWS THIS ATLAS', 'lblt')}
${txt(30, 62, `one archive · ${S.probes} probe stations · ${S.plates} filed plates · ${S.drawings} drawings that read them — introspected from www/atlas.lit-ui-router.dev/generator/ at build time`, 'lbls')}
${txt(1130, 46, `${S.nodes} NODES · ${S.edges} EDGES`, 'lblb', 'end')}
${txt(1130, 62, `${S.writes} WRITES · ${S.reads} READS · ${S.imports} IMPORTS`, 'lbls', 'end')}

${rail}
${basisBlock}
${masterRow}
${bus}
${bandHeads}
${harness}
${stations}
${OUT}
${readEdges}
${readLabel}
${rack}
${toolsBox}
</svg>`;

// the homes the notes name: the instruments the probes run, and the repo's workspace file
const HOME = {
  scc: 'https://github.com/boyter/scc',
  log: 'https://git-scm.com/docs/git-log',
  archive: 'https://git-scm.com/docs/git-archive',
  mise: 'https://mise.jdx.dev',
  install: 'https://pnpm.io/cli/install#--frozen-lockfile',
  turbo: 'https://turborepo.dev/docs/reference/run#--dry----dry-run',
  vite: 'https://vite.dev',
  rolldown: 'https://rolldown.rs',
  workspace: 'https://github.com/simshanith/lit-ui-router/blob/main/pnpm-workspace.yaml',
};

export const sheetA2 = {
  num: 'A2', id: 'pipeline', rev: 'E',
  // Appendix chrome: the office measures the atlas, so it stands at no altitude.
  head: 'APPENDIX A2 · META',
  appendix: true,
  title: 'THE SURVEY OFFICE',
  sub: `APPENDIX · META — the atlas measuring itself · ${S.probes} probes, ${S.plates} plates, ${S.drawings} drawings · every station, plate, and edge introspected from www/atlas.lit-ui-router.dev/generator/ at build time · all plates pinned to ${BASIS}`,
  scale: 'THE CENSUS PIPELINE',
  form: 'FLOW GRAPH',
  svg,
  schedule: SCHEDULE,
  caption: `${S.probes} probe stations across 3 tiers write ${S.plates} filed plates read by ${S.drawings} drawings, with the master file-census plate fanned out to ${MASTER_QUERIES.length + 1} consumers so cross-sheet totals reconcile by construction. Every station, tier, and edge is introspected from the generator at build time rather than hand-listed.`,
  notes: `
<p><strong>Every node and edge is introspected at build time.</strong> <code>www/atlas.lit-ui-router.dev/generator/census-atlas.mjs</code> inspects the generator to find every station, drawer, tab, and edge on this plate: a probe is any <code>census-*.mjs</code> that <em>writes</em> a plate; a shared instrument is one the probes <em>import</em> (${S.instruments} total: <code>basis.mjs</code> and <code>census-query.mjs</code>); a tier comes from the basis primitive called—<code>materialize</code> alone is T1, <code>historyLog</code> is T2, and <code>installDeps</code> is T3; and a reader is any generator file that constructs a plate URL. Introspection throws if any plate lacks a unique writer, if a probe writes an unfiled plate, if a drawing reads a missing plate, or if the ${S.plates} filed plates disagree on their measured ref. All ${S.plates} are pinned to ${BASIS}. Only placement, short basis labels, and prose are editorial.</p>
<p><strong>One file census feeds ${MASTER_QUERIES.length + 1} consumers.</strong> One <a href="${HOME.scc}"><code>scc --by-file</code></a> pass over the archive writes <code>${A.master}</code> (${fmt(A.masterRows)} per-file rows), which ${MASTER_QUERIES.length + 1} consumers read: ${MASTER_QUERIES.length} group-by query stations—${MASTER_QUERIES.map((f) => `<code>${f}</code>`).join(', ')}—plus the gallery cover. Because every view reads one count, the city census, the yard census, the brick census, the weather map, and the steam channel reconcile by construction.</p>
<p><strong>Tiers separate archive reads, git history, and full installs.</strong> ${S.byTier.T1} stations are T1—the archive measured in a single pass, or a query over that measurement. ${S.byTier.T2} are T2, running one <a href="${HOME.log}"><code>git log</code></a> over the same ref with the window and 'today' derived from the ref's commit date. ${S.byTier.T3} are T3, where the archive is extracted and <em>installed</em> via <a href="${HOME.mise}">mise</a>-provisioned <a href="${HOME.install}"><code>pnpm install --frozen-lockfile</code></a> and the tree's own <code>node_modules/.bin/turbo</code>, so <a href="${HOME.turbo}">turbo dry-runs</a>, <code>node_modules</code> closures, <a href="${HOME.vite}">vite</a> builds, and <a href="${HOME.rolldown}">rolldown</a> builds measure the ref rather than a checkout. The harness bar above T3 is the only sub-instrument drawn because installation changes what a measurement <em>means</em>.</p>
<p><strong>Five rules keep the pipeline reproducible.</strong> (1) The basis is one <a href="${HOME.archive}"><code>git archive</code></a> per ref, matching git's tracked set with no per-probe skip lists. (2) Members come from the archive's <a href="${HOME.workspace}">workspace file</a>, so newly added packages are counted automatically. (3) Numbers travel as filed plates read by lookups that throw on missing rows. (4) Every date derives from the measured commit, so rebuilds stay deterministic. (5) Every input is scripted across ${S.byTier.T3} execution probes and a registry probe, with nothing out of band. One unreferenced file sits struck through in the drawer: <code>${A.unwired.join(', ')}</code>, a working-tree walker imported by nothing and writing no plate.</p>
<p><strong>The schedule fills in the edges the diagram omits.</strong> Drawing all edges between ${S.plates} drawers and ${SHEETS.length} sheets would tangle, so the diagram keeps the structure—one horizontal <em>writes</em> edge per station, an accent bus for the master plate, and thin read curves for the rest—while the plate schedule lists writer, tier, basis, and every reader for all ${S.plates} plates. ${A.unread.length === 0 ? 'Zero plates are unread: every filed measurement feeds at least one drawing.' : `${A.unread.length} filed plates are unread.`} Meanwhile, ${S.unplated} of the atlas's ${S.sheetFiles} sheet files have no plate behind them—${A.unplated.map((n) => `${/^[A-Za-z]/.test(n) ? 'appendix' : 'sheet'} ${n}`).join(', ')}—because they draw arguments, mechanisms, research, and metering that no census produces. This plate is among them, reading the generator directly.</p>
<p><strong>A flow graph fits dataflow better than containment.</strong> Like sheet 3, this plate avoids a containment metaphor because a pipeline's structure is dataflow—ref to archive to measurement to plate to drawing—rather than physical nesting. Using the atlas's own vocabulary (probes as survey instruments, snapshots as filed plates, sheets as finished drawings), tier maps to station type, the cabinet holds plates, and the rack holds sheets. The same node and edge arrays (${S.nodes} nodes across ${Object.keys(S.byKind).length} kinds, ${S.edges} edges across writes, reads, and imports) back the interactive lane, making the drawing a query output.</p>`,
  key: [
    keyRow('<rect x="4" y="3" width="10" height="12" class="sk fp2"/><rect x="14" y="3" width="30" height="12" class="sk fp"/>', 'probe station — tier tag, then the source file that writes one plate'),
    keyRow('<rect x="4" y="3" width="40" height="12" class="ska fp"/>', 'the master station and the master plate — one measurement, many views'),
    keyRow('<rect x="4" y="3" width="40" height="12" class="sk fp" rx="4"/>', 'a filed plate — one drawer of www/atlas.lit-ui-router.dev/data/'),
    keyRow('<rect x="4" y="3" width="10" height="12" class="sk fp2"/><rect x="14" y="3" width="30" height="12" class="sk fp"/><line x1="4" y1="15" x2="44" y2="15" class="sk"/>', 'sheet rack — a numbered atlas drawing that reads a plate'),
    keyRow(`<line x1="4" y1="9" x2="40" y2="9" class="sk" marker-end="url(#${P}-ai)"/>`, 'writes — a station files its one plate'),
    keyRow(`<line x1="4" y1="9" x2="40" y2="9" class="ska" marker-end="url(#${P}-aa)"/>`, 'reads the master plate — the fan-out bus'),
    keyRow(`<path d="M4,9 C16,9 28,9 40,9" class="sks" opacity="0.5" fill="none" marker-end="url(#${P}-as)"/>`, 'reads — a drawing imports a plate'),
    keyRow('<line x1="4" y1="9" x2="40" y2="9" class="sks" stroke-dasharray="4 4"/>', 'shares the basis — same ref, re-materialized'),
    keyRow('<rect x="4" y="3" width="40" height="12" class="sks fnone"/><line x1="4" y1="3" x2="44" y2="15" class="skr"/>', 'struck — files no plate and nothing imports it'),
  ].join('\n'),
};
