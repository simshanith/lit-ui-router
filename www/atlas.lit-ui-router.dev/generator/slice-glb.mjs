// The slices as glTF binaries for <model-viewer>: one model per family of published packages,
// its subjects opened into rooms, their kin and working tools standing by as plain city masses.
//
// Nothing is re-measured: data/census-slices.json names who stands on a slice and files every room,
// sheet7.mjs's CITY sizes every footprint, and city-glb.mjs supplies the mass, the materials and the
// writer, so a slice is drawn in the city's own hand. Axes and lanes are the city's.
//
// A subject's lot is its city footprint at the slice's magnification, cut into its source files as a
// squarified plan: a room's area is its sloc, its height its touches. Its spec files are cut the same
// way on the annex lot behind it. Kin and working tools keep the city's footprint ruler at 1× and stand as their
// source block alone, no taller than the slice's tallest room.
import { readFileSync } from 'node:fs';
import { brotliCompressSync, constants as zlib } from 'node:zlib';
import { CITY, PLACED } from './sheet7.mjs';
import { SURVEY } from './sheet7a.mjs';
import { glbWriter, packGlb } from './glb.mjs';
import {
  DISTRICT_DASH, PIN_LIFT, PROUD, PX, RISE_SECONDS, STROKE, TIERS, border, boxFaces, indexPatterns, massPrims, materialPlan,
  meshNodes, packVertices, prim, quad, riseClip, slab, strip, vertexRuns, wornMaterials,
} from './city-glb.mjs';

const PLATE = JSON.parse(readFileSync(new URL('../data/census-slices.json', import.meta.url), 'utf8'));
const CITY_PLATE = JSON.parse(readFileSync(new URL('../data/census-city.json', import.meta.url), 'utf8'));
if (PLATE.sha !== CITY_PLATE.sha) throw new Error(`slice-glb: census-slices.json stands at ${PLATE.sha}, the cabinet at ${CITY_PLATE.sha}: run census-slices.mjs`);

/** Bytes at brotli quality 5: one model, and the set by the room it draws. */
export const BUDGET = { wire: 40 * 1024, perRoom: 240 };
export const SLICE_GLB_DIR = 'models/slices';
export const SLICES = PLATE.slices;
export const SLICE_PLATE = PLATE;

// ---- the drawing's own rules ----------------------------------------------------
// the plan's long side in model units: the city's, so a stroke is the city's stroke
const SPAN = 900;
// the subjects' ground stands to the kin's and tools' at least as this, by the smallest whole magnification
const GROUND_RATIO = 10, MAX_MAG = 12;
// the tallest room, as a share of the largest source lot's side
export const TALL = 0.3;
// model units: between a lot and the annex behind it, two subjects, the subjects and a shelf, two shelved masses, a plate and its masses
const ANNEX_GAP = 14, GUT = 44, SHELF_GUT = 64, SHELF_CLEAR = 0.9, SHELF_GAP = 22, PLATE_PAD = 14, PAD = 34;
// the wall between two rooms
const WALL = 1.6, ROOM_MIN = 0.8;
const GRID_STEP = 50, HAIR = 0.8 * PX;
const RISE_EACH = 0.6;

// a family stands abreast along the front line; the stores stand as pairs, adapter beside the package it adapts
const ROWS = {
  server: [['ui-router-server', 'lit-ui-router-ssr']],
  observers: [['ui-router-otel', 'ui-router-devtools']],
  stores: [['ui-router-registry', 'lit-ui-router-effect', 'ui-router-effect'], ['lit-ui-router-signals', 'ui-router-signals', 'lit-ui-router-mobx', 'ui-router-mobx']],
};

