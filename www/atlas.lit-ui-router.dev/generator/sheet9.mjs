import { readFileSync } from 'node:fs';
import { defs } from './chrome.mjs';
import { txt, lines, isoBlock, isoPt, keyRow, npmUrl, schedule, leader } from './helpers.mjs';
import { assertPlots, depthSort, solidFaces } from './iso-hidden.mjs';

const P = 's9';

// the homes the notes name: the plate, the site and its pages, the typeface, the packages and tools the deploy carries
const REPO = 'https://github.com/simshanith/lit-ui-router';
const HOME = {
  plate: `${REPO}/blob/www/atlas/www/atlas.lit-ui-router.dev/data/census-shipped.json`,
  site: 'https://lit-ui-router.dev',
  siteDir: `${REPO}/tree/main/www/lit-ui-router.dev`,
  releaseDiff: `${REPO}/blob/main/www/lit-ui-router.dev/worker/releases/release-diff.ts`,
  sampleApp: 'https://lit-ui-router.dev/sample-app',
  example: (name) => `https://lit-ui-router.dev/examples/${name}/`,
  inter: 'https://rsms.me/inter/',
  visualizer: npmUrl('@uirouter/visualizer'),
  apiViewer: 'https://github.com/open-wc/api-viewer-element',
  litDialog: npmUrl('lit-dialog'),
  overrides: 'https://pnpm.io/settings#overrides',
  manifest: 'https://custom-elements-manifest.open-wc.org',
  modelViewer: 'https://modelviewer.dev',
};
const OX = 504;
// callout pitch: an 11 px lbla line's box is 13.1 px tall, so 12 px stacks touch
const CP = 14;

// ---- census: every count comes from www/atlas.lit-ui-router.dev/data/census-shipped.json --------
// The plate is the checked-in snapshot census-shipped.mjs writes: docs/dist
// built inside a materialized, INSTALLED archive of the ref, then measured file
// by file — height is gzip level 9, the honest wire measure, since the CDN
// serves compressed.  Districts come from the probe's pattern table plus a
// reachability walk, and a chunk shipped once but loaded by several apps counts
// where it is FIRST claimed (vanilla → mobx → effect → hash → signals → full-stack) — the CDN ships it once, so
// does this.  Orphans are whatever the walk never reaches; this plate finds
// none.  Placement, scale and prose stay editorial and live here.
const PLATE = JSON.parse(readFileSync(new URL('../data/census-shipped.json', import.meta.url), 'utf8'));
const BASIS = `measured at ${PLATE.ref} @ ${PLATE.sha} (${PLATE.commitDate.slice(0, 10)}) · ${PLATE.wasGeneratedBy}`;
const row = (district) => {
  const r = PLATE.rows.find((x) => x.district === district);
  if (!r) throw new Error(`census-shipped.json: no district named ${district}`);
  return r;
};

export const SIDE = (f) => Math.max(18, 10 * Math.sqrt(f));
// height: the smallest round step of KB per px at which the tallest district stands within TOWER_MAX
const TOWER_MAX = 420;
const KB_STEPS = [4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100];
const TALLEST_GZ = Math.max(...PLATE.rows.map((r) => r.gz));
const KB_PER_PX = KB_STEPS.find((k) => TALLEST_GZ / (k * 1024) <= TOWER_MAX);
if (!KB_PER_PX) throw new Error(`sheet 9: no height step in ${KB_STEPS.join(', ')} KB per px stands ${TALLEST_GZ} gzipped bytes within ${TOWER_MAX} px — extend the list`);
export const HT = (gz) => Math.max(8, gz / (KB_PER_PX * 1024));

