import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { txt, keyRow, npmUrl, schedule, dayOf } from './helpers.mjs';
import { brickKit, paintOrder } from './brick-iso.mjs';
import { cordHit, cordKit } from './connector-iso.mjs';
import { BRICK_ROWS, COMPILE_TIME, FREE_PARTS, INSTRUMENTS, COURSES, FILES_PER_COURSE, SHAPE, SLOC_PER_STUD, STUDS } from './sheet2.mjs';
import { BUILD_MODELS } from './sheet2c.mjs';

const P = 's2e';

// ---- census: consumers from census-consumers.json, builds from census-builds.json, the family from census-bricks.json ----
const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const CONS = read('census-consumers.json');
const BUILDS = read('census-builds.json');
const BRICKS = read('census-bricks.json');
for (const [name, plate] of [['census-builds.json', BUILDS], ['census-bricks.json', BRICKS]])
  if (plate.sha !== CONS.sha) throw new Error(`sheet 2E: census-consumers.json is at ${CONS.sha} but ${name} at ${plate.sha}`);
if (CONS.basis.atlasApp.sha !== BUILDS.basis.atlasApp.sha) throw new Error('sheet 2E: census-consumers.json and census-builds.json read the atlas app at two shas');
const COUNTED = `counted at ${CONS.ref} @ ${CONS.sha} (${dayOf(CONS.generatedAtTime)}), the atlas app at ${CONS.basis.atlasApp.ref} @ ${CONS.basis.atlasApp.sha}`;
const fmt = (v) => v.toLocaleString('en-US');
const WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'twenty-one', 'twenty-two', 'twenty-three', 'twenty-four', 'twenty-five', 'twenty-six', 'twenty-seven', 'twenty-eight', 'twenty-nine', 'thirty'];
const Cap = (w) => w[0].toUpperCase() + w.slice(1);
const listOf = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const oxford = (xs) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}`);
const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;
const shapeName = ([w, d]) => `${w}×${d}`;

// ---- the family: sheet 2's bricks, its compile-time parts, and its free parts, at sheet 2's mold and numbered as its schedule numbers them ----
const NON_BRICKS = [...COMPILE_TIME, ...FREE_PARTS].map(({ name }) => BRICKS.rows.find((r) => r.name === name) ?? (() => { throw new Error(`sheet 2E: census-bricks.json has no ${name} row`); })());
const FAMILY = [
  ...BRICK_ROWS.map((b) => ({ n: b.n, name: b.name, disp: b.disp, files: b.files, sloc: b.sloc, shape: b.shape, courses: b.courses, hue: b.hue })),
  ...NON_BRICKS.map((r, i) => ({ n: BRICK_ROWS.length + 1 + i + (i < COMPILE_TIME.length ? 0 : INSTRUMENTS.length), name: r.name, disp: r.name, files: r.files, sloc: r.sloc, shape: SHAPE(STUDS(r.sloc)), courses: COURSES(r.files), hue: null })),
];
for (const r of NON_BRICKS) {
  const b = FAMILY.find((x) => x.name === r.name);
  if (b.shape.join('x') !== r.shape || b.courses !== r.courses) throw new Error(`sheet 2E: ${r.name} molds differently here than in census-bricks.json`);
}
// sheet 2's instruments seat no brick: they stay out of the family, and a consumer's pins and build are its parts with them lifted off
const INSTR = new Set(INSTRUMENTS.map((r) => r.name));
for (const n of INSTR) if (!BRICKS.rows.some((r) => r.name === n)) throw new Error(`sheet 2E: census-bricks.json has no instrument ${n}`);
if (FAMILY.length !== BRICKS.rows.length - 1 - INSTR.size) throw new Error(`sheet 2E: census-bricks.json lists ${BRICKS.rows.length - 1 - INSTR.size} family parts besides the instruments but ${FAMILY.length} are drawn`);
const byName = (name) => FAMILY.find((b) => b.name === name) ?? (() => { throw new Error(`sheet 2E: ${name} is not a family part`); })();
const FB = (n) => FAMILY.find((b) => b.n === n);

// ---- the consumers: both readings; the second carries the atlas app ----
const KIND = { 'sample-app': ['S', 'sample app'], 'docs-site': ['D', 'docs site'], example: ['E', 'example'], 'atlas-app': ['A', 'atlas app'] };
const keyOf = (names) => [...names].sort().join(' + ');
const lift = (xs) => xs.filter((p) => !INSTR.has(p));
const ROWS = CONS.withAtlas.rows.map((r) => {
  if (r.build !== (r.parts.length ? keyOf(r.parts) : null)) throw new Error(`sheet 2E: ${r.name}'s build key disagrees with its parts`);
  const parts = lift(r.parts);
  return { ...r, parts, pinned: lift(r.pinned), build: parts.length ? keyOf(parts) : null, instruments: r.parts.filter((p) => INSTR.has(p)) };
});
if (ROWS.length !== CONS.withAtlas.totals.consumers || CONS.rows.length !== CONS.totals.consumers) throw new Error('sheet 2E: census-consumers.json totals disagree with its rows');
if (ROWS.length !== BUILDS.withAtlas.consumers.length) throw new Error('sheet 2E: census-consumers.json and census-builds.json survey different consumers');
const ATLAS_ROWS = ROWS.filter((r) => r.kind === 'atlas-app');
if (ATLAS_ROWS.length !== 1 || CONS.rows.some((r) => r.kind === 'atlas-app')) throw new Error('sheet 2E: the second reading should add the atlas app alone');
// build order is sheet 2C's; the consumer with no build after the cabinet's builds, the atlas app last
const MODEL_OF = new Map(BUILD_MODELS.map((m) => [keyOf(m.bricks.map((b) => b.name)), m]));
const KIND_RANK = Object.keys(KIND);
const rank = (r) => (r.kind === 'atlas-app' ? 1e3 : r.build ? BUILD_MODELS.indexOf(MODEL_OF.get(r.build)) : BUILD_MODELS.length - 0.5);
const CONSUMERS = [...ROWS].sort((a, b) => rank(a) - rank(b) || KIND_RANK.indexOf(a.kind) - KIND_RANK.indexOf(b.kind) || ROWS.indexOf(a) - ROWS.indexOf(b)).map((r, i) => {
  if (r.build && !MODEL_OF.has(r.build)) throw new Error(`sheet 2E: ${r.name}'s build ${r.build} is no model on sheet 2C`);
  if (r.build !== (r.parts.length ? keyOf(r.parts) : null)) throw new Error(`sheet 2E: ${r.name}'s build key disagrees with its parts`);
  const shape = SHAPE(STUDS(r.sloc)), courses = COURSES(r.files);
  // a consumer's shape is the plate's, or sheet 2's rule has drifted from the probe's
  if (shape.join('x') !== r.shape || courses !== r.courses || STUDS(r.sloc) !== r.studs) throw new Error(`sheet 2E: ${r.name} molds ${shapeName(shape)} × ${courses} here but ${r.shape} × ${r.courses} on the plate`);
  const pins = r.pinned.map(byName).sort((x, y) => x.n - y.n);
  const anchor = [...pins].sort((x, y) => y.sloc - x.sloc || x.n - y.n)[0] ?? null;
  return { ...r, k: i + 1, letter: KIND[r.kind]?.[0] ?? (() => { throw new Error(`sheet 2E: ${r.name} is a ${r.kind}, which the key has no letter for`); })(), kindWord: KIND[r.kind][1],
    shape, pins, anchor, model: r.build ? MODEL_OF.get(r.build) : null, atlas: r.kind === 'atlas-app' };
});
const ATLAS_C = CONSUMERS.find((c) => c.atlas);
const BARE = CONSUMERS.filter((c) => !c.pins.length);

