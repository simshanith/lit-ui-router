import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { txt, isoBlock, isoPt, keyRow, npmUrl, schedule, leader } from './helpers.mjs';
import { depthSort, solidFaces } from './iso-hidden.mjs';

const P = 's8';
const OX = 500, OY = 130;

// ---- census: every delivered number below comes from www/atlas.lit-ui-router.dev/data/census-nm.json ----
// The plate is the checked-in snapshot written by census-nm.mjs: the production
// closure of one app (BFS over dependencies + installed required peers; pnpm auto-installs
// those, never an optional one), resolved and measured inside an installed and built archive of a named
// ref rather than in a working tree. Delivered code = .js/.mjs/.cjs/.ts/.css/.html
// lines on disk; d.ts counted separately (the annex). Workspace-linked packages
// measure dist/ — their registry-delivered shape. This file holds the drawing
// order, the hand-placed districts and the prose only.
const PLATE = JSON.parse(readFileSync(new URL('../data/census-nm.json', import.meta.url), 'utf8'));
// a package delivered at two versions is named name@version; any other by its name
const KEY = (r) => `${r.name}@${r.version}`;
const ROW = new Map(PLATE.rows.map((r) => [KEY(r), r]));
const BY_NAME = Map.groupBy(PLATE.rows, (r) => r.name);
const rowOf = (key) => {
  const r = ROW.get(key) ?? (BY_NAME.get(key)?.length === 1 ? BY_NAME.get(key)[0] : null);
  if (!r) throw new Error(`sheet 8: package ${key} is ${BY_NAME.get(key) ? 'delivered at more than one version — name it name@version' : 'missing from www/atlas.lit-ui-router.dev/data/census-nm.json'}`);
  return r;
};
const BASIS = `measured at ${PLATE.ref} @ ${PLATE.sha} (${PLATE.generatedAtTime.slice(0, 10)}), closure of ${PLATE.app}`;
const fmt = (v) => v.toLocaleString('en-US');

// Drawing order per district — badge numbers follow it, so it is kept by hand.
// Counts and versions are read from the plate; a name the plate does not carry
// is a build error, and a package the plate carries that no district draws is too.
const ORDER = {
  workspace: [
    'sample-app-shared', 'ui-router-server', 'lit-ui-router',
    'sample-app-routes', 'ui-router-navigation-location-plugin', 'ui-router-devtools',
    'ui-router-otel',
  ],
  registry: [
    'lodash-es', 'dompurify', '@uirouter/core', 'marked', 'lit-html',
    '@uirouter/visualizer', '@oxc-project/runtime', '@lit/reactive-element', 'preact',
    'd3-hierarchy@2.0.0', 'd3-hierarchy@3.1.3', 'valibot', '@uirouter/dsr', '@lit/context', 'tslib', '@uirouter/sticky-states',
    'd3-interpolate', 'd3-color', '@lit-labs/ssr-dom-shim', 'lit-element', 'lit',
    'lit-dialog', '@api-viewer/docs', '@api-viewer/tabs', '@api-viewer/common',
    'custom-elements-manifest', 'escape-html', '@types/marked', '@types/dompurify', '@types/trusted-types',
    '@opentelemetry/api', '@opentelemetry/sdk-trace', '@opentelemetry/resources', '@opentelemetry/exporter-trace-otlp-http',
    '@opentelemetry/core', '@opentelemetry/otlp-exporter-base', '@opentelemetry/otlp-transformer', '@opentelemetry/sdk-logs',
    '@opentelemetry/sdk-metrics', '@opentelemetry/semantic-conventions', 'urlpattern-polyfill',
  ],
};

