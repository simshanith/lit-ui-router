// APPENDIX A1 — THE SPRITE STUDY.
//
// META: this plate's subject is the ATLAS, not the codebase. Every other sheet
// measures lit-ui-router; this one records the design research behind the
// building sprites the set draws — the HZD × SC2K × Factorio direction pinned
// in INITIATIVES.md, worked as three concepts and one recommendation. It
// therefore carries NO census plate and NO measured number: the only figures
// on it are the demo member's massing (16 files · 1,900 sloc), which is drawn
// under the house rules — footprint 1.6·√sloc ≈ 70, height 3 px/file = 48 —
// so the studies are argued on a block the city could actually contain.
//
// The three ladders and their channel tables are re-drawn from the sprite
// studies artifact, and so is that artifact's REFERENCE STRIP: six fair-use
// game screenshots at thumbnail size, grouped by the study each was cited for,
// in a band at the foot of the plate. They are the only rasters in the set —
// the exception is deliberate and it lives on this META plate, because this is
// the one plate whose subject is the research rather than the codebase, and a
// study of how other people drew buildings cannot be argued without showing
// the buildings. Each jpg is inlined as a data URI at build time (see
// a1-refs.mjs) so the sheet stays one self-contained document.
import { defs, TOTAL_WORDS } from './chrome.mjs';
import { txt, lines, box, keyRow } from './helpers.mjs';
import { REFS, dataUri } from './a1-refs.mjs';

const P = 'sA1';

// ---- house massing for the demo member --------------------------------------
// 16 files · 1,900 sloc under the city rules: side = 1.6·√1900 = 69.7 ≈ 70 plan
// units, height = 3 px × 16 files = 48. The projection is the atlas's own
// (0.866 / 0.5), so a study block and a sheet-7 building are the same solid.
const D = 60.6, DY = 35, H = 48;
const SIDE = 70;

// Screen point, relative to the block's GROUND FRONT vertex, for a plan point
// at height z. Plan (0,0) is the back corner, (SIDE,SIDE) the front one.
const p3 = (px, py, pz) => [(px - py) * 0.866, (px + py) * 0.5 - pz - SIDE];
// A point on the right (south-east) flank: u along the ground edge, v up it.
const rf = (u, v) => [D * u, -DY * u - v];
// A point on the left (south-west) flank.
const lf = (u, v) => [-D * u, -DY * u - v];

const pts = (a) => a.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
// THE HOUSE FILL IDIOM. Every drawing class (.sk, .skf, .sks, .skr …) declares
// `fill: none`, and a CSS declaration always beats a presentation attribute —
// so `class="sk" fill="url(#…)"` draws nothing. A filled shape is therefore two
// elements, exactly as sheet 13 stacks them: the fill, then the stroke.
const poly = (a, cls, fill = '') =>
  (fill ? `<polygon points="${pts(a)}" fill="${fill}"/>` : '')
  + (fill && !cls ? '' : `<polygon points="${pts(a)}" class="${fill ? `${cls} fnone` : cls}"/>`);
const line = (a, b, cls, extra = '') =>
  `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" class="${cls}"${extra ? ` ${extra}` : ''}/>`;
const path = (a, cls, extra = '') =>
  `<path d="M${a.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L')}" class="${cls}" fill="none"${extra ? ` ${extra}` : ''}/>`;
const circ = (a, r, cls, extra = '') =>
  `<circle cx="${a[0].toFixed(1)}" cy="${a[1].toFixed(1)}" r="${r}" class="${cls}"${extra ? ` ${extra}` : ''}/>`;
const ell = (a, rx, ry, cls, extra = '') =>
  `<ellipse cx="${a[0].toFixed(1)}" cy="${a[1].toFixed(1)}" rx="${rx}" ry="${ry}" class="${cls}"${extra ? ` ${extra}` : ''}/>`;

const FACE_L = [[-D, -DY - H], [0, -H], [0, 0], [-D, -DY]];
const FACE_R = [[D, -DY - H], [0, -H], [0, 0], [D, -DY]];
const CAP = [[0, -SIDE - H], [D, -DY - H], [0, -H], [-D, -DY - H]];
// The breached parapet: a fixed 8-point template, the wreck state's one
// silhouette change — the block's MASS is untouched, only its skyline.
const CAP_BREACHED = [
  [0, -118], [60.6, -83], [27.3, -63.7], [14.5, -62.2],
  [8.5, -51.5], [-10.9, -61.1], [-27.3, -63.7], [-60.6, -83],
];

/** The honest block: two flanks and a cap. Every study draws exactly this. */
const shell = (cap = CAP, capFill = 'fp') => [
  poly(FACE_L, 'sk', 'var(--paper-2)'),
  poly(FACE_R, 'sk', `url(#${P}-hx)`),
  poly(cap, `sk ${capFill}`),
].join('\n');

const at = (x, y, body) => `<g transform="translate(${x},${y})">${body}</g>`;

