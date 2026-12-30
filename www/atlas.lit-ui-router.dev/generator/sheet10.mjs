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
export const SHEET10_VERDICT = `tree-shaking’s verdict: core takes ${pct(G('@uirouter/core').gz)}, the router ${pct(G('lit-ui-router').gz)}, with one lit major`;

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
const DOOR_STRIP = ['.', './pure', './register', './ui-router.register', './ui-view.register', './context', './view', './runtime', './runtime/pure', './runtime/types', './runtime/tag-map'];
// nine doors fill one row of the strip; more wrap to a second
const DOOR_ROW = DOOR_STRIP.length > 9 ? Math.ceil(DOOR_STRIP.length / 2) : 9;
// the doors strip is the plate's lowest lettering
const DOOR_DROP = (Math.ceil(DOOR_STRIP.length / DOOR_ROW) - 1) * 38;
const VB_H = DY + 58 + 20 + DOOR_DROP;
// a flagship door the plate carries that the strip does not price is a build error
for (const d of DOORS.rows.filter((r) => r.pkg === 'lit-ui-router')) {
  if (!DOOR_STRIP.includes(d.door)) throw new Error(`sheet 10: census-doors.json carries lit-ui-router «${d.door}»; the strip does not price it`);
}
const doors = `<g>
${txt(40, DY - 8, `THE ${NUMW(DOOR_STRIP.length).toUpperCase()} DOORS, PRICED — the codecov bundle-analysis series, from the same-ref probe plate (min+gz, deps external)`, 'lbls')}
${DOOR_STRIP.map((name, i) => {
  const d = door(name);
  const se = name.includes('register');
  const x = 40 + (i % DOOR_ROW) * 124, y = DY + Math.floor(i / DOOR_ROW) * 38;
  return `${box(x, y, 116, 30, se ? 'sk fp2' : 'ska fp')}
${txt(x + 8, y + 13, name, se ? 'lbls' : 'lbla')}
${txt(x + 8, y + 25, `${fmt(d.gz)} gz`, 'lblf')}`;
}).join('\n')}
${txt(40, DY + 44 + DOOR_DROP, `door "." prices at ${fmt(door('.').gz)} gz — this app pulls ${fmt(G('lit-ui-router').gz)}:`, 'lbls')}
${txt(40, DY + 58 + DOOR_DROP, `the app leaves ${Math.round((1 - G('lit-ui-router').gz / door('.').gz) * 100)}% of the door on the shelf`, 'lbls')}
</g>`;

const CHROME_GZ = G('marked').gz + G('dompurify').gz;
// leaders land on the block each callout names: core's +y face, lit's +x face, marked's roof clear of its badge
const faceOf = (name, u, v, w) => isoPt(OX, OY, G(name).x + u * G(name).s, G(name).y + v * G(name).s, w * G(name).h);

const CORE_FACE = faceOf('@uirouter/core', 0.25, 1, 0.8);
const LIT_FACE = faceOf('lit', 1, 0.5, 0.5);
const MARKED_FACE = faceOf('marked', 0.75, 0.5, 1);

