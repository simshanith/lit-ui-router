import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { txt, schedule, leader, isoBlock, isoPt, keyRow, dayOf } from './helpers.mjs';
import { assertPlots, depthSort, plotsOf, solidFaces } from './iso-hidden.mjs';
import { DISTRICT_BOUNDS, PLACED, ROOF, VB_W } from './sheet7.mjs';

const P = 's7b';
// the west-most district corner stands 7 px inside the sheet's left edge, so a district grown south moves the plant east
const OX = Math.max(600, Math.ceil(7 - 0.866 * Math.min(...Object.values(DISTRICT_BOUNDS).map(([x1, , , y2]) => x1 - y2))));
const DX = OX - 600;
// the packages district's north-west corner stands 75 px under the sheet's top and the highest roof corner 58, so a district or a roof grown north moves the plant down
const OY = Math.max(98, Math.ceil(75 - (DISTRICT_BOUNDS.pkg[0] + DISTRICT_BOUNDS.pkg[1]) / 2), Math.ceil(58 + ROOF));
// the lettering under the sprite rule moves with the plant; the flagship and packages callouts keep the top's air
const DY = OY - 98;

// ---- plate 7B: sheet 7's city with every member drawn as a Working Plant --------
// Massing follows sheet 7, never the sprite: side = 1.6·√sloc, height = 3 px per
// file, placements and gate tiers imported from sheet 7.  The sprite adds four
// independent state channels (concept 3 of the sprite studies):
//   RUST  (flank speckle, 5 steps) — member median idle days, IMPORTED from
//         www/atlas.lit-ui-router.dev/data/census-weather.json (the same medIdle sheet 13's schedule
//         prints as "idle Nd").  The five steps are not written down anywhere:
//         they are CUT AT BUILD TIME from that cabinet's own distribution, by
//         the rule stated at the ladder below, and printed on the plate.
//   STEAM (0–3 puffs) — distinct commits touching the member in a trailing 90-day
//         window, IMPORTED from www/atlas.lit-ui-router.dev/data/census-steam.json (window and basis
//         rendered from the plate).  Bands: 0 puffs ≤2 · 1 puff 3–8 ·
//         2 puffs 9–15 · 3 puffs ≥16.
//   LAMPS (3 module slots) — test light IMPORTED from plate 7A's own plate,
//         www/atlas.lit-ui-router.dev/data/census-shadow.json: lit share = extent% × line% (how much
//         source the suite loads × how bright).  3 lamps ≥90 · 2 ≥50 · 1 >0 ·
//         0 none; accent lamp = real e2e light no meter reads (7A cats e/u); no
//         slots at all only where there is no mass to light (7A cat z).
//   PIPES (connected vs dashed+drip) — the `turbo run build` graph, read from
//         www/atlas.lit-ui-router.dev/data/census-plate.json, its nodes and edges only. Every pipe connects.
//   ALERT (floating triangle) — a gate red at HEAD.  The channel stands empty;
//         the key's struck triangle is its legend, and the plate carries no register.
// DESIGN GUARD: rust must not collude with gate-tier red — gate hatch is uniform
// 45° line hatch incl. the cap; rust is a dotted SPECKLE at partial opacity on
// the flanks only, plus jagged cracks at R4.  A red-gated pristine plant and a
// rusted never-gating plant stay distinguishable.

const KS = 1.6, KH = 3.0, MIN = 12;
const S = (sloc) => Math.max(MIN, KS * Math.sqrt(sloc));
const H = (files) => Math.max(4, KH * files);
const AG = 10;

const TIER = {
  halt:   { edge: 'skr', cap: 'fr',  hatch: null, side: `url(#${P}-hr)`, badge: 'skr fp', num: 'lblr' },
  pr:     { edge: 'skr', cap: 'fp',  hatch: 'hr', side: `url(#${P}-hr)`, badge: 'skr fp', num: 'lblr' },
  late:   { edge: 'ska', cap: 'fp',  hatch: 'ha', side: `url(#${P}-ha)`, badge: 'ska fp', num: 'lbla' },
  report: { edge: 'skf', cap: 'fp2', hatch: null, side: `url(#${P}-hx)`, badge: 'skf fp', num: 'lbls' },
  line:   { edge: 'sk',  cap: 'fp',  hatch: null, side: `url(#${P}-hx)`, badge: 'sk fp',  num: 'lbl' },
  off:    { edge: 'sks', cap: 'fp2', hatch: null, side: `url(#${P}-hd)`, badge: 'sks fp', num: 'lbls' },
};