// Deterministic across rebuilds: the vines are seeded polylines, never random.
const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0), s / 4294967296);

// ---- STUDY 1 · THE RECLAIMED MACHINE ----------------------------------------
// Overgrowth is time. The machine underneath is the member, and it never moves.
function vine(base, climb, r) {
  const [bx, by] = base;
  const steps = 6;
  const pointsOf = [];
  for (let i = 0; i <= steps; i += 1) {
    pointsOf.push([bx + (r() - 0.5) * 9, by - (climb * i) / steps]);
  }
  const leaves = [pointsOf[2], pointsOf[4], pointsOf[6]]
    .map((pt) => circ(pt, 1.6, 'fg', 'opacity="0.7"'))
    .join('');
  return path(pointsOf, 'skg', 'opacity="0.85"') + leaves;
}

function study1(state) {
  const VINES = [16, 9, 4, 1, 0][state];
  const r = rng(1000 + state * 17);
  const breached = state === 0;
  const moss = state <= 1;
  const flag = state >= 3;
  const live = state === 4;

  const growth = [];
  for (let i = 0; i < VINES; i += 1) {
    const u = 0.14 + (0.78 * (i + 0.5)) / Math.max(VINES, 1);
    const climb = H * (state === 0 ? 0.72 + r() * 0.26 : 0.48 + r() * 0.44);
    growth.push(vine(i % 2 === 0 ? rf(u, 0) : lf(u, 0), climb, r));
  }
  return [
    live ? ell([0, 0], 72.6, 16, 'fhalo') : '',
    shell(breached ? CAP_BREACHED : CAP, breached ? 'fp2' : 'fp'),
    // the live trace lies ON the roof edge; drawn before the shell it is buried
    live ? path([[-D, -DY - H], [0, -H], [D, -DY - H]], 'ska', 'opacity="0.9"') : '',
    moss
      ? [[51.5, -77.7], [36.4, -69], [17, -57.8]]
          .slice(0, state === 0 ? 3 : 2)
          .map((pt) => ell(pt, 7, 3.2, 'fg', 'opacity="0.5"'))
          .join('')
      : '',
    growth.join('\n'),
    breached
      ? poly([[8.7, -1], [13, 5.5], [1.7, 7], [-0.9, 1.5]], 'sks', `url(#${P}-hd)`)
        + poly([[-7.8, 0.5], [-5.2, 6], [-13, 5.5]], 'sks fp2')
      : '',
    flag
      ? line([0, -112], [0, -128], 'sks') + poly([[0, -128], [0, -123], [8.7, -120.5]], 'fa')
      : '',
  ].join('\n');
}

// ---- STUDY 2 · THE LEDGER ROOF ----------------------------------------------
// The roof is the census: one tile per authored file, so the tile count and the
// block's height (3 px per file) can never disagree.
const TILE = SIDE / 4;
// A fixed scramble, so decay is read tile by tile rather than as a gradient.
const TILE_RANK = [5, 12, 0, 9, 14, 2, 7, 11, 3, 15, 6, 1, 10, 4, 13, 8];
// counts per condition [crisp, plain, cracked, dark, collapsed] — the ledger
const LEDGER = [
  [0, 1, 3, 6, 6],
  [1, 3, 5, 5, 2],
  [3, 6, 5, 2, 0],
  [8, 6, 2, 0, 0],
  [13, 3, 0, 0, 0],
];

function tiles(state) {
  const bands = [];
  LEDGER[state].forEach((n, cond) => { for (let i = 0; i < n; i += 1) bands.push(cond); });
  const out = [];
  for (let i = 0; i < 4; i += 1) {
    for (let j = 0; j < 4; j += 1) {
      const cond = bands[TILE_RANK[i * 4 + j]];
      const a = i * TILE, b = j * TILE;
      const quad = [p3(a, b, H), p3(a + TILE, b, H), p3(a + TILE, b + TILE, H), p3(a, b + TILE, H)];
      const fill = [
        'var(--paper)', 'var(--paper-2)', 'var(--paper-2)',
        `url(#${P}-hd)`, 'var(--ink-soft)',
      ][cond];
      out.push(poly(quad, 'skf', fill) + (cond === 4 ? '' : ''));
      if (cond === 2) out.push(line(quad[0], quad[2], 'sks', 'stroke-dasharray="2 2"'));
      if (cond === 4) out.push(poly(quad, 'sks fnone'));
    }
  }
  return out.join('\n');
}

/** A small iso box standing ON the cap — roof furniture, in the same projection. */
function roofBox(px, py, w, h, cls = 'sk fp2') {
  const z0 = H, z1 = H + h;
  return [
    poly([p3(px, py + w, z1), p3(px + w, py + w, z1), p3(px + w, py + w, z0), p3(px, py + w, z0)], cls),
    poly([p3(px + w, py, z1), p3(px + w, py + w, z1), p3(px + w, py + w, z0), p3(px + w, py, z0)], cls),
    poly([p3(px, py, z1), p3(px + w, py, z1), p3(px + w, py + w, z1), p3(px, py + w, z1)], cls),
  ].join('');
}