// the mirror stands 4 units clear of the html tower, and the small towers 4 units clear of the mirror
const MIRROR_Y = Math.max(252, Math.ceil(2 + SIDE(row('html pages').files) + 4));
// the diff client and the chunks stand 4 units east of the html tower
const EAST_X = Math.max(584, Math.ceil(340 + SIDE(row('html pages').files) + 4));
const FRONT_ROW = Math.max(500, Math.ceil(MIRROR_Y + SIDE(row('markdown pages').files) + 4));
// Manual plan, grouped by role, tall districts in back. [name → x, y]
const PLAN = {
  // the demo payload: the vendored packages a no-bundler example copies in front of the vacant lot, then a front row of
  // the examples at the west corner, clear of the html tower's silhouette, with the static data and the images
  'examples': [16, 446],
  'vendored': [20, 126],
  'images': [190, 446],
  'static data': [132, 446],
  // the site: the html tower and the diff client along the back, the Markdown mirror in front of the tower, the chunks in front of the client
  'html pages': [340, 2],
  'release diff': [EAST_X, 4],
  'markdown pages': [344, MIRROR_Y],
  'page chunks': [EAST_X + 6, 160],
  // the small towers in a row in front of the mirror
  'inter fonts': [348, FRONT_ROW],
  'vp framework': [398, FRONT_ROW],
  'diagrams': [448, FRONT_ROW],
  'site css': [512, FRONT_ROW],
  // the shells, a group of their own in front of the vendored packages, stepping back with the front row
  'app: vanilla': [340, 570 + FRONT_ROW - 500],
  'app: hash': [352, 668 + FRONT_ROW - 500],
  'app: mobx': [430, 615 + FRONT_ROW - 500],
  'app: effect': [420, 565 + FRONT_ROW - 500],
  'app: signals': [392, 640 + FRONT_ROW - 500],
  'app: full-stack': [452, 668 + FRONT_ROW - 500],
};

// The demo corpora are not shipped; their footprint is drawn as a vacant lot so
// the plan shows the gap. Files size the outline, as for every other district.
const LOT = { name: 'demo corpora', x: 28, y: 8, files: 15, gz: 899000 };

// the origin keeps the highest cap corner 24 px inside the frame's top; the frame guard below holds every district there
const OY = Math.ceil(24 + Math.max(...PLATE.rows.filter((r) => PLAN[r.district]).map((r) => HT(r.gz) - (PLAN[r.district][0] + PLAN[r.district][1]) / 2)));

// each role's outline runs 8 past its districts' far sides, so a grown district stays inside it
const farOf = (names) => [0, 1].map((k) => Math.ceil(Math.max(...names.map((d) => PLAN[d][k] + SIDE(row(d).files)))) + 8);
const DEMO_D = ['examples', 'vendored', 'images', 'static data'];
const SITE_D = ['html pages', 'markdown pages', 'inter fonts', 'vp framework', 'page chunks', 'release diff', 'diagrams', 'site css'];
const APPS_D = ['app: vanilla', 'app: hash', 'app: mobx', 'app: effect', 'app: signals', 'app: full-stack'];
const SITE_BOX = [338, -6, ...farOf(SITE_D)];
const DEMO_BOX = [12, -6, SITE_BOX[0], farOf(DEMO_D)[1]];
const APPS_BOX = [336, 558 + FRONT_ROW - 500, ...farOf(APPS_D)];

// the site outline's east corner is the plate's easternmost point
const VB_W = Math.max(1320, Math.ceil(isoPt(OX, OY, SITE_BOX[2], SITE_BOX[1])[0]) + 20);

// the role labels: the demo payload's above its north-west edge, clear of the vendored slab's cap and the examples tower's, the site's off its south corner, the apps' off their west corner
const LABEL_DEMO = ((p) => [p[0] - 16, Math.min(p[1] - 62, isoPt(OX, OY, ...PLAN.examples, HT(row('examples').gz))[1] - 6)])(isoPt(OX, OY, 12, 230));
const LABEL_SITE = ((p) => [p[0] + 12, p[1] + 6])(isoPt(OX, OY, SITE_BOX[2], SITE_BOX[3]));
// where the corner stands under a label's width from the frame, the label keeps 8 px of the frame and drops under the corner
const APPS_LABEL_W = 'the routed apps'.length * 4.6;
const LABEL_APPS = ((p) => (p[0] - 10 - APPS_LABEL_W < 8 ? [8 + APPS_LABEL_W, p[1] + 16] : [p[0] - 10, p[1] + 4]))(isoPt(OX, OY, APPS_BOX[0], APPS_BOX[3]));

