// SHEET 12i — THE REGISTER, WALKED: sheet 12's punchcard with a pointer in it.
//
// Every figure on this page is imported from www/atlas.lit-ui-router.dev/data/census-plate.json,
// the same plate sheet 12 draws — this file holds the frame, the prose and the
// title block; generator/register-graph.mjs holds the lane and its layout.
import { readFileSync } from 'node:fs';
import { PROJECT_MARK, TOTAL, articleTitle, titleBlock } from './chrome.mjs';
import { keyRow } from './helpers.mjs';
import { REAL_RUN, REGISTER as R, registerLane } from './register-graph.mjs';

const PLATE = JSON.parse(readFileSync(new URL('../data/census-plate.json', import.meta.url), 'utf8'));
const BASIS = `surveyed at ${PLATE.ref} @ ${PLATE.sha} (commit ${PLATE.commitDate.slice(0, 10)}) · ${R.turbo}`;
const fmt = R.fmt;
const PCT = R.phantomPct.toFixed(1);
const SHROUD_N = R.nodes - R.real;
const SHROUD_E = R.edges - R.realEdges;
const WORD = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];

const KEY = [
  keyRow('<rect x="10" y="2" width="28" height="14" fill="none" stroke="var(--ink)" stroke-width="1.6"/>'
    + '<rect x="20" y="9" width="8" height="7" fill="var(--accent)" stroke="var(--ink)" stroke-width="1"/>',
    'a task that runs a command — walled, roofed, lit'),
  keyRow('<rect x="10" y="2" width="28" height="14" fill="none" stroke="var(--ink-faint)" stroke-width="1.6" stroke-dasharray="3 3"/>'
    + '<line x1="24" y1="2" x2="24" y2="16" stroke="var(--ink-faint)" stroke-width="1" stroke-dasharray="3 3"/>',
    'a phantom — surveyed, never built'),
  keyRow('<line x1="4" y1="9" x2="44" y2="9" stroke="var(--ink-soft)" stroke-width="1.6"/>',
    `real→real edge — ${R.realEdges} of ${fmt(R.edges)}`),
  keyRow('<line x1="4" y1="9" x2="44" y2="9" stroke="var(--ink-faint)" stroke-width="1" stroke-dasharray="3 3"/>',
    'an edge with one end in the shroud'),
  keyRow('<text x="4" y="13" class="lblr" font-size="9.5">column</text>',
    `a red column head — 100% phantom (${R.allPhantomCols.join(', ')})`),
].join('\n');

// the homes the notes name: turbo's reference pages, the layout and the glyph set
const HOME = {
  dry: 'https://turborepo.dev/docs/reference/run#--dry----dry-run',
  graph: 'https://turborepo.dev/docs/reference/run#--graph-file-name',
  cache: 'https://turborepo.dev/docs/reference/configuration#cache',
  preset: 'https://js.cytoscape.org/#layouts/preset',
  lucide: 'https://lucide.dev',
};

