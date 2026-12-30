import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { txt, lines, keyRow, npmUrl, link, schedule, dayOf } from './helpers.mjs';
import { BRICK_ROWS } from './sheet2.mjs';

const P = 's4';

// ---- two plates, two provenances ------------------------------------------------
// census-npm.json supplies the REGISTRY pair for every drawn package — latest
// version and the date it was published (npm view).  Every drawn name must be in
// it; a miss throws.  @uirouter/vue is the one exception: never published, drawn
// here as an absence.
// census-bricks.json supplies files/sloc for @uirouter/core and this repo's own
// packages (scc `Code`, measured at the plate's ref/sha).
// The upstream adapters' and instruments' files/sloc have NO plate: they are
// clone counts taken from the ui-router org repos on 2026-08-16, kept verbatim.
const NPM = JSON.parse(readFileSync(new URL('../data/census-npm.json', import.meta.url), 'utf8'));
const BRICKS = JSON.parse(readFileSync(new URL('../data/census-bricks.json', import.meta.url), 'utf8'));
const npmRow = (name) => {
  const r = NPM.rows.find((x) => x.name === name);
  if (!r) throw new Error(`census-npm.json: no row named ${name}`);
  return r;
};
// A prerelease sorts below the release it precedes; everything else is numeric.
const vkey = (v) => { const [core, pre] = v.split('-'); return [...core.split('.').map(Number), pre ? 0 : 1]; };
const ahead = (a, b) => { const x = vkey(a), y = vkey(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
// census-npm.json's `version` is the `latest` tag; a package still cutting
// release candidates has its newest work under `rc`, and that is what is quoted.
const RC_QUOTED = [];
const npmVersion = (r) => {
  if (!(r.tags?.rc && ahead(r.tags.rc, r.version))) return r.version;
  RC_QUOTED.push(r.name);
  return `${r.tags.rc} · rc`;
};
// a drawn package's registry page; the name is checked against the plate first
const npmLink = (name, text = `<code>${name}</code>`) => `<a href="${npmUrl(npmRow(name).name)}">${text}</a>`;
const HOME = 'https://github.com/simshanith/lit-ui-router';
const ORG = 'https://github.com/ui-router';
const brickRow = (name) => {
  const r = BRICKS.rows.find((x) => x.name === name);
  if (!r) throw new Error(`census-bricks.json: no row named ${name}`);
  return r;
};
// census-couplings.json supplies this repo's own peer ranges (text read of the
// archive's package.json files, catalogs resolved).
const COUPLINGS = JSON.parse(readFileSync(new URL('../data/census-couplings.json', import.meta.url), 'utf8'));
const peerRange = (from, to) => {
  const r = COUPLINGS.rows.find((x) => x.from === from && x.to === to && x.kind === 'peer');
  if (!r) throw new Error(`census-couplings.json: no peer row ${from} → ${to}`);
  return r.range;
};
// this repo's router limbs: the flagship and the bay, each column top to bottom
const BAY_COLS = [
  ['ui-router-server', 'lit-ui-router-ssr'],
  ['ui-router-navigation-location-plugin', 'ui-router-mobx', 'lit-ui-router-mobx', 'ui-router-registry', 'ui-router-otel'],
  ['ui-router-effect', 'lit-ui-router-effect', 'ui-router-signals', 'lit-ui-router-signals'],
];
const COMP_NAMES = BAY_COLS.flat();
const WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen'];
const word = (n) => { if (!WORD[n]) throw new Error(`sheet 4: no number word for ${n} — extend WORD`); return WORD[n]; };
const listOf = (xs) => (xs.length > 2 ? `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}` : xs.join(' and '));
const CORE_GATE = (() => {
  const ranges = new Set(['lit-ui-router', ...COMP_NAMES].map((p) => peerRange(p, '@uirouter/core')));
  if (ranges.size !== 1) throw new Error(`sheet 4: the companions no longer share one core gate — ${[...ranges].join(', ')}`);
  return [...ranges][0];
})();
const REGISTRY = `npm registry read ${dayOf(NPM.generatedAtTime)}`;
const COUNTED = `counted at ${BRICKS.ref} @ ${BRICKS.sha} (${dayOf(BRICKS.generatedAtTime)})`;
const CLONED = 'clone counts 2026-08-16';

// [name, version, lastPublish, files, sloc, gateRange, gateKind, status, href]
// clone(): files/sloc hand-carried from the 2026-08-16 clones; brick(): from the plate.
const clone = (name, files, sloc, range, kind, status, disp = name) => {
  const r = npmRow(name);
  return [disp, npmVersion(r), dayOf(r.published), files, sloc, range, kind, status, npmUrl(r.name)];
};
const brick = (name, range, kind, status, disp = name) => {
  const b = brickRow(name);
  return clone(name, b.files, b.sloc, range, kind, status, disp);
};

const CORE = brick('@uirouter/core', '—', 'spine', 'active');

const ADAPTERS = [
  clone('@uirouter/angularjs', 18, 1512, '^6.1.2', 'peer', 'wave'),
  clone('@uirouter/angular', 18, 1023, '^6.1.2', 'peer', 'active'),
  clone('@uirouter/react', 22, 650, '6.1.2', 'dep', 'wave'),
  brick('lit-ui-router', CORE_GATE, 'peer', 'this'),
];
const INSTRUMENTS = [
  clone('@uirouter/visualizer', 34, 2018, '>=5.0.0', 'peer', 'dormant'),
  clone('@uirouter/rx', 4, 72, '>=6.0.1', 'peer', 'dormant'),
  clone('@uirouter/sticky-states', 2, 233, '>=5.0.1', 'peer', 'dormant'),
  clone('@uirouter/dsr', 4, 266, '>=5.0.0', 'peer', 'dormant'),
];
const DISP = { 'ui-router-navigation-location-plugin': '…-nav-location-plugin' };
const COMPANIONS = COMP_NAMES.map((n) => brick(n, CORE_GATE, 'peer', 'this', DISP[n] ?? n));
// this repo's devtools hangs in a lot of its own below the spine, outside the bay
const LOT_NAME = 'ui-router-devtools';
const DEVTOOLS = brick(LOT_NAME, peerRange(LOT_NAME, '@uirouter/core'), 'peer', 'this');
// this repo's free part peers nothing, so it stands in a lot of its own with no stem to the spine
const FREE_NAME = 'ui-router-runtime';
if (COUPLINGS.rows.some((r) => r.kind === 'peer' && r.from === FREE_NAME)) throw new Error(`sheet 4: ${FREE_NAME} stands in a lot with no stem, and the plate gives it a peer`);
const FREE = brick(FREE_NAME, '—', 'none', 'this');
// who peers it: the flagship first, then the registry, both optionally at one range
const FREE_PEER = COUPLINGS.rows.filter((r) => r.kind === 'peer' && r.to === FREE_NAME);
if (FREE_PEER.map((r) => r.from).join() !== 'lit-ui-router,ui-router-registry' || FREE_PEER.some((r) => !r.optional || r.range !== FREE_PEER[0].range)) throw new Error(`sheet 4: the notes say lit-ui-router and the registry peer ${FREE_NAME}, optionally, at one range, and the plate says [${FREE_PEER.map((r) => `${r.from}${r.optional ? '' : ' (required)'}`)}]`);
// every published package but the lint plugin is a limb on this sheet; a newcomer throws until it has a bay row
{
  const limbs = COUPLINGS.nodes.filter((n) => n.kind === 'published' && n.key !== 'eslint-plugin-lit-ui-router' && n.key !== 'lit-ui-router' && n.key !== LOT_NAME && n.key !== FREE_NAME).map((n) => n.key).sort();
  if (limbs.join() !== [...COMP_NAMES].sort().join()) throw new Error(`sheet 4: the bay holds [${COMP_NAMES}] but the plate publishes [${limbs}]`);
}
// the companions that declare on the flagship as well as the spine, read off the plate
const LIT_PEERS = new Map(COMP_NAMES.filter((p) => COUPLINGS.rows.some((r) => r.kind === 'peer' && r.from === p && r.to === 'lit-ui-router'))
  .map((p) => [p, peerRange(p, 'lit-ui-router')]));
// the companions whose required peers include a second companion, and that companion
const BRIDGES = COMP_NAMES.flatMap((p) => COUPLINGS.rows.filter((r) => r.kind === 'peer' && !r.optional && r.from === p && COMP_NAMES.includes(r.to)).map((r) => [p, r.to, r.range]));
// the optional companion peers: no bridge, since an install may skip them; the notes tell them as the registry's
const OPT_BRIDGES = COMP_NAMES.flatMap((p) => COUPLINGS.rows.filter((r) => r.kind === 'peer' && r.optional && r.from === p && COMP_NAMES.includes(r.to)).map((r) => [p, r.to, r.range]));
if (OPT_BRIDGES.map(([a, b]) => `${a}>${b}`).sort().join() !== 'ui-router-registry>ui-router-effect,ui-router-registry>ui-router-mobx,ui-router-registry>ui-router-signals')
  throw new Error(`sheet 4: the notes tell the registry's optional peers on the three renderer-free packages, and the plate peers optionally [${OPT_BRIDGES.map(([a, b]) => `${a} → ${b}`)}]`);
if (BRIDGES.map(([a, b]) => `${a}>${b}`).join() !== 'lit-ui-router-ssr>ui-router-server,lit-ui-router-mobx>ui-router-mobx,lit-ui-router-effect>ui-router-effect,lit-ui-router-signals>ui-router-signals')
  throw new Error(`sheet 4: the bay draws ssr under the server and each Lit binding under its renderer-free package, but the plate peers [${BRIDGES.map(([a, b]) => `${a} → ${b}`)}]`);
const SSR_SERVER_GATE = peerRange('lit-ui-router-ssr', 'ui-router-server');
// what each Lit binding takes from the renderer-free package it bridges to
const BINDS = { 'ui-router-mobx': 'the renderer-free observable store', 'ui-router-effect': 'the renderer-free route ref and hooks', 'ui-router-signals': 'the renderer-free signals' };
const BOUND = BRIDGES.filter(([a]) => a !== 'lit-ui-router-ssr');
if (!BOUND.every(([a, b]) => BINDS[b] && LIT_PEERS.has(a))) throw new Error(`sheet 4: the notes read every bridge but ssr's as a Lit binding over a renderer-free package, and the plate bridges [${BOUND.map(([a, b]) => `${a} → ${b}`)}]`);
const short = (n) => n.replace(/^lit-ui-router-/, '');
// sheet 2's bricks, so the notes can say which companions it draws
const ON_SHEET2 = new Set(BRICK_ROWS.map((b) => b.name));
const OFF_SHEET2 = COMP_NAMES.filter((n) => !ON_SHEET2.has(n));
// the one published member that is not a router limb — scheduled, not massed
const LINT = npmRow('eslint-plugin-lit-ui-router');

// ---- scale rule ---------------------------------------------------------------
const KW = 2.7;   // block width  = 2.7 · √sloc  (px)
const KH = 2.2;   // block height = 2.2 px per authored file
const W = (sloc) => KW * Math.sqrt(sloc);
const H = (files) => Math.max(3, KH * files);
const fmt = (v) => v.toLocaleString('en-US');
// which rows quote an rc is read off the registry plate, never typed
const RC_NOTE = RC_QUOTED.length
  ? `${listOf(RC_QUOTED.map((n) => `<code>${n}</code>`))} ${RC_QUOTED.length === 1 ? 'ships its' : 'ship their'} newest work under npm's <code>rc</code> tag rather than <code>latest</code>${RC_QUOTED.length === 1 ? ', the one package on this sheet that does' : ''}; wherever the <code>rc</code> leads, this sheet quotes it, marked as such.`
  : 'Every version on this sheet is the one npm serves under <code>latest</code>.';

// ---- datum ---------------------------------------------------------------------
const RAIL_Y = 300, RAIL_H = 14;      // the spine rail (a datum, not to scale)
const RAIL_T = RAIL_Y - RAIL_H / 2, RAIL_B = RAIL_Y + RAIL_H / 2;
const BASE_UP = 230;                   // adapter blocks stand on this line
const BASE_DN = 370;                   // instrument blocks hang from this line

// A stem routed on the sheet's grid: straight down/up the column, trimmed at both
// ends so the head floats free of the rail and the tail free of the block.
const stem = (cx, from, to, cls, dash = '', mk = 'ai') =>
  `<path d="M${cx},${from} V${to}" class="${cls}" ${dash ? `stroke-dasharray="${dash}"` : ''} marker-end="url(#${P}-${mk})"/>`;

// A gate: the @uirouter/core range a limb admits, drawn as a checkpoint tablet on
// its stem. Accent hatch = a range; red hatch = an exact pin shipped as a dependency.
function gate(cx, cy, range, kind, textDx = 18) {
  const hard = kind === 'dep';
  const hatch = hard ? 'hr' : 'ha';
  const line = hard ? 'skr' : 'ska';
  const label = hard ? `dep ${range}` : range;
  return `<rect x="${cx - 14}" y="${cy - 8}" width="28" height="16" rx="2" class="fp"/>
<rect x="${cx - 14}" y="${cy - 8}" width="28" height="16" rx="2" fill="url(#${P}-${hatch})"/>
<rect x="${cx - 14}" y="${cy - 8}" width="28" height="16" rx="2" class="${line} fnone"/>
${txt(cx + textDx, cy + 3.5, label, hard ? 'lblr' : 'lbla')}
${hard ? txt(cx + textDx, cy + 15.5, 'pinned · not a peer', 'lblr') : ''}`;
}

const strokeFor = (status) => (status === 'dormant' ? 'skf' : status === 'this' ? 'ska' : 'sk');
const blockCls = (status) =>
  status === 'dormant' ? 'sks fnone' : status === 'this' ? 'ska fa' : 'sk fp2';
const nameCls = (status) => (status === 'dormant' ? 'lbls' : status === 'this' ? 'lbla' : 'lblb');

// ---- column layout -------------------------------------------------------------
// the adapters stand west of the bay: the flagship's halo ends AIR short of the tail of the bay's first arrow
const COL_X0 = 292, BAY_X = 995, PEER_TAIL = 8, HALO = 8, AIR = 10, MIN_GAP = 72;
const COL_GAP = (BAY_X - PEER_TAIL - AIR - HALO - COL_X0 - ADAPTERS.reduce((a, m) => a + W(m[4]), 0)) / (ADAPTERS.length - 1);
if (COL_GAP < MIN_GAP) throw new Error(`sheet 4: the adapters stand ${COL_GAP.toFixed(1)} px apart between x ${COL_X0} and the bay at ${BAY_X} — relay the spine`);
let cursor = COL_X0;
const cols = ADAPTERS.map((m) => {
  const w = W(m[4]);
  const c = { m, x: cursor, w, cx: cursor + w / 2 };
  cursor += w + COL_GAP;
  return c;
});
const CENTERS = cols.map((c) => c.cx);

// ---- adapters (above the rail) --------------------------------------------------
const adapterArt = cols
  .map(({ m, x, w, cx }) => {
    const [name, ver, date, files, sloc, range, kind, status, href] = m;
    const h = H(files), top = BASE_UP - h;
    const halo = status === 'this'
      ? `<rect x="${(x - HALO).toFixed(1)}" y="${(top - HALO).toFixed(1)}" width="${(w + 2 * HALO).toFixed(1)}" height="${(h + 2 * HALO).toFixed(1)}" rx="6" class="fhalo"/>`
      : '';
    return `${stem(cx.toFixed(1), BASE_UP + 8, RAIL_T - 7, strokeFor(status), status === 'dormant' ? '5 4' : '', status === 'this' ? 'aa' : 'ai')}
${gate(cx, 262, range, kind)}
${halo}
<rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" class="${blockCls(status)}"/>
${link(href, txt(cx.toFixed(1), (top - 40).toFixed(1), `${name} ${ver}`, nameCls(status), 'middle'))}
${txt(cx.toFixed(1), (top - 27).toFixed(1), `${files} files · ${fmt(sloc)} sloc`, 'lblf', 'middle')}
${txt(cx.toFixed(1), (top - 14).toFixed(1), `last publish ${date}`, 'lblf', 'middle')}`;
  })
  .join('\n');

// ---- instruments (below the rail) -----------------------------------------------
const instrumentArt = INSTRUMENTS.map((m, i) => {
  const [name, ver, date, files, sloc, range, kind, status, href] = m;
  const w = W(sloc), h = H(files), cx = CENTERS[i], x = cx - w / 2, bot = BASE_DN + h;
  return `${stem(cx.toFixed(1), BASE_DN - 8, RAIL_B + 7, 'skf', '5 4')}
${gate(cx, 338, range, kind)}
<rect x="${x.toFixed(1)}" y="${BASE_DN}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" class="${blockCls(status)}" stroke-dasharray="5 4"/>
${link(href, txt(cx.toFixed(1), (bot + 20).toFixed(1), `${name} ${ver}`, nameCls(status), 'middle'))}
${txt(cx.toFixed(1), (bot + 32).toFixed(1), `${files} files · ${fmt(sloc)} sloc`, 'lblf', 'middle')}
${txt(cx.toFixed(1), (bot + 44).toFixed(1), `quiet since ${date}`, 'lblf', 'middle')}`;
}).join('\n');

// ---- companions bay (this repo's own limbs, right of the adapters) ---------------
// the first column is as wide as its widest block with the row's margins, the second as its widest block or its longest name, and the third takes the rest; a block wider than its column throws
const BAY_R = 1553, BAY_T = 10, BAY_B = 252, BAY_CX = 1288;
// the bay deepens to its deepest column, at most BAY_DEEP_MAX px, and everything under it moves down by the same DY
const BAY_DEEP_MAX = 80;
const BAY_DEPTH = Math.max(...BAY_COLS.map((col) => col.reduce((y, n) => y + 26 + H(COMPANIONS[COMP_NAMES.indexOf(n)][3]), BAY_T + 34)));
const DY = Math.max(0, Math.ceil(BAY_DEPTH - BAY_B));
if (DY > BAY_DEEP_MAX) throw new Error(`sheet 4: the bay's deepest column needs ${DY} px under its floor at ${BAY_B}, past ${BAY_DEEP_MAX} — relay the bay`);
const BAY_FLOOR = BAY_B + DY;
const COL1_W = Math.ceil(12 + Math.max(...BAY_COLS[0].map((n) => W(COMPANIONS[COMP_NAMES.indexOf(n)][4]))) + 24) + 1;
const NAME_W = 128;
const COL2_W = Math.max(NAME_W, Math.ceil(12 + Math.max(...BAY_COLS[1].map((n) => W(COMPANIONS[COMP_NAMES.indexOf(n)][4]))) + 24) + 1);
const COL_X = [BAY_X, BAY_X + COL1_W, BAY_X + COL1_W + COL2_W];
const colW = (c) => (COL_X[c + 1] ?? BAY_R) - COL_X[c];
// Three columns; rows stack by their own DRAWN height: name, version line, then the
// mass block itself, and the next name clears it by 11 px, a row's step 26 + its block's height; the bay's top rose 14 → 10 for the registry's row. The header is one line, so rows start 34 under the bay's top.
const bayY = new Map(), bayX = new Map();
const bayRows = BAY_COLS.map((col, c) => {
  let y = BAY_T + 34;
  const x0 = COL_X[c];
  return col.map((n) => {
    const [name, ver, , files, sloc, , , , href] = COMPANIONS[COMP_NAMES.indexOf(n)];
    const w = W(sloc), h = H(files), at = y;
    bayY.set(n, at);
    bayX.set(n, x0);
    y += 26 + h;
    if (y > BAY_FLOOR) throw new Error(`sheet 4: the bay's column ${c + 1} runs past its floor at ${n} — relay the bay`);
    if (12 + w + 24 > colW(c)) throw new Error(`sheet 4: ${n}'s block is ${w.toFixed(1)} wide, past its ${colW(c)}-px bay column — relay the bay`);
    return `${link(href, txt(x0 + 12, at, name, 'lbla'))}
${txt(x0 + 12, at + 11, `${ver} · ${files}f`, 'lblf')}
<rect x="${x0 + 12}" y="${(at + 15).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" class="ska fa"/>
${LIT_PEERS.has(n) ? `<path d="M${x0 - PEER_TAIL},${(at - 3).toFixed(1)} H${x0 + 6}" class="ska" stroke-dasharray="4 3" marker-end="url(#${P}-aa)"/>` : ''}`;
  }).join('\n');
}).join('\n');

// The bridges: a companion drawing on another companion, run in its column's right
// gutter, unlettered — the key and the notes carry the ranges. The lower row peers the upper.
const bridge = BRIDGES.map(([from, to]) => {
  if (bayX.get(from) !== bayX.get(to) || bayY.get(to) > bayY.get(from)) throw new Error(`sheet 4: ${from} must stand under ${to} in one bay column`);
  const gx = bayX.get(from) + colW(COL_X.indexOf(bayX.get(from))) - 12;
  return `<path d="M${gx},${(bayY.get(to) - 8).toFixed(1)} V${(bayY.get(from) - 5).toFixed(1)}" class="ska" stroke-dasharray="4 3" marker-end="url(#${P}-aa)"/>`;
}).join('\n');

const bay = `<rect x="${BAY_X}" y="${BAY_T}" width="${BAY_R - BAY_X}" height="${BAY_FLOOR - BAY_T}" class="skf fnone" stroke-dasharray="5 4"/>
${txt(BAY_X + 12, BAY_T + 18, 'COMPANIONS — this repo', 'lbls')}
${txt(BAY_R - 12, BAY_T + 18, 'version · authored files (f)', 'lblf', 'end')}
${bayRows}
${bridge}
${stem(BAY_CX, BAY_FLOOR + 8, RAIL_T + DY - 7, 'ska', '', 'aa')}
${gate(BAY_CX, 272 + DY, CORE_GATE, 'peer')}
${txt(BAY_CX + 18, 288 + DY, `all ${word(COMPANIONS.length)}`, 'lblf')}`;

// ---- the devtools lot (this repo's instrument, below the spine east of the upstream instruments) ----
const LOT_X = 1060, LOT_R = BAY_R, LOT_T = 322, LOT_B = 486;
// the free-part lot: [x, top, right, bottom]
const FREE_LOT = [465, 470, 966, 630];
{
  const upstreamR = Math.max(...INSTRUMENTS.map((m, i) => CENTERS[i] + Math.max(W(m[4]), 7 * `${m[0]} ${m[1]}`.length) / 2));
  if (LOT_X < BAY_X || LOT_T <= Math.max(RAIL_B, BAY_B)) throw new Error(`sheet 4: the devtools lot at x ${LOT_X}, y ${LOT_T} reaches into the adapters' span west of x ${BAY_X} or the bay above y ${BAY_B}`);
  if (LOT_X <= upstreamR) throw new Error(`sheet 4: the devtools lot at x ${LOT_X} runs into the upstream instruments, which reach x ${upstreamR.toFixed(1)}`);
}
const lot = (() => {
  const [name, ver, , files, sloc, range, kind, status, href] = DEVTOOLS;
  const w = W(sloc), h = H(files), x = LOT_X + 16, cx = x + w / 2, lx = x + w + 14;
  if (lx + 150 > LOT_R || BASE_DN + h + 10 > LOT_B) throw new Error(`sheet 4: ${name}'s block (${w.toFixed(1)} × ${h.toFixed(1)}) outgrows its lot — relay the lot`);
  return `<rect x="${LOT_X}" y="${LOT_T}" width="${LOT_R - LOT_X}" height="${LOT_B - LOT_T}" class="skf fnone" stroke-dasharray="5 4"/>
${txt(LOT_R - 12, LOT_T + 18, 'INSTRUMENT — this repo, on router.plugin()', 'lbls', 'end')}
${stem(cx.toFixed(1), BASE_DN - 8, RAIL_B + 7, 'ska', '', 'aa')}
${gate(cx, 338, range, kind)}
<rect x="${x}" y="${BASE_DN}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" class="${blockCls(status)}"/>
${link(href, txt(lx, BASE_DN + 10, `${name} ${ver}`, nameCls(status)))}
${txt(lx, BASE_DN + 22, `${files} files · ${fmt(sloc)} sloc`, 'lblf')}
${txt(lx, BASE_DN + 34, 'a panel, not a limb that routes', 'lblf')}`;
})();

// ---- the free-part lot (this repo's runtime, peering no spine: no stem, no gate) ----------------
const FREE_X = FREE_LOT[0], FREE_T = FREE_LOT[1], FREE_R = FREE_LOT[2], FREE_B = FREE_LOT[3];
// the lot clears every upstream instrument's block and lettering
INSTRUMENTS.forEach((m, i) => {
  const half = Math.max(W(m[4]), 7 * `${m[0]} ${m[1]}`.length) / 2, bot = BASE_DN + H(m[3]) + 44;
  if (CENTERS[i] + half > FREE_X && CENTERS[i] - half < FREE_R && bot > FREE_T) throw new Error(`sheet 4: the free-part lot at x ${FREE_X}–${FREE_R}, y ${FREE_T} runs into ${m[0]}'s lettering`);
});
const freeLot = (() => {
  const [name, ver, , files, sloc, , , status, href] = FREE;
  const w = W(sloc), h = H(files), x = FREE_X + 16, y = FREE_T + 28, lx = x + w + 14;
  if (lx + 230 > FREE_R || y + h + 10 > FREE_B) throw new Error(`sheet 4: ${name}'s block (${w.toFixed(1)} × ${h.toFixed(1)}) outgrows its lot — relay the lot`);
  return `<rect x="${FREE_X}" y="${FREE_T}" width="${FREE_R - FREE_X}" height="${FREE_B - FREE_T}" class="skf fnone" stroke-dasharray="5 4"/>
${txt(FREE_R - 12, FREE_T + 18, 'FREE PART — this repo, on no spine', 'lbls', 'end')}
<rect x="${x}" y="${y}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" class="${blockCls(status)}"/>
${link(href, txt(lx, y + 10, `${name} ${ver}`, nameCls(status)))}
${txt(lx, y + 22, `${files} files · ${fmt(sloc)} sloc`, 'lblf')}
${txt(lx, y + 34, 'core’s object model, no dependencies:', 'lblf')}
${txt(lx, y + 46, 'no stem, no gate', 'lblf')}
${txt(lx, y + 58, `peered ${FREE_PEER[0].range} by two, both optional`, 'lblf')}`;
})();

// each Lit binding's bay column, read off the drawn bay: the bindings named by their short names, column by column
const ORDINAL = ['first', 'second', 'third'];
const BOUND_COLS = [...BOUND.reduce((m, [a]) => {
  const c = COL_X.indexOf(bayX.get(a));
  return m.set(c, [...(m.get(c) ?? []), `the ${short(a)} pair`]);
}, new Map())].sort(([x], [y]) => x - y);

// ---- totals ----------------------------------------------------------------------
const ALL = [CORE, ...ADAPTERS, ...INSTRUMENTS, ...COMPANIONS, DEVTOOLS, FREE].sort((a, b) => b[4] - a[4]);
// the notes call the visualizer the largest upstream limb and the devtools the largest on the sheet
const UPSTREAM_TOP = [...ADAPTERS, ...INSTRUMENTS].filter((r) => r[7] !== 'this').sort((a, b) => b[4] - a[4])[0];
if (UPSTREAM_TOP[0] !== '@uirouter/visualizer') throw new Error(`sheet 4: the notes call @uirouter/visualizer the largest upstream limb, but ${UPSTREAM_TOP[0]} is`);
if (ALL[0] !== DEVTOOLS) throw new Error(`sheet 4: the notes call ${LOT_NAME} the largest mass on the sheet, but ${ALL[0][0]} is`);
const TOT_F = ALL.reduce((a, r) => a + r[3], 0);
const TOT_L = ALL.reduce((a, r) => a + r[4], 0);
const CORE_SHARE = Math.round((CORE[4] / TOT_L) * 100);
const BAY_L = COMPANIONS.reduce((a, r) => a + r[4], 0);
// red gates: a limb that ships core as a dependency rather than admitting a peer range
const RED = ALL.filter((r) => r[6] === 'dep');
// the cover index's fit verdict, told from the plate's own gate schedule
export const SHEET4_VERDICT = `every limb massed by sloc × files — ${RED.length === 1 ? 'one red gate' : `${RED.length} red gates`}: ${RED.map((r) => r[0]).join(' · ')} pins core as a dependency`;

// ---- the spine ------------------------------------------------------------------
const CORE_W = W(CORE[4]), CORE_H = H(CORE[3]);
const CORE_X = 74, CORE_Y = RAIL_Y - CORE_H / 2;
const spine = `<rect x="70" y="${RAIL_T}" width="1445" height="${RAIL_H}" class="sks fp2"/>
<rect x="${CORE_X}" y="${CORE_Y.toFixed(1)}" width="${CORE_W.toFixed(1)}" height="${CORE_H.toFixed(1)}" class="sk2 fp2"/>
<rect x="${CORE_X}" y="${CORE_Y.toFixed(1)}" width="${CORE_W.toFixed(1)}" height="${CORE_H.toFixed(1)}" fill="url(#${P}-hx)" opacity="0.3"/>
${link(CORE[8], txt(CORE_X, 406, `${CORE[0]} ${CORE[1]}`, 'lblb'))}
${txt(CORE_X, 420, `${CORE[3]} files · ${fmt(CORE[4])} sloc`, 'lblf')}
${txt(CORE_X, 432, `${CORE_SHARE}% of the family’s authored mass`, 'lblf')}
${txt(CORE_X, 444, 'states · registry · transitions', 'lblf')}`;

// ---- schedule -------------------------------------------------------------------
const gateOf = ([, , , , , range, kind]) => (kind === 'spine' ? 'the spine itself' : kind === 'dep' ? `${range} (dependency)` : kind === 'none' ? 'none — peers nothing' : range);
const SCHEDULE = schedule(
  'STRUCTURE SCHEDULE — authored source per member · files · sloc · mean lines per file · core gate',
  ['#', 'package', 'version', 'files', 'sloc', 'lines / file', 'core gate'],
  ALL.map((r, i) => [i + 1, r[0], r[1], r[3], r[4], Math.round(r[4] / r[3]), gateOf(r)]),
  `TOTAL — ${ALL.length} packages · ${TOT_F} authored files · ${fmt(TOT_L)} sloc · versions and dates ${REGISTRY} · this repo + core ${COUNTED} · upstream family ${CLONED} · NOT MASSED — ${LINT.name} ${LINT.version} on npm (published ${dayOf(LINT.published)}) · ${brickRow(LINT.name).version} in the repo: the one of this repo's ${word(COUPLINGS.totals.published)} published packages that is no router package — it declares no gate on the spine.`,
);
const VUE_NOTE = ['no @uirouter/vue was ever published:', 'the vue seat has zero mass —', 'the one name absent from the registry plate'];
const VH = Math.max(540 + (VUE_NOTE.length - 1) * 12, FREE_LOT[3]) + 20 + DY;

const svg = `<svg viewBox="0 0 1563 ${VH}" role="group" aria-label="The ui-router family drawn as a radial spine massed from measured source: @uirouter/core sits astride a horizontal rail, 4 framework adapters stand above it, and 4 dormant upstream instruments hang below, each block sized with width proportional to √sloc and height proportional to authored file count. Core holds ${CORE[3]} files and ${fmt(CORE[4])} lines (${CORE_SHARE}% of the family's authored mass), while ${LOT_NAME} in its own instrument lot below the rail on the right is the largest single mass on the sheet at ${DEVTOOLS[3]} files and ${fmt(DEVTOOLS[4])} lines; @uirouter/visualizer is the largest upstream limb at 2,018 lines, and sticky-states is a 2-file sliver. Every limb's stem crosses a hatched gate tablet in the accent color naming the @uirouter/core version range it admits, and the gates disagree: floors of >=5.0.0, >=5.0.1, and >=6.0.1, carets on ^6.1.2 and ${CORE_GATE}, and one red gate on @uirouter/react, which pins core at 6.1.2 as a dependency instead of a peer. A dashed bay on the right holds this repo's ${word(COMPANIONS.length)} companion packages in ${word(BAY_COLS.length)} columns behind one shared ${CORE_GATE} gate; ${word(LIT_PEERS.size)} take a dashed arrow from lit-ui-router, and ${listOf(BRIDGES.map(([a, b]) => `${a} bridges to ${b}`))}. ${FREE_NAME} stands in a dashed lot under the upstream instruments with no stem and no gate, peering nothing and peered only by lit-ui-router, optionally. A structure schedule below lists every member with file counts, line counts, and core gates.">
${defs(P)}

<g transform="translate(0 ${DY})">
${txt(70, 96, 'ADAPTERS — one per renderer, standing on the spine', 'lbls')}
${txt(70, 130, 'THE WAVE, AND WHAT FOLLOWED', 'lbla')}
${lines(70, 146, [`${dayOf(npmRow('@uirouter/core').published)}: core, angularjs, and react`, 'patched within 26 h — then angular', `shipped ${npmRow('@uirouter/angular').version} on ${dayOf(npmRow('@uirouter/angular').published)}:`, 'upstream is consolidating ui-router', 'into one monorepo'], 'lblf', 'start', 12)}

${spine}
${adapterArt}
${instrumentArt}
${lot}
${freeLot}

${txt(70, 520, 'PLUGINS & INSTRUMENTS — hanging below the spine', 'lbls')}
${lines(70, 540, VUE_NOTE, 'lblf', 'start', 12)}
</g>
${bay}

<!-- the scale note ends 12 px short of the bay -->
${txt(BAY_X - 12, 26, 'SCALE — block width = 2.7 · √sloc · block height = 2.2 px per authored file · gates and rail not to scale', 'lbls', 'end')}
${txt(BAY_X - 12, 40, 'mass ranks by code volume, not downloads · authored src, tests and d.ts excluded', 'lblf', 'end')}

<g transform="translate(0 ${DY})">
${txt(1515, 508, 'PROVENANCE — three plates and one set of hand-carried counts', 'lbls', 'end')}
${txt(1515, 522, `every version and last-publish date on this sheet: census-npm.json · ${REGISTRY}`, 'lblf', 'end')}
${txt(1515, 534, `@uirouter/core and this repo — files and sloc: census-bricks.json · ${COUNTED}`, 'lblf', 'end')}
${txt(1515, 558, `this repo's gates: census-couplings.json · ${COUPLINGS.ref} @ ${COUPLINGS.sha}`, 'lblf', 'end')}
${txt(1515, 546, `upstream adapters and instruments — files and sloc: no plate · ${CLONED} of the ui-router org repos`, 'lblf', 'end')}
</g>
</svg>`;

export const sheet4 = {
  num: 4, id: 'family', rev: 'S',
  title: 'THE FAMILY SPINE',
  sub: `ALTITUDE 4 — 1 core, 4 living adapters, 4 dormant instruments, ${COMPANIONS.length} companions, 1 instrument lot, and 1 free-part lot · massed by authored source, gated on @uirouter/core range · versions ${REGISTRY} · mass ${COUNTED}`,
  scale: 'UI-ROUTER ECOSYSTEM',
  form: 'MASSED SPINE',
  svg,
  schedule: SCHEDULE,
  caption: `Every limb in the ui-router family connects only to @uirouter/core, so the drawing is a radial spine massed by authored source. Each stem crosses a gate naming the core range that limb admits, and the gates disagree—including one red gate where @uirouter/react pins 6.1.2 as a dependency.`,
  notes: `
<p><strong>Four data sources feed this plate and stay separated.</strong> <a href="${HOME}">This repo</a>'s own gates—the core range shared by its ${word(COMPANIONS.length + 1)} router packages and the ${word(LIT_PEERS.size)} ranges declared on <code>lit-ui-router</code>—come from <code>www/atlas.lit-ui-router.dev/data/census-couplings.json</code> (${COUPLINGS.ref} @ ${COUPLINGS.sha}); upstream limbs' gates come from their manifests. Versions and publish dates come by name from <code>www/atlas.lit-ui-router.dev/data/census-npm.json</code> (<code>npm view</code>, ${REGISTRY}), throwing on any missing drawn package. Mass has two sources: ${npmLink('@uirouter/core')} and this repo's packages come from <code>www/atlas.lit-ui-router.dev/data/census-bricks.json</code> (<code>scc</code> <code>Code</code> over authored <code>.ts</code>, <code>.tsx</code>, <code>.js</code>, and <code>.mjs</code> under each source directory, excluding <code>*.d.ts</code>, specs, and typedoc stubs; ${COUNTED}), while upstream adapters and instruments use ${CLONED} of the <a href="${ORG}"><code>ui-router</code></a> org repositories, labeled as such. Totals: ${ALL.length} packages, ${TOT_F} authored files, and ${fmt(TOT_L)} lines.</p>
<p><strong>The layout stays radial because adapters do not interact.</strong> Adjacent city blocks imply interaction, and the framework adapters have none—each rib touches only the spine. Keeping the layout radial lets block dimensions carry measured mass: width ∝ √sloc and height ∝ file count, so a 2-file, 233-line package like ${npmLink('@uirouter/sticky-states', 'sticky-states')} reads as a sliver beside core's ${CORE[3]}-file slab. Core alone accounts for ${fmt(CORE[4])} lines—${CORE_SHARE}% of the family's authored mass, exceeding all 4 adapters combined.</p>
<p><strong>The limbs disagree on which version of core they admit.</strong> Every limb declares a range on ${npmLink('@uirouter/core')}, drawn as a hatched tablet on its stem. The dormant instruments admit core 5 (<code>&gt;=5.0.0</code>, <code>&gt;=5.0.1</code>); ${npmLink('@uirouter/rx', 'rx')} admits <code>&gt;=6.0.1</code>; ${npmLink('@uirouter/angularjs', 'angularjs')} and ${npmLink('@uirouter/angular', 'angular')} declare <code>^6.1.2</code>; and this repo's ${word(COMPANIONS.length + 1)} router packages share <code>${CORE_GATE}</code>. One gate is red: ${npmLink('@uirouter/react')} pins core at <code>6.1.2</code> <em>and ships it as a direct dependency instead of a peer</em>—the sole limb that can install a duplicate state machine into a consumer's tree and that cannot advance without a react release.</p>
<p><strong>Code size does not track liveness.</strong> The largest upstream limb is the dormant ${npmLink('@uirouter/visualizer')} (34 files, 2,018 lines, last published ${dayOf(npmRow('@uirouter/visualizer').published)}), whose preact and d3 rendering stack outweighs every living adapter. This repo's adapter, ${npmLink('lit-ui-router')}, is ${ADAPTERS[3][3]} files and ${fmt(ADAPTERS[3][4])} lines at ${ADAPTERS[3][1]}, and is the only adapter with its own companion ecosystem: the bay adds ${fmt(BAY_L)} lines behind one shared gate, with ${LIT_PEERS.size} of its ${COMPANIONS.length} members peering the flagship as well as the spine—${listOf([...LIT_PEERS].map(([n, r]) => `${npmLink(n)} at ${r}`))}. Sheet 2 draws ${OFF_SHEET2.length ? `every one of them as a brick except ${listOf(OFF_SHEET2.map((n) => `<code>${n}</code>`))}, which it schedules` : `all ${word(COMPANIONS.length)} as bricks`}.</p>
<p><strong>${word(BRIDGES.length)[0].toUpperCase() + word(BRIDGES.length).slice(1)} companions peer another companion as well as the spine.</strong> ${npmLink('lit-ui-router-ssr')} declares on both ${npmLink('lit-ui-router')} (${LIT_PEERS.get('lit-ui-router-ssr')}) and ${npmLink('ui-router-server')} (${SSR_SERVER_GATE}), so it takes two arrows and stands under the server in the bay's first column, bridging the element library and the server router. Likewise, ${listOf(BOUND.map(([a, b, r]) => `${npmLink(a)} declares on the flagship (${LIT_PEERS.get(a)}) and on ${npmLink(b)} (${r}), ${BINDS[b]} it binds to a Lit host`))}, placing each Lit binding directly under its renderer-free package—${listOf(BOUND_COLS.map(([c, names]) => `${listOf(names)} in the bay's ${ORDINAL[c]} column`))}—with its bridge running up that column's right gutter. ${listOf(BOUND.map(([, b]) => `<code>${b}</code>`))} declare only on the spine, like the navigation plugin. ${npmLink('ui-router-registry')} declares on the spine and, <em>optionally</em>, on ${listOf(OPT_BRIDGES.map(([, b, r]) => `${npmLink(b)} (${r})`))}, whose route state its adapter entries type; because installs may omit optional peers, the bay draws no bridge for them. ${RC_NOTE}</p>
<p><strong>Devtools hangs in its own lot below the spine.</strong> ${npmLink(LOT_NAME)} (${DEVTOOLS[3]} files, ${fmt(DEVTOOLS[4])} lines at ${DEVTOOLS[1]}) is the largest single mass on the sheet, exceeding the spine itself. It registers via <code>router.plugin()</code> and peers the spine at ${DEVTOOLS[5]}; because it is an inspection panel rather than a routing limb, it hangs below the rail in a dashed lot east of the upstream instruments and clear of the companion bay above.</p>
<p><strong>The runtime stands in a lot with no stem.</strong> ${npmLink(FREE_NAME)} (${FREE[3]} files, ${fmt(FREE[4])} lines at ${FREE[1]}) builds <code>@uirouter/core</code>'s object model with no dependencies, so it declares no range on the spine: its dashed lot under the upstream instruments carries a block and no stem or gate. ${FREE_PEER.map((r) => npmLink(r.from)).join(' and ')} peer it at ${FREE_PEER[0].range}, optionally, for their <code>./runtime</code> entries; an install may skip that peer, so the lot draws no arrow for it. Sheet 2G draws it as ground and stands this repo's packages on it and on the spine.</p>
<p><strong>Publish dates separate active, patch-wave, and dormant packages.</strong> ${npmLink('@uirouter/angular')} stands at ${npmRow('@uirouter/angular').version} (${dayOf(npmRow('@uirouter/angular').published)}) on its own major release, drawn <em>active</em>; ${npmLink('@uirouter/angularjs', 'angularjs')} and ${npmLink('@uirouter/react', 'react')} carry only the ${dayOf(npmRow('@uirouter/core').published)} patch wave that followed core within a day, drawn <em>wave</em>. Below the rail, every upstream instrument is dormant—the newest publish is ${npmLink('@uirouter/rx', 'rx')} on ${dayOf(npmRow('@uirouter/rx').published)}, and the rest date from 2019–2020—marked with dashed outlines. <code>@uirouter/vue</code> holds an empty seat with no registry row, marking an unpublished package.</p>`,
  key: [
    keyRow('<rect x="4" y="4" width="40" height="11" class="sk fp2"/>', 'member — width ∝ √sloc, height ∝ files'),
    keyRow('<rect x="4" y="6" width="40" height="7" class="sks fnone" stroke-dasharray="5 4"/>', 'dormant — no publish since 2021 or earlier'),
    keyRow('<rect x="4" y="4" width="40" height="11" class="ska fa"/>', 'this repo'),
    keyRow('<rect x="10" y="2" width="28" height="14" rx="2" fill="url(#s4-ha)"/><rect x="10" y="2" width="28" height="14" rx="2" class="ska fnone"/>', 'gate — the @uirouter/core range admitted'),
    keyRow('<rect x="10" y="2" width="28" height="14" rx="2" fill="url(#s4-hr)"/><rect x="10" y="2" width="28" height="14" rx="2" class="skr fnone"/>', 'hard gate — core pinned exactly, as a dependency'),
    keyRow('<line x1="22" y1="2" x2="22" y2="16" class="sk"/>', 'declares on the spine (and only the spine)'),
    keyRow('<line x1="4" y1="9" x2="44" y2="9" class="ska" stroke-dasharray="4 3"/>', 'also declares on a companion, not just the spine'),
    keyRow('<line x1="24" y1="2" x2="24" y2="16" class="ska" stroke-dasharray="4 3"/>', `a bridge — ${BRIDGES.map(([a, b, r], i) => `${short(a)}${i ? '' : ' declares'} ${b} ${r}`).join(', ')}`),
  ].join('\n'),
};
