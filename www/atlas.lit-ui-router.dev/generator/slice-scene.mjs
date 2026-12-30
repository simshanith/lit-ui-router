// THE SLICES: sheet 7's city cut to one family of published packages at a time, in Google's
// <model-viewer>. A slice opens its subjects into rooms, one per file, and stands their kin and
// working tools beside them as the city's own masses.
//
// Nothing is re-derived: slice-glb.mjs writes each model from data/census-slices.json and hands back
// the layout beside it, which this module ships as a JSON island, one fragment per slice. One init
// module wires every slice; the island is the switch. The plates are app-only.
import { dayOf } from './helpers.mjs';
import { readFileSync } from 'node:fs';
import { PROJECT_MARK, articleTitle } from './chrome.mjs';
import { BRIDGE } from './bridge.mjs';
import { FOCUS_JS } from './focus.mjs';
import { CITY, PLACED } from './sheet7.mjs';
import { SURVEY, SURVEY_META } from './sheet7a.mjs';
import { DRESS_JS, FACES, HATCH, LIT, PX, RISE_SECONDS, TIERS, TINT } from './city-glb.mjs';
import { CSS as CITY_CSS } from './city-scene.mjs';
import { FOV, ISO_POLAR, fovAttrs, mvJs, orbitAt, partsMarkup } from './mv-kit.mjs';
import { BUDGET, SLICES, SLICE_PLATE, TALL, glbOf, sliceModel } from './slice-glb.mjs';
import { roundAnchor, sliceAnchor, sliceHref } from './slice-links.mjs';
import { BASE } from '../app/src/routes.ts';

export { sliceHref };

export const REV = 'C';

const REPO = 'https://github.com/simshanith/lit-ui-router';
const BASIS = `${SLICE_PLATE.ref} @ ${SLICE_PLATE.sha} (${dayOf(SLICE_PLATE.generatedAtTime)})`;
const PARTS_CORNERS = ['ne', 'se', 'sw'];
const PARTS_FOLD = [900, 480, 'sw'];
const HOME_FOV = FOV.home, PIN_FOV = HOME_FOV / 1.8, ROOM_FOV = HOME_FOV / 2.6, DOTS = 0.62;
const CORNERS = [45, 135, 225, 315];
const HOME_TARGET = 'auto 0m auto';
const ISO_RAD = (ISO_POLAR * Math.PI) / 180;

