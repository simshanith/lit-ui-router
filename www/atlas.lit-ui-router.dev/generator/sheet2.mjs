import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { txt, lines, isoPt, keyRow, npmUrl, schedule, dayOf } from './helpers.mjs';
import { BRICK_TINT, brickKit, brickPaint, huePatterns, seated, sty } from './brick-iso.mjs';
import { BRICK_HUES, hueOf } from './brick-hues.mjs';
import { seatedBoxes } from './brick-glb.mjs';

const P = 's2';

// ---- census: every number below comes from www/atlas.lit-ui-router.dev/data/census-bricks.json -----
// Same basis and the same plate as sheets 3 and 4: .ts/.tsx/.js/.mjs under each
// package's src/, excluding *.d.ts, *.{spec,test}.*, specs/ and typedoc stubs.
// sloc = scc `Code`.  Rows: {name, version, files, sloc, studs, shape, courses}.
const PLATE = JSON.parse(readFileSync(new URL('../data/census-bricks.json', import.meta.url), 'utf8'));
const row = (name) => {
  const r = PLATE.rows.find((x) => x.name === name);
  if (!r) throw new Error(`census-bricks.json: no row named ${name}`);
  return r;
};
const COUNTED = `counted at ${PLATE.ref} @ ${PLATE.sha} (${dayOf(PLATE.generatedAtTime)})`;
const CORE_ROW = row('@uirouter/core');
const CORE = [CORE_ROW.name, CORE_ROW.version, CORE_ROW.files, CORE_ROW.sloc];
// the published packages that are not bricks: compile-time parts, scheduled but NOT drawn — the registry's types, then the lint plugin
const REGISTRY = row('ui-router-registry');
const LINT = row('eslint-plugin-lit-ui-router');
export const COMPILE_TIME = [REGISTRY, LINT];
// the published runtime packages that watch the router and seat no brick: each a router.plugin() on stud A, molded in the tray
const DEVTOOLS = row('ui-router-devtools');
const OTEL = row('ui-router-otel');
export const INSTRUMENTS = [DEVTOOLS, OTEL];
// the published packages that peer no plate: each a brick on bare ground beside the baseplate
const RUNTIME = row('ui-router-runtime');
export const FREE_PARTS = [RUNTIME];
const TABLE = { 'ui-router-registry': 'types', 'eslint-plugin-lit-ui-router': 'lint' };
// census-couplings.json supplies the peer ranges the schedule quotes
const COUPLINGS = JSON.parse(readFileSync(new URL('../data/census-couplings.json', import.meta.url), 'utf8'));
const SRV_NODE = JSON.parse(readFileSync(new URL('../../../packages/ui-router-server/package.json', import.meta.url), 'utf8')).engines.node;
const peerRange = (from, to) => {
  const r = COUPLINGS.rows.find((x) => x.from === from && x.to === to && x.kind === 'peer');
  if (!r) throw new Error(`census-couplings.json: no peer row ${from} → ${to}`);
  return r.range;
};
// a brick's registry page, the name checked against the plate first
const npmLink = (name, text = `<code>${name}</code>`) => `<a href="${npmUrl(row(name).name)}">${text}</a>`;
// the homes the notes name off the plate: core's plugins, the protocol, the reactivity and server libraries, the linters
const HOME = {
  visualizer: npmUrl('@uirouter/visualizer'),
  sticky: npmUrl('@uirouter/sticky-states'),
  dsr: npmUrl('@uirouter/dsr'),
  rx: npmUrl('@uirouter/rx'),
  protocol: 'https://github.com/webcomponents-cg/community-protocols/blob/main/proposals/context.md',
  litContext: npmUrl('@lit/context'),
  mobx: 'https://mobx.js.org/',
  effect: 'https://effect.website/',
  connect: 'https://github.com/senchalabs/connect',
  vite: 'https://vite.dev/',
  hono: 'https://hono.dev/',
  ssr: npmUrl('@lit-labs/ssr'),
  ssrClient: npmUrl('@lit-labs/ssr-client'),
  eslint: 'https://eslint.org/',
  oxlint: 'https://oxc.rs/docs/guide/usage/linter',
};

// ---- quantization rule ----------------------------------------------------------
// A brick is not drawn to a continuous scale.  Its PLAN is a whole number of studs
// — one stud per 150 sloc, rounded up, then rounded up again to the next standard
// brick shape (1×1, 1×2, 2×2, 2×3, 2×4) — and its HEIGHT is one course per three
// authored files, rounded up.  The baseplate is not massed: a plate is ground.
export const SLOC_PER_STUD = 150, FILES_PER_COURSE = 3;
export const STUDS = (sloc) => Math.max(1, Math.ceil(sloc / SLOC_PER_STUD));
export const SHAPE = (n) => (n <= 1 ? [1, 1] : n <= 2 ? [1, 2] : n <= 4 ? [2, 2] : n <= 6 ? [2, 3] : [2, 4]);
export const COURSES = (files) => Math.max(1, Math.ceil(files / FILES_PER_COURSE));
const fmt = (v) => v.toLocaleString('en-US');
const shapeName = ([w, d]) => `${w}×${d}`;

// the runtime companions this assembly seats, in drawing order — every published
// package on the plate but the lint plugin, which takes no router stud
const BRICKS = [
  { n: 1, name: 'lit-ui-router' },
  { n: 2, name: 'ui-router-navigation-location-plugin', disp: 'navigation-location-plugin' },
  { n: 3, name: 'lit-ui-router-mobx' },
  { n: 4, name: 'ui-router-server' },
  { n: 5, name: 'lit-ui-router-effect' },
  { n: 6, name: 'lit-ui-router-ssr' },
  { n: 7, name: 'lit-ui-router-signals' },
  { n: 8, name: 'ui-router-effect' },
  { n: 9, name: 'ui-router-signals' },
  { n: 10, name: 'ui-router-mobx' },
].map((b) => {
  const r = row(b.name);
  const shape = SHAPE(STUDS(r.sloc)), courses = COURSES(r.files);
  // the quantization is this sheet's; the census molds the same brick or the rule has drifted
  if (`${shape[0]}x${shape[1]}` !== r.shape || courses !== r.courses)
    throw new Error(`sheet2: ${b.name} molds ${shapeName(shape)} × ${courses} here but ${r.shape} × ${r.courses} in census-bricks.json`);
  return { disp: b.name, ...b, hue: hueOf(b.name), ver: r.version, files: r.files, sloc: r.sloc, shape, courses };
});
// the hue table names the bricks on this plate and nothing else
for (const name of Object.keys(BRICK_HUES))
  if (!BRICKS.some((b) => b.name === name)) throw new Error(`sheet2: brick-hues.mjs colors ${name}, which is no brick on this plate`);
// the family is every census row but the baseplate; each member is a brick, an instrument, a compile-time part, or a free part
const FAMILY = PLATE.rows.filter((r) => r.name !== CORE_ROW.name);
const unseated = FAMILY.filter((r) => !BRICKS.some((b) => b.name === r.name) && !COMPILE_TIME.includes(r) && !INSTRUMENTS.includes(r) && !FREE_PARTS.includes(r));
if (unseated.length || FAMILY.length !== BRICKS.length + INSTRUMENTS.length + COMPILE_TIME.length + FREE_PARTS.length)
  throw new Error(`sheet2: ${FAMILY.length} published packages but ${BRICKS.length} bricks + ${INSTRUMENTS.length} instruments + ${COMPILE_TIME.length} compile-time parts + ${FREE_PARTS.length} free parts — seat the newcomer (${unseated.map((r) => r.name)})`);
// a free part peers nothing; one that peers a plate or a brick seats there instead
for (const r of FREE_PARTS) {
  const peers = COUPLINGS.rows.filter((c) => c.kind === 'peer' && c.from === r.name);
  if (peers.length) throw new Error(`sheet2: ${r.name} stands on bare ground as a free part, which peers nothing — it peers [${peers.map((c) => c.to)}]`);
}
// who takes the free part: the packages that peer it, the flagship first
export const FREE_TAKERS = COUPLINGS.rows.filter((c) => c.kind === 'peer' && c.to === RUNTIME.name);
if (FREE_TAKERS.map((c) => c.from).join() !== 'lit-ui-router,ui-router-registry' || FREE_TAKERS.some((c) => !c.optional || c.range !== FREE_TAKERS[0].range))
  throw new Error(`sheet2: the lettering says lit-ui-router and the registry peer the free part, optionally, at one range, and the plate says [${FREE_TAKERS.map((c) => `${c.from} ${c.range}${c.optional ? '' : ' (required)'}`)}]`);
// the packages that mark the core peer optional: the server, brick 8, and both instruments
export const CORE_OPTIONAL = COUPLINGS.rows.filter((c) => c.kind === 'peer' && c.optional && c.to === '@uirouter/core').map((c) => c.from);
if ([...CORE_OPTIONAL].sort().join() !== 'ui-router-devtools,ui-router-effect,ui-router-otel,ui-router-server')
  throw new Error(`sheet2: the notes say the server, ui-router-effect, and both instruments mark core optional, and the plate says [${CORE_OPTIONAL}]`);
// an instrument peers core and no brick; one that peers a brick seats on it and is a brick
{
  const names = new Set(BRICKS.map((b) => b.name));
  for (const r of INSTRUMENTS) {
    const peers = COUPLINGS.rows.filter((c) => c.kind === 'peer' && c.from === r.name);
    if (!peers.some((c) => c.to === '@uirouter/core') || peers.some((c) => names.has(c.to)))
      throw new Error(`sheet2: ${r.name} stands in the instruments tray, which holds packages that peer core and no brick — it peers [${peers.map((c) => c.to)}]`);
  }
}
const B = (n) => BRICKS.find((b) => b.n === n);

// ---- iso brick geometry: the kit at this sheet's pitch --------------------------------
// A plan circle projects to an AXIS-ALIGNED ellipse under this iso, so a stud is one
// ellipse plus a swept side wall; z0 > 0 leaves a brick hovering, which is the exploded view.
const { U, CRS, PT, SH, RY, pt, p2, face, brick, plate, block } = brickKit({ U: 40, p: P });

// A drop line: the exploded-view fall from a brick's underside onto the stud it
// seats on.  Vertical in screen space, because z is the screen's vertical axis.
const drop = (ox, oy, x, y, zFrom, zTo) => dropOnto(ox, oy, x, y, zFrom, ox, oy, x, y, zTo);
// The same fall onto a stud of another assembly: it has to land in the column it
// leaves from, or the line would lean.
function dropOnto(ox, oy, x, y, zFrom, ox2, oy2, x2, y2, zTo) {
  const [cx, y0] = pt(ox, oy, x, y, zFrom);
  const [cx2, yTo] = pt(ox2, oy2, x2, y2, zTo + SH);
  if (Math.abs(cx - cx2) > 0.25) throw new Error(`sheet2: a drop leaves x ${cx} and lands at x ${cx2} — it would lean`);
  const y1 = yTo - RY - 1;
  return `<line x1="${cx}" y1="${y0}" x2="${cx}" y2="${y1.toFixed(1)}" class="ska" stroke-dasharray="6 4"/>
<circle cx="${cx}" cy="${y1.toFixed(1)}" r="2.2" class="fa"/>`;
}