const svg = `<svg viewBox="0 0 1160 ${VB_H}" role="img" aria-label="Isometric city of one shipped app bundle across ${NUMW(all.length)} package groups in ${NUMW(new Set(all.map((b) => b.district)).size)} districts, with footprint from post-tree-shake source kept and height from gzipped wire share. In the routing machine, @uirouter/core takes ${KB(G('@uirouter/core').gz)} while lit-ui-router is a small accent building at ${KB(G('lit-ui-router').gz)} beside a single lit major. The demo-chrome district (visualizer, marked, dompurify, and api-viewer, largely deferred to a lazy chunk) outweighs the machine; ui-router-devtools stands behind the machine at ${KB(G('ui-router-devtools').gz)} and ui-router-otel stands to its west; and the app district holds shared demo code, the ${KB(G('lodash-es').gz)} lodash-es remainder, app source, and the shared route table. A priced strip of the flagship's ${NUMW(DOOR_STRIP.length)} entry doors and a schedule below give exact counts.">
${defs(P)}

${groupOutline(20, 0, 395, 200, 'the routing machine', 150, 330 + LDY)}
${groupOutline(420, 0, 712, 212, 'the demo chrome', 872, 220 + LDY)}
${groupOutline(...DEV_FRAME, 'the devtools', DEV_LABEL[0] - 14, DEV_LABEL[1] + 18)}
${groupOutline(...OTEL_FRAME, 'the OpenTelemetry reporter', OTEL_LABEL[0] - 14, OTEL_LABEL[1] + 4, 'end')}
${groupOutline(150, 270, 430, 412, 'the app itself', 336, 660 + LDY)}

${bodies}

${txt(60, 54, `the machine the skin wraps: core ${KB(G('@uirouter/core').gz)} gz (${pct(G('@uirouter/core').gz)}) —`, 'lbla')}
${txt(60, 68, `lit-ui-router itself is ${KB(G('lit-ui-router').gz)} (${pct(G('lit-ui-router').gz)})`, 'lbla')}
${leader(290, 66, ...CORE_FACE)}
${txt(1150, 238 + LDY, `one lit major here: ${KB(G('lit').gz)} across ${G('lit').mods} modules —`, 'lbl', 'end')}
${txt(1150, 252 + LDY, 'no second copy rides in with the chrome', 'lbl', 'end')}
${leader(858, 236 + LDY, ...LIT_FACE)}
${txt(1150, 334 + LDY, `marked + dompurify: ${KB(CHROME_GZ)}`, 'lbl', 'end')}
${txt(1150, 348 + LDY, `gz — ${Math.round(CHROME_GZ / G('lit-ui-router').gz)}× the router they`, 'lbl', 'end')}
${txt(1150, 362 + LDY, 'document, parked in a', 'lbl', 'end')}
${txt(1150, 376 + LDY, 'lazy api-docs chunk', 'lbl', 'end')}
${leader(1060, 378 + LDY, ...MARKED_FACE)}
${txt(60, 583 + LDY, `lodash-es ${KB(G('lodash-es').gz)} —`, 'lbla')}
${txt(60, 597 + LDY, `the wire cost of four imports, ${G('lodash-es').mods} modules`, 'lbla')}
${leader(352, 578 + LDY, 378, 518 + LDY)}

${txt(1150, 26, 'SCALE — 1 px of height ≈ 150 gz bytes', 'lbls', 'end')}
${txt(1150, 40, BASIS, 'lblf', 'end')}

${doors}
</svg>`;

