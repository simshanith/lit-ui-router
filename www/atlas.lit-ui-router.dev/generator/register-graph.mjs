// SHEET 12i — THE REGISTER, INTERACTIVE: sheet 12's punchcard, stood up and
// walkable.  The data model is www/atlas.lit-ui-router.dev/data/census-plate.json's own
// `graphNodes` / `graphEdges` — the complete `ci` task graph as turbo emitted
// it, one (package, task) node per line and one [dependency, dependent] index
// pair per edge, nothing aggregated — shipped to the page VERBATIM as a JSON
// island.  Layout is computed here, not in the browser: columns are task names
// ranked by their longest dependency depth, rows are packages in sheet 12's own
// block order, and cytoscape draws the result with `preset` — no physics, so
// the picture is identical on every load.
//
// The hero interaction is the PHANTOM SHROUD.  The default view is the REAL
// subgraph alone: the tasks that run a command and the edges that join two of
// them.  Tick the box and the placeholders flood in faint — the 70% of this
// graph that runs nothing, drawn rather than asserted.
import { readFileSync } from 'node:fs';
import { LANE_KEYS_JS, LANE_TOUCH_JS, PLATE_FOCUS_JS } from './focus.mjs';
import { glyph } from './icons.mjs';
import { basisStrip, laneCss, laneHints, LANE_TOK_JS } from './lane-chrome.mjs';
import { PALETTES } from './sprites.mjs';
import { CYTOSCAPE_URL } from './pipeline-graph.mjs';

export const REV = 'A';

const PLATE = JSON.parse(readFileSync(new URL('../data/census-plate.json', import.meta.url), 'utf8'));

const PIPE = PLATE.graph;
if (!PIPE) throw new Error('register-graph: www/atlas.lit-ui-router.dev/data/census-plate.json carries no `graph` field — re-run generator/census-plate.mjs');
const CI = PLATE.pipelines?.[PIPE];
if (!CI) throw new Error(`register-graph: pipeline ${PIPE} is missing from www/atlas.lit-ui-router.dev/data/census-plate.json`);
const NODES = PLATE.graphNodes;
const EDGES = PLATE.graphEdges;

// The plate must agree with itself: the walked graph and the counted one are
// two readings of the same dry-run, and a mismatch means a half-refreshed plate.
const REAL_N = NODES.filter((n) => n.real).length;
const REAL_E = EDGES.filter(([a, b]) => NODES[a].real && NODES[b].real).length;
for (const [what, got, want] of [
  ['nodes', NODES.length, CI.nodes], ['real nodes', REAL_N, CI.real],
  ['edges', EDGES.length, CI.edges], ['real edges', REAL_E, CI.realEdges],
]) {
  if (got !== want) throw new Error(`register-graph: the ${PIPE} node/edge list has ${got} ${what}, the ${PIPE} tally says ${want} — re-run generator/census-plate.mjs`);
}

// the deepest run counted in real nodes (census-plate's realChain), read back off the edge list
const DEPS = NODES.map(() => []);
for (const [a, b] of EDGES) DEPS[b].push(a);
const RUN_MEMO = new Map();
const realRun = (i) => {
  if (RUN_MEMO.has(i)) return RUN_MEMO.get(i);
  let best = [];
  for (const d of DEPS[i]) { const r = realRun(d); if (r.length > best.length) best = r; }
  const out = NODES[i].real ? [...best, i] : best;
  RUN_MEMO.set(i, out);
  return out;
};
const RUN = NODES.map((_, i) => realRun(i)).reduce((a, r) => (r.length > a.length ? r : a), []);
if (RUN.length !== CI.realChain) throw new Error(`register-graph: the deepest real run reads ${RUN.length}, the plate's realChain says ${CI.realChain}`);
if (!RUN.every((i) => /^build(:types)?$/.test(NODES[i].task))) throw new Error('register-graph: the deepest real run is no longer build steps alone — re-word sheets 12 and 12i');
const runId = (i) => `${NODES[i].pkg}#${NODES[i].task}`;
export const REAL_RUN = { length: RUN.length, first: runId(RUN[0]), last: runId(RUN.at(-1)) };

const TURBO = PLATE.wasAssociatedWith?.find((a) => a.startsWith('turbo '));
if (!TURBO) throw new Error('register-graph: www/atlas.lit-ui-router.dev/data/census-plate.json carries no turbo version in wasAssociatedWith');

const fmt = (v) => v.toLocaleString('en-US');
const PHANTOM_PCT = ((NODES.length - REAL_N) / NODES.length) * 100;