const item = (key) => {
  const r = rowOf(key);
  const name = r.name;
  // unpublished workspace members carry 0.0.0 — no version worth printing
  return { name, label: r.version === '0.0.0' ? name : `${name} ${r.version}`,
    f: r.f, l: r.l, df: r.df, dl: r.dl };
};
// the notes link a package only if the plate carries it
const npmLink = (name, text = `<code>${name}</code>`) => `<a href="${npmUrl(item(name).name)}">${text}</a>`;
const REPO = 'https://github.com/simshanith/lit-ui-router';
const HOME = {
  plate: `${REPO}/blob/www/atlas/www/atlas.lit-ui-router.dev/data/census-nm.json`,
  pnpmPeers: 'https://pnpm.io/settings#autoinstallpeers',
  pnpmOverrides: 'https://pnpm.io/settings#overrides',
  bundlephobia: 'https://bundlephobia.com',
  packagephobia: 'https://packagephobia.com',
  npmgraph: 'https://npmgraph.js.org',
};
const DATA = {
  // The app is what the closure hangs off, so the plate does not carry a row for
  // it; its own src is hand-counted by the same ruler, for scale.
  // hand count at 9896b3c1 by census-nm's own ruler (isCode extensions, split('\n').length)
  consumer: [{ name: 'sample-app-lit-vanilla', label: 'sample-app-lit-vanilla', f: 11, l: 646, df: 0, dl: 0 }],
  workspace: ORDER.workspace.map(item),
  registry: ORDER.registry.map(item),
};
const DRAWN = new Set([...ORDER.workspace, ...ORDER.registry].map((k) => KEY(rowOf(k))));
const missed = PLATE.rows.filter((r) => !DRAWN.has(KEY(r)));
if (missed.length) throw new Error(`sheet 8: plate carries undrawn packages — ${missed.map((r) => r.name).join(', ')}`);

const DELIVERED = PLATE.rows.length;
// the buildings taller than lodash-es, and the server's optional peers the closure leaves out, both off the plates
const TALLER = PLATE.rows.filter((r) => r.l > rowOf('lodash-es').l).sort((a, b) => b.l - a.l).map((r) => r.name);
const TALL_ORD = ['tallest', 'second-tallest', 'third-tallest', 'fourth-tallest', 'fifth-tallest'];
if (!TALL_ORD[TALLER.length]) throw new Error(`sheet 8: lodash-es ranks ${TALLER.length + 1} by height — extend TALL_ORD`);
const COUPLINGS = JSON.parse(readFileSync(new URL('../data/census-couplings.json', import.meta.url), 'utf8'));
const SERVER_OPT = COUPLINGS.rows.filter((r) => r.from === 'ui-router-server' && r.kind === 'peer' && r.optional).map((r) => r.to);
const SERVER_OPT_OUT = SERVER_OPT.filter((n) => !BY_NAME.has(n));
if (!SERVER_OPT_OUT.length) throw new Error('sheet 8: the notes say the server\'s optional peers stay out of the closure, and the plate carries every one');
const listOf = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const TOT_L = PLATE.rows.reduce((a, r) => a + r.l, 0);
const TOT_DL = PLATE.rows.reduce((a, r) => a + r.dl, 0);
const APP_L = DATA.consumer[0].l, APP_F = DATA.consumer[0].f;
const pkg = (name) => item(name);
const times = Math.round(TOT_L / APP_L);
// the cover index's fit verdict, told from the plate's own tallies
export const SHEET8_TIMES = times;
export const SHEET8_VERDICT = `node_modules surveyed — ${DELIVERED} delivered packages, ${times}× the app that installs them`;

// Heavier city, coarser scale than sheet 7 — stated on the sheet.
const SIDE = (f) => Math.max(10, 4.5 * Math.sqrt(f));
const HT = (l) => Math.max(3, l / 250);

function pack(items, x0, y0, maxW, gap = 24) {
  const placed = [];
  let cx = x0, cy = y0, rowD = 0;
  for (const it of items) {
    const s = SIDE(it.f), sa = it.df ? SIDE(it.df) : 0;
    const w = s + (sa ? 8 + sa : 0), d = Math.max(s, sa);
    if (cx + w > x0 + maxW && cx > x0) { cx = x0; cy += rowD + gap; rowD = 0; }
    placed.push({ it, x: cx, y: cy, s, sa });
    cx += w + gap; rowD = Math.max(rowD, d);
  }
  return placed;
}