function study2(state) {
  const dark = [0.3, 0.16, 0, 0, 0][state];
  const boarded = state === 0;
  const crane = state === 3;
  const prime = state === 4;
  const door = [rf(0.15, 20), rf(0.42, 20), rf(0.42, 0), rf(0.15, 0)];
  return [
    shell(),
    tiles(state),
    dark > 0
      ? `<g opacity="${dark}">${poly(FACE_L, '', 'var(--ink)')}${poly(FACE_R, '', 'var(--ink)')}${poly(CAP, '', 'var(--ink)')}</g>`
      : '',
    // the door: open on a working block, boarded on an abandoned one — drawn
    // AFTER the wash, so the boards stay legible through the darkening
    poly(door, boarded ? 'sks' : 'sk', 'var(--paper-2)'),
    boarded
      ? line(rf(0.13, 16), rf(0.44, 6), 'sks') + line(rf(0.13, 6), rf(0.44, 16), 'sks')
      : '',
    crane
      ? [
          line(p3(30, 18, H), p3(30, 18, H + 44), 'ska'),
          line(p3(30, 18, H + 44), p3(66, 18, H + 44), 'ska'),
          line(p3(58, 18, H + 44), p3(58, 18, H + 20), 'ska', 'stroke-dasharray="3 3"'),
          poly([p3(56, 16, H + 20), p3(60, 16, H + 20), p3(60, 20, H + 18)], 'fa'),
        ].join('')
      : '',
    prime
      ? [
          roofBox(8, 8, 11, 7),
          roofBox(8, 30, 11, 7),
          // water tower: four legs and a drum
          line(p3(44, 12, H), p3(44, 12, H + 20), 'sks'),
          line(p3(58, 12, H), p3(58, 12, H + 20), 'sks'),
          line(p3(44, 26, H), p3(44, 26, H + 20), 'sks'),
          line(p3(58, 26, H), p3(58, 26, H + 20), 'sks'),
          roofBox(44, 12, 14, 11).replace(/class="sk fp2"/g, 'class="sk fp"'),
          // antenna: the published entry point
          line(p3(30, 52, H), p3(30, 52, H + 26), 'ska'),
          circ(p3(30, 52, H + 26), 2.4, 'fa'),
        ].join('')
      : '',
  ].join('\n');
}