// ---- the two plates this sheet reads --------------------------------------------
// Placement, district and gate tier are sheet 7's PLACED table, imported so the two
// sheets cannot drift; massing is sheet 7's plate; STEAM is census-steam.json.
// LAMPS are plate 7A's own snapshot (census-shadow.json), read here rather than
// transcribed; RUST is the weathering plate (census-weather.json), stepped by a
// ladder this build cuts for itself — no channel on this sheet is editorial now.
const CITY = JSON.parse(readFileSync(new URL('../data/census-city.json', import.meta.url), 'utf8'));
const SHADOW = JSON.parse(readFileSync(new URL('../data/census-shadow.json', import.meta.url), 'utf8'));
const PLATE = JSON.parse(readFileSync(new URL('../data/census-steam.json', import.meta.url), 'utf8'));
// the weathering plate — the RUST channel's own basis, and its callout figures
const WEATHER = JSON.parse(readFileSync(new URL('../data/census-weather.json', import.meta.url), 'utf8'));
const wmember = (dir) => {
  const r = WEATHER.members.find((m) => m.member === dir);
  if (!r) throw new Error(`plate 7B: census-weather.json carries no member ${dir}`);
  return r;
};
const TDP = wmember('tools/typedoc-plugin-lit-ui-router');
// the plugin's split story holds only while a file other than index.ts stands idle
const TDP_SPLIT = !TDP.idlestFile.endsWith('/index.ts') && TDP.idlestDays > 1;
const TDP_DAYS = `${TDP.idlestDays} day${TDP.idlestDays === 1 ? '' : 's'}`;
// PIPES: the build graph, from the same plate sheets 3/3A/12 read — never re-typed
const BUILD = JSON.parse(readFileSync(new URL('../data/census-plate.json', import.meta.url), 'utf8')).pipelines.build;
const CITY_ROW = new Map(CITY.rows.map((r) => [r.member, r]));
const STEAM_ROW = new Map(PLATE.rows.map((r) => [r.member, r.commits]));
const cityOf = (dir) => {
  const r = CITY_ROW.get(dir);
  if (!r) throw new Error(`plate 7B: member ${dir} is missing from www/atlas.lit-ui-router.dev/data/census-city.json`);
  return r;
};
const steamOf = (dir) => {
  const c = STEAM_ROW.get(dir);
  if (c === undefined) throw new Error(`plate 7B: member ${dir} is missing from www/atlas.lit-ui-router.dev/data/census-steam.json`);
  return c;
};
const WINDOW = `${PLATE.window.since}..${PLATE.window.until}`;
const BASIS = `counted at ${PLATE.ref} @ ${PLATE.sha} (${dayOf(PLATE.generatedAtTime)})`;
const REPO = 'https://github.com/simshanith/lit-ui-router';
const PLATES = `${REPO}/blob/www/atlas/www/atlas.lit-ui-router.dev/data`;
// the notes link a member to its directory only if the census plate carries it
const dirLink = (dir, text) => `<a href="${REPO}/tree/main/${cityOf(dir).member}">${text}</a>`;
const plateLink = (file) => `<a href="${PLATES}/${file}"><code>www/atlas.lit-ui-router.dev/data/${file}</code></a>`;
const TURBO_RUN = 'https://turborepo.dev/docs/reference/run';

// ---- the RUST ladder, re-cut from the weather plate every cabinet ----------------
// REV H: the rust ladder DERIVES — five steps re-cut from the weather plate's own
// idle distribution every cabinet, and the hand map is gone.
// REV I: the alert register box is gone from the plate — the key's struck triangle
// is the channel's one legend, and the city carries no second copy of it.
// The reading is census-weather.json's medIdle, per member: the same number sheet
// 13's schedule prints as "idle Nd", so the two sheets reconcile by arithmetic and
// not by eye.  A member with no dated source (wintercg-globals) reads null and
// carries no rust at all.  The five steps are cut at BUILD TIME by this rule,
// which honours the plate's stated method — thresholds cut at the distribution's
// own gaps — and is deterministic, so the same distribution gives the same cuts:
//   1. take the DISTINCT readings, sorted; the differences between neighbours are
//      the distribution's own joints.
//   2. R4 is reserved for a true outlier.  It opens only if the TOPMOST joint is
//      the WIDEST joint in the distribution — the loneliest reading also the
//      furthest separated — in which case R4 is everything above the
//      second-highest reading.  Otherwise R4 is pinned above the highest reading
//      and stands EMPTY: the top step is a gap nothing occupies, and no plant on
//      the plate is cracked.
//   3. the three cuts below come from the three widest remaining joints, each cut
//      at the joint's LOWER lip (a step reads "≤ lip"); ties go to the lower lip.
// A step label therefore does NOT mean the same thing across cabinets — the plate
// says so in the key and the notes, and the cuts are printed
// so a reader can check them against sheet 13's own idle column.
const IDLE = new Map(WEATHER.members.map((m) => [m.member, typeof m.medIdle === 'number' ? m.medIdle : null]));
const idleOf = (dir) => {
  if (!IDLE.has(dir)) throw new Error(`plate 7B: census-weather.json carries no member ${dir}`);
  return IDLE.get(dir);
};
const IDLE_D = [...new Set([...IDLE.values()].filter((v) => v !== null))].sort((a, b) => a - b);
if (IDLE_D.length < 3) throw new Error('plate 7B: the idle distribution is too flat to cut a ladder');
const JOINTS = IDLE_D.slice(1).map((v, i) => ({ lip: IDLE_D[i], w: v - IDLE_D[i] }));
const TOP_JOINT = JOINTS[JOINTS.length - 1];
const IDLE_MAX = IDLE_D[IDLE_D.length - 1];
const R4_OPEN = TOP_JOINT.w >= Math.max(...JOINTS.map((j) => j.w));
const INNER = JOINTS.slice(0, -1).slice().sort((a, b) => b.w - a.w || a.lip - b.lip).slice(0, 3)
  .map((j) => j.lip).sort((a, b) => a - b);
