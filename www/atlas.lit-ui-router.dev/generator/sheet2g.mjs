import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { esc, txt, leader, keyRow, npmUrl, schedule, dayOf } from './helpers.mjs';
import { BRIDGE } from './bridge.mjs';
import { homeLink, homeOf } from './slice-homes.mjs';
import { sliceAnchor } from './slice-links.mjs';
import { brickKit, paintOrder } from './brick-iso.mjs';
import { BRICK_HUES } from './brick-hues.mjs';
import { assertPlots } from './iso-hidden.mjs';

const P = 's2g';

// ---- census: stands from census-machines.json, the bricks' mold from census-bricks.json ----
const PLATE = JSON.parse(readFileSync(new URL('../data/census-machines.json', import.meta.url), 'utf8'));
const BRICKS = JSON.parse(readFileSync(new URL('../data/census-bricks.json', import.meta.url), 'utf8'));
const fail = (msg) => { throw new Error(`sheet 2G: ${msg}`); };
const DOORS = JSON.parse(readFileSync(new URL('../data/census-doors.json', import.meta.url), 'utf8'));
if (PLATE.sha !== DOORS.sha) fail(`census-machines.json is at ${PLATE.sha} and census-doors.json at ${DOORS.sha}`);
if (PLATE.sha !== BRICKS.sha) fail(`census-machines.json is at ${PLATE.sha} and census-bricks.json at ${BRICKS.sha}`);
const COUNTED = `counted at ${PLATE.ref} @ ${PLATE.sha} (${PLATE.commitDate.slice(0, 10)})`;
const fmt = (v) => v.toLocaleString('en-US');
const WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const word = (n) => WORD[n] ?? fail(`no number word for ${n}; extend WORD`);
const Cap = (w) => w[0].toUpperCase() + w.slice(1);
const oxford = (xs) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}`);

const machine = (key) => PLATE.machines.find((m) => m.key === key) ?? fail(`census-machines.json names no ${key} machine`);
const CORE = machine('core'), RUNTIME = machine('runtime');

// ---- the family, numbered 1 to n in schedule order: strongest tie first, then by what the emitted js takes from core ----
const STANDS = ['both', 'value', 'types', 'either', 'machine', 'none'];
const FAMILY = PLATE.members.map((m) => {
  const b = BRICKS.rows.find((r) => r.name === m.name) ?? fail(`census-bricks.json has no ${m.name} row`);
  if (!STANDS.includes(m.stand)) fail(`${m.name} stands "${m.stand}", which the sheet has no ground for; seat the newcomer`);
  return { ...m, shape: b.shape.split('x').map(Number), courses: b.courses, sloc: b.sloc };
}).sort((a, b) => STANDS.indexOf(a.stand) - STANDS.indexOf(b.stand) || b.js.core.names.length - a.js.core.names.length || b.dts.core.files.length - a.dts.core.files.length || b.sloc - a.sloc)
  .map((m, i) => ({ ...m, n: i + 1 }));
const by = (stand) => FAMILY.filter((m) => m.stand === stand);
const part = (name) => FAMILY.find((m) => m.name === name) ?? fail(`${name} is not a published package`);
const NO = (name) => part(name).n;
const npmLink = (name, text = `<code>${name}</code>`) => `<a href="${npmUrl(PLATE.machines.find((m) => m.name === name)?.name ?? part(name).name)}">${text}</a>`;
const reaches = (m, key) => m.doors.filter((d) => (key ? d.js.includes(key) : !d.js.length));
for (const s of STANDS) if (by(s).length !== (PLATE.totals.stand[s] ?? 0)) fail(`${by(s).length} parts stand ${s} and the plate totals ${PLATE.totals.stand[s]}`);
const T = PLATE.totals;

// one package lies across the channel, one is the machine, and one holds no router
const only = (stand, what) => (by(stand).length === 1 ? by(stand)[0] : fail(`the drawing holds one part ${what}, and the plate stands [${by(stand).map((m) => m.name)}] there`));
const ACROSS = only('both', 'across the channel'), KIT = only('machine', 'as the machine'), LINT = only('none', 'on the lot');
if (KIT.name !== RUNTIME.name) fail(`${KIT.name} stands as the machine, not ${RUNTIME.name}`);
const RT_PEERS = FAMILY.filter((m) => m.peer.runtime.tie !== 'none');
if (RT_PEERS.map((m) => m.name).join() !== `${ACROSS.name},ui-router-registry` || RT_PEERS.some((m) => m.peer.runtime.tie !== 'optional' || m.peer.runtime.range !== ACROSS.peer.runtime.range || m.peer.core.tie !== 'required')) fail(`the copy says ${ACROSS.name} and the registry alone peer the runtime, optionally, at one range, and require core; the plate says [${RT_PEERS.map((m) => `${m.name} ${m.peer.runtime.tie} ${m.peer.runtime.range}`)}]`);

// ---- the plan, in studs: two equal grounds, a one-stud channel, a shelf beside both and past core's far edge, a lot in line with it ----
const U = 24;
const kit = brickKit({ U, p: P });
const { CRS, PT, SH } = kit;
const OX = 258, OY = 402, VW = 1400, VH = 872;
const SLAB = 5;
const GROUND = {
  core: { x: 0, y: -11, w: 12, d: 10 },
  runtime: { x: 0, y: 0, w: 12, d: 10 },
  shelf: { x: 16.5, y: -15.6, w: 3, d: 25.6 },
  lot: { x: 16.5, y: 12.5, w: 3, d: 5 },
};
const GROUND_OF = { both: 'core', value: 'core', types: 'core', either: 'shelf', none: 'lot' };
// a part's near-left stud and, when turned, its long side along x; a part whose stand moves to other ground throws below
const SEATS = {
  'lit-ui-router': { stand: 'both', x: 0, y: -3 },
  'ui-router-server': { stand: 'value', x: 5, y: -11 },
  'lit-ui-router-mobx': { stand: 'types', x: 9, y: -6 },
  'ui-router-navigation-location-plugin': { stand: 'types', x: 3, y: -3, turn: true },
  'ui-router-registry': { stand: 'types', x: 7, y: -3, turn: true },
  'ui-router-devtools': { stand: 'either', x: 17, y: -15.35 },
  'lit-ui-router-ssr': { stand: 'either', x: 17, y: -11.05 },
  'ui-router-otel': { stand: 'either', x: 17, y: -6.75 },
  'lit-ui-router-effect': { stand: 'either', x: 17.5, y: -3.45 },
  'lit-ui-router-signals': { stand: 'either', x: 17.5, y: -1.15 },
  'ui-router-mobx': { stand: 'either', x: 17.5, y: 1.15 },
  'ui-router-signals': { stand: 'either', x: 17.5, y: 3.45 },
  'ui-router-effect': { stand: 'either', x: 17, y: 5.75 },
  'eslint-plugin-lit-ui-router': { stand: 'none', x: 17, y: 13 },
};
const SEATED = FAMILY.filter((m) => m !== KIT).map((m) => {
  const s = SEATS[m.name] ?? fail(`no seat for ${m.name}; seat the newcomer`);
  if (s.stand !== m.stand) fail(`${m.name} is seated as ${s.stand} and the plate stands it ${m.stand}; move the brick`);
  const [w, d] = s.turn ? [m.shape[1], m.shape[0]] : m.shape;
  const g = GROUND[GROUND_OF[m.stand]];
  const deep = m.stand === 'both' ? GROUND.runtime.y + GROUND.runtime.d : g.y + g.d;
  if (s.x < g.x || s.y < g.y || s.x + w > g.x + g.w || s.y + d > deep) fail(`${m.name} overhangs its ground`);
  if (m.stand === 'both' && !(s.y < GROUND.core.y + GROUND.core.d && s.y + d > GROUND.runtime.y)) fail(`${m.name} does not reach both grounds`);
  return { ...m, x: s.x, y: s.y, w, d, z0: g === GROUND.core ? PT : SLAB };
});
assertPlots('2G', SEATED.map((m) => ({ n: m.n, name: m.name, part: 'brick', x: m.x, y: m.y, w: m.w, d: m.d })));
for (const name of Object.keys(SEATS)) if (!SEATED.some((m) => m.name === name)) fail(`a seat is kept for ${name}, which is not published`);

const at = (x, y, z = 0) => kit.pt(OX, OY, x * U, y * U, z);
const topOf = (m) => m.z0 + m.courses * CRS;
const covers = (gx, gy) => (i, j) => SEATED.some((m) => gx + i + 0.5 > m.x && gx + i + 0.5 < m.x + m.w && gy + j + 0.5 > m.y && gy + j + 0.5 < m.y + m.d);
const badge = (n, x, y, r = 8.5) => `<circle cx="${x}" cy="${y}" r="${r}" class="sk fp"/>${txt(x, +(y + 3.6).toFixed(1), String(n), 'lblb', 'middle', 'style="font-size:9.5px"')}`;
const DASH = '4 3';
const slab = (g) => kit.block(OX, OY, g.x * U, g.y * U, g.w * U, g.d * U, 0, SLAB, { edge: 'sks' });
const ground = (g, edge, named) => kit.plate(OX, OY, g.w, g.d, { x: g.x * U, y: g.y * U, edge, named, covered: covers(g.x, g.y) });
const brickOf = (m) => kit.brick(OX, OY, m.x * U, m.y * U, m.w, m.d, m.courses, { z0: m.z0, hue: BRICK_HUES[m.name] ?? null, edge: 'sk', studEdge: 'sks', dash: m.stand === 'types' ? DASH : '' });
const boxes = SEATED.map((m) => ({ x: m.x, y: m.y, w: m.w, d: m.d, z0: m.z0, h: m.courses * CRS }));
const bricks = paintOrder(boxes).map((i) => brickOf(SEATED[i])).join('\n');
// a badge stands in clear air above its roof's far corner
const BADGE_LIFT = 13 + SH;
const badges = SEATED.map((m) => { const [x, y] = at(m.x, m.y, topOf(m)); return badge(m.n, x, +(y - BADGE_LIFT + (m.w + m.d) * 1.5).toFixed(1)); });
// the machine's own badge stands over its plate's left corner
{ const [x, y] = at(GROUND.runtime.x, GROUND.runtime.y + GROUND.runtime.d, PT); badges.push(badge(KIT.n, x, +(y - 14).toFixed(1))); }

// ---- lettering: each callout beside its ground, the parts in one column at the right ----
const LINE = 14;
const block = (x, y, rows) => rows.map(([s, cls = 'lblf'], i) => txt(x, y + i * LINE, s, cls)).join('\n');
const tile = (x, y, cls) => `<rect x="${x}" y="${y}" width="8" height="8" class="${cls}"/>`;
const tiles = (x, y, n, cls, per = 23) => Array.from({ length: n }, (_, i) => tile(x + (i % per) * 11, y + Math.floor(i / per) * 11, cls)).join('');
const TILE = { core: 'sk fi', runtime: 'ska fa', both: 'ska fhalo', none: 'sks fnone' };
const carries = (k) => T.carries[k] ?? 0;
const callout = (x, y, rows, k, note) => {
  const ty = y + rows.length * LINE - 5, under = carries(k) > 12;
  return `${block(x, y, rows)}