const r3 = (v) => Math.round(v * 1000) / 1000;
const N_OF_DIR = new Map(PLACED.map((p) => [p[2], p[0]]));
const CITY_BY_N = new Map(CITY.map((b) => [b.n, b]));
const SURVEY_BY_N = new Map(SURVEY.map((r) => [r.n, r]));
const rowsOf = (slug, kind) => PLATE.rows.filter((r) => r.slice === slug && r.kind === kind);
const blockOf = (row) => {
  const b = CITY_BY_N.get(N_OF_DIR.get(row.dir));
  if (!b) throw new Error(`slice-glb: ${row.name} stands on no lot of sheet 7`);
  return b;
};
const band = (line) => (line == null ? 'b1' : line >= 95 ? 'b1' : line >= 85 ? 'b2' : line >= 70 ? 'b3' : 'b4');

// Bruls, Huizing and van Wijk's squarified treemap: items largest first, each row laid along the shorter side
function squarify(items, x, y, w, h) {
  const total = items.reduce((a, i) => a + i.a, 0), scale = (w * h) / total;
  let rest = items.map((i) => ({ ...i, a: i.a * scale }));
  const worst = (row, side) => {
    const s = row.reduce((a, i) => a + i.a, 0);
    return Math.max((side * side * Math.max(...row.map((i) => i.a))) / (s * s), (s * s) / (side * side * Math.min(...row.map((i) => i.a))));
  };
  const out = [];
  while (rest.length) {
    const side = Math.min(w, h);
    let n = 1;
    while (n < rest.length && worst(rest.slice(0, n + 1), side) <= worst(rest.slice(0, n), side)) n += 1;
    const row = rest.slice(0, n), thick = row.reduce((a, r) => a + r.a, 0) / side;
    let off = 0;
    for (const r of row) {
      const len = r.a / thick;
      out.push(w >= h ? { ...r, x, y: y + off, w: thick, d: len } : { ...r, x: x + off, y, w: len, d: thick });
      off += len;
    }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    rest = rest.slice(n);
  }
  return out;
}

// ---- one slice's plan -------------------------------------------------------------
function planOf(slice) {
  const subjects = rowsOf(slice.slug, 'subject').map((row) => ({ row, b: blockOf(row), rooms: PLATE.rooms.filter((r) => r.pkg === row.name) }));
  const shelved = (kind) => rowsOf(slice.slug, kind).map((row) => ({ row, b: blockOf(row) }));
  const kin = shelved('kin').sort((a, c) => a.row.hop - c.row.hop || c.b.s - a.b.s);
  const tools = shelved('tool').sort((a, c) => c.b.s - a.b.s);
  const order = ROWS[slice.slug] ?? [subjects.map((s) => s.row.name)];
  if (order.flat().sort().join() !== subjects.map((s) => s.row.name).sort().join()) throw new Error(`slice-glb: ${slice.slug}'s rows do not place its subjects exactly once`);

  const area = (xs, annex) => xs.reduce((a, { b }) => a + b.s * b.s + (annex ? b.sa * b.sa : 0), 0);
  const others = area(kin) + area(tools);
  let mag = 1;
  while (mag < MAX_MAG && area(subjects, true) * mag * mag < GROUND_RATIO * others) mag += 1;

  // laid at k model units a plan unit, k settled so the padded plan's long side is SPAN
  const tall = TALL * Math.max(...subjects.map((s) => s.b.s)) * mag;
  const lay = (k) => {
    const at = new Map();
    let z = 0, W = 0;
    for (const names of order) {
      const cells = names.map((name) => subjects.find((q) => q.row.name === name)).map((s) => ({ s, ls: s.b.s * mag * k, la: s.b.sa * mag * k }));
      const depth = Math.max(...cells.map((c) => c.ls + (c.la ? ANNEX_GAP + c.la : 0)));
      let x = 0;
      // a row's lots share its front line, nearest the home corner; each annex stands behind its lot, flush on the east
      for (const { s, ls, la } of cells) {
        const wide = Math.max(ls, la);
        at.set(s.b.n, { x: x + wide - ls, z: z + depth - ls, ls, la, ax: x + wide - la, az: z + depth - ls - ANNEX_GAP - la });
        x += wide + GUT;
      }
      W = Math.max(W, x - GUT);
      z += depth + GUT;
    }
    const D = z - GUT;
    // kin along the north edge, nearest first from the west; a row past the subjects' width starts another behind it
    const plates = [];
    const shelf = (list, label, along) => {
      if (!list.length) return;
      const limit = Math.max(along === 'x' ? W : D, ...list.map((p) => p.b.s * k));
      // a shelf stands clear of the shadow the tallest room would cast on it from the home corner
      let run = 0, back = Math.max(SHELF_GUT, SHELF_CLEAR * tall * k), deep = 0;
      const e = [Infinity, Infinity, -Infinity, -Infinity];
      for (const p of list) {
        const s = p.b.s * k;
        if (run && run + s > limit) { run = 0; back += deep + SHELF_GAP; deep = 0; }
        const [x, zz] = along === 'x' ? [run, -back - s] : [-back - s, run];
        at.set(p.b.n, { x, z: zz, ls: s, la: 0 });
        e[0] = Math.min(e[0], x); e[1] = Math.min(e[1], zz); e[2] = Math.max(e[2], x + s); e[3] = Math.max(e[3], zz + s);
        run += s + SHELF_GAP;
        deep = Math.max(deep, s);
      }
      plates.push({ label, rect: [e[0] - PLATE_PAD, e[1] - PLATE_PAD, e[2] + PLATE_PAD, e[3] + PLATE_PAD] });
    };
    shelf(kin, 'kin', 'x');
    shelf(tools, 'tools', 'z');
    const ext = [Math.min(0, ...plates.map((p) => p.rect[0])) - PAD, Math.min(0, ...plates.map((p) => p.rect[1])) - PAD,
      Math.max(W, ...plates.map((p) => p.rect[2])) + PAD, Math.max(D, ...plates.map((p) => p.rect[3])) + PAD];
    return { at, plates, ext, W, D };
  };
  let k = 1, plan = lay(k);
  for (let i = 0; i < 24; i++) {
    const long = Math.max(plan.ext[2] - plan.ext[0], plan.ext[3] - plan.ext[1]);
    k *= 1 + (SPAN / long - 1) * 0.8;
    plan = lay(k);
  }
  const touches = Math.max(...subjects.flatMap((s) => s.rooms.map((r) => r.touches)));
  const per = (tall * k) / touches;
  return { subjects, kin, tools, mag, k, per, cap: per * touches, touches, ...plan };
}