// ---- the drawing kit: geometry in sheet 2's plan units, 40 a stud and 24 a course, drawn at the panels' pitch ----
const U = 18;
const K = U / 40;
const kit = brickKit({ U, p: P });
const { SH, RY } = kit;
const STUD = 40, CRS = 24;
const pt = (ox, oy, x, y, z) => kit.pt(ox, oy, x * K, y * K, z * K);
const cords = cordKit({ U, pt: kit.pt });
// the strands paint over every round plate, so a cord's own end plates cannot hide it: they are left out of its hit test
const hitBy = (curve, masses, project) => cordHit({ ...curve, cap: { ...curve.cap, r: 1e-3 } }, masses, project);
const GROUND_H = CRS;
const LIFT = 3 * CRS, GAP = CRS;
const overlap = (a, b) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.d - 0.01 && b.y < a.y + a.d - 0.01;
const inside = (px, py, b) => px > b.x && px < b.x + b.w && py > b.y && py < b.y + b.d;
const hull = (pts) => {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => list.reduce((h, p) => {
    while (h.length > 1 && cross(h.at(-2), h.at(-1), p) <= 0) h.pop();
    return [...h, p];
  }, []);
  return [...half(s).slice(0, -1), ...half([...s].reverse()).slice(0, -1)];
};
const silhouette = (o, ox, oy) => hull([[o.x, o.y], [o.x + o.w, o.y], [o.x, o.y + o.d], [o.x + o.w, o.y + o.d]]
  .flatMap(([x, y]) => [pt(ox, oy, x, y, o.z0), pt(ox, oy, x, y, o.z0 + o.h + (o.ground ? 0 : (SH + RY) / K))]));
// separating axis between two convex polygons, inflated by `pad` along every axis
const meets = (a, b, pad = 0) => {
  for (const set of [a, b])
    for (let i = 0; i < set.length; i++) {
      const p = set[i], q = set[(i + 1) % set.length], ax = -(q[1] - p[1]), ay = q[0] - p[0], len = Math.hypot(ax, ay) || 1;
      const pa = a.map(([x, y]) => (x * ax + y * ay) / len), pb = b.map(([x, y]) => (x * ax + y * ay) / len);
      if (Math.min(...pa) - Math.max(...pb) >= pad || Math.min(...pb) - Math.max(...pa) >= pad) return false;
    }
  return true;
};
const rectPoly = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const circlePoly = ([cx, cy], r) => Array.from({ length: 12 }, (_, i) => [cx + r * Math.cos((i * Math.PI) / 6), cy + r * Math.sin((i * Math.PI) / 6)]);
const studsOf = (b) => {
  const out = [];
  for (let i = 0; i < b.ws; i++) for (let j = 0; j < b.ds; j++) out.push({ key: `${i},${j}`, x: b.x + (i + 0.5) * STUD, y: b.y + (j + 0.5) * STUD });
  return out;
};
const top = (b) => b.z0 + b.h;
// a brick's studs no other brick stands over
const freeStuds = (b, all) => studsOf(b).filter((s) => !all.some((o) => o !== b && !o.ground && Math.abs(o.z0 - top(b)) < 0.01 && inside(s.x, s.y, o)));

// ---- seating: each consumer hovers over the family part it pins and drops onto a ringed stud ----
// A consumer pinning two parts whose tops are coplanar straddles them, dropping onto each; otherwise it drops onto its heaviest
// pin, or onto another pin where from over the heaviest no cord runs clear, and reaches each other pin by a cord. It hovers at
// the lowest height clear of everything under its plan, and its stud is under no consumer seated before it, so no drop passes
// through a brick.
function placements(studs, ws, ds) {
  const out = [];
  for (const [w, d] of ws === ds ? [[ws, ds]] : [[ws, ds], [ds, ws]])
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) {
      const x = studs[0].x - (i + 0.5) * STUD, y = studs[0].y - (j + 0.5) * STUD;
      const r = { x, y, w: w * STUD, d: d * STUD, ws: w, ds: d };
      if (studs.every((s) => inside(s.x, s.y, r))) out.push(r);
    }
  return out;
}
// every order of a list, the given order first
const orders = (xs) => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((o) => [x, ...o])));
const stringOf = (part, b, route) => ({ part, box: route.box, b, fromKey: route.f.key, toKey: route.e.key, curve: route.curve, front: route.front, hang: !!route.hang, to: [route.e.x, route.e.y, top(route.box)] });
const S = (o) => ({ x: o.x * K, y: o.y * K, w: o.w * K, d: o.d * K, z0: o.z0 * K, h: o.h * K });
const massOf = (o, end) => ({ id: o.consumer ? o.consumer.name : o.ground ? 'ground' : `brick ${o.part.n}`, poly: silhouette(o, 0, 0), box: S(o), end });
const onScreen = (q) => kit.pt(0, 0, ...q);
const cordsOf = (c) => c.pins.filter((x) => x !== c.anchor).length;
const nearFirst = (p, q) => Math.hypot(...p.from.map((v, k) => v - p.to[k])) - Math.hypot(...q.from.map((v, k) => v - q.to[k]));
const sharedArea = (r, p) => Math.max(0, Math.min(r.x + r.w, p.x + p.w) - Math.max(r.x, p.x)) * Math.max(0, Math.min(r.y + r.d, p.y + p.d) - Math.max(r.y, p.y));
// the scene a panel seats into: its family, the consumers placed so far, the studs dropped onto, and the cords drawn
function seatingOf(family, { lift, levels }) {
  const st = { family, placed: [], dropTaken: new Set(), strings: [], lift, levels };
  st.all = () => [...family, ...st.placed];
  st.pinBox = (c, b) => family.find((o) => o.part === b) ?? (() => { throw new Error(`sheet 2E: ${c.name} pins brick ${b.n}, which this model does not draw`); })();
  st.capped = (o) => st.strings.filter((t) => t.box === o || t.part === o);
  return st;
}
// the free studs of the pinned part a cord may end on: none dropped onto, and, unless `share`, none another cord's plate seats on
const endsOf = (st, box, b, scene, share) => freeStuds(box, scene).filter((s) => !st.dropTaken.has(`${b.n}:${s.key}`) && (share || !st.capped(box).some((t) => t.toKey === s.key)));
// a consumer's free underside studs: the cells over none of the parts it seats on, and none another cord hangs from
const underStuds = (st, part) => studsOf(part).map((s) => ({ ...s, key: `u:${s.key}` }))
  .filter((s) => !part.drops.some(([, , , n]) => inside(s.x, s.y, st.family.find((o) => o.part?.n === n))) && !st.capped(part).some((t) => t.fromKey === s.key));