const badge = (x, y, n, cls = 'sk fp', num = 'lbl') =>
  `<circle cx="${x}" cy="${y}" r="9.5" class="${cls}"/>${txt(x, y + 3.6, String(n), num, 'middle')}`;

const leader = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="skf"/>`;

// ---- the couplings: which brick seats on which, through what -------------------------
// Every brick-to-brick joint in the set, [from, to, the stud on brick `to`]. Each one
// is a peerDependency in census-couplings.json, and no other brick peers another brick.
const COUPLES = [
  [3, 1, 'F'],   // lit-ui-router-mobx     → UIRouterLitElement.seekRouter(host)
  [5, 1, 'F'],   // lit-ui-router-effect   → UIRouterLitElement.seekRouter(host)
  [5, 8, 'I'],   // lit-ui-router-effect   → routeRef() · snapshotRoute()
  [6, 1, 'G'],   // lit-ui-router-ssr      → lit-ui-router/context, and UiView itself
  [6, 4, 'H'],   // lit-ui-router-ssr      → createServerRouter()
  [7, 1, 'F'],   // lit-ui-router-signals  → UIRouterLitElement.seekRouter(host)
  [7, 9, 'J'],   // lit-ui-router-signals  → RouterSignals.for() · watchSelection()
  [3, 10, 'K'],  // lit-ui-router-mobx     → RouterStore.for()
];
{
  const names = new Set(BRICKS.map((b) => b.name));
  const peers = COUPLINGS.rows.filter((r) => r.kind === 'peer' && names.has(r.from) && names.has(r.to)).map((r) => `${r.from} → ${r.to}`).sort();
  const drawn = COUPLES.map(([a, b]) => `${B(a).name} → ${B(b).name}`).sort();
  if (peers.join('|') !== drawn.join('|'))
    throw new Error(`sheet2: brick-to-brick peers are [${peers.join(', ')}] but the drawing seats [${drawn.join(', ')}]`);
}
const WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen'];
const oxford = (xs) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}`);
const ONTO = (n) => COUPLES.filter(([, b]) => b === n).map(([a]) => a);         // who seats on brick n
const ON1 = ONTO(1), ON4 = ONTO(4);
// the bridge is the brick that seats on brick 4, the server's own brick
const BRIDGE = COUPLES.find(([, b]) => b === 4)[0];
if (BRIDGE !== 6) throw new Error('sheet2: the bridge is drawn as brick 6 — re-letter it');
const BRICK_JOINTS = COUPLES.map(([a, b]) => `${a} → ${b}`);
const SIG_PEER = B(9).name;
const ON_F = COUPLES.filter(([, , stud]) => stud === 'F').map(([n]) => n);

// ---- the client assembly ----------------------------------------------------------
// Brick 1 lies long side to the rail, over its far four seats, so the rail stays in
// view and the bricks that seat on it stand over the plate's right corner —
// where the prerender bridge can reach across to the second plate.
const DY = B(1).courses * CRS - 240;        // brick 1 stands ten courses in the hand-placed plan; each course past that drops the plate, and all lettered below it, by one
const OX = 440, OY = 468 + DY;                 // @uirouter/core baseplate, 8 x 6 studs
const RING = { edge: 'ska', cap: 'fp', ring: 'ska' };
// the plugin rail is the plate's whole back row
const RAIL_SEATS = 8;
const NAMED = new Map([
  // the plugin rail — the whole back row is router.plugin(); two seats are taken
  ...Array.from({ length: RAIL_SEATS }, (_, i) => [`${i},0`, RING]),
  ['0,0', { edge: 'skr', cap: 'fp', ring: 'skr' }],   // the LOCATION SEAT — exactly one
  ['1,5', RING],   // D  urlService
  // C  transitionService — a hook per caller
  ['3,5', RING], ['4,5', RING], ['5,5', RING], ['6,5', RING],
  ['7,3', RING],   // E  globals
  ['7,1', RING],   // B  stateRegistry
]);

// [plan x, plan y, hover z] of each brick; plan and courses come from the census.
// Heights step so no brick hides another's drop line: the bridge lowest, over brick
// 1's far end; brick 5 just clear of brick 1's front edge; brick 3 over both.
// Brick 1 hovers five courses: its underside clears the plate's back edge on screen,
// or the tower reads as standing on the ground behind the plate.
const LIT = [160, 0, 120];     // 1 — its drop is the one at the back-right seat, clear of its own face
const NAV = [0, 0, 128];       // 2 — over the LOCATION SEAT
const MBX = [240, 40, 456 + DY];    // 3 — highest, over F '2,1': clear of the bridge's cap where it stands behind it
const EFF = [160, 40, 404 + DY];    // 5 — overhangs brick 1's front edge by one stud, its flank clear of brick 7's fall
const SIG = [200, 0, 424 + DY];     // 7 — between bricks 5 and 3, its front corner clear above its stud
const UEF = [120, 120, 58];    // 8 — its front edge over the C rail, low enough that the LOCATION SEAT shows behind its cap
const USG = [280, 120, 100];   // 9 — over stud E itself, lowest, clear of brick 1's drop
const UMX = [240, 200, 120];   // 10 — the C rail's far seat, clear of every drop and leader
const SSR = [280, -40, 364 + DY];   // 6 — its near end over brick 1, its far end over brick 4
const litTop = LIT[2] + B(1).courses * CRS;
for (const [n, z] of [[3, MBX[2]], [5, EFF[2]], [6, SSR[2]], [7, SIG[2]]]) if (!(z > litTop)) throw new Error(`sheet2: brick ${n} hovers at ${z}, at or under brick 1's cap at ${litTop} — lift the bricks on its cap together`);

const clientPlate = plate(OX, OY, 8, 6, { named: NAMED });

// brick 1 drawn long side to the rail: 4 studs along x, 2 deep
// F (5), F (7), F (3), G (6)
const LIT_RINGS = ['0,1', '1,1', '2,1', '3,0'];
const litBrick = brick(OX, OY, LIT[0], LIT[1], B(1).shape[1], B(1).shape[0], B(1).courses,
  { z0: LIT[2], studEdge: 'sk', ringStuds: new Set(LIT_RINGS), hue: B(1).hue });

const plateDrops = [
  drop(OX, OY, 300, 20, LIT[2], PT),                // 1 -> stud A, seat 7 — its back-right stud, the one in view
  drop(OX, OY, 20, 20, NAV[2], PT),                 // 2 -> stud A, the LOCATION SEAT
  drop(OX, OY, 140, 220, UEF[2], PT),               // 8 -> stud C
  drop(OX, OY, 300, 140, USG[2], PT),               // 9 -> stud E
  drop(OX, OY, 260, 220, UMX[2], PT),               // 10 -> the C rail's far seat
].join('\n');
const capDrops = [
  drop(OX, OY, 260, 60, MBX[2], litTop),            // 3 -> F on brick 1
  drop(OX, OY, 180, 60, EFF[2], litTop),            // 5 -> F on brick 1
  drop(OX, OY, 220, 60, SIG[2], litTop),            // 7 -> F on brick 1
  drop(OX, OY, 300, 20, SSR[2], litTop),            // 6 -> G on brick 1
].join('\n');

// ---- the second plate: ui-router-server ---------------------------------------------
// Placed so brick 6's far end stands over brick 4's front-left stud: the plate's
// origin is solved from that one screen column.
const SSR_REACH = [380, -20];             // the point under brick 6 that falls onto brick 4
const B4_SEAT = [20, 140];                // brick 4's stud (0,3) — H
const OX2 = +(pt(OX, OY, ...SSR_REACH)[0] - pt(0, 0, ...B4_SEAT)[0]).toFixed(1);
const OY2 = OY + 20;                      // a headless core, 4 x 4 studs, optional
const SRV_NAMED = new Map([
  ['1,0', RING],
  ['1,2', RING],
]);
const srvZ0 = 52, srvTop = srvZ0 + B(4).courses * CRS;
const serverIsland = `${plate(OX2, OY2, 4, 4, { edge: 'sks', dash: '6 4', named: SRV_NAMED })}
${drop(OX2, OY2, 60, 20, srvZ0, PT)}
${drop(OX2, OY2, 60, 100, srvZ0, PT)}
${brick(OX2, OY2, 0, 0, B(4).shape[0], B(4).shape[1], B(4).courses, { z0: srvZ0, studEdge: 'sk', ringStuds: new Set(['0,3']), hue: B(4).hue })}`;

