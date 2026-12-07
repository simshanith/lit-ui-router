import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { txt, box, isoBlock, isoPt, keyRow, npmUrl, schedule, leader } from './helpers.mjs';
import { assertPlots } from './iso-hidden.mjs';

const P = 's10';
const OX = 480;

// ---- census: every byte on this sheet comes from www/atlas.lit-ui-router.dev/data/census-bundle.json ----
// The plate is the checked-in snapshot census-bundle.mjs writes: the REAL vite
// production build of one consumer app, run inside a materialized + installed
// archive of the measured ref, with a generateBundle hook reading every chunk.
// rendered = post-tree-shake source bytes the bundler kept; estGz = each module
// scaled through its own chunk's minify and gzip ratios — the wire share.
// Door prices come from the same-ref probe plate, census-doors.json; the
// reconciliation against sheet 9 reads census-shipped.json.  This file holds
// placement, districts and prose only.
const PLATE = JSON.parse(readFileSync(new URL('../data/census-bundle.json', import.meta.url), 'utf8'));
const DOORS = JSON.parse(readFileSync(new URL('../data/census-doors.json', import.meta.url), 'utf8'));
const SHIPPED = JSON.parse(readFileSync(new URL('../data/census-shipped.json', import.meta.url), 'utf8'));
// the sample apps that share the demo package: every sample-app-lit-* member but the e2e harness
const FILES = JSON.parse(readFileSync(new URL('../data/census-files.json', import.meta.url), 'utf8'));
const APPS_N = FILES.members.filter((m) => /^sample-app-lit-/.test(m.name) && m.name !== 'sample-app-lit-e2e').length;
const APPS_WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'][APPS_N];

const row = (group) => {
  const r = PLATE.rows.find((x) => x.group === group);
  if (!r) throw new Error(`census-bundle.json: no row for group ${group}`);
  return r;
};
// a bundled package's registry page; the name is checked against the bundle plate first
const npmLink = (name, text = `<code>${name}</code>`) => `<a href="${npmUrl(row(name).group)}">${text}</a>`;
// the homes the notes name beyond the registry
const HOME = {
  repo: 'https://github.com/simshanith/lit-ui-router',
  vite: 'https://vite.dev/guide/build',
  hook: 'https://rollupjs.org/plugin-development/#generatebundle',
  codecov: 'https://docs.codecov.com/docs/javascript-bundle-analysis',
  cem: 'https://custom-elements-manifest.open-wc.org/',
  apiViewer: 'https://github.com/open-wc/api-viewer-element',
  lit: 'https://lit.dev',
  overrides: 'https://pnpm.io/settings#overrides',
  isEqual: 'https://lodash.com/docs/#isEqual',
  oxc: 'https://oxc.rs',
};
const tree = (path) => `${HOME.repo}/tree/main/${path}`;
const door = (name) => {
  const d = DOORS.rows.find((x) => x.pkg === 'lit-ui-router' && x.door === name);
  if (!d) throw new Error(`census-doors.json: no lit-ui-router door ${name}`);
  return d;
};
const district9 = (name) => {
  const d = SHIPPED.rows.find((x) => x.district === name);
  if (!d) throw new Error(`census-shipped.json: no district ${name}`);
  return d;
};

const T = PLATE.totals;
const BASIS = `${PLATE.app} · counted at ${PLATE.ref} @ ${PLATE.sha} (${PLATE.commitDate.slice(0, 10)})`;
const fmt = (v) => v.toLocaleString('en-US');
// sub-kilobyte rows read as bytes — the route table is 59 of them
const KB = (b) => (b < 1024 ? `${b} b` : `${(b / 1024).toFixed(1)} KB`);
const pct = (b) => `${((b / T.gz) * 100).toFixed(1)}%`;

// Reconciliation with sheet 9: that sheet's vanilla district is measured on the
// deployed files, this one on the chunks inside them — the gap is the emitted
// asset that is not a chunk, so a module census cannot see it.
const VAN = district9('app: vanilla');
const RESID = VAN.gz - T.gz;
const RESID_FILES = VAN.files - T.chunks;