// ---- prims ------------------------------------------------------------------------
// a room: the frame it is lit by, a cap and its walls; a spec room is the annex's one stone
function roomPrims(frame, w, d, h, light, spec) {
  const edge = prim('quad', frame, null, false);
  const faces = boxFaces(0, w, h, d);
  // the cap's ring and the eight uprights: a room's foot and its walls' top edges are left to its neighbours and its cap
  for (const f of ['cap', 'px', 'nx', 'pz', 'nz']) border(edge, faces[f], Math.min(STROKE, w / 2, d / 2), undefined, f === 'cap' ? undefined : ['u0', 'uU']);
  const striped = light === 'sh';
  const cap = prim('quad', spec ? 'cap-annex' : 'cap-line', `L-${light}-cap`, true, striped);
  const wall = spec ? cap : prim('quad', 'wall-line', `L-${light}-wall`, true, striped);
  slab(cap, wall, 0, w, h, d, new Set());
  return spec ? [edge, cap] : [edge, cap, wall];
}
// a closed outline on the ground, laid inside its rect
function outline(p, [x1, z1, x2, z2], y, dash) {
  const up = [0, 1, 0];
  for (const [a, b, side] of [
    [[x1, y, z1], [x2, y, z1], [0, 0, 1]], [[x1, y, z2], [x2, y, z2], [0, 0, -1]],
    [[x1, y, z1], [x1, y, z2], [1, 0, 0]], [[x2, y, z1], [x2, y, z2], [-1, 0, 0]],
  ]) strip(p, a, b, side, STROKE, up, 0.5, dash);
}

/** Where the app serves a slice's model, under the app's base. */
export const glbOf = (slug) => `${SLICE_GLB_DIR}/${slug}.glb`;

