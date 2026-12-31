// CHECK-SCENES — the plates in the round, checked: their glTF binaries read back
// in node, then the BUILT app driven in headless Chromium.
//
//   node www/atlas.lit-ui-router.dev/generator/check-scenes.mjs www/atlas.lit-ui-router.dev [--shots <dir>] [--no-artifact]
//
// Run after build.mjs, the app build and its artifact build. It exits 1 on the first
// failed check and prints one line per check that holds. `--shots` photographs the
// city and the plant in both themes, both lanes and all four corners, and on a phone.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join, normalize, resolve } from 'node:path';
import { ROOT } from './basis.mjs';
import { readGlb } from './glb.mjs';
import { BUDGET, CITY_GLB, CROWN_FOOT, DRESS_JS, PLANT_GLB, TESTS_GLB, cityModel, glbWeight, lotOf } from './city-glb.mjs';
import { BRICKS_GLB, bricksGlb } from './brick-scene.mjs';
import { BUILD_GLB_BUDGET } from './builds-glb.mjs';
import { buildsGlbs } from './builds-scene.mjs';
import { BUILD_MODELS } from './sheet2c.mjs';
import { CITY } from './sheet7.mjs';
import { SURVEY } from './sheet7a.mjs';
import { FOV } from './mv-kit.mjs';
import { BUDGET as SLICE_BUDGET, SLICES, SLICE_PLATE, glbOf as sliceGlbOf, sliceGlbs, sliceModel } from './slice-glb.mjs';
import { PACKAGE_HOMES, sliceMarkup } from './slice-scene.mjs';
import { SHEET_ALIASES, href, sheetSpellings } from '../app/src/routes.ts';

const [OUT, ...FLAGS] = process.argv.slice(2);
if (!OUT) throw new Error('usage: node check-scenes.mjs <outdir> [--shots <dir>] [--no-artifact]   (outdir is the one build.mjs was given)');
let shots = null, artifact = true;
for (let i = 0; i < FLAGS.length; i++) {
  if (FLAGS[i] === '--shots') shots = FLAGS[++i];
  else if (FLAGS[i] === '--no-artifact') artifact = false;
  else throw new Error(`check-scenes.mjs: unknown flag ${FLAGS[i]}`);
}

let held = 0;
const ok = (what) => { held += 1; console.log(`ok   ${what}`); };
function check(cond, what, detail = '') {
  if (!cond) throw new Error(`check-scenes: ${what}${detail ? ` — ${detail}` : ''}`);
  ok(what);
}

const PUBLIC = join(OUT, 'app', 'public');
const DIST = normalize(join(OUT, 'app', 'dist'));
const SHEETS = (({ sheets, appendix }) => [...sheets, ...appendix])(JSON.parse(readFileSync(join(PUBLIC, 'manifest.json'), 'utf8')));
/** A sheet's page by its number: the checks name a sheet as the drawings do, and its address is read. */
const pageOf = (num) => href.sheet(SHEETS.find((row) => row.num === num));
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const srgb = (c) => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
const cityDress = new Function(`${DRESS_JS}\nreturn cityDress;`)();

// ---- node: the binaries ------------------------------------------------------
for (const [key, path, opts] of [['city', CITY_GLB, { plant: false }], ['tests', TESTS_GLB, { plant: false, tests: true }], ['plant', PLANT_GLB, { plant: true }]]) {
  const plant = key === 'plant', tests = key === 'tests', tag = basename(path), body = tests ? 'lot' : 'mass';
  const file = readFileSync(join(PUBLIC, path));
  const { json } = readGlb(file);
  check(file.equals(cityModel(opts).glb), `${tag} is the generator's own bytes`);
  const budget = BUDGET[key], weight = glbWeight(file), n = (v) => v.toLocaleString('en-US');
  check(weight.perMember <= budget.perMember && weight.wire <= budget.wire,
    `${tag} ${n(weight.bytes)} bytes, ${n(weight.perMember)} a member inside ${n(budget.perMember)}, ${n(weight.wire)} at brotli 5 inside ${n(budget.wire)}`);
  const names = json.materials.map((m) => m.name);
  check(new Set(names).size === names.length, `${tag} ${names.length} materials, every name unique`);
  check(json.materials.every((m) => m.extensions?.KHR_materials_unlit), `${tag} every material unlit`);
  const prims = json.meshes.flatMap((m) => m.primitives);
  check(prims.every((p) => p.attributes.NORMAL === undefined), `${tag} ${prims.length} primitives, no NORMAL on an unlit model`);
  const nodeByName = new Map(json.nodes.map((n, i) => [n.name, i]));
  for (const b of CITY) {
    if (!nodeByName.has(`${body}-${b.n}`) || !names.includes(`frame-${b.n}`)) throw new Error(`check-scenes: ${tag} member ${b.n} lacks its ${body} node or its frame`);
  }
  ok(`${tag} a ${body}-n node and a frame-n material per member, ${CITY.length} of each`);
  const variants = json.extensions?.KHR_materials_variants?.variants?.map((v) => v.name) ?? [];
  check(JSON.stringify(variants) === '["test-light"]', `${tag} one variant, test-light`);
  const laneOnly = (i) => /^(cap|wall|hatch)-|^void$/.test(names[i]);
  const unmapped = prims.filter((p) => laneOnly(p.material) && !p.extensions?.KHR_materials_variants);
  check(unmapped.length === 0, `${tag} every lane primitive mapped for test-light`, `${unmapped.length} unmapped`);
  const used = json.extensionsUsed ?? [];
  check(['KHR_materials_unlit', 'KHR_materials_variants', 'KHR_mesh_quantization'].every((e) => used.includes(e))
    && JSON.stringify(json.extensionsRequired) === '["KHR_mesh_quantization"]', `${tag} extensions used and required`);
  const rise = json.animations.find((a) => a.name === 'rise');
  const driven = new Set(rise?.channels.map((c) => json.nodes[c.target.node].name));
  const want = CITY.flatMap((b) => [`${body}-${b.n}`, ...(plant && b.sa ? [`annex-${b.n}`] : []), ...(plant && b.tier !== 'off' ? [`crown-${b.n}`] : [])]);
  const missing = want.filter((n) => !driven.has(n));
  if (tests) {
    // a block is one box of the shared pattern, five faces drawn; an empty lot draws none
    const off = CITY.filter((b) => {
      const blocks = json.meshes[json.nodes[nodeByName.get(`lot-${b.n}`)].mesh].primitives.find((p) => names[p.material] === 'cap-annex');
      return (json.accessors[blocks?.indices]?.count ?? 0) !== b.pf * 30;
    });
    check(off.length === 0, `${tag} stands a block per spec file on every lot, ${CITY.reduce((a, b) => a + b.pf, 0)} in all, and ${CITY.filter((b) => !b.pf).length} lots empty`, off.map((b) => b.name).join(', '));
  }
  if (key === 'city') check(!names.includes('cap-annex') && !json.nodes.some((x) => /^(annex|lot)-/.test(x.name)), `${tag} draws source alone, no annex`);
  check(rise && missing.length === 0, `${tag} the rise clip drives ${want.length} nodes, every ${plant ? 'mass, annex and crown' : body}`, missing.join(', '));
}
const bricks = readFileSync(join(PUBLIC, BRICKS_GLB));
check(bricks.equals(bricksGlb()), `bricks.glb stable, sha256 ${createHash('sha256').update(bricks).digest('hex').slice(0, 12)}`);
const BUILDS = buildsGlbs();
for (const [path, glb] of BUILDS) {
  const file = readFileSync(join(PUBLIC, path));
  check(file.equals(glb) && file.length <= BUILD_GLB_BUDGET, `${path} is the generator's own ${file.length.toLocaleString('en-US')} bytes, inside ${BUILD_GLB_BUDGET.toLocaleString('en-US')}`);
}
{
  const missing = BUILD_MODELS.flatMap((m, i) => {
    const { json } = readGlb(BUILDS[i][1]);
    const driven = new Set(json.animations.find((a) => a.name === 'assemble')?.channels.map((c) => json.nodes[c.target.node].name));
    return [...m.bricks.map((b) => `brick-${b.n}`), ...m.cords.map((t) => `cord-${t.n}-${t.letter}`)].filter((n) => !driven.has(n)).map((n) => `${m.slug}:${n}`);
  });
  check(missing.length === 0, `each build's assemble clip drives every brick and cord of it, the plates still`, missing.join(', '));
}