const TOP_CUT = R4_OPEN ? TOP_JOINT.lip : IDLE_D[IDLE_D.length - 1];
// a flat distribution has fewer than three inner joints: the steps it cannot cut stand empty
const CUTS = [...INNER, ...Array(3 - INNER.length).fill(TOP_CUT), TOP_CUT];
const rustOf = (dir) => {
  const v = idleOf(dir);
  if (v === null) return null;
  const s = CUTS.findIndex((c) => v <= c);
  return s === -1 ? 4 : s;
};
const RUST_T = ['0', 'R1', 'R2', 'R3', 'R4'];
const STEPS_TXT = CUTS.map((c, i) => (i && c === CUTS[i - 1] ? `${RUST_T[i]} —` : `${RUST_T[i]} ≤${c}${i ? '' : 'd'}`)).join(' · ');
const LADDER = `${STEPS_TXT} · R4 >${CUTS[3]}`;
// LAMPS, derived from plate 7A's snapshot: lit share = extent × line coverage.
// A member with no mass has no slots; e2e/unmetered light burns accent.
const SHADOW_ROW = new Map(SHADOW.rows.map((r) => [r.member, r]));
const lampOf = (dir) => {
  const s = SHADOW_ROW.get(dir);
  if (!s) throw new Error(`plate 7B: member ${dir} is missing from www/atlas.lit-ui-router.dev/data/census-shadow.json`);
  if (s.cat === 'z') return [null, null];
  if (s.cat === 'e' || s.cat === 'u') return ['e', null];
  if (s.cat !== 'm') return [0, null];
  const eff = +(((s.extent ?? 0) * (s.line ?? 100)) / 100).toFixed(1);
  return [eff >= 90 ? 3 : eff >= 50 ? 2 : eff > 0 ? 1 : 0, eff];
};

// [n, name, district, tier, x, y, srcFiles, srcSloc, specFiles, specSloc,
//  rustStep, steamCommits90d, lamps, lampEff%]
const M = PLACED.map(([n, name, dir, dist, tier, x, y]) => {
  const c = cityOf(dir), rust = rustOf(dir), [lamps, eff] = lampOf(dir);
  return [n, name, dist, tier, x, y, c.srcFiles, c.srcSloc, c.specFiles, c.specSloc, rust, steamOf(dir), lamps, eff];
});
const dsteam = (d) => M.filter((r) => r[2] === d).reduce((a, r) => a + r[11], 0);
const RUST_O = [0, 0.18, 0.32, 0.5, 0.85];
const PUFFS = (c) => (c <= 2 ? 0 : c <= 8 ? 1 : c <= 15 ? 2 : 3);
// every rust claim on this plate is told from the computed steps, never from copy
const RSTEP = M.map((r) => r[10]);
const EDGE_EMPTY = [3, 9, 16].filter((e) => !M.some((r) => r[11] === e));
const rustN = (st) => RSTEP.filter((v) => v === st).length;
const DEEPEST = Math.max(...RSTEP.filter((v) => v !== null));
const DATED = RSTEP.filter((v) => v !== null).length;
const atStep = (st) => M.filter((r) => r[10] === st).map((r) => r[1]);
const codes = (ns) => ns.map((nm) => `<code>${nm}</code>`).join(ns.length === 2 ? ' and ' : ', ');
// the same list as plain text, for the aria-label an attribute cannot mark up
const names = (ns) => (ns.length < 3 ? ns.join(' and ') : `${ns.slice(0, -1).join(', ')}, and ${ns.at(-1)}`);
const TOOLN = M.filter((r) => r[2] === 'tool').length;
const TOOLRUST = M.filter((r) => r[2] === 'tool' && r[10]).length;
// the deepest-rusted plants that are still worked: rust and steam disagreeing
const RUSTY_HOT = M.filter((r) => r[10] === DEEPEST && PUFFS(r[11]) > 0).map((r) => r[1]);
// the top steam band, named and counted off the plate, busiest first
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const TOP_STEAM = M.filter((r) => PUFFS(r[11]) === 3).sort((a, b) => b[11] - a[11]);
const TOP_STEAM_NOTE = TOP_STEAM.length
  ? `${WORDS[TOP_STEAM.length] ?? TOP_STEAM.length} plant${TOP_STEAM.length === 1 ? ' steams' : 's steam'} at three puffs: ${TOP_STEAM.map((r) => `<code>${r[1]}</code> (${r[11]})`).join(', ').replace(/, ([^,]*)$/, TOP_STEAM.length === 2 ? ' and $1' : ', and $1')}.`
  : 'No plant steams at three puffs.';
const geom = new Map(M.map(([n, name, dist, tier, x, y, sf, sl, pf, pl, rust, steam, lamps, eff]) => {
  const s = S(sl), h = H(sf);
  const sa = pf ? S(pl) : 0, ha = pf ? H(pf) : 0;
  const ax = x + s + AG, ay = y + (s - sa) / 2;
  return [n, { n, name, dist, tier, x, y, s, h, sa, ha, ax, ay, sf, sl, pf, pl, rust, steam, lamps, eff,
    x2: pf ? ax + sa : x + s, y1: pf ? Math.min(y, ay) : y, y2: pf ? Math.max(y + s, ay + sa) : y + s }];
}));
const g = (n) => geom.get(n);
// rank among metered plants, dimmest first — the docs sentence reads it, never types it
const DIM = [...geom.values()].filter((b) => b.eff !== null).sort((a, b) => a.eff - b.eff).map((b) => b.n);
const DIMW = ['', 'the dimmest', 'the second-dimmest', 'the third-dimmest', 'the fourth-dimmest'];
const dimOf = (n) => DIMW[DIM.indexOf(n) + 1] ?? 'a partial';
const lampsNote = (b) => (b.lamps ? `${b.lamps} lamp${b.lamps === 1 ? '' : 's'} (${b.eff}% lit)` : 'zero lamps');
// the working city stands on sheet 7's plots: assert them under this plate's name too
assertPlots('plate 7B', [...geom.values()].flatMap(plotsOf));
const pt = (x, y, z = 0) => isoPt(OX, OY, x, y, z);
const p2 = (x, y, z = 0) => pt(x, y, z).map((v) => v.toFixed(1)).join(',');
// the shopfront lettering stands off the district's north-east corner, clear of its north row
const SITE_NE = pt(DISTRICT_BOUNDS.site[2], DISTRICT_BOUNDS.site[1]);