// ---- the seated model: the same parts, on the plates ------------------------------------
// The landscape has two levels: browser ground under the client plate, and a server
// shelf under the headless plate. Brick 6 seats on brick 1's cap AND on brick 4's, so
// the level under the shorter brick stands exactly as many courses up as the caps need to meet, and the plate's
// origin is the one plan point that puts stud H under the bridge.
const P2 = [SSR_REACH[0] - B4_SEAT[0], SSR_REACH[1] - B4_SEAT[1]];
const P2_UP = B(1).courses - B(4).courses;
// each level is one course of landscape at least; the one under the shorter brick makes up the difference
const GROUND = CRS * (1 + Math.max(0, -P2_UP));
const SHELF = CRS * (1 + Math.max(0, P2_UP));
if (GROUND + B(1).courses * CRS !== SHELF + B(4).courses * CRS) throw new Error('sheet2: brick 4’s cap and brick 1’s stand at different heights — the bridge cannot seat on both');
// the one stud of a 1×1 plate brick, ringed: a brick on brick 1's cap peers it
const PEER_RING = ['0,0'];
const MODEL = [
  { id: 'G1', kind: 'ground', x: -20, y: -20, ws: 9, ds: 7, h: GROUND },
  { id: 'P1', kind: 'plate', x: 0, y: 0, ws: 8, ds: 6, on: 'G1', named: NAMED },
  { id: 1, kind: 'brick', x: LIT[0], y: LIT[1], ws: B(1).shape[1], ds: B(1).shape[0], courses: B(1).courses, hue: B(1).hue, on: 'P1', rings: LIT_RINGS },
  { id: 2, kind: 'brick', x: NAV[0], y: NAV[1], ws: B(2).shape[0], ds: B(2).shape[1], courses: B(2).courses, hue: B(2).hue, on: 'P1' },
  { id: 3, kind: 'brick', x: MBX[0], y: MBX[1], ws: B(3).shape[0], ds: B(3).shape[1], courses: B(3).courses, hue: B(3).hue, on: 1 },
  { id: 5, kind: 'brick', x: EFF[0], y: EFF[1], ws: B(5).shape[0], ds: B(5).shape[1], courses: B(5).courses, hue: B(5).hue, on: 1 },
  { id: 7, kind: 'brick', x: SIG[0], y: SIG[1], ws: B(7).shape[0], ds: B(7).shape[1], courses: B(7).courses, hue: B(7).hue, on: 1 },
  { id: 8, kind: 'brick', x: UEF[0], y: UEF[1], ws: B(8).shape[0], ds: B(8).shape[1], courses: B(8).courses, hue: B(8).hue, on: 'P1', rings: PEER_RING },
  { id: 9, kind: 'brick', x: USG[0], y: USG[1], ws: B(9).shape[0], ds: B(9).shape[1], courses: B(9).courses, hue: B(9).hue, on: 'P1', rings: PEER_RING },
  { id: 10, kind: 'brick', x: UMX[0], y: UMX[1], ws: B(10).shape[0], ds: B(10).shape[1], courses: B(10).courses, hue: B(10).hue, on: 'P1', rings: PEER_RING },
  { id: 'G2', kind: 'ground', x: P2[0] - 20, y: P2[1] - 20, ws: 5, ds: 5, h: SHELF },
  { id: 'P2', kind: 'plate', x: P2[0], y: P2[1], ws: 4, ds: 4, on: 'G2', dash: '6 4', edge: 'sks', named: SRV_NAMED },
  { id: 4, kind: 'brick', x: P2[0], y: P2[1], ws: B(4).shape[0], ds: B(4).shape[1], courses: B(4).courses, hue: B(4).hue, on: 'P2', rings: ['0,3'] },
  { id: 6, kind: 'brick', x: SSR[0], y: SSR[1], ws: B(6).shape[1], ds: B(6).shape[0], courses: B(6).courses, hue: B(6).hue, on: 1 },
];
const M = (n) => MODEL.find((m) => m.id === n);
// a reach: a joint from a brick that stands on another brick, onto a brick on the plate — a peer, not a seat
const REACHES = COUPLES.filter(([a, b]) => a !== BRIDGE && M(a).on !== b);
if (REACHES.map(([a, b, s]) => `${a}→${b}:${s}`).join() !== '5→8:I,7→9:J,3→10:K' || REACHES.some(([a, b]) => M(b).on !== 'P1' || typeof M(a).on !== 'number'))
  throw new Error(`sheet2: the lettering names 5 → 8 (I), 7 → 9 (J) and 3 → 10 (K) as the reaches from brick 1's cap to the plate's bricks, but the joints give [${REACHES.map(([a, b, s]) => `${a} → ${b} ${s}`)}]`);
// the agnostic bricks: seated on the plate itself, each peered from brick 1's cap
const PLATE_SEATED = REACHES.map(([, b]) => b);
const REACH = (stud) => REACHES.find(([, , s]) => s === stud);
// the bricks that hold their own onSuccess hook and read globals: each agnostic brick, and each brick on F that peers none
const HOOKS = [...ON_F.filter((n) => !REACHES.some(([a]) => a === n)), ...PLATE_SEATED].sort((x, y) => x - y);
if (HOOKS.join() !== '8,9,10') throw new Error(`sheet2: stud C's rail names RouterStore.for() / routeRef() / RouterSignals.for() for bricks 8, 9, and 10, but the hooks are held by ${HOOKS}`);
// the bricks seated on stud C's front rail, the plate's row 5
const ON_C = MODEL.filter((m) => m.kind === 'brick' && m.on === 'P1' && NAMED.has(`${m.x / 40},${m.y / 40}`) && m.y / 40 === 5).map((m) => m.id);
if (!ON_C.length) throw new Error('sheet2: stud C’s rail seats no brick');

// painted back to front: the plate and its drops, brick 1 and the drops onto its cap,
// brick 2, bricks 8, 9, and 10, brick 5, the second plate and brick 4, the bridge's fall onto it, the
// bridge, and brick 3 over everything
const assembly = `${clientPlate}
${plateDrops}
${litBrick}
${capDrops}
${brick(OX, OY, NAV[0], NAV[1], B(2).shape[0], B(2).shape[1], B(2).courses, { z0: NAV[2], hue: B(2).hue })}
${brick(OX, OY, UEF[0], UEF[1], B(8).shape[0], B(8).shape[1], B(8).courses, { z0: UEF[2], ringStuds: new Set(PEER_RING), hue: B(8).hue })}
${brick(OX, OY, USG[0], USG[1], B(9).shape[0], B(9).shape[1], B(9).courses, { z0: USG[2], ringStuds: new Set(PEER_RING), hue: B(9).hue })}
${brick(OX, OY, UMX[0], UMX[1], B(10).shape[0], B(10).shape[1], B(10).courses, { z0: UMX[2], ringStuds: new Set(PEER_RING), hue: B(10).hue })}
${brick(OX, OY, EFF[0], EFF[1], B(5).shape[0], B(5).shape[1], B(5).courses, { z0: EFF[2], hue: B(5).hue })}
${brick(OX, OY, SIG[0], SIG[1], B(7).shape[0], B(7).shape[1], B(7).courses, { z0: SIG[2], hue: B(7).hue })}
${serverIsland}
${dropOnto(OX, OY, ...SSR_REACH, SSR[2], OX2, OY2, ...B4_SEAT, srvTop)}
${brick(OX, OY, SSR[0], SSR[1], B(6).shape[1], B(6).shape[0], B(6).courses, { z0: SSR[2], hue: B(6).hue })}
${brick(OX, OY, MBX[0], MBX[1], B(3).shape[0], B(3).shape[1], B(3).courses, { z0: MBX[2], hue: B(3).hue })}`;