// EDITORIAL: which district a plate group stands in, and which one ships
// prebundled (opaque to tree-shaking).  [plate group, district, opaque?]
const PLACED = [
  ['@uirouter/core', 'machine'],
  ['lit', 'machine'],
  ['lit-ui-router', 'machine'],
  ['router plugins', 'machine'],
  ['runtime helpers', 'machine'],
  ['ui-router-server', 'machine'],
  ['@uirouter/visualizer', 'chrome', true],
  ['marked', 'chrome'],
  ['dompurify', 'chrome'],
  ['@api-viewer', 'chrome'],
  ['lit-dialog', 'chrome'],
  ['sample-app-shared', 'app'],
  ['lodash-es', 'app'],
  ['app own src', 'app'],
  ['sample-app-routes', 'app'],
  ['ui-router-devtools', 'devtools'],
  ['ui-router-otel', 'otel'],
];
// every group the plate carries stands on the plan, the loud other row among them, so no byte drops off the drawing
const UNPLACED = PLATE.rows.filter((r) => !PLACED.some(([name]) => name === r.group)).map((r) => r.group);
if (UNPLACED.length) throw new Error(`sheet 10: census-bundle.json carries ${UNPLACED.join(', ')} and PLACED gives ${UNPLACED.length === 1 ? 'it' : 'them'} no lot`);

const SIDE = (r) => Math.max(14, 0.28 * Math.sqrt(r));
const HT = (gz) => Math.max(6, gz / 150);

// Manual plan, districts by role, tall buildings in back. [group → x, y]
const PLAN = {
  '@uirouter/core': [30, 15],
  'lit': [215, 22],
  'lit-ui-router': [195, 105],
  'router plugins': [276, 124],
  'runtime helpers': [332, 132],
  // the north-east corner of the machine, east of lit
  'ui-router-server': [290, 30],
  '@uirouter/visualizer': [435, 10],
  'marked': [560, 15],
  'dompurify': [630, 100],
  '@api-viewer': [452, 138],
  'lit-dialog': [518, 155],
  'sample-app-shared': [180, 310],
  'lodash-es': [255, 300],
  'app own src': [352, 330],
  'sample-app-routes': [345, 385],
  // its own lot behind the routing machine, where its height hides nothing and no lettering stands
  'ui-router-devtools': [60, -175],
  // its own lot west of the machine, south of the devtools
  'ui-router-otel': [-200, 140],
};

const all = PLACED.map(([name, district, opaque], i) => {
  const p = row(name);
  const [x, y] = PLAN[name];
  return { name, district, opaque, x, y, r: p.rendered, gz: p.estGz, mods: p.modules, s: SIDE(p.rendered), h: HT(p.estGz), n: i + 1 };
});
const G = (name) => all.find((b) => b.name === name);
// the tallest roof stands 25 px under the sheet's top, or the city stands where it stood
const OY = Math.max(210, Math.ceil(25 + Math.max(...all.map((b) => b.h - (b.x + b.y) / 2))));
// hand PLAN, data-driven sides: the plan may not ship overlapped
assertPlots('sheet 10', all.map(({ n, name, x, y, s }) => ({ n, name, part: 'block', x, y, w: s, d: s })));

// the cover index's fit verdict, told from the plate's own wire shares
export const SHEET10_CORE_SHARE = pct(G('@uirouter/core').gz);
export const SHEET10_ROUTER_SHARE = pct(G('lit-ui-router').gz);
export const SHEET10_VERDICT = `tree-shaking’s verdict — core is ${pct(G('@uirouter/core').gz)}, the router ${pct(G('lit-ui-router').gz)} — one lit`;

const bodies = all
  .slice()
  .sort((a, b) => (a.x + a.y + a.s) - (b.x + b.y + b.s))
  .map(({ name, x, y, s, h, opaque, n }) => {
    const accent = name === 'lit-ui-router';
    const blk = isoBlock(P, OX, OY, x, y, s, s, h, { capCls: accent ? 'fa' : opaque ? 'fp2' : 'fp' });
    const [bx, by] = isoPt(OX, OY, x + s / 2, y, h);
    return `${blk}
<circle cx="${bx.toFixed(1)}" cy="${(by - 14).toFixed(1)}" r="9" class="${accent ? 'ska fp' : 'sk fp'}"/>
${txt(bx.toFixed(1), (by - 10.6).toFixed(1), String(n), 'lbls', 'middle')}`;
  })
  .join('\n');