// The role outlines, in drawing order; appendix A4 sums the deploy by these roles, so a district no role claims is a build error.
export const ROLES = [
  { name: 'demo payload', role: 'demo payload — media · data · vendored packages', box: DEMO_BOX, label: [LABEL_DEMO[0], LABEL_DEMO[1], 'end'],
    districts: DEMO_D },
  { name: 'the documentation site', role: 'the documentation site', box: SITE_BOX, label: [LABEL_SITE[0], LABEL_SITE[1], 'start'],
    districts: SITE_D },
  { name: 'the routed apps', role: 'the routed apps', box: APPS_BOX, label: [LABEL_APPS[0], LABEL_APPS[1], 'end'],
    districts: APPS_D },
];

// Plate order is drawing order; a district with no plan slot is a build error.
const all = PLATE.rows.map((r, i) => {
  const at = PLAN[r.district];
  if (!at) throw new Error(`sheet 9: district ${r.district} has no PLAN placement`);
  const [x, y] = at;
  return { name: r.district, f: r.files, gz: r.gz, top: r.top, x, y, s: SIDE(r.files), h: HT(r.gz), n: i + 1 };
});

for (const { role, districts } of ROLES) for (const d of districts) {
  if (!PLATE.rows.some((r) => r.district === d)) throw new Error(`sheet 9: role ${role} names district ${d}, which is not on the plate`);
}
for (const { district } of PLATE.rows) {
  const claims = ROLES.filter((g) => g.districts.includes(district)).length;
  if (claims !== 1) throw new Error(`sheet 9: district ${district} is claimed by ${claims} roles, not one`);
}

// hand PLAN, data-driven sides: the plan may not ship overlapped
assertPlots('sheet 9', all.map(({ n, name, x, y, s }) => ({ n, name, part: 'block', x, y, w: s, d: s })));

// Back to front, with solid walls: a tenant behind a taller one is hidden, not traced.
const masses = all.map(({ name, x, y, s, h }) => ({ x, y, w: s, d: s,
  svg: solidFaces(isoBlock(P, OX, OY, x, y, s, s, h, { capCls: name.startsWith('app:') ? 'fa' : 'fp' })) }));

const badges = all.map(({ name, x, y, s, h, n }) => {
  const app = name.startsWith('app:');
  const [bx, by] = isoPt(OX, OY, x + s / 2, y, h);
  return `<circle cx="${bx.toFixed(1)}" cy="${(by - 14).toFixed(1)}" r="9" class="${app ? 'ska fp' : 'sk fp'}"/>
${txt(bx.toFixed(1), (by - 10.6).toFixed(1), String(n), 'lbls', 'middle')}`;
}).join('\n');

const bodies = depthSort(masses).map((m) => m.svg).join('\n') + '\n' + badges;

// the role outlines' near corners are the plate's lowest points
const VB_H = Math.ceil(Math.max(...ROLES.map(({ box: [, , x2, y2] }) => isoPt(OX, OY, x2, y2)[1]))) + 30;
// every cap corner and badge stays inside the frame: a grown district cannot ship cut off
for (const { name, x, y, s, h } of all) {
  const [bx, by] = isoPt(OX, OY, x + s / 2, y, h);
  const pts = [
    ...[[x, y], [x + s, y], [x + s, y + s], [x, y + s]].map(([px, py]) => ['cap', ...isoPt(OX, OY, px, py, h)]),
    ['badge', bx - 9, by - 14], ['badge', bx + 9, by - 14], ['badge', bx, by - 23], ['badge', bx, by - 5],
  ];
  for (const [part, px, py] of pts) {
    if (px < 0 || py < 0 || px > VB_W || py > VB_H) throw new Error(`sheet9: the ${part} of ${name} stands outside the ${VB_W} × ${VB_H} frame at ${px.toFixed(1)},${py.toFixed(1)} — move OY or its PLAN slot`);
  }
}

const lotOutline = ({ x, y, files }) => {
  const s = SIDE(files);
  const pts = [[x, y], [x + s, y], [x + s, y + s], [x, y + s]]
    .map(([px, py]) => isoPt(OX, OY, px, py).map((v) => v.toFixed(1)).join(','))
    .join(' ');
  return `<polygon points="${pts}" fill="url(#${P}-hd)" opacity="0.35"/>
<polygon points="${pts}" class="sks fnone" stroke-dasharray="4 3"/>`;
};