// what a hanging cord meets: it may pass in front of the parts beneath its consumer and over its own plate's part, and misses
// every other mass outright, or under `front` passes only above or in front of it too; the hanging plate's rim is tested with it
function hangHit(part, box, scene, curve, front) {
  const beneath = (o) => overlap(o, part) && top(o) <= part.z0 + 0.01;
  const masses = scene.filter((o) => o !== part && !o.bare).map((o) => massOf(o, front || o === box || !!o.ground || beneath(o)));
  const [x, y, z] = curve.from, r = cords.cap.r;
  const rim = Array.from({ length: 8 }, (_, k) => [x + r * Math.cos((k * Math.PI) / 4), y + r * Math.sin((k * Math.PI) / 4), z - cords.cap.h]);
  return hitBy({ ...curve, pts: [...rim, ...curve.pts] }, masses, onScreen);
}
// a hanging route: of every free underside stud and every free stud of the part, the nearest pair whose cord drops clear
function hangFor(st, part, b, scene, share) {
  const box = st.family.find((o) => o.part === b);
  const pairs = underStuds(st, part).flatMap((f) => endsOf(st, box, b, scene, share).map((e) => ({ f, e, from: [f.x * K, f.y * K, part.z0 * K], to: [e.x * K, e.y * K, top(box) * K] }))).sort(nearFirst);
  for (const front of [false, true])
    for (const r of pairs) {
      const curve = { ...cords.curve(r.from, r.to, { under: true }), via: [] };
      if (!hangHit(part, box, scene, curve, front)) return { ...r, curve, front, box, hang: true };
    }
  return null;
}
// a straight cord from the consumer's top: the nearest pair of free studs whose cord misses every other mass outright, else
// passes only above or in front of them; never behind or through. Under `share` two cords may leave one round plate on the consumer
function straightFor(st, part, b, scene, share) {
  const box = st.family.find((o) => o.part === b);
  const tops = studsOf(part).filter((s) => share || !st.capped(part).some((t) => t.fromKey === s.key));
  const pairs = tops.flatMap((f) => endsOf(st, box, b, scene, share).map((e) => ({ f, e, from: [f.x * K, f.y * K, top(part) * K], to: [e.x * K, e.y * K, top(box) * K] }))).sort(nearFirst);
  const masses = (front) => scene.filter((o) => !o.bare || o === part).map((o) => massOf(o, front || o === part || o === box || !!o.ground));
  for (const front of [false, true]) {
    const route = pairs.map((r) => ({ ...r, curve: cords.curveVia(r.from, [], r.to), front })).find((r) => !hitBy(r.curve, masses(front), onScreen));
    if (route) return { ...route, box };
  }
  return { pairs, masses };
}
// a cord's route from the consumer to the pinned part over `scene`, in order: hanging from the consumer's underside, leaving its
// top straight, and under `wind` bending and winding round what stands in its way; each first onto a free stud of the part, then
// onto a round plate another cord already seats where the part, or the consumer's own cap, has fewer free studs than cords
function routeFor(st, part, b, scene, { wind = false } = {}) {
  for (const share of [false, true]) {
    const hang = hangFor(st, part, b, scene, share);
    if (hang) return hang;
  }
  const missed = [];
  for (const share of [false, true]) {
    const straight = straightFor(st, part, b, scene, share);
    if (straight.curve) return straight;
    missed.push(straight);
  }
  if (!wind) return null;
  for (const { pairs, masses } of missed) {
    const wound = windFor(st, part, b, scene, pairs, masses);
    if (wound) return wound;
  }
  return null;
}
// the shortest winding route over the nearest pairs of studs: through a corner a stud out from a mass, over its top, or resting on a free stud
function windFor(st, part, b, scene, pairs, masses) {
  const rest = scene.filter((o) => !o.ground && !o.bare && o !== part).flatMap((o) => freeStuds(o, scene).filter((s) => !st.capped(o).some((t) => t.toKey === s.key || t.fromKey === s.key)).map((s) => [s.x * K, s.y * K, top(o) * K + SH]));
  const around = scene.filter((o) => !o.ground).map(S);
  const box = st.family.find((o) => o.part === b);
  for (const front of [false, true])
    for (const r of pairs.slice(0, 6)) {
      const curve = cords.route(r.from, r.to, masses(front), { project: onScreen, hit: hitBy, rest, around });
      if (curve) return { ...r, curve, front, box };
    }
  return null;
}
// a consumer that pins nothing stands on the ground beside the parts
function seatBare(st, c) {
  const g = st.family.find((o) => o.ground);
  const r = { x: g.x + STUD, y: g.y + STUD, w: c.shape[0] * STUD, d: c.shape[1] * STUD, ws: c.shape[0], ds: c.shape[1] };
  if (r.x + r.w > g.x + g.w || r.y + r.d > g.y + g.d) throw new Error(`sheet 2E: ${c.name} is wider than its ground`);
  st.placed.push({ ...r, z0: top(g), h: c.courses * CRS, consumer: c, drops: [], bare: true });
}
// a ray toward the sheet's corner, +x, +y and +z in equal measure, from a point: does it pass through a box
const rayHits = (q, o) => {
  let t0 = 1e-6, t1 = Infinity;
  for (const [v, lo, hi] of [[q[0], o.x, o.x + o.w], [q[1], o.y, o.y + o.d], [q[2], o.z0, o.z0 + o.h]]) {
    t0 = Math.max(t0, lo - v);
    t1 = Math.min(t1, hi - v);
  }
  return t0 < t1 - 1e-6;
};
// a drop from a consumer's underside at `from` to a stud's cap at `to`, sampled along its fall: any part of it behind a family brick
const dropHidden = (st, s, from, to) => Array.from({ length: 9 }, (_, k) => to + ((k + 0.5) / 9) * (from - to)).some((z) => st.family.some((o) => !o.ground && rayHits([s.x, s.y, z], o)));
// the spots a consumer may take: a straddle over a free stud of two coplanar pins, else over a free stud of its heaviest pin,
// or, `wide`, of any part it pins
function candidatesOf(st, c, wide = false) {
  const free = (b) => freeStuds(st.pinBox(c, b), st.all()).filter((s) => !st.dropTaken.has(`${b.n}:${s.key}`) && !st.placed.some((p) => inside(s.x, s.y, p)));
  // a straddle never drops onto a one-stud part: its sole stud stays free for the cords other consumers run to it
  const many = (b) => st.pinBox(c, b).ws * st.pinBox(c, b).ds > 1;
  const coplanar = c.pins.flatMap((a, i) => c.pins.slice(i + 1).map((b) => [a, b])).filter(([a, b]) => many(a) && many(b) && Math.abs(top(st.pinBox(c, a)) - top(st.pinBox(c, b))) < 0.01);
  let out = coplanar.flatMap(([a, b]) => free(a).flatMap((sa) => free(b).flatMap((sb) => placements([sa, sb], c.shape[0], c.shape[1]).map((r) => ({ r, seats: [[a, sa], [b, sb]], straddle: true })))));
  if (!out.length || wide) out = (wide ? c.pins : [c.anchor]).flatMap((b) => free(b).flatMap((s) => placements([s], c.shape[0], c.shape[1]).map((r) => ({ r, seats: [[b, s]], straddle: false }))));
  // a drop falls in view: no brick stands between it and the sheet's corner
  out = out.filter((cand) => cand.seats.every(([b, s]) => !dropHidden(st, s, heightAt(st, c, cand), top(st.pinBox(c, b)))));
  if (!out.length) throw new Error(`sheet 2E: ${c.name} finds no free stud on brick ${c.anchor.n} that no consumer covers`);
  // a corded consumer may hover higher, a course at a time, where that lets its cords and the others' run clear
  return cordsOf(c) ? [...out, ...out.flatMap((cand) => [1, 2, 3, 4].map((k) => ({ ...cand, up: k * CRS })))] : out;
}
// a spot's height: over everything under its plan; a consumer with no cord on a level of its own, a course above the one seated before it
function heightAt(st, c, cand) {
  const hover = Math.max(...st.all().filter((o) => !o.ground && overlap(o, cand.r)).map((o) => top(o) + (o.consumer ? GAP : st.lift)), 0);
  const stacked = st.levels && !cordsOf(c) ? st.placed.filter((p) => !p.bare).map((p) => top(p) + GAP) : [];
  return (cand.up ?? 0) + Math.max(hover, ...cand.seats.map(([b]) => top(st.pinBox(c, b)) + st.lift), ...stacked);
}
// a spot's score: cords that cannot route from it, cords it hides that cannot reroute, its lift, the anchor's studs it covers,
// the plan it shares with consumers seated before it, its distance from the anchor's centre
function scoreOf(st, c, cand) {
  const trial = { ...cand.r, z0: heightAt(st, c, cand), h: c.courses * CRS, consumer: c, drops: cand.seats.map(([b, s]) => [s.x, s.y, 0, b.n]) }, scene = [...st.all(), trial];
  const anchorBox = st.pinBox(c, c.anchor);
  const unroutable = c.pins.filter((x) => !cand.seats.some(([b]) => b === x)).filter((x) => !routeFor(st, trial, x, scene)).length;
  const blocks = st.strings.filter((t) => {
    if (!hitBy(t.curve, [massOf(trial, true)], onScreen)) return false;
    st.strings.splice(st.strings.indexOf(t), 1);
    const ok = routeFor(st, t.part, t.b, scene);
    st.strings.push(t);
    return !ok;
  }).length;
  const covered = freeStuds(anchorBox, st.all()).filter((s) => !st.dropTaken.has(`${c.anchor.n}:${s.key}`) && inside(s.x, s.y, cand.r)).length;
  const shared = st.placed.filter((p) => !p.bare).reduce((a, p) => a + sharedArea(cand.r, p), 0) / (STUD * STUD);
  return [unroutable, blocks, cand.up ?? 0, covered, shared, Math.hypot(cand.r.x + cand.r.w / 2 - anchorBox.x - anchorBox.w / 2, cand.r.y + cand.r.d / 2 - anchorBox.y - anchorBox.d / 2)];
}
// whether a cord is hidden by any of `masses`' boxes: a hanging one by its own test, a top one passing them only above or in front
const hiddenBy = (t, boxes) => (t.hang ? hangHit(t.part, t.box, boxes, t.curve, true) : hitBy(t.curve, boxes.filter((o) => !o.bare || o === t.part).map((o) => massOf(o, true)), onScreen));
// lift a cord off its rings, and seat a new route's
const unring = (st, t) => {
  if (!t.hang && !st.strings.some((o) => o.part === t.part && o.fromKey === t.fromKey)) t.part.rings?.delete(t.fromKey);
  if (!st.strings.some((o) => o.box === t.box && o.toKey === t.toKey)) t.box.rings?.delete(t.toKey);
};
const ring = (part, route) => {
  (route.box.rings ??= new Set()).add(route.e.key);
  if (!route.hang) (part.rings ??= new Set()).add(route.f.key);
};
// a cord the new consumer would hide reroutes over the scene as it stands
function rerouteRound(st, part) {
  for (const t of [...st.strings]) {
    if (t.part === part || !hiddenBy(t, [part])) continue;
    st.strings.splice(st.strings.indexOf(t), 1);
    const route = routeFor(st, t.part, t.b, st.all(), { wind: true });
    if (!route) { st.strings.push(t); continue; }
    unring(st, t);
    ring(t.part, route);
    st.strings.push(stringOf(t.part, t.b, route));
  }
}
// seat one consumer at its best spot, drop it onto its seats, and cord it to each other pin; where no seat over its heaviest pin
// lets every cord run clear, it seats over whichever part it pins does
function seatOne(st, c) {
  const snap = { dropTaken: new Set(st.dropTaken), placed: st.placed.length, strings: [...st.strings], rings: new Map(st.all().map((o) => [o, o.rings && new Set(o.rings)])) };
  try {
    seatAt(st, c, false);
  } catch (e) {
    if (!/no cord/.test(e.message)) throw e;
    st.dropTaken = snap.dropTaken;
    st.placed.length = snap.placed;
    st.strings = snap.strings;
    for (const [o, r] of snap.rings) if (r) o.rings = r; else delete o.rings;
    seatAt(st, c, true);
  }
}
function seatAt(st, c, wide) {
  const best = candidatesOf(st, c, wide).map((cand) => ({ cand, s: scoreOf(st, c, cand) })).sort((p, q) => p.s.reduce((d, v, k) => d || v - q.s[k], 0))[0].cand;
  const part = { ...best.r, z0: heightAt(st, c, best), h: c.courses * CRS, consumer: c, drops: [], straddle: best.straddle };
  for (const [b, s] of best.seats) {
    st.dropTaken.add(`${b.n}:${s.key}`);
    (st.pinBox(c, b).rings ??= new Set()).add(s.key);
    part.drops.push([s.x, s.y, top(st.pinBox(c, b)), b.n]);
  }
  st.placed.push(part);
  c.seatedOn = best.seats.map(([b]) => b);
  for (const b of c.pins.filter((x) => !c.seatedOn.includes(x))) {
    const route = routeFor(st, part, b, st.all(), { wind: true });
    if (!route) throw new Error(`sheet 2E: no cord, hanging, straight or winding, runs clear from ${c.name} to brick ${b.n}`);
    ring(part, route);
    st.strings.push(stringOf(part, b, route));
  }
  rerouteRound(st, part);
}
// every cord drawn passes every mass but above or in front of it, so nothing drawn over it hides it; one a later consumer hides
// winds round it, and the guard throws when none can
function rewindHidden(st) {
  for (const t of [...st.strings]) {
    if (!hiddenBy(t, st.all())) continue;
    st.strings.splice(st.strings.indexOf(t), 1);
    unring(st, t);
    const route = routeFor(st, t.part, t.b, st.all(), { wind: true });
    if (!route) throw new Error(`sheet 2E: the cord from ${t.part.consumer.name} to brick ${t.b.n} passes behind or through a mass, and no other route clears it`);
    ring(t.part, route);
    st.strings.push(stringOf(t.part, t.b, route));
  }
}
function seatConsumers(family, consumers, { lift = LIFT, levels = true, turn = 0 } = {}) {
  const st = seatingOf(family, { lift, levels });
  const order = orders([...consumers].sort((a, b) => cordsOf(a) - cordsOf(b) || b.courses - a.courses || b.shape[0] * b.shape[1] - a.shape[0] * a.shape[1] || a.k - b.k))[turn];
  if (!order) throw new Error(`sheet 2E: no seating order lets every cord of ${listOf(consumers.map((c) => c.name))} run clear`);
  for (const c of order) (c.pins.length ? seatOne : seatBare)(st, c);
  rewindHidden(st);
  return { placed: st.placed, strings: st.strings };
}