${tiles(x, ty, carries(k), TILE[k])}${txt(under ? x : x + carries(k) * 11 + 5, under ? ty + 21 : ty + 8, note, 'lbls')}`;
};

const doorLine = `${reaches(ACROSS, 'core').length} doors load core · ${reaches(ACROSS, 'runtime').length} load the runtime · ${reaches(ACROSS).length} load neither`;
const C1 = { x: 706, y: 74 }, C2 = { x: 50, y: 74 }, C3 = { x: 50, y: 650 }, C4 = { x: 800, y: 652 }, C5 = { x: 520, y: 838 };
const toCore = at(10, -11, PT / 2), toAcross = at(0.4, 1, PT + ACROSS.courses * CRS * 0.72), toRuntime = at(1.2, 10, PT / 2), toShelf = at(19.5, 1.5, SLAB / 2), toLot = at(19.5, 14.5, SLAB / 2);

const COL = 1086, NUM_X = COL + 7;
// a part that is a published package links into its slice; a machine from outside the workspace has none
const partLink = (m, inner) => { const home = homeOf(m.name); return home ? sliceAnchor(home.slug, home.n, inner) : inner; };
let py = 78;
const partGroup = (title, xs) => {
  const y0 = py;
  py += 18 + xs.length * 18 + 20;
  return `${txt(COL, y0, title, 'lbls')}\n${xs.map((m, i) => `${badge(m.n, NUM_X, y0 + 17 + i * 18, 7.5)}${partLink(m, txt(COL + 22, y0 + 20.6 + i * 18, `${m.name} ${m.version}`, 'lbl'))}`).join('\n')}`;
};
const partsColumn = [
  partGroup('ACROSS BOTH', by('both')), partGroup('ON CORE', by('value')), partGroup('ON CORE, TYPES ONLY', by('types')),
  partGroup('ON THE SHELF', by('either')), partGroup('THE MACHINE', by('machine')), partGroup('ON THE LOT', by('none')),
].join('\n');

// the shelf's one tie: every part on it still declares the core peer, some of them optionally
const SHELF_OPT = by('either').filter((m) => m.peer.core.tie === 'optional').length;
if (by('either').some((m) => m.peer.core.tie === 'none') || !SHELF_OPT) fail('the tie from the shelf says every part on it declares the core peer, some optionally');
const tieA = at(GROUND.shelf.x, -6, SLAB / 2), tieB = at(12, -6, PT / 2);
const tie = `<line x1="${tieA[0]}" y1="${tieA[1]}" x2="${tieB[0]}" y2="${tieB[1]}" class="sks" stroke-dasharray="${DASH}"/>`;

// the bridge: from the front of the part that holds the location on core to a ringed stud, the runtime's door onto the same location
const SPAN = SEATED.find((m) => m.name === BRIDGE.name) ?? fail(`the bridge springs from ${BRIDGE.name}, which has no seat`);
if (SPAN.y + SPAN.d !== GROUND.core.y + GROUND.core.d) fail(`the bridge springs from ${SPAN.name}'s front face, which stands back from core's edge`);
const RING = { x: SPAN.x + 1, y: GROUND.runtime.y };
if (covers(0, 0)(RING.x, RING.y)) fail(`a brick covers the bridge's stud`);
const springs = at(RING.x + 0.5, SPAN.y + SPAN.d, SPAN.z0 + CRS), lands = at(RING.x + 0.5, RING.y + 0.5, PT + SH);
const bridge = `<circle cx="${springs[0]}" cy="${springs[1]}" r="2" class="sk fi"/><line x1="${springs[0]}" y1="${springs[1]}" x2="${lands[0]}" y2="${lands[1]}" class="sk" stroke-dasharray="${DASH}"/><ellipse cx="${lands[0]}" cy="${lands[1]}" rx="${kit.RX + 3.5}" ry="${kit.RY + 2.5}" class="sk fnone"/>`;
const C6 = { x: 50, y: 330 };