// ---- STUDY 3 · THE WORKING PLANT --------------------------------------------
// Four INDEPENDENT channels, so "old AND running" is drawable — which a single
// wreck-to-splendor axis cannot say, and which is the true state of stable code.
function study3(state) {
  const rust = [0.85, 0.6, 0.3, 0.12, 0][state];
  const puffs = [0, 0, 0, 2, 3][state];
  const lamps = [0, 0, 1, 2, 3][state];
  const connected = state >= 2;
  const alert = state === 0;
  const halo = state === 4;
  const pipe = (v) => {
    const a = rf(0.86, v);
    const b = [a[0] + 34, a[1] - 6];
    return connected
      ? line(a, b, 'sk') + circ(b, 3.2, 'sk fp')
      : line(a, b, 'sks', 'stroke-dasharray="4 3"')
        + ell([b[0], b[1] + 9], 2.4, 3.4, 'fr', 'opacity="0.65"');
  };
  const lamp = (i) => {
    const u = 0.2 + i * 0.13;
    const q = [rf(u, 12), rf(u + 0.09, 12), rf(u + 0.09, 5), rf(u, 5)];
    return poly(q, i < lamps ? 'skg' : 'skf', i < lamps ? 'var(--green)' : 'var(--paper-2)');
  };
  return [
    halo ? ell([0, 0], 72.6, 16, 'fhalo') : '',
    shell(),
    rust > 0
      ? `<g opacity="${rust}">${poly(FACE_L, '', `url(#${P}-hr)`)}${poly(FACE_R, '', `url(#${P}-hr)`)}</g>`
      : '',
    state <= 1
      ? path([rf(0.25, 4), rf(0.34, 16), rf(0.28, 26), rf(0.38, 38)], 'skr', 'opacity="0.8"')
        + path([lf(0.55, 6), lf(0.48, 18), lf(0.6, 30)], 'skr', 'opacity="0.7"')
      : '',
    // the belt stub: sheet 7's roads already give every member its conveyors
    poly([lf(0.62, 0), lf(0.86, 0), [lf(0.86, 0)[0] - 4, lf(0.86, 0)[1] + 7], [lf(0.62, 0)[0] - 4, lf(0.62, 0)[1] + 7]], connected ? 'sk fp2' : 'sks fp2'),
    connected
      ? [0.68, 0.78].map((u) => path([[lf(u, 0)[0], lf(u, 0)[1] + 1], [lf(u, 0)[0] - 3.4, lf(u, 0)[1] + 3.5], [lf(u, 0)[0], lf(u, 0)[1] + 6]], 'sks')).join('')
      : line([lf(0.66, 0)[0] - 5, lf(0.66, 0)[1] - 2], [lf(0.82, 0)[0] + 1, lf(0.82, 0)[1] + 9], 'skr'),
    pipe(14), pipe(27),
    [0, 1, 2].map(lamp).join(''),
    // the vent, and the plume that says the machine is being worked
    roofBox(44, 20, 9, 5),
    puffs > 0
      ? Array.from({ length: puffs }, (_, i) => {
          const base = p3(48.5, 24.5, H + 5);
          return ell([base[0] + i * 5, base[1] - 11 - i * 12], 5 + i * 1.8, 3.4 + i * 1.2,
            i === puffs - 1 && state === 4 ? 'ska fnone' : 'sks fnone');
        }).join('')
      : '',
    alert
      ? poly([[0, -152], [11, -134], [-11, -134]], 'skr', 'var(--paper)')
        + txt(0, -137, '!', 'lblr', 'middle')
      : '',
  ].join('\n');
}

// ---- the three studies, as data ---------------------------------------------
const STUDIES = [
  {
    n: 1,
    name: 'THE RECLAIMED MACHINE',
    lean: 'HZD-LEANING',
    line: 'overgrowth is time; the machine underneath is the member',
    draw: study1,
    ladder: ['RECLAIMED', 'OVERGROWN', 'CREEPING', 'TENDED', 'HUMMING'],
    sub: ['parapet breached · rubble', 'thinning vines · moss', 'four creepers left', 'one creeper · survey flag', 'halo + live trace + flag'],
    channels: [
      ['overgrowth coverage — vine count × climb height', 'months since the last commit touching the member · 0% at ≤1 mo → 95% at ≥24 mo'],
      ['broken parapet + rubble', 'net-deleted mass, files removed vs added over 12 mo · intact → breached below 0.6'],
      ['moss on the roof line', 'staleness crossing the district’s churn median · binary, only past state 2'],
      ['accent roof trace + ground halo', 'commits in the last 90 days — the machine still hums · top decile of the city only'],
      ['survey flag', 'touched by the most recent release · binary'],
    ],
    cost: 'CHEAP AT SPLENDOR, DEAREST AT DECAY — 8–14 short paths plus a few circles per wrecked building, near zero at splendor; +2–6 KB of raw SVG per weathered building. Vines are seeded polylines, deterministic across rebuilds; at the census floor they degrade to one or two strokes and still read as green-equals-stale.',
  },
  {
    n: 2,
    name: 'THE LEDGER ROOF',
    lean: 'SC2K-LEANING',
    line: 'the roof is a ledger — one tile per authored file, on the census that already sets the height',
    draw: study2,
    ladder: ['ABANDONED', 'DECAYING', 'AGING', 'RENOVATING', 'PRIME'],
    sub: ['12/16 tiles gone · boarded', 'dark wash · 7 tiles gone', 'no wash · 2 dark', 'crane — renovation, not ruin', 'AC · water tower · antenna'],
    channels: [
      ['roof tile condition — crisp → plain → cracked → dark → collapsed', 'per-file age since its last commit · 5 steps, quantile-bucketed per district'],
      ['whole-shell dark wash — SC2K abandonment', 'share of tiles at dark or collapsed · >50% light · >80% heavy + boarded door'],
      ['rooftop AC cubes', 'files with spec coverage in the annex · one cube per covered quartile'],
      ['water tower + antenna', 'member has a docs page · member has a published entry point · binary each, splendor only'],
      ['accent crane + scaffold hook', 'files added or renamed in the last 30 days · binary — RENOVATION, not ruin'],
    ],
    cost: 'DEAREST OF THE THREE, AND THE ONLY ONE NEEDING A NEW PROBE — tile count equals file count, so sheet 7’s city would gain a few hundred elements (+15–30 KB per city sheet) and a per-FILE age census the cabinet does not hold. A one-file tool degenerates to a single-tile roof, which still reads: the whole roof darkens when the file is old.',
  },
  {
    n: 3,
    name: 'THE WORKING PLANT',
    lean: 'FACTORIO-LEANING',
    line: 'every member is a machine; state is broadcast, never implied',
    draw: study3,
    ladder: ['SEIZED', 'RUSTING', 'IDLING', 'RUNNING', 'HUMMING'],
    sub: ['pipes dripping · belt stopped · alert', 'heavy rust · still stopped', 'clean, no plume', 'plume · two lamps', 'accent plume · three lamps · halo'],
    channels: [
      ['rust hatch density + cracks', 'age of the median line (git blame) × absence of commits · 0–85% overlay, 5 steps'],
      ['steam plume — 0–3 puffs, accent at the top', 'commits touching the member, trailing 90 days · quartiles within the city'],
      ['module lamps — 0–3 lit green', 'spec-annex coverage ratio, annex sloc / src sloc · terciles, 0 = no annex'],
      ['pipes connected vs dashed + drip', 'the build currently succeeds for this member · binary, from turbo at HEAD'],
      ['alert triangle', 'a gate this member owns is red at HEAD · binary — borrowed straight from Factorio alerts'],
    ],
    cost: 'CHEAPEST — every decoration is a fixed micro-template (pipe = two paths and a circle, lamp = one quad, plume = at most three ellipses, alert = a polygon and one glyph) positioned by the same plan-to-screen helper; +1–3 KB per building and near-zero new defs, since the red hatch and the arrow markers already exist.',
  },
];

// ---- layout -----------------------------------------------------------------
const X0 = 128, PITCH = 206;
const cx = (i) => X0 + i * PITCH;
const SX = 1054, SW = 466;      // the channel schedule column
const BT = [104, 406, 708];     // band tops
const BASE = (b) => BT[b] + 200; // the ground front vertex of that band's blocks

function band(s, b) {
  const top = BT[b];
  const base = BASE(b);
  const blocks = s.ladder.map((_, i) => at(cx(i), base, s.draw(i))).join('\n');
  const names = s.ladder.map((name, i) => txt(cx(i), top + 224, name, 'lblb', 'middle')).join('\n');
  const subs = s.sub.map((t, i) => txt(cx(i), top + 238, t, 'lblf', 'middle')).join('\n');
  const chans = s.channels.map(([what, how], i) => [
    txt(SX + 14, top + 88 + i * 27, what, 'lbl'),
    txt(SX + 14, top + 100 + i * 27, how, 'lblf'),
  ].join('\n')).join('\n');
  return `<g>
${box(60, top, 640, 40, 'skf fnone')}
${txt(76, top + 17, `STUDY ${s.n} / 3 — ${s.name}`, 'lbls')}
${txt(76, top + 31, `${s.lean} · ${s.line}`, 'lblf')}
${blocks}
${names}
${subs}
<path d="M60,${top + 258} L1012,${top + 258}" class="sks" marker-end="url(#${P}-ai)"/>
${txt(60, top + 274, 'WRECK & RUIN', 'lbls')}
${txt(1012, top + 274, 'SHINE & SPLENDOR', 'lbls', 'end')}
${box(SX, top + 50, SW, 172, 'sk fp')}
${txt(SX + 14, top + 68, `DATA → VISUAL CHANNEL — STUDY ${s.n}`, 'lbls')}
<line x1="${SX}" y1="${top + 76}" x2="${SX + SW}" y2="${top + 76}" class="skf"/>
${chans}
${lines(SX + 14, top + 240, wrap(s.cost, 74), 'lblf', 'start', 12)}
</g>`;
}

/** Soft-wrap a prose line onto the schedule column's width. */
function wrap(text, max) {
  const out = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line.length + word.length + 1 > max) { out.push(line); line = word; } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) out.push(line);
  return out;
}