// ---- the guards every panel keeps ----
const DRAWN = [];
const ringedAt = (box, x, y) => box?.rings?.has(studsOf(box).find((s) => s.x === x && s.y === y)?.key);
// each consumer at its own mold, every pin a drop or a cord
function guardConsumers(where, placed, strings) {
  const drawn = placed.map((p) => p.consumer.k);
  if (new Set(drawn).size !== drawn.length) throw new Error(`sheet 2E: ${where}: a consumer is drawn twice`);
  for (const p of placed) {
    const c = p.consumer;
    if (![[c.shape[0], c.shape[1]], [c.shape[1], c.shape[0]]].some(([w, d]) => w === p.ws && d === p.ds) || p.h !== c.courses * CRS)
      throw new Error(`sheet 2E: ${where}: ${c.name} is drawn ${p.ws}×${p.ds} × ${p.h / CRS} but molds ${shapeName(c.shape)} × ${c.courses}`);
    const coupled = [...p.drops.map((d) => d[3]), ...strings.filter((t) => t.part === p).map((t) => t.b.n)].sort((a, b) => a - b);
    if (coupled.join() !== c.pins.map((b) => b.n).join()) throw new Error(`sheet 2E: ${where}: ${c.name} pins ${c.pins.map((b) => b.n)} but couples to ${coupled}`);
  }
}
// every drop and every cord ends on a ringed stud, and no two bricks overlap in plan on one level
function guard(where, family, placed, strings) {
  guardConsumers(where, placed, strings);
  for (const p of placed) for (const [x, y, , n] of p.drops) if (!ringedAt(family.find((o) => o.part?.n === n), x, y)) throw new Error(`sheet 2E: ${where}: ${p.consumer.name} drops onto no ringed stud`);
  for (const t of strings) if (!ringedAt(t.box, t.to[0], t.to[1])) throw new Error(`sheet 2E: ${where}: a cord ends on no ringed stud`);
  const boxes = [...family.filter((o) => !o.ground), ...placed];
  const idOf = (o) => (o.consumer ? o.consumer.name : `brick ${o.part.n}`);
  const clash = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => overlap(a, b) && a.z0 < top(b) - 0.01 && b.z0 < top(a) - 0.01).map((b) => `${idOf(a)} and ${idOf(b)}`));
  if (clash.length) throw new Error(`sheet 2E: ${where}: ${clash.join(', ')} overlap in plan on one level`);
}

// ---- drawing a seated scene: family bricks and consumers back to front with their drops, the cords over them, then marks ----
const drop = (ox, oy, x, y, zFrom, zTo) => {
  const [cx, y0] = pt(ox, oy, x, y, zFrom);
  const [cx2, yTo] = pt(ox, oy, x, y, zTo);
  if (Math.abs(cx - cx2) > 0.25) throw new Error('sheet 2E: a drop would lean');
  const y1 = (yTo - SH - RY - 1).toFixed(1);
  return `<line x1="${cx}" y1="${y0}" x2="${cx}" y2="${y1}" class="ska" stroke-dasharray="6 4"/>\n<circle cx="${cx}" cy="${y1}" r="2.2" class="fa"/>`;
};
function drawScene(ox, oy, family, placed, strings) {
  const boxes = [...family, ...placed];
  return [...paintOrder(boxes).map((i) => {
    const b = boxes[i];
    if (b.ground) return kit.block(ox, oy, b.x * K, b.y * K, b.w * K, b.d * K, b.z0 * K, b.h * K, { edge: b.edge ?? 'sk' });
    if (b.plate) return kit.plate(ox, oy, b.ws, b.ds, { x: b.x * K, y: b.y * K, z0: b.z0 * K, edge: b.edge ?? 'sk', dash: b.dash ?? '', covered: (ci, cj) => boxes.some((o) => !o.ground && o !== b && Math.abs(o.z0 - top(b)) < 0.01 && inside(b.x + (ci + 0.5) * STUD, b.y + (cj + 0.5) * STUD, o)) });
    if (b.consumer) {
      const fall = b.drops.map(([x, y, z]) => drop(ox, oy, x, y, b.z0, z + SH / K)).join('\n');
      // a hanging cord and its caps paint just before their consumer, which hides what sits behind its faces
      const hung = strings.filter((t) => t.hang && t.part === b).map((t) => cords.cord(ox, oy, null, null, { curve: t.curve })).join('\n');
      return `${hung}${hung ? '\n' : ''}${fall}\n${kit.brick(ox, oy, b.x * K, b.y * K, b.ws, b.ds, b.consumer.courses, { z0: b.z0 * K, edge: b.consumer.atlas ? 'ska' : 'sk', studEdge: b.consumer.atlas ? 'ska' : 'sk', cap: 'fp', ringStuds: b.rings ?? new Set() })}`;
    }
    return kit.brick(ox, oy, b.x * K, b.y * K, b.ws, b.ds, b.part.courses, { z0: b.z0 * K, studEdge: 'sk', ringStuds: b.rings ?? new Set(), hue: b.part.hue });
  }), ...[...new Map(strings.filter((t) => !t.hang).flatMap((t) => [t.curve.from, t.curve.to]).map((P) => [P.join(), P])).values()].map((P) => cords.capSvg(ox, oy, P)),
  ...strings.filter((t) => !t.hang).map((t) => cords.strandSvg(ox, oy, t.curve))].join('\n');
}
// marks: a family brick's number in a circle, a consumer's number and kind letter in an accent tag; each in clear air
// off its own roof, 24 px from every other mark, a leader back to the roof when it lands further off
const BADGE_R = 9.5, TAG_W = 32, TAG_H = 17, MARK_GAP = 24;
const CAP_REACH = (cords.cap.r + 4 * K) * Math.SQRT2 * 0.866 + 2;
// the nearest spot to `home` that passes `ok`, searched outward a unit at a time, then three
function spiral(home, ok) {
  for (let d = 0; d <= 360; d += d < 120 ? 1 : 3)
    for (let k = 0; k < (d ? 24 : 1); k++) {
      const c = [+(home[0] + d * Math.cos((k * Math.PI) / 12)).toFixed(1), +(home[1] - d * Math.sin((k * Math.PI) / 12)).toFixed(1)];
      if (ok(c)) return c;
    }
  return null;
}
// a mark keeps clear of every cord's strands and of its round plates, foot ring and all
const clearOfCords = (ox, oy, strings, poly) => strings.every((t) => t.curve.pts.every((q) => !meets(poly, circlePoly(kit.pt(ox, oy, ...q), 4), 0))
  && [t.curve.from, t.curve.to].every(([x, y, z], k) => !meets(poly, circlePoly(kit.pt(ox, oy, x, y, !k && t.hang ? z - cords.cap.h : z + cords.cap.h), CAP_REACH), 0)));