// ---- the runtime's doors as lots on its plate: the open studs shared by gzip price, a door never under one stud ----
const PRICED = DOORS.rows.filter((r) => r.pkg === RUNTIME.name);
if (PRICED.length !== RUNTIME.doors || PRICED.map((r) => r.door).sort().join() !== KIT.doors.map((d) => d.door).sort().join()) fail(`census-doors.json prices [${PRICED.map((r) => r.door)}] and the runtime opens ${RUNTIME.doors} doors`);
// a consumer's doors: the ones its own source names, and the ones lit-ui-router's doors it names load
const opensOf = (c) => [...new Set([...c.doors, ...c.via.flatMap((v) => (ACROSS.doors.find((d) => d.door === v) ?? fail(`${c.name} names ${ACROSS.name}'s ${v}, which is no door on the plate`)).opens ?? [])])].sort();
const TAKERS = PLATE.consumers.filter((c) => c.doors).map((c) => ({ ...c, opens: opensOf(c) })).sort((a, b) => a.opens.length - b.opens.length || a.name.localeCompare(b.name));
for (const c of TAKERS) for (const d of c.opens) if (!PRICED.some((r) => r.door === d)) fail(`${c.name} opens ${d}, which the runtime does not price`);
// the filled subset is the runtime example's: the one consumer that declares core and imports the runtime alone
const SUBSET_NAME = 'helloworld-runtime';
const SUBSET = TAKERS.find((c) => c.name === SUBSET_NAME) ?? fail(`${SUBSET_NAME} opens no runtime door on the plate`);
if (SUBSET.opens.includes('./compat')) fail(`the filled lots show a build without the compat door, and ${SUBSET.name} opens it`);
const taken = (door) => SUBSET.opens.includes(door);
const FREE = [];
for (let j = 0; j < GROUND.runtime.d; j++) for (let i = 0; i < GROUND.runtime.w; i++) if (!covers(GROUND.runtime.x, GROUND.runtime.y)(i, j)) FREE.push([i, j]);
// the bridge's door heads the row so its lot holds the ringed stud; the filled lots follow, then the rest, each by price
const LOT_ORDER = [...PRICED].sort((a, b) => (b.door === BRIDGE.door) - (a.door === BRIDGE.door) || taken(b.door) - taken(a.door) || b.gz - a.gz || a.door.localeCompare(b.door));
const GZ = PRICED.reduce((t, r) => t + r.gz, 0);
const LOTS = (() => {
  const spare = FREE.length - LOT_ORDER.length;
  if (spare < 0) fail(`the plate holds ${FREE.length} open studs for ${LOT_ORDER.length} doors`);
  const want = LOT_ORDER.map((r) => (r.gz / GZ) * spare);
  const n = want.map((w) => 1 + Math.floor(w));
  const rest = want.map((w, k) => [w - Math.floor(w), k]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; n.reduce((t, v) => t + v, 0) < FREE.length; k++) n[rest[k][1]] += 1;
  let from = 0;
  return LOT_ORDER.map((r, k) => { const cells = FREE.slice(from, from + n[k]); from += n[k]; return { ...r, cells, taken: taken(r.door) }; });
})();
const lotAt = new Map(LOTS.flatMap((l) => l.cells.map(([i, j]) => [`${i},${j}`, l])));
if (lotAt.get(`${RING.x},${RING.y}`)?.door !== BRIDGE.door) fail(`the ringed stud stands in ${lotAt.get(`${RING.x},${RING.y}`)?.door}'s lot, not ${BRIDGE.door}'s`);
const STUD_BYTES = Math.round(GZ / FREE.length / 10) * 10;
const lotStuds = new Map(LOTS.filter((l) => l.taken).flatMap((l) => l.cells.map(([i, j]) => [`${i},${j}`, { edge: 'ska', cap: 'fa' }])));
// a line on the plate wherever two lots meet: accent where a filled lot meets an open one
const lotLines = (() => {
  const out = [], g = GROUND.runtime;
  const seg = (a, b, cls) => { const [x1, y1] = at(g.x + a[0], g.y + a[1], PT), [x2, y2] = at(g.x + b[0], g.y + b[1], PT); out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}"/>`); };
  for (const [i, j] of FREE) for (const [di, dj] of [[1, 0], [0, 1]]) {
    const a = lotAt.get(`${i},${j}`), b = lotAt.get(`${i + di},${j + dj}`);
    if (!b || a === b) continue;
    seg(di ? [i + 1, j] : [i, j + 1], [i + 1, j + 1], a.taken !== b.taken ? 'ska' : 'sks');
  }
  return out.join('\n');
})();