// ---- adjacency + depth ----------------------------------------------------
const deps = NODES.map(() => []);
for (const [a, b] of EDGES) deps[b].push(a);

const depth = new Array(NODES.length).fill(-1);
const depthOf = (i) => {
  if (depth[i] >= 0) return depth[i];
  depth[i] = 0;                                   // cycle guard, as in the probe
  let best = 0;
  for (const d of deps[i]) best = Math.max(best, depthOf(d) + 1);
  depth[i] = best;
  return best;
};
NODES.forEach((_, i) => depthOf(i));

// ---- columns: one per task name, ranked by how deep the graph carries it ---
const COLMAP = new Map();
NODES.forEach((n, i) => {
  const c = COLMAP.get(n.task) ?? { name: n.task, rank: 0, nodes: 0, real: 0 };
  c.rank = Math.max(c.rank, depth[i]);
  c.nodes += 1;
  if (n.real) c.real += 1;
  COLMAP.set(n.task, c);
});
const COLS = [...COLMAP.values()].sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
const colIndex = new Map(COLS.map((c, i) => [c.name, i]));

// ---- rows: sheet 12's own block rule, so the two plates read the same way --
const APP_ORDER = ['sample-app-shared', 'sample-app-routes', 'sample-app-lit-vanilla', 'sample-app-lit-mobx', 'sample-app-lit-effect', 'sample-app-lit-signals', 'sample-app-lit-runtime', 'sample-app-lit-e2e'];
const BLOCKS = [
  { label: 'PACKAGES/ — THE PRODUCT', test: (p) => !p.startsWith('@tools/') && !p.startsWith('@www/') && !p.startsWith('sample-app-') && p !== 'examples' && p !== '//' },
  { label: 'APPS/ — SAMPLE + E2E', test: (p) => p.startsWith('sample-app-'), order: APP_ORDER },
  { label: 'DOCS + EXAMPLES', test: (p) => p.startsWith('@www/') || p === 'examples' },
  { label: 'TOOLS/ — INSTRUMENTS', test: (p) => p.startsWith('@tools/') },
  { label: 'ROOT //', test: (p) => p === '//' },
];
const PKGS = [...new Set(NODES.map((n) => n.pkg))];
const GROUPS = BLOCKS.map((b) => {
  const rank = (v) => ((b.order?.indexOf(v) ?? -1) < 0 ? Number.MAX_SAFE_INTEGER : b.order.indexOf(v));
  return { label: b.label, members: PKGS.filter(b.test).sort((a, c) => rank(a) - rank(c) || a.localeCompare(c)) };
}).filter((g) => g.members.length);
{
  const placed = GROUPS.flatMap((g) => g.members);
  const miss = PKGS.filter((p) => !placed.includes(p));
  if (miss.length) throw new Error(`register-graph: no row block accepts ${miss.join(', ')}`);
}

// ---- geometry -------------------------------------------------------------
const CP = 36;               // column pitch
const RP = 30;               // row pitch
const GAP = 22;              // air between row blocks
const NODE = 23;
const X0 = 0;
const HEADER_Y = -78;        // task names, rotated to read upward
const rowY = new Map();
const BANDS = [];
{
  let y = 0;
  for (const g of GROUPS) {
    BANDS.push({ label: `${g.label} ×${g.members.length}`, y: y - 17 });
    for (const p of g.members) { rowY.set(p, y); y += RP; }
    y += GAP;
  }
}
const xOf = (n) => X0 + colIndex.get(n.task) * CP;
const XY = NODES.flatMap((n) => [xOf(n), rowY.get(n.pkg)]);
const WIDTH = (COLS.length - 1) * CP;
const BOTTOM = Math.max(...rowY.values());

const LAYOUT = {
  xy: XY,
  node: NODE,
  cols: COLS.map((c, i) => ({ name: c.name, x: X0 + i * CP, y: HEADER_Y, real: c.real, nodes: c.nodes })),
  rows: [...rowY].map(([pkg, y]) => ({ pkg, y, x: X0 - 26, real: NODES.filter((n) => n.pkg === pkg && n.real).length })),
  bands: BANDS.map((b) => ({ ...b, x: X0 - 26 })),
  foot: { x: X0 + WIDTH / 2, y: BOTTOM + 54 },
};

// ---- sprite skins ---------------------------------------------------------
// The house recipe (INITIATIVES.md sprite note, and generator/sprites.mjs):
// the girding frame is drawn FIRST and a semi-opaque wall washed over it, so
// the frame reads through and the themed node body tints the building.  The
// palettes are sprites.mjs's own — one ink, imported, never restated.