const NOTES = `
<p><strong>Method.</strong> Every node and edge reads from <code>www/atlas.lit-ui-router.dev/data/census-plate.json</code>, written by <code>generator/census-plate.mjs</code> from <a href="${HOME.dry}"><code>turbo run ${R.pipeline} --dry=json</code></a> against a materialized, installed archive of the ref (${BASIS}). While sheet 12 reads that plate's cell codes and tallies, this sheet embeds the full <code>graphNodes</code> and <code>graphEdges</code> arrays verbatim—all ${fmt(R.nodes)} nodes as sorted <code>(package, task)</code> pairs and all ${fmt(R.edges)} edges as <code>[dependency, dependent]</code> index pairs, unaggregated—so the pointer walks the raw dry-run output directly. The build cross-checks both readings and throws if the node list and tally disagree on total nodes, real nodes, edges, or real edges.</p>
<p><strong>The phantom shroud reveals the scaffolding without moving a node.</strong> A <em>real</em> node resolves to a command; a <em>phantom</em> resolves to <code>&lt;NONEXISTENT&gt;</code>, a stub turbo mints so a <code>^task</code> chain has an anchor in that package. The default view shows the real subgraph alone—${R.real} nodes and ${R.realEdges} edges joining them. Toggling <code>PHANTOM SHROUD</code> reveals the other ${fmt(SHROUD_N)} nodes and ${fmt(SHROUD_E)} edges in faint stroke, rendering sheet 12's ${PCT}% share of <a href="${HOME.graph}"><code>--graph</code></a> scaffolding directly. The layout stays fixed while the shroud toggles on and off.</p>
<p><strong>Positions are computed at build time, so the graph never shifts.</strong> Rows list the ${R.pkgs} packages in sheet 12's block order (publishable, apps, docs and examples, tools, and root), so both plates read down the page identically. Columns list the ${R.cols} task names ranked by the longest dependency depth any node in that column reaches, sorting the graph into its real stages—gather, emit, check, prove, and roll-up—from the edge list rather than a hand-written table. Coordinates are computed at build time and rendered with <a href="${HOME.preset}">Cytoscape <code>preset</code></a> without physics, so every node lands in the same place on every load. ${WORD[R.allPhantomCols.length] ?? R.allPhantomCols.length} column heads draw in red because zero nodes in them run a command (<code>${R.allPhantomCols.join('</code>, <code>')}</code>); those columns stay hidden in the default view.</p>
<p><strong>Real tasks draw as roofed sheds; placeholders draw as empty plots.</strong> Two house-recipe skins render the cells: the structural frame draws first under a semi-opaque wall wash so the frame reads through and the themed body tints the sprite. A real task is a roofed works shed with a lit door; a phantom is a dashed empty plot with no wall or roof, distinct at any zoom. Both light and dark palettes are baked at build time and swap with the page theme.</p>
<p><strong>Real work clusters cleanly when the shroud is off.</strong> Sheet 12 states the phantom share as a ratio; this view shows its geometry. With the shroud off, the ${R.real} real tasks cluster into dense columns and the ${R.realEdges} real edges can be traced individually—the deepest real-node run spans ${R.realChain} build steps from <code>${REAL_RUN.first}</code> to <code>${REAL_RUN.last}</code>. With the shroud on, that structure disappears beneath ${fmt(R.nodes)} nodes and ${fmt(R.edges)} edges of scaffolding. Hover or tap any cell to inspect its package, task, command status, cacheability (${R.cacheFalse} nodes here are <a href="${HOME.cache}"><code>cache:false</code></a>, confirming sheet 12's finding that uncacheable tasks stay outside <code>ci:*</code>), in- and out-degree in both readings, and full dependency lists.</p>
<p><strong>What is editorial and what comes from the plate.</strong> Row-block grouping, cell pitch, sprite art, colors, the restroked <a href="${HOME.lucide}">Lucide</a> glyphs (ISC) on controls and panel heads, and this prose are editorial. Every node, edge, column rank, count, and name comes from the plate.</p>`;

export const sheet12i = {
  num: '12i',
  id: 'register-interactive',
  rev: 'A',
  title: 'THE REGISTER, WALKED',
  scale: 'PR CI GRAPH',
  form: 'INTERACTIVE REGISTER',
  sub: `ALTITUDE 3¼ — sheet 12's plate, live under the pointer · the whole ${R.pipeline} graph carried node by node · ${fmt(R.nodes)} nodes · ${R.real} run a command · ${fmt(R.edges)} edges · ${R.realEdges} join two real tasks · ${BASIS}`,
  caption: `The default view draws only the ${R.real} pull-request CI tasks that run a command and the ${R.realEdges} edges between them. Toggling PHANTOM SHROUD floods in the other ${fmt(SHROUD_N)} placeholders and ${fmt(SHROUD_E)} edges on the same layout, making sheet 12's ${PCT}% phantom share visible.`,
  notes: NOTES,
  key: KEY,
};

export function register12iSection() {
  return `<section class="sheet rg" id="sheet-${sheet12i.num}" aria-label="Sheet ${sheet12i.num}: ${sheet12i.title}">
  <div class="sheet-head"><span class="proj">${PROJECT_MARK} — INTERACTIVE PLATE</span><span class="shno">SHEET ${sheet12i.num} / ${TOTAL}</span></div>
  <h1 class="sheet-title">${articleTitle(sheet12i.title)}</h1>
  <p class="sheet-sub">${sheet12i.sub}</p>
  ${registerLane()}
  <figure><figcaption><span class="figno">FIG. ${sheet12i.num}</span>${sheet12i.caption}</figcaption></figure>
  <div class="notes-grid">
    <div class="notes">
      <h3>GENERAL NOTES</h3>
      ${sheet12i.notes}
    </div>
    <div class="keyblock">
      <h3>KEY</h3>
      <table>${sheet12i.key}</table>
      ${titleBlock(sheet12i)}
    </div>
  </div>
</section>`;
}