let n = 0;
const all = [];
for (const [district, x0, y0, maxW] of [
  ['registry', 170, 10, 590],
  ['workspace', 10, 500, 450],
  ['consumer', 560, 540, 200],
]) {
  const items = DATA[district].slice().sort((a, b) => SIDE(b.f) - SIDE(a.f));
  for (const pl of pack(items, x0, y0, maxW)) {
    all.push({ ...pl, n: ++n, district });
  }
}

// Every block and every d.ts annex is its own mass: a package's annex is not always
// nearer the eye than the package, and only a back-to-front pass hides rear walls.
const masses = all.flatMap(({ it, x, y, s, sa, district }) => {
  const accent = it.name === 'lit-ui-router' || district === 'consumer';
  const out = [{ x, y, w: s, d: s,
    svg: solidFaces(isoBlock(P, OX, OY, x, y, s, s, HT(it.l), { capCls: accent ? 'fa' : 'fp' })) }];
  if (sa) {
    const ax = x + s + 8, ay = y + Math.max(0, (s - sa) / 2);
    out.push({ x: ax, y: ay, w: sa, d: sa,
      svg: solidFaces(isoBlock(P, OX, OY, ax, ay, sa, sa, HT(it.dl), { edge: 'sks', capCls: 'fp2', sideFill: `url(#${P}-hd)` })) });
  }
  return out;
});
// Badges ride above the roofline; painted after the city so no wall crosses them.
const BADGE_LIFT = {
  '@lit/context': 26, 'ui-router-navigation-location-plugin': 26, '@api-viewer/tabs': 20,
  'ui-router-server': 20, 'sample-app-shared': 20, 'lit-ui-router': 20, 'sample-app-routes': 20,
};
const BADGE_SHIFT = { '@uirouter/core': -16, lit: -16, preact: 18, 'lit-element': 18 };
for (const k of [...Object.keys(BADGE_LIFT), ...Object.keys(BADGE_SHIFT)]) if (!BY_NAME.has(k)) throw new Error(`sheet 8: a badge seat names ${k}, which the plate does not carry`);
const badges = all.map(({ it, x, y, s, n, district }) => {
  const accent = it.name === 'lit-ui-router' || district === 'consumer';
  const [bx, by] = isoPt(OX, OY, x + s / 2, y, HT(it.l));
  // badges that otherwise land on a roof edge or the district outline, keyed by package so a birth cannot renumber them
  const lift = BADGE_LIFT[it.name] ?? 14;
  // badges that stand against a neighbour's wall slide clear of it
  const shift = BADGE_SHIFT[it.name] ?? 0;
  return `<circle cx="${(bx + shift).toFixed(1)}" cy="${(by - lift).toFixed(1)}" r="9" class="${accent ? 'ska fp' : 'sk fp'}"/>
${txt((bx + shift).toFixed(1), (by - lift + 3.4).toFixed(1), String(n), 'lbls', 'middle')}`;
}).join('\n');

const bodies = depthSort(masses).map((m) => m.svg).join('\n') + '\n' + badges;

function districtOutline(x1, y1, x2, y2, label, lx, ly) {
  const pts = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]
    .map(([px, py]) => isoPt(OX, OY, px, py).map((v) => v.toFixed(1)).join(','))
    .join(' ');
  return `<polygon points="${pts}" class="skf fnone" stroke-dasharray="5 4"/>
${txt(lx, ly, label, 'lblf')}`;
}

const DISTRICT = { registry: 'registry', workspace: 'workspace', consumer: 'the app, src' };
const SCHEDULE = schedule(
  'STRUCTURE SCHEDULE — delivered files · lines of code on disk · d.ts lines',
  ['#', 'package', 'district', 'files', 'lines', 'd.ts lines'],
  all.map(({ it, n, district }) => [n, it.label, DISTRICT[district], it.f, it.l, it.dl || '—']),
  `TOTAL — ${DELIVERED} delivered packages · ${fmt(TOT_L)} lines of code · ${fmt(TOT_DL)} d.ts lines · ${BASIS}`,
);