function marksOf(ox, oy, family, placed, strings = [], taken = []) {
  const boxes = [...family.filter((o) => !o.ground), ...placed];
  const sil = new Map(boxes.map((b) => [b, silhouette(b, ox, oy)]));
  const ground = family.filter((o) => o.ground).map((g) => silhouette(g, ox, oy));
  const marks = [];
  const order = [...placed].sort((a, b) => top(b) - top(a));
  for (const b of [...order, ...family.filter((o) => o.part)]) {
    const tag = !!b.consumer;
    const roof = pt(ox, oy, b.x, b.y, top(b));
    const home = tag ? [roof[0], roof[1] - 16] : [roof[0] - 6, roof[1] - 14];
    const shape = (c) => (tag ? rectPoly(c[0] - TAG_W / 2, c[1] - TAG_H / 2, TAG_W, TAG_H) : circlePoly(c, BADGE_R + 1));
    const ok = (c) => boxes.every((o) => (!tag && o === b) || !meets(shape(c), sil.get(o), 1))
      && ground.every((g) => !meets(shape(c), g, 1))
      && [...marks.map((m) => m.at), ...taken].every((m) => Math.hypot(m[0] - c[0], m[1] - c[1]) >= MARK_GAP + (tag ? 8 : 0))
      && marks.every((m) => !meets(shape(c), m.shape, 3))
      && clearOfCords(ox, oy, strings, shape(c));
    const at = spiral(home, ok);
    if (!at) throw new Error(`sheet 2E: ${tag ? `consumer ${b.consumer.k}` : `brick ${b.part.n}`} finds no clear spot for its mark`);
    const far = Math.hypot(at[0] - roof[0], at[1] - roof[1]) > 34;
    marks.push({ b, tag, at, shape: shape(at), lead: far ? [at, roof] : null, label: tag ? `${b.consumer.k} ${b.consumer.letter}` : String(b.part.n) });
  }
  return marks;
}
const leaderTo = ([a, b]) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), u = [dx / len, dy / len];
  return `<line x1="${(a[0] + u[0] * 12).toFixed(1)}" y1="${(a[1] + u[1] * 10).toFixed(1)}" x2="${(b[0] - u[0] * 2).toFixed(1)}" y2="${(b[1] - u[1] * 2).toFixed(1)}" class="skf"/>`;
};
const markSvg = (m) => (m.tag
  ? `<rect x="${(m.at[0] - TAG_W / 2).toFixed(1)}" y="${(m.at[1] - TAG_H / 2).toFixed(1)}" width="${TAG_W}" height="${TAG_H}" rx="8.5" class="${m.b.consumer.atlas ? 'ska fp' : 'ska fp'}"${m.b.consumer.atlas ? ' stroke-width="2"' : ''}/>${txt(m.at[0].toFixed(1), (m.at[1] + 3.8).toFixed(1), m.label, 'lbla', 'middle')}`
  : `<circle cx="${m.at[0]}" cy="${m.at[1]}" r="${BADGE_R}" class="sk fp"/>${txt(m.at[0], (m.at[1] + 3.6).toFixed(1), m.label, 'lbl', 'middle')}`);
const extentOf = (ox, oy, family, placed, marks) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const see = ([x, y], r = 0) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
  for (const b of [...family, ...placed]) for (const p of silhouette(b, ox, oy)) see(p);
  for (const m of marks) for (const p of m.shape) see(p);
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};
const LEFT = 20, TOP = 20;

// sheet 2C's runtime plates are not drawn here, so the gaps they leave between its parts close to one stud along each axis;
// a part standing on another moves with the part under it
function closeGaps(family, parts, ax, len) {
  const rootOf = (b) => (b.on === null ? b : rootOf(parts.find((x) => x.n === b.on)));
  const spans = family.map((o) => [o[ax], o[ax] + o[len]]).sort((a, b) => a[0] - b[0]);
  const merged = spans.reduce((m, [a, b]) => (m.length && a <= m.at(-1)[1] ? [...m.slice(0, -1), [m.at(-1)[0], Math.max(m.at(-1)[1], b)]] : [...m, [a, b]]), []);
  const shiftAt = (v) => merged.slice(1).reduce((sum, [a], i) => (v >= a ? sum + Math.max(0, a - merged[i][1] - STUD) : sum), 0);
  const delta = new Map(parts.filter((b) => b.on === null).map((b) => [b.n, shiftAt(family.find((o) => o.id === b.n)[ax])]));
  for (const o of family) o[ax] -= delta.get(rootOf(parts.find((b) => b.n === o.id)).n);
}

// the raised ground under the floor bricks off the headless plate: each half a stud wider all round, less half a stud round
// every brick on the headless plate, never less than the brick itself, laid as disjoint rectangles on the half-stud grid
function raisedUnder(model, family, parts) {
  const floor = family.filter((o) => !o.ground && parts.find((b) => b.n === o.id).on === null);
  const up = floor.filter((o) => o.z0 > GROUND_H + 0.01), down = floor.filter((o) => o.z0 <= GROUND_H + 0.01), H = STUD / 2;
  if (!up.length) return [];
  const grow = (o) => ({ x: o.x - H, y: o.y - H, w: o.w + 2 * H, d: o.d + 2 * H });
  const x0 = Math.min(...up.map((o) => o.x)) - H, y0 = Math.min(...up.map((o) => o.y)) - H;
  const cols = Math.round((Math.max(...up.map((o) => o.x + o.w)) + H - x0) / H), rows = Math.round((Math.max(...up.map((o) => o.y + o.d)) + H - y0) / H);
  const on = Array.from({ length: rows }, (_, j) => Array.from({ length: cols }, (_, i) => {
    const c = { x: x0 + i * H, y: y0 + j * H, w: H, d: H };
    return up.some((o) => overlap(c, o)) || (up.some((o) => overlap(c, grow(o))) && !down.some((o) => overlap(c, grow(o))));
  }));
  const pieces = [], used = on.map((r) => r.map(() => false));
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      if (!on[j][i] || used[j][i]) continue;
      let i1 = i;
      while (i1 + 1 < cols && on[j][i1 + 1] && !used[j][i1 + 1]) i1++;
      let j1 = j;
      while (j1 + 1 < rows && on[j1 + 1].slice(i, i1 + 1).every(Boolean) && used[j1 + 1].slice(i, i1 + 1).every((u) => !u)) j1++;
      for (let jj = j; jj <= j1; jj++) for (let ii = i; ii <= i1; ii++) used[jj][ii] = true;
      pieces.push({ x: x0 + i * H, y: y0 + j * H, w: (i1 - i + 1) * H, d: (j1 - j + 1) * H, z0: GROUND_H, h: up[0].z0 - GROUND_H, ground: true, edge: model.atlas ? 'ska' : 'sk' });
    }
  if (down.some((o) => pieces.some((p) => overlap(p, o)))) throw new Error(`sheet 2E: build ${model.numeral}'s raised ground stands under a lower brick`);
  return pieces;
}