const fmt = (v) => v.toLocaleString('en-US');
const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const oxford = (xs) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}`);
const code = (s) => `<code>${s}</code>`;
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

const N_OF_DIR = new Map(PLACED.map((p) => [p[2], p[0]]));
const CITY_BY_N = new Map(CITY.map((b) => [b.n, b]));
const SURVEY_BY_N = Object.fromEntries(SURVEY.map((r) => [r.n, r]));
const SLICE_OF = new Map(SLICES.flatMap((s) => s.subjects.map((name) => [name, s.slug])));


/** Every published package, the slice that opens it and its sheet 7 number: `/package/<name>/` lands there. */
export const PACKAGE_HOMES = SLICE_PLATE.rows.filter((r) => r.kind === 'subject').map((r) => ({ name: r.name, slug: r.slice, n: N_OF_DIR.get(r.dir) }));

// the plan seen down each diagonal, as city-scene.mjs frames the city
// the masses and rooms alone: the ground's margin may run off the stage
const homeSpan = ({ members, rooms }) => {
  const points = [];
  for (const [x0, y0, z0, x1, y1, z1] of [...members.flatMap((m) => m.boxes), ...rooms.map((r) => r.box)])
    for (const x of [x0, x1]) for (const y of [Math.max(0, y0), y1]) for (const z of [z0, z1]) points.push([x, y, z]);
  let right = 0, up = 0;
  for (const az of CORNERS) {
    const t = (az * Math.PI) / 180;
    for (const [x, y, z] of points) {
      right = Math.max(right, Math.abs(x * Math.cos(t) - z * Math.sin(t)));
      up = Math.max(up, Math.abs(y * Math.sin(ISO_RAD) - (x * Math.sin(t) + z * Math.cos(t)) * Math.cos(ISO_RAD)));
    }
  }
  // a wider margin across than the city's: the names and the plates' labels hang outward
  return [+(right / 0.86).toFixed(2), +(up / 0.92).toFixed(2)];
};
const planAspect = ([right, up]) => +((right / up) / 1.16).toFixed(3);

// ---- one slice's reading: every sentence the panel prints, from the plate ----
function reading(slice) {
  const { layout, M } = sliceModel(slice.slug);
  const rowsOf = (kind) => SLICE_PLATE.rows.filter((r) => r.slice === slice.slug && r.kind === kind);
  const tools = rowsOf('tool'), kin = rowsOf('kin'), subjects = rowsOf('subject');
  const byN = new Map(layout.members.map((m) => [m.n, m]));
  const links = (n, more = '') => `<p class="hint">${roundAnchor('city', n, 'On the city')} · ${roundAnchor('plant', n, 'On the working city')}${more}</p>`;
  const describe = (row) => {
    const n = N_OF_DIR.get(row.dir), b = CITY_BY_N.get(n), m = byN.get(n);
    const head = `<div class="id"><h3><span class="n">${n}</span>${row.name}</h3>`;
    const size = `${fmt(b.sl)} src sloc in ${plural(b.sf, 'file')}${b.pf ? ` · spec annex ${fmt(b.pl)} sloc in ${plural(b.pf, 'file')}` : ''}`;
    if (row.kind === 'subject') {
      const mine = layout.rooms.filter((r) => r.n === n), hot = mine.reduce((a, r) => (r.touches > a.touches ? r : a));
      const ran = tools.filter((t) => t.by.includes(row.name)).map((t) => `${code(t.name)} (${t.runs.find(([s]) => s === row.name)[1].map(code).join(', ')})`);
      return `${head}<p class="ledger">SUBJECT · ${size}</p></div><div class="txt"><p class="note">Opened into ${plural(b.sf, 'source room')}${b.pf ? ` on its lot and ${plural(b.pf, 'spec room')} on the annex lot` : ' on its lot'}. The tallest is ${code(hot.path)} at ${plural(hot.touches, 'touch', 'touches')}.${ran.length ? ` Its tasks run ${oxford(ran)}.` : ''}</p>${links(n)}</div>`;
    }
    if (row.kind === 'kin') {
      const home = row.home ? ` · ${sliceAnchor(row.home, n, `Open in the ${row.home} slice`)}` : '';
      return `${head}<p class="ledger">KIN · ${row.hop === 1 ? 'declared by a subject' : `${row.hop} steps from a subject`} · ${size}</p></div><div class="txt"><p class="note">${oxford(row.by.map(code))} ${row.by.length === 1 ? 'builds' : 'build'} on it: ${code(row.edge)}.${row.peers ? ` Peer contract: ${row.peers.map(code).join('; ')}.` : ''}${m.capped ? ' Its height is capped at the tallest room.' : ''}</p>${links(n, home)}</div>`;
    }
    return `${head}<p class="ledger">WORKING TOOL · ${size}</p></div><div class="txt"><p class="note">${row.runs.map(([s, tasks]) => `${code(s)} runs it in ${oxford(tasks.map(code))}`).join('; ')}. Cited: ${row.cites.map((c) => code(c.replace(/ \(\d+\)$/, ''))).join(', ')}.${m.capped ? ' Its height is capped at the tallest room.' : ''}</p>${links(n)}</div>`;
  };
  return { layout, M, subjects, kin, tools, describe };
}

const island = (slice) => {
  const { layout, M, subjects, kin, tools, describe } = reading(slice);
  const byN = new Map(layout.members.map((m) => [m.n, m]));
  const rows = [...subjects, ...kin, ...tools].map((row) => {
    const n = N_OF_DIR.get(row.dir), m = byN.get(n), b = CITY_BY_N.get(n);
    return { key: String(n), n, name: row.name, kind: row.kind, tier: b.tier, h: m.h, top: m.top, cap: m.cap, centre: m.centre, boxes: m.boxes, rise: m.rise, html: describe(row) };
  });
  const names = Object.fromEntries(rows.map((r) => [r.n, r.name]));
  const dirs = Object.fromEntries(subjects.map((r) => [N_OF_DIR.get(r.dir), r.dir]));
  return {
    slug: slice.slug,
    end: layout.end,
    lift: layout.lift,
    plates: layout.labels.map((l) => ({ ...l, kind: l.id === 'tools' ? 'tool' : 'kin' })),
    home: { fov: HOME_FOV, pin: +PIN_FOV.toFixed(3), room: +ROOM_FOV.toFixed(3), dots: +(DOTS / PX).toFixed(4), corners: CORNERS, span: homeSpan(layout) },
    rows,
    rooms: layout.rooms.map((r) => ({
      key: r.key, n: r.n, f: r.frame, spec: r.spec, path: r.path, sl: r.sloc, t: r.touches, a: r.first, z: r.last, ...(r.spec ? {} : { lit: r.lit }),
      h: r.h, cap: r.cap, box: r.box, rise: r.rise,
    })),
    names,
    dirs,
    repo: `${REPO}/blob/main/`,
    survey: Object.fromEntries(rows.map((r) => [r.n, SURVEY_BY_N[r.n]])),
    M,
  };
};

// ---- the key ----
const lg = (k, text) => `<span class="lg"><i class="sw sw-${k}"></i>${text}</span>`;
function legends(slice, data) {
  const shelved = data.rows.filter((r) => r.kind !== 'subject');
  const tiers = ['halt', 'pr', 'late', 'report', 'line', 'off'].filter((t) => shelved.some((r) => r.tier === t));
  const { layout } = sliceModel(slice.slug);
  const ruler = `<span class="lg">SUBJECTS AT ${layout.mag}× THE CITY'S FOOTPRINT${shelved.length ? ' · KIN AND TOOLS AT 1×, NO TALLER THAN THE TALLEST ROOM' : ''}</span>`;
  const tier = [
    lg('room', 'room — floor ∝ sloc, height ∝ touches'), lg('annex', 'spec room — on the annex lot'),
    ...tiers.map((t) => lg(t, `${shelved.filter((r) => r.tier === t).length === 1 ? 'mass' : 'masses'} — ${TIERS[t].label}`)), ruler,
  ];
  const cats = new Set(data.rows.map((r) => data.survey[r.n].cat));
  const light = [['b1', LIT.b1.label], ['b2', LIT.b2.label], ['b3', LIT.b3.label], ['sh', LIT.sh.label], ...(cats.has('e') ? [['e2e', LIT.e2e.label]] : []), ['lamp', 'lamp = spec room']]
    .map(([k, d]) => lg(k, d));
  return { tier: tier.join('\n        '), light: [...light, ruler].join('\n        '), tiers };
}

const shelf = (slice) => {
  const by = [slice.kin.length ? `${fmt(slice.kin.length)} kin` : '', slice.tools.length ? plural(slice.tools.length, 'working tool') : ''].filter(Boolean);
  return by.length ? `, with ${by.join(' and ')} standing by` : '';
};

/** A slice's identity: emit-app.mjs files it in the manifest's `slices`, so the routed page cannot drift from the fragment. */
export const sliceMeta = (slug) => {
  const slice = SLICES.find((s) => s.slug === slug);
  if (!slice) throw new Error(`slice-scene: no slice ${slug}`);
  const { layout } = sliceModel(slug);
  const at = SLICES.indexOf(slice) + 1;
  return {
    id: `slice-${slug}`,
    slug,
    // the family's place in the plate's order: the rail's code, and the walk's
    head: `SHEET 7 · SLICE ${at}`,
    code: `S${at}`,
    rev: REV,
    title: `THE ${slug.toUpperCase()} SLICE`,
    sub: `sheet 7's city cut to one family · ${plural(slice.subjects.length, 'subject')} opened into ${plural(slice.rooms, 'room')} · ${slice.kin.length ? fmt(slice.kin.length) : 'no'} kin · ${plural(slice.tools.length, 'working tool')} · subjects at ${layout.mag}× the city's footprint ruler · 1 glTF binary · 1 clip raises it from the ground · second lane lights each room from sheet 7A's shadow plate`,
    // the index card's two lines: what the slice holds
    scale: `${plural(slice.subjects.length, 'package')} · ${plural(slice.rooms, 'room')}`.toUpperCase(),
    caption: `${oxford(slice.subjects.map(code))} opened into a room per file${shelf(slice)}.`,
    subjects: slice.subjects,
  };
};
export const SLICE_METAS = SLICES.map((s) => sliceMeta(s.slug));