function skins(p) {
  const line = (x1, y1, x2, y2, stroke, w = 1, dash = '') =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  const rect = (x, y, w, h, fill, stroke = 'none', sw = 1.4, dash = '') =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  const girder = (x, y, w, h, cols, rows) => {
    let s = '';
    for (let i = 1; i < cols; i += 1) s += line(x + (w * i) / cols, y, x + (w * i) / cols, y + h, p.soft, 1.1);
    for (let j = 1; j < rows; j += 1) s += line(x, y + (h * j) / rows, x + w, y + (h * j) / rows, p.soft, 1.1);
    return s;
  };
  const shell = (x, y, w, h, c, r) =>
    girder(x, y, w, h, c, r) + rect(x, y, w, h, p.wall) + rect(x, y, w, h, 'none', p.ink, 2);

  return {
    // a task that runs a command: a works shed, girded, walled, roofed, lit
    'task-real': shell(9, 17, 30, 24, 3, 2)
      + `<polygon points="6,17 24,6 42,17" fill="${p.roof}" stroke="${p.ink}" stroke-width="2" stroke-linejoin="round"/>`
      + rect(20, 29, 8, 12, p.accent, p.ink, 1.6)
      + line(6, 42.5, 42, 42.5, p.faint, 1.6),
    // a placeholder: the plot is surveyed and nothing was ever built on it —
    // frame only, no wall, so it can never be mistaken for work
    'task-phantom': rect(9, 17, 30, 24, 'none', p.faint, 1.8, '3 3')
      + line(9, 29, 39, 29, p.faint, 1.2, '3 3')
      + line(24, 17, 24, 41, p.faint, 1.2, '3 3')
      + line(6, 42.5, 42, 42.5, p.faint, 1.4, '3 3'),
  };
}

const uri = (body) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">${body}</svg>`)}`;
const SKINS = Object.fromEntries(Object.entries(PALETTES).map(([t, p]) =>
  [t, Object.fromEntries(Object.entries(skins(p)).map(([k, b]) => [k, uri(b)]))]));
const skinSvg = (k, theme) => `<svg viewBox="0 0 48 48" width="24" height="24" aria-hidden="true">${skins(PALETTES[theme])[k]}</svg>`;

const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

// ---------------------------------------------------------------------------
const CSS = laneCss('rg', 'break-all') + `
.rg-ctl label.on { color: var(--accent); }
.rg-info .red { color: var(--red); }
`;