// Callouts
const app = all.find((a) => a.district === 'consumer');
const [cx2, cy2] = isoPt(OX, OY, app.x + app.s + 4, app.y + app.s, 0);
const lod = all.find((a) => a.it.name === 'lodash-es');
const [lx2, ly2] = isoPt(OX, OY, lod.x, lod.y + lod.s, HT(lod.it.l) * 0.72);

// the consumer district's near corner is the plate's lowest point
const VB_H = Math.ceil(isoPt(OX, OY, 690, 640)[1]) + 20;
if (cy2 + 80 > VB_H - 20) throw new Error(`sheet 8: the app's callout at y ${(cy2 + 80).toFixed(1)} runs past the ${VB_H} frame`);

const svg = `<svg viewBox="0 0 1160 ${VB_H}" role="img" aria-label="The production node_modules of one sample app drawn as an isometric city: ${DELIVERED} delivered packages plus the app's own building, footprint area from delivered file counts, height from lines of code on disk, hatched annexes for type declarations. The app's own ${APP_L}-line building stands in a city of ${fmt(TOT_L)} delivered lines; lodash-es delivers ${fmt(pkg('lodash-es').l)} of them for four imports. One lit major stands here — lit, lit-html, lit-element and reactive-element, one copy each. Every count is imported from the checked-in census plate. A schedule below the drawing lists every package with exact counts.">
${defs(P)}

${districtOutline(160, 0, 760, 490, `registry-delivered — ${ORDER.registry.length} packages`, 30, 90)}
${districtOutline(0, 485, 460, 575, 'workspace-linked — built dist/', 60, 620)}
${districtOutline(545, 520, 690, 640, 'the consumer', 638, 764)}

${bodies}

${txt(cx2 + 140, cy2 + 80, `the entire application: ${APP_F} files, ${APP_L} lines`, 'lbla')}
${leader(cx2 + 134, cy2 + 76, cx2, cy2)}
${txt(40, 200, 'delivered for four imports:', 'lbla')}
${txt(40, 214, 'isEqual · cloneDeep · get · set', 'lbla')}
${txt(40, 229, `${fmt(pkg('lodash-es').l)} lines across ${pkg('lodash-es').f} files`, 'lbls')}
${leader(272, 230, lx2 - 6, ly2)}

${txt(1120, 48, 'one lit major stands in this city: lit 3.3.3,', 'lbl', 'end')}
${txt(1120, 62, 'lit-html, lit-element and @lit/reactive-element', 'lbl', 'end')}
${txt(1120, 76, '— one copy each, held by scoped overrides', 'lbl', 'end')}

${txt(1120, 26, 'SCALE — 1 px of height ≈ 250 lines (sheet 7: ≈ 34)', 'lbls', 'end')}
${txt(1120, 90, `every number on this sheet is read from www/atlas.lit-ui-router.dev/data/census-nm.json — ${BASIS}`, 'lblf', 'end')}
</svg>`;