const CSS = `${CITY_CSS}
/* a slice's own marks on the city's frame */
.cs-pin.kin, .cs-pin.tool { border-style: dashed; }
.cs-room { width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--accent); background: var(--paper); padding: 0; pointer-events: none; }
.cs-room[hidden] { display: none; }
.cs-name { font-family: var(--code); font-size: 11px; font-weight: 600; letter-spacing: 0.02em; color: var(--ink); white-space: nowrap; pointer-events: none; }
.cs-name, .cs-plate { display: block; width: 0; position: relative; }
.cs-name > i, .cs-plate > i { position: absolute; inset-inline-start: var(--off); translate: 0 -50%; font-style: normal; }
.cs-name.west > i, .cs-plate.west > i { inset-inline: auto var(--off); }
.cs-name { --off: 17px; }
.cs-plate { --off: 10px; }
/* the stage takes the plan's own proportion, so the home camera fills it */
@media (min-width: 861px) {
  .cs-stage.cut { block-size: clamp(420px, calc((100cqi - var(--parts-start, 0px) - var(--parts-end, 0px)) / var(--plan-aspect, 1.6)), min(80vh, 1400px)); }
}
.cs-stage.far .cs-name, .cs-stage.far .cs-dist { display: none; }
.cs-legend .sw-room { background: var(--paper); }
.cs-info .hint a + a { margin-inline-start: 0; }`;