// ---- node: the slices ----------------------------------------------------------
{
  const n = (v) => v.toLocaleString('en-US');
  const manifest = JSON.parse(readFileSync(join(PUBLIC, 'manifest.json'), 'utf8'));
  const slugs = SLICES.map((s) => s.slug);
  check(JSON.stringify(manifest.slices.map((r) => r.slug)) === JSON.stringify(slugs)
    && !manifest.extras.some((r) => slugs.includes(r.id) || r.id.startsWith('slice-')) && !manifest.sheets.some((r) => r.id.startsWith('slice-')),
    `the manifest files ${slugs.length} slices (${slugs.join(', ')}) in their own array, none among the sheets or the extras`);
  const housed = manifest.slices.flatMap((r) => r.packages.map((p) => p.name)).sort();
  check(housed.length === SLICE_PLATE.published && new Set(housed).size === housed.length
    && JSON.stringify(housed) === JSON.stringify(PACKAGE_HOMES.map((h) => h.name).sort()),
    `every one of the ${SLICE_PLATE.published} published packages is a subject of exactly one slice`);
  let set = 0;
  const glbs = new Map(sliceGlbs());
  for (const slice of SLICES) {
    const tag = `slices/${slice.slug}.glb`, path = sliceGlbOf(slice.slug);
    const file = readFileSync(join(PUBLIC, path)), { layout, stats } = sliceModel(slice.slug);
    set += stats.wire;
    check(file.equals(glbs.get(path)) && stats.wire <= SLICE_BUDGET.wire, `${tag} is the generator's own ${n(file.length)} bytes, ${n(stats.wire)} at brotli 5 inside ${n(SLICE_BUDGET.wire)}`);
    const { json } = readGlb(file);
    const names = new Set(json.nodes.map((nd) => nd.name)), mats = new Set(json.materials.map((m) => m.name));
    const want = [
      ...layout.rooms.map((r) => `${r.spec ? 'spec' : 'room'}-${r.frame.slice(1)}`),
      ...layout.members.map((m) => (m.kind === 'subject' ? `lot-${m.n}` : `mass-${m.n}`)),
    ];
    const lost = [...want.filter((w) => !names.has(w)), ...layout.rooms.filter((r) => !mats.has(`frame-${r.frame}`)).map((r) => `frame-${r.frame}`)];
    const plateRooms = SLICE_PLATE.rooms.filter((r) => slice.subjects.includes(r.pkg)).length;
    const variants = json.extensions?.KHR_materials_variants?.variants?.map((v) => v.name) ?? [];
    const rise = json.animations.find((a) => a.name === 'rise');
    const driven = new Set(rise?.channels.map((c) => json.nodes[c.target.node].name));
    const still = want.filter((w) => !w.startsWith('lot-') && !driven.has(w));
    check(lost.length === 0 && layout.rooms.length === plateRooms && JSON.stringify(variants) === '["test-light"]' && still.length === 0,
      `${tag} a node and a frame per room, ${plateRooms} as the plate files them, a mass per kin and tool, one variant, and the rise clip drives every one`, [...lost, ...still].join(', '));
    const html = readFileSync(join(PUBLIC, 'sheets', `slice-${slice.slug}.html`), 'utf8');
    const island = JSON.parse(/<script type="application\/json" id="cs-slice">([\s\S]*?)<\/script>/.exec(html)[1]);
    const keys = new Set([...island.rows.map((r) => String(r.n)), ...island.rooms.map((r) => r.key)]);
    const chips = [...sliceMarkup(slice.slug).matchAll(/data-focus="([^"]+)"/g)].map((m) => m[1]);
    const stray = chips.filter((k) => !keys.has(k));
    check(chips.length === island.rows.length + island.rooms.length && stray.length === 0,
      `slice-${slice.slug}.html: ${chips.length} focus keys, a member's number or a room's <number>.<path>, each one drawn`, stray.join(', '));
  }
  const rooms = SLICES.reduce((sum, s) => sum + s.rooms, 0);
  check(Math.ceil(set / rooms) <= SLICE_BUDGET.perRoom, `the ${SLICES.length} slices weigh ${n(set)} at brotli 5, ${Math.ceil(set / rooms)} a room across ${n(rooms)}, inside the set's ${SLICE_BUDGET.perRoom} a room`);
}

// ---- the built app ------------------------------------------------------------
const cityHtml = readFileSync(join(DIST, 'city', 'index.html'), 'utf8');
check(cityHtml.includes('<model-viewer id="cs-viewer"') && (cityHtml.match(/class="cs-pin"/g) ?? []).length === CITY.length
  && cityHtml.includes('id="cs-city"'), `prerendered /city carries the fragment, ${CITY.length} pins and the island`);

const require = createRequire(join(ROOT, 'tools/embed-heights/package.json'));
const { chromium } = require('playwright');

const TYPES = { '.css': 'text/css', '.glb': 'model/gltf-binary', '.html': 'text/html', '.js': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.wasm': 'application/wasm' };
const server = createServer((req, res) => {
  void (async () => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://atlas').pathname);
    let file = normalize(join(DIST, path.endsWith('/') ? `${path}index.html` : path));
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    else if (!extname(file)) file = `${file}.html`;
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      // as Pages does: the prerendered 404 page, so a bad deep link boots too
      res.writeHead(404, { 'content-type': 'text/html' });
      res.end(await readFile(join(DIST, '404.html')));
    }
  })();
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${String(server.address().port)}`;
if (shots) mkdirSync(shots, { recursive: true });

const browser = await chromium.launch();
const errors = [];
async function open(path, { theme = 'light', reduce = false, viewport = { width: 1400, height: 1000 }, phone = false } = {}) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: phone ? 3 : 1, isMobile: phone, hasTouch: phone });
  page.on('pageerror', (e) => errors.push(`${path}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || /CONTEXT_LOST|WebGL: INVALID/.test(m.text())) errors.push(`${path}: ${m.text()}`); });
  await page.emulateMedia({ colorScheme: theme, reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await page.goto(`${origin}${path}`, { waitUntil: 'load' });
  return page;
}
const settled = (page) => page.evaluate(async () => {
  await new Promise((r) => { const t = () => (window.__cityScene ? r() : setTimeout(t, 50)); t(); });
  await window.__cityScene.ready;
});
const idle = (page) => page.waitForTimeout(400);

// the page's tokens, its island's plan and every material's factor, read in one turn
const materialsOf = (page) => page.evaluate(() => {
  const mv = document.querySelector('#cs-viewer');
  const probe = document.createElement('i'); probe.hidden = true; document.body.append(probe);
  const color = (name) => { probe.style.color = `var(${name})`; return getComputedStyle(probe).color; };
  const tok = { paper: '--paper', paper2: '--paper-2', ink: '--ink', soft: '--ink-soft', faint: '--ink-faint', line: '--line',
    accent: '--accent', red: '--red', redHatch: '--red-hatch', green: '--green', halo: '--halo' };
  return {
    tokens: Object.fromEntries(Object.entries(tok).map(([k, v]) => [k, color(v)])),
    M: JSON.parse(document.querySelector('#cs-city').textContent).M,
    factors: Object.fromEntries(mv.model.materials.filter((m) => m.name !== 'Default').map((m) => [m.name, m.pbrMetallicRoughness.baseColorFactor])),
  };
});
const oklchRgb = (L, C, H) => {
  const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
  const l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s_ = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_, -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_, -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_]
    .map((c) => Math.min(1, Math.max(0, c)));
};
// a computed color as linear rgb: rgb(), oklch() or #rrggbb, the alpha dropped
const tokenRgb = (v) => {
  let m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(v);
  if (m) return [m[1], m[2], m[3]].map((c) => lin(Number(c) / 255));
  m = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+|none)/.exec(v);
  if (m) return oklchRgb(Number(m[1]) / (m[2] ? 100 : 1), Number(m[3]), m[4] === 'none' ? 0 : Number(m[4]));
  return [1, 3, 5].map((i) => lin(parseInt(v.slice(i, i + 2), 16) / 255));
};
const paletteOf = (tokens) => {
  const c = Object.fromEntries(Object.entries(tokens).filter(([, v]) => v).map(([k, v]) => [k, tokenRgb(v)]));
  return { ...c, black: [0, 0, 0], redHatch: c.redHatch ?? c.red, green: c.green ?? c.accent, halo: c.halo ?? c.accent };
};
function probeMaterials(tag, { tokens, M, factors }, lane) {
  const want = cityDress(paletteOf(tokens), M, lane);
  let n = 0;
  for (const [name, rgb, a] of want) {
    const got = factors[name];
    if (!got) continue;
    const off = Math.max(...rgb.map((v, i) => Math.abs(v - got[i])), Math.abs(a - got[3]));
    if (off > 1e-3) throw new Error(`check-scenes: ${tag} ${name} is [${got.map((v) => v.toFixed(4))}], the dress gives [${[...rgb, a].map((v) => v.toFixed(4))}]`);
    n += 1;
  }
  ok(`${tag}: ${n} materials equal the dress of the page's tokens, ±1e-3 linear`);
  return paletteOf(tokens);
}
// one pixel of the model's own canvas, at a point given in css px within the viewer
const pixel = (page, x, y) => page.evaluate(async ([px, py]) => {
  const mv = document.querySelector('#cs-viewer');
  const img = new Image();
  img.src = mv.toDataURL('image/png');
  await img.decode();
  const k = img.width / mv.getBoundingClientRect().width;
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d');
  g.drawImage(img, 0, 0);
  return [...g.getImageData(Math.round(px * k), Math.round(py * k), 1, 1).data];
}, [x, y]);
// a pin's point on the viewer, in css px within it
const pinAt = (page, n) => page.evaluate((k) => {
  const h = document.querySelector('#cs-viewer').queryHotspot(`hotspot-${k}`);
  return { x: h.canvasPosition.x, y: h.canvasPosition.y, y3: h.position.y };
}, n);
// the point `drop` under a member's pin, through a probe hotspot there, in css px within the viewer
const capAt = async (page, n, drop) => {
  await page.evaluate(([k, l]) => {
    const mv = document.querySelector('#cs-viewer');
    const { position: p } = mv.queryHotspot(`hotspot-${k}`);
    const at = `${p.x}m ${p.y - l}m ${p.z}m`;
    let el = mv.querySelector('[slot="hotspot-cap-probe"]');
    // a hotspot registers on slotchange, so a new one carries its position in the markup
    if (!el) { el = document.createElement('span'); el.slot = 'hotspot-cap-probe'; el.dataset.position = at; mv.appendChild(el); }
    mv.updateHotspot({ name: 'hotspot-cap-probe', position: at });
  }, [n, drop]);
  await page.waitForTimeout(100);
  return page.evaluate(() => {
    const h = document.querySelector('#cs-viewer').queryHotspot('hotspot-cap-probe');
    return { x: h.canvasPosition.x, y: h.canvasPosition.y };
  });
};
// the material under a point of the viewer, in css px within it
const materialAt = (page, x, y) => page.evaluate(([px, py]) => {
  const mv = document.querySelector('#cs-viewer');
  const r = mv.getBoundingClientRect();
  return mv.materialFromPoint(r.left + px, r.top + py)?.name ?? null;
}, [x, y]);
// a member's middle can stand behind its own annex: the nearest point of the row, within 48 px, that shows `want`
const openAt = async (page, p, want) => {
  const shows = async (x) => want.test((await materialAt(page, x, p.y)) ?? '');
  for (let d = 0; d <= 48; d += 4) for (const x of d ? [p.x - d, p.x + d] : [p.x]) if ((await shows(x)) && (await shows(x - 4)) && (await shows(x + 4))) return { x, y: p.y };
  return p;
};
// the metered member whose own suite lights the least of it: its cap's middle stands in shadow on the test-light lane
const DIM = SURVEY.filter((r) => r.cat === 'm' && r.ext > 0).sort((a, b) => a.ext - b.ext)[0];
if (!(DIM?.ext < 40)) throw new Error(`check-scenes: no metered member is mostly in shadow; the dimmest is ${DIM?.n} at ${DIM?.ext}%`);
const lum = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
// the pixel under a point is its material's factor through the sRGB output, graded by COLOR_0
// between `foot` and 1; `want` names the material the point must land on
async function probePixel(page, tag, x, y, want, dress, foot = 1) {
  // a run under 5 px is a sliver between parts: step down to the next run of a wanted material, within 16 px
  const runOf = async (at) => {
    const name = await materialAt(page, x, at);
    let y0 = at, y1 = at;
    while (y0 > at - 8 && (await materialAt(page, x, y0 - 1)) === name) y0 -= 1;
    while (y1 < at + 8 && (await materialAt(page, x, y1 + 1)) === name) y1 += 1;
    return { name, y0, y1 };
  };
  let run = await runOf(y);
  for (let at = run.y1 + 1; run.y1 - run.y0 < 4 && at <= y + 16;) {
    const next = await runOf(at);
    at = next.y1 + 1;
    if (want.test(next.name ?? '')) run = next;
  }
  const { name, y0, y1 } = run;
  check(want.test(name ?? ''), `${tag} lands on ${name}`, `wanted ${want}`);
  const factor = dress.find((r) => r[0] === name)[1];
  // read the pixel mid-run of the material's rows within 8 px, never on a part's antialiased edge
  const got = await pixel(page, x, Math.round((y0 + y1) / 2));
  const hi = factor.map(srgb), lo = factor.map((v) => srgb(v * foot));
  check(got.slice(0, 3).every((v, i) => v <= hi[i] + 2 && v >= lo[i] - 2), `${tag}: its pixel is ${name}'s factor in sRGB ±2${foot < 1 ? `, shaded down to ${foot}` : ''}`, `${got} vs ${lo}..${hi}`);
  return got;
}