function groupOutline(x1, y1, x2, y2, label, lx, ly, anchor = 'start') {
  const pts = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]
    .map(([px, py]) => isoPt(OX, OY, px, py).map((v) => v.toFixed(1)).join(','))
    .join(' ');
  return `<polygon points="${pts}" class="skf fnone" stroke-dasharray="5 4"/>
${txt(lx, ly, label, 'lblf', anchor)}`;
}

// Qualitative only — every number in a schedule row is read from the plate.
const TOPS = {
  '@uirouter/core': 'the state machine: transition · url · state services',
  'lit': 'one lit major, no second copy',
  'lit-ui-router': 'the subject — directives and ui-view',
  'router plugins': 'dsr · sticky-states · nav-location',
  'runtime helpers': 'oxc · vite · tslib — the bundler tax',
  'ui-router-server': 'urlPatternPlugin from ./url-pattern/client, with urlpattern-polyfill',
  '@uirouter/visualizer': 'ships prebundled, opaque',
  'marked': 'one file, whole — lazy chunk',
  'dompurify': 'one file, whole — lazy chunk',
  '@api-viewer': 'docs · tabs · common',
  'lit-dialog': 'the demo dialog, on the shared lit',
  'sample-app-shared': `the demo the ${APPS_WORD} sample apps share`,
  'lodash-es': "_baseClone graph — isEqual's family",
  'app own src': 'the vanilla shell and its views',
  'sample-app-routes': 'the route table the sample apps and the docs site share',
  'ui-router-devtools': 'the devtools panel the sample apps load, with valibot and d3-hierarchy 3',
  'ui-router-otel': 'the sample apps’ OpenTelemetry spans, with the trace SDK and its OTLP exporter',
};
const SCHEDULE = schedule(
  'STRUCTURE SCHEDULE — source bytes the bundler kept · gzipped wire share · modules · note',
  ['#', 'package group', 'kept', 'wire', 'modules', 'note'],
  all.map((r) => [r.n, r.name, KB(r.r), KB(r.gz), r.mods, TOPS[r.name]]),
  `TOTAL — ${all.length} groups in ${T.chunks} chunks · ${fmt(T.kept)} kept → ${fmt(T.emitted)} emitted → ${fmt(T.gz)} gz · ${BASIS}`,
);