// ---- the plant sprite -------------------------------------------------------------
function plant(n) {
  const b = g(n);
  const t = TIER[b.tier];
  if (!b.sf) { // wintercg-globals: ambient types — an empty pad, no machine
    return solidFaces(isoBlock(P, OX, OY, b.x, b.y, b.s, b.s, b.h, { capCls: t.cap, edge: t.edge, sideFill: t.side }));
  }
  const src = solidFaces(isoBlock(P, OX, OY, b.x, b.y, b.s, b.s, b.h, { capCls: t.cap, edge: t.edge, sideFill: t.side }));
  const top = [p2(b.x, b.y, b.h), p2(b.x + b.s, b.y, b.h), p2(b.x + b.s, b.y + b.s, b.h), p2(b.x, b.y + b.s, b.h)].join(' ');
  const wash = t.hatch
    ? `<polygon points="${top}" fill="url(#${P}-${t.hatch})"/>\n<polygon points="${top}" class="${t.edge} fnone"/>`
    : '';
  // RUST — speckle at partial opacity, flanks only, never the cap (design guard)
  const rustO = RUST_O[b.rust];
  const rightF = [p2(b.x + b.s, b.y, b.h), p2(b.x + b.s, b.y + b.s, b.h), p2(b.x + b.s, b.y + b.s, 0), p2(b.x + b.s, b.y, 0)].join(' ');
  const leftF = [p2(b.x, b.y + b.s, b.h), p2(b.x + b.s, b.y + b.s, b.h), p2(b.x + b.s, b.y + b.s, 0), p2(b.x, b.y + b.s, 0)].join(' ');
  const rustSvg = rustO
    ? `<polygon points="${rightF}" fill="url(#${P}-rust)" opacity="${rustO}"/>
<polygon points="${leftF}" fill="url(#${P}-rust)" opacity="${(rustO * 0.6).toFixed(2)}"/>`
    : '';
  const cracks = b.rust === 4
    ? [[0.22, 0.6], [0.6, 0.42]].map(([f, ht]) =>
        `<path d="M${p2(b.x + b.s, b.y + b.s * f, 0)} L${p2(b.x + b.s, b.y + b.s * (f + 0.08), b.h * ht * 0.5)} L${p2(b.x + b.s, b.y + b.s * (f - 0.04), b.h * ht)}" class="skr" fill="none" opacity="0.85"/>`).join('')
    : '';
  // STEAM — vent block on the roof + 0–3 puffs
  const puffs = PUFFS(b.steam);
  const vs = Math.min(8, b.s * 0.3);
  const vent = b.s >= 20
    ? solidFaces(isoBlock(P, OX, OY, b.x + b.s * 0.14, b.y + b.s * 0.14, vs, vs, 5, { edge: 'sks', capCls: 'fp2', z0: b.h }))
    : '';
  const [vx, vy] = b.s >= 20 ? pt(b.x + b.s * 0.14 + vs / 2, b.y + b.s * 0.14 + vs / 2, b.h + 5) : pt(b.x + b.s / 2, b.y + b.s / 2, b.h);
  const plume = Array.from({ length: puffs }, (_, k) =>
    `<ellipse cx="${(vx + 2 + k * 3.4).toFixed(1)}" cy="${(vy - 6 - k * 8.5).toFixed(1)}" rx="${(3.6 + k * 2).toFixed(1)}" ry="${(2.3 + k * 0.9).toFixed(1)}" class="${puffs === 3 ? 'ska' : 'sks'} fnone" opacity="${(0.85 - k * 0.2).toFixed(2)}"/>`).join('');
  // LAMPS — three module slots low on the front-left face
  const lampN = b.lamps === 'e' ? 1 : (b.lamps ?? 0);
  const lampCls = b.lamps === 'e' ? 'ska fa' : 'skg fg';
  const lsz = b.s < 20 ? 3.2 : 4.6;
  const lz = Math.min(6, Math.max(2, b.h * 0.35));
  const lampSvg = (b.lamps === null || b.lamps === undefined) ? '' : [0.22, 0.5, 0.78].map((f, k) => {
    const [lx, ly] = pt(b.x + b.s * f, b.y + b.s, lz);
    const on = k < lampN;
    return `<rect x="${(lx - lsz / 2).toFixed(1)}" y="${(ly - lsz / 2).toFixed(1)}" width="${lsz}" height="${lsz}" class="${on ? lampCls : 'sks fnone'}" ${on ? 'opacity="0.9"' : ''}/>`;
  }).join('');
  // PIPES — connected (the build graph's real tasks): elbow to ground + flange
  const pz = Math.min(9, Math.max(2.5, b.h * 0.5));
  const pys = b.s < 20 ? [0.5] : [0.3, 0.62];
  // the elbow lands inside the annex gap (AG) — a pipe never runs into the annex wall
  const preach = AG * 0.7;
  const pipes = pys.map((f) => {
    const py = b.y + b.s * f;
    const a = p2(b.x + b.s, py, pz), c = p2(b.x + b.s + preach, py, pz), d = p2(b.x + b.s + preach, py, 0);
    return `<path d="M${a} L${c} L${d}" class="sks" fill="none"/>
<circle cx="${a.split(',')[0]}" cy="${a.split(',')[1]}" r="1.9" class="sks fp2"/>`;
  }).join('');
  return `${src}${wash}${rustSvg}${cracks}${vent}${plume}${lampSvg}${pipes}`;
}