const N = FAMILY.length;
const ARIA = `Two equal baseplates on the isometric grid with a channel between them: @uirouter/core behind, ui-router-runtime in front. ${Cap(word(by('value').length))} ${by('value').length === 1 ? 'brick is' : 'bricks are'} seated on core and ${word(by('types').length)} more stand there dashed, for types alone. ${ACROSS.name} lies across the channel onto both plates, and is the one brick the runtime's plate holds. A shelf beside both plates carries ${word(by('either').length)} bricks that name neither machine, tied to core by a dashed line for the peer range. A second dashed line runs from brick ${SPAN.n}, ${SPAN.name}, across the channel to a ringed stud on the runtime's plate, the door ${BRIDGE.door}, and ${LINT.name} stands on a lot of its own. Lines cut the runtime's plate into ${PRICED.length} lots, one per door and sized by gzip price, and the studs of ${SUBSET.opens.length} lots are filled: the doors ${SUBSET.name} opens. Small squares beside each callout count the ${T.consumers} consumers by the machine each declares.`;

const svg = `<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="${ARIA}">
${defs(P)}
${ground(GROUND.core, 'sk')}
${ground(GROUND.runtime, 'ska', lotStuds)}
${lotLines}
${tie}
${slab(GROUND.shelf)}
${slab(GROUND.lot)}
${bricks}
${bridge}
${badges.join('\n')}
${leader(C1.x + 6, C1.y + 68, ...toCore)}
${callout(C1.x, C1.y, [[`${CORE.name} ${CORE.version}`, 'lblb'], [`${T.coreRequired} of ${N} manifests require it, ${T.coreOptional} optionally`], [`${T.loadCore} packages load it in emitted js`]], 'core', `${carries('core')} consumers declare it alone`)}
${leader(C2.x + 150, C2.y + 50, ...toAcross)}
${callout(C2.x, C2.y, [[`${ACROSS.name} ${ACROSS.version}`, 'lblb'], [doorLine], [`core peer required · runtime peer optional`]], 'both', `${carries('both')} consumers declare both machines`)}
${leader(C3.x + 60, C3.y - 14, ...toRuntime)}
${callout(C3.x, C3.y, [[`${RUNTIME.name} ${RUNTIME.version}`, 'lbla'], [`${RUNTIME.doors} doors, no dependencies`], [`${T.runtimePeers} manifests peer it, both optionally`], [`a lot per door, a stud to ${STUD_BYTES} B gzip`], [`filled: ${SUBSET.name}'s ${SUBSET.opens.length} doors`]], 'runtime', `${carries('runtime')} ${carries('runtime') === 1 ? 'consumer declares' : 'consumers declare'} it alone`)}
${leader(C6.x + 70, C6.y + 3 * LINE + 13, lands[0] - kit.RX - 3.5, lands[1])}
${block(C6.x, C6.y, [['THE BRIDGE', 'lblb'], [`brick ${SPAN.n} holds this location on core ${BRIDGE.core}`], [`runtime door: ${BRIDGE.door}`], [`${BRIDGE.specs} of its spec files run on the runtime`]])}
${leader(C4.x - 8, C4.y - 4, ...toShelf)}
${block(C4.x, C4.y, [['THE SHELF', 'lblb'], [`${by('either').length} parts name neither machine`], ['each runs on the runtime in its own spec'], ['dashed tie: the core peer range they keep']])}
${leader(C5.x - 8, C5.y - 4, ...toLot)}
${callout(C5.x, C5.y - 14, [['THE LOT', 'lblb'], ['no router: it peers eslint']], 'none', `${carries('none')} consumers declare neither machine`)}
${partsColumn}
</svg>`;

// ---- the schedules: the standing register, then the dated record ----
const { rollout, groundwork } = PLATE.tracker;
const READ = dayOf(PLATE.tracker.readAt);
const issuesOf = (m, state) => rollout.issues.filter((i) => i.package === m.name && i.state === state);
const STAND_WORD = { both: 'across both', value: 'on core', types: 'types only', either: 'shelf', machine: 'machine', none: 'lot' };
const openCell = (m) => issuesOf(m, 'open').map((i) => `#${i.number}`).join(' ') || '—';
const milestoneCell = (m) => {
  const open = issuesOf(m, 'open');
  return open.length ? [...new Set(open.map((i) => (i.milestone ?? 'none').replace(`${m.name}@`, '@')))].join(' · ') : '—';
};
const peerCell = (p) => (p.tie === 'none' ? 'none' : `${p.tie} ${p.range}`);
// one core range across the family heads its column; a second range goes back into the cells
const RANGES = [...new Set(FAMILY.map((m) => m.peer.core.range).filter(Boolean))];
if (groundwork.closed !== groundwork.total) fail(`the total says every sub-issue of #${groundwork.number} is closed, and ${groundwork.closed} of ${groundwork.total} are`);
// a board's sub-issues by the day each was opened, the fullest day named
const filed = (board) => {
  const [day, xs] = Object.entries(Object.groupBy(board.issues, (i) => dayOf(i.createdAt))).sort((a, b) => b[1].length - a[1].length)[0];
  return `${xs.length === board.total ? 'all' : `${xs.length} of them`} opened ${day}`;
};
const FILED = filed(rollout);
const BOARD = `#${rollout.number} holds ${rollout.total} sub-issues, ${rollout.closed} closed, ${FILED}; #${groundwork.number}, the groundwork, holds ${groundwork.total}, all closed, ${filed(groundwork)}`;
const STANDING = schedule(
  'STANDING SCHEDULE — one row per published package · the ties its manifest declares, its .d.ts files that name core and the core names its js loads, its doors that load core, the runtime, and neither, and the open tracker issue that names it',
  ['#', 'package', 'version', 'stands', RANGES.length === 1 ? `core peer ${RANGES[0]}` : 'core peer', '.d.ts files', 'js names', 'doors C·R·N', 'runtime peer', 'runtime specs', `open on #${rollout.number}`, 'milestone'],
  FAMILY.map((m) => [m.n, { html: homeLink(m.name, esc(m.name)) }, m.version, STAND_WORD[m.stand], RANGES.length === 1 ? m.peer.core.tie : peerCell(m.peer.core), m.dts.core.files.length, m.js.core.names.length,
    m === KIT ? 'its own' : `${reaches(m, 'core').length} · ${reaches(m, 'runtime').length} · ${reaches(m).length}`, peerCell(m.peer.runtime), m.specs.files.length, openCell(m), milestoneCell(m)]),
  `TOTAL — ${N} published packages · ${T.coreRequired} require the core peer, ${T.coreOptional} take it optionally, ${N - T.coreRequired - T.coreOptional} declare none · ${T.loadCore} load core in emitted js, ${T.loadRuntime} loads the runtime · ${BOARD} · ${COUNTED} · tracker read ${READ}`,
);
const DOOR_ROWS = [...LOTS].sort((a, b) => b.gz - a.gz || a.door.localeCompare(b.door));
const DOORWAYS = schedule(
  `DOOR SCHEDULE — one row per door of ${RUNTIME.name} · each priced alone, minified and gzipped, the studs its lot holds, and the consumers whose source opens it`,
  ['#', 'door', 'min', 'gzip', 'studs', ...TAKERS.map((c) => c.name)],
  DOOR_ROWS.map((l, i) => [i + 1, l.door, fmt(l.min), fmt(l.gz), l.cells.length, ...TAKERS.map((c) => (c.opens.includes(l.door) ? 'opens' : '—'))]),
  `TOTAL — ${PRICED.length} doors on ${FREE.length} open studs · ${TAKERS.map((c) => `${c.name} opens ${c.opens.length}`).join(' · ')} · a door's price counts the modules it shares with other doors, so the prices do not add up to a bundle · census-doors.json and census-machines.json, ${COUNTED}`,
);
const RECORD = [...PLATE.releases.map((r) => [r.published, RUNTIME.name, r.version, '']), [PLATE.door.published, PLATE.door.package, PLATE.door.version, `opens ${PLATE.door.export}`]]
  .sort((a, b) => a[0].localeCompare(b[0]));