export const sheet10 = {
  num: 10, id: 'bundled', rev: 'L',
  title: 'THE BUNDLED CITY',
  sub: `ALTITUDE 2⅞ — inside the wire: what the bundler kept · one production bundle: ${all.length} package groups in ${T.chunks} chunks, ${fmt(T.gz)} gz, footprint from source kept and height from wire share — ${BASIS}`,
  scale: 'ONE BUNDLE',
  form: 'BUNDLED CITY',
  svg,
  schedule: SCHEDULE,
  caption: `This plate opens one production bundle (${KB(T.gz)} gzipped across ${all.length} groups in ${NUMW(new Set(all.map((b) => b.district)).size)} districts), sizing footprint to kept source and height to wire share. @uirouter/core takes ${pct(G('@uirouter/core').gz)} of the wire while lit-ui-router takes ${pct(G('lit-ui-router').gz)}, under one lit major.`,
  notes: `
<p><strong>Method.</strong> Every footprint, height, schedule row, and door price is imported at build time from checked-in plates (${BASIS}); an unplaced or missing group stops the build. A <a href="${HOME.hook}"><code>generateBundle</code></a> hook inspects a real <a href="${HOME.vite}">production vite build</a> of <a href="${tree(PLATE.app)}"><code>${PLATE.app}</code></a> inside a materialized, installed archive of the ref, attributing every rendered module by an explicit grouping table whose misses land in <code>other</code> (this print: ${PLATE.otherIds?.length ? `${PLATE.otherIds.length} module IDs` : 'none'}). Footprint is post-tree-shake source kept; height is <em>${PLATE.method}</em>. Entry-door prices come from <a href="${tree('tools/bundle-probe')}"><code>tools/bundle-probe</code></a> (<a href="${HOME.codecov}">codecov bundle analysis</a>, the <code>&lt;pkg&gt;-&lt;label&gt;-esm</code> CI series) in <code>www/atlas.lit-ui-router.dev/data/census-doors.json</code>. This sheet closes the survey quartet—source (sheet 7), npm installs (sheet 8), deployed wire (sheet 9), and bundle interior—while sheet 11 prices every published package's entries alone. Whole bundle: ${fmt(T.kept)} kept → ${fmt(T.emitted)} emitted → ${fmt(T.gz)} gz across ${T.chunks} chunks.</p>
<p><strong>Reconciliation with sheet 9.</strong> Sheet 9 assigns shared chunks by first claim, seating <code>ui-router-visualizer.esm</code> inside <code>app: vanilla</code>. Across the two plates, sheet 9's vanilla district weighs ${fmt(VAN.gz)} gz across ${VAN.files} files against this bundle's ${fmt(T.gz)} gz across ${T.chunks} chunks, leaving a residual of ${fmt(RESID)} gz in ${RESID_FILES} file${RESID_FILES === 1 ? '' : 's'}. That file is the api-viewer <a href="${HOME.cem}">custom-elements manifest</a>, an emitted JSON asset invisible to a chunk-only module census; the app's stylesheet is filed under <em>site css</em> on sheet 9 before the app districts. That accounts for the full gap: ${fmt(T.gz)} + ${fmt(RESID)} = ${fmt(VAN.gz)}.</p>
<p><strong>lit-ui-router is a thin layer over @uirouter/core.</strong> Inside the routing machine, ${npmLink('@uirouter/core')} dominates at ${KB(G('@uirouter/core').gz)} gz (${pct(G('@uirouter/core').gz)} of the wire, ${G('@uirouter/core').mods} modules), whereas ${npmLink('lit-ui-router')} itself is the small accent block at ${KB(G('lit-ui-router').gz)} (${pct(G('lit-ui-router').gz)}, ${G('lit-ui-router').mods} modules). The two independent probes agree: codecov prices the bare <code>.</code> door at ${fmt(door('.').gz)} gz with deps external, and this app pulls ${fmt(G('lit-ui-router').gz)} gz—leaving ${Math.round((1 - G('lit-ui-router').gz / door('.').gz) * 100)}% of the entry door unused.</p>
<p><strong>Demo chrome and devtools outweigh the routing machine.</strong> ${npmLink('marked')}, ${npmLink('dompurify')}, and <a href="${HOME.apiViewer}"><code>@api-viewer</code></a> total ${KB(CHROME_GZ + G('@api-viewer').gz)} gz—more than the routing machine they document—plus ${KB(G('@uirouter/visualizer').gz)} for the prebundled ${npmLink('@uirouter/visualizer')}, which arrives opaque to tree-shaking. All of that chrome is deferred behind a feature flag in a lazy <code>api-docs</code> chunk; this census measures bundle membership rather than load timing (sheet 9 covers the critical path). Behind the machine, the default devtools panel (<code>ui-router-devtools</code> with its <code>valibot</code> and <code>d3-hierarchy</code> v3 dependencies) adds ${KB(G('ui-router-devtools').gz)} gz, ${G('ui-router-devtools').gz === Math.max(...all.map((b) => b.gz)) ? 'the heaviest group in the bundle' : `${pct(G('ui-router-devtools').gz)} of the wire`}. A single <a href="${HOME.lit}">lit</a> major serves everything (${KB(G('lit').gz)} gz across ${G('lit').mods} modules), held by a scoped <a href="${HOME.overrides}">pnpm override</a> (<code>^3.3.3</code>, a floor rather than a pin) on <code>@api-viewer/*</code> and ${npmLink('lit-dialog')}.</p>
<p><strong>The app's own district is small after tree-shaking.</strong> ${npmLink('lodash-es')} shrinks after tree-shaking to ${KB(G('lodash-es').gz)} gz across ${G('lodash-es').mods} modules (${KB(G('lodash-es').r)} kept source)—<a href="${HOME.isEqual}"><code>isEqual</code></a>'s <code>_base*</code> graph in its own chunk, the true wire cost of four imports. Beside it stand the app's own source (${KB(G('app own src').gz)}) and <a href="${tree('apps/sample-app-routes')}"><code>sample-app-routes</code></a> (${fmt(G('sample-app-routes').r)} bytes kept, ${fmt(G('sample-app-routes').gz)} gz, ${G('sample-app-routes').mods} module${G('sample-app-routes').mods === 1 ? '' : 's'}), the route table shared by the sample apps and docs site.</p>
<p><strong>Bundler runtime helpers add almost no weight.</strong> Bundler helpers—<a href="${HOME.oxc}">oxc</a> decorator helpers, <a href="${HOME.vite}">vite</a>'s preload helper and polyfill, and a stray <a href="${npmUrl('tslib')}"><code>tslib</code></a>—total ${KB(G('runtime helpers').r)} kept and ${KB(G('runtime helpers').gz)} gz (${((G('runtime helpers').r / T.kept) * 100).toFixed(1)}% of kept source) across ${G('runtime helpers').mods} modules, with no helper duplication.</p>`,
  key: [
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fp"/>', 'package group — height = gz wire share'),
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fa"/>', 'lit-ui-router — the subject'),
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fp2"/>', 'ships prebundled — opaque to tree-shaking'),
    keyRow('<rect x="4" y="2" width="26" height="13" class="skf fnone" stroke-dasharray="4 3"/>', 'district (role in the bundle)'),
  ].join('\n'),
};