// ---- the verdict band --------------------------------------------------------
const VERDICT = [
  ['1st', 'BUILD THE WORKING PLANT FIRST', 'Lowest path budget and ZERO new census machinery — age, churn, annex ratio and gate state are already computed for sheets 3, 7 and 8. It composes with the road grammar the city already has, and its channels are independent, so the wreck-to-splendor gauge can coexist with “old but healthy”, which this repo genuinely contains.'],
  ['2nd', 'LAYER THE VINES ON TOP', 'The purest rendering of wreck-and-ruin vs shine-and-splendor, and the most atmospheric. The vines composite cleanly over the plant sprite — HZD is literally overgrowth ON machines, so the hybrid is canon rather than a compromise.'],
  ['3rd', 'PARK THE LEDGER FOR A CLOSE-UP', 'The most informative and the only one needing a per-FILE census. Park it until a sheet wants file-level stories: it would make a superb single-district close-up plate rather than a whole-city treatment.'],
];
const VY = 1010;
const verdictBand = `<g>
${box(60, VY, 960, 172, 'sk fp')}
${txt(76, VY + 20, 'RECOMMENDATION — BUILD THE WORKING PLANT FIRST, THEN LAYER THE VINES, THEN PARK THE LEDGER', 'lbls')}
<line x1="60" y1="${VY + 28}" x2="1020" y2="${VY + 28}" class="skf"/>
${VERDICT.map(([rank, head, why], i) => {
  const y = VY + 46 + i * 46;
  return [
    txt(76, y, rank, 'lbla'),
    txt(112, y, head, 'lblb'),
    lines(112, y + 13, wrap(why, 168), 'lblf', 'start', 12),
  ].join('\n');
}).join('\n')}
${box(SX, VY, SW, 172, 'skr fnone', 0)}
${txt(SX + 14, VY + 20, 'DESIGN GUARD — RUST RED VS GATE RED', 'lblr')}
<line x1="${SX}" y1="${VY + 28}" x2="${SX + SW}" y2="${VY + 28}" class="skf"/>
${lines(SX + 14, VY + 46, wrap('The rust overlay must never collude with the gate-severity hatch sheet 7 already spends hue on. Rust rides at partial opacity on the FLANKS ONLY and its cracks are jagged; the gate hatch is uniform and includes the CAP. A reviewer must be able to say “rusting, but no gate” at a glance — and the converse, a red-gated pristine building, must stay legible too.', 72), 'lblf', 'start', 12)}
${txt(SX + 14, VY + 148, 'THREE RULES ALL THREE STUDIES OBEY', 'lbls')}
${txt(SX + 14, VY + 162, 'massing never lies · house materials only · severity stays where sheet 7 put it', 'lblf')}
</g>`;