// ---- the booklet: one panel per sheet 2C build, its family parts on a ground slab and its consumers on them ----
// a panel seats its consumers in the first order whose cords all run clear
function panelOf(model) {
  for (let turn = 0; ; turn++) {
    try {
      const pn = panelAt(model, turn);
      DRAWN.push(...pn.placed.map((p) => p.consumer.k));
      return pn;
    } catch (e) {
      if (!/no cord|passes behind/.test(e.message)) throw e;
    }
  }
}
function panelAt(model, turn) {
  const parts = model ? model.bricks : [];
  // sheet 2C's two levels: a brick seated on the headless plate stands on the slab, every other floor brick on 2C's raised ground
  const headless = new Set((model?.plates ?? []).filter((p) => p.headless).map((p) => p.letter)), rise = model?.raised.length ? model.raised[0].h : 0;
  const zOf = (b) => (b.on === null ? GROUND_H + (headless.has(b.seat) ? 0 : rise) : zOf(parts.find((x) => x.n === b.on)) + parts.find((x) => x.n === b.on).h);
  const family = parts.map((b) => ({ x: b.x, y: b.y, w: b.ws * STUD, d: b.ds * STUD, ws: b.ws, ds: b.ds, z0: zOf(b), h: b.courses * CRS, part: FB(b.n), id: b.n }));
  closeGaps(family, parts, 'x', 'w');
  closeGaps(family, parts, 'y', 'd');
  if (family.length) {
    const x0 = Math.min(...family.map((o) => o.x)), y0 = Math.min(...family.map((o) => o.y));
    const x1 = Math.max(...family.map((o) => o.x + o.w)), y1 = Math.max(...family.map((o) => o.y + o.d));
    family.unshift({ x: x0 - STUD, y: y0 - STUD, w: x1 - x0 + 2 * STUD, d: y1 - y0 + 2 * STUD, z0: 0, h: GROUND_H, ground: true, edge: model.atlas ? 'ska' : 'sk' });
    family.splice(1, 0, ...raisedUnder(model, family, parts));
  } else family.push({ x: 0, y: 0, w: (Math.max(...BARE.map((c) => c.shape[0])) + 2) * STUD, d: (Math.max(...BARE.map((c) => c.shape[1])) + 2) * STUD, z0: 0, h: GROUND_H, ground: true });
  const consumers = CONSUMERS.filter((c) => c.model === model);
  for (const c of consumers) delete c.seatedOn;
  const { placed, strings } = seatConsumers(family, consumers, { turn });
  guard(model ? `build ${model.numeral}` : 'no build', family, placed, strings);
  return { model, family, placed, strings, consumers };
}

// ---- the schedule: one row per consumer ----
// a consumer's cords as the schedule gives them: each hanging, leaving the top, or winding round what stands in its way
const cordsLine = (c) => {
  const mine = CORDS.filter((t) => t.part.consumer === c).sort((a, b) => a.b.n - b.b.n);
  const how = (t) => (t.hang ? ' hanging' : t.curve.via.length ? ' winding' : ' from the top');
  return mine.length ? ` · cords to ${oxford(mine.map((t) => `${t.b.n}${how(t)}`))}` : '';
};
const schedNote = (c) => `${c.dir}/{${c.dirs.join(',')}} · ${c.pins.length ? `pins ${oxford(c.pins.map((b) => `${b.n} ${b.name}`))} · on ${seatOf(c).n}` : 'pins no family part'}${cordsLine(c)}${c.instruments.length ? ` · also pins the instrument${c.instruments.length > 1 ? 's' : ''} ${oxford(c.instruments)}, not seated` : ''}`;
const INSTR_BY = [...INSTR].map((n) => [n, CONSUMERS.filter((c) => c.instruments.includes(n))]);

// ---- the findings, derived ----
const CARRY = FAMILY.map((b) => ({ b, by: CONSUMERS.filter((c) => c.pins.includes(b)) })).sort((x, y) => y.by.length - x.by.length || x.b.n - y.b.n);
const HUB = CARRY[0];
const HEAVIEST = [...CONSUMERS].sort((a, b) => b.sloc - a.sloc)[0];
const TALLEST = [...CONSUMERS].sort((a, b) => b.courses - a.courses)[0];
const UNPINNED = CARRY.filter((x) => !x.by.length).map((x) => x.b);
const CAB = CONS.totals, ALL = CONS.withAtlas.totals;
const ON_ANCHOR = (b) => CONSUMERS.filter((c) => c.anchor === b);
// the part a consumer drops onto: its heaviest pin, unless a straddle or a clear cord seats it on another
const seatOf = (c) => (c.seatedOn && !c.seatedOn.includes(c.anchor) ? c.seatedOn[0] : c.anchor);
// the notes name lit-ui-router the hub: most consumers pin it, and most of those pin nothing heavier
if (HUB.b.name !== 'lit-ui-router' || ON_ANCHOR(HUB.b).length * 2 <= HUB.by.length || HUB.by.length * 2 <= CONSUMERS.length) throw new Error(`sheet 2E: the notes call lit-ui-router the hub most of its ${HUB.by.length} consumers hover over, but the plate says otherwise`);
// read once the panels seat: the builds with no consumer on the hub, and the hub's consumers seated elsewhere
const OFF_HUB = () => BUILD_MODELS.filter((m) => !CONSUMERS.some((c) => c.model === m && seatOf(c) === HUB.b));
const OFF_SEAT = () => HUB.by.filter((c) => seatOf(c) !== HUB.b);
// the consumers off the hub, one phrase per part they hover over
const OFF_WORDS = () => [...Map.groupBy(OFF_SEAT(), (c) => `${seatOf(c).n}|${seatOf(c) === c.anchor}|${seatOf(c) === c.anchor ? '' : c.anchor.n}`).values()].map((cs) => {
  const s = seatOf(cs[0]), one = cs.length === 1;
  return `${oxford(cs.map((c) => c.name))} ${one ? 'hovers' : 'hover'} over brick ${s.n} (${s.name}), ${s === cs[0].anchor ? `the heaviest part ${one ? 'it pins' : 'each pins'}` : `because no cord clears from over brick ${cs[0].anchor.n}`}`;
}).join('; ')
// the heaviest consumer, as the caption and verdict letter it
const HEAVY = HEAVIEST === ATLAS_C ? 'the atlas app (on its own branch)' : `${HEAVIEST.name} (the ${HEAVIEST.kindWord})`;
const kindCount = (cs) => listOf(KIND_RANK.map((k) => [k, cs.filter((c) => c.kind === k).length]).filter(([, n]) => n).map(([k, n]) => `${WORD[n]} ${KIND[k][1]}${n > 1 ? 's' : ''} (${KIND[k][0]})`));