const annexOf = (n) => {
  const b = g(n);
  return solidFaces(isoBlock(P, OX, OY, b.ax, b.ay, b.sa, b.sa, b.ha, { edge: 'sks', capCls: 'fp2', sideFill: `url(#${P}-hd)` }));
};

const BADGE_R = 9;
const badgeAt = (n) => {
  const b = g(n);
  const [bx, by] = pt(b.x + b.s / 2, b.y, b.h);
  return [bx, by - (BADGE_LIFT[n] ?? 15)];
};
function badge(n) {
  const t = TIER[g(n).tier];
  const [bx, cy] = badgeAt(n);
  return `<circle cx="${bx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${BADGE_R}" class="${t.badge}"/>
${txt(bx.toFixed(1), (cy + 3.4).toFixed(1), String(n), t.num, 'middle')}`;
}
// badges lifted clear of roofs AND of their own steam plumes
const BADGE_LIFT = { 1: 46, 2: 34, 5: 22, 6: 35, 7: 52, 9: 28, 10: 11, 11: 18, 12: 20, 16: 30, 20: 26, 21: 34, 23: 34, 26: 13, 27: 34 };

// ---- districts: sheet 7's padded plan bounds, imported ---------------------------
const districts = Object.values(DISTRICT_BOUNDS).map(([x1, y1, x2, y2]) => {
  const pts = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]].map(([px, py]) => p2(px, py)).join(' ');
  return `<polygon points="${pts}" class="skf fnone" stroke-dasharray="5 4"/>`;
}).join('\n');
// a leader runs from its lettering to a plan point, so a moved district carries the leader's end
const lead = (x1, y1, x, y, z = 0) => leader(x1, y1, ...pt(x, y, z));

// Plants and annexes are separate masses, painted back to front; badges ride last.
const bodies = depthSort(M.flatMap(([n]) => {
  const b = g(n);
  const out = [{ x: b.x, y: b.y, w: b.s, d: b.s, svg: plant(n) }];
  if (b.sa) out.push({ x: b.ax, y: b.ay, w: b.sa, d: b.sa, svg: annexOf(n) });
  return out;
})).map((m) => m.svg).join('\n')
  + '\n' + M.map(([n]) => badge(n)).join('\n');

// the flagship callout stands at the plate's top left, north-west of №12's badge, at a 14 px pitch
const FLAG_X = 60, FLAG_Y = 74;
const FLAG_LINES = [
  [FLAG_Y, 'lit-ui-router — THE FLAGSHIP PLANT', 'lbla'],
  [FLAG_Y + 14, `3 puffs (${g(1).steam} commits/90d) · ${g(1).lamps} lamps (${g(1).eff}% lit) · rust ${RUST_T[g(1).rust]}`, 'lblf'],
  [FLAG_Y + 28, `the port’s masonry, idle ${idleOf('packages/lit-ui-router')}d at full steam —`, 'lblf'],
  [FLAG_Y + 42, 'old AND running, which one axis could never draw', 'lblf'],
];
// no bbox helper exists: each line's rect is estimated at 6.3 px per character, a margin over the data face
const LINE_H = { lbla: 11, lblf: 10 };
for (const [y, s, cls] of FLAG_LINES) {
  const r = { x1: FLAG_X, y1: y - LINE_H[cls], x2: FLAG_X + s.length * 6.3, y2: y + 3 };
  const hit = M.find(([n]) => {
    const [cx, cy] = badgeAt(n);
    const dx = cx - Math.max(r.x1, Math.min(cx, r.x2)), dy = cy - Math.max(r.y1, Math.min(cy, r.y2));
    return dx * dx + dy * dy < BADGE_R * BADGE_R;
  });
  if (hit) throw new Error(`sheet 7B: the flagship callout line "${s}" lands on №${hit[0]} ${hit[1]}'s badge — move FLAG_X/FLAG_Y or BADGE_LIFT[${hit[0]}]`);
}

// ---- schedule --------------------------------------------------------------------
const schedRow = ([n, name, , , , , sf, , , , rust, steam, lamps, eff]) => {
  if (!sf) return [n, name, '—', '—', '—', 'none — ambient types, no machine on the pad', '—'];
  const lampS = lamps === 'e' ? 'e2e (accent)' : lamps == null ? 'no mass — no slots'
    : eff != null ? `${lamps} (${eff}%)` : `${lamps}`;
  return [n, name, RUST_T[rust], steam, PUFFS(steam), lampS, 'OK'];
};
const RUNNING = M.filter((r) => r[6]).length;
const TOT_STEAM = M.reduce((a, r) => a + r[11], 0);
const METERED = M.filter((r) => typeof r[12] === 'number' && r[12] > 0).length;
const ACCENT = M.filter((r) => r[12] === 'e').length;
// the cover index's fit verdict, told from the plate's own channels
export const SHEET7B_VERDICT = `the synthesis plate: rust, steam, lamps, and pipes on one city—${RUNNING} plants run with all ${BUILD.real} build tasks connected, ${METERED} carry metered lamps, and no gate is red at HEAD`;
const SCHEDULE = schedule(`PLANT SCHEDULE — per member: rust step (median idle, ladder ${LADDER}) · steam (commits ${WINDOW} = puffs) · lamps (lit share from plate 7A) · pipe state`,
  ['#', 'member', 'rust', 'commits/90d', 'puffs', 'lamps', 'pipes'], M.map(schedRow),
  `TOTAL — ${RUNNING} plants running, 0 seized · steam ${TOT_STEAM} member-touches from ${PLATE.windowCommits} window commits (${WINDOW}) · ${METERED} metered-lamp plants + ${ACCENT} accent · rust ${[0, 1, 2, 3, 4].map((st) => rustN(st)).join('/')} across 0–R4, idle at ${WEATHER.ref} @ ${WEATHER.sha} · steam ${BASIS}; lamps carry 7A's own base`);