// Written without template placeholders on purpose: this is emitted inside one,
// and every byte of data reaches it through the JSON islands.
const INIT = `
(function () {
$$FOCUS  // The cytoscape tag is deferred; deferred scripts run BEFORE DOMContentLoaded,
  // so boot there rather than probing the global during parse.
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
  function boot() {
  var stage = document.getElementById('rg-cy');
  var info = document.getElementById('rg-info');
  if (!stage || !info) return;
  if (typeof cytoscape === 'undefined') {
    info.innerHTML = '\\u003ch3\\u003eTHE REGISTER\\u003c/h3\\u003e\\u003cp class="hint"\\u003eCytoscape did not load, so the '
      + 'walkable graph is unavailable here. Sheet 12 draws the same measurement as a static plate, '
      + 'and www/atlas.lit-ui-router.dev/data/census-plate.json carries every node and edge.\\u003c/p\\u003e';
    return;
  }
  var G = JSON.parse(document.getElementById('rg-graph').textContent);
  var L = JSON.parse(document.getElementById('rg-layout').textContent);
  var N = G.nodes, E = G.edges;

  var deps = N.map(function () { return []; });
  var uses = N.map(function () { return []; });
  E.forEach(function (e) { deps[e[1]].push(e[0]); uses[e[0]].push(e[1]); });
  var nid = function (i) { return N[i].pkg + '#' + N[i].task; };

  function dark() {
    var t = document.documentElement.getAttribute('data-theme');
    if (t) return t === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
${LANE_TOK_JS}
  function pal() {
    return { ink: col('--ink'), soft: col('--ink-soft'), faint: col('--ink-faint'), accent: col('--accent'),
      paper: col('--paper'), paper2: col('--paper-2'), line: col('--edge'), red: col('--red'),
      data: tok('--data') || '"Barlow Semi Condensed", sans-serif' };
  }
  var skins = function () { return L.skins[dark() ? 'dark' : 'light']; };

  // the url names a cell as pkg#task, never by its index
  var pinIds = {};
  // the placeholders stay out of the graph until the shroud is on, and their wires are painted, never elements
  var els = [], ghosts = [], ghostWires = [], wiresOf = N.map(function () { return []; });
  N.forEach(function (n, i) {
    var key = n.real ? 'task-real' : 'task-phantom';
    pinIds[nid(i)] = 'n' + i;
    (n.real ? els : ghosts).push({ data: { id: 'n' + i, i: i, key: nid(i), kind: n.real ? 'real' : 'phantom', sprite: skins()[key], skey: key },
      position: { x: L.xy[i * 2], y: L.xy[i * 2 + 1] },
      classes: n.real ? 'cell real' : 'cell phantom' });
  });
  E.forEach(function (e, k) {
    var both = N[e[0]].real && N[e[1]].real;
    if (both) els.push({ data: { id: 'e' + k, source: 'n' + e[0], target: 'n' + e[1] }, classes: 'wire real' });
    else { ghostWires.push(e); wiresOf[e[0]].push(k); wiresOf[e[1]].push(k); }
  });
  L.cols.forEach(function (c, i) {
    (c.real ? els : ghosts).push({ data: { id: 'c' + i, label: c.name, real: c.real }, position: { x: c.x, y: c.y },
      classes: 'head' + (c.real ? '' : ' phantom') });
  });
  L.rows.forEach(function (r, i) {
    els.push({ data: { id: 'r' + i, label: r.pkg }, position: { x: r.x, y: r.y }, classes: 'rowlabel' });
  });
  L.bands.forEach(function (b, i) {
    els.push({ data: { id: 'b' + i, label: b.label }, position: { x: b.x, y: b.y }, classes: 'band' });
  });
  els.push({ data: { id: 'foot', label: L.footLabel }, position: { x: L.foot.x, y: L.foot.y }, classes: 'band foot' });

  function style(c) {
    return [
      { selector: 'node.cell', style: { 'background-color': c.paper, 'background-image': 'data(sprite)',
        'background-fit': 'contain', 'background-clip': 'none', 'border-width': 1, 'border-color': c.line,
        shape: 'round-rectangle', width: L.node, height: L.node, label: '', 'overlay-opacity': 0 } },
      { selector: 'node.cell.phantom', style: { 'background-color': c.paper2, 'border-color': c.faint, opacity: 0.4 } },
      { selector: 'node.head', style: { 'background-opacity': 0, 'border-width': 0, label: 'data(label)',
        'text-valign': 'center', 'text-halign': 'center', 'text-rotation': -Math.PI / 2, 'text-margin-y': 0,
        'font-family': c.data, 'font-size': 13, color: c.ink,
        width: 1, height: 1, events: 'no' } },
      { selector: 'node.head.phantom', style: { color: c.red } },
      { selector: 'node.rowlabel', style: { 'background-opacity': 0, 'border-width': 0, label: 'data(label)',
        'text-valign': 'center', 'text-halign': 'left', 'text-margin-x': -4,
        'font-family': c.data, 'font-size': 13, color: c.soft,
        width: 1, height: 1, events: 'no' } },
      { selector: 'node.band', style: { 'background-opacity': 0, 'border-width': 0, label: 'data(label)',
        'text-valign': 'center', 'text-halign': 'left', 'text-margin-x': -4,
        'font-family': c.data, 'font-size': 13.5, color: c.accent,
        width: 1, height: 1, events: 'no' } },
      { selector: 'node.foot', style: { 'text-halign': 'center', 'text-margin-x': 0, color: c.soft, 'font-size': 14 } },
      { selector: 'node.rowtag', style: { 'background-opacity': 0, 'border-width': 0, label: 'data(label)',
        'text-valign': 'center', 'text-halign': 'right', 'font-family': c.data, 'font-size': 12, color: c.accent,
        'text-background-color': c.paper, 'text-background-opacity': 0.92, 'text-background-padding': 2,
        width: 1, height: 1, events: 'no' } },
      { selector: 'edge', style: { 'curve-style': 'straight', 'target-arrow-shape': 'triangle',
        'arrow-scale': 0.5, width: 1, 'line-color': c.soft, 'target-arrow-color': c.soft, opacity: 0.55 } },
      { selector: 'edge.phantom', style: { width: 0.6, 'line-color': c.faint, 'target-arrow-shape': 'none',
        opacity: 0.18 } },
      { selector: '.dim', style: { opacity: 0.15 } },
      { selector: 'node.lit', style: { 'border-width': 2.4, 'border-color': c.accent, opacity: 1 } },
      { selector: 'node.pick', style: { 'border-width': 3, 'border-color': c.red, opacity: 1 } },
      { selector: 'edge.lit', style: { opacity: 1, width: 2.2, 'line-color': c.accent,
        'target-arrow-color': c.accent, 'target-arrow-shape': 'triangle' } },
      { selector: '.small', style: { label: '' } }
    ];
  }

  var cy = cytoscape({ container: stage, elements: els, style: style(pal()), layout: { name: 'preset' },
    minZoom: 0.12, maxZoom: 3.4, autoungrabify: true });
  // The stage keeps a handle on its own graph. Nothing on the page reads it;
  // generator/thumbs.mjs does, to re-lay this lane into the portrait window of
  // a cover card before photographing it — a landscape slice read as a corner.
  stage.__cy = cy;

  // a label under 6.5 css px on screen is dropped rather than drawn as fuzz
  var sizing = 0;
  function floorLabels() {
    sizing = 0;
    var z = cy.zoom();
    cy.batch(function () {
      cy.nodes('.head, .rowlabel, .band').forEach(function (n) { n.toggleClass('small', n.numericStyle('font-size') * z < 6.5); });
    });
  }
  cy.on('zoom', function () { if (!sizing) sizing = requestAnimationFrame(floorLabels); });
  floorLabels();

  var shroud = false, ghost = null, dimmed = false;
  // the shroud's wires never move, so one canvas under the graph strokes them all each frame
  var under = document.createElement('canvas'), ink = under.getContext('2d'), faint = pal().faint;
  under.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  if (getComputedStyle(stage).position === 'static') stage.style.position = 'relative';
  stage.insertBefore(under, stage.firstChild);
  function paintWires() {
    var r = window.devicePixelRatio || 1, w = Math.round(cy.width() * r), h = Math.round(cy.height() * r);
    if (under.width !== w || under.height !== h) { under.width = w; under.height = h; }
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.clearRect(0, 0, w, h);
    if (!shroud) return;
    var z = cy.zoom(), pan = cy.pan(), xy = L.xy;
    ink.setTransform(r * z, 0, 0, r * z, r * pan.x, r * pan.y);
    ink.strokeStyle = faint;
    ink.lineWidth = 0.6;
    ink.globalAlpha = dimmed ? 0.15 : 0.18;
    for (var k = 0; k < ghostWires.length; k++) {
      var a = ghostWires[k][0] * 2, b = ghostWires[k][1] * 2;
      ink.beginPath();
      ink.moveTo(xy[a], xy[a + 1]);
      ink.lineTo(xy[b], xy[b + 1]);
      ink.stroke();
    }
  }
  cy.on('render resize', paintWires);
  function applyShroud() {
    cy.batch(function () {
      if (!shroud) { if (ghost) ghost.remove(); }
      else if (ghost) ghost.restore();
      else ghost = cy.add(ghosts);
    });
    paintWires();
    floorLabels();
    cy.fit(cy.elements(':visible').not('.rowtag'), 26);
  }
  applyShroud();

  var IDLE = '\\u003ch3\\u003e' + L.glyphs.rest + 'THE REGISTER\\u003c/h3\\u003e\\u003cp class="hint"\\u003e' + L.idle + '\\u003c/p\\u003e';
  function field(k, v) { return '\\u003cspan class="f"\\u003e' + k + '\\u003c/span\\u003e' + v; }
  function list(k, arr, cap) {
    if (!arr.length) return '';
    var shown = arr.slice(0, cap);
    var more = arr.length - shown.length;
    return '\\u003cspan class="f"\\u003e' + k + '\\u003c/span\\u003e\\u003cul\\u003e\\u003cli\\u003e'
      + shown.join('\\u003c/li\\u003e\\u003cli\\u003e')
      + (more ? '\\u003c/li\\u003e\\u003cli\\u003e+ ' + more + ' more' : '')
      + '\\u003c/li\\u003e\\u003c/ul\\u003e';
  }
  function describe(i) {
    var n = N[i];
    var inR = deps[i].filter(function (j) { return N[j].real; });
    var outR = uses[i].filter(function (j) { return N[j].real; });
    var h = '\\u003ch3\\u003e' + nid(i) + '\\u003c/h3\\u003e';
    h += field('PACKAGE', n.pkg);
    h += field('TASK', n.task);
    h += field('KIND', n.real ? 'command-bearing — this runs'
      : '\\u003cspan class="red"\\u003ephantom placeholder — command \\u003cspan class="nw"\\u003e"&lt;NONEXISTENT&gt;"\\u003c/span\\u003e\\u003c/span\\u003e');
    h += field('CACHE', n.cacheFalse ? 'cache: false — a hit would be wrong' : 'cacheable');
    h += field(L.glyphs.degree + 'DEGREE', 'in ' + deps[i].length + ' · out ' + uses[i].length
      + '  (real: in ' + inR.length + ' · out ' + outR.length + ')');
    h += list(L.glyphs.waits + 'DEPENDS ON', deps[i].map(nid).sort(), 14);
    h += list(L.glyphs.out + 'REQUIRED BY', uses[i].map(nid).sort(), 8);
    return h;
  }

  // the lettering never dims; the painted wires dim with the cells
  var DIMS = 'node.cell, edge.real';
  var lit = cy.collection(), strung = cy.collection();
  function undim() {
    if (!dimmed) return;
    cy.batch(function () { cy.elements('.dim').removeClass('dim'); lit.removeClass('lit pick'); strung.remove(); });
    dimmed = false;
    lit = strung = cy.collection();
  }
  // a cell's own shroud wires join the graph only while it is lit
  function string(i) {
    return shroud ? wiresOf[i].map(function (k) {
      return { data: { id: 'e' + k, source: 'n' + E[k][0], target: 'n' + E[k][1] }, classes: 'wire phantom' };
    }) : [];
  }
  function clear() { undim(); info.innerHTML = IDLE; }
  function focus(node) {
    if (!node.hasClass('cell')) return;
    var hood;
    // only the cells and wires entering or leaving the lit neighbourhood are restyled
    cy.batch(function () {
      strung.remove();
      strung = cy.add(string(node.data('i')));
      hood = node.closedNeighborhood();
      if (dimmed) lit.difference(hood).removeClass('lit pick').filter(DIMS).addClass('dim');
      else cy.elements(DIMS).difference(hood).addClass('dim');
      hood.removeClass('dim pick').addClass('lit');
      node.removeClass('lit').addClass('pick');
    });
    dimmed = true;
    lit = hood;
    info.innerHTML = describe(node.data('i'));
  }
  // hover previews over the pin; a tap pins, and the pinned cell or the ground clears it
  var pinned = null;
  function show(node) { if (node) focus(node); else clear(); setTag(node); }
  // the pinned row's name rides the canvas's left edge, however far its row label lies
  var rowOf = {}, rowY = {}, colOf = {};
  L.rows.forEach(function (r, i) { rowOf[r.pkg] = 'r' + i; rowY[r.pkg] = r.y; });
  L.cols.forEach(function (c, i) { colOf[c.name] = 'c' + i; });
  function placeTag() {
    var t = cy.getElementById('rowtag');
    if (!t.length) return;
    var z = cy.zoom();
    t.position({ x: (-cy.pan().x + 8) / z, y: t.data('y') });
    t.style('font-size', 12 / z);
  }
  function setTag(node) {
    var t = cy.getElementById('rowtag'), pkg = node ? N[node.data('i')].pkg : null;
    if (t.length && t.data('label') === pkg) return;
    cy.remove(t);
    if (!pkg) return;
    cy.add({ data: { id: 'rowtag', label: pkg, y: rowY[pkg] }, position: { x: 0, y: rowY[pkg] }, classes: 'rowtag' });
    placeTag();
  }
  cy.on('viewport', placeTag);
  function tap(node) {
    var next = node && pinned && node.same(pinned) ? null : node;
    if (next === pinned) return;
    pinned = next;
    show(pinned);
    atlasFocusPush(stage, pinned ? pinned.data('key') : null);
  }
  // a url or keyboard pin brings its neighbourhood in, held between 0.7 and 1.2; a clear returns to the whole register
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // centre the hood at a zoom it fits, keep the pin 64px inside, and never show more than 48px of paper past the graph
  function frameOn(pin, hood, all, floor) {
    var W = cy.width(), H = cy.height(), bb = hood.boundingBox(), g = all.boundingBox();
    var p = pin.isNode() ? pin.position() : pin.midpoint();
    var z = Math.max(floor, Math.min(1.2, (W - 96) / bb.w, (H - 96) / bb.h));
    var x = W / 2 - z * (bb.x1 + bb.w / 2), y = H / 2 - z * (bb.y1 + bb.h / 2);
    var px = x + z * p.x, py = y + z * p.y;
    x += Math.max(0, 64 - px) - Math.max(0, px - (W - 64));
    y += Math.max(0, 64 - py) - Math.max(0, py - (H - 64));
    if (z * g.w > W - 96) x = Math.min(48 - z * g.x1, Math.max(W - 48 - z * g.x2, x));
    if (z * g.h > H - 96) y = Math.min(48 - z * g.y1, Math.max(H - 48 - z * g.y2, y));
    return { zoom: z, pan: { x: x, y: y } };
  }
  function frame(node, now) {
    var ms = reduced || now ? 0 : 260, all = cy.elements(':visible').not('.rowtag');
    cy.stop(true);
    if (!node) { cy.animate({ fit: { eles: all, padding: 26 }, duration: ms }); return; }
    var n = N[node.data('i')];
    var hood = node.closedNeighborhood().filter(':visible')
      .union(cy.getElementById(rowOf[n.pkg])).union(cy.getElementById(colOf[n.task]));
    cy.animate(Object.assign(frameOn(node, hood, all, 0.7), { duration: ms }));
  }
  function steer(node) {
    var was = pinned;
    tap(node);
    if (pinned !== was) frame(pinned);
  }
  function apply(key) {
    var id = key ? pinIds[key] : null;
    // a pinned placeholder floods the shroud in
    if (id && !shroud && !N[+id.slice(1)].real) setShroud(true);
    var node = id ? cy.getElementById(id) : null;
    if (node === pinned || (node && pinned && node.same(pinned))) return;
    pinned = node;
    show(pinned);
    frame(pinned);
  }
  // a pointer crossing from one cell to the next restyles once, not twice
  var leaving = 0;
  cy.on('mouseover', 'node', function (e) {
    if (!e.target.hasClass('cell')) return;
    cancelAnimationFrame(leaving);
    focus(e.target);
  });
  cy.on('mouseout', 'node', function () {
    cancelAnimationFrame(leaving);
    leaving = requestAnimationFrame(function () { show(pinned); });
  });
  cy.on('tap', function (e) {
    if (e.target === cy) { if (pinned) steer(null); }
    else if (e.target.hasClass('cell')) tap(e.target);
  });
  clear();

  document.getElementById('rg-fit').addEventListener('click', function () { cy.fit(cy.elements(':visible').not('.rowtag'), 26); });
  var box = document.getElementById('rg-shroud');
  function setShroud(on) {
    shroud = box.checked = on;
    undim();
    if (!on && pinned && pinned.hasClass('phantom')) { pinned = null; atlasFocusPush(stage, null); }
    applyShroud();
    show(pinned);
    box.parentNode.classList.toggle('on', shroud);
    document.getElementById('rg-hint').innerHTML = shroud ? L.hintShroud : L.hintReal;
  }
  box.addEventListener('change', function (e) { setShroud(e.target.checked); });
  show(null);
  apply(atlasFocusHost(stage, apply));
  atlasLaneKeys(stage, function () { return cy.nodes('.cell:visible'); }, function () { return pinned; }, steer);
  atlasLaneTouch(stage, cy, function () { cy.fit(cy.elements(':visible').not('.rowtag'), 26); }, function () { frame(pinned, true); });

  function repaint() {
    var s = skins();
    cy.batch(function () {
      cy.nodes('.cell').forEach(function (n) { n.data('sprite', s[n.data('skey')]); });
      if (ghost) ghost.nodes('.cell').forEach(function (n) { n.data('sprite', s[n.data('skey')]); });
      else ghosts.forEach(function (g) { if (g.data.skey) g.data.sprite = s[g.data.skey]; });
    });
    faint = pal().faint;
    cy.style(style(pal()));
  }
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repaint);
  new MutationObserver(repaint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }
})();
`;