// ---- the reference strip -----------------------------------------------------
// THE SET'S ONE RASTER BAND. Six thumbnails at reference size, three pairs, in
// the studies' own order — HZD, then SC2K, then Factorio. Each sits on a paper
// mat inside a muted hairline frame: the frame is drawn in house tokens and
// themes with the plate, the photograph inside it is left exactly as it was
// published — never recoloured, never filtered, never tinted to the palette.
const RY = 1218;
const TH_W = 214, TH_H = 134;   // drawn size; the files are 360 px wide
const GX = [60, 564, 1068];     // group origins — 444 wide, 60 of air between
const GW = TH_W * 2 + 16;

function refCard(x, y, r) {
  const capY = y + TH_H + 16;
  const card = [
    box(x - 5, y - 5, TH_W + 10, TH_H + 10, 'skf fp'),
    `<image href="${dataUri(r.file)}" x="${x}" y="${y}" width="${TH_W}" height="${TH_H}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${r.alt}"/>`,
    box(x, y, TH_W, TH_H, 'sks'),
  ].join('\n');
  return [
    `<a href="${r.href}" target="_blank" rel="noreferrer" aria-label="${r.alt}">${card}</a>`,
    lines(x, capY, wrap(r.teach, 38), 'lblf', 'start', 11),
    txt(x, capY + 47, r.credit, 'lbls'),
  ].join('\n');
}

const refStrip = `<g>
${box(60, RY, 640, 40, 'skf fnone')}
${txt(76, RY + 17, 'REFERENCE STRIP — WHAT THE STUDIES WERE ARGUED FROM', 'lbls')}
${txt(76, RY + 31, 'six thumbnails at reference size, fair use for commentary · full size at the linked source · the only rasters in the set', 'lblf')}
${txt(1520, RY + 17, 'THE ATLAS DRAWS NO IMAGES — EXCEPT HERE, ON THE ONE PLATE WHOSE SUBJECT IS THE RESEARCH', 'lbls', 'end')}
${txt(1520, RY + 31, 'frames and mats are house tokens and theme with the plate; the photographs are never recoloured, filtered or tinted', 'lblf', 'end')}
${GX.map((gx, g) => {
  const pair = REFS.filter((r) => r.study === g + 1);
  return [
    txt(gx, RY + 64, pair[0].group, 'lbls'),
    `<line x1="${gx}" y1="${RY + 70}" x2="${gx + GW}" y2="${RY + 70}" class="skf"/>`,
    pair.map((r, i) => refCard(gx + i * (TH_W + 16), RY + 84, r)).join('\n'),
  ].join('\n');
}).join('\n')}
</g>`;

const H_TOTAL = 1530;

const svg = `<svg viewBox="0 0 1560 ${H_TOTAL}" role="group" aria-label="Appendix plate of sprite studies: 3 rows of 5 isometric blocks showing one 16-file, 1,900-sloc demo workspace member from wreck to splendor under 3 competing sprite treatments. Row 1, the reclaimed machine (Horizon Zero Dawn-leaning), shows a breached parapet, rubble, and green vines on the left, thinning rightward to a crisp block with a ground halo, an accent roof-edge trace, and a survey flag. Row 2, the ledger roof (SimCity 2000-leaning), draws a 4×4 roof grid of one tile per authored file, darkened and collapsed on the left with a boarded door, clearing tile by tile rightward, with an accent construction crane on block 4 and air-conditioner cubes, a water tower, and an antenna on block 5. Row 3, the working plant (Factorio-leaning), covers the left machine in red rust hatch and cracks, with dashed dripping outlet pipes, a stopped conveyor belt, and a floating red alert triangle; rightward the rust thins, the pipes reconnect, green module lamps light one by one, and a steam plume grows from the roof vent. Beside each row a table maps each visual channel to its git metric, and a cost note prices the treatment per building and per city sheet. A recommendation panel at the foot ranks the 3 treatments—build the working plant first, layer the vines second, and park the ledger roof for a close-up plate—beside a design guard separating rust red from gate red. Across the bottom, a reference strip frames 6 fair-use source photographs in 3 pairs: a Horizon Zero Dawn landscape and an overgrown Angkor temple doorway; a SimCity 2000 cityscape and a SimCity Urban Renewal Kit tile palette; and 2 Factorio Friday Facts screenshots showing machine remnants and redrawn turrets, each with a one-sentence lesson and source credit.">
${defs(P)}

${txt(1520, 34, 'ONE DEMO MEMBER — 16 files · 1,900 sloc — drawn fifteen times · footprint 1.6·√sloc ≈ 70, height 3 px/file = 48, the house rules', 'lbls', 'end')}
${txt(1520, 48, 'HORIZON ZERO DAWN × SIMCITY 2000 × FACTORIO · the gauge is WRECK & RUIN ↔ SHINE & SPLENDOR, driven by git age × churn', 'lblf', 'end')}
${txt(1520, 62, 'NO CENSUS PLATE — this appendix measures nothing; it argues a drawing convention · SEE ALSO sheets 7, 7B and 13', 'lblf', 'end')}

${STUDIES.map((s, i) => band(s, i)).join('\n')}
${verdictBand}
${refStrip}
</svg>`;