// ---- compose the booklet ----
const ALL_MARKS = [];
let ART = '', VW = 1480, ART_BOTTOM = 0, ARIA_BODY = '', CORDS = [];
{
  const panels = [...BUILD_MODELS.map(panelOf), ...(BARE.length ? [panelOf(null)] : [])];
  CORDS = panels.flatMap((pn) => pn.strings);
  const PAD = 14, MARGIN = 10, LINE = 12, GUT = 18;
  const heads = (pn) => {
    const m = pn.model, cs = pn.consumers;
    if (!m) return [['NO BUILD', 'lblt'], [`${plural(cs.length, 'consumer')} · ${kindCount(cs)}`, 'lblf'], ['pins no family part: on the ground', 'lblf']];
    const anchors = [...new Set(cs.map((c) => seatOf(c).n))];
    return [[`BUILD ${m.numeral} · ${m.name.toUpperCase()}`, m.atlas ? 'lbla' : 'lblt'], [`${plural(cs.length, 'consumer')} · ${kindCount(cs)}`, 'lblf'],
      [`${m.atlas ? `${m.words} · ` : ''}seated on brick ${listOf(anchors)}`, 'lblf']];
  };
  const HEAD_H = PAD + 13 + 2 * LINE + 14;
  const local = panels.map((pn) => extentOf(0, 0, pn.family, pn.placed, marksOf(0, 0, pn.family, pn.placed, pn.strings)));
  const PW = Math.ceil(Math.max(250, ...local.map((e, i) => (panels[i].model?.atlas ? 0 : e.w + 2 * (PAD + MARGIN)))));
  const spanOf = (i) => Math.max(1, Math.ceil((local[i].w + 2 * (PAD + MARGIN) + GUT) / (PW + GUT)));
  const COLS = 4;
  let c0 = 0, r0 = 0;
  const cells = panels.map((_, i) => {
    if (c0 + spanOf(i) > COLS) { c0 = 0; r0++; }
    const cell = [c0, r0];
    c0 += spanOf(i);
    return cell;
  });
  const rows = r0 + 1;
  const needH = (i) => HEAD_H + local[i].h + PAD + MARGIN;
  const ROW_H = Array.from({ length: rows }, (_, r) => Math.ceil(Math.max(...panels.map((_, i) => (cells[i][1] === r ? needH(i) : 0)))));
  const ROW_Y = ROW_H.map((_, r) => ROW_H.slice(0, r).reduce((a, h) => a + h + GUT, 0));
  const GX = LEFT, GY = TOP;
  VW = Math.ceil(GX + COLS * PW + (COLS - 1) * GUT + LEFT);
  const taken = [];
  const svgs = panels.map((pn, i) => {
    const w = spanOf(i) * PW + (spanOf(i) - 1) * GUT, h = ROW_H[cells[i][1]];
    const x = GX + cells[i][0] * (PW + GUT), y = GY + ROW_Y[cells[i][1]];
    const room = h - HEAD_H - PAD - MARGIN, e = local[i];
    const ox = +(x + (w - e.w) / 2 - e.x0).toFixed(1), oy = +(y + HEAD_H + (room - e.h) / 2 - e.y0).toFixed(1);
    const marks = marksOf(ox, oy, pn.family, pn.placed, pn.strings);
    const at = extentOf(ox, oy, pn.family, pn.placed, marks);
    if (at.x0 < x + MARGIN - 0.5 || at.x1 > x + w - MARGIN + 0.5 || at.y0 < y + HEAD_H - 0.5 || at.y1 > y + h - MARGIN + 0.5) throw new Error(`sheet 2E: panel ${i + 1}'s model runs out of its frame`);
    for (const m of marks) taken.push(m.at);
    ALL_MARKS.push(...marks);
    const atlas = pn.model?.atlas;
    return `<g id="${P}-build-${pn.model?.numeral ?? 'none'}" data-build="${pn.model?.numeral ?? ''}">
<rect x="${x}" y="${y}" width="${w}" height="${h}" class="${atlas ? 'ska' : 'skf'} fnone"${atlas ? ' stroke-dasharray="5 4" opacity="0.7"' : ''}/>
${heads(pn).map(([s, cls], k) => txt(x + PAD, y + PAD + 13 + k * LINE + (k ? 3 : 0), s, cls)).join('\n')}
${drawScene(ox, oy, pn.family, pn.placed, pn.strings)}
${marks.filter((m) => m.lead).map((m) => leaderTo(m.lead)).join('\n')}
${marks.map(markSvg).join('\n')}
</g>`;
  });
  ART = svgs.join('\n');
  ART_BOTTOM = GY + ROW_Y.at(-1) + ROW_H.at(-1);
  ARIA_BODY = `An instruction booklet of ${fmt(panels.length)} panels: each of sheet 2C's ${fmt(BUILD_MODELS.length)} builds shows its family bricks in their hues on a ground slab, with that build's consumers hovering above as plain bricks. Each consumer drops a dashed accent line onto a ringed stud of its seat and reaches every other pinned part by a cord—hanging from its underside or leaving its top, winding around obstacles where needed—with a 1×1 round plate at either end and the far plate on a ringed stud. A final panel shows the consumer that pins no family part.`;
}
// every consumer is drawn, once
if (DRAWN.length !== CONSUMERS.length || new Set(DRAWN).size !== CONSUMERS.length) throw new Error(`sheet 2E: ${DRAWN.length} consumer bricks drawn for ${CONSUMERS.length} consumers`);
// every mark keeps its gap from every other on the sheet
for (let i = 0; i < ALL_MARKS.length; i++) for (let j = i + 1; j < ALL_MARKS.length; j++)
  if (Math.hypot(ALL_MARKS[i].at[0] - ALL_MARKS[j].at[0], ALL_MARKS[i].at[1] - ALL_MARKS[j].at[1]) < MARK_GAP) throw new Error(`sheet 2E: two marks within ${MARK_GAP}px at ${ALL_MARKS[i].at} and ${ALL_MARKS[j].at}`);

const SCHEDULE = schedule(
  'CONSUMER SCHEDULE — one row per consumer, numbered by sheet 2C’s build order, the atlas app last · authored files and sloc by the city ruler, specs excluded · S sample app · D docs site · E example · A atlas app',
  ['#', 'consumer', 'kind', 'authored files', 'sloc', 'studs', 'mold', 'build', 'note'],
  CONSUMERS.map((c) => [c.k, c.name, `${c.letter} ${c.kindWord}`, c.files, c.sloc, c.studs, `${shapeName(c.shape)} × ${plural(c.courses, 'course')}`, c.model ? `${c.model.numeral} ${c.model.name.toUpperCase()}` : 'no build', schedNote(c)]),
  `TOTAL — ${plural(CAB.consumers, 'consumer')} · ${plural(CAB.files, 'authored file')} · ${fmt(CAB.sloc)} sloc · ${plural(CAB.studs, 'stud')} · ${fmt(ALL.consumers)} · ${fmt(ALL.files)} · ${fmt(ALL.sloc)} · ${fmt(ALL.studs)} with the atlas app · ${COUNTED}`,
);
const VH = Math.ceil(ART_BOTTOM + 20);

// a part that takes two cords on one round plate
const SHARED_CAPS = [...new Map(CORDS.filter((t, i) => CORDS.findIndex((o) => o.box === t.box && o.toKey === t.toKey) !== i).map((t) => [t.b.n, t.b])).values()];
const WOUND = CORDS.filter((t) => t.curve.via.length);
// every pin past the seat is a cord: the panels' cords are exactly the consumers' pins less their seats
if (CORDS.length !== CONSUMERS.reduce((n, c) => n + c.pins.length - (c.seatedOn?.length ?? 0), 0)) throw new Error(`sheet 2E: ${CORDS.length} cords drawn for the pins past the consumers' seats`);
const HUNG = CORDS.filter((t) => t.hang), STRAIGHT = CORDS.filter((t) => !t.hang && !t.curve.via.length);
if (HUNG.length + STRAIGHT.length + WOUND.length !== CORDS.length || WOUND.some((t) => t.hang)) throw new Error('sheet 2E: a cord is counted as neither hanging, straight nor winding');
export const SHEET2E_CORDS = { drawn: CORDS.length, hung: HUNG.length, straight: STRAIGHT.map((t) => `${t.part.consumer.name} → ${t.b.n}`), wound: WOUND.map((t) => ({ from: t.part.consumer.name, to: t.b.n, via: t.curve.via })) };
/** Each consumer's tag as this sheet numbers it, in its order, for the sheets that cite a consumer by it. */
export const SHEET2E_TAGS = CONSUMERS.map((c) => ({ k: c.k, letter: c.letter, name: c.name, kind: c.kind }));
export const SHEET2E_SCALE = `${WORD[CONSUMERS.length].toUpperCase()} CONSUMERS`;
export const SHEET2E_VERDICT = `the consumers as bricks: ${fmt(CONSUMERS.length)} consumers (${fmt(CAB.consumers)} in the cabinet’s tree and the atlas app on its own branch); ${fmt(HUB.by.length)} pin brick ${HUB.b.n} (${HUB.b.name}), while ${oxford(BARE.map((c) => c.name))} pins none; ${HEAVY} is heaviest at ${plural(HEAVIEST.studs, 'stud')}, and ${TALLEST.name} is tallest at ${plural(TALLEST.courses, 'course')}`;
const ARIA = `Exploded isometric LEGO drawing of the repository's consumers as bricks. ${ARIA_BODY} A schedule below lists all ${fmt(CONSUMERS.length)} consumers by number and kind letter with their files, sloc, pins, and build.`;

const svg = `<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="${ARIA}">
${defs(P)}
${ART}
</svg>`;