const BODY = `${FOCUS_JS}${mvJs({ corners: PARTS_CORNERS, fold: PARTS_FOLD }, true)}  ${DRESS_JS}
  var mv = root.querySelector('#cs-viewer');
  var island = root.querySelector('#cs-slice');
  if (!mv || !island || !viewer) return undefined;
  var D = JSON.parse(island.textContent);
  var stage = root.querySelector('.cs-stage');
  var info = root.querySelector('#cs-info');
  var laneBox = root.querySelector('#cs-lane');
  var legend = root.querySelector('.cs-legend');
  var keys = { tier: root.querySelector('#cs-key-tier').innerHTML, light: root.querySelector('#cs-key-light').innerHTML };
  var corners = Array.prototype.slice.call(root.querySelectorAll('[data-az]'));
  var reset = root.querySelector('#cs-reset');
  var play = root.querySelector('#cs-play');
  var slider = root.querySelector('#cs-t');
  var roomPin = mv.querySelector('[slot="hotspot-room"]');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var ac = new AbortController();
  var on = function (el, type, fn, capture) { el.addEventListener(type, fn, { signal: ac.signal, capture: Boolean(capture) }); };
  var END = D.end, t = END, clock = 0, loaded = false, lane = 'tier', litK = null, pinK = null, pal = null, homeR = 0, homeFov = D.home.fov, raf = 0;
  var homed = false, fitAt = '', refits = 0, fitting = Promise.resolve();
  // every key the url may carry: a member's number, or its number, a dot and a room's path
  var K = {}, pins = {};
  D.rows.forEach(function (b) {
    K[b.key] = b;
    pins[b.key] = mv.querySelector('[slot="hotspot-' + b.n + '"]');
  });
  D.rooms.forEach(function (r) { r.room = true; K[r.key] = r; });
  var members = D.rows.map(function (b) { return b.key; });
  var IDLE = root.querySelector('#cs-idle').innerHTML;

  // ---- the dress: every material recomputed from the page's tokens, in linear light ----
  var TOK = { paper: '--paper', paper2: '--paper-2', ink: '--ink', soft: '--ink-soft', faint: '--ink-faint',
    line: '--line', accent: '--accent', red: '--red', redHatch: '--red-hatch', green: '--green', halo: '--halo' };
  function palette() {
    var c = { black: [0, 0, 0] };
    Object.keys(TOK).forEach(function (k) { c[k] = tokenRgb(tokColor(TOK[k])); });
    c.redHatch = c.redHatch || c.red;
    c.green = c.green || c.accent;
    c.halo = c.halo || c.accent;
    return c;
  }
  function frameName(k) { return 'frame-' + (K[k].room ? K[k].f : K[k].n); }
  function frameOf(k) {
    var id = K[k].room ? K[k].f : K[k].n;
    var r = D.M.frames.filter(function (f) { return f[0] === id; })[0];
    return r ? pal[lane === 'light' ? r[2] : r[1]] : pal.ink;
  }
  function retint() {
    pal = palette();
    var hot = litK === null ? null : frameName(litK);
    var rows = cityDress(pal, D.M, lane).map(function (row) { return row[0] === hot ? [row[0], pal.accent, 1] : row; });
    return paint(mv, rows);
  }
  function light(k, hot) {
    if (k === null || !pal) return;
    void paint(mv, [[frameName(k), hot ? pal.accent : frameOf(k), 1]]);
  }

  // ---- reading ----
  function fmt(v) { return String(v).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ','); }
  function survey(n) {
    var sv = D.survey[n];
    if (sv.cat === 'z') return 'no mass — nothing to light';
    if (sv.cat === 'n') return 'FULL SHADOW — no suite';
    if (sv.cat === 'e') return 'e2e light only — no meter reads it';
    if (sv.cat === 'u') return 'tests run — no meter attaches';
    var s = 'suite lights ' + sv.ext + '% of the source';
    if (sv.line != null) s += ' · line ' + sv.line;
    if (sv.branch != null) s += ' · branch ' + sv.branch;
    if (sv.func != null) s += ' · func ' + sv.func;
    return sv.ext ? s : s + ' — the lamp is lit, pointed elsewhere';
  }
  function describe(k) {
    var b = K[k];
    if (!b.room) return lane === 'light' ? b.html.replace(/<\\/div>$/, '<p class="lamp">' + survey(b.n) + '</p></div>') : b.html;
    var line = (b.spec ? 'SPEC ROOM' : 'ROOM') + ' · ' + fmt(b.sl) + ' sloc · ' + b.t + (b.t === 1 ? ' touch' : ' touches') + ' · first ' + b.a + ' · last ' + b.z;
    var tail = lane !== 'light' ? '' : '<p class="lamp">' + (b.spec ? 'a lamp — spec files light the source' : b.lit ? 'LIT — the suite loads this file' : 'SHADOW — the suite never loads this file') + '</p>';
    return '<div class="id"><h3><span class="n">' + b.n + '</span>' + b.path + '</h3><p class="ledger">' + line + '</p></div><div class="txt"><p class="note">A file of <code>'
      + D.names[b.n] + '</code>.</p>' + tail + '<p class="hint"><a href="' + D.repo + D.dirs[b.n] + '/' + b.path + '">The file on main</a></p></div>';
  }
  function show(k) {
    if (k === litK) return;
    if (litK !== null) light(litK, false);
    litK = k;
    if (litK !== null) light(litK, true);
    info.innerHTML = litK === null ? IDLE : describe(litK);
  }
  function known(v) { return v !== null && v !== undefined && K[String(v)] ? String(v) : null; }

  // ---- the camera ----
  function vec(p) { return p[0] + 'm ' + p[1] + 'm ' + p[2] + 'm'; }
  function settle() { if (reduce.matches) mv.jumpCameraToGoal(); }
  function frame(k) {
    if (k === null) {
      mv.cameraTarget = ${JSON.stringify(HOME_TARGET)};
      mv.fieldOfView = D.home.fov + 'deg';
    } else {
      homed = false;
      mv.cameraTarget = vec(K[k].room ? [K[k].cap[0], K[k].h / 2, K[k].cap[2]] : K[k].centre);
      mv.fieldOfView = Math.min(mv.getFieldOfView(), K[k].room ? D.home.room : D.home.pin) + 'deg';
    }
    settle();
  }
  function turnTo(az) {
    var o = mv.getCameraOrbit();
    mv.cameraOrbit = az + 'deg ${ISO_POLAR}deg ' + o.radius + 'm';
    settle();
  }
  function home() {
    var r = mv.getBoundingClientRect(), tv = Math.tan(homeFov * Math.PI / 360);
    fitAt = sizeOf();
    homeR = Math.max(D.home.span[0] / ((r.width / r.height) * tv), D.home.span[1] / tv);
    mv.cameraOrbit = ${JSON.stringify(`${CORNERS[0]}deg ${ISO_POLAR}deg `)} + homeR + 'm';
    settle();
  }
  function sizeOf() { return mv.clientWidth + 'x' + mv.clientHeight; }
  function refit(jump) {
    var k = ++refits;
    fitting = nextFrames(2).then(function () {
      if (k !== refits) return undefined;
      mv.fieldOfView = D.home.fov + 'deg';
      mv.jumpCameraToGoal();
      return nextFrames(2);
    }).then(function () {
      if (k !== refits) return;
      homeFov = mv.getFieldOfView();
      home();
      homed = true;
      if (jump) mv.jumpCameraToGoal();
    });
    return fitting;
  }
  function density() {
    var o = mv.getCameraOrbit();
    if (!o.radius) return 1;
    return (mv.getBoundingClientRect().height / 2) / (o.radius * Math.tan(mv.getFieldOfView() * Math.PI / 360));
  }
  var subjects = D.rows.filter(function (b) { return b.kind === 'subject'; });
  function onCamera() {
    stage.classList.toggle('far', density() < D.home.dots);
    var o = mv.getCameraOrbit(), az = ((o.theta * 180 / Math.PI) % 360 + 360) % 360;
    corners.forEach(function (c) {
      var d = Math.abs(az - Number(c.getAttribute('data-az')));
      c.setAttribute('aria-pressed', String(Math.min(d, 360 - d) < 0.5));
    });
    // a plate's label hangs off the corner that stands farthest to the side away from everyone off the plate, reading outward
    var cs = Math.cos(o.theta), sn = Math.sin(o.theta);
    function across(x, z) { return x * cs - z * sn; }
    D.plates.forEach(function (p) {
      var rest = D.rows.filter(function (b) { return b.kind !== p.kind; });
      var mid = rest.reduce(function (a, b) { return a + across(b.cap[0], b.cap[2]); }, 0) / rest.length;
      var west = across((p.rect[0] + p.rect[2]) / 2, (p.rect[1] + p.rect[3]) / 2) < mid, best = null;
      [[p.rect[0], p.rect[1]], [p.rect[2], p.rect[1]], [p.rect[0], p.rect[3]], [p.rect[2], p.rect[3]]].forEach(function (c, i) {
        var sx = across(c[0], c[1]) * (west ? -1 : 1);
        if (!best || sx > best.sx) best = { sx: sx, c: c, i: i };
      });
      var key = best.i + (west ? 'w' : 'e'), el = mv.querySelector('[slot="hotspot-plate-' + p.id + '"]');
      if (p.at !== key) {
        p.at = key;
        p.turned = false;
        el.classList.toggle('west', west);
        mv.updateHotspot({ name: 'hotspot-plate-' + p.id, position: best.c[0] + 'm 0.5m ' + best.c[1] + 'm' });
        // a still camera sends no second change: look again once the label has moved
        nextFrames(3).then(function () { if (mv.isConnected) onCamera(); });
        return;
      }
      // a label the stage's edge would cut reads inward instead
      var r = el.firstElementChild.getBoundingClientRect(), box = mv.getBoundingClientRect();
      if (!p.turned && r.width && (r.left < box.left + 4 || r.right > box.right - 4)) {
        p.turned = true;
        el.classList.toggle('west');
      }
    });
    // a subject's name hangs off its pin on the side away from the other subjects
    if (subjects.length > 1) {
      var centre = subjects.reduce(function (a, b) { return a + across(b.cap[0], b.cap[2]); }, 0) / subjects.length;
      var edge = mv.getBoundingClientRect();
      subjects.forEach(function (b) {
        var w = across(b.cap[0], b.cap[2]) < centre, el = mv.querySelector('[slot="hotspot-name-' + b.n + '"]');
        if (b.west !== w) {
          b.west = w;
          b.turned = false;
          el.classList.toggle('west', w);
          nextFrames(3).then(function () { if (mv.isConnected) onCamera(); });
          return;
        }
        var r = el.firstElementChild.getBoundingClientRect();
        if (!b.turned && r.width && (r.left < edge.left + 4 || r.right > edge.right - 4)) {
          b.turned = true;
          el.classList.toggle('west');
        }
      });
    }
  }

  // ---- the rise: one clock for the pose, the pins riding it, and the controls that read it ----
  function grown(at, span) { return 0.001 + 0.999 * Math.min(1, Math.max(0, (at - span[0]) / (span[1] - span[0]))); }
  function placeRoom() {
    var r = pinK !== null && K[pinK].room ? K[pinK] : null;
    roomPin.hidden = !r;
    if (r) mv.updateHotspot({ name: 'hotspot-room', position: r.cap[0] + 'm ' + (r.h * grown(t, r.rise) + 5).toFixed(3) + 'm ' + r.cap[2] + 'm' });
  }
  function pose(next) {
    t = Math.min(END, Math.max(0, next));
    if (loaded) mv.currentTime = Math.min(t, END - 1e-4);
    slider.value = String(t);
    play.textContent = t >= END ? 'GROUND' : 'RAISE';
    D.rows.forEach(function (b) {
      var at = b.cap[0] + 'm ' + (b.top * grown(t, b.rise) + D.lift).toFixed(3) + 'm ' + b.cap[2] + 'm';
      mv.updateHotspot({ name: 'hotspot-' + b.n, position: at });
      if (b.kind === 'subject') mv.updateHotspot({ name: 'hotspot-name-' + b.n, position: at });
    });
    placeRoom();
  }
  function stop() {
    if (clock) cancelAnimationFrame(clock);
    clock = 0;
  }
  function run(to) {
    stop();
    if (reduce.matches) { pose(to); return; }
    var dir = to > t ? 1 : -1, last = performance.now();
    function tick(now) {
      clock = 0;
      var next = t + dir * (now - last) / 1000;
      last = now;
      if (dir > 0 ? next >= to : next <= to) { pose(to); return; }
      pose(next);
      clock = requestAnimationFrame(tick);
    }
    clock = requestAnimationFrame(tick);
  }

  // ---- pins: one tab stop; a pinned room keeps it on the room's subject ----
  function ownerOf(k) { return k === null ? null : K[k].room ? String(K[k].n) : k; }
  function rove() {
    var at = ownerOf(pinK) || members[0];
    members.forEach(function (k) { pins[k].tabIndex = k === at ? 0 : -1; });
  }
  function pin(k) {
    if (k === pinK) return false;
    pinK = k;
    var owner = ownerOf(k);
    members.forEach(function (m) {
      pins[m].classList.toggle('on', m === owner);
      pins[m].setAttribute('aria-pressed', String(m === owner));
    });
    parts.light(k);
    rove();
    placeRoom();
    show(k);
    return true;
  }
  function tap(k) {
    var next = k === pinK ? null : k;
    if (!pin(next)) return;
    atlasFocusPush(mv, next);
  }
  function key(k) {
    var was = pinK, focused = document.activeElement && document.activeElement.classList.contains('cs-pin');
    tap(k);
    if (pinK === was) return;
    frame(pinK);
    if (focused && pinK !== null) pins[ownerOf(pinK)].focus();
  }
  // the arrows walk the members, or a pinned room's own lot
  function orderOf() {
    if (pinK === null || !K[pinK].room) return members;
    var r = K[pinK];
    return D.rooms.filter(function (q) { return q.n === r.n && q.spec === r.spec; }).map(function (q) { return q.key; });
  }

  // ---- picking: model-viewer's own hit test, against the island's boxes, a room before its lot ----
  function inside(p, q) { return p.x >= q[0] && p.x <= q[3] && p.y >= q[1] && p.y <= q[4] && p.z >= q[2] && p.z <= q[5]; }
  function pick(e) {
    var hit = mv.positionAndNormalFromPoint(e.clientX, e.clientY);
    if (!hit) return null;
    var p = hit.position, i, j;
    for (i = 0; i < D.rooms.length; i++) if (inside(p, D.rooms[i].box)) return D.rooms[i].key;
    for (i = 0; i < D.rows.length; i++) for (j = 0; j < D.rows[i].boxes.length; j++) if (inside(p, D.rows[i].boxes[j])) return D.rows[i].key;
    return null;
  }
  var down = null;
  on(mv, 'pointerdown', function (e) { down = { x: e.clientX, y: e.clientY, moved: 0 }; });
  on(mv, 'pointermove', function (e) {
    if (down && e.buttons) {
      down.moved = Math.max(down.moved, Math.hypot(e.clientX - down.x, e.clientY - down.y));
      return;
    }
    if (e.pointerType === 'touch' || !loaded || raf) return;
    if (e.target.closest && e.target.closest('.cs-pin')) return;
    var cx = e.clientX, cy = e.clientY;
    raf = requestAnimationFrame(function () {
      raf = 0;
      var k = pick({ clientX: cx, clientY: cy });
      stage.classList.toggle('over', k !== null);
      show(k !== null ? k : pinK);
    });
  });
  on(mv, 'pointerup', function (e) {
    var d = down;
    down = null;
    if (!d || d.moved >= 4 || !loaded || e.target !== mv) return;
    tap(pick(e));
  });
  on(mv, 'pointerleave', function () {
    stage.classList.remove('over');
    show(pinK);
  });
  var parts = partsPanel(root, 'cs-parts', on, key);
  members.forEach(function (k) {
    on(pins[k], 'click', function (e) {
      tap(k);
      if (e.detail === 0 && pinK !== null) frame(pinK);
    });
    on(pins[k], 'pointerenter', function () {
      cancelAnimationFrame(raf);
      raf = 0;
      show(k);
    });
  });
  pinKeys(stage, on, {
    step: function (d) { key(walk(orderOf(), pinK, d)); },
    enter: function (e) {
      if (e.target && e.target.closest && e.target.closest('.cs-pin, .cs-parts')) return false;
      key(litK !== null ? litK : pinK !== null ? pinK : members[0]);
      return true;
    },
    escape: function () { if (pinK === null) return false; key(pinK); return true; },
  });
  wheelGate(stage, on);
  corners.forEach(function (c) { on(c, 'click', function () { turnTo(Number(c.getAttribute('data-az'))); }); });
  on(reset, 'click', function () {
    frame(null);
    if (sizeOf() !== fitAt) { void refit(false); return; }
    home();
    homed = true;
  });
  on(laneBox, 'change', function () {
    lane = laneBox.checked ? 'light' : 'tier';
    mv.variantName = lane === 'light' ? 'test-light' : null;
    legend.innerHTML = keys[lane];
    info.innerHTML = litK === null ? IDLE : describe(litK);
    void retint();
  });
  on(play, 'click', function () { run(t >= END ? 0 : END); });
  on(slider, 'input', function () { stop(); pose(Number(slider.value)); });
  on(mv, 'camera-change', function (e) {
    if (e.detail && e.detail.source === 'user-interaction') homed = false;
    onCamera();
  });
  var resized = new ResizeObserver(function () {
    if (loaded && homed && sizeOf() !== fitAt) void refit(true);
  });
  resized.observe(mv);
  on(window, 'resize', onCamera);
  var themeOff = onTheme(retint, on);

  var ready = new Promise(function (resolve) {
    function boot() {
      loaded = true;
      homeFov = mv.getFieldOfView();
      home();
      homed = pinK === null;
      mv.jumpCameraToGoal();
      mv.play({ repetitions: 1 });
      mv.pause();
      play.disabled = false;
      slider.disabled = false;
      pose(t);
      onCamera();
      revealPainted(mv, retint).then(resolve);
    }
    if (mv.loaded) boot();
    else on(mv, 'load', boot);
  });
  info.innerHTML = IDLE;
  rove();
  pin(known(atlasFocusRead(focus)));
  if (pinK !== null) frame(pinK);

  // verification hook: the pose, the pin, the lane, and a clean frame for a photograph
  window.__sliceScene = {
    ready: ready,
    slug: D.slug,
    pinned: function () { return pinK; },
    hovered: function () { return litK; },
    lane: function () { return lane; },
    layers: function () { return laidN; },
    orbit: function () { return mv.getCameraOrbit().toString(); },
    fov: function () { return mv.getFieldOfView(); },
    density: density,
    target: function () { return mv.getCameraTarget().toString(); },
    panel: function () { return info.textContent; },
    pick: function (x, y) { return pick({ clientX: x, clientY: y }); },
    animations: function () { return mv.availableAnimations; },
    time: function () { return t; },
    pose: function (v) { stop(); pose(v); },
    photo: function () {
      Array.prototype.forEach.call(mv.querySelectorAll('[slot^="hotspot-"]'), function (el) { el.style.visibility = 'hidden'; });
      parts.hide();
      return nextFrames(2).then(function () { return fitting; }).then(function () { return nextFrames(3); });
    },
  };

  return {
    select: function (k) { if (pin(known(k))) frame(pinK); },
    dispose: function () {
      stop();
      refits += 1;
      resized.disconnect();
      parts.dispose();
      if (raf) cancelAnimationFrame(raf);
      themeOff();
      ac.abort();
      delete window.__sliceScene;
    },
  };
`;