// ---- parts callout (LEGO manual language, drafting-set lettering) --------------------
const MU = 10, MC = 7, MRX = 3.7, MRY = 2.1, MSH = 2.4;
function miniBrick(ox, oy, ws, ds, courses, dash = '', hue = null, { mu = MU, mc = MC } = {}) {
  const w = ws * mu, d = ds * mu, h = courses * mc, k = mu / MU;
  const q = (px, py, pz) => {
    const [sx, sy] = isoPt(ox, oy, px, py, pz);
    return `${sx.toFixed(1)},${sy.toFixed(1)}`;
  };
  const da = dash ? ` stroke-dasharray="${dash}"` : '';
  const cls = dash ? 'sks' : 'sk';
  const pa = brickPaint(hue, BRICK_TINT, P);
  const stroke = pa?.stroke ? `;stroke:${pa.stroke}` : '';
  const studStyle = (fill) => sty(fill && `fill:${fill}`, pa?.stroke && `stroke:${pa.stroke}`);
  return `${face([q(0, d, h), q(w, d, h), q(w, d, 0), q(0, d, 0)].join(' '), cls, pa?.left ?? 'var(--paper-2)', { under: pa?.leftUnder, extra: da + (pa?.leftExtra ?? ''), more: stroke })}
${face([q(w, 0, h), q(w, d, h), q(w, d, 0), q(w, 0, 0)].join(' '), cls, pa?.right ?? `url(#${P}-hx)`, { under: pa?.rightUnder ?? 'var(--paper)', extra: da, more: stroke })}
<polygon points="${[q(0, 0, h), q(w, 0, h), q(w, d, h), q(0, d, h)].join(' ')}" class="${cls} fp"${da}${sty(pa?.top && `fill:${pa.top}`, pa?.stroke && `stroke:${pa.stroke}`)}/>
${Array.from({ length: ws * ds }, (_, i) => {
  const [sx, sy] = isoPt(ox, oy, (Math.floor(i / ds) + 0.5) * mu, ((i % ds) + 0.5) * mu, h + MSH * k);
  const rx = +(MRX * k).toFixed(2), ry = +(MRY * k).toFixed(2), sh = +(MSH * k).toFixed(2);
  return `<path d="M${(sx - rx).toFixed(1)},${sy.toFixed(1)} v${sh} a${rx},${ry} 0 0 0 ${2 * rx},0 v${-sh} Z" class="${cls} fp2"${da}${studStyle(pa?.studWall)}/>
<ellipse cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" rx="${rx}" ry="${ry}" class="${cls} fp2"${da}${studStyle(pa?.studTop)}/>`;
}).join('\n')}`;
}

const moldOf = (b) => `${shapeName(b.shape)} · ${b.courses} course${b.courses > 1 ? 's' : ''}`;

// A row is as tall as its own brick, so no part stands over the row above it.
// A course stands at the largest step in PARTS_MCS at which the callout ends above its floor.
const PARTS_MU = 8, PARTS_MCS = [3, 2.5, 2], PARTS_ROW_MIN = 24, PARTS_GAP = 4, PARTS_TOP = 52, PARTS_FLOOR = 452 + DY;
const partsAt = (mc) => BRICKS.reduce((rows, b) => {
  const above = b.courses * mc + MSH + MRY, below = ((b.shape[0] + b.shape[1]) * PARTS_MU) / 2;
  const top = rows.length ? rows.at(-1).bottom + PARTS_GAP : PARTS_TOP;
  const h = Math.max(PARTS_ROW_MIN, above + below);
  return [...rows, { b, oy: top + (h - above - below) / 2 + above, mid: top + h / 2, bottom: top + h }];
}, []);
const PARTS_MC = PARTS_MCS.find((mc) => partsAt(mc).at(-1).bottom + 8 <= PARTS_FLOOR) ?? PARTS_MCS.at(-1);
const PARTS = partsAt(PARTS_MC);
const PARTS_BOTTOM = PARTS.at(-1).bottom + 8;
const partsBox = `<rect x="30" y="16" width="246" height="${PARTS_BOTTOM - 16}" class="skf fnone"/>
${txt(44, 38, `PARTS — ${BRICKS.length} BRICKS, 2 PLATES`, 'lbls')}
${leader(30, 46, 276, 46)}
${PARTS.map(({ b, oy, mid }) => `${miniBrick(92, oy, b.shape[0], b.shape[1], b.courses, '', b.hue, { mu: PARTS_MU, mc: PARTS_MC })}
${badge(48, mid - 4, b.n)}
${txt(120, mid - 2, b.disp, 'lbl')}
${txt(120, mid + 10, `x1 · ${moldOf(b)}`, 'lblf')}`).join('\n')}`;

// ---- spare parts: the same stud, not in this set --------------------------------------
const SPARE = ['@uirouter/visualizer 7.2.1', '@uirouter/sticky-states 1.5.1', '@uirouter/dsr 1.2.0', '@uirouter/rx 1.0.0'];
const SPY = 672 + DY;
if (PARTS_BOTTOM > PARTS_FLOOR) throw new Error(`sheet2: the parts callout runs to ${PARTS_BOTTOM}, past its floor at ${PARTS_FLOOR}`);
const spareBox = `<rect x="30" y="${SPY}" width="286" height="142" class="skf fnone" stroke-dasharray="5 4"/>
${txt(44, SPY + 22, 'SPARE PARTS — STUD A, NOT IN THIS SET', 'lbls')}
${[70, 130, 190, 250].map((x) => miniBrick(x, SPY + 52, 1, 1, 1, '3 2')).join('\n')}
${lines(44, SPY + 82, SPARE, 'lblf', 'start', 12)}
${txt(44, SPY + 134, `all ${WORD[SPARE.length]} queue on stud A — sheet 4`, 'lblf')}`;

// ---- the instruments tray: published plugins on stud A that watch the router --------------
const INSTR_MOLD = INSTRUMENTS.map((r) => ({ r, shape: SHAPE(STUDS(r.sloc)), courses: COURSES(r.files) }));
for (const { r, shape, courses } of INSTR_MOLD)
  if (`${shape[0]}x${shape[1]}` !== r.shape || courses !== r.courses)
    throw new Error(`sheet2: ${r.name} molds ${shapeName(shape)} × ${courses} here but ${r.shape} × ${r.courses} in census-bricks.json`);
const INY = 718 + DY, INX = 996, INW = 380, IN_COL = [1030, 1214];
const INSTR_BASE = INY + 92;
// the tray's bricks stand at the largest course step that clears its heading
const INSTR_RISE = (mc) => Math.max(...INSTR_MOLD.map(({ shape, courses }) => ((shape[0] + shape[1]) * PARTS_MU) / 2 + courses * mc + MSH + MRY));
const INSTR_MC = PARTS_MCS.find((mc) => INSTR_BASE - INSTR_RISE(mc) >= INY + 24);
if (!INSTR_MC) throw new Error('sheet2: an instrument stands through its tray’s heading at every course step — deepen the tray');
const instrBox = `<rect x="${INX}" y="${INY}" width="${INW}" height="118" class="skf fnone" stroke-dasharray="5 4"/>
${txt(INX + 14, INY + 20, 'INSTRUMENTS — STUD A, IN THIS SET, SEATING NO BRICK', 'lbls')}
${INSTR_MOLD.map(({ r, shape, courses }, i) => `${miniBrick(IN_COL[i], INSTR_BASE - ((shape[0] + shape[1]) * PARTS_MU) / 2, shape[0], shape[1], courses, '', null, { mu: PARTS_MU, mc: INSTR_MC })}
${txt(IN_COL[i] + 34, INSTR_BASE - 30, r.name, 'lbl')}
${txt(IN_COL[i] + 34, INSTR_BASE - 18, `${r.version} · ${r.files}f · ${fmt(r.sloc)} sloc`, 'lblf')}
${txt(IN_COL[i] + 34, INSTR_BASE - 6, `x1 · ${shapeName(shape)} · ${courses} course${courses > 1 ? 's' : ''}`, 'lblf')}`).join('\n')}
${lines(INX + 14, INY + 102, ['both queue on stud A and watch the router —', 'pull either off and nothing routed breaks'], 'lblf', 'start', 11)}`;

// ---- the free part: a brick on bare ground beside the baseplate, peering no plate -------------
const FREE_MOLD = FREE_PARTS.map((r) => ({ r, shape: SHAPE(STUDS(r.sloc)), courses: COURSES(r.files) }));
for (const { r, shape, courses } of FREE_MOLD)
  if (`${shape[0]}x${shape[1]}` !== r.shape || courses !== r.courses)
    throw new Error(`sheet2: ${r.name} molds ${shapeName(shape)} × ${courses} here but ${r.shape} × ${r.courses} in census-bricks.json`);
// the notes and lettering name one free part
if (FREE_MOLD.length !== 1) throw new Error(`sheet2: the notes name one free part, and the plate seats ${FREE_MOLD.length}`);
const [FREE] = FREE_MOLD;
// east of the bridge's lettering, its ground's near corner over brick 4's lettering, its cap's west corner under the bridge's
const OX3 = 1272, OY3 = 264 + DY;
const FREE_FOOT = pt(OX3, OY3, FREE.shape[0] * U + 20, FREE.shape[1] * U + 20, 0)[1];
if (FREE_FOOT + 5 * 12 + 4 > 472 + DY) throw new Error(`sheet2: the free part's lettering runs to ${FREE_FOOT + 64}, into brick 4's at ${472 + DY}`);
const freePart = `${block(OX3, OY3, -20, -20, FREE.shape[0] * U + 40, FREE.shape[1] * U + 40, 0, CRS)}
${brick(OX3, OY3, 0, 0, FREE.shape[0], FREE.shape[1], FREE.courses, { z0: CRS, studEdge: 'sk' })}
${txt(1390, FREE_FOOT + 14, `${FREE.r.name} ${FREE.r.version}`, 'lblb', 'end')}
${txt(1390, FREE_FOOT + 26, `${FREE.r.files}f · ${fmt(FREE.r.sloc)} sloc · ${moldOf(FREE)}`, 'lblf', 'end')}
${txt(1390, FREE_FOOT + 38, 'A FREE PART — BARE GROUND, NO PLATE', 'lbla', 'end')}
${txt(1390, FREE_FOOT + 50, 'peers nothing: core’s object model, no dependencies', 'lblf', 'end')}
${txt(1390, FREE_FOOT + 62, 'brick 1 and ui-router-registry peer it, optionally', 'lblf', 'end')}`;

// the sheet's head: the exploded band drops until the tallest caps clear the scale line above them
const CAPS = [pt(OX, OY, SSR[0], SSR[1], SSR[2] + B(6).courses * CRS)[1], pt(OX3, OY3, 0, 0, (FREE.courses + 1) * CRS)[1]];
const HEAD = Math.max(0, Math.ceil(36 - Math.min(...CAPS)));

// ---- stud schedule: the published surface each brick seats on ------------------------
const STUDROWS = [
  ['A', 'router.plugin(factory)'],
  ['', `back rail, ${RAIL_SEATS} seats—brick 1 registers servicesPlugin on it;`],
  ['', 'red ring: one location plugin per router—brick 2 swaps core’s out;'],
  ['', `instruments tray queues here too (${oxford(INSTRUMENTS.map((r) => r.name))})`],
  ['B', 'stateRegistry.decorator(…)'],
  ['', 'brick 1—decorator(‘views’, viewsBuilder) is the Lit view graft'],
  ['C', 'transitionService.onSuccess()—front rail, one hook per caller'],
  ['', `bricks ${oxford(HOOKS)}—one hook per router each; ${oxford(ON_C)} seat on it`],
  ['D', 'urlService.listen() / .sync() / .rules'],
  ['', 'brick 1 starts the client; brick 4 replays rules on its own plate'],
  ['E', 'globals.current / .params'],
  ['', `bricks ${oxford(HOOKS)} read them into observables; none writes them`],
  ['-', 'ON THE BRICKS—seams a brick publishes for those above it'],
  ['F', 'UIRouterLitElement.seekRouter(host)'],
  ['', `brick 1’s ui-router-context event—bricks ${oxford(COUPLES.filter(([, , s]) => s === 'F').map(([a]) => a))} seat here`],
  ['G', 'lit-ui-router/context—context-request'],
  ['', 'brick 1’s provideRouter · withRouterSync · getScopedRouter,'],
  ['', 'requestContext · provideContext—brick 6 seats here;'],
  ['', `${oxford(ON_F)} ask here first`],
  ['H', 'createServerRouter({ mounts }).resolve(path)'],
  ['', 'brick 4’s verdict table—brick 6 prerenders through it'],
  ['I', 'routeRef(router) · snapshotRoute()'],
  ['', `brick ${REACH('I')[1]}’s SubscriptionRef—brick ${REACH('I')[0]} forks it per host`],
  ['J', 'RouterSignals.for(router) · watchSelection()'],
  ['', `brick ${REACH('J')[1]}’s signal state—brick ${REACH('J')[0]} binds it to a Lit host`],
  ['K', 'RouterStore.for(router)'],
  ['', `brick ${REACH('K')[1]}’s observable store—brick ${REACH('K')[0]} reacts to it on a Lit host`],
];
const SEAMS = STUDROWS.filter(([k]) => /^[A-Z]$/.test(k)).length;
// a lettered row opens a seam, an unlettered one continues it, and the '-' rule turns from core's seams to the bricks'
const STUD_SCHED = [];
let studOn = 'core — the plate';
for (const [k, s] of STUDROWS) {
  if (k === '-') studOn = 'a brick, for the ones above it';
  else if (k) STUD_SCHED.push([k, studOn, s, '']);
  else STUD_SCHED.at(-1)[3] = `${STUD_SCHED.at(-1)[3]} ${s}`.trim();
}
const PLATE_SEAMS = STUD_SCHED.filter(([, on]) => on.startsWith('core')).length;
const STUDS_TABLE = schedule('STUD SCHEDULE — the published surface each brick seats on', ['stud', 'published on', 'seam', 'who seats on it'], STUD_SCHED,
  `TOTAL — ${SEAMS} seams: ${PLATE_SEAMS} on core, ${SEAMS - PLATE_SEAMS} on the bricks`);

// ---- lettering ---------------------------------------------------------------------------
// the client bricks' blocks stand at the tower's left, right-aligned against it,
// each badge between its block and its mass; the bridge and brick 4 letter at the right
const stats = (b) => `${b.files}f · ${fmt(b.sloc)} sloc · ${moldOf(b)}`;
const lettering = `
${badge(562, 30, 3, 'ska fp', 'lbla')}
${txt(546, 34, `${B(3).name} ${B(3).ver}`, 'lblb', 'end')}
${txt(546, 46, stats(B(3)), 'lblf', 'end')}
${txt(546, 58, 'SEATS ON BRICK 1 — F · seekRouter()', 'lbla', 'end')}
${txt(546, 72, `AND PEERS BRICK ${REACH('K')[1]} — K · RouterStore.for()`, 'lbla', 'end')}

${badge(534, 94, 7, 'ska fp', 'lbla')}
${txt(516, 88, `${B(7).name} ${B(7).ver}`, 'lblb', 'end')}
${txt(516, 100, stats(B(7)), 'lblf', 'end')}
${txt(516, 112, 'SEATS ON BRICK 1 — F · seekRouter()', 'lbla', 'end')}
${txt(516, 126, `AND PEERS BRICK ${REACH('J')[1]} — J · RouterSignals.for()`, 'lbla', 'end')}

${badge(466, 142, 5, 'ska fp', 'lbla')}
${txt(450, 146, `${B(5).name} ${B(5).ver}`, 'lblb', 'end')}
${txt(450, 158, stats(B(5)), 'lblf', 'end')}
${txt(450, 170, 'SEATS ON BRICK 1 — F · seekRouter()', 'lbla', 'end')}
${txt(450, 184, `AND PEERS BRICK ${REACH('I')[1]} — I · routeRef()`, 'lbla', 'end')}

<!-- brick 1's block stands at its flank's middle; everything from here down stands with the plate -->
<g transform="translate(0 ${DY / 2})">
${badge(490, 244, 1, 'ska fp', 'lbla')}
${txt(466, 216, `${B(1).name} ${B(1).ver}`, 'lblb', 'end')}
${txt(466, 228, stats(B(1)), 'lblf', 'end')}
${txt(466, 240, 'STUDS A · B · D', 'lbla', 'end')}
${txt(466, 254, 'extends UIRouter · carries F · G', 'lbla', 'end')}

</g>
<g transform="translate(0 ${DY})">
${badge(320, 372, 2, 'ska fp', 'lbla')}
${txt(328, 391, 'ui-router-navigation-', 'lblb', 'end')}
${txt(328, 405, `location-plugin ${B(2).ver}`, 'lblb', 'end')}
${txt(328, 417, stats(B(2)), 'lblf', 'end')}
${txt(328, 429, 'STUD A — the LOCATION SEAT', 'lblr', 'end')}
${txt(328, 441, 'a swap, never an addition', 'lblr', 'end')}

${badge(320, 486, 8, 'ska fp', 'lbla')}
${txt(304, 478, `${B(8).name} ${B(8).ver}`, 'lblb', 'end')}
${txt(304, 490, stats(B(8)), 'lblf', 'end')}
${txt(304, 502, 'STUDS C · E · carries I — routeRef()', 'lbla', 'end')}

${badge(272, 524, 10, 'ska fp', 'lbla')}
${txt(256, 518, `${B(10).name} ${B(10).ver}`, 'lblb', 'end')}
${txt(256, 530, stats(B(10)), 'lblf', 'end')}
${txt(256, 542, 'C RAIL · carries K — RouterStore.for()', 'lbla', 'end')}

${badge(718, 642, 9, 'ska fp', 'lbla')}
${txt(734, 646, `${B(9).name} ${B(9).ver}`, 'lblb')}
${txt(734, 658, stats(B(9)), 'lblf')}
${txt(734, 670, 'STUDS C · E — on the plate itself', 'lbla')}
${txt(734, 684, 'carries J — RouterSignals.for()', 'lbla')}

</g>
${badge(744, 118, 6, 'ska fp', 'lbla')}
<!-- over brick 4's cap, against the free part's mass, which the runtime's courses lift into this band -->
${txt(1118, 13, `${B(6).name} ${B(6).ver}`, 'lblb', 'end')}
${txt(1118, 25, stats(B(6)), 'lblf', 'end')}
${txt(1118, 37, 'SEATS ON BRICK 1 — G · context-request', 'lbla', 'end')}
${txt(1118, 51, 'AND ON BRICK 4 — H · createServerRouter()', 'lbla', 'end')}
${txt(1118, 64, 'the bridge — a drop line onto each assembly', 'lblf', 'end')}

<g transform="translate(0 ${DY})">
${badge(974, 472, 4, 'ska fp', 'lbla')}
${txt(990, 476, `${B(4).name} ${B(4).ver}`, 'lblb')}
${txt(990, 488, stats(B(4)), 'lblf')}
${txt(990, 500, 'STUDS A′ · D′ — on a plate of its own', 'lbla')}
${txt(990, 514, 'carries H — createServerRouter()', 'lbla')}

<!-- the plate itself -->
${txt(40, 558, `${CORE[0]} ${CORE[1]} — THE BASEPLATE`, 'lblb')}
${txt(40, 570, `${CORE[2]} files · ${fmt(CORE[3])} sloc · not massed`, 'lblf')}
${txt(40, 582, 'a plate is ground: every brick peers it,', 'lblf')}
${txt(40, 594, 'and no brick may replace it', 'lblf')}
${leader(252, 566, 330, 572)}

<!-- named studs, labelled off the plate -->
${txt(40, 616, 'A   router.plugin(factory)', 'lbla')}
${txt(40, 628, `one method, not ${WORD[RAIL_SEATS]} slots:`, 'lblf')}
${txt(40, 640, 'bricks queue on it', 'lblf')}
${leader(206, 614, 505, 514)}

${txt(340, 788, 'D   urlService', 'lbla')}
${txt(340, 800, '.listen() · .sync() · .rules — brick 1', 'lblf')}
${txt(340, 812, 'starts and syncs the client router', 'lblf')}
${leader(346, 778, 303, 600)}

${txt(540, 788, 'C   transitionService', 'lbla')}
${txt(540, 800, '.onSuccess({}, …) — one hook per router', 'lblf')}
${txt(540, 812, `from each of bricks ${oxford(HOOKS)}`, 'lblf')}
${leader(546, 778, 372, 640)}

${txt(760, 788, 'E   globals', 'lbla')}
${txt(760, 800, '.current · .params · the last transition', 'lblf')}
${txt(760, 812, `bricks ${oxford(HOOKS)} mirror them, never write`, 'lblf')}
${leader(766, 778, 581, 680)}

${txt(780, 734, 'B   stateRegistry', 'lbla')}
${txt(780, 746, '.decorator(‘views’, viewsBuilder)', 'lblf')}
${txt(780, 758, 'the one graft that renders Lit', 'lblf')}
${leader(776, 730, 650, 640)}

<!-- the absent coupling -->
<line x1="682.5" y1="636" x2="786.4" y2="576" class="skf" stroke-dasharray="5 4"/>
<circle cx="734.4" cy="606" r="9" class="skr fp"/>
<line x1="728" y1="612.4" x2="740.8" y2="599.6" class="skr"/>
${txt(920, 694, 'ui-router-server takes NO stud on this plate —', 'lblr')}
${txt(920, 706, '@uirouter/core is an OPTIONAL peer for it', 'lblr')}

${txt(1044, 544, 'THE SECOND PLATE — the same core, headless', 'lbls')}
${txt(1044, 556, 'peerDependenciesMeta marks core optional;', 'lblf')}
${txt(1044, 568, 'core-router.ts builds a headless UIRouter —', 'lblf')}
${txt(1044, 580, 'servicesPlugin + serverLocationPlugin, the mount’s', 'lblf')}
${txt(1044, 592, 'matcher config replayed — pooled per mount,', 'lblf')}
${txt(1044, 604, 'prewarm builds them ahead; reached only through', 'lblf')}
${txt(1044, 616, 'the caller’s import(), so the default ‘matcher’ tier, the one', 'lblf')}
${txt(1044, 628, `brick ${BRIDGE} drives by default, ships with no plate at all`, 'lblf')}

${txt(700, 848, `bricks ${oxford(ON1)} seat on brick 1 and ${oxford(ON4)} on brick 4 too, and bricks ${oxford(REACHES.map(([a]) => a))} peer studs ${oxford(REACHES.map(([, , s]) => s))} on bricks ${oxford(PLATE_SEATED)} — every brick-to-brick joint is a seam the lower brick publishes`, 'lbla', 'middle')}
</g>`;


// ---- the finished model: the same parts, seated ----------------------------------------
// The model in the round reads the same parts, and its explosion is this sheet's own:
// each brick lifts from its seat to its exploded hover, both measured from its plate.
export const BRICK_MODEL = MODEL;
export const BRICK_ROWS = BRICKS;
export const BRICK_COUPLES = COUPLES;
export const BRICK_REACHES = REACHES;
const HOVER = new Map([[1, LIT[2]], [2, NAV[2]], [3, MBX[2]], [4, srvZ0], [5, EFF[2]], [6, SSR[2]], [7, SIG[2]], [8, UEF[2]], [9, USG[2]], [10, UMX[2]]]);
const SEATED = new Map(seatedBoxes(MODEL).map((b) => [b.m.id, b]));
const plateOf = (m) => (m.kind === 'plate' ? m : plateOf(MODEL.find((o) => o.id === m.on)));
export const EXPLODE = new Map([...HOVER].map(([n, z]) => {
  const b = SEATED.get(n), lift = z - (b.z0 - SEATED.get(plateOf(b.m).id).z0);
  if (!(lift > 0)) throw new Error(`sheet2: brick ${n} hovers at ${z} but seats at ${b.z0} — the explosion would sink it`);
  return [n, lift];
}));
const pick = (ids) => MODEL.filter((m) => ids.includes(m.id));
const ON_P1 = MODEL.filter((m) => m.kind === 'brick' && m.on === 'P1').map((m) => m.id);
if (ON_P1.join() !== '1,2,8,9,10') throw new Error(`sheet2: step 1 names bricks 1, 2, 8, 9, and 10 on the plate but the model seats ${ON_P1}`);
const STEPS = [
  [pick(['G1', 'P1', ...ON_P1]), ['STEP 1 — brick 1 takes the rail, brick 2', `the location seat, bricks ${oxford(ON_P1.slice(2))} on C and E`]],
  [pick(['G1', 'P1', ...ON_P1, ...ON1.filter((n) => n !== BRIDGE)]), [`STEP 2 — bricks ${oxford(ON1.filter((n) => n !== BRIDGE))} seat on`, 'brick 1’s cap, stud F']],
  [MODEL, [`STEP 3 — brick ${BRIDGE} seats on G and on H:`, 'the bridge spans the no-DOM line']],
].map(([parts, cap]) => ({ fig: seated(parts, { U: 14, p: P }), cap }));
// the whole from two more corners: the opposite one, and the server side (turn 1), where
// the dashed plate and brick 4 stand in front and the bridge lands on them
const WHOLES = [
  [2, [`THE WHOLE, FROM THE OPPOSITE CORNER — brick ${BRIDGE} is the bridge; the free rail seats stay ringed`]],
  [1, ['THE WHOLE, FROM THE SERVER SIDE — the optional peer in place: the headless plate, dashed,', `on its shelf under brick 4, and brick ${BRIDGE} seated on H`]],
].map(([turn, cap]) => ({ fig: seated(MODEL, { U: 22, turn, p: P }), cap }));
const BAND_Y = 862 + DY;
const ROW1_TOP = BAND_Y + 44;
const ROW1_BOTTOM = ROW1_TOP + Math.max(...STEPS.map((s) => s.fig.h));
let sx = 40;
const steps = STEPS.map(({ fig, cap }) => {
  const g = `${fig.at(sx, ROW1_BOTTOM - fig.h)}\n${lines(sx + 8, ROW1_BOTTOM + 16, cap, 'lblf', 'start', 12)}`;
  sx += Math.max(fig.w, 236) + 24;   // a slot holds its caption
  return g;
}).join('\n');
const ROW2_TOP = ROW1_BOTTOM + 60;
const ROW2_BOTTOM = ROW2_TOP + Math.max(...WHOLES.map((w) => w.fig.h));
const wholes = WHOLES.map(({ fig, cap }, i) => {
  const x = i ? 1360 - fig.w : 40;
  return `${fig.at(x, ROW2_BOTTOM - fig.h)}\n${lines(i ? 1352 : 48, ROW2_BOTTOM + 16, cap, 'lblf', i ? 'end' : 'start', 12)}`;
}).join('\n');
// the two grounds, lettered between the wholes
const courseN = (n) => `${WORD[n]} course${n === 1 ? '' : 's'}`;
const SHELF_STANDS = P2_UP > 0 ? `${courseN(P2_UP)} higher` : P2_UP < 0 ? `${courseN(-P2_UP)} lower` : 'level with it';
const GX = 700;
const grounds = `${txt(GX, ROW2_TOP + 60, 'TWO LEVELS OF GROUND', 'lbls', 'middle')}
${txt(GX, ROW2_TOP + 80, `the browser — the DOM, ${WORD[GROUND / CRS]} course${GROUND === CRS ? '' : 's'} of`, 'lblf', 'middle')}
${txt(GX, ROW2_TOP + 92, 'ground under the client plate', 'lblf', 'middle')}
${txt(GX, ROW2_TOP + 112, `the server shelf — a request runtime with no DOM (node ${SRV_NODE};`, 'lblf', 'middle')}
${txt(GX, ROW2_TOP + 124, 'Connect, Vite, fetch, and Hono adapters), standing', 'lblf', 'middle')}
${txt(GX, ROW2_TOP + 136, `${SHELF_STANDS}, because brick 4’s cap must meet`, 'lblf', 'middle')}
${txt(GX, ROW2_TOP + 148, `brick 1’s for brick ${BRIDGE} to seat on both`, 'lblf', 'middle')}
${txt(GX, ROW2_TOP + 168, 'the headless plate is dashed on its shelf: an optional', 'lblf', 'middle')}
${txt(GX, ROW2_TOP + 180, 'peer, reached by lazy import — the ground is real', 'lblf', 'middle')}`;
const finishedBand = `${txt(40, BAND_Y + 22, 'THE FINISHED MODEL — the same parts seated in a landscape of two levels: three steps at the drawing’s own corner, then the whole from two more', 'lbls')}
${leader(40, BAND_Y + 30, 1360, BAND_Y + 30)}
${steps}
${wholes}
${grounds}`;

// ---- structure schedule ------------------------------------------------------------------
const row5 = B(5), row6 = B(6);
const bhead = (n, studs) => [n, B(n).name, B(n).ver, B(n).files, B(n).sloc, moldOf(B(n)), studs];
const SCHED = [
  [
    [0, CORE[0], CORE[1], CORE[2], CORE[3], 'baseplate (unmassed ground)', 'A–E, its published API'],
    `    every brick on this sheet declares it as a peerDependency; the only brick-to-brick joints are ${oxford(BRICK_JOINTS)}`,
  ],
  [
    bhead(1, `studs A · B · D · carries F · G`),
    '    class UIRouterLit extends UIRouter—molded onto the plate; Lit-specific behavior enters through published seams:',
    '    this.plugin(servicesPlugin) · this.stateRegistry.decorator(‘views’, viewsBuilder) · urlService.listen()/sync() · viewService._pluginapi._viewConfigFactory(‘lit’, …) (internal)   [src/core.ts]',
    '    publishes two seams: F UIRouterLitElement.seekRouter(host) (ui-router-context event); G lit-ui-router/context (context-request protocol)   [src/ui-router.ts, src/context.ts]',
  ],
  [
    bhead(2, `stud A (LOCATION SEAT)`),
    '    navigationLocationPlugin(router, options) builds a NavigationLocationService and a BrowserLocationConfig on the router and returns them as the plugin ‘vanilla.navigationLocation’',
    '    a router holds exactly one location plugin, so this brick swaps out core’s pushStateLocation; peers core only, independent of Lit   [src/index.ts]',
  ],
  [
    bhead(3, `seats on brick 1 (F) · peers brick ${REACH('K')[1]} (K)`),
    `    RouterStore.for(router) comes from ${B(REACH('K')[1]).name} ${peerRange(B(3).name, B(REACH('K')[1]).name)} (stud K on brick ${REACH('K')[1]}), which registers the one onSuccess hook per router; this brick holds no hook and re-exports it in src/router-store.ts   [src/router-reaction-controller.ts, src/router-store.ts]`,
    '    RouterReactionController → requestRouter(host, { subscribe: true }) over stud G, then UIRouterLitElement.seekRouter(host) (ui-router-context event, stud F on brick 1)   [src/router-reaction-controller.ts]',
  ],
  [
    bhead(4, `NO STUD on this plate · carries H`),
    '    peerDependenciesMeta: { ‘@uirouter/core’: { optional: true } }—the ‘matcher’ tier is dependency-free pattern matching',
    '    the ‘simulate’ tier reaches plates of its own behind the caller’s loader, a lazy import() of ui-router-server/strategies/simulate: createCoreRouter()—new UIRouter() + plugin(servicesPlugin) + plugin(serverLocationPlugin)—then the mount’s strict, caseInsensitive, and defaultSquashPolicy config and its states; ui-router-server/strategies/simulate-router runs the same tier on a router the caller builds   [src/strategies-simulate.ts, src/core-router.ts, src/headless-router.ts, src/strategies-simulate-router.ts]',
    '    pooled per mount, one request at a time—prewarm builds routers ahead, release() resets each for the next request   [src/simulate-tier.ts, src/router-pool.ts]',
  ],
  [
    bhead(5, `seats on brick 1 (F) · peers brick ${REACH('I')[1]} (I)`),
    `    routeRef(router) and snapshotRoute() come from ${B(REACH('I')[1]).name} ${peerRange(row5.name, B(REACH('I')[1]).name)} (stud I on brick ${REACH('I')[1]}), which registers the one onSuccess hook per router; this brick holds no hook   [src/router-ref-controller.ts, src/index.ts]`,
    `    RouterRefController → getScopedRouter() under a server render, else requestRouter(host, { subscribe: true }) over stud G, then seekRouter(host) on stud F; RefController forks one Effect fiber per host · peers effect ${peerRange(row5.name, 'effect')}   [src/router-ref-controller.ts, src/ref-controller.ts]`,
  ],
  [
    bhead(6, `seats on brick 1 (G) and brick 4 (H)—one drop line onto each assembly`),
    '    prerender() → createServerRouter({ mounts }).resolve(path) per path · provideRouter(root, router) + withRouterSync(router, …) around @lit-labs/ssr render()   [src/prerender.ts]',
    '    UiViewRenderer → getScopedRouter() + router.viewService.registerUIView(); withServedRender(UiView) extends brick 1’s view, waking on requestContext(adoptUiViewContext)   [src/ui-view-renderer.ts, src/served-view.ts, src/register.ts]',
    `    client half: hydrateRoot() → provideContext(container, adoptUiViewContext, adopt) + hydrate(); uiViewSlot() marks each view’s hole · peers @lit-labs/ssr ${peerRange(row6.name, '@lit-labs/ssr')} and ssr-client ${peerRange(row6.name, '@lit-labs/ssr-client')} (render layer, no router plate)   [src/client.ts]`,
  ],
  [
    bhead(7, `seats on brick 1 (F) · peers brick ${REACH('J')[1]} (J)`),
    '    RouterSignalController → getScopedRouter() under a server render, else requestRouter(host, { subscribe: true }) over stud G, then UIRouterLitElement.seekRouter(host) on stud F of brick 1   [src/router-signal-controller.ts]',
    `    RouterSignals.for(router) + watchSelection() from ${SIG_PEER} ${peerRange(B(7).name, SIG_PEER)}—holds no hook; brick ${REACH('J')[1]} registers the one onSuccess hook per router   [src/router-signal-controller.ts, src/signal-controller.ts]`,
  ],
  [
    bhead(8, `studs C · E on the plate · carries I · peers core only, optionally`),
    `    routeRef(router) → router.transitionService.onSuccess({}, …), one SubscriptionRef per router; snapshotRoute() reads globals.current/.params/.successfulTransitions; stateScope(router, state, effect) opens an Effect Scope for a state’s active lifetime on an onSuccess hook of its own, go(router, to) runs a transition as an interruptible Effect, onBefore(router, criteria, hook) through onError() run each transition hook as an Effect that may return redirect() or abort(), and resolve(router, state, token, effect) loads a state’s resolve as one—no Lit host, no brick underneath · peers effect ${peerRange(B(8).name, 'effect')}   [src/route-ref.ts, src/state-scope.ts, src/navigation.ts, src/hooks.ts, src/resolve.ts]`,
  ],
  [
    bhead(9, `studs C · E on the plate · carries J · peers core only`),
    `    RouterSignals.for(router) → attach(): one transitionService.onSuccess({}, …) hook writes a Signal.State; route · current · params · transition are Signal.Computed over it—no Lit host, no brick underneath · peers signal-polyfill ${peerRange(B(9).name, 'signal-polyfill')}   [src/router-signals.ts]`,
  ],
  [
    bhead(10, `C rail’s far seat · carries K · peers core only`),
    `    RouterStore.for(router) → attach(): one transitionService.onSuccess({}, update) hook writes MobX observables; update() reads globals.current/.params/.successfulTransitions—no Lit host, no brick underneath · peers mobx ${peerRange(B(10).name, 'mobx')}   [src/router-store.ts]`,
  ],
  [
    [BRICKS.length + 1, REGISTRY.name, REGISTRY.version, REGISTRY.files, REGISTRY.sloc, 'not a brick', `no stud on any router plate · peers core ${peerRange(REGISTRY.name, '@uirouter/core')} for its types`],
    '    types-only package: an app augments interface Register, and StateName · ParamsOf · TypedStateService narrow to its states; emits no JavaScript   [src/registry.ts]',
  ],
  [
    [BRICKS.length + 2, LINT.name, LINT.version, LINT.files, LINT.sloc, 'not a brick', 'no stud on any router plate'],
    `    lint package: plugs into ESLint and oxlint hosts rather than @uirouter/core—rows ${BRICKS.length + 1} and ${BRICKS.length + 2} are the ${COMPILE_TIME.length} compile-time packages among ${FAMILY.length} published (${COMPILE_TIME.map((r) => TABLE[r.name]).join(' and ')})`,
  ],
  [
    [BRICKS.length + COMPILE_TIME.length + 1, DEVTOOLS.name, DEVTOOLS.version, DEVTOOLS.files, DEVTOOLS.sloc, `${moldOf(INSTR_MOLD[0])} · in the tray`, `stud A · peers core ${peerRange(DEVTOOLS.name, '@uirouter/core')} only, optional`],
    '    DevtoolsPlugin implements ObservableRouterPlugin—router.plugin(DevtoolsPlugin) appends a <ui-router-devtools> panel to document.body; LazyDevtoolsPlugin records from registration and loads the panel on demand · depends on lit, d3-hierarchy, and valibot   [src/plugin.ts, src/lazy.ts]',
  ],
  [
    [BRICKS.length + COMPILE_TIME.length + 2, OTEL.name, OTEL.version, OTEL.files, OTEL.sloc, `${moldOf(INSTR_MOLD[1])} · in the tray`, `stud A · peers core ${peerRange(OTEL.name, '@uirouter/core')} only, optional`],
    `    OtelPlugin implements ObservableRouterPlugin—router.plugin(OtelPlugin, { tracer }) reports router transitions as OpenTelemetry spans; dispose() ends open spans · peers @opentelemetry/api ${peerRange(OTEL.name, '@opentelemetry/api')}   [src/plugin.ts]`,
  ],
  [
    [BRICKS.length + COMPILE_TIME.length + INSTRUMENTS.length + 1, RUNTIME.name, RUNTIME.version, RUNTIME.files, RUNTIME.sloc, `${moldOf(FREE)} · on bare ground`, `no stud on any plate · peers nothing · ${oxford(FREE_TAKERS.map((c) => c.from))} peer it ${FREE_TAKERS[0].range}, optional`],
    '    UIRouter with @uirouter/core’s object model—the state tree, the transition pipeline, and StateService—built with no dependencies; locations, url rules, resolves, and views arrive as plugins on entries of their own, and ./compat gathers them under core’s names; lit-ui-router/runtime is brick 1’s router and elements built on it, with no plate underneath   [src/router.ts, src/compat.ts]',
  ],
];
if (COMPILE_TIME.some((r) => !TABLE[r.name])) throw new Error('sheet2: every compile-time part names its table');
const TOT_F = BRICKS.reduce((a, b) => a + b.files, 0);
const TOT_L = BRICKS.reduce((a, b) => a + b.sloc, 0);
const STRUCTURE = schedule(
  'STRUCTURE SCHEDULE — one row per brick · quantized plan · courses · exact coupling and source',
  ['#', 'package', 'version', 'files', 'sloc', 'mold', 'studs', 'coupling and source'],
  SCHED.map(([head, ...ls]) => [...head, ls.map((l) => l.trim().replace(/ {2,}/g, ' ')).join(' ')]),
  `TOTAL — ${BRICKS.length} bricks drawn · ${TOT_F} authored files · ${fmt(TOT_L)} sloc on one ${CORE[2]}-file, ${fmt(CORE[3])}-line baseplate · ${COUNTED}, same basis as sheets 3 and 4`,
);
// the finished band's lowest lettering: the wholes' captions and the grounds' last line
const VH = Math.ceil(Math.max(ROW2_BOTTOM + 16 + (Math.max(...WHOLES.map((w) => w.cap.length)) - 1) * 12, ROW2_TOP + 180) + 20 + HEAD);

// ---- the massing finding, derived --------------------------------------------------------
const TILES = BRICKS.filter((b) => b.shape[0] * b.shape[1] <= 2).sort((a, b) => a.sloc - b.sloc);
const BIG = BRICKS.filter((b) => shapeName(b.shape) === '2×4').map((b) => b.n);
// the note names the 2×4s by role (renderer, server, bridge, Effect store), the plugin the 2×3 between, and every other brick a tile
const MID = BRICKS.filter((b) => shapeName(b.shape) === '2×3').map((b) => b.n);
if (BIG.join() !== '1,4,6,8' || MID.join() !== '2' || TILES.length + BIG.length + MID.length !== BRICKS.length)
  throw new Error(`sheet2: the massing note names 1, 4, 6, and 8 as the 2×4s, brick 2 the 2×3, and every other brick a tile — re-word it (2×4s ${BIG}, 2×3s ${MID}, tiles ${TILES.map((b) => b.n)} of ${BRICKS.length})`);
const tileShapes = (() => {
  const by = new Map();
  for (const b of TILES) by.set(shapeName(b.shape), (by.get(shapeName(b.shape)) ?? 0) + 1);
  return oxford([...by].map(([s, k]) => (k === 1 ? `a ${s}` : `${WORD[k]} ${s}`)));
})();
const SHAPE_WORD = { '1×1': 'one-by-one', '1×2': 'one-by-two', '2×2': 'two-by-two', '2×3': 'two-by-three', '2×4': 'two-by-four' };

// the aria-label's brick phrases, read off each brick
const looks = (n) => `brick ${n}, ${B(n).name}, a ${SHAPE_WORD[shapeName(B(n).shape)]} ${WORD[B(n).courses]} course${B(n).courses > 1 ? 's' : ''} tall`;
const Cap = (w) => w[0].toUpperCase() + w.slice(1);
// the F bricks grouped by look, in seam order: "name, a …" or "name and name, each a …"
const F_LOOKS = new Map();
for (const n of ON_F) {
  const look = looks(n).replace(/^brick \d+, [^,]+, /, '');
  F_LOOKS.set(look, [...(F_LOOKS.get(look) ?? []), B(n).name]);
}
if ([...F_LOOKS.values()].flat().length !== ON_F.length) throw new Error('sheet2: the aria-label gives every F brick a look');
const F_GROUPS = [...F_LOOKS].map(([look, names]) => `${oxford(names)}, ${names.length > 1 ? `each ${look}` : look}`);
const F_LOOK = F_GROUPS.length < 2 ? F_GROUPS.join('') : `${F_GROUPS.slice(0, -1).join(', ')}, and ${F_GROUPS.at(-1)}`;
const ARIA = `An exploded isometric LEGO assembly. A flat baseplate labeled @uirouter/core carries a grid of studs; its back row is ringed in the accent color and labeled A, router.plugin—the plugin rail. ${Cap(WORD[BRICKS.length])} bricks hover above it unseated, each with a dashed accent drop line falling onto its stud. ${Cap(looks(1))}, laid long side to the rail over its far seats, drops onto the rail; ${looks(2)}, drops onto the rail's first stud, ringed in red—the single location seat per router, so this brick swaps out core's own location plugin. ${Cap(looks(8))}, drops onto stud C (transitionService) under brick 2's lettering, ${looks(9)}, onto stud E (globals), and ${looks(10)}, onto the far seat of stud C's front rail: all ${PLATE_SEATED.length} peer core alone, and their caps carry ringed studs ${oxford(REACHES.map(([, , s]) => s))}, peered by bricks ${oxford(REACHES.map(([a]) => a))} from brick 1's cap and labeled at both ends without a drop line. ${Cap(WORD[ON1.length])} bricks drop onto ringed studs on top of brick 1, stepped in height so no brick obscures another's drop: bricks ${oxford(ON_F)}—${F_LOOK}—take stud F (seekRouter); ${looks(BRIDGE)}, takes stud G (context-request) and bridges across to a smaller dashed baseplate on the right, dropping a second line onto ringed stud H on brick 4, ui-router-server (createServerRouter). A dashed tie between the two plates is crossed out in red because @uirouter/core is an optional peer for ui-router-server and its default matcher tier never loads a plate. Named studs along the front of the plate are labeled below it, and a stud schedule explains all ${SEAMS} seams. A parts callout at upper left lists all ${BRICKS.length} bricks, a dashed spare-parts box at lower left shows ${SPARE.length} ghost one-by-one bricks (visualizer, sticky-states, dsr, and rx) that also queue on stud A, and an instruments tray at lower right holds ${INSTRUMENTS.length} unseated plugins on stud A, and ${RUNTIME.name}, the free part, stands on a bare ground slab at upper right with no drop line, peering no plate. Beneath the exploded view, the same parts appear seated in three build steps—bricks ${oxford(ON_P1)} on the plate, bricks ${oxford(ON1.filter((n) => n !== BRIDGE))} on brick 1's cap, then brick ${BRIDGE} bridging to brick 4—followed by the finished model from the opposite corner and the server side on two ground levels: browser ground under the client plate and a server shelf standing ${SHELF_STANDS} under the dashed second plate so brick 4's cap meets brick 1's across the no-DOM line. A structure schedule lists each package's file count, line count, quantized shape, and coupling API.`;
const svg = `<svg viewBox="0 0 1400 ${VH}" role="img" aria-label="${ARIA}">
${defs(P)}${huePatterns(P, BRICKS.map((b) => b.hue))}

${txt(1370, 16, 'SCALE — plan = whole studs (1 stud per 150 sloc, rounded up to the next standard brick shape) · height = one course per 3 authored files · the baseplate is not massed', 'lbls', 'end')}

<g transform="translate(0 ${HEAD})">
${partsBox}
${spareBox}
${instrBox}

${assembly}
${freePart}
${lettering}
${finishedBand}
</g>

</svg>`;

export const sheet2 = {
  num: 2, id: 'companions', rev: 'R',
  title: 'THE BRICK ASSEMBLY',
  sub: `ALTITUDE 2 — 1 baseplate, ${BRICKS.length} bricks, ${INSTRUMENTS.length} instruments, ${COMPILE_TIME.length} compile-time parts, ${FREE_PARTS.length} free part${FREE_PARTS.length === 1 ? '' : 's'} · ${TOT_F} authored files · exploded LEGO assembly naming each coupling to its API call · ${COUNTED}`,
  scale: `${WORD[BRICKS.length].toUpperCase()} PACKAGES`,
  form: 'BRICK ASSEMBLY',
  svg,
  schedules: [STRUCTURE, STUDS_TABLE],
  caption: `Every runtime companion couples through a published stud on @uirouter/core or on a lower brick, so pulling off any brick breaks only what seats on it or peers it. Only ${ON1.length} bricks seat on lit-ui-router—${WORD[ON4.length]} bridging to ui-router-server and ${REACHES.length} peering renderer-free bricks on the baseplate—leaving core's studs unchanged.`,
  notes: `
<p><strong>Why the assembly is drawn as exploded bricks.</strong> Each companion attaches through a <em>standardized coupling</em>—a published extension point on ${npmLink('@uirouter/core')} or on a lower brick—so any brick with nothing seated above it can be omitted without disturbing the rest. The exploded isometric shows each package's underside and drop line onto its exact stud; the seated model below shows the assembled silhouette across three steps and two extra corners on two ground levels (browser ground under the client plate, server shelf under the headless plate).</p>
<p><strong>Core is the baseplate and lit-ui-router is brick 1.</strong> Because every brick peers <code>@uirouter/core</code> (sheet 4), ${npmLink('lit-ui-router')} is brick 1 rather than the baseplate. Where <code>class UIRouterLit extends UIRouter</code> molds onto core directly, the graft remains thin: three published seams—<code>this.plugin(servicesPlugin)</code>, <code>this.stateRegistry.decorator('views', viewsBuilder)</code>, and <code>urlService.listen()/sync()</code>—plus one internal seam, <code>viewService._pluginapi._viewConfigFactory('lit', …)</code>.</p>
<p><strong>The plugin rail queues while the location seat swaps.</strong> <code>router.plugin()</code> forms the back rail, an open queue where external plugins (<a href="${HOME.visualizer}"><code>@uirouter/visualizer</code></a>, <a href="${HOME.sticky}"><code>sticky-states</code></a>, <a href="${HOME.dsr}"><code>dsr</code></a>, and <a href="${HOME.rx}"><code>rx</code></a>) register without knowing this repo exists. One seat on that rail is ringed red because a router holds <em>exactly one</em> location plugin: ${npmLink('ui-router-navigation-location-plugin')} swaps out core's <code>pushStateLocation</code>, peers <code>@uirouter/core</code> alone, and works identically under any UI-Router adapter.</p>
<p><strong>Brick 1 exposes two studs for its companions.</strong> ${ON1.length} bricks seat on brick 1's cap. ${npmLink('lit-ui-router-mobx')} (${fmt(B(3).sloc)} sloc) and ${npmLink('lit-ui-router-effect')} (${fmt(B(5).sloc)} sloc) query stud G (<code>requestRouter(host, { subscribe: true })</code>) first so placeholder-router upgrades reach them, falling back to stud F (<code>UIRouterLitElement.seekRouter(host)</code>, a bubbling <code>ui-router-context</code> event) when no provider answers. Neither holds a transition hook: brick 3 takes <code>RouterStore.for()</code> from ${npmLink(B(REACH('K')[1]).name)} ${peerRange(B(3).name, B(REACH('K')[1]).name)} (stud K on brick ${REACH('K')[1]}) and runs a <a href="${HOME.mobx}">MobX</a> <code>reaction</code> per host; brick 5 takes <code>routeRef()</code> and <code>snapshotRoute()</code> from ${npmLink(B(REACH('I')[1]).name)} ${peerRange(B(5).name, B(REACH('I')[1]).name)} (stud I on brick ${REACH('I')[1]}) and forks an <a href="${HOME.effect}">Effect</a> fiber per host over the returned <code>SubscriptionRef</code>. ${npmLink('lit-ui-router-ssr')} uses stud G alone—<code>lit-ui-router/context</code>, implementing the community <a href="${HOME.protocol}"><code>context-request</code> protocol</a> without <a href="${HOME.litContext}"><code>@lit/context</code></a>: <code>prerender()</code> calls <code>provideRouter()</code> and <code>withRouterSync()</code>, <code>UiViewRenderer</code> reads <code>getScopedRouter()</code>, and on the client <code>withServedRender(UiView)</code> wakes on <code>requestContext(adoptUiViewContext)</code> answered by <code>hydrateRoot()</code> via <code>provideContext()</code>.</p>
<p><strong>${Cap(WORD[PLATE_SEATED.length])} renderer-free bricks sit straight on the baseplate.</strong> ${npmLink(B(8).name)} (brick 8), ${npmLink(B(9).name)} (brick 9), and ${npmLink(B(10).name)} (brick 10) peer <code>@uirouter/core</code> and no other router package (${oxford(PLATE_SEATED.map((n) => fmt(B(n).sloc)))} sloc) and drop straight onto the baseplate: brick 8 onto stud C, brick 9 onto stud E, and brick 10 onto the far seat of stud C's front rail (<code>onSuccess()</code> queues one hook per caller). Brick 8 marks that peer optional: it types the router structurally. Each store registers one <code>transitionService.onSuccess({}, …)</code> hook per router and mirrors <code>globals</code> into an <a href="${HOME.effect}">Effect</a> <code>SubscriptionRef</code> (<code>routeRef()</code>), a <code>Signal.State</code> (<code>RouterSignals.for()</code>), or <a href="${HOME.mobx}">MobX</a> observables (<code>RouterStore.for()</code>). Each cap carries a ringed stud peered from brick 1's cap ${B(1).courses} courses above—I (<code>routeRef()</code>) by brick ${REACH('I')[0]}, J (<code>RouterSignals.for(router)</code> and <code>watchSelection()</code>) by ${npmLink(B(7).name)} (brick ${REACH('J')[0]}, ${peerRange(B(7).name, SIG_PEER)}), and K (<code>RouterStore.for(router)</code>) by brick ${REACH('K')[0]} (${peerRange(B(REACH('K')[0]).name, B(REACH('K')[1]).name)})—labeled at both ends without drop lines.</p>
<p><strong>ui-router-server stands on its own optional plate.</strong> ${npmLink('ui-router-server')} declares <code>@uirouter/core</code> as an <em>optional</em> peer (<code>peerDependenciesMeta</code>): its default <code>'matcher'</code> tier is dependency-free pattern matching, while its <code>'simulate'</code> tier lazy-imports headless <code>UIRouter</code> instances (<code>servicesPlugin</code> plus <code>serverLocationPlugin</code>, replaying mount matcher config), or takes routers the caller builds through <code>./strategies/simulate-router</code>, pooled per mount—created on demand or via <code>prewarm</code>, reset between requests, and discarded after failed transitions because core mutates registrations. Drawing it over a dashed second plate with a crossed-out tie to the client plate reflects that optional boundary. Seated, the server shelf—a DOM-free request runtime (Node ${SRV_NODE}; <a href="${HOME.connect}">Connect</a>, <a href="${HOME.vite}">Vite</a>, fetch, and <a href="${HOME.hono}">Hono</a> adapters)—stands ${SHELF_STANDS} relative to browser ground so brick 4's cap meets brick 1's for brick ${BRIDGE}. Brick 4 publishes stud H: <code>createServerRouter({ mounts }).resolve(path)</code>.</p>
<p><strong>Brick ${BRIDGE} bridges the client and server assemblies.</strong> <code>lit-ui-router-ssr</code> peers <code>lit-ui-router</code> ${peerRange(row6.name, 'lit-ui-router')} and <code>ui-router-server</code> ${peerRange(row6.name, 'ui-router-server')}, making it the sole package with drop lines onto both assemblies (G on brick 1, H on brick 4). <code>prerender()</code> compiles the mount table with <code>createServerRouter()</code>, resolves each path into a verdict, and maps shell verdicts to pages, redirects to host rules, and <code>otherwise</code> to the 404 document without touching the second plate's studs directly. Its other two peers—<a href="${HOME.ssr}"><code>@lit-labs/ssr</code></a> ${peerRange(row6.name, '@lit-labs/ssr')} and <a href="${HOME.ssrClient}"><code>@lit-labs/ssr-client</code></a> ${peerRange(row6.name, '@lit-labs/ssr-client')}—belong to the render layer and take no router stud.</p>
<p><strong>Brick size comes from quantized sloc and file counts.</strong> Plan area rounds up at 1 stud per 150 sloc to the next standard shape (1×1, 1×2, 2×2, 2×3, 2×4), and height rounds up at 1 course per 3 authored files. The quantization shows where the code weight sits: the ${BIG.length} heaviest bricks—renderer, server, prerender bridge, and <code>ui-router-effect</code> (${fmt(B(8).sloc)} sloc)—are all 2×4s, the navigation plugin is a ${shapeName(B(2).shape)} (${fmt(B(2).sloc)} sloc), and the ${TILES.length} integration adapters are ${tileShapes} tile${TILES.length > 1 ? 's' : ''} (${oxford(TILES.map((b) => fmt(b.sloc)))} sloc). Core itself (${CORE[2]} files, ${fmt(CORE[3])} sloc) stays unmassed as ground.</p>
<p><strong>How all ${FAMILY.length} published packages map onto the sheet.</strong> All ${BRICKS.length} routing runtime companions appear as bricks. ${Cap(WORD[INSTRUMENTS.length])} runtime instruments observe without routing: ${npmLink(DEVTOOLS.name)} ${DEVTOOLS.version} (${DEVTOOLS.files} files, ${fmt(DEVTOOLS.sloc)} sloc) mounts a transition-recording panel, and ${npmLink(OTEL.name)} ${OTEL.version} (${OTEL.files} files, ${fmt(OTEL.sloc)} sloc) emits OpenTelemetry spans. Both register through <code>router.plugin()</code> on stud A, peer <code>@uirouter/core</code> optionally and no other router package, and sit unseated in the instruments tray molded by the same rule (${oxford(INSTR_MOLD.map((m) => moldOf(m)))}). The remaining ${COMPILE_TIME.length} packages operate at compile time without router studs: ${npmLink(REGISTRY.name)} ${REGISTRY.version} (${REGISTRY.files} files, ${fmt(REGISTRY.sloc)} sloc) supplies TypeScript types through module augmentation of <code>Register</code> (peering <code>@uirouter/core</code> for declarations only), and ${npmLink(LINT.name)} ${LINT.version} (${LINT.files} files, ${fmt(LINT.sloc)} sloc) plugs into <a href="${HOME.eslint}">ESLint</a> and <a href="${HOME.oxlint}">oxlint</a>. ${npmLink(RUNTIME.name)} ${RUNTIME.version} (${RUNTIME.files} files, ${fmt(RUNTIME.sloc)} sloc) is the free part: it builds <code>@uirouter/core</code>'s object model with no dependencies and peers no plate, so it stands on bare ground beside the baseplate, molded by the same rule (${moldOf(FREE)}); ${oxford(FREE_TAKERS.map((c) => `<code>${c.from}</code>`))} peer it at <code>${FREE_TAKERS[0].range}</code>, both optionally. Sheet 2G draws it as a second baseplate and stands the family on the two. All counts come from <code>www/atlas.lit-ui-router.dev/data/census-bricks.json</code> (${COUNTED}).</p>`,
  key: [
    keyRow('<polygon points="4,12 16,5 30,12 30,16 16,9 4,16" class="sk fp"/><ellipse cx="10" cy="8" rx="4" ry="2.3" class="sk fp2"/><ellipse cx="24" cy="8" rx="4" ry="2.3" class="sk fp2"/>', 'published package—plan ∝ quantized sloc, courses ∝ files'),
    keyRow('<ellipse cx="24" cy="9" rx="6" ry="3.5" class="ska fp"/><ellipse cx="24" cy="9" rx="11" ry="6.5" class="ska fnone"/>', 'stud—published extension point on core or a brick'),
    keyRow('<ellipse cx="24" cy="9" rx="6" ry="3.5" class="skr fp"/><ellipse cx="24" cy="9" rx="11" ry="6.5" class="skr fnone"/>', 'location seat—one per router, swaps out core’s default'),
    keyRow('<polygon points="12,12 24,6 36,12 36,16 24,10 12,16" class="sk fp"/><ellipse cx="24" cy="8" rx="5" ry="2.8" class="ska fp"/><ellipse cx="24" cy="8" rx="9" ry="5" class="ska fnone"/>', 'ringed stud on a plate brick—peered from brick 1’s cap, labeled at both ends'),
    keyRow('<line x1="24" y1="2" x2="24" y2="16" class="ska" stroke-dasharray="6 4"/><circle cx="24" cy="16" r="2.2" class="fa"/>', 'drop line—brick seats on target stud'),
    keyRow('<rect x="4" y="4" width="40" height="11" class="sks fnone" stroke-dasharray="6 4"/>', 'second plate—optional peer, reached via lazy import'),
    keyRow('<line x1="2" y1="9" x2="44" y2="9" class="skf" stroke-dasharray="5 4"/><circle cx="23" cy="9" r="6" class="skr fp"/><line x1="19" y1="13" x2="27" y2="5" class="skr"/>', 'no coupling—server takes no stud on the client plate'),
    keyRow('<polygon points="8,12 16,7 26,12 26,15 16,10 8,15" class="sks fp" stroke-dasharray="3 2"/>', 'spare part—same stud A, outside this repo (sheet 4)'),
    keyRow('<polygon points="4,8 16,2 44,9 44,15 16,8 4,14" class="sk fp"/>', 'ground—browser DOM and server shelf across the no-DOM line'),
    keyRow('<polygon points="4,14 18,8 44,14 44,17 18,11 4,17" class="sk fp"/><polygon points="14,12 22,8 32,12 32,4 22,0 14,4" class="sk fp"/>', 'free part—a brick on bare ground, peering no plate'),
  ].join('\n'),
};