export const sheetA1 = {
  num: 'A1', id: 'sprites', rev: 'B',
  // Appendix chrome: no altitude, no "OF n" — this plate is not in the ascent.
  head: 'APPENDIX A1 · META',
  // The one flag the shared chrome reads: no "OF n", and the title block's
  // SHEET field becomes APPENDIX.
  appendix: true,
  title: 'THE SPRITE STUDY',
  sub: 'APPENDIX · META — building-sprite design research · 3 concepts on one 16-file, 1,900-sloc demo member, 5 states each · 6 credited fair-use reference thumbnails at the foot, the set\'s only rasters',
  scale: 'THE ATLAS ITSELF',
  form: 'SPRITE STUDIES',
  svg,
  caption: 'The working plant wins among 3 competing building-sprite treatments—overgrown machine, roof-tile ledger, and industrial plant—tested across 5 states on one 16-file, 1,900-sloc demo member. Its 4 independent channels can show old, healthy code at the lowest path budget and with no new census probes; sheet 7B applies it across the measured city, and sheet 13 draws the underlying age-and-churn gauge flat.',
  notes: `
<p><strong>Why this plate is an appendix.</strong> The numbered sheets ascend by <em>altitude</em>—how far back the camera stands from <code>lit-ui-router</code>—and each cites a census plate. This plate documents the atlas's own drawing convention rather than the codebase, carrying no <code>www/atlas.lit-ui-router.dev/data/*.json</code> import and no measured census figure. Filing it as A1 keeps the ${TOTAL_WORDS} numbered altitudes focused on the repository, with an appendix behind them covering the atlas itself (this sprite study, appendix A2, and the self-measurement plates). Its letter-prefixed id keeps ascent-order walkers from mixing it into the numbered sequence.</p>
<p><strong>Testing a sprite vocabulary for maintenance health.</strong> The atlas masses workspace members as measured cities: footprint 1.6·√sloc, height 3 px per authored file, and gate severity in color. That geometry reports size and active failures, not maintenance health. These studies test whether a shared building-sprite vocabulary can carry health on building-shaped sheets—the measured city of sheet 7, the delivered city of sheet 8, and the bundled city of sheet 10—drawing on 3 references: Horizon Zero Dawn's overgrown megastructures, SimCity 2000's dimetric state-tiles, and Factorio's broadcast-everything industrial sprites. For weathering, the gauge runs along a single axis, wreck and ruin ↔ shine and splendor, driven by git age × churn—the pair of measurements sheet 13 renders.</p>
<p><strong>Three rules every study obeys.</strong> (1) <em>Massing never lies</em>: decay and splendor sit as overlays on the honest block without changing its dimensions, so a ruin matches its code mass. (2) <em>House materials only</em>: palette tokens, 45° hatches, the standard isometric projection, and hand-authored inline SVG with no filters or runtime fetches. The 6 reference thumbnails at the foot are the sole exception—source material rather than sprite art, inlined as data URIs at build time. (3) <em>Severity stays where sheet 7 put it</em>: gate tier owns hue on cap and flank, so weathering uses separate channels (vegetation, tile condition, and rust hatch) and both a red-gated pristine building and a non-gating ruin stay legible. The demo member uses these rules directly: 1,900 sloc yields a 70-unit footprint and 16 files yield 48 px of height, so all 15 blocks fit the measured city's scale without adjustment.</p>
<p><strong>What each study teaches.</strong> Study 1 gives the clearest visual reading of age: unmaintained code keeps its mass and accumulates cover. Study 2 ties decoration directly to the census—1 roof tile per authored file, matching the 3 px/file height—and follows SimCity's split between construction and abandonment by placing RENOVATING at the healthy end. Study 3 fits the repository best because rust, steam, lamps, and alerts are 4 independent channels, letting a block read as <em>old and running</em>—the real state of stable code, which a single wreck-to-splendor axis collapses.</p>
<p><strong>The working plant ships first, and the ledger roof stays parked.</strong> The plate ranks the treatments in order: build the working plant first, layer vines second, and park the ledger roof for a close-up. Sheet 7B implements the working plant across the measured city—every pipe, plume, lamp, and alarm on it comes from study 3's channel table—and sheet 13 draws the age-and-churn gauge flat so dates remain readable at city scale. The ledger roof stays parked because tile-by-tile reading requires a close-up rather than a whole-city view.</p>
<p><strong>The reference strip shows the source works.</strong> Six reference photographs ground the 3 studies—Horizon Zero Dawn, Angkor's Ta Prohm, SimCity 2000, SCURK, and 2 Factorio Friday Facts posts—grouped at the foot of the plate as fair-use thumbnails. They are the set's only rasters: an argument about drawing conventions taken from other works requires showing those works. Each thumbnail is cropped to reference size, credited on the plate, linked to its full-size source, and inlined as a data URI at build time so bare plates and app fragments remain self-contained with no runtime network requests. The mat and hairline frame use house tokens that follow the active theme while the photograph stays unmodified—never recolored, filtered, or tinted toward the palette. Each reference contributes a specific rule: Guerrilla's GDC talk <em>Between Tech and Art: The Vegetation of Horizon Zero Dawn</em> treats vegetation as a parameterized layer over hard geometry (2 numbers per member); Jonathan Benainous's and Miguel Martinez's HZD environment work keeps masonry silhouettes intact under edge-riding overgrowth, breached parapets, and base debris; SimCity 2000 separates construction from darkened abandonment while SCURK enforces fixed tile size and palette for whole-city re-skinning; and Factorio's Friday Facts <a href="https://factorio.com/blog/post/fff-355">#355</a>, <a href="https://factorio.com/blog/post/fff-269">#269</a>, <a href="https://factorio.com/blog/post/fff-228">#228</a>, and <a href="https://factorio.com/blog/post/fff-348">#348</a> establish designed remnants, strict tile-edge belt connections, silhouette-first readability, and cross-scale alert triangles.</p>
<p><strong>Vines use a fixed seed so builds stay deterministic.</strong> Study 1's vines are the set's only stochastic marks, driven by a fixed linear-congruential seed per state so builds emit byte-identical SVG. Nothing here animates or rotates, and all 15 blocks share one projection helper with <code>generator/helpers.mjs</code>'s <code>iso()</code>.</p>`,
  key: [
    keyRow('<polygon points="6,9 16,3 26,9 16,15" class="sk fp"/><polygon points="6,9 16,15 16,18 6,12" class="sk fp2"/><polygon points="26,9 16,15 16,18 26,12" class="sk fp2"/>', 'the honest block — massing never lies'),
    keyRow('<path d="M10,16 L12,11 L9,7 L11,3" class="skg"/><circle cx="9" cy="7" r="1.6" class="fg"/><circle cx="12" cy="11" r="1.6" class="fg"/>', 'STUDY 1 — vine · months since last commit'),
    keyRow('<polygon points="6,9 16,3 26,9 16,15" class="skf fp"/><line x1="11" y1="6" x2="21" y2="12" class="skf"/><line x1="21" y1="6" x2="11" y2="12" class="skf"/>', 'STUDY 2 — roof ledger · 1 tile per file'),
    keyRow(`<rect x="6" y="4" width="30" height="11" fill="url(#${P}-hr)"/><rect x="6" y="4" width="30" height="11" class="sk fnone"/>`, 'STUDY 3 — rust hatch · age without maintenance'),
    keyRow('<ellipse cx="14" cy="12" rx="5" ry="3.4" class="sks fnone"/><ellipse cx="22" cy="6" rx="7" ry="4.6" class="ska fnone"/>', 'STUDY 3 — steam plume · trailing-90-day commits'),
    keyRow('<rect x="6" y="6" width="7" height="6" class="skg fg"/><rect x="16" y="6" width="7" height="6" class="skf fp2"/><rect x="26" y="6" width="7" height="6" class="skf fp2"/>', 'STUDY 3 — module lamps · spec-annex coverage'),
    keyRow('<polygon points="16,3 26,15 6,15" class="skr fp"/>', 'STUDY 3 — alert · a gate red at HEAD'),
    keyRow('<ellipse cx="22" cy="12" rx="18" ry="4" class="fhalo"/><line x1="4" y1="12" x2="40" y2="12" class="ska"/>', 'live trace + halo · shipped in the last 90 days'),
    keyRow('<line x1="4" y1="9" x2="40" y2="9" class="sks"/><polygon points="40,9 33,6 33,12" class="fis"/>', 'the gauge — wreck and ruin → shine and splendor'),
    keyRow('<rect x="5" y="2" width="38" height="14" class="skf fp"/><rect x="9" y="4" width="30" height="10" fill="var(--ink-faint)"/><rect x="9" y="4" width="30" height="10" class="sks"/>', 'reference thumbnail — the set\'s only raster, credited'),
  ].join('\n'),
};