// the figure ends 20 px under the nearest district corner or the typedoc-plugin callout, whichever is lower
const VH = Math.ceil(Math.max(...Object.values(DISTRICT_BOUNDS).map(([, , x2, y2]) => pt(x2, y2)[1]), 734 + DY)) + 20;

const svg = `<svg viewBox="0 0 ${VB_W} ${VH}" role="img" aria-label="Sheet 7's isometric census city redrawn as a working industrial plant, keeping the same massing (footprint proportional to the square root of source lines, height 3 px per authored file) and four dashed districts. Each machine encodes four measured channels: red flank rust speckle on a five-step idle ladder cut at build time (${rustN(0)} ${rustN(0) === 1 ? 'plant stands' : 'plants stand'} clean, ${names(atStep(DEEPEST))} ${atStep(DEEPEST).length === 1 ? 'carries' : 'carry'} the deepest rust at ${RUST_T[DEEPEST]}, and ${R4_OPEN ? `${names(atStep(4))} ${atStep(4).length === 1 ? 'wears' : 'wear'} cracked flanks at R4` : 'R4 stands empty with no cracked flanks'}); roof steam puffs for trailing 90-day commits (${TOP_STEAM.length} top-band ${TOP_STEAM.length === 1 ? 'plant steams' : 'plants steam'} in accent); up to three green module lamps for plate 7A's metered test light (accent lamps for unmetered end-to-end coverage); and connected outlet pipes for all ${BUILD.real} green build tasks. No alert triangle stands over the city because no gate is red at HEAD. A plant schedule below lists every member's channel values.">
${defs(P)}
<defs>
  <!-- rust: dotted speckle, deliberately unlike every house line hatch -->
  <pattern id="${P}-rust" width="7" height="7" patternUnits="userSpaceOnUse">
    <rect x="1" y="1.5" width="2" height="1.6" fill="var(--red)"/>
    <rect x="4.4" y="4.8" width="1.7" height="1.4" fill="var(--red)"/>
    <rect x="3.1" y="0.2" width="1.2" height="1" fill="var(--red)" opacity="0.7"/>
  </pattern>
</defs>

${txt(VB_W - 40, 34, 'SPRITE RULE — decoration is state, never texture: every mark on a plant is a measured channel', 'lbls', 'end')}

${districts}
${bodies}

<!-- district lettering -->
<!-- west of the north row's plants, east of the flagship's callout -->
${txt(430, 74, 'packages/ — THE PRODUCT LINE', 'lblb')}
${txt(430, 87, `all metered lamps lit (90–100% light) · ${dsteam('pkg')} commits/90d`, 'lblf')}
${txt(430, 100, `the lint plugin stands at rust ${RUST_T[g(31).rust]}, fully metered — ${g(31).lamps} lamps (${g(31).eff}% lit)`, 'lblf')}
${lead(640, 70, DISTRICT_BOUNDS.pkg[0], DISTRICT_BOUNDS.pkg[1])}

${txt(VB_W - 20, 388 + DY, 'apps/ — THE PROVING GROUND', 'lblb', 'end')}
${txt(VB_W - 20, 401 + DY, `${dsteam('app')} commits/90d · accent lamps: real e2e light,`, 'lblf', 'end')}
${txt(VB_W - 20, 414 + DY, `no meter reads it · rust: vanilla ${RUST_T[g(6).rust]}, mobx ${RUST_T[g(7).rust]}`, 'lblf', 'end')}
${lead(VB_W - 268, 420 + DY, DISTRICT_BOUNDS.app[2], DISTRICT_BOUNDS.app[1])}

${txt(VB_W - 20, SITE_NE[1] + 18, 'www/ + examples/ — THE SHOPFRONT', 'lblb', 'end')}
${txt(VB_W - 20, SITE_NE[1] + 31, `docs: ${PUFFS(g(10).steam)} puffs (${g(10).steam}c), ${lampsNote(g(10))} — ${dimOf(10)} metered light`, 'lblf', 'end')}
${txt(VB_W - 20, SITE_NE[1] + 45, `examples: ${PUFFS(g(11).steam)} puffs (${g(11).steam}c), ${lampsNote(g(11))},`, 'lblf', 'end')}
${txt(VB_W - 20, SITE_NE[1] + 58, `rust ${RUST_T[g(11).rust]} — ${PUFFS(g(11).steam) === 3 ? 'at full steam' : 'steaming'}, ${g(11).lamps ? 'barely lit' : 'unlit'}`, 'lblf', 'end')}
${lead(SITE_NE[0] + 78, SITE_NE[1] + 12, DISTRICT_BOUNDS.site[2], DISTRICT_BOUNDS.site[1])}

${txt(4 + DX, 600 + DY, 'tools/ — THE INSTRUMENT YARD', 'lblb')}
${txt(4 + DX, 613 + DY, `${dsteam('tool')} commits/90d across ${TOOLN} machines,`, 'lblf')}
${txt(4 + DX, 626 + DY, 'every pipe connects', 'lblf')}
${txt(4 + DX, 639 + DY, `rust: ${TOOLRUST} of the ${TOOLN} carry any at all, the rest stand at ${RUST_T[0]}`, 'lblf')}
${leader(246 + DX, 599 + DY, 276 + DX, 569 + DY)}

<!-- callouts -->
${FLAG_LINES.map(([y, s, cls]) => txt(FLAG_X, y, s, cls)).join('\n')}
${leader(388, FLAG_Y + 9, 526 + DX, 132 + DY)}

<!-- under the yard's south edge, below the plugin's plant -->
${txt(441 + DX, 756 + DY, `@tools/typedoc-plugin — rust ${RUST_T[g(13).rust]}, ${PUFFS(g(13).steam)} puff${PUFFS(g(13).steam) === 1 ? "" : "s"}:`, 'lblr', 'end')}
${txt(441 + DX, 768 + DY, TDP_SPLIT ? `${TDP.files} files: index.ts live, ${TDP.idlestFile.split('/').pop()} idle ${TDP.idlestDays}d` : `${TDP.files} files, each touched within ${TDP.idlestDays}d`, 'lblf', 'end')}
${leader(436 + DX, 744 + DY, ...pt(g(13).x + g(13).s / 2, g(13).y + g(13).s + 3))}

${txt(-22 + DX, 662 + DY, '@tools/happy-dom — a spec annex lit by its own canary:', 'lbls')}
${txt(-22 + DX, 675 + DY, `it lights the workaround it guards, ${g(26).eff}% of its ${g(26).sl} lines`, 'lblf')}
${leader(-22 + DX, 648 + DY, 104 + DX, 442 + DY)}

</svg>`;