const built = new Map();
/** One slice's model and the layout the page needs beside it: pins, pick boxes, labels and the rise schedule. */
export function sliceModel(slug) {
  const slice = SLICES.find((s) => s.slug === slug);
  if (!slice) throw new Error(`slice-glb: no slice ${slug}`);
  if (!built.has(slug)) built.set(slug, writeSlice(slice));
  return built.get(slug);
}

function writeSlice(slice) {
  const P = planOf(slice);
  const cx = (P.ext[0] + P.ext[2]) / 2, cz = (P.ext[1] + P.ext[3]) / 2;
  const M0 = materialPlan(false);
  const frames = [], nodes = [], members = [], rooms = [], labels = [];
  const model = (x, z, y = 0) => [r3(x - cx), r3(y), r3(z - cz)];
  const box = (x0, z0, x1, z1, top) => [...model(x0 - 1, z0 - 1, -1), ...model(x1 + 1, z1 + 1, top + 1)];

  // ---- the ground: the grid, the shelves' plates, each subject's lots ----
  const grid = prim('quad', 'grid', null, false, true), plate = prim('quad', 'plate', null, false), edge = prim('quad', 'edge-district', null, false, true);
  // the grid covers the padded plan and no more, its lines counted from the plan's north-west corner
  const gx = (P.ext[2] - P.ext[0]) / 2 + HAIR / 2, gz = (P.ext[3] - P.ext[1]) / 2 + HAIR / 2;
  const guv = (x, z) => [(x + gx) / GRID_STEP, (z + gz) / GRID_STEP];
  quad(grid, [-gx, 0.05, -gz], [-gx, 0.05, gz], [gx, 0.05, gz], [gx, 0.05, -gz], undefined, [...guv(-gx, -gz), ...guv(-gx, gz), ...guv(gx, gz), ...guv(gx, -gz)]);
  for (const { label, rect: [x1, z1, x2, z2] } of P.plates) {
    const [a, , b] = model(x1, z1), [c, , d] = model(x2, z2);
    quad(plate, [a, 0.3, b], [a, 0.3, d], [c, 0.3, d], [c, 0.3, b]);
    outline(edge, [a, b, c, d], 0, DISTRICT_DASH[0] + DISTRICT_DASH[1]);
    labels.push({ id: label, rect: [a, b, c, d] });
  }
  nodes.push({ name: 'ground', translation: [0, 0, 0], prims: [grid, plate, edge] });

  // ---- the subjects, room by room ----
  const stagger = P.subjects.length > 1 ? 0.9 / (P.subjects.length - 1) : 0;
  P.subjects.forEach(({ row, b, rooms: files }, si) => {
    const { x, z, ls, la, ax, az } = P.at.get(b.n), sv = SURVEY_BY_N.get(b.n);
    if (!sv) throw new Error(`slice-glb: ${row.name} has no row in sheet 7A's SURVEY`);
    if (b.tier !== 'line') throw new Error(`slice-glb: ${row.name} stands on tier ${b.tier}, and a room is drawn in the line tier's stone`);
    const t0 = r3(0.05 + stagger * si);
    // the lot's own outline: the subject's frame, which its pin lights
    const lot = prim('quad', `frame-${b.n}`, null, false);
    const [lx, , lz] = model(x, z);
    outline(lot, [lx - WALL, lz - WALL, lx + ls + WALL, lz + ls + WALL], 0);
    const lotPrims = [lot];
    frames.push([b.n, TIERS[b.tier].edge, 'ink']);
    let top = 0, annexTop = 0;
    const cut = (list, spec, ox, oz, side) => squarify(list.map((r) => ({ r, a: Math.max(1, r.sloc) })), ox, oz, side, side).forEach(({ r, x: rx, y: rz, w, d }, i) => {
      const rw = Math.max(ROOM_MIN, w - WALL), rd = Math.max(ROOM_MIN, d - WALL), h = Math.max(ROOM_MIN, P.per * r.touches);
      const key = `${b.n}.${r.path}`, frame = `${spec ? 's' : 'r'}${b.n}-${i}`;
      const light = spec ? (sv.cat === 'n' ? 'bare' : 'lamp') : sv.cat === 'm' ? (r.lit ? band(sv.line) : 'sh') : { n: 'sh', e: 'e2e', u: 'bare' }[sv.cat];
      if (!light) throw new Error(`slice-glb: ${row.name} carries survey category ${sv.cat}, which lights no room`);
      const at = [rx + (w - rw) / 2, rz + (d - rd) / 2];
      const rise = spec ? [r3(t0 + 0.35), r3(t0 + 0.35 + RISE_EACH)] : [t0, r3(t0 + RISE_EACH)];
      nodes.push({ name: `${spec ? 'spec' : 'room'}-${b.n}-${i}`, translation: model(at[0], at[1]), prims: roomPrims(`frame-${frame}`, rw, rd, h, light, spec), rise });
      frames.push([frame, spec ? 'soft' : TIERS[b.tier].edge, spec ? 'soft' : 'ink']);
      rooms.push({
        key, n: b.n, frame, spec, path: r.path, sloc: r.sloc, touches: r.touches, first: r.first, last: r.last, ...(spec ? {} : { lit: r.lit }),
        h: r3(h), cap: model(at[0] + rw / 2, at[1] + rd / 2, h), box: box(at[0], at[1], at[0] + rw, at[1] + rd, h), rise,
      });
      if (spec) annexTop = Math.max(annexTop, h); else top = Math.max(top, h);
    });
    cut(files.filter((r) => !r.spec), false, x, z, ls);
    const boxes = [box(x, z, x + ls, z + ls, 0)];
    if (la) {
      cut(files.filter((r) => r.spec), true, ax, az, la);
      const dashed = prim('quad', 'edge-annex', null, false, true);
      const [qx, , qz] = model(ax, az);
      outline(dashed, [qx - WALL, qz - WALL, qx + la + WALL, qz + la + WALL], 0, 9 * PX);
      lotPrims.push(dashed);
      boxes.push(box(ax, az, ax + la, az + la, 0));
    }
    nodes.push({ name: `lot-${b.n}`, translation: [0, 0, 0], prims: lotPrims });
    members.push({
      n: b.n, kind: 'subject', h: r3(top), top: r3(top), cap: model(x + ls / 2, z + ls / 2, top + PIN_LIFT), centre: model(x + ls - Math.max(ls, la) / 2, z + ls - (ls + (la ? ANNEX_GAP + la : 0)) / 2, top / 2),
      boxes, rise: [t0, r3(t0 + RISE_EACH)], lot: r3(ls), annex: r3(la),
    });
    
  });

  // ---- kin and working tools: the city's mass, capped ----
  const late = RISE_SECONDS - RISE_EACH - 0.05;
  for (const [kind, list] of [['kin', P.kin], ['tool', P.tools]]) for (const { b } of list) {
    const { x, z, ls } = P.at.get(b.n), sv = SURVEY_BY_N.get(b.n);
    if (!sv) throw new Error(`slice-glb: member ${b.n} has no row in sheet 7A's SURVEY`);
    const h = Math.min(b.h * P.k, P.cap);
    nodes.push({ name: `mass-${b.n}`, translation: model(x, z), prims: massPrims({ ...b, s: ls, h }, sv), rise: [late, RISE_SECONDS - 0.05] });
    frames.push(M0.frames.find((f) => f[0] === b.n));
    members.push({
      n: b.n, kind, h: r3(h), top: r3(h), capped: b.h * P.k > P.cap, cap: model(x + ls / 2, z + ls / 2, h + PIN_LIFT), centre: model(x + ls / 2, z + ls / 2, h / 2),
      boxes: [box(x, z, x + ls, z + ls, h)], rise: [late, r3(RISE_SECONDS - 0.05)],
    });
  }

  const M = { ...M0, frames };
  const { glb, stats } = writeScene(nodes, M, `the ${slice.slug} slice`);
  const wire = brotliCompressSync(glb, { params: { [zlib.BROTLI_PARAM_QUALITY]: 5 } }).length;
  if (wire > BUDGET.wire) throw new Error(`slice-glb: ${slice.slug}.glb is ${wire} bytes at brotli 5, over its ${BUDGET.wire}-byte wire budget`);
  const drawn = members.length, want = slice.subjects.length + slice.kin.length + slice.tools.length;
  if (drawn !== want || rooms.length !== slice.rooms) throw new Error(`slice-glb: ${slice.slug} draws ${drawn} members and ${rooms.length} rooms, and the plate holds ${want} and ${slice.rooms}`);
  return {
    glb, M,
    layout: {
      extent: [r3((P.ext[2] - P.ext[0]) / 2), r3((P.ext[3] - P.ext[1]) / 2)], end: RISE_SECONDS, lift: PIN_LIFT,
      mag: P.mag, k: r3(P.k), per: r3(P.per), cap: r3(P.cap), touches: P.touches, members, rooms, labels,
    },
    stats: { ...stats, wire, rooms: rooms.length },
  };
}