const RELEASES = schedule(
  `RELEASE RECORD — every stable ${RUNTIME.name} on npm, and the ${PLATE.door.package} release that opened a door onto it`,
  ['#', 'published (UTC)', 'package', 'version', 'note'],
  RECORD.map(([t, name, v, note], i) => [i + 1, t.slice(0, 16).replace('T', ' '), name, v, note || '—']),
  `TOTAL — ${PLATE.releases.length} releases from ${PLATE.releases[0].published.slice(0, 10)} to ${PLATE.releases.at(-1).published.slice(0, 10)} UTC · registry.npmjs.org, up to the cabinet's commit`,
);

// ---- the findings the copy states, each held to the plate ----
const HEAVY = by('value');
const LIT_MOBX = part('lit-ui-router-mobx');
const LIT_SIGNALS = part('lit-ui-router-signals');
const STRUCTURAL = by('either').filter((m) => m !== LIT_SIGNALS);
if (LIT_SIGNALS.stand !== 'either' || !readFileSync(new URL('../../../packages/lit-ui-router-signals/src/router-signal-controller.ts', import.meta.url), 'utf8').includes("from 'lit-ui-router/dist/context.js'")) fail(`the notes say ${LIT_SIGNALS.name} stands on the shelf and takes its router's type from ${ACROSS.name}`);
const SERVER = part('ui-router-server');
if (SERVER.stand !== 'value' || SERVER.peer.core.tie !== 'optional' || by('value').filter((m) => m.peer.core.tie === 'optional').length !== 1 || T.coreOptional !== SHELF_OPT + 1) fail('the notes say ui-router-server is the one package that loads core and takes it optionally');
const NAV = part(BRIDGE.name);
const REG = part('ui-router-registry');
if (by('types').map((m) => m.name).sort().join() !== [LIT_MOBX.name, NAV.name, REG.name].sort().join() || LIT_MOBX.dts.core.files.length !== 1) fail(`the notes tell the registry, the navigation plugin, and ${LIT_MOBX.name} as the dashed bricks, and [${by('types').map((m) => m.name)}] stand on types alone`);
if (by('types').filter((m) => m.dts.runtime.files.length).map((m) => m.name).join() !== REG.name) fail(`the notes say the registry alone among the dashed bricks names the runtime in its types`);
const REG_RT = REG.doors.filter((d) => d.dts.includes('runtime')).map((d) => d.door);
// the doors that load neither machine and the one their declarations name
const TYPED = reaches(ACROSS).map((d) => [d.door, d.dts.length ? d.dts.map((k) => `<code>${machine(k).name}</code>`).join(' and ') : fail(`the notes give ${ACROSS.name}'s ${d.door} a machine in its types, and it names none`)]);
if (!carries('runtime')) fail('the copy counts the consumers that declare the runtime alone, and the plate holds none');
const HELLO = PLATE.consumers.filter((c) => c.declares.core && c.imports.runtime && !c.imports.core);
if (HELLO.map((c) => c.name).join() !== 'helloworld-runtime') fail(`the notes tell helloworld-runtime as the one consumer that declares core and imports the runtime alone, and the plate says [${HELLO.map((c) => c.name)}]`);
const issue = (n) => `<a href="https://github.com/simshanith/lit-ui-router/issues/${n}">#${n}</a>`;
const PROBE = 'https://github.com/simshanith/lit-ui-router/blob/www/atlas/www/atlas.lit-ui-router.dev/generator/census-machines.mjs';