/** emit-app.mjs writes this to app/src/generated/slice-init.js. */
export function sliceInitModule() {
  return `// GENERATED by www/atlas.lit-ui-router.dev/generator/slice-scene.mjs — do not edit.
// A slice of sheet 7's city: wires the fragment's <model-viewer> to its lane, corners, pins
// and rooms once the routed state has loaded the element; returns { dispose, select }.
export async function initSlice(root, viewer, focus) {
${BODY}}
`;
}

export const SLICE_INIT_DTS = `// GENERATED by www/atlas.lit-ui-router.dev/generator/emit-app.mjs — do not edit.
/** The wired model: its teardown, and the pin the url carries as \`focus\`. */
export interface SliceScene {
  dispose(): void;
  /** Pins a member by its sheet 7 number, or a room by \`<number>.<path>\`; null, or a key the slice does not draw, clears the pin. */
  select(key: string | null): void;
}
/** Wires the model inside \`root\`, opening on the \`focus\` pin. Undefined when there was nothing to wire. */
export declare function initSlice(
  root: Element,
  viewer: unknown,
  focus: string | null,
): Promise<SliceScene | undefined>;
`;

const pct = (v) => Math.round(v * 100);
const MV_VERSION = JSON.parse(readFileSync(new URL('../app/package.json', import.meta.url), 'utf8')).dependencies['@google/model-viewer'].replace(/^[^\d]*/, '');

