import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { txt, isoBlock, isoPt, keyRow, npmUrl, schedule, leader, dayOf } from './helpers.mjs';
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
const BASIS = `measured at ${PLATE.ref} @ ${PLATE.sha} (${dayOf(PLATE.generatedAtTime)}), closure of ${PLATE.app}`;
const fmt = (v) => v.toLocaleString('en-US');

// Drawing order per district — badge numbers follow it, so it is kept by hand.
// Counts and versions are read from the plate; a name the plate does not carry
// is a build error, and a package the plate carries that no district draws is too.
const ORDER = {
  workspace: [
    'sample-app-shared', 'ui-router-server', 'lit-ui-router',
    'sample-app-routes', 'ui-router-navigation-location-plugin', 'ui-router-devtools',
    'ui-router-otel', 'ui-router-runtime',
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
  // it; its own src is counted by the same ruler, for scale.
  consumer: [{ name: 'sample-app-lit-vanilla', label: 'sample-app-lit-vanilla', ...PLATE.appSrc }],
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
const listOf = (xs) => (xs.length < 2 ? xs.join('') : xs.length === 2 ? `${xs[0]} and ${xs[1]}` : `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}`);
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
  ['workspace', 22, 500, 560],
  ['consumer', 625, 540, 200],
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

// the workspace district ends 10 past its last block, and stays a street west of the consumer's
const WS_X2 = Math.ceil(Math.max(...all.filter((a) => a.district === 'workspace').map((a) => a.x + a.s + (a.sa ? 8 + a.sa : 0)))) + 10;
if (WS_X2 > 600) throw new Error(`sheet 8: the workspace row runs to ${WS_X2}, into the consumer's district at 610`);
// Callouts
const app = all.find((a) => a.district === 'consumer');
const [cx2, cy2] = isoPt(OX, OY, app.x + app.s + 4, app.y + app.s, 0);
const lod = all.find((a) => a.it.name === 'lodash-es');
const [lx2, ly2] = isoPt(OX, OY, lod.x, lod.y + lod.s, HT(lod.it.l) * 0.72);

// the consumer district's near corner is the plate's lowest point
const VB_H = Math.ceil(isoPt(OX, OY, 755, 640)[1]) + 20;
if (cy2 + 80 > VB_H - 20) throw new Error(`sheet 8: the app's callout at y ${(cy2 + 80).toFixed(1)} runs past the ${VB_H} frame`);

const svg = `<svg viewBox="0 0 1160 ${VB_H}" role="img" aria-label="Isometric city of one sample app's production node_modules on disk: ${DELIVERED} delivered packages plus the consumer's own ${APP_L}-line building, footprint from file counts, height from code lines, and hatched annexes for type declarations. The consumer stands inside ${fmt(TOT_L)} delivered lines of code (${times}× its own mass); lodash-es alone delivers ${fmt(pkg('lodash-es').l)} lines for four imports, and a single lit major (lit, lit-html, lit-element, and @lit/reactive-element) stands without duplication. Every count is imported from the census plate, and a schedule below lists each package.">
${defs(P)}

${districtOutline(160, 0, 760, 490, `registry-delivered — ${ORDER.registry.length} packages`, 30, 90)}
${districtOutline(0, 485, WS_X2, 575, 'workspace-linked — built dist/', 60, 620)}
${districtOutline(610, 520, 755, 640, 'the consumer', 694, 796)}

${bodies}

${txt(cx2 + 140, cy2 + 80, `the entire application: ${APP_F} files, ${APP_L} lines`, 'lbla')}
${leader(cx2 + 134, cy2 + 76, cx2, cy2)}
${txt(40, 200, 'delivered for four imports:', 'lbla')}
${txt(40, 214, 'isEqual · cloneDeep · get · set', 'lbla')}
${txt(40, 229, `${fmt(pkg('lodash-es').l)} lines across ${pkg('lodash-es').f} files`, 'lbls')}
${leader(272, 230, lx2 - 6, ly2)}

${txt(1120, 48, 'one lit major stands in this city: lit 3.3.3,', 'lbl', 'end')}
${txt(1120, 62, 'lit-html, lit-element, and @lit/reactive-element', 'lbl', 'end')}
${txt(1120, 76, '— one copy each, held by scoped overrides', 'lbl', 'end')}

${txt(1120, 26, 'SCALE — 1 px of height ≈ 250 lines (sheet 7: ≈ 34)', 'lbls', 'end')}
${txt(1120, 90, `every number on this sheet is read from www/atlas.lit-ui-router.dev/data/census-nm.json — ${BASIS}`, 'lblf', 'end')}
</svg>`;

export const sheet8 = {
  num: 8, id: 'delivered',
  title: 'THE DELIVERED CITY',
  sub: `ALTITUDE 1½ — what npm actually installs for one consumer · sample-app-lit-vanilla · ${DELIVERED} delivered packages, ${fmt(TOT_L)} lines of code and ${fmt(TOT_DL)} d.ts lines on disk, footprint from files and height from lines — ${BASIS}`,
  rev: 'L',
  scale: 'ONE CONSUMER',
  form: 'DELIVERED CITY',
  svg,
  schedule: SCHEDULE,
  caption: `Installing one ${APP_L}-line sample app delivers ${DELIVERED} packages—${fmt(TOT_L)} lines of code and ${fmt(TOT_DL)} lines of .d.ts, ${times}× the app itself. Footprint scales with file count, height with code lines, and type declarations stand as hatched annexes.`,
  notes: `
<p><strong>Method.</strong> Every count is imported at build time from <a href="${HOME.plate}"><code>www/atlas.lit-ui-router.dev/data/census-nm.json</code></a> (${BASIS}), measured inside an installed and built archive of the ref; any undrawn or missing package stops the build. The closure walks production dependencies and required peers of <a href="${REPO}/tree/main/${PLATE.app}"><code>${PLATE.app}</code></a>—pnpm <a href="${HOME.pnpmPeers}">auto-installs</a> required peers, whereas optional peers install only when a consumer adds them—and counts <code>.js</code>, <code>.ts</code>, <code>.css</code>, and <code>.html</code> lines on disk (excluding source maps and prose), with <code>.d.ts</code> declarations split into hatched annexes. Workspace-linked members are measured from their built <code>dist/</code> to match a registry install. While <a href="${HOME.bundlephobia}">bundlephobia</a> and <a href="${HOME.packagephobia}">packagephobia</a> weigh tarball and install bytes and <a href="${HOME.npmgraph}">npmgraph</a> draws dependency graphs, this sheet measures delivered files and lines beside the consumer itself.</p>
<p><strong>The app is a small fraction of what it installs.</strong> The app's ${APP_L} lines summon ${fmt(TOT_L)} lines of delivered code plus ${fmt(TOT_DL)} lines of type declarations—${times}× its own mass. ${npmLink('lit-ui-router')} itself delivers ${fmt(pkg('lit-ui-router').l)} lines across ${pkg('lit-ui-router').f} files, ${(TOT_L / pkg('lit-ui-router').l).toFixed(0)}× smaller than the city it anchors.</p>
<p><strong>Four imports bring all of lodash-es onto disk.</strong> ${npmLink('lodash-es')} lands on disk whole—${fmt(pkg('lodash-es').l)} lines across ${pkg('lodash-es').f} files—to supply <code>isEqual</code>, <code>cloneDeep</code>, <code>get</code>, and <code>set</code>. Tree-shaking removes nearly all of it on the wire (sheet 9 and sheet 10), but the delivered closure is what installs, audits, and updates; it stands as the ${TALL_ORD[TALLER.length]} building here${TALLER.length ? `, behind ${listOf(TALLER.map((n) => npmLink(n)))}` : ''}.</p>
<p><strong>One lit major, and a server adapter with one dependency.</strong> Scoped <a href="${HOME.pnpmOverrides}">pnpm overrides</a> (${npmLink('@api-viewer/docs')}<code>&gt;lit</code>, ${npmLink('@api-viewer/common')}<code>&gt;lit</code>, and ${npmLink('lit-dialog')}<code>&gt;lit</code> → <code>^3.3.3</code>) hold the demo chrome to one lit major, so ${npmLink('lit')}, ${npmLink('lit-html')}, ${npmLink('lit-element')}, and ${npmLink('@lit/reactive-element')} each appear once. ${npmLink('ui-router-server')} adds one registry dependency, ${npmLink('escape-html')} (${fmt(pkg('escape-html').l)} lines), while its optional peers ${listOf(SERVER_OPT_OUT.map((n) => `<code>${n}</code>`))} stay outside the closure.</p>
<p><strong>A coarser vertical scale than sheet 7.</strong> Height compresses to 1 px ≈ 250 lines here against sheet 7's ≈ 34. At sheet 7's scale, <code>lodash-es</code> alone would stand ${fmt(Math.round(pkg('lodash-es').l / 34))} px tall.</p>`,
  key: [
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fp"/>', 'delivered code — height = lines on disk'),
    keyRow('<rect x="8" y="3" width="18" height="12" class="sks fp2"/><rect x="8" y="9" width="18" height="6" fill="url(#s8-hd)"/>', 'type declarations (d.ts) annex'),
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fa"/>', 'lit-ui-router · the consumer'),
    keyRow('<rect x="4" y="2" width="26" height="13" class="skf fnone" stroke-dasharray="4 3"/>', 'district (how it got here)'),
  ].join('\n'),
};