export const sheet7b = {
  num: '7B', id: 'working', rev: 'V',
  title: 'THE WORKING CITY',
  sub: `ALTITUDE 3½ — SYNTHESIS PLATE TO SHEET 7: the census city as a working plant · weathering (13) × test light (7A) × gates (7) × live build, one sprite per member · steam window ${WINDOW} · ${BASIS}`,
  scale: 'WHOLE WORKSPACE',
  form: 'WORKING CITY',
  svg,
  schedule: SCHEDULE,
  caption: `This plate draws all ${RUNNING} active members on sheet 7’s massing as working plants carrying four independent channels: idle rust (sheet 13), 90-day commit steam, test lamps (plate 7A), and build-graph pipes. Keeping the channels separate shows plants that are both old and busy; the alert channel is empty because no gate is red at HEAD.`,
  notes: `
<p><strong>Each plant overlays four channels on sheet 7's massing.</strong> Every block retains sheet 7's massing (footprint 1.6·√sloc, height 3 px per authored file), spec annexes, and gate-severity colors with uniform 45° hatch across the cap. The Working Plant sprite (concept 3 of the sprite studies) overlays four telemetry channels without colliding with gate severity: rust renders as partial-opacity dotted <em>speckle</em> on the flanks only, keeping a red-gated pristine plant distinct from a rusted ungated plant in both themes.</p>
<p><strong>Four plates feed the channels and cut rust's ladder.</strong> Rust reads each member's median idle days (<code>medIdle</code>, sheet 13's "idle Nd") from ${plateLink('census-weather.json')} at ${WEATHER.ref} @ ${WEATHER.sha} and cuts a five-step ladder at build time from the widest gaps between sorted distinct readings. R4 is reserved for an outlier and opens only when the topmost gap is the widest; otherwise R4 sits above the maximum reading and stays empty. ${R4_OPEN ? `In this cabinet R4 opens: the topmost gap (${TOP_JOINT.lip}d to ${IDLE_MAX}d) is the widest in the distribution` : `In this cabinet R4 stays shut: the topmost gap (${TOP_JOINT.lip}d to ${IDLE_MAX}d) is not the widest, leaving R4 unoccupied`}. The ladder cuts ${STEPS_TXT} · R4 &gt;${CUTS[3]}: the deepest rust is ${RUST_T[DEEPEST]} (${codes(atStep(DEEPEST))}), ${rustN(0)} of ${DATED} dated plants ${rustN(0) === 1 ? 'stands' : 'stand'} clean at ${RUST_T[0]}, and ${rustN(4) ? `${codes(atStep(4))} ${rustN(4) === 1 ? 'wears' : 'wear'} cracked flanks` : 'no plant wears cracked flanks'}. Because thresholds re-cut every cabinet, step labels apply only to the plate whose key prints them. Steam counts distinct commits touching each member over a trailing 90-day window from ${plateLink('census-steam.json')} (${WINDOW}, ${BASIS}), banded at 0 puffs ≤2, 1 puff 3–8, 2 puffs 9–15, and 3 puffs ≥16; those band edges are editorial (${EDGE_EMPTY.length ? `${[3, 9, 16].filter((e) => !EDGE_EMPTY.includes(e)).join(' and ') || 'none of 3, 9, and 16'} ${EDGE_EMPTY.length === 2 ? 'is' : 'are'} occupied and ${EDGE_EMPTY.join(' and ')} ${EDGE_EMPTY.length === 1 ? 'is' : 'are'} empty` : '3, 9, and 16 are all occupied'}). ${TOP_STEAM_NOTE} Lamps compress plate 7A's ${plateLink('census-shadow.json')} (${SHADOW.ref} @ ${SHADOW.sha}) into lit share (extent × line coverage): 3 lamps ≥90%, 2 ≥50%, 1 &gt;0%, and an accent lamp for unmetered end-to-end light. Pipes reflect the <a href="${TURBO_RUN}"><code>turbo run build</code></a> graph from ${plateLink('census-plate.json')} (${BUILD.real} real tasks in ${BUILD.nodes} nodes), and every pipe connects.</p>
<p><strong>Separate channels show where age, activity, and coverage diverge.</strong> Keeping the channels separate preserves combinations a single score would hide. ${dirLink('packages/lit-ui-router', '<code>lit-ui-router</code>')} is both old and heavily worked: rust ${RUST_T[g(1).rust]}, full steam, and all 3 lamps. The deepest rust (${RUST_T[DEEPEST]}) sits on ${codes(atStep(DEEPEST))}${RUSTY_HOT.length ? `, with ${codes(RUSTY_HOT)} still steaming` : `, ${atStep(DEEPEST).length > 1 ? 'none' : 'not'} steaming`}. ${TDP_SPLIT ? `The ${dirLink('tools/typedoc-plugin-lit-ui-router', 'typedoc plugin')} rusts at ${RUST_T[g(13).rust]} across ${TDP.files} files while steaming, because <code>index.ts</code> takes commits as <code>${TDP.idlestFile.split('/').pop()}</code> idles ${TDP_DAYS}.` : `The ${dirLink('tools/typedoc-plugin-lit-ui-router', 'typedoc plugin')} stands at rust ${RUST_T[g(13).rust]} across ${TDP.files} files with ${PUFFS(g(13).steam)} steam puffs, every file touched within ${TDP_DAYS}.`} ${dirLink('examples', '<code>examples</code>')} steams at ${PUFFS(g(11).steam)} puffs with ${lampsNote(g(11))} at rust ${RUST_T[g(11).rust]}, while ${dirLink('www/lit-ui-router.dev', '<code>docs</code>')} steams at ${PUFFS(g(10).steam)} puffs under ${dimOf(10)} metered light (${g(10).eff}% lit). ${dirLink('tools/happy-dom', '<code>@tools/happy-dom</code>')} keeps plate 7A's split pattern: an upstream canary lighting only the workaround it guards (${g(26).eff}% lit).</p>
<p><strong>Every channel is imported directly from its source plate.</strong> Placements, districts, and gate tiers import directly from sheet 7, and masses from ${plateLink('census-city.json')}, so the two plates stay locked building for building. Rust, steam, lamps, and pipes look up every member by directory across their filed plates, and a missing member stops the build. Applying the cut ladder directly to <code>medIdle</code> keeps sheet 7B reconciled with sheet 13, leaving ${dirLink('tools/wintercg-globals', '<code>@tools/wintercg-globals</code>')} without a rust step because it has no dated source. The steam total (${TOT_STEAM} member-touches from ${PLATE.windowCommits} window commits) counts multi-member commits for each touched member, so the distinct commit count is printed beside it.</p>`,
  key: [
    keyRow('<rect x="6" y="3" width="36" height="12" class="sk fp"/>', 'a member, massed by sheet 7’s census — unchanged'),
    keyRow(`<rect x="6" y="3" width="36" height="12" class="sk fp"/><rect x="6" y="3" width="36" height="12" fill="url(#${P}-rust)" opacity="0.5"/>`, `rust speckle (flanks only) — median idle on this cabinet’s cut, re-cut each cabinet: ${STEPS_TXT}`),
    keyRow('<path d="M8,15 L12,10 L10,4" class="skr" fill="none"/><path d="M20,15 L23,11 L21,5" class="skr" fill="none"/>', `cracks — top step only: ${R4_OPEN ? `idle past the ${CUTS[3]}-day gap` : `R4 is reserved above ${CUTS[3]}d and unoccupied at this ref`}`),
    keyRow('<ellipse cx="12" cy="12" rx="4" ry="2.5" class="sks fnone"/><ellipse cx="16" cy="7" rx="6" ry="3" class="sks fnone" opacity="0.6"/>', 'steam — puffs = commits/90d: 0 ≤2 · 1: 3–8 · 2: 9–15 · 3: ≥16'),
    keyRow('<ellipse cx="12" cy="12" rx="4" ry="2.5" class="ska fnone"/><ellipse cx="16" cy="7" rx="6" ry="3" class="ska fnone" opacity="0.6"/>', 'accent plume — top steam band (≥16 commits)'),
    keyRow('<rect x="8" y="6" width="5" height="5" class="skg fg"/><rect x="16" y="6" width="5" height="5" class="skg fg"/><rect x="24" y="6" width="5" height="5" class="sks fnone"/>', 'module lamps — lit share of plate 7A’s test light: 3 ≥90% · 2 ≥50% · 1 &gt;0'),
    keyRow('<rect x="8" y="6" width="5" height="5" class="ska fa"/><rect x="16" y="6" width="5" height="5" class="sks fnone"/><rect x="24" y="6" width="5" height="5" class="sks fnone"/>', 'accent lamp — e2e light, real but unmetered'),
    keyRow('<path d="M4,9 L30,9 L30,16" class="sks" fill="none"/><circle cx="4" cy="9" r="2" class="sks fp2"/>', `pipe, connected — turbo run build: ${BUILD.real} real of ${BUILD.nodes} graph nodes`),
    keyRow('<polygon points="24,2 17,15 31,15" class="sks fnone"/><line x1="14" y1="17" x2="34" y2="1" class="sks"/>', 'alert, struck — legend only: no gate is red at HEAD'),
    keyRow('<rect x="6" y="3" width="36" height="12" class="fr"/><rect x="6" y="3" width="36" height="12" class="skr fnone"/>', 'gate severity — sheet 7’s uniform hatch including cap'),
  ].join('\n'),
};