// the slice whose subject is the bridge names its kin's door onto the same location
const bridged = (slice) => {
  if (!slice.subjects.includes(BRIDGE.name)) return '';
  if (!slice.kin.includes('ui-router-runtime')) throw new Error(`slice-scene: the bridge note names ui-router-runtime as ${slice.slug}'s kin, and the plate says [${slice.kin}]`);
  return ` At ${code(BRIDGE.door)}, ${code('ui-router-runtime')} opens the location this subject holds on core ${BRIDGE.core}; neither loads the other, and ${plural(BRIDGE.specs, 'spec file')} here ${BRIDGE.specs === 1 ? 'runs' : 'run'} on a runtime router.`;
};

// The basis notes: running prose under the stage, present state only, one note per concern.
function basisNotes(slice, data) {
  const { layout, subjects, kin, tools } = reading(slice);
  const hot = layout.rooms.reduce((a, r) => (r.touches > a.touches ? r : a));
  if (hot.touches !== layout.touches) throw new Error(`slice-scene: ${slice.slug}'s tallest room carries ${hot.touches} touches and its ruler was set at ${layout.touches}`);
  const capped = data.rows.filter((r) => r.kind !== 'subject' && layout.members.find((m) => m.n === r.n).capped).map((r) => code(r.name));
  const shadow = layout.rooms.filter((r) => !r.spec && !r.lit).length, src = layout.rooms.filter((r) => !r.spec).length;
  const bonds = SLICE_PLATE.bonds.filter((b) => b.slice === slice.slug);
  const by = (k) => bonds.filter((b) => b.by === k).length;
  if (slice.undrawn !== slice.everywhere) throw new Error(`slice-scene: ${slice.slug} leaves ${slice.undrawn} members undrawn and only ${slice.everywhere} of them stand on every published package's lane: re-word the WORKING TOOLS note`);
  const names = subjects.map((r) => code(r.name));
  return [
    ['BASIS', `The slice is a query. <code>generator/census-slices.mjs</code> reads seven of the cabinet's plates into <code>data/census-slices.json</code> (${BASIS}) and measures nothing itself. <code>generator/slice-glb.mjs</code> compiles the slice into one glTF binary (<code>${glbOf(slice.slug)}</code>) with a node per room and per mass, in sheet 7's materials. <code>@google/model-viewer</code> ${MV_VERSION} and the model load only on this page.`],
    ['SUBJECTS', `${oxford(names)} ${subjects.length === 1 ? 'is the subject' : `are the ${subjects.length} subjects`}: every published package is a subject of exactly one of the ${SLICES.length} slices, and a tool is never one.${bonds.length ? ` ${bonds.length === 1 ? 'The pair here is' : `Each of the ${bonds.length} pairs here is`} held by evidence on a plate: ${[[by('peer'), 'a peer contract'], [by('edge'), 'a declared dependency'], [by('source'), 'a shared <code>@repo</code> source']].filter(([n]) => n).map(([n, what]) => `${n} by ${what}`).join(', ')}.` : ''}`],
    ['ROOMS', `A subject's lot is its sheet 7 footprint at ${layout.mag}×, cut into its source files as a squarified plan, so the rooms of a lot sum to the lot. A room's floor is proportional to its file's sloc; its height is proportional to its touches in <code>data/census-weather.json</code>, and the tallest room stands ${pct(TALL)}% as high as the largest source lot is wide. That room is ${code(hot.path)} of ${code(data.names[hot.n])}, at ${plural(hot.touches, 'touch', 'touches')}. Spec files are cut the same way on the annex lot behind it, inside its dashed outline. Both rulers are this slice's own, so a room's size compares with the rooms beside it and with no other slice's.`],
    ['KIN', kin.length
      ? `Kin are the <code>packages/</code> members a subject builds on: each one its workspace dependencies reach, every step carried by an edge of the CI graph in <code>data/census-plate.json</code>. ${plural(kin.length, 'stands', 'stand')} on the dashed plate behind the subjects, the nearest first. A published kin is the subject of its own slice, and its panel links there.${bridged(slice)}`
      : `Kin are the <code>packages/</code> members a subject builds on through its workspace dependencies. ${names[0]} declares none, so this slice has no kin plate.`],
    ['WORKING TOOLS', `A working tool is a <code>tools/</code> member whose file a subject's own task runs, as <code>data/census-mass3b.json</code> cites it: ${oxford(tools.map((r) => code(r.name)))} here. Which task runs which tool is in each tool's panel.`],
    ...(kin.length + tools.length ? [['RULERS', `Kin and working tools keep the city's footprint at 1× and stand as their source block alone, without an annex. Their height is the city's 3 units a file at the same scale, capped at the tallest room: ${capped.length ? `${oxford(capped)} ${capped.length === 1 ? 'is' : 'are'} cut down to it` : 'none of them reaches it'}. Gate tier keeps the city's hatch and frame.`]] : []),
    ['TEST LIGHT', `The model's <code>test-light</code> variant lights each source room from <code>data/census-shadow.json</code> (${SURVEY_META.basis}): a file the package's suite loads takes the package's line-coverage tint, a file it never loads takes sheet 7A's shadow stripe, and every spec room glows as a lamp. ${shadow ? `${fmt(shadow)} of the ${fmt(src)} source rooms ${shadow === 1 ? 'stands' : 'stand'} in shadow.` : `None of the ${fmt(src)} source rooms stands in shadow.`} The plate names shadow files and carries no percentage per file.`],
    ['CAMERA', `Perspective at a ${HOME_FOV}° field of view keeps verticals nearly parallel, as on the city. Four buttons snap to the true diagonals (${CORNERS.join('°, ')}° at the 54.736° isometric polar angle). The clip <code>rise</code> (${RISE_SECONDS} s) raises the subjects room by room, then the kin and tools; the plate opens raised, and under <code>prefers-reduced-motion</code> every move lands at once.`],
  ];
}