export const sheet2e = {
  num: '2E', id: 'companions-consumers', rev: 'K',
  title: 'THE CONSUMER BUILDS',
  sub: `ALTITUDE 2 — SIBLING PLATE, THE CONSUMERS: ${fmt(CAB.consumers)} consumers in the cabinet’s tree and the atlas app as bricks at sheet 2’s mold, each seated on the family parts it pins · census-consumers.json, both readings, @ ${CONS.sha}`,
  scale: SHEET2E_SCALE,
  form: 'BUILD INSTRUCTIONS',
  svg,
  schedule: SCHEDULE,
  caption: `Each of the repository's ${fmt(CONSUMERS.length)} consumers is drawn as a brick at sheet 2's mold and seated over the family parts it pins. ${fmt(HUB.by.length)} pin ${HUB.b.name} (brick ${HUB.b.n}), ${oxford(BARE.map((c) => c.name))} pins none, and ${HEAVY} is heaviest at ${plural(HEAVIEST.studs, 'stud')}.`,
  notes: `
<p><strong>Consumers are molded from their authored source at sheet 2's scale.</strong> Sheet 2 seats the family on <code>@uirouter/core</code>; sheet 2C moves down to the runtimes the family peers. This plate moves up to the consumers: the sample apps, the docs site, the embedded examples, and the atlas app. Each consumer is massed at sheet 2's mold from its authored source—the city ruler's files under <code>src/</code> (plus <code>.vitepress/</code> and <code>worker/</code> for the docs site), specs excluded—and seated on the family parts its manifest pins.</p>
<p><strong>Most consumers hover over one hub.</strong> ${fmt(HUB.by.length)} of ${fmt(CONSUMERS.length)} consumers pin ${npmLink(HUB.b.name)}; ${OFF_SEAT().length ? `it is the heaviest part ${ON_ANCHOR(HUB.b).length === HUB.by.length ? 'each pins' : `${fmt(ON_ANCHOR(HUB.b).length)} of them pin`}, and ${fmt(HUB.by.length - OFF_SEAT().length)} hover over it, while ${OFF_WORDS()}` : 'every one of them hovers over it as its heaviest pin'}. Every build except ${oxford(OFF_HUB().map((m) => m.name.toUpperCase()))} seats its consumers on brick ${HUB.b.n}. Among the other parts, ${oxford(CARRY.filter((x) => x.by.length && x !== HUB).map((x) => `${x.b.name} is pinned by ${fmt(x.by.length)}`))}${UNPINNED.length ? `, and ${oxford(UNPINNED.map((b) => b.name))} by none` : ''}.</p>
<p><strong>Consumers seat on one pin and reach the rest by cord.</strong> Each seats on the heaviest part it pins—or, where no cord clears from there, on whichever pinned part lets every cord route—and reaches each remaining pin by a string with end studs: two 1×1 round plates joined by a cord. Because every consumer hovers, a cord hangs from a free underside stud where its drop clears and otherwise leaves a ringed top stud; the far plate seats on a ringed stud of the pinned part. The plate draws ${plural(CORDS.length, 'cord')}, one per pin beyond a consumer's seat: ${fmt(HUNG.length)} hang and ${fmt(CORDS.length - HUNG.length)} leave the top${WOUND.length ? `, with ${fmt(WOUND.length)} winding around obstacles where no straight cord passes above or in front of every mass—${oxford(WOUND.map((t) => `${t.part.consumer.name} to brick ${t.b.n}`))}` : ''}.${SHARED_CAPS.length ? ` ${Cap(oxford(SHARED_CAPS.map((x) => `brick ${x.n}`)))} ${SHARED_CAPS.length === 1 ? 'has' : 'have'} fewer free studs than incoming cords, so two cords share one round plate.` : ''}</p>
<p><strong>Instruments register as plugins and stay off the panels.</strong> ${oxford(INSTR_BY.map(([n, cs]) => `${fmt(cs.length)} consumer${cs.length === 1 ? '' : 's'} pin${cs.length === 1 ? 's' : ''} <a href="${npmUrl(n)}"><code>${n}</code></a>`))}. Because these sheet 2 instruments register on <code>router.plugin()</code> and seat no brick, no panel draws them and no consumer drops onto them; the schedule records them in each consumer's note.</p>
<p><strong>Embedded examples are mostly single-course bricks.</strong> An embedded example usually has only one or two files under <code>examples/&lt;key&gt;/src/</code> and molds to a single course. By contrast, ${TALLEST.name} spans ${plural(TALLEST.files, 'file')} and stands ${plural(TALLEST.courses, 'course')} tall. All counts come from <code>www/atlas.lit-ui-router.dev/data/census-consumers.json</code>, <code>census-builds.json</code>, and <code>census-bricks.json</code>—${COUNTED}.</p>`,
  key: [
    keyRow('<polygon points="4,12 16,5 30,12 30,16 16,9 4,16" class="sk fp"/><ellipse cx="10" cy="8" rx="4" ry="2.3" class="sk fp2"/><ellipse cx="24" cy="8" rx="4" ry="2.3" class="sk fp2"/>', `a consumer brick, drawn plain — 1 stud per ${SLOC_PER_STUD} sloc, 1 course per ${FILES_PER_COURSE} authored files`),
    keyRow('<polygon points="4,12 16,5 30,12 30,16 16,9 4,16" class="ska fp"/>', 'the atlas app’s brick, edged in accent — on its own branch'),
    keyRow(`<rect x="8" y="1" width="32" height="17" rx="8.5" class="ska fp"/><text x="24" y="13" class="lbla" text-anchor="middle">7 E</text>`, 'a consumer’s tag — number and kind: S sample app, D docs site, E example, A atlas app'),
    keyRow('<circle cx="24" cy="9" r="8" class="sk fp"/><text x="24" y="12.5" class="lbl" text-anchor="middle">1</text>', 'a family brick in its sheet 2 hue, numbered as on sheet 2'),
    keyRow('<ellipse cx="24" cy="9" rx="6" ry="3.5" class="ska fp"/><ellipse cx="24" cy="9" rx="11" ry="6.5" class="ska fnone"/>', 'a ringed stud — a consumer’s pin, under its drop or under a cord’s seated round plate; a hanging plate rings nothing'),
    keyRow('<line x1="24" y1="2" x2="24" y2="16" class="ska" stroke-dasharray="6 4"/><circle cx="24" cy="16" r="2.2" class="fa"/>', 'drop — the consumer hovers over its heaviest pin, or another pin where only there its cords clear'),
    keyRow('<ellipse cx="9" cy="9" rx="7" ry="3.8" class="ska fnone"/><path d="M3,6 L3,9 A6,3.4 0 0 0 15,9 L15,6 Z" class="sk fp2"/><ellipse cx="9" cy="6" rx="6" ry="3.4" class="sk fp"/><path d="M6.2,4 L6.2,5.5 A2.8,1.6 0 0 0 11.8,5.5 L11.8,4 Z" class="sk fp2"/><ellipse cx="9" cy="4" rx="2.8" ry="1.6" class="sk fp2"/><ellipse cx="39" cy="12.5" rx="7" ry="3.8" class="ska fnone"/><path d="M33,9.5 L33,12.5 A6,3.4 0 0 0 45,12.5 L45,9.5 Z" class="sk fp2"/><ellipse cx="39" cy="9.5" rx="6" ry="3.4" class="sk fp"/><path d="M36.2,7.5 L36.2,9 A2.8,1.6 0 0 0 41.8,9 L41.8,7.5 Z" class="sk fp2"/><ellipse cx="39" cy="7.5" rx="2.8" ry="1.6" class="sk fp2"/><path d="M9,3.4 Q26,3.4 39,6.9 M9,4.8 Q26,4.8 39,8.3 M14,3.5 L15,5 M19,3.8 L20,5.3 M24,4.2 L25,5.7 M29,4.8 L30,6.3 M34,5.8 L35,7.3" class="sk fnone" style="stroke-width:0.7"/>', 'a string with end studs — two 1×1 round plates joined by a cord, drawn to fit and not massed: one plate hanging from the consumer’s underside or seated on its top, the other on a ringed stud of each remaining pin'),
    keyRow('<polygon points="4,8 16,2 44,9 44,15 16,8 4,14" class="sk fp"/>', 'ground — not massed'),
  ].join('\n'),
};
function npmLink(name) {
  byName(name);
  return `<a href="${npmUrl(name)}"><code>${name}</code></a>`;
}