function groupOutline(x1, y1, x2, y2, label, lx, ly, anchor = 'start') {
  const pts = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]
    .map(([px, py]) => isoPt(OX, OY, px, py).map((v) => v.toFixed(1)).join(','))
    .join(' ');
  return `<polygon points="${pts}" class="skf fnone" stroke-dasharray="5 4"/>
${txt(lx, ly, label, 'lblf', anchor)}`;
}

// the vacant lot stands inside the demo payload's outline, so it is drawn right after it
const outlines = ROLES.map(({ box, role, label }, i) =>
  groupOutline(...box, role, ...label) + (i === 0 ? `\n${lotOutline(LOT)}` : '')).join('\n');

const KB = (gz) => `${(gz / 1024).toFixed(gz < 100000 ? 1 : 0)} KB`;
const MB = (b) => `${(b / 1048576).toFixed(1)} MB`;
const fmt = (v) => v.toLocaleString('en-US');
// vite hashes: an 8-char segment of lowercase with capitals or digits, dot- or dash-joined, before the extension
const tenant = (p) => p.split('/').pop().replace(
  /([.-])([A-Za-z0-9_-]{8})(?=(\.lean)?\.[a-z0-9]+$)/,
  (m, _sep, h) => (/[a-z]/.test(h) && /[A-Z0-9]/.test(h) ? '' : m));