export const REGISTER = {
  pipeline: PIPE,
  nodes: NODES.length,
  real: REAL_N,
  edges: EDGES.length,
  realEdges: REAL_E,
  cols: COLS.length,
  allPhantomCols: COLS.filter((c) => c.real === 0).map((c) => c.name),
  pkgs: PKGS.length,
  phantomPct: PHANTOM_PCT,
  ref: PLATE.ref,
  sha: PLATE.sha,
  commitDate: PLATE.commitDate.slice(0, 10),
  turbo: TURBO,
  deepest: CI.chain,
  realChain: CI.realChain,
  cacheFalse: NODES.filter((n) => n.cacheFalse).length,
  fmt,
};

// ---------------------------------------------------------------------------
export function registerLane() {
  // Lucide: move on DRAG TO PAN, mouse on SCROLL TO ZOOM
  const HINT_REAL = `REAL SUBGRAPH · ${laneHints(`<span class="nw">${glyph('move')}DRAG TO PAN</span> <span class="nw">${glyph('mouse')}SCROLL TO ZOOM</span>`)}`;
  const island = {
    ...LAYOUT,
    skins: SKINS,
    // Lucide on the panel heads: the card's own subject (register) at rest,
    // arrow-down-up on DEGREE, hourglass on DEPENDS ON — what the task waits
    // on — and arrow-up-from-line on REQUIRED BY
    glyphs: {
      rest: glyph('ic-register'),
      degree: glyph('arrow-down-up'),
      waits: glyph('hourglass'),
      out: glyph('arrow-up-from-line'),
    },
    footLabel: `${fmt(NODES.length)} NODES · ${REAL_N} RUN A COMMAND · ${fmt(EDGES.length)} EDGES · ${REAL_E} JOIN TWO REAL TASKS`,
    idle: 'Hover or tap any building to inspect its package, task, command status, and dependencies. '
      + `The default view shows the real subgraph alone—${REAL_N} command-bearing tasks and ${REAL_E} edges `
      + `joining them. Toggle PHANTOM SHROUD to flood in the other ${fmt(NODES.length - REAL_N)} placeholder `
      + 'nodes. Tapping pins a building into the URL; tap it again or tap the background to clear.',
    hintReal: HINT_REAL,
    hintShroud: `ALL ${fmt(NODES.length)} NODES · ${PHANTOM_PCT.toFixed(1)}% RUN NOTHING`,
  };
  const swatch = (k) => `<span class="sw sw-light">${skinSvg(k, 'light')}</span><span class="sw sw-dark">${skinSvg(k, 'dark')}</span>`;
  const legend = [
    ['task-real', 'a task that runs a command'],
    ['task-phantom', 'a placeholder — surveyed, never built'],
  ].map(([k, d]) => `<span class="lg">${swatch(k)}${d}</span>`).join('\n    ')
    + '\n    ' + [
      ['real→real edge', 'var(--ink-soft)', 'solid'],
      ['edge into the shroud', 'var(--ink-faint)', 'dashed'],
    ].map(([rel, col, st]) => `<span class="lg"><i style="border-top-color:${col};border-top-style:${st}"></i>${rel}</span>`).join('\n    ');

  return `<style>${CSS}</style>
<div class="rg-lane fillable"><button type="button" class="fill" data-fill aria-label="Enlarge this figure, or leave it"></button>
<div class="rg-bar">
  <div class="rg-legend">
    ${legend}
  </div>
  <div class="rg-ctl">
    <span id="rg-hint">${HINT_REAL}</span>
    <label><input type="checkbox" id="rg-shroud"> <span>${glyph('ghost')}PHANTOM SHROUD</span></label>
    <button type="button" id="rg-fit">${glyph('scan')}FIT</button>
  </div>
</div>
<div class="rg-stage">
  <div class="rg-cy" id="rg-cy" role="application" tabindex="0" aria-label="An interactive register of the pull-request CI task graph: ${PKGS.length} packages as rows against ${COLS.length} task names as columns, ordered by dependency depth. By default only the ${REAL_N} command-bearing tasks and the ${REAL_E} edges joining them are drawn; toggling the phantom shroud floods in the remaining ${fmt(NODES.length - REAL_N)} placeholder nodes and ${fmt(EDGES.length - REAL_E)} edges. With the graph focused, arrow keys step the pin through buildings and Escape clears it."></div>
  <aside class="rg-info" id="rg-info"></aside>
</div>
</div>
${basisStrip('rg', `<code>turbo run ${PIPE} --dry=json</code> against a materialized, installed archive of ${PLATE.ref} @ ${PLATE.sha} (commit <span class="nw">${PLATE.commitDate.slice(0, 10)}</span>) · ${TURBO} · all ${fmt(NODES.length)} nodes and ${fmt(EDGES.length)} edges read verbatim from <code>www/atlas.lit-ui-router.dev/data/census-plate.json</code>'s <code>graphNodes</code> / <code>graphEdges</code> and embedded unaggregated; columns ranked from those edges at build time and rendered with Cytoscape <code>preset</code>—no physics, so the layout is identical on every load.`)}
<script type="application/json" id="rg-graph">${json({ nodes: NODES, edges: EDGES })}</script>
<script type="application/json" id="rg-layout">${json(island)}</script>
<script defer src="${CYTOSCAPE_URL}"></script>
<script>${INIT.replace('$$FOCUS', () => PLATE_FOCUS_JS + LANE_KEYS_JS + LANE_TOUCH_JS)}</script>`;
}