// city-glb.mjs's writer, step for step: int16 positions per node, shared index patterns, one rise clip
function writeScene(nodes, M, name) {
  const { materials, tiles, MAT } = wornMaterials(nodes, M);
  for (const nd of nodes) {
    const reach = nd.prims.reduce((m, p) => p.pos.reduce((a, v) => Math.max(a, Math.abs(v)), m), 0);
    nd.q = Math.min(60, Math.floor(32767 / reach));
    if (nd.q < 8) throw new Error(`slice-glb: ${nd.name} reaches ${r3(reach)} units, past what 8 steps a unit hold in an int16`);
    for (const p of nd.prims) p.q = nd.q;
  }
  const w = glbWriter();
  const patterns = indexPatterns(w, nodes);
  const live = nodes.flatMap((nd) => nd.prims.filter((p) => p.n > 0));
  const { runs, counts } = vertexRuns(live);
  const views = packVertices(w, live, runs, counts, tiles);
  const once = new Map();
  const shared = (key, make) => {
    if (!once.has(key)) once.set(key, make());
    return once.get(key);
  };
  const { meshes, gNodes, parents, triangles } = meshNodes(w, shared, nodes, { patterns, runs, views, matOf: (m) => MAT.get(m) });
  const { channels, samplers } = riseClip(w, shared, nodes, parents);
  gNodes.push({ name, children: parents });
  const bin = w.bin();
  const glb = packGlb({
    asset: { version: '2.0', generator: 'www/atlas.lit-ui-router.dev/generator/slice-glb.mjs' },
    extensionsUsed: ['KHR_materials_unlit', 'KHR_materials_variants', 'KHR_mesh_quantization'],
    extensionsRequired: ['KHR_mesh_quantization'],
    extensions: { KHR_materials_variants: { variants: [{ name: 'test-light' }] } },
    scene: 0,
    scenes: [{ name, nodes: [gNodes.length - 1] }],
    nodes: gNodes,
    meshes,
    materials,
    textures: tiles.map((_, i) => ({ sampler: 0, source: i })),
    images: tiles.map((t) => ({ bufferView: views.tileViews[t], mimeType: 'image/png' })),
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    accessors: w.accessors,
    bufferViews: w.bufferViews,
    buffers: [{ byteLength: bin.length }],
    animations: [{ name: 'rise', channels, samplers }],
  }, bin);
  return { glb, stats: { bytes: glb.length, triangles, materials: materials.length, nodes: gNodes.length } };
}

/** Every slice's model as [served path, bytes], inside the set's budget. */
export function sliceGlbs() {
  const all = SLICES.map((s) => [glbOf(s.slug), sliceModel(s.slug)]);
  const set = all.reduce((a, [, m]) => a + m.stats.wire, 0);
  const rooms = all.reduce((a, [, m]) => a + m.stats.rooms, 0);
  const perRoom = Math.ceil(set / rooms);
  if (perRoom > BUDGET.perRoom) throw new Error(`slice-glb: the ${all.length} slices come to ${set} bytes at brotli 5, ${perRoom} a room across ${rooms}, over the set's ${BUDGET.perRoom}-byte-a-room budget`);
  return all.map(([path, m]) => [path, m.glb]);
}