/** One slice's plate: style, section and the JSON island, no init script. */
export function sliceMarkup(slug) {
  const slice = SLICES.find((s) => s.slug === slug);
  if (!slice) throw new Error(`slice-scene: no slice ${slug}`);
  const meta = sliceMeta(slug), data = island(slice), { layout } = sliceModel(slug);
  const key = legends(slice, data);

  const HUE = { red: '--red', accent: '--accent', halo: '--accent', soft: '--ink-soft', ink: '--ink', faint: '--ink-faint', black: '#000' };
  const STROKE = { line: '--line', soft: '--ink-soft', redHatch: '--red-hatch', accent: '--accent', ink: '--ink' };
  const swatch = (k, t) => {
    const hue = HUE[t.hue], paint = hue.startsWith('--') ? `var(${hue})` : hue;
    return `.cs-legend .sw-${k} { background: color-mix(in srgb, ${paint} ${Math.round(t.f * 100)}%, var(--paper)); }`;
  };
  const tierSwatch = (k) => {
    const f = FACES[k], h = HATCH[f.a[1]];
    const stone = f.cap[0] === 'red' ? 'var(--red)'
      : `color-mix(in srgb, var(${HUE[TIERS[k].hue]}) ${Math.round(TIERS[k].f * TINT * 100)}%, var(--${f.cap[0] === 'paper2' ? 'paper-2' : 'paper'}))`;
    const ink = `color-mix(in srgb, var(${STROKE[h.tok]}) ${Math.round(h.a * 100)}%, transparent)`;
    return `.cs-legend .sw-${k} { background: repeating-linear-gradient(${h.rake > 0 ? 135 : 45}deg, ${ink} 0 1px, transparent 1px ${h.sp}px), ${stone}; }`;
  };
  const swatchCss = [...new Set([...key.tiers, 'annex'])].map(tierSwatch)
    .concat(['b1', 'b2', 'b3', 'sh', 'e2e', 'lamp'].map((k) => swatch(k, LIT[k]))).join('\n');

  const r4 = (p) => p.map((v) => `${v}m`).join(' ');
  const KIND = { subject: 'Subject', kin: 'Kin', tool: 'Working tool' };
  const pins = data.rows.map((b) =>
    `        <button type="button" class="cs-pin${b.kind === 'subject' ? '' : ` ${b.kind}`}" slot="hotspot-${b.n}" data-position="${r4(b.cap)}" data-normal="0m 1m 0m" aria-pressed="false" tabindex="-1" aria-label="${KIND[b.kind]} ${b.n}, ${b.name}">${b.n}</button>`).join('\n');
  const LABEL = { kin: 'KIN', tools: 'WORKING TOOLS' };
  const labels = [
    ...data.rows.filter((b) => b.kind === 'subject').map((b) => `        <span class="cs-name" slot="hotspot-name-${b.n}" data-position="${r4(b.cap)}" data-normal="0m 1m 0m" aria-hidden="true"><i>${b.name}</i></span>`),
    ...layout.labels.map((l) => `        <span class="cs-dist cs-plate" slot="hotspot-plate-${l.id}" data-position="${r4([l.rect[2], 0.5, l.rect[1]])}" data-normal="0m 1m 0m" aria-hidden="true"><i>${LABEL[l.id]}</i></span>`),
  ].join('\n');

  // the panel: the members by kind, then each subject's rooms, largest first
  const chipOf = (b) => ({ n: b.n, key: b.key, name: b.name, attrs: b.kind === 'subject' ? '' : ' style="--hue:var(--ink-faint)"' });
  const roomChip = (r) => ({ key: r.key, name: r.path, href: `?focus=${encodeURIComponent(r.key)}` });
  const groups = [
    { group: 'subjects', label: 'SUBJECTS', items: data.rows.filter((b) => b.kind === 'subject').map(chipOf) },
    ...data.rows.filter((b) => b.kind === 'subject').flatMap((b) => [
      { group: `rooms-${b.n}`, label: `${b.name} · ROOMS`, items: data.rooms.filter((r) => r.n === b.n && !r.spec).map(roomChip) },
      { group: `specs-${b.n}`, label: `${b.name} · SPEC ROOMS`, items: data.rooms.filter((r) => r.n === b.n && r.spec).map(roomChip) },
    ]),
    { group: 'kin', label: 'KIN', items: data.rows.filter((b) => b.kind === 'kin').map(chipOf) },
    { group: 'tools', label: 'WORKING TOOLS', items: data.rows.filter((b) => b.kind === 'tool').map(chipOf) },
  ].filter((g) => g.items.length);

  const subjects = data.rows.filter((b) => b.kind === 'subject'), shelved = data.rows.length - subjects.length;
  const alt = `Sheet 7's census city cut to the ${slug} family in 3 dimensions: ${oxford(subjects.map((b) => b.name))} opened into ${plural(slice.rooms, 'room')}, one box per file, each room's floor proportional to its sloc and its height to its touches, source rooms on the lot in front and spec rooms on the dashed annex lot behind it.${shelved ? ` Beyond them, on ${plural(layout.labels.length, 'dashed plate')}, ${shelved === 1 ? 'stands' : 'stand'} ${oxford([...(slice.kin.length ? [plural(slice.kin.length, 'kin package')] : []), plural(slice.tools.length, 'working tool')])} as plain hatched blocks at the city's footprint, none taller than the tallest room.` : ''} A TEST LIGHT switch lights each source room the suite loads and stripes each one it never loads.`;
  const idle = `<p class="hint">Hover or tap a room to read its file: sloc, touches, and its first and last touch. A numbered pin is a member's sheet 7 number, solid on a subject and dashed on kin and tools. Tap to pin into the URL; tap again or tap the ground to clear.</p><p class="hint">The pull-request ${subjects.length === 1 ? 'lane of the subject reaches' : 'lanes of the subjects reach'} ${fmt(slice.undrawn)} more members, all through lanes every published package shares; sheet 12 draws them. ${roundAnchor('city', undefined, 'The whole city')}</p>`;

  return `<style>${CSS}
${swatchCss}</style>
<section class="sheet cs" id="${meta.id}-scene" aria-label="The ${slug} slice of sheet 7's city in 3 dimensions, its subjects opened into rooms, with a second material lane lighting each room from sheet 7A's shadow survey">
  <div class="sheet-head"><span class="proj">${PROJECT_MARK} — INTERACTIVE PLATE</span><span class="shno">${meta.head} · REV ${meta.rev}</span></div>
  <h1 class="sheet-title">${articleTitle(meta.title)}</h1>
  <p class="sheet-sub">${meta.sub}</p>
  <div class="cs-frame fillable" id="cs-frame"><button type="button" class="fill" data-fill aria-label="Enlarge this figure, or leave it"></button>
    <div class="cs-bar">
      <div class="cs-legend">
        ${key.tier}
      </div>
      <div class="cs-ctl">
        <span class="mouse">DRAG TO ORBIT · HOVER TO READ · TAP TO PIN · ← → STEP · ENTER PINS · ESC CLEARS</span><span class="touch">A FINGER ACROSS ORBITS · PINCH TO ZOOM · TAP TO PIN</span>
        <span class="grp" role="group" aria-label="Camera corner">
${CORNERS.map((az, i) => `          <button type="button" data-az="${az}" aria-pressed="${i === 0}">${az}°</button>`).join('\n')}
        </span>
        <label><input type="checkbox" id="cs-lane"> TEST LIGHT</label>
        <button type="button" id="cs-play" disabled>GROUND</button>
        <label>GROUND <input type="range" id="cs-t" min="0" max="${RISE_SECONDS}" step="0.01" value="${RISE_SECONDS}" disabled aria-label="The rise, from the ground to the raised slice"> RAISED</label>
        <button type="button" id="cs-reset">RESET</button>
      </div>
    </div>
    <div class="cs-stage cut" style="--plan-aspect: ${planAspect(data.home.span)}">
      <model-viewer id="cs-viewer" class="cs-view" src="${BASE}${glbOf(slug)}" loading="eager" reveal="manual" camera-controls disable-tap touch-action="pan-y" interaction-prompt="none" camera-orbit="${orbitAt(CORNERS[0])}" camera-target="${HOME_TARGET}" max-camera-orbit="Infinity 88deg 160%" ${fovAttrs} tone-mapping="none" exposure="1" shadow-intensity="0" animation-name="rise" alt="${alt}">
${pins}
        <span class="cs-room" slot="hotspot-room" data-position="0m 0m 0m" data-normal="0m 1m 0m" aria-hidden="true" hidden></span>
${labels}
      </model-viewer>
${partsMarkup('cs-parts', 'Members', groups, data.rows.length)}
    </div>
    <aside class="cs-info" id="cs-info" aria-live="polite"></aside>
  </div>
  <div class="cs-basis">
${basisNotes(slice, data).map(([k, v]) => `    <p><strong>${k}</strong> ${v}</p>`).join('\n')}
  </div>
  <template id="cs-key-tier">${key.tier}</template>
  <template id="cs-key-light">${key.light}</template>
  <template id="cs-idle">${idle}</template>
</section>
<script type="application/json" id="cs-slice">${json(data)}</script>`;
}

/** The set's ceilings, for the page that states them. */
export const SLICE_BUDGET = BUDGET;