export const sheet8 = {
  num: 8, id: 'delivered',
  title: 'THE DELIVERED CITY',
  sub: `ALTITUDE 1½ — what npm actually installs for one consumer · sample-app-lit-vanilla · ${DELIVERED} delivered packages, ${fmt(TOT_L)} lines of code and ${fmt(TOT_DL)} d.ts lines on disk, footprint from files and height from lines — ${BASIS}`,
  rev: 'I',
  scale: 'ONE CONSUMER',
  form: 'DELIVERED CITY',
  svg,
  schedule: SCHEDULE,
  caption: `The production dependency closure of one sample app, surveyed on disk: every delivered package as a building — footprint from file count, height from lines — with the consumer’s own ${APP_L}-line building standing in the city it summoned.`,
  notes: `
<p><strong>Method:</strong> the production closure of <a href="${REPO}/tree/main/${PLATE.app}"><code>${PLATE.app}</code></a> (dependencies plus required peers — pnpm <a href="${HOME.pnpmPeers}">auto-installs</a> those, so they are genuinely on disk; an optional peer arrives only where the consumer adds it), resolved through the pnpm store and measured as delivered: lines of <code>.js/.ts/.css/.html</code> per package directory, source maps and prose excluded, <code>.d.ts</code> drawn separately as the hatched annex. Workspace-linked members are measured by their built <code>dist/</code> — the shape a registry install would deliver. Plenty of prior art measures this differently — <a href="${HOME.bundlephobia}">bundlephobia</a> and <a href="${HOME.packagephobia}">packagephobia</a> weigh tarballs and install bytes, <a href="${HOME.npmgraph}">npmgraph</a> draws the dependency graph — but this sheet measures what actually lands on disk, in files and lines, and stages it as a city with the consumer's own building standing in it for scale. Every count on the drawing and in these notes is read at build time from the plate <a href="${HOME.plate}"><code>www/atlas.lit-ui-router.dev/data/census-nm.json</code></a> — ${BASIS} — written after installing and building the ref itself, never the working tree. A package the drawing places that the plate does not carry, or a package the plate carries that no district draws, is a build error rather than a stale constant.</p>
<p><strong>The consumer is a doormat in its own city.</strong> The app brings ${APP_L} lines of its own and receives ${fmt(TOT_L)} delivered lines of code plus ${fmt(TOT_DL)} of type declarations — ${times}× its own mass. The router this repo exists to ship, ${npmLink('lit-ui-router')}, delivers ${fmt(pkg('lit-ui-router').l)} lines over ${pkg('lit-ui-router').f} files: one of the smaller buildings on the skyline it anchors, and ${(TOT_L / pkg('lit-ui-router').l).toFixed(0)}× smaller than the city it stands in.</p>
<p><strong>Four imports, ${fmt(pkg('lodash-es').l)} lines.</strong> ${npmLink('lodash-es')} is delivered whole — ${fmt(pkg('lodash-es').l)} lines across ${pkg('lodash-es').f} files — so the app can call <code>isEqual</code>, <code>cloneDeep</code>, <code>get</code> and <code>set</code>. The bundler tree-shakes almost all of it away, and sheet 9 charts what survives to the wire; the delivered city is the other measure, the one that installs, audits and updates. It is the ${TALL_ORD[TALLER.length]} building here${TALLER.length ? `, behind ${listOf(TALLER.map((n) => npmLink(n)))}` : ''}.</p>
<p><strong>One lit, and a server router with one dependency.</strong> Scoped <a href="${HOME.pnpmOverrides}">pnpm overrides</a> (<code>${npmLink('@api-viewer/docs', '@api-viewer/docs')}&gt;lit</code>, <code>${npmLink('@api-viewer/common', '@api-viewer/common')}&gt;lit</code>, <code>${npmLink('lit-dialog', 'lit-dialog')}&gt;lit</code> → ^3.3.3) hold the demo chrome to one lit major, so ${npmLink('lit', 'lit')}, ${npmLink('lit-html', 'lit-html')}, ${npmLink('lit-element', 'lit-element')} and ${npmLink('@lit/reactive-element')} each stand once in this city. ${npmLink('ui-router-server')} brings one registry dependency of its own, ${npmLink('escape-html')}, at ${pkg('escape-html').l} lines; its optional peers ${listOf(SERVER_OPT_OUT.map((n) => `<code>${n}</code>`))} are a consumer's to add, so ${SERVER_OPT_OUT.length === 1 ? 'it stands' : 'they stand'} outside this city.</p>
<p><strong>Note the vertical scale:</strong> 1 px ≈ 250 lines against sheet 7's ≈ 34. Drawn at the workspace's own scale, <code>lodash-es</code> alone would stand ${Math.round(pkg('lodash-es').l / 34)} px tall — the compression <em>is</em> the finding.</p>`,
  key: [
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fp"/>', 'delivered code — height = lines on disk'),
    keyRow('<rect x="8" y="3" width="18" height="12" class="sks fp2"/><rect x="8" y="9" width="18" height="6" fill="url(#s8-hd)"/>', 'type declarations (d.ts) annex'),
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fa"/>', 'lit-ui-router · the consumer'),
    keyRow('<rect x="4" y="2" width="26" height="13" class="skf fnone" stroke-dasharray="4 3"/>', 'district (how it got here)'),
  ].join('\n'),
};