const APPS = all.filter((r) => r.name.startsWith('app:')).reduce((s, r) => s + r.gz, 0);
const APP_PCT = ((APPS / PLATE.totals.gzBytes) * 100).toFixed(1);
const APP_N = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'][all.filter((r) => r.name.startsWith('app:')).length];
if (!APP_N) throw new Error('sheet 9: no number word for the routed apps — extend the list');
const INTER = row('inter fonts'), PAGES = row('html pages'), MIRROR = row('markdown pages'), DIAGRAMS = row('diagrams'), DIFF = row('release diff');
const EXAMPLES = row('examples'), VENDORED = row('vendored'), VANILLA = row('app: vanilla'), HASH = row('app: hash');
// the examples' lead is read off the plate: the example that carries it and the chunk's unhashed name
const LEAD = EXAMPLES.top;
const LEAD_EXAMPLE = LEAD.name.match(/^examples\/([^/]+)\//)?.[1];
if (!LEAD_EXAMPLE) throw new Error(`sheet9: the examples district's largest tenant ${LEAD.name} is not under examples/<name>/`);
const LEAD_CHUNK = tenant(LEAD.name).replace(/\.js$/, '');
if (LEAD_CHUNK !== 'model-viewer') throw new Error(`sheet9: the notes say a model-viewer chunk leads the examples, and the plate's lead is ${LEAD_CHUNK}`);
if (!LEAD_EXAMPLE.startsWith('hellogalaxy')) throw new Error(`sheet9: the notes say a galaxy leads the examples, and the plate's lead belongs to ${LEAD_EXAMPLE}`);
// the apps the lead chunk outweighs combined, lightest first, as many as it outweighs together
const BEATEN = PLATE.rows.filter((r) => r.district.startsWith('app:')).sort((a, b) => a.gz - b.gz)
  .reduce((acc, r) => (acc.sum + r.gz < LEAD.gz ? { sum: acc.sum + r.gz, apps: [...acc.apps, r.district.slice(5)] } : acc), { sum: 0, apps: [] });
if (BEATEN.apps.length < 2) throw new Error(`sheet9: the notes say the ${LEAD_CHUNK} chunk outweighs several apps combined, and the plate reads ${LEAD.gz} against [${BEATEN.apps}]`);
// The top of the skyline is a race, and the order changes between refs — so the
// ranking is read off the plate rather than typed. RANKED is every district by
// gz, tallest first; nothing below names a district's position by hand.
const RANKED = [...all].sort((a, b) => b.gz - a.gz);
const rank = (name) => {
  const i = RANKED.findIndex((r) => r.name === name);
  if (i < 0) throw new Error(`sheet 9: no district named ${name} to rank`);
  return i + 1;
};
const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
const INTER_RANK = rank('inter fonts');
const TALLER_THAN_INTER = RANKED.slice(0, INTER_RANK - 1).map((r) => r.name);
// the districts above the lettering: the prose, then script districts only, the examples first among them
const SCRIPT = ['examples', 'release diff', 'page chunks', 'vp framework', 'vendored'];
const SCRIPT_ABOVE = TALLER_THAN_INTER.filter((n) => n !== PAGES.district && n !== MIRROR.district);
if (!ORD[INTER_RANK - 1] || SCRIPT_ABOVE[0] !== EXAMPLES.district || SCRIPT_ABOVE.some((n) => !SCRIPT.includes(n))) throw new Error(`sheet 9: the notes say only the prose and script districts, the examples first, outrank the lettering, and the plate ranks [${TALLER_THAN_INTER}] above it`);
const PROSE_TYPE = PAGES.gz + MIRROR.gz + INTER.gz;
// the notes weigh prose and typography against the script districts and routed apps, and name the heavier side off the plate
const SCRIPT_W = SCRIPT.reduce((a, n) => a + all.find((r) => r.name === n).gz, 0) + APPS;
if (SCRIPT_W === PROSE_TYPE) throw new Error('sheet 9: the notes name the heavier of prose with typography and the script side, and the plate weighs them alike');
const HEAVY_SIDE = SCRIPT_W > PROSE_TYPE ? 'the script side' : 'prose and type';
const pctOf = (b) => Math.round((b / PLATE.totals.gzBytes) * 100);
if (PLATE.orphans.length) throw new Error(`sheet 9: the notes say the deploy carries no unreachable file, and the plate lists ${PLATE.orphans.length}`);
const listOf = (xs) => (xs.length < 2 ? xs.join('') : xs.length === 2 ? `${xs[0]} and ${xs[1]}` : `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}`);
const RUNNER_GAP = RANKED[0].gz - RANKED[1].gz;
if (RANKED[0].name !== PAGES.district) throw new Error(`sheet 9: the notes say the prose is the tallest district, and the plate ranks ${RANKED[0].name} first`);
// the cover index's fit verdict, told from the plate's own ranking
export const SHEET9_VERDICT = `the wire survey: ${RANKED[0].name} leads at ${KB(RANKED[0].gz)}, and Inter fonts alone (${KB(INTER.gz)}) outweigh all ${APP_N} routed sample apps combined (${KB(APPS)})`;

// the apps callout lands mid-height on the +y face of the app nearest the eye, the one nearest its lettering
const NEAR_APP = all.filter((r) => r.name.startsWith('app:')).reduce((a, r) => (r.x + r.y + 2 * r.s > a.x + a.y + 2 * a.s ? r : a));
const NEAR_FACE = isoPt(OX, OY, NEAR_APP.x + NEAR_APP.s / 2, NEAR_APP.y + NEAR_APP.s, NEAR_APP.h / 2);
const APPS_S = isoPt(OX, OY, ROLES[2].box[2], ROLES[2].box[3]);

const SCHEDULE = schedule(
  'STRUCTURE SCHEDULE — files · gzipped wire bytes · largest tenant',
  ['#', 'district', 'files', 'gzipped', 'largest tenant', 'tenant gzipped'],
  all.map((r) => [r.n, r.name, r.f, KB(r.gz), tenant(r.top.name), KB(r.top.gz)]),
  `TOTAL — ${all.length} districts · ${fmt(PLATE.totals.files)} files · ${fmt(PLATE.totals.rawBytes)} raw bytes · ${fmt(PLATE.totals.gzBytes)} gzipped · ${PLATE.orphans.length} orphans · ${BASIS}`,
);

const svg = `<svg viewBox="0 0 ${VB_W} ${VB_H}" role="img" aria-label="Isometric city of the production docs-site deploy across ${all.length} districts, with footprint from file count and height from gzipped wire bytes. The three tallest towers are ${listOf(RANKED.slice(0, 3).map((r) => r.name))}. A vacant lot at the plan's edge marks the unshipped demo corpora's footprint. The ${APP_N} routed sample apps stand as small accent buildings totaling ${APP_PCT}% of the deploy. No ghost block appears because the reachability walk follows backtick-quoted asset URLs and finds zero unreachable files. A schedule below lists each district's counts and largest tenant.">
${defs(P)}

${outlines}

${bodies}

${lines(380, OY - 20, [`a vacant lot — ${LOT.files} files, ${KB(LOT.gz)} of Dickens,`, 'Beowulf, and an RFC the site does not ship'], 'lbla', 'end', CP)}
${leader(386, OY - 20 + CP / 2, ...isoPt(OX, OY, LOT.x + SIDE(LOT.files) / 2, LOT.y + SIDE(LOT.files) / 2))}
${lines(APPS_S[0] - 60, APPS_S[1] + 24, [`all ${APP_N} apps: ${KB(APPS)} —`, `${APP_PCT}% of the deploy they exist to demonstrate`], 'lbla', 'start', CP)}
${leader(APPS_S[0] - 10, APPS_S[1] + 12, ...NEAR_FACE)}

<!-- one short line at the frame's top-right corner, east of the html-pages cap -->
${txt(VB_W - 40, 26, `SCALE — 1 px of height = ${KB_PER_PX} KB gzipped`, 'lbls', 'end')}
</svg>`;

export const sheet9 = {
  num: 9, id: 'shipped', rev: 'Q',
  title: 'THE SHIPPED CITY',
  sub: `ALTITUDE 2¾ — what the browser downloads · lit-ui-router.dev, one deploy · ${fmt(PLATE.totals.files)} files in ${all.length} districts, ${MB(PLATE.totals.gzBytes)} on the wire, footprint from file count and height from gzipped bytes — ${BASIS}`,
  scale: 'ONE DEPLOY',
  form: 'SHIPPED CITY',
  svg,
  schedule: SCHEDULE,
  caption: `The production docs deploy ships ${fmt(PLATE.totals.files)} files (${MB(PLATE.totals.gzBytes)} gzipped on the wire) across ${all.length} districts, led by prerendered HTML prose while the ${APP_N} routed sample apps total ${KB(APPS)} (${APP_PCT}%). Every file is reachable from the build’s entry shells, leaving zero orphans.`,
  notes: `
<p><strong>Method.</strong> Every count is imported at build time from <a href="${HOME.plate}"><code>www/atlas.lit-ui-router.dev/data/census-shipped.json</code></a> (${BASIS}). The probe builds <a href="${HOME.siteDir}"><code>www/lit-ui-router.dev</code></a><code>/dist</code> inside a materialized, installed archive of the ref and weighs each file at gzip level 9 (the wire measure served by the CDN), with footprint from file count as on sheets 7 and 8. A reachability walk from every HTML shell and hashed chunk sorts assets into districts; shared chunks count where first claimed (vanilla → mobx → effect → hash → signals → full-stack) because the CDN ships each chunk once. In the survey quartet, sheet 7 measures source, sheet 8 measures npm installs, this sheet measures one deploy (${fmt(PLATE.totals.files)} files, ${MB(PLATE.totals.rawBytes)} raw, ${MB(PLATE.totals.gzBytes)} gzipped), and sheet 10 opens one bundle.</p>
<p><strong>Prose and typography lead.</strong> <a href="${HOME.site}">The site</a>'s ${PAGES.files} prerendered HTML pages top the skyline at ${KB(PAGES.gz)}, ahead of <code>${RANKED[1].name}</code> (${KB(RANKED[1].gz)}) by ${fmt(RUNNER_GAP)} bytes—a ${(PAGES.gz / RANKED[1].gz).toFixed(1)} to 1 lead. <a href="${HOME.inter}">Inter</a>'s ${INTER.files} <code>woff2</code> faces rank ${ORD[INTER_RANK - 1]} at ${KB(INTER.gz)}. On the wire, prose and typography weigh ${pctOf(PROSE_TYPE)}% of the deploy and the script districts and routed apps ${pctOf(SCRIPT_W)}%, ${HEAVY_SIDE} the heavier, with ${SCRIPT_ABOVE.length === 1 ? 'only one script district' : 'those script districts'} outranking the fonts (${listOf(SCRIPT_ABOVE.map((n) => (n === EXAMPLES.district ? 'the examples, led by a single galaxy' : n === VENDORED.district ? 'the vendored packages' : `the ${n}`)).reverse())}). Prose also ships as a Markdown mirror (${MIRROR.files} files, ${KB(MIRROR.gz)}, including <code>llms.txt</code> and <code>llms-full.txt</code>), and the ${DIAGRAMS.files} inline diagrams stand separately as public <code>.svg</code> files (${KB(DIAGRAMS.gz)}). A vacant lot at the plan's edge marks the unshipped demo corpora's footprint.</p>
<p><strong>The routed sample apps are a small share of the deploy.</strong> The ${APP_N} routed <a href="${HOME.sampleApp}">sample apps</a> total ${KB(APPS)} gzipped (${APP_PCT}% of the deploy). First claim places <a href="${HOME.visualizer}"><code>visualizer.esm</code></a> and the <a href="${HOME.manifest}">custom-elements manifest</a> in <code>app: vanilla</code> (${VANILLA.files} files, ${KB(VANILLA.gz)}), leaving <code>app: hash</code> at ${HASH.files} files and ${KB(HASH.gz)}. Two build rules shape those figures: a <a href="${HOME.overrides}">scoped override</a> holds <a href="${HOME.apiViewer}"><code>@api-viewer</code></a> and <a href="${HOME.litDialog}"><code>lit-dialog</code></a> to one lit major so shared lit chunks hash identically across apps, and the feature-flagged api-viewer panel loads in a lazy <code>api-docs</code> chunk rather than the eager main bundle.</p>
<p><strong>No unreachable files ship in the deploy.</strong> Because the reachability walk also follows backtick-quoted asset URLs constructed in app chunks, the api-viewer custom-elements manifest is reachable and the orphan list is empty. An orphan count is only as good as its walk, and scanning an accumulated local <code>dist/</code> mistakes stale build artifacts for shipped weight; building clean inside a materialized archive isolates what a browser can actually fetch.</p>
<p><strong>The release-diff route brings its own client bundle.</strong> The worker's release-diff route loads <a href="${HOME.releaseDiff}"><code>/release-diff.js</code></a> and its highlighter chunks: ${DIFF.files} files (${KB(DIFF.gz)}), ranking ${ORD[rank('release diff') - 1]} on the skyline and addressed by the worker rather than any prerendered page.</p>
<p><strong>A no-bundler example ships whole vendored packages.</strong> It copies packages into <code>client_modules/</code> for its import map, shipping them file for file: ${fmt(VENDORED.files)} files (${KB(VENDORED.gz)}), led by <code>${tenant(VENDORED.top.name)}</code> at ${KB(VENDORED.top.gz)}, counted separately beside the examples in the demo payload.</p>
<p><strong>One example outweighs the router.</strong> The examples district (${EXAMPLES.files} files, ${KB(EXAMPLES.gz)}) is led by <a href="${HOME.example(LEAD_EXAMPLE)}"><code>${LEAD_EXAMPLE}</code></a>'s <a href="${HOME.modelViewer}"><code>${LEAD_CHUNK}</code></a> chunk at ${KB(LEAD.gz)}—heavier than the ${listOf(BEATEN.apps)} apps combined, shipped so one tutorial page can spin a galaxy.</p>`,
  key: [
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fp"/>', 'site district — height = gzipped bytes'),
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fa"/>', 'a routed sample app'),
    keyRow('<rect x="4" y="2" width="26" height="13" class="skf fnone" stroke-dasharray="4 3"/>', 'group (role in the deploy)'),
    keyRow(`<rect x="8" y="3" width="18" height="12" fill="url(#${P}-hd)" opacity="0.35"/><rect x="8" y="3" width="18" height="12" class="sks fnone" stroke-dasharray="4 3"/>`, 'a vacant lot — a footprint the deploy does not fill'),
  ].join('\n'),
};