export const SHEET2G_SCALE = `${word(N).toUpperCase()} PACKAGES, TWO MACHINES`;
export const SHEET2G_VERDICT = `the ground under the bricks: ${T.loadCore} of ${N} published packages load core in their emitted files, ${ACROSS.name} alone lies across onto ui-router-runtime, and ${by('either').length} name neither and run on both`;

export const sheet2g = {
  num: '2G', id: 'companions-machines', rev: 'H',
  title: 'THE SHIFT',
  sub: `ALTITUDE 2 — SIBLING PLATE, THE GROUND: ${N} published packages stood on the router machine their emitted files load, ${CORE.name} ${CORE.version} or ${RUNTIME.name} ${RUNTIME.version} · census-machines.json, ${COUNTED} · tracker read ${READ}`,
  scale: SHEET2G_SCALE,
  form: 'BRICK ASSEMBLY',
  svg,
  schedules: [STANDING, DOORWAYS, RELEASES],
  caption: `Two router machines stand side by side, and each published package stands on the one its emitted files load. ${Cap(word(T.loadCore))} of ${N} load @uirouter/core, one of those also loads ui-router-runtime through doors of its own, ${word(by('types').length)} name core in their declarations alone, and ${word(by('either').length)} name neither, so a peer range is their only tie to core.`,
  notes: `
<p><strong>A brick stands where its emitted files load.</strong> <a href="${PROBE}">The probe</a> builds every published package at the cabinet's ref and parses the imports in <code>dist/</code>, comments left out. A brick is seated on a plate when its JavaScript loads that machine, stands dashed when only its <code>.d.ts</code> files name it, and stands on the shelf when neither does and one of its specs runs on ${npmLink(RUNTIME.name)}. Each stand is read twice, over all the files and then by walking the imports out from each door, and the two readings agree. The machines are drawn as equal plates because they are ground here, not mass; the bricks keep sheet 2's mold.</p>
<p><strong>The peer range outlasts the import.</strong> ${T.coreRequired} manifests require ${npmLink(CORE.name)}, and ${T.loadCore} packages load it. ${Cap(oxford(STRUCTURAL.map((m) => npmLink(m.name))))} type their router structurally, and ${npmLink(LIT_SIGNALS.name)} takes its router's type from <code>${ACROSS.name}</code>. Nothing they ship names core, and each has a spec that runs it on a <code>${RUNTIME.name}</code> router. The dashed line from the shelf is the range all ${word(by('either').length)} still declare, ${word(SHELF_OPT)} of them optionally.</p>
<p><strong>One brick lies across the channel.</strong> ${npmLink(ACROSS.name)} opens ${ACROSS.doors.length} doors: ${reaches(ACROSS, 'core').length} load core, ${oxford(reaches(ACROSS, 'runtime').map((d) => `<code>${d.door}</code>`))} load the runtime, and the other ${reaches(ACROSS).length} name a machine in their types alone, ${oxford(TYPED.map(([d, name]) => `<code>${d}</code> naming ${name}`))}. Its range on the runtime is optional, at <code>${ACROSS.peer.runtime.range}</code>, and ${npmLink(REG.name)} holds the one other, optional at the same range. Sheet 1 letters the same doors under the render loop, and sheet 11 prices them.</p>
<p><strong>Seated bricks lean on core unequally.</strong> ${oxford(HEAVY.map((m) => `${npmLink(m.name)} takes ${m.js.core.names.length} names from core through ${reaches(m, 'core').length} of its ${m.doors.length} doors`))}, and the server is the one package that loads core and takes it as an optional peer. The ${word(by('types').length)} dashed bricks load nothing: ${npmLink(LIT_MOBX.name)} names core in one declaration file, ${npmLink(NAV.name)} types its service with core's types, and ${npmLink(REG.name)} extends them, naming the runtime's as well at ${oxford(REG_RT.map((d) => `<code>${d}</code>`))}.</p>
<p><strong>Brick ${NAV.n} bridges one location back to core ${BRIDGE.core}.</strong> ${npmLink(RUNTIME.name)} opens its Navigation API location at <code>${BRIDGE.door}</code>, and <a href="${BRIDGE.readme}">its README</a> names it the counterpart to ${npmLink(NAV.name)}, the same location for core ${BRIDGE.core}. The plugin holds it on core: its manifest requires <code>${CORE.name}</code>, and its declarations name core. Neither package loads the other; the dashed line across the channel marks one location on two machines. ${Cap(word(BRIDGE.specs))} of the plugin's spec files run on a runtime router.</p>
<p><strong>A build takes the doors it names.</strong> The runtime's plate is cut into ${word(PRICED.length)} lots, one per door, and its ${FREE.length} open studs are shared among them by gzip price, about ${STUD_BYTES} bytes a stud. The filled lots are the ${word(SUBSET.opens.length)} doors <code>${SUBSET.name}</code> opens: ${oxford(SUBSET.opens.map((d) => `<code>${d}</code>`))}. ${Cap(oxford(TAKERS.filter((c) => c !== SUBSET).map((c) => `<code>${c.name}</code> opens ${word(c.opens.length)}`)))}. A door counts when the consumer's own source names it, or when a <code>${ACROSS.name}</code> door it names loads it; the door schedule lists each one.</p>
<p><strong>The consumers stand mostly on core.</strong> Of the ${T.consumers} consumers sheet 2E masses, ${carries('core')} declare core alone, ${carries('both')} declare both machines, ${carries('runtime')} ${carries('runtime') === 1 ? 'declares' : 'declare'} the runtime alone, and ${carries('none')} declare neither. <code>${HELLO[0].name}</code> is counted under both although its source imports only the runtime, because <code>${ACROSS.name}</code> requires the core peer.</p>
<p><strong>The tracker is counted in the schedule and not drawn.</strong> ${issue(rollout.number)} holds ${rollout.total} sub-issues, ${rollout.closed} of them closed; ${FILED}, so its count measures a young board. ${issue(groundwork.number)}, the groundwork for running the agnostic packages on either machine, holds ${groundwork.total}, all closed, ${filed(groundwork)}. The schedule gives each package the open issue that names it and the milestone that issue is filed on.</p>
<p><strong>What the plate does not measure.</strong> Standing is by import, not by behavior: a brick on core may lean on one helper or on the whole router, and a package's own peers can load core behind it. The plate says nothing about how much of core's surface the runtime covers. All counts come from <code>www/atlas.lit-ui-router.dev/data/census-machines.json</code>—${COUNTED}.</p>`,
  key: [
    keyRow('<polygon points="6,12 24,5 42,12 24,17" class="sk fp"/><ellipse cx="24" cy="9" rx="6" ry="3" class="sk fp2"/>', 'seated brick — its emitted js loads the machine it stands on; sheet 2’s mold, 1 stud per 150 sloc and 1 course per 3 files'),
    keyRow(`<polygon points="6,12 24,5 42,12 24,17" class="sk fp" stroke-dasharray="${DASH}"/>`, 'dashed brick — types only: its declarations name core and its js loads nothing'),
    keyRow('<polygon points="4,11 24,4 44,11 24,17" class="sks fp2"/>', 'bare slab — the shelf and the lot, for parts that name neither machine'),
    keyRow('<polygon points="4,11 24,4 44,11 24,17" class="ska fp"/>', 'accent edge — ui-router-runtime’s plate'),
    keyRow('<polygon points="4,11 24,4 44,11 24,17" class="ska fp"/><line x1="24" y1="4" x2="24" y2="17" class="sks"/><ellipse cx="14" cy="10.5" rx="5" ry="2.6" class="ska fa"/><ellipse cx="34" cy="10.5" rx="5" ry="2.6" class="sks fp2"/>', `lot — one door of the runtime, its studs by gzip price; filled studs are the doors ${SUBSET.name} opens`),
    keyRow(`<line x1="4" y1="9" x2="44" y2="9" class="sks" stroke-dasharray="${DASH}"/>`, 'dashed tie — the core peer range the shelf’s parts declare'),
    keyRow(`<line x1="4" y1="9" x2="26" y2="9" class="sk" stroke-dasharray="${DASH}"/><ellipse cx="35" cy="9" rx="9" ry="5" class="sk fnone"/><ellipse cx="35" cy="9" rx="5" ry="2.6" class="sks fp2"/>`, `dashed tie to a ringed stud — the bridge: the location brick ${SPAN.n} holds on core, at the runtime’s door ${BRIDGE.door}`),
    keyRow('<rect x="2" y="5" width="8" height="8" class="sk fi"/><rect x="14" y="5" width="8" height="8" class="ska fa"/><rect x="26" y="5" width="8" height="8" class="ska fhalo"/><rect x="38" y="5" width="8" height="8" class="sks fnone"/>', 'square — one consumer: declares core, the runtime, both, or neither'),
  ].join('\n'),
};