try {
  // ---- network: the sheet fetches neither the element nor a model; the city fetches its model once ----
  {
    const page = await browser.newPage();
    const asked = [];
    page.on('request', (r) => asked.push(r.url()));
    await page.goto(`${origin}${pageOf('7')}`, { waitUntil: 'networkidle' });
    check(!asked.some((u) => /model-viewer|\.glb$/.test(u)), `${pageOf('7')} fetches neither model-viewer nor a GLB`);
    asked.length = 0;
    await page.goto(`${origin}/city/`, { waitUntil: 'load' });
    await settled(page);
    await page.waitForLoadState('networkidle');
    const glbs = asked.filter((u) => /\.glb$/.test(u));
    check(glbs.length === 1 && glbs[0].endsWith('/models/city.glb'), '/city fetches city.glb once', glbs.join(', '));
    await page.close();
  }

  for (const id of ['city', 'plant']) {
    for (const theme of ['light', 'dark']) {
      const page = await open(`/${id}/`, { theme });
      await settled(page);
      await idle(page);
      const tag = `/${id} ${theme}`;
      const pal = probeMaterials(`${tag} tier lane`, await materialsOf(page), 'tier');
      // under member 1's pin: the city shows its cap, line tier, no roof wash; the plant, its crown
      await page.evaluate(() => window.__cityScene.photo());
      // the city's probe lands on member 1's cap, the pin's own lift under it; the plant's 18 px under its pin, on the crown
      const crown = /^(plant-|lamp-|band-)/, foot = id === 'plant' ? CROWN_FOOT : 1;
      const mid = id === 'plant' ? await pinAt(page, 1).then((p) => ({ x: p.x, y: p.y + 18 })) : await capAt(page, 1, cityModel({ plant: false }).layout.lift);
      const p1 = await openAt(page, mid, id === 'plant' ? crown : /^cap-line$/);
      await probePixel(page, `${tag} under member 1's pin`, p1.x, p1.y, id === 'plant' ? crown : /^cap-line$/, cityDress(pal, (await materialsOf(page)).M, 'tier'), foot);
      await page.locator('#cs-lane').check();
      await page.waitForFunction(() => document.querySelector('#cs-viewer').variantName === 'test-light');
      await page.waitForTimeout(600);
      const lit = await materialsOf(page);
      probeMaterials(`${tag} test-light lane`, lit, 'light');
      await probePixel(page, `${tag} test-light, under member 1's pin`, p1.x, p1.y, id === 'plant' ? crown : /^L-b1-cap$/, cityDress(pal, lit.M, 'light'), foot);
      const dim = await pinAt(page, DIM.n);
      // samples down the cap: an edge line or a crown part over it is no reading of the face
      const shadows = [];
      for (const dy of [4, 6, 8, 10, 12, 14, 16, 18]) shadows.push(await pixel(page, dim.x, dim.y + dy));
      const paper = pal.paper.map(srgb);
      check(shadows.filter((px) => lum(px) < lum(paper)).length >= 2, `${tag} test-light: under member ${DIM.n}'s pin, a shadow stands darker than the paper (${await materialAt(page, dim.x, dim.y + 14)})`, `${shadows.join(' · ')} vs ${paper}`);
      if (shots) {
        await page.evaluate(() => { for (const el of document.querySelectorAll('#cs-viewer [slot^="hotspot-"]')) el.style.visibility = ''; });
        for (const lane of ['tier', 'light']) {
          if (lane === 'tier') await page.locator('#cs-lane').uncheck();
          else await page.locator('#cs-lane').check();
          for (const az of [45, 135, 225, 315]) {
            await page.click(`[data-az="${az}"]`);
            await page.waitForTimeout(1600);
            await page.locator('#cs-frame').screenshot({ path: join(shots, `${id}-${theme}-${lane}-${az}.png`) });
          }
        }
      }
      if (theme === 'light') {
        // a live theme turn retints every material to the other theme's tokens
        await page.locator('#cs-lane').uncheck();
        await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
        await page.waitForTimeout(500);
        const turned = await materialsOf(page);
        check(turned.tokens.paper !== lit.tokens.paper, `${tag}: the theme turn moves the tokens`);
        probeMaterials(`${tag} turned dark`, turned, 'tier');
      }
      await page.close();
    }
  }

  // ---- pins, keys, picking, corners, clip, fill, wheel ------------------------------
  {
    const page = await open('/city/');
    await settled(page);
    await idle(page);
    const counts = await page.evaluate(() => ({ pins: document.querySelectorAll('#cs-viewer .cs-pin').length, labels: document.querySelectorAll('#cs-viewer .cs-dist').length }));
    check(counts.pins === CITY.length && counts.labels === 4, `${counts.pins} pins and ${counts.labels} district labels as hotspots`);
    const strip = await page.evaluate(() => {
      const nav = document.querySelector('.cs-parts'), v = document.querySelector('#cs-viewer').getBoundingClientRect(), n = nav.getBoundingClientRect();
      return { open: nav.classList.contains('open'), viewer: Math.round(v.right), panel: Math.round(n.left) };
    });
    check(strip.open && strip.viewer <= strip.panel, `the open members panel keeps its own strip: the viewer ends at ${strip.viewer}px, the panel starts at ${strip.panel}px`, JSON.stringify(strip));
    await page.click('[slot="hotspot-2"]');
    await page.waitForFunction(() => new URLSearchParams(location.search).get('focus') === '2');
    const after = await page.evaluate(() => ({
      pinned: window.__cityScene.pinned(), panel: window.__cityScene.panel(),
      frame: document.querySelector('#cs-viewer').model.getMaterialByName('frame-2').pbrMetallicRoughness.baseColorFactor,
      accent: ((p) => { p.hidden = true; document.body.append(p); p.style.color = 'var(--accent)'; return getComputedStyle(p).color; })(document.createElement('i')),
    }));
    const accent = tokenRgb(after.accent);
    check(after.pinned === 2 && after.panel.includes('ui-router-server'), 'a pin click pins its member, ?focus=2, and the panel reads it');
    check(accent.every((v, i) => Math.abs(v - after.frame[i]) < 1e-3), "the pinned member's frame wears the accent");
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => new URLSearchParams(location.search).get('focus') === '3');
    check(await page.evaluate(() => window.__cityScene.pinned()) === 3, '→ steps the pin to the next member and the url follows');
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => window.__cityScene.pinned() === 2);
    ok('← steps it back');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__cityScene.pinned() === null && !new URLSearchParams(location.search).has('focus'));
    ok('Escape clears the pin and the url');

    // picking: a hover over member 1's cap reads it, a tap on open ground clears a pin
    const box = await page.locator('#cs-viewer').boundingBox();
    const p1 = await pinAt(page, 1);
    await page.mouse.move(box.x + p1.x, box.y + p1.y + 22);
    await page.waitForFunction(() => window.__cityScene.hovered() === 1);
    ok('a hover over a cap reads its member');
    await page.mouse.click(box.x + p1.x, box.y + p1.y + 22);
    await page.waitForFunction(() => window.__cityScene.pinned() === 1);
    ok('a tap on a cap pins its member');
    check(await materialAt(page, 30, 30) === null, "the viewer's top-left corner is open paper");
    await page.mouse.click(box.x + 30, box.y + 30);
    await page.waitForFunction(() => window.__cityScene.pinned() === null);
    ok('a tap off the masses clears the pin');

    // corners
    for (const az of [135, 225, 315, 45]) {
      await page.click(`[data-az="${az}"]`);
      await page.waitForFunction((a) => {
        const o = document.querySelector('#cs-viewer').getCameraOrbit();
        const d = Math.abs(((o.theta * 180) / Math.PI - a + 540) % 360 - 180);
        return d < 0.05 && Math.abs((o.phi * 180) / Math.PI - 54.736) < 0.05;
      }, az, { timeout: 10000 });
      ok(`the ${az}° corner lands at theta ${az}°, phi 54.736°`);
    }

    // the clip: ground at 0, the caps at the end
    check(JSON.stringify(await page.evaluate(() => window.__cityScene.animations())) === '["rise"]', 'availableAnimations is ["rise"]');
    // the hatch, the frames and the edges lie a hair off their walls: without the viewer's depth bias they fight at a far pose
    const layers = await page.evaluate(() => window.__cityScene.layers());
    check(layers > 0, `the depth test favours ${layers} line-layer materials over their walls`);
    const row1 = CITY.find((b) => b.n === 1);
    await page.evaluate(() => window.__cityScene.pose(0));
    const low = (await pinAt(page, 1)).y3;
    await page.evaluate((e) => window.__cityScene.pose(e), cityModel({ plant: false }).layout.end);
    const high = (await pinAt(page, 1)).y3;
    check(Math.abs(low - (14 + row1.h * 0.001)) < 0.05 && Math.abs(high - (14 + row1.h)) < 0.05, `pose(0) stands the pins on the ground, pose(end) on the caps (member 1: ${low.toFixed(2)} → ${high.toFixed(2)})`);

    // the wheel gate: a plain scroll scrolls the page; once the stage is engaged, the wheel zooms
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => document.querySelector('.cs-stage').scrollIntoView({ block: 'center' }));
    const before = await page.evaluate(() => ({ y: window.scrollY, r: document.querySelector('#cs-viewer').getCameraOrbit().radius }));
    await page.mouse.move(box.x + box.width / 2, 300);
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(500);
    const scrolled = await page.evaluate(() => ({ y: window.scrollY, r: document.querySelector('#cs-viewer').getCameraOrbit().radius }));
    check(scrolled.y > before.y && Math.abs(scrolled.r - before.r) < 1e-3, 'an unengaged wheel scrolls the page and leaves the camera');
    await page.evaluate(() => document.querySelector('#cs-viewer').scrollIntoView({ block: 'center' }));
    const vb = await page.locator('#cs-viewer').boundingBox();
    await page.mouse.move(vb.x + 20, Math.max(vb.y, 0) + 20);
    await page.mouse.down();
    await page.mouse.up();
    const y0 = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(800);
    const zoomed = await page.evaluate(() => ({ y: window.scrollY, r: document.querySelector('#cs-viewer').getCameraOrbit().radius }));
    check(zoomed.y === y0 && Math.abs(zoomed.r - scrolled.r) > 1, 'an engaged wheel zooms and the page holds', `scrollY ${y0} → ${zoomed.y}, radius ${scrolled.r} → ${zoomed.r}`);

    // dots: pulled back, the unpinned pins fold
    await page.evaluate((max) => { const mv = document.querySelector('#cs-viewer'); mv.cameraOrbit = '45deg 54.736deg 160%'; mv.fieldOfView = max + 'deg'; mv.jumpCameraToGoal(); }, FOV.max);
    await page.waitForFunction(() => document.querySelector('.cs-stage').classList.contains('far'));
    const dot = await page.evaluate(() => document.querySelector('[slot="hotspot-5"]').getBoundingClientRect().width);
    check(dot <= 10, `pulled back, the unpinned pins fold to ${dot}px dots`);

    // fill
    await page.click('#cs-frame > .fill');
    await page.waitForTimeout(600);
    const fill = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      return { h: box('#cs-viewer').height, bar: box('.cs-bar').bottom, read: box('#cs-info').bottom, wh: window.innerHeight };
    });
    check(fill.h > fill.wh / 2 && Math.max(fill.bar, fill.read) <= fill.wh, `filled, the viewer stands ${fill.h}px in a ${fill.wh}px window with the bar and the read panel under it`, JSON.stringify(fill));
    await page.close();
  }

  // ---- the two cities: the test model waits for the switch, and the camera, pin and lane stand through it ----
  {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    const asked = [];
    page.on('request', (r) => { if (/\.glb$/.test(r.url())) asked.push(basename(r.url())); });
    page.on('pageerror', (e) => errors.push(`/city switch: ${e.message}`));
    const state = () => page.evaluate(() => {
      const s = window.__cityScene, q = new URLSearchParams(location.search);
      return { city: s.city(), orbit: s.orbit(), target: s.target(), fov: s.fov().toFixed(3), pinned: s.pinned(), lane: s.lane(), time: s.time(), layers: s.layers(),
        url: [q.get('city'), q.get('focus')], pressed: document.querySelector('[data-city][aria-pressed="true"]').dataset.city, key: document.querySelector('.cs-legend').textContent.trim() };
    });
    const turn = async (name) => {
      await page.click(`[data-city="${name}"]`);
      await page.waitForFunction((c) => window.__cityScene.city() === c && !window.__cityScene.busy(), name);
      await idle(page);
    };
    const kept = (a, b) => ['orbit', 'target', 'fov', 'pinned', 'lane', 'time'].every((k) => a[k] === b[k]);
    await page.goto(`${origin}/city/`, { waitUntil: 'load' });
    await settled(page);
    await page.click('[slot="hotspot-2"]');
    await page.locator('#cs-lane').check();
    await page.click('[data-az="135"]');
    await page.waitForTimeout(2500);
    await page.evaluate(() => window.__cityScene.pose(1.1));
    const source = await state();
    check(source.city === 'source' && source.url[0] === null && !asked.includes('city-tests.glb'), 'the source city stands alone: city-tests.glb is not asked for before the switch', asked.join(', '));
    await turn('tests');
    const tests = await state();
    check(asked.filter((u) => u === 'city-tests.glb').length === 1 && tests.pressed === 'tests' && tests.key !== source.key, 'TESTS fetches city-tests.glb once and brings its own key', asked.join(', '));
    check(kept(source, tests) && tests.pinned === 2 && tests.lane === 'light', 'to TESTS: the camera, the pin, the lane and the clip stand', JSON.stringify([source, tests]));
    check(tests.url[0] === 'tests' && tests.url[1] === '2', 'the url reads ?city=tests beside the pin');
    check(tests.layers > 0, `city-tests.glb: the depth test favours ${tests.layers} line-layer materials over their walls`);
    // the pinned member's frame wears the accent, not the dress
    const worn = async () => { const m = await materialsOf(page); delete m.factors['frame-2']; return m; };
    probeMaterials('/city tests, test-light lane', await worn(), 'light');
    await page.locator('#cs-lane').uncheck();
    await idle(page);
    probeMaterials('/city tests, tier lane', await worn(), 'tier');
    await page.locator('#cs-lane').check();
    await turn('source');
    const back = await state();
    check(kept(source, back) && back.url[0] === null && back.url[1] === '2' && back.key === source.key && back.layers > 0, 'back to SOURCE: all of it stands, and the url drops the city', JSON.stringify([source, back]));
    // three presses inside one load: the last one is the city that stands
    await page.route('**/*.glb', async (route) => { await new Promise((r) => { setTimeout(r, 600); }); await route.continue(); });
    await page.evaluate(async () => {
      for (const c of ['tests', 'source', 'tests']) {
        document.querySelector(`[data-city="${c}"]`).click();
        await new Promise((r) => { setTimeout(r, 40); });
      }
    });
    await page.waitForFunction(() => window.__cityScene.city() === 'tests' && !window.__cityScene.busy());
    await idle(page);
    const thrice = await state();
    check(kept(source, thrice) && thrice.pressed === 'tests' && thrice.url[0] === 'tests', 'presses made while a model loads settle on the last one', JSON.stringify(thrice));
    await page.close();
  }
  {
    // a view of the test city links, and a block reads its member
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    const asked = [];
    page.on('request', (r) => { if (/\.glb$/.test(r.url())) asked.push(basename(r.url())); });
    page.on('pageerror', (e) => errors.push(`/city/?city=tests: ${e.message}`));
    await page.goto(`${origin}/city/?city=tests&focus=1`, { waitUntil: 'load' });
    await settled(page);
    await page.waitForTimeout(1500);
    const centre = cityModel({ plant: false, tests: true }).layout.members.find((m) => m.n === 1).centre;
    const s = await page.evaluate(() => ({ city: window.__cityScene.city(), pinned: window.__cityScene.pinned(), target: window.__cityScene.target() }));
    check(JSON.stringify(asked) === '["city-tests.glb"]' && s.city === 'tests' && s.pinned === 1 && s.target.split(' ').map(parseFloat).every((v, i) => Math.abs(v - centre[i]) < 0.5),
      '/city?city=tests&focus=1 opens the test city alone, pinned and framed on its lot', JSON.stringify({ asked, s }));
    await page.click('[slot="hotspot-1"]');
    await page.waitForFunction(() => window.__cityScene.pinned() === null && location.search === '?city=tests');
    ok('clearing the pin keeps the city in the url');
    await page.click('#cs-reset');
    await page.waitForTimeout(2000);
    const lot = lotOf(1), top = Math.max(...lot.blocks.map((k) => k.h)), block = lot.blocks.find((k) => k.h === top);
    const box = await page.locator('#cs-viewer').boundingBox();
    const p = await page.evaluate(([x, y, z]) => {
      const mv = document.querySelector('#cs-viewer'), el = document.createElement('span');
      el.slot = 'hotspot-block-probe';
      el.dataset.position = `${x}m ${y}m ${z}m`;
      mv.appendChild(el);
      return new Promise((r) => { setTimeout(() => { const h = mv.queryHotspot('hotspot-block-probe').canvasPosition; el.remove(); r({ x: h.x, y: h.y }); }, 200); });
    }, (([cx, , cz]) => [cx + block.x + block.w / 2 - lot.side / 2, top, cz + block.z + block.d / 2 - lot.side / 2])(centre));
    await page.mouse.move(box.x + p.x, box.y + p.y);
    await page.waitForFunction(() => window.__cityScene.hovered() === 1);
    await page.mouse.click(box.x + p.x, box.y + p.y);
    await page.waitForFunction(() => window.__cityScene.pinned() === 1);
    ok("a hover over member 1's tallest block reads it, and a tap pins it");
    await page.close();
  }

  // ---- a url pin opens pinned and framed ----
  {
    const page = await open('/city/?focus=12');
    await settled(page);
    await page.waitForTimeout(1500);
    const s = await page.evaluate(() => ({ pinned: window.__cityScene.pinned(), target: window.__cityScene.target(), on: document.querySelector('[slot="hotspot-12"]').classList.contains('on') }));
    const centre = cityModel({ plant: false }).layout.members.find((m) => m.n === 12).centre;
    const target = s.target.split(' ').map(parseFloat);
    check(s.pinned === 12 && s.on && target.every((v, i) => Math.abs(v - centre[i]) < 0.5), '/city?focus=12 opens pinned and framed on member 12', s.target);
    await page.close();
  }
  {
    const page = await open('/bricks/?focus=ui-router-server');
    await page.evaluate(async () => {
      await new Promise((r) => { const t = () => (window.__bricksScene ? r() : setTimeout(t, 50)); t(); });
      await window.__bricksScene.ready;
    });
    await page.waitForTimeout(1500);
    const s = await page.evaluate(() => ({ pinned: window.__bricksScene.pinned(), on: document.querySelector('[slot="hotspot-4"]').classList.contains('on'), url: location.search }));
    check(s.pinned === 4 && s.on && s.url === '?focus=ui-router-server', '/bricks?focus=ui-router-server opens pinned on brick 4 and keeps the name in the url', s);
    await page.close();
  }

  // ---- reduced motion: the clip and the corners land at once ----
  {
    const page = await open('/city/', { reduce: true });
    await settled(page);
    await page.click('#cs-play');
    check(await page.evaluate(() => window.__cityScene.time()) === 0, 'under reduced motion GROUND lands at once');
    await page.click('[data-az="225"]');
    const theta = await page.evaluate(() => (document.querySelector('#cs-viewer').getCameraOrbit().theta * 180) / Math.PI);
    check(Math.abs(((theta - 225 + 540) % 360) - 180) < 0.05, 'under reduced motion a corner lands at once');
    await page.close();
  }

  // ---- lifecycle: the plates come and go without leaking ----
  {
    const page = await open('/city/');
    await settled(page);
    for (let i = 0; i < 10; i++) {
      await page.click(`a[href="${pageOf('7')}"]`);
      await page.waitForFunction((path) => location.pathname === path && !window.__cityScene, pageOf('7'));
      await page.click('a[href="/plant/"]');
      await page.waitForFunction(() => location.pathname.startsWith('/plant') && window.__cityScene && window.__cityScene.plant);
      await settled(page);
    }
    check(await page.evaluate(() => document.querySelectorAll('model-viewer').length) === 1, '/city → sheet 7 → /plant ×10: one viewer, the hook leaves with each plate');
    await page.close();
  }

  // ---- the phone ----
  {
    const page = await open('/city/', { viewport: { width: 390, height: 844 }, phone: true });
    await settled(page);
    await page.waitForTimeout(1500);
    const s = await page.evaluate(() => ({ far: document.querySelector('.cs-stage').classList.contains('far'), scroll: document.documentElement.scrollWidth, w: window.innerWidth }));
    check(s.far && s.scroll <= s.w, `on a phone the pins fold to dots and the page keeps its width (${s.scroll} ≤ ${s.w})`);
    if (shots) await page.locator('#cs-frame').screenshot({ path: join(shots, 'city-phone.png') });
    await page.close();
  }

  // ---- the slices: its own model alone, a member and a room pinned through the url, the city a link away ----
  {
    const sliceSettled = (page) => page.evaluate(async () => {
      await new Promise((r) => { const t = () => (window.__sliceScene ? r() : setTimeout(t, 50)); t(); });
      await window.__sliceScene.ready;
    });
    for (const slug of ['element', 'stores', 'lint']) {
      const slice = SLICES.find((s) => s.slug === slug), { layout } = sliceModel(slug);
      const served = readFileSync(join(DIST, 'slice', slug, 'index.html'), 'utf8');
      const pins = (served.match(/class="cs-pin[ "]/g) ?? []).length;
      check(served.includes('<model-viewer id="cs-viewer"') && served.includes('id="cs-slice"') && pins === layout.members.length,
        `prerendered /slice/${slug} carries the fragment, ${layout.members.length} pins and the island`, String(pins));
      const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
      page.on('pageerror', (e) => errors.push(`/slice/${slug}: ${e.message}`));
      const asked = [];
      page.on('request', (r) => asked.push(r.url()));
      await page.goto(`${origin}/slice/${slug}/`, { waitUntil: 'load' });
      await sliceSettled(page);
      await page.waitForLoadState('networkidle');
      const glbs = asked.filter((u) => /\.glb$/.test(u));
      check(glbs.length === 1 && glbs[0].endsWith(`/models/slices/${slug}.glb`), `/slice/${slug} fetches ${slug}.glb once and no other model`, glbs.join(', '));
      const subject = layout.members.find((m) => m.kind === 'subject');
      const room = layout.rooms.find((r) => r.n === subject.n && !r.spec);
      await page.goto(`${origin}/slice/${slug}/?focus=${subject.n}`, { waitUntil: 'load' });
      await sliceSettled(page);
      await page.waitForTimeout(1200);
      const m = await page.evaluate((n) => ({ pinned: window.__sliceScene.pinned(), on: document.querySelector(`[slot="hotspot-${n}"]`).classList.contains('on'), back: document.querySelector('#cs-info a[href^="/city/?focus="]')?.getAttribute('href') }), subject.n);
      check(m.pinned === String(subject.n) && m.on && m.back === `/city/?focus=${subject.n}`, `/slice/${slug}?focus=${subject.n} opens pinned on the subject, its panel linking back to /city?focus=${subject.n}`, JSON.stringify(m));
      await page.goto(`${origin}/slice/${slug}/?focus=${encodeURIComponent(room.key)}`, { waitUntil: 'load' });
      await sliceSettled(page);
      await page.waitForTimeout(1200);
      const r = await page.evaluate(() => ({ pinned: window.__sliceScene.pinned(), marker: !document.querySelector('[slot="hotspot-room"]').hidden, panel: window.__sliceScene.panel(), url: decodeURIComponent(location.search) }));
      check(r.pinned === room.key && r.marker && r.panel.includes(room.path) && r.url === `?focus=${room.key}`, `/slice/${slug}?focus=${room.key} opens pinned on the room and reads its file`, JSON.stringify(r));
      if (shots) await page.locator('#cs-frame').screenshot({ path: join(shots, `slice-${slug}-room.png`) });
      await page.close();
      void slice;
    }
    {
      // down from the city and back: a published member's panel names its slice
      const home = PACKAGE_HOMES.find((h) => h.slug === 'stores');
      const page = await open(`/city/?focus=${home.n}`);
      await settled(page);
      await page.waitForTimeout(600);
      const down = await page.evaluate(() => document.querySelector('#cs-info a[href^="/slice/"]')?.getAttribute('href'));
      check(down === `/slice/stores/?focus=${home.n}`, `/city?focus=${home.n} links down to /slice/stores?focus=${home.n}`, String(down));
      const tool = CITY.find((b) => b.dist === 'tool');
      await page.goto(`${origin}/city/?focus=${tool.n}`, { waitUntil: 'load' });
      await settled(page);
      await page.waitForTimeout(600);
      check(await page.evaluate(() => document.querySelector('#cs-info a[href^="/slice/"]')) === null, `/city?focus=${tool.n}, a tool, links to no slice`);
      await page.close();
    }
    {
      // this server keeps no _redirects, so both answers are the 404 page booting the client: its 404s are the test's own
      const home = PACKAGE_HOMES.find((h) => h.slug === 'stores');
      const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
      page.on('pageerror', (e) => errors.push(`/package/${home.name}: ${e.message}`));
      await page.goto(`${origin}/package/${home.name}/`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__sliceScene, null, { timeout: 15000 });
      await sliceSettled(page);
      const landed = await page.evaluate(() => ({ path: location.pathname, search: location.search, pinned: window.__sliceScene.pinned() }));
      check(landed.path === '/slice/stores/' && landed.search === `?focus=${home.n}` && landed.pinned === String(home.n), `/package/${home.name} lands on /slice/stores?focus=${home.n}, pinned`, JSON.stringify(landed));
      await page.goto(`${origin}/slice/nowhere/`, { waitUntil: 'load' });
      await page.waitForTimeout(600);
      check(await page.evaluate(() => !window.__sliceScene && document.querySelector('model-viewer') === null), '/slice/nowhere, a slug no slice carries, raises no model');
      await page.close();
    }
    {
      const page = await open('/slice/element/', { reduce: true });
      await sliceSettled(page);
      await page.click('#cs-play');
      const grounded = await page.evaluate(() => window.__sliceScene.time());
      await page.click('[data-az="225"]');
      const theta = await page.evaluate(() => (document.querySelector('#cs-viewer').getCameraOrbit().theta * 180) / Math.PI);
      check(grounded === 0 && Math.abs(((theta - 225 + 540) % 360) - 180) < 0.05, 'on a slice under reduced motion GROUND and a corner land at once');
      await page.close();
    }
    {
      const page = await open('/slice/stores/', { viewport: { width: 390, height: 844 }, phone: true });
      await sliceSettled(page);
      await page.waitForTimeout(1500);
      const s = await page.evaluate(() => ({ far: document.querySelector('.cs-stage').classList.contains('far'), scroll: document.documentElement.scrollWidth, w: window.innerWidth }));
      check(s.far && s.scroll <= s.w, `on a phone a slice's pins fold to dots and the page keeps its width (${s.scroll} ≤ ${s.w})`);
      if (shots) await page.locator('#cs-frame').screenshot({ path: join(shots, 'slice-stores-phone.png') });
      await page.close();
    }

    // ---- the ways in and across: the rail, the index, PREV and NEXT, the arrow keys, and the sheets' own links ----
    const slugs = SLICES.map((s) => s.slug);
    const manifest = JSON.parse(readFileSync(join(PUBLIC, 'manifest.json'), 'utf8'));
    const at = (page) => page.evaluate(() => location.pathname + location.search);
    // a routed move keeps the document: the mark set before the click is still there after it
    const mark = (page) => page.evaluate(() => { window.__kept = true; });
    const kept = (page) => page.evaluate(() => window.__kept === true);
    {
      const page = await open('/slice/stores/');
      await sliceSettled(page);
      const rail = await page.evaluate(() => {
        const links = [...document.querySelectorAll('nav.rail .rail-links a[href^="/slice/"]')];
        const here = links.filter((a) => a.getAttribute('aria-current') === 'page');
        return {
          hrefs: links.map((a) => a.getAttribute('href')), codes: links.map((a) => a.querySelector('.n').textContent.trim()),
          here: here.map((a) => a.getAttribute('href')), active: here.every((a) => a.classList.contains('is-active')), open: here[0]?.closest('details').open,
          after: links[0]?.previousElementSibling?.getAttribute('href'),
        };
      });
      check(JSON.stringify(rail.hrefs) === JSON.stringify(slugs.map((s) => `/slice/${s}/`)) && JSON.stringify(rail.codes) === JSON.stringify(slugs.map((_, i) => `7·S${i + 1}`))
        && JSON.stringify(rail.here) === '["/slice/stores/"]' && rail.active && rail.open && rail.after === '/plant/',
        `the rail lists the ${slugs.length} slices after the working city, 7·S1 to 7·S${slugs.length}, and marks /slice/stores as the page in its open band`, JSON.stringify(rail));
      const picks = await page.evaluate(() => [...document.querySelectorAll('.slice-picks a')].map((a) => [a.getAttribute('href'), a.getAttribute('aria-current')]));
      check(picks.length === slugs.length && picks.filter(([, c]) => c === 'page').map(([h]) => h).join() === '/slice/stores/', `a slice's page picks any of the ${slugs.length} and marks its own`, JSON.stringify(picks));
      const i = slugs.indexOf('stores');
      await mark(page);
      await page.click(`.crumb a[href="/slice/${slugs[i + 1]}/"]`);
      await page.waitForFunction((slug) => window.__sliceScene && window.__sliceScene.slug === slug, slugs[i + 1]);
      const next = { path: await at(page), kept: await kept(page), sh: await page.evaluate(() => document.querySelector('.crumb .sh').textContent.trim()) };
      check(next.path === `/slice/${slugs[i + 1]}/` && next.kept && next.sh === `SHEET 7 · SLICE ${i + 2} OF ${slugs.length}`, `NEXT walks /slice/stores to /slice/${slugs[i + 1]} in the family order without a page load`, JSON.stringify(next));
      await page.click(`.crumb a[href="/slice/stores/"]`);
      await page.waitForFunction(() => window.__sliceScene && window.__sliceScene.slug === 'stores');
      check((await at(page)) === '/slice/stores/', 'PREV walks back');
      const ends = [slugs[0], slugs.at(-1)].map((slug) => {
        const crumb = /<div class="crumb">([\s\S]*?)<\/div>/.exec(readFileSync(join(DIST, 'slice', slug, 'index.html'), 'utf8'))[1];
        return [/PREV · /.test(crumb), /NEXT · /.test(crumb)];
      });
      check(JSON.stringify(ends) === '[[false,true],[true,false]]', 'the first slice has no PREV and the last no NEXT', JSON.stringify(ends));
      await page.close();
    }
    {
      const page = await open(`/slice/${slugs[0]}/`);
      await sliceSettled(page);
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction((slug) => window.__sliceScene && window.__sliceScene.slug === slug, slugs[1]);
      const right = await at(page);
      await sliceSettled(page);
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction((slug) => window.__sliceScene && window.__sliceScene.slug === slug, slugs[0]);
      const left = await at(page);
      await sliceSettled(page);
      await page.keyboard.press('ArrowLeft');
      await page.waitForTimeout(400);
      check(right === `/slice/${slugs[1]}/` && left === `/slice/${slugs[0]}/` && (await at(page)) === left, `→ and ← walk the slices in the page's own order and stop at the first`, JSON.stringify({ right, left }));
      const subject = sliceModel(slugs[0]).layout.members.find((m) => m.kind === 'subject');
      await page.goto(`${origin}/slice/${slugs[0]}/?focus=${subject.n}`, { waitUntil: 'load' });
      await sliceSettled(page);
      await page.waitForTimeout(600);
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(600);
      check((await page.evaluate(() => location.pathname)) === `/slice/${slugs[0]}/`, 'with a pin held → stays on the slice: the keys are the model\'s');
      await page.close();
    }
    {
      const page = await open('/');
      const hub = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('.cards .card')];
        const gos = cards.map((c) => c.querySelector('a.card-go').getAttribute('href'));
        const mine = cards.filter((c) => c.querySelector('a.card-go').getAttribute('href').startsWith('/slice/'));
        return { hrefs: mine.map((c) => c.querySelector('a.card-go').getAttribute('href')), before: gos[gos.findIndex((h) => h.startsWith('/slice/')) - 1],
          pics: mine.flatMap((c) => [...c.querySelectorAll('.card-pic img')].map((i) => i.getAttribute('src'))) };
      });
      const want = manifest.slices.flatMap((r) => [`/${r.thumb.light}`, `/${r.thumb.dark}`]);
      const missing = want.filter((src) => !existsSync(join(DIST, src)));
      check(JSON.stringify(hub.hrefs) === JSON.stringify(slugs.map((s) => `/slice/${s}/`)) && hub.before === '/plant/' && JSON.stringify(hub.pics) === JSON.stringify(want) && missing.length === 0,
        `the index carries a card per slice after the working city's, each with its own picture in both themes`, JSON.stringify({ hub, missing }));
      await mark(page);
      await page.click('.cards a.card-go[href="/slice/lint/"]');
      await page.waitForFunction(() => window.__sliceScene && window.__sliceScene.slug === 'lint');
      check(await kept(page), 'a slice\'s card opens it without a page load');
      await page.close();
    }
    {
      // sheet 7's schedule names every published package, and each name is its way down
      const home = PACKAGE_HOMES.find((h) => h.slug === 'runtime');
      const page = await open(pageOf('7'));
      const links = await page.evaluate(() => [...document.querySelectorAll('table.schedule a.xref[data-slice]')].map((a) => `${a.dataset.slice}:${a.dataset.focus}`).sort());
      check(JSON.stringify(links) === JSON.stringify(PACKAGE_HOMES.map((h) => `${h.slug}:${h.n}`).sort()), `sheet 7's schedule links each of the ${PACKAGE_HOMES.length} published members to its slice`, JSON.stringify(links));
      await mark(page);
      await page.click(`table.schedule a.xref[data-slice="${home.slug}"][data-focus="${home.n}"]`);
      await page.waitForFunction(() => window.__sliceScene && window.__sliceScene.slug === 'runtime');
      await sliceSettled(page);
      const landed = { path: await at(page), kept: await kept(page), pinned: await page.evaluate(() => window.__sliceScene.pinned()) };
      check(landed.path === `/slice/runtime/?focus=${home.n}` && landed.kept && landed.pinned === String(home.n), `sheet 7's ${home.name} lands on /slice/runtime?focus=${home.n}, pinned, without a page load`, JSON.stringify(landed));
      // up from the slice's panel and down again from the city's, both routed
      await page.click('#cs-info a.xref[data-round="city"]');
      await page.waitForFunction(() => window.__cityScene && !window.__cityScene.plant);
      await settled(page);
      const up = { path: await at(page), kept: await kept(page), pinned: await page.evaluate(() => window.__cityScene.pinned()) };
      await page.click('#cs-info a.xref[data-slice]');
      await page.waitForFunction(() => window.__sliceScene && window.__sliceScene.slug === 'runtime');
      check(up.path === `/city/?focus=${home.n}` && up.kept && up.pinned === home.n && (await kept(page)) && (await at(page)) === `/slice/runtime/?focus=${home.n}`,
        `the slice's panel goes up to /city?focus=${home.n} and the city's comes back down, both routed`, JSON.stringify(up));
      await page.close();
    }
    {
      const page = await open('/city/');
      await settled(page);
      const group = await page.evaluate(() => [...document.querySelectorAll('.cs-parts details[data-group="slices"] a.pt')].map((a) => a.getAttribute('href')));
      check(JSON.stringify(group) === JSON.stringify(slugs.map((s) => `/slice/${s}/`)), `the city's members panel lists the ${slugs.length} slices`, JSON.stringify(group));
      await page.close();
    }
    {
      const home = PACKAGE_HOMES.find((h) => h.name === 'lit-ui-router');
      const page = await open(pageOf('2G'));
      const g = await page.evaluate(() => ({ rows: document.querySelectorAll('table.schedule a.xref[data-slice]').length, parts: document.querySelectorAll('.figure-wrap svg a.xref[data-slice]').length }));
      await mark(page);
      await page.click(`.figure-wrap svg a.xref[data-slice="${home.slug}"]`);
      await page.waitForFunction(() => window.__sliceScene && window.__sliceScene.slug === 'element');
      check(g.rows === PACKAGE_HOMES.length && g.parts === PACKAGE_HOMES.length && (await kept(page)) && (await at(page)) === `/slice/element/?focus=${home.n}`,
        `sheet 2G's schedule and its parts list each link ${PACKAGE_HOMES.length} packages to their slices, and a part's link is routed`, JSON.stringify(g));
      await page.goto(`${origin}/bricks/?focus=${home.name}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__bricksScene);
      await page.evaluate(() => window.__bricksScene.ready);
      await page.waitForTimeout(600);
      const brick = await page.evaluate(() => document.querySelector('#bk-info a.xref[data-slice], .bk-read a.xref[data-slice]')?.getAttribute('href'));
      check(brick === `/slice/element/?focus=${home.n}`, `the bricks' panel for ${home.name} links to its slice`, String(brick));
      await page.close();
    }
  }

  // ---- the builds: one model at a time, picked by name, its parts pinned through the url ----
  {
    const builtSettled = (page) => page.evaluate(async () => {
      await new Promise((r) => { const t = () => (window.__buildsScene ? r() : setTimeout(t, 50)); t(); });
      await window.__buildsScene.ready;
    });
    const [first, second] = BUILD_MODELS, last = BUILD_MODELS.at(-1);
    const partsOf = (m) => m.bricks.length + m.plates.length;
    const served = readFileSync(join(DIST, 'builds', 'index.html'), 'utf8');
    check(served.includes('<model-viewer id="bd-viewer"') && (served.match(/class="bd-pin/g) ?? []).length === BUILD_MODELS.reduce((a, m) => a + partsOf(m), 0)
      && (served.match(/<a href="\?build=[^"]+" data-build=/g) ?? []).length === BUILD_MODELS.length && served.includes('id="bd-model"'),
    `prerendered /builds carries the fragment, a pin per part of every build, ${BUILD_MODELS.length} picker links and the island`);

    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    page.on('pageerror', (e) => errors.push(`/builds: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' || /CONTEXT_LOST|WebGL: INVALID/.test(m.text())) errors.push(`/builds: ${m.text()}`); });
    const asked = [];
    page.on('request', (r) => asked.push(r.url()));
    await page.goto(`${origin}/builds/`, { waitUntil: 'load' });
    await builtSettled(page);
    await page.waitForLoadState('networkidle');
    const glbs = asked.filter((u) => /\.glb$/.test(u));
    check(glbs.length === 1 && glbs[0].endsWith(`/models/builds/${first.slug}.glb`), `/builds fetches ${first.slug}.glb alone`, glbs.join(', '));
    const opened = await page.evaluate(() => ({ build: window.__buildsScene.build(), clips: window.__buildsScene.animations(), pins: [...document.querySelectorAll('#bd-viewer .bd-pin:not([hidden])')].length }));
    check(opened.build === first.slug && JSON.stringify(opened.clips) === '["assemble"]' && opened.pins === partsOf(first), `/builds opens on build ${first.numeral}, ${first.name}, its clip and its ${partsOf(first)} pins`, JSON.stringify(opened));

    await page.click(`.bd-builds a[data-build="${second.slug}"]`);
    await page.waitForFunction((s) => new URLSearchParams(location.search).get('build') === s, second.slug);
    await page.evaluate(() => window.__buildsScene.settled());
    const picked = await page.evaluate(() => ({ src: window.__buildsScene.src(), who: document.querySelector('#bd-who').textContent,
      pins: [...document.querySelectorAll('#bd-viewer .bd-pin:not([hidden])')].length, chips: [...document.querySelectorAll('.bd-parts a.pt:not([hidden])')].length,
      current: document.querySelector('.bd-builds a[aria-current="true"]').getAttribute('data-build') }));
    check(picked.src.endsWith(`/models/builds/${second.slug}.glb`) && picked.current === second.slug && picked.pins === partsOf(second) && picked.chips === partsOf(second)
      && picked.who.startsWith(`${second.consumers} consumer`), `the picker swaps to build ${second.numeral}: its src, ?build=${second.slug}, its pins, chips and consumers`, JSON.stringify(picked));

    const brick = second.bricks.at(-1), plate = second.plates.at(-1);
    await page.click(`.bd-parts a.pt[data-build="${second.slug}"][data-focus="${brick.n}"]`);
    await page.waitForFunction((n) => new URLSearchParams(location.search).get('focus') === n, String(brick.n));
    const pinnedBrick = await page.evaluate(() => ({ pinned: window.__buildsScene.pinned(), build: new URLSearchParams(location.search).get('build'), read: document.querySelector('#bd-info').textContent }));
    check(pinnedBrick.pinned === String(brick.n) && pinnedBrick.build === second.slug && pinnedBrick.read.includes(brick.name), `a chip pins brick ${brick.n}, ?focus=${brick.n} beside ?build, and the reading names it`, JSON.stringify(pinnedBrick));
    await page.click(`.bd-parts a.pt[data-build="${second.slug}"][data-focus="${plate.letter}"]`);
    await page.waitForFunction((k) => new URLSearchParams(location.search).get('focus') === k, plate.letter);
    const pinnedPlate = await page.evaluate(() => ({ pinned: window.__buildsScene.pinned(), read: document.querySelector('#bd-info').textContent }));
    check(pinnedPlate.pinned === plate.letter && pinnedPlate.read.includes(`PLATE ${plate.letter}`) && pinnedPlate.read.includes(plate.range) && pinnedPlate.read.includes('Peered by'),
      `a chip pins plate ${plate.letter}, ${plate.name}: its range, its build and its peers`, JSON.stringify(pinnedPlate));

    const top = second.bricks.find((b) => b.on !== null) ?? second.bricks[0];
    const y = () => page.evaluate((k) => document.querySelector('#bd-viewer').queryHotspot(k).position.y, `hotspot-${second.slug}-${top.n}`);
    const seatedY = await y();
    await page.click('#bd-play');
    await page.waitForFunction(() => window.__buildsScene.time() === 0, null, { timeout: 8000 });
    const liftedY = await y();
    check(liftedY - seatedY > (top.lift / 40) * 1.4, `EXPLODE lifts brick ${top.n}'s pin by its clip, ${seatedY.toFixed(2)} → ${liftedY.toFixed(2)}`);

    await page.click(`.bd-builds a[data-build="${first.slug}"]`);
    await page.waitForFunction(() => !new URLSearchParams(location.search).has('build') && !new URLSearchParams(location.search).has('focus'));
    await page.evaluate(() => window.__buildsScene.settled());
    check(await page.evaluate(() => window.__buildsScene.build()) === first.slug, `picking ${first.name} again clears ?build and ?focus from the url`);
    await page.close();
  }
  {
    // the signals build is whichever one names signals and carries brick 9, read off sheet 2C rather than typed
    const deep = BUILD_MODELS.find((m) => m.words.split(' ').includes('signals') && m.bricks.some((b) => b.n === 9));
    if (!deep) throw new Error('check-scenes: no signals build with brick 9 to deep-link');
    const page = await open(`/builds/?build=${deep.slug}&focus=9`);
    await page.evaluate(async () => {
      await new Promise((r) => { const t = () => (window.__buildsScene ? r() : setTimeout(t, 50)); t(); });
      await window.__buildsScene.ready;
    });
    const s = await page.evaluate((slug) => ({ build: window.__buildsScene.build(), pinned: window.__buildsScene.pinned(), on: document.querySelector(`[slot="hotspot-${slug}-9"]`).classList.contains('on'),
      src: window.__buildsScene.src(), current: document.querySelector('.bd-builds a[aria-current="true"]').getAttribute('data-build') }), deep.slug);
    check(s.build === deep.slug && s.pinned === '9' && s.on && s.current === deep.slug && s.src.endsWith(`/models/builds/${deep.slug}.glb`), `/builds?build=${deep.slug}&focus=9 opens on ${deep.slug} with brick 9 pinned`, JSON.stringify(s));
    await page.close();
  }
  {
    const page = await open('/builds/', { viewport: { width: 390, height: 844 }, phone: true });
    await page.waitForFunction(() => window.__buildsScene);
    const row = await page.evaluate(() => {
      const nav = document.querySelector('.bd-builds'), links = [...nav.querySelectorAll('a')], r = nav.getBoundingClientRect();
      return { scroll: nav.scrollWidth > nav.clientWidth, rows: new Set(links.map((a) => Math.round(a.getBoundingClientRect().top))).size,
        inside: links.every((a) => { const b = a.getBoundingClientRect(); return b.left >= r.left - 0.5 && b.right <= r.right + 0.5; }), page: document.documentElement.scrollWidth, w: window.innerWidth };
    });
    check(!row.scroll && row.inside && row.rows > 1 && row.page <= row.w, `on a phone the picker wraps every build onto ${row.rows} rows inside its width and the page keeps its own (${row.page} ≤ ${row.w})`, JSON.stringify(row));
    await page.close();
  }

  // ---- the sheets' names: every number redirects to one, and every way across the set lands on one ----
  {
    // the edge's half: the rules the prerender wrote, in both spellings of each path
    const rules = new Map(readFileSync(join(DIST, '_redirects'), 'utf8').trim().split('\n').map((line) => line.split(' ')).map(([from, to, status]) => [from, `${to} ${status}`]));
    const spelled = sheetSpellings(SHEETS);
    const unruled = [...spelled].filter(([word, row]) => ['', '/'].some((slash) => rules.get(`/sheet/${word}${slash}`) !== `${href.sheet(row)} 302`)).map(([word]) => word);
    check(unruled.length === 0, `each of the ${spelled.size} numbers a sheet answers to, cased, lowercase or aliased, redirects 302 to its name`, unruled.join(', '));
    const unnamed = SHEETS.filter((row) => rules.get(href.sheet(row).slice(0, -1)) !== `${href.sheet(row)} 308` || !existsSync(join(DIST, href.sheet(row), 'index.html'))).map((row) => row.num);
    check(unnamed.length === 0 && SHEETS.every((row) => !existsSync(join(DIST, 'sheet', row.num))), `each of the ${SHEETS.length} sheets is one page under its name, its bare spelling a 308`, unnamed.join(', '));
    check(rules.get('/office') === `${pageOf('A2')} 302` && SHEETS.every((row) => existsSync(join(DIST, href.plate(row.num), 'index.html'))), '/office redirects to the survey office by name, and every bare plate keeps its number');

    // the client's half: this server keeps no _redirects, so each is the 404 page booting the client
    const [alias, aliased] = Object.entries(SHEET_ALIASES)[0];
    const at = (page) => page.evaluate(() => location.pathname + location.search);
    const on = (page, num) => page.waitForFunction((n) => document.querySelector('.crumb .sh')?.textContent.trim().split(' ')[1] === n && document.querySelector('.content section.sheet'), num, { timeout: 15000 });
    const landed = {};
    for (const [from, num] of [['/sheet/3A/', '3A'], ['/sheet/3a/', '3A'], [`/sheet/${alias}/`, aliased], ['/office/', 'A2']]) {
      const page = await browser.newPage();
      page.on('pageerror', (e) => errors.push(`${from}: ${e.message}`));
      await page.goto(`${origin}${from}?focus=12`, { waitUntil: 'load' });
      await on(page, num);
      landed[from] = await at(page);
      // /office is a state of its own, with no focus to hand on
      check(landed[from] === `${pageOf(num)}${from === '/office/' ? '' : '?focus=12'}`, `${from}?focus=12 lands on ${landed[from]}`);
      await page.close();
    }
    {
      const page = await browser.newPage();
      await page.goto(`${origin}/sheet/99/`, { waitUntil: 'load' });
      await page.waitForFunction(() => document.documentElement.dataset.boot !== undefined);
      await page.waitForTimeout(400);
      const miss = { path: await at(page), title: await page.title(), sheet: await page.evaluate(() => document.querySelector('section[id^="sheet-"]') === null) };
      check(miss.path === '/sheet/99/' && miss.title.startsWith('Not in the set') && miss.sheet, '/sheet/99, a number never drawn, is a miss and keeps its url', JSON.stringify(miss));
      await page.close();
    }

    // in the app: a mark set on the document outlives every move, so none of them loads a page
    const page = await open('/');
    const kept = () => page.evaluate(() => window.__named === true);
    await page.evaluate(() => {
      window.__named = true;
      window.__dirs = [];
      new MutationObserver(() => { const d = document.documentElement.dataset.atlasDir; if (d && window.__dirs.at(-1) !== d) window.__dirs.push(d); })
        .observe(document.documentElement, { attributes: true, attributeFilter: ['data-atlas-dir'] });
    });
    const dirs = () => page.evaluate(() => window.__dirs.splice(0).filter((d) => d !== 'none'));
    const move = async (what, act, num) => {
      await act();
      await page.waitForFunction((path) => location.pathname === path, pageOf(num), { timeout: 15000 });
      await on(page, num);
      check((await at(page)) === pageOf(num) && (await kept()), `${what} lands on ${pageOf(num)} without a page load`, await at(page));
      // the slide's snapshot is released before the next move, so each direction is read on its own
      await page.waitForFunction(() => document.documentElement.dataset.atlasDir === undefined);
    };
    await move('a card on the index', () => page.click(`a.card-go[href="${pageOf('3A')}"]`), '3A');
    await dirs();
    const lettered = await page.evaluate(() => ({ walk: [...document.querySelectorAll('.crumb a')].slice(1, 3).map((a) => a.textContent.trim()), also: [...document.querySelectorAll('.plate-data a[href^="/sheet/"]')].map((a) => a.textContent.trim()) }));
    const nameOf = (num) => `${num} ${SHEETS.find((row) => row.num === num).title.replace(/^THE /, '')}`;
    check(JSON.stringify(lettered) === JSON.stringify({ walk: [`PREV · ${nameOf('3')}`, `NEXT · ${nameOf('3B')}`], also: SHEETS.find((row) => row.num === '3A').refs.map(nameOf) }), `PREV, NEXT and SEE ALSO name each sheet beside its number: ${lettered.walk.join(', ')}`, JSON.stringify(lettered));
    await move('NEXT', () => page.click(`.crumb a[href="${pageOf('3B')}"]`), '3B');
    const next = await dirs();
    await move('PREV', () => page.click(`.crumb a[href="${pageOf('3A')}"]`), '3A');
    const prev = await dirs();
    await move('→', () => page.keyboard.press('ArrowRight'), '3B');
    const right = await dirs();
    await move('←', () => page.keyboard.press('ArrowLeft'), '3A');
    const left = await dirs();
    check(JSON.stringify([next, prev, right, left]) === '[["fwd"],["back"],["fwd"],["back"]]', 'NEXT and → slide forward, PREV and ← slide back', JSON.stringify([next, prev, right, left]));
    await move('the rail', () => page.evaluate((path) => document.querySelector(`nav.rail a[href="${path}"]`).click(), pageOf('7')), '7');
    const rail = await page.evaluate(() => [...document.querySelectorAll('nav.rail a[aria-current="page"]')].map((a) => [a.getAttribute('href'), a.querySelector('.n').textContent.trim()]));
    check(JSON.stringify(rail) === JSON.stringify([[pageOf('7'), '7']]), 'the rail marks the one sheet on screen, still under its number', JSON.stringify(rail));
    const xref = await page.evaluate(() => { const a = document.querySelector('.content a.xref[data-sheet]'); return { sheet: a.dataset.sheet, href: a.getAttribute('href'), title: a.title, text: a.textContent }; });
    const crossed = SHEETS.find((row) => row.slug === xref.sheet);
    check(xref.title === crossed?.title && /^(?:sheet|appendix)/i.test(xref.text), `a cross-reference reads ${xref.text} and is titled ${xref.title}`, JSON.stringify(xref));
    check(crossed && xref.href === href.sheet(crossed), `a cross-reference names its sheet, ${xref.href}`, JSON.stringify(xref));
    await move('a cross-reference in the notes', () => page.evaluate(() => document.querySelector('.content a.xref[data-sheet]').click()), crossed.num);
    // a link that still says the number is pushed under the name, so the page it was on stays one step back
    await move('a link that passes a number', () => page.evaluate(() => {
      const a = Object.assign(document.createElement('a'), { className: 'xref', href: '/sheet/3a/' });
      a.dataset.sheet = '3a';
      document.querySelector('.content .notes').append(a);
      a.click();
    }), '3A');
    await move('Back', () => page.goBack(), crossed.num);
    await move('Back again', () => page.goBack(), '7');
    await move('Forward', () => page.goForward(), crossed.num);
    await page.close();
  }

  // ---- the round trip: the served elements a boot kept, counted by lit-ui-router-ssr/testing ----
  {
    // the app's own install of the door sheet 11 draws; its helpers are self-contained, so their source is page script
    const appRequire = createRequire(join(ROOT, 'www/atlas.lit-ui-router.dev/app/package.json'));
    const { countRetained, stampServed } = await import(appRequire.resolve('lit-ui-router-ssr/testing'));
    for (const path of ['/', pageOf('7B'), pageOf('11'), '/city/', '/nope/']) {
      const page = await browser.newPage();
      page.on('pageerror', (e) => errors.push(`${path}: ${e.message}`));
      await page.addInitScript(`
        const stampServed = ${stampServed};
        window.__countRetained = ${countRetained};
        document.addEventListener('readystatechange', () => {
          if (document.readyState === 'interactive') window.__servedStamp = stampServed(document.body);
        });`);
      await page.goto(`${origin}${path}`, { waitUntil: 'load' });
      await page.waitForFunction(() => document.documentElement.dataset.boot !== undefined);
      const r = await page.evaluate(() => ({ boot: document.documentElement.dataset.boot, ...window.__countRetained(window.__servedStamp) }));
      check(r.boot === 'adopted:matched' && r.removed === 0 && r.served > 0,
        `${path} boots ${r.boot} and keeps every one of its ${r.served} served elements (${r.added} added beside them)`, JSON.stringify(r));
      await page.close();
    }
  }

  // ---- the route status: ui-router-effect's pendingRef and errorRef on the shell, a fragment slowed then refused ----
  {
    const manifest = JSON.parse(readFileSync(join(PUBLIC, 'manifest.json'), 'utf8'));
    const row = manifest.sheets.find((sheet) => sheet.num === '7');
    const target = href.sheet(row);
    // core's defaultErrorHandler logs the refused resolve; that line is the point, not a finding
    const failing = async ({ theme = 'light', phone = false } = {}) => {
      const page = await browser.newPage(phone
        ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
        : { viewport: { width: 1400, height: 1000 } });
      page.on('pageerror', (e) => errors.push(`route status: ${e.message}`));
      await page.emulateMedia({ colorScheme: theme });
      await page.route((url) => url.pathname === `/${row.file.replace(/\.html$/, '')}`, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 700));
        await route.fulfill({ status: 404, body: 'refused by the check' });
      });
      await page.goto(`${origin}/`, { waitUntil: 'load' });
      await page.waitForFunction(() => document.documentElement.dataset.boot !== undefined);
      await page.locator(`a.card-go[href="${target}"]`).first().click();
      await page.waitForSelector('.route-status.is-pending');
      const pending = await page.evaluate(() => document.querySelector('.route-status')?.textContent.trim());
      await page.waitForSelector('.route-status.is-error');
      const failed = await page.evaluate(() => ({
        text: document.querySelector('.route-status')?.textContent.replace(/\s+/g, ' ').trim(),
        again: document.querySelector('.route-status a')?.getAttribute('href'),
        path: location.pathname,
        cards: document.querySelectorAll('article.card').length,
      }));
      return { page, pending, failed };
    };
    const { page, pending, failed } = await failing();
    check(pending === `LOADING SHEET ${row.num}…`, `a slow fragment names the page coming: ${pending}`);
    check(failed.text.startsWith(`SHEET ${row.num} DID NOT LOAD — `) && failed.text.endsWith('TRY AGAIN')
      && failed.again === target && failed.path === '/' && failed.cards > 0,
      `a refused fragment names the page that did not load, links it again, and the gallery stays: ${failed.text}`, JSON.stringify(failed));
    if (shots) await page.screenshot({ path: join(shots, 'status-error-light.png') });
    await page.unroute(() => true);
    await page.locator('.route-status a').click();
    await page.waitForSelector('.route-status', { state: 'detached' });
    await page.waitForSelector('.content .sheet');
    const again = await page.evaluate(() => ({ head: document.querySelector('.sheet-head .shno')?.textContent.trim(), path: location.pathname }));
    check(again.head?.includes(row.num) && again.path === target, `TRY AGAIN lands on ${target} and the line clears`, JSON.stringify(again));
    await page.close();
    if (shots) {
      const dark = await failing({ theme: 'dark' });
      await dark.page.screenshot({ path: join(shots, 'status-error-dark.png') });
      await dark.page.close();
      const phone = await failing({ phone: true });
      await phone.page.screenshot({ path: join(shots, 'status-error-phone.png') });
      await phone.page.close();
    }
  }

  // ---- the artifact: the gallery and the colophon offline, every plate a link to the live site ----
  if (artifact) {
    const file = join(OUT, 'app', 'dist-artifact', 'index.html');
    if (!existsSync(file)) throw new Error('check-scenes: no artifact build — run `npm --prefix www/atlas.lit-ui-router.dev/app run build:artifact`, or pass --no-artifact');
    const size = statSync(file).size;
    check(size <= 8 * 1024 * 1024 && !readFileSync(file, 'utf8').includes('data:model/gltf-binary'), `the artifact is ${(size / 1048576).toFixed(2)} MB, inside 8 MB, with no model inlined`);
    const manifest = JSON.parse(readFileSync(join(PUBLIC, 'manifest.json'), 'utf8'));
    const rows = manifest.sheets.length + manifest.appendix.length + manifest.extras.length + manifest.slices.length;
    const page = await browser.newPage();
    page.on('pageerror', (e) => errors.push(`artifact: ${e.message}`));
    // the Google Fonts stylesheet is the one origin the host serves; everything else leaving the file is a finding
    const left = [];
    page.on('request', (r) => { if (!/^(?:file|data):|^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//.test(r.url())) left.push(r.url()); });
    await page.addInitScript(() => {
      window.__fetches = 0;
      const own = window.fetch;
      window.fetch = (...args) => { window.__fetches += 1; return own(...args); };
    });
    await page.route(/^https?:/, (route) => route.abort());
    const at = async (hash) => {
      await page.goto(`file://${resolve(file)}${hash}`);
      await page.waitForSelector('.content .sheet');
    };
    await at('#/');
    await page.waitForSelector('article.card');
    const g = await page.evaluate(() => ({
      cards: document.querySelectorAll('article.card').length,
      pics: [...document.querySelectorAll('.card-pic img')].every((img) => img.src.startsWith('data:image/webp')),
      out: [...document.querySelectorAll('a.card-go')].every((a) => a.href.startsWith('https://atlas.lit-ui-router.dev/') && a.target === '_blank'),
      first: document.querySelector('a.card-go')?.getAttribute('href'),
    }));
    check(g.cards === rows && g.pics, `#/ in the artifact draws every card, ${rows}, each picture a data: url`, JSON.stringify(g));
    check(g.out && g.first === `https://atlas.lit-ui-router.dev${href.sheet(manifest.sheets[0])}`, `every card in the artifact links out to the live site, ${g.first}`, JSON.stringify(g));
    await at('#/about');
    const about = await page.evaluate(() => ({ hash: location.hash, head: document.querySelector('.sheet-head .shno')?.textContent.trim(), live: !!document.querySelector('.prose a[href="https://atlas.lit-ui-router.dev/"]') }));
    check(about.hash === '#/about' && about.head === 'COLOPHON' && about.live, '#/about in the artifact renders the colophon and names the live site', JSON.stringify(about));
    const last = BUILD_MODELS.at(-1);
    await at(`#/builds?build=${last.slug}`);
    await page.waitForFunction(() => location.hash === '#/');
    check(await page.evaluate(() => document.querySelectorAll('article.card').length) === rows, `#/builds?build=${last.slug} in the artifact lands on the gallery at #/`);
    const fetches = await page.evaluate(() => window.__fetches);
    check(fetches === 0 && left.length === 0, 'the artifact calls no fetch and requests nothing outside the file', JSON.stringify({ fetches, left }));
    await page.close();
  }

  check(errors.length === 0, 'no page errors and no WebGL errors', errors.join(' | '));
} finally {
  await browser.close();
  server.close();
}
console.log(`check-scenes: ${held} checks hold`);