// the lettering under the scale line moves with the city
const LDY = OY - 210;
// the doors strip stands 25 px under the lowest ground corner on the plan and 40 under the app district's lettering, or at 700
const DY = Math.max(700, Math.ceil(Math.max(...all.map((b) => isoPt(OX, OY, b.x + b.s, b.y + b.s)[1])) + 25), 660 + LDY + 40);
const NUMW = (n) => { const w = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen'][n]; if (!w) throw new Error(`sheet 10: no number word for ${n}`); return w; };
// the devtools' frame stands 12 out from its block, its lettering off the frame's east corner
const DEV = G('ui-router-devtools');
const DEV_FRAME = [DEV.x - 12, DEV.y - 12, DEV.x + DEV.s + 12, DEV.y + DEV.s + 12];
const DEV_LABEL = isoPt(OX, OY, DEV_FRAME[2], DEV_FRAME[1]);
// the reporter's frame the same, 12 out from its block, its lettering west of the frame's south corner
const OTEL = G('ui-router-otel');
const OTEL_FRAME = [OTEL.x - 12, OTEL.y - 12, OTEL.x + OTEL.s + 12, OTEL.y + OTEL.s + 12];
const OTEL_LABEL = isoPt(OX, OY, OTEL_FRAME[2], OTEL_FRAME[3]);
if (OTEL_FRAME[2] >= 20 || OTEL_FRAME[1] <= DEV_FRAME[3]) throw new Error('sheet 10: the reporter\'s frame runs into the machine or the devtools — move its lot');
// the doors strip is the plate's lowest lettering
const VB_H = DY + 30 + 20;

const DOOR_STRIP = ['.', './pure', './register', './ui-router.register', './ui-view.register', './context'];
// a flagship door the plate carries that the strip does not price is a build error
for (const d of DOORS.rows.filter((r) => r.pkg === 'lit-ui-router')) {
  if (!DOOR_STRIP.includes(d.door)) throw new Error(`sheet 10: census-doors.json carries lit-ui-router «${d.door}»; the strip does not price it`);
}
const doors = `<g>
${txt(40, DY - 8, 'THE SIX DOORS, PRICED — the codecov bundle-analysis series, from the same-ref probe plate (min+gz, deps external)', 'lbls')}
${DOOR_STRIP.map((name, i) => {
  const d = door(name);
  const se = name.includes('register');
  const x = 40 + i * 132;
  return `${box(x, DY, 116, 30, se ? 'sk fp2' : 'ska fp')}
${txt(x + 8, DY + 13, name, se ? 'lbls' : 'lbla')}
${txt(x + 8, DY + 25, `${fmt(d.gz)} gz`, 'lblf')}`;
}).join('\n')}
${txt(836, DY + 13, `door "." prices at ${fmt(door('.').gz)} gz — this app pulls ${fmt(G('lit-ui-router').gz)}:`, 'lbls')}
${txt(836, DY + 25, `the app leaves ${Math.round((1 - G('lit-ui-router').gz / door('.').gz) * 100)}% of the door on the shelf`, 'lbls')}
</g>`;

const CHROME_GZ = G('marked').gz + G('dompurify').gz;
// leaders land on the block each callout names: core's +y face, lit's +x face, marked's roof clear of its badge
const faceOf = (name, u, v, w) => isoPt(OX, OY, G(name).x + u * G(name).s, G(name).y + v * G(name).s, w * G(name).h);

const CORE_FACE = faceOf('@uirouter/core', 0.25, 1, 0.8);
const LIT_FACE = faceOf('lit', 1, 0.5, 0.5);
const MARKED_FACE = faceOf('marked', 0.75, 0.5, 1);

const svg = `<svg viewBox="0 0 1160 ${VB_H}" role="img" aria-label="The inside of one shipped app bundle drawn as an isometric city of ${NUMW(all.length)} buildings in ${NUMW(new Set(all.map((b) => b.district)).size)} districts: footprint from post-tree-shake source bytes kept, height from gzipped wire share. The routing machine district is dominated by @uirouter/core at ${KB(G('@uirouter/core').gz)} while lit-ui-router itself is a small accent building at ${KB(G('lit-ui-router').gz)}; a single lit major stands, with no second copy; the demo-chrome district — visualizer, marked, dompurify, api-viewer, largely deferred to a lazy chunk — outweighs the machine; behind the machine the devtools panel the sample apps load stands in a district of its own at ${KB(G('ui-router-devtools').gz)}; the app district holds the shared demo code, the ${KB(G('lodash-es').gz)} lodash-es remainder, the app's own source and a tiny building for the shared route table. A priced strip of the flagship's six entry doors and a schedule below the drawing give exact counts.">
${defs(P)}

${groupOutline(20, 0, 395, 200, 'the routing machine', 150, 330 + LDY)}
${groupOutline(420, 0, 712, 212, 'the demo chrome', 872, 220 + LDY)}
${groupOutline(...DEV_FRAME, 'the devtools', DEV_LABEL[0] - 14, DEV_LABEL[1] + 18)}
${groupOutline(...OTEL_FRAME, 'the OpenTelemetry reporter', OTEL_LABEL[0] - 14, OTEL_LABEL[1] + 4, 'end')}
${groupOutline(150, 270, 430, 412, 'the app itself', 336, 660 + LDY)}

${bodies}

${txt(60, 56, `the machine the skin wraps: core ${KB(G('@uirouter/core').gz)} gz (${pct(G('@uirouter/core').gz)}) —`, 'lbla')}
${txt(60, 68, `lit-ui-router itself is ${KB(G('lit-ui-router').gz)} (${pct(G('lit-ui-router').gz)})`, 'lbla')}
${leader(290, 66, ...CORE_FACE)}
${txt(1150, 240 + LDY, `one lit major here: ${KB(G('lit').gz)} across ${G('lit').mods} modules —`, 'lbl', 'end')}
${txt(1150, 252 + LDY, 'no second copy rides in with the chrome', 'lbl', 'end')}
${leader(858, 236 + LDY, ...LIT_FACE)}
${txt(1150, 336 + LDY, `marked + dompurify: ${KB(CHROME_GZ)}`, 'lbl', 'end')}
${txt(1150, 348 + LDY, `gz — ${Math.round(CHROME_GZ / G('lit-ui-router').gz)}× the router they`, 'lbl', 'end')}
${txt(1150, 360 + LDY, 'document, parked in a', 'lbl', 'end')}
${txt(1150, 372 + LDY, 'lazy api-docs chunk', 'lbl', 'end')}
${leader(1060, 378 + LDY, ...MARKED_FACE)}
${txt(60, 585 + LDY, `what the swap left: lodash-es ${KB(G('lodash-es').gz)} —`, 'lbla')}
${txt(60, 597 + LDY, `the true cost of four imports, ${G('lodash-es').mods} modules unmoved`, 'lbla')}
${leader(352, 578 + LDY, 378, 518 + LDY)}

${txt(1150, 26, 'SCALE — 1 px of height ≈ 150 gz bytes', 'lbls', 'end')}
${txt(1150, 40, BASIS, 'lblf', 'end')}

${doors}
</svg>`;

export const sheet10 = {
  num: 10, id: 'bundled', rev: 'H',
  title: 'THE BUNDLED CITY',
  sub: `ALTITUDE 2⅞ — inside the wire: what the bundler kept · one production bundle: ${all.length} package groups in ${T.chunks} chunks, ${fmt(T.gz)} gz, footprint from source kept and height from wire share — ${BASIS}`,
  scale: 'ONE BUNDLE',
  form: 'BUNDLED CITY',
  svg,
  schedule: SCHEDULE,
  caption: `One shipped bundle opened up: every package that survived tree-shaking as a building — footprint from source kept, height from gzipped wire share — and the machine the router wraps, the chrome that demos it, and the app that uses it stand as three districts summing to ${KB(T.gz)}.`,
  notes: `
<p><strong>Method:</strong> a <a href="${HOME.hook}"><code>generateBundle</code></a> census on a real <a href="${HOME.vite}">production vite build</a> of <a href="${tree(PLATE.app)}"><code>${PLATE.app}</code></a>, run inside a materialized, installed archive of the measured ref rather than the working tree — ${BASIS}. Every rendered module is attributed to its package by an explicit grouping table whose misses land in a loud <code>other</code> row (this print: ${PLATE.otherIds?.length ? `${PLATE.otherIds.length} module ids` : 'none'}), and every footprint, height, schedule row and door price is read from the checked-in plates at build time — a group the drawing places that the plate does not carry is a build error, not a stale constant. Footprint is post-tree-shake source kept; height is <em>${PLATE.method}</em> — the honest wire share. Beside it, the repo's own <a href="${HOME.codecov}">codecov bundle-analysis</a> probe (<a href="${tree('tools/bundle-probe')}"><code>tools/bundle-probe</code></a>, the <code>&lt;pkg&gt;-&lt;label&gt;-esm</code> series CI uploads) prices each exported entry at the same ref, read here from <code>www/atlas.lit-ui-router.dev/data/census-doors.json</code>. This closes the survey as a quartet: the source (7), what npm delivers (8), what the wire carries (9) — and here, who occupies those bytes. Sheet 11 is this sheet's split view: the same probe cut by published package, every entry priced alone. Whole bundle: ${fmt(T.kept)} kept → ${fmt(T.emitted)} emitted → ${fmt(T.gz)} gz in ${T.chunks} chunks.</p>
<p><strong>Reconciliation with sheet 9.</strong> The two sheets do not meet at an identity, and the reason is a rule: on sheet 9 a chunk counts where it is <em>first claimed</em>, so <code>ui-router-visualizer.esm</code> sits inside <code>app: vanilla</code> rather than beside it. Straight from the two plates: sheet 9's vanilla district is ${fmt(VAN.gz)} gz over ${VAN.files} files; this bundle is ${fmt(T.gz)} gz over ${T.chunks} chunks; the residual is ${fmt(RESID)} gz over ${RESID_FILES} file. That file is the one emitted <em>asset</em> in the app's output that is not a chunk — the api-viewer <a href="${HOME.cem}">custom-elements manifest</a>, JSON a module census structurally cannot see, since it walks <code>bundle</code> entries of type <code>chunk</code>. The app's stylesheet is not in the gap: sheet 9's pattern table files <code>.css</code> under <em>site css</em> before the app districts are reached. So ${fmt(T.gz)} + ${fmt(RESID)} = ${fmt(VAN.gz)}, and the named residual is a manifest, not a rounding error.</p>
<p><strong>The library is a skin over the machine.</strong> The biggest building in the bundle is not the router package — it is ${npmLink('@uirouter/core')} at ${KB(G('@uirouter/core').gz)} gz, ${pct(G('@uirouter/core').gz)} of the wire, ${G('@uirouter/core').mods} modules. ${npmLink('lit-ui-router')} itself is the small accent building: ${KB(G('lit-ui-router').gz)}, ${pct(G('lit-ui-router').gz)}, ${G('lit-ui-router').mods} modules. The two independent measurements reconcile: the codecov door prices the bare <code>.</code> entry at ${fmt(door('.').gz)} gz with deps external, and this app's census pulls ${fmt(G('lit-ui-router').gz)} of it — the ${Math.round((1 - G('lit-ui-router').gz / door('.').gz) * 100)}% difference is what the app's own imports leave on the shelf.</p>
<p><strong>The chrome outweighs the machine.</strong> ${npmLink('marked', 'marked')}, ${npmLink('dompurify', 'dompurify')} and <a href="${HOME.apiViewer}"><code>@api-viewer</code></a> total ${KB(CHROME_GZ + G('@api-viewer').gz)} gz — more than the routing machine they document — and the prebundled ${npmLink('@uirouter/visualizer')} adds ${KB(G('@uirouter/visualizer').gz)} on its own, opaque to tree-shaking because it arrives already bundled. None of it is on the eager path: the panel renders behind a feature flag and rides a lazy <code>api-docs</code> chunk. The devtools panel the sample apps load by default stands apart, behind the machine: <code>ui-router-devtools</code> with the valibot and d3-hierarchy 3 it alone brings is ${KB(G('ui-router-devtools').gz)} gz, ${G('ui-router-devtools').gz === Math.max(...all.map((b) => b.gz)) ? 'the heaviest group in the bundle' : `${pct(G('ui-router-devtools').gz)} of the wire`}. This census counts who occupies the bundle, not when they arrive; sheet 9 draws the critical path. One <a href="${HOME.lit}">lit</a> major serves all of it — ${KB(G('lit').gz)} gz across ${G('lit').mods} modules, no second copy riding in with the docs-viewer stack, because a scoped <a href="${HOME.overrides}">pnpm override</a> (<code>^3.3.3</code>, a floor, not a pin) holds <code>@api-viewer/*</code> and ${npmLink('lit-dialog')} to it.</p>
<p><strong>The app's own district is the small one.</strong> ${npmLink('lodash-es')} is ${KB(G('lodash-es').gz)} gz from ${G('lodash-es').mods} modules and ${KB(G('lodash-es').r)} of kept source — <a href="${HOME.isEqual}"><code>isEqual</code></a>'s <code>_base*</code> family, the largest module count in the bundle and its own chunk, which is what four imports truly cost once tree-shaking has done its work. Beside it, the app's own source is ${KB(G('app own src').gz)} and <a href="${tree('apps/sample-app-routes')}"><code>sample-app-routes</code></a> — the route table the sample apps and the docs site import — is ${fmt(G('sample-app-routes').r)} bytes kept, ${fmt(G('sample-app-routes').gz)} on the wire, one module: the smallest building on the map.</p>
<p><strong>The runtime tax is near-zero.</strong> All bundler machinery — <a href="${HOME.oxc}">oxc</a> decorator helpers, <a href="${HOME.vite}">vite</a>'s preload helper and polyfill, a stray <a href="${npmUrl('tslib')}"><code>tslib</code></a> — totals ${KB(G('runtime helpers').r)} kept, ${KB(G('runtime helpers').gz)} gz, ${((G('runtime helpers').r / T.kept) * 100).toFixed(1)}% of the kept source, in ${G('runtime helpers').mods} modules. No duplicated-helper problem.</p>`,
  key: [
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fp"/>', 'package group — height = gz wire share'),
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fa"/>', 'lit-ui-router — the subject'),
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fp2"/>', 'ships prebundled — opaque to tree-shaking'),
    keyRow('<rect x="4" y="2" width="26" height="13" class="skf fnone" stroke-dasharray="4 3"/>', 'district (role in the bundle)'),
  ].join('\n'),
};
