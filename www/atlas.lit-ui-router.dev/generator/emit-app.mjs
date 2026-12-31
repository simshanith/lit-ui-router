// EMIT-APP — the drawing set, cut into fragments a router can mount.
//
// `www/atlas.lit-ui-router.dev/app/` is the drawing set as a lit-ui-router
// single-page app, and this module is the seam: it writes one CHROME-LESS
// fragment per sheet plus a manifest, so nothing in the app is transcribed by
// hand. Every string here comes out of the same sheet objects build.mjs
// already renders.
//
// Written, relative to build.mjs's OUT argument (the repo's www/atlas.lit-ui-router.dev/):
//   app/public/sheets/<id>.html   one fragment per sheet
//   app/public/sheets/city.html   the app-only 3D plates (city, plant, bricks, builds), same treatment
//   app/public/models/bricks.glb  sheet 2's seated model, the app-only bricks plate's glTF binary
//   app/public/models/builds/<slug>.glb  each of sheet 2C's builds, for the builds plate (builds-glb.mjs)
//   app/public/models/city.glb    sheet 7's city as measured, for the 3D city plate (city-glb.mjs)
//   app/public/models/city-tests.glb   its spec files, a block each, for the same plate's TESTS switch
//   app/public/models/plant.glb   the same city crowned by its working plants, for the working twin
//   app/public/models/slices/<slug>.glb  sheet 7's city cut to one family, its subjects opened into rooms (slice-glb.mjs)
//   app/public/sheets/slice-<slug>.html  each slice's fragment (slice-scene.mjs)
//   app/public/sheets/atlas.css   the shared sheet chrome, lifted from chrome.mjs
//   app/public/manifest.json      one row per sheet + the `extras` rows + the cover
//   app/public/favicon.svg        the client's logo, the tab's icon (generator/brand.mjs)
// Read, not written: app/public/thumbs/<id>.webp — generator/thumbs.mjs draws
// those (the 3D cards' from the built app), and a card with no picture stops
// the build here.
//   app/src/generated/city-init.js  the city plates' wiring around <model-viewer>
//   app/src/generated/bricks-init.js  the bricks plate's wiring around <model-viewer>
//   app/src/generated/builds-init.js  the builds plate's wiring around <model-viewer>
//   app/src/generated/icons.js      the icon sprite and key-id table (icons.mjs)
//   app/src/generated/plate-page.js the bare plate's two inline scripts and the lanes' cytoscape url
//   app/src/generated/tokens.js     the color tokens parsed out of chrome.mjs, their roles and the guard's ratios
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CSS, DATE, FILL_SCRIPT, PLATE_END_SCRIPT, TOTAL, chipBreaks, plateRatio, sheetSection } from './chrome.mjs';
import { CITY_INIT_DTS, CITY_META, PLANT_META, cityInitModule, cityMarkup, plantMarkup } from './city-scene.mjs';
import { BRICKS_GLB, BRICKS_INIT_DTS, BRICKS_META, bricksGlb, bricksInitModule, bricksMarkup } from './brick-scene.mjs';
import { BUILDS_INIT_DTS, BUILDS_META, buildsGlbs, buildsInitModule, buildsMarkup } from './builds-scene.mjs';
import { CITY_GLB, PLANT_GLB, TESTS_GLB, cityModel } from './city-glb.mjs';
import { SLICE_GLB_DIR, sliceGlbs } from './slice-glb.mjs';
import { PACKAGE_HOMES, SLICE_INIT_DTS, SLICE_METAS, sliceInitModule, sliceMarkup } from './slice-scene.mjs';
import { ICONS_DTS, iconsModule } from './icons.mjs';
import { BRAND_DTS, brandModule, faviconSvg } from './brand.mjs';
import { CYTOSCAPE_URL } from './pipeline-graph.mjs';
import { assertLabels, labelsFor } from './labels.mjs';
import { TOKENS_DTS, assertColor, colorTable, tokensModule } from './check-color.mjs';
import { cityHero } from './sheet7.mjs';
import { THUMB_DIR, thumbPaths } from './thumb-spec.mjs';
// The app's one base constant (node strips the types). Fragment hrefs are
// absolute so a prerendered page links correctly before any JS runs.
import { BASE, href, RETIRED_SLUGS, SHEET_ALIASES, slugOfTitle } from '../app/src/routes.ts';

const GEN = new URL('.', import.meta.url).pathname;

// --- which generator module draws which sheet ------------------------------
// The plate list below is derived by walking these entry modules' imports, so
// a sheet that starts reading a new census plate says so without an edit here.
const MODULE = {
  '1': 'sheet1.mjs', '1A': 'sheet1a.mjs', '1i': 'sheet1i.mjs', '2': 'sheet2.mjs', '2A': 'sheet2a.mjs', '2B': 'sheet2b.mjs', '2C': 'sheet2c.mjs', '2E': 'sheet2e.mjs', '2F': 'sheet2f.mjs', '2G': 'sheet2g.mjs',
  '3': 'sheet3.mjs', '3A': 'sheet3a.mjs', '3B': 'sheet3b.mjs', '4': 'sheet4.mjs',
  '5': 'sheet5.mjs', '6': 'sheet6.mjs', '7': 'sheet7.mjs', '7A': 'sheet7a.mjs',
  '7B': 'sheet7b.mjs', '8': 'sheet8.mjs', '9': 'sheet9.mjs', '10': 'sheet10.mjs',
  '11': 'sheet11.mjs', '12': 'sheet12.mjs', '12i': 'sheet12i.mjs',
  '13': 'sheet13.mjs', '14': 'sheet14.mjs',
  A1: 'sheetA1.mjs', A2: 'sheetA2.mjs', A2i: 'pipeline-graph.mjs', A3: 'sheetA3.mjs', A4: 'sheetA4.mjs', A5: 'sheetA5.mjs', A6: 'sheetA6.mjs',
};

// chrome.mjs is read by every sheet (the title block dates itself off
// census-files.json); listing it 21 times would say nothing, so it is cut.
const NOT_A_PLATE_SOURCE = new Set(['chrome.mjs']);

const PLATE_RE = /\.\.\/data\/((?:census|survey)-[a-z0-9-]+\.json)/g;
const IMPORT_RE = /from '\.\/([a-z0-9-]+\.mjs)'/g;

function platesOf(entry) {
  if (!entry) return [];
  const seen = new Set();
  const plates = new Set();
  const walk = (file) => {
    if (seen.has(file) || NOT_A_PLATE_SOURCE.has(file)) return;
    seen.add(file);
    const src = readFileSync(join(GEN, file), 'utf8');
    for (const m of src.matchAll(PLATE_RE)) plates.add(m[1]);
    for (const m of src.matchAll(IMPORT_RE)) walk(m[1]);
  };
  walk(entry);
  return [...plates].sort();
}

// --- altitude order: 1, 1i, 2, 2A, 2B, 3, 3A, ... 12, 12i, 13, then A1, A2 --
export function bySheet(a, b) {
  const na = Number.parseInt(a, 10);
  const nb = Number.parseInt(b, 10);
  // A letter-FIRST id is an appendix plate ('A1'): it parses to NaN and sorts
  // after every numbered one, so a cross-reference list ends with the appendix
  // rather than putting it wherever NaN happens to land.
  const xa = Number.isNaN(na), xb = Number.isNaN(nb);
  if (xa !== xb) return xa ? 1 : -1;
  if (!xa && na !== nb) return na - nb;
  return String(a).localeCompare(String(b));
}

// --- the sheets' names in a url ---------------------------------------------
/**
 * Each sheet's slug by its number. The build stops on a slug two sheets share,
 * on one that reads as a sheet number or an alias, and on one that differs from
 * the checked-in manifest's with no row in routes.ts `RETIRED_SLUGS`: a retitled
 * sheet keeps its old address answering.
 */
function slugsOf(sheets, manifestFile) {
  const slugs = new Map(), taken = new Map();
  for (const { num } of sheets) taken.set(String(num).toLowerCase(), `sheet ${num}'s number`);
  for (const alias of Object.keys(SHEET_ALIASES)) taken.set(alias.toLowerCase(), `the alias ${alias}`);
  for (const { num, title } of sheets) {
    const slug = slugOfTitle(title);
    if (!slug) throw new Error(`sheet ${num}: the title ${JSON.stringify(title)} has no slug`);
    if (taken.has(slug)) throw new Error(`sheet ${num}: its slug ${slug} is ${taken.get(slug)}`);
    taken.set(slug, `sheet ${num}'s slug`);
    slugs.set(String(num), slug);
  }
  for (const [slug, num] of Object.entries(RETIRED_SLUGS)) {
    if (taken.has(slug)) throw new Error(`RETIRED_SLUGS: ${slug} is ${taken.get(slug)}`);
    if (!slugs.has(num)) throw new Error(`RETIRED_SLUGS: ${slug} names sheet ${num}, which is not in the set`);
  }
  if (existsSync(manifestFile)) {
    const last = JSON.parse(readFileSync(manifestFile, 'utf8'));
    for (const { num, slug } of [...last.sheets, ...last.appendix]) {
      if (!slug || slug === slugs.get(num) || RETIRED_SLUGS[slug] === num) continue;
      throw new Error(`sheet ${num}: its slug was ${slug} and is ${slugs.get(num) ?? 'gone'} — add \`'${slug}': '${num}'\` to RETIRED_SLUGS in app/src/routes.ts, so the old address redirects`);
    }
  }
  return slugs;
}

// --- cross-sheet references -------------------------------------------------
// "sheet 2", "sheets 7–10", "sheets 8, 9 and 10" — the prose's own index.
// Appendix ids are letter-FIRST ('A1'), so the token allows a leading letter
// and the phrase allows the word "appendix". `expand()` still filters every
// token against the known ids, so a stray "sheet 99" links nothing.
const REF_RE =
  /\b(?:sheets?|appendix|appendices)\b\s+([A-Za-z]?\d+[A-Za-z]?(?:\s*(?:,|and|&|–|—|-|to)\s*[A-Za-z]?\d+[A-Za-z]?)*)/gi;
const TOKEN_RE = /[A-Za-z]?\d+[A-Za-z]?/g;

// A run like "7–10" is a range only when both ends are plain numbers.
function expand(run, known) {
  const tokens = run.match(TOKEN_RE) ?? [];
  const dashed = /–|—|(?<=\d)\s*-\s*(?=\d)|\bto\b/.test(run);
  const out = [];
  if (dashed && tokens.length === 2 && /^\d+$/.test(tokens[0]) && /^\d+$/.test(tokens[1])) {
    for (let n = Number(tokens[0]); n <= Number(tokens[1]); n += 1) out.push(String(n));
  } else {
    out.push(...tokens);
  }
  return out.filter((t) => known.has(t.toUpperCase()));
}

// --- the one safe way to rewrite text inside emitted HTML -------------------
// Split into tags and text, transform TEXT ONLY, and never inside a script,
// style, svg or an anchor. Attribute values are part of a tag chunk here, so
// an aria-label reading "Sheet 12" is never turned into markup.
const SKIP_INSIDE = new Set(['script', 'style', 'svg', 'a']);

function linkRefs(html, self, byUpper, named) {
  const parts = html.split(/(<[^>]*>)/);
  const stack = [];
  const refs = new Set();
  const out = parts.map((part) => {
    if (part.startsWith('<')) {
      const close = /^<\/([a-zA-Z][a-zA-Z0-9]*)/.exec(part);
      if (close) {
        const i = stack.lastIndexOf(close[1].toLowerCase());
        if (i !== -1) stack.splice(i);
        return part;
      }
      const open = /^<([a-zA-Z][a-zA-Z0-9]*)/.exec(part);
      if (open && !part.endsWith('/>')) stack.push(open[1].toLowerCase());
      return part;
    }
    if (!part || stack.some((t) => SKIP_INSIDE.has(t))) return part;
    return part.replace(REF_RE, (match, run) => {
      const hits = expand(run, byUpper)
        .map((t) => byUpper.get(t.toUpperCase()))
        .filter((n) => n !== self);
      if (hits.length === 0) return match;
      for (const n of hits) refs.add(n);
      // One anchor over the whole phrase, pointed at its first sheet: the
      // prose reads "sheets 7–10", not four separate links. The title names that sheet.
      const { slug, title } = named.get(hits[0]);
      return `<a class="xref" data-sheet="${slug}" href="${href.sheet({ num: hits[0], slug })}" title="${title}">${match}</a>`;
    });
  });
  return { html: chipBreaks(out.join('')), refs: [...refs].sort(bySheet) };
}

// --- the issue log ----------------------------------------------------------
// The sheets describe their present state only; the set's revision record is
// www/atlas.lit-ui-router.dev/HISTORY.md, and the log is parsed out of it at BUILD time so the app
// ships JSON rather than fetching the markdown. One entry per `### REV X` under
// a `## <sheet>` heading, carrying that rev's opening clause.
const HISTORY = readFileSync(new URL('../HISTORY.md', import.meta.url), 'utf8');
const untag = (html) => html.replace(/<[^>]*>/g, '');
function firstClause(desc) {
  const text = untag(desc).replace(/\s+/g, ' ').trim();
  const cuts = [' — ', '; ', ' · '].map((sep) => text.indexOf(sep, 40)).filter((i) => i !== -1 && i < 180);
  if (cuts.length > 0) return text.slice(0, Math.min(...cuts));
  if (text.length <= 180) return text;
  return `${text.slice(0, text.lastIndexOf(' ', 180))}…`;
}

/**
 * `## Sheet 3B — THE WATCHED CITY` → `3B`; the city plate files under `city`, its working twin under `plant`.
 * A record heading under an aliased id (routes.ts `SHEET_ALIASES`) files
 * under the plate it resolves to.
 */
function historySheetNum(heading) {
  const sheet = /^Sheet\s+([0-9]+[A-Za-z]?|[A-Z][0-9]+[A-Za-z]?)\s+—/.exec(heading);
  if (sheet) return SHEET_ALIASES[sheet[1]] ?? sheet[1];
  if (/^City\b/.test(heading)) return 'city';
  if (/^Plant\b/.test(heading)) return 'plant';
  return '';
}

/** The revision's own words: the resolved `sub` clause where the record gives one. */
function historyDesc(body) {
  const blocks = [];
  let current = null;
  let resolved = false;
  for (const raw of body.split('\n')) {
    const line = raw.startsWith('> ') ? raw.slice(2) : raw === '>' ? '' : null;
    if (line === null) {
      if (current) { blocks.push({ text: current.join(' ').trim(), resolved }); current = null; }
      if (/resolved\s*→/.test(raw)) resolved = true;
      continue;
    }
    if (line.startsWith('```')) continue;
    if (!current) current = [];
    current.push(line);
  }
  if (current) blocks.push({ text: current.join(' ').trim(), resolved });
  const pick = blocks.find((b) => b.resolved) ?? blocks[0];
  if (!pick) return '';
  // the rev head is printed by the log itself, so the clause drops its own prefix
  return pick.text.replace(/^REV\s+[0-9A-Z]+(?:\s+corrected)?(?:\s+\d{4}-\d{2}-\d{2})?\s*[:—-]?\s*/i, '');
}

/** Every rev the frozen record carries, as log entries — dated newest first. */
function issueLogOf(rows) {
  const byNum = new Map(rows.map((r) => [r.num.toUpperCase(), r]));
  const entries = [];
  for (const section of HISTORY.split(/^## /m).slice(1)) {
    const heading = section.slice(0, section.indexOf('\n')).trim();
    const row = byNum.get(historySheetNum(heading).toUpperCase());
    if (!row) continue;
    for (const part of section.split(/^### /m).slice(1)) {
      const head = /^REV\s+([0-9A-Z]+(?:\s+corrected)?)\s*(?:—([^\n]*))?/.exec(part);
      if (!head) continue;
      const date = /(\d{4}-\d{2}-\d{2})/.exec(head[2] ?? '');
      const desc = historyDesc(part.slice(part.indexOf('\n') + 1));
      if (!desc) continue;
      entries.push({ date: date ? date[1] : '', num: row.num, head: row.head,
        title: row.title, rev: head[1], desc: firstClause(desc) });
    }
  }
  // each 3D plate seats after the last sheet of its own group, in the manifest's order
  const SEAT = { city: '7B·', plant: '7B··', bricks: '2B·', builds: '2C·' };
  const order = (a, b) => bySheet(SEAT[a.num] ?? a.num, SEAT[b.num] ?? b.num);
  const dated = entries.filter((e) => e.date)
    .sort((a, b) => b.date.localeCompare(a.date) || order(a, b) || b.rev.localeCompare(a.rev));
  const undated = entries.filter((e) => !e.date).sort((a, b) => order(a, b) || a.rev.localeCompare(b.rev));
  return [...dated, ...undated];
}

// The interactive lanes pull cytoscape off a CDN on their standalone
// pages. The app bundles it instead, so the tag is cut here and the manifest
// records the need — see www/atlas.lit-ui-router.dev/app/src/fragment.ts for why an inserted
// <script> would not have run anyway.
const CDN_SCRIPT = /\s*<script defer src="https:\/\/cdnjs\.cloudflare\.com\/[^"]*"><\/script>/g;

// The bare plate page (app/prerender.ts) carries the same two inline scripts
// the standalone pages do and the lanes' cytoscape tag; they ride as data so
// chrome.mjs stays the one source and the app's typecheck sees a declaration.
const PLATE_PAGE_GENERATED =
  '// GENERATED by www/atlas.lit-ui-router.dev/generator/emit-app.mjs from generator/chrome.mjs — do not edit.\n';
const platePageModule = () =>
  PLATE_PAGE_GENERATED +
  `export const PLATE_END_SCRIPT = ${JSON.stringify(PLATE_END_SCRIPT)};\n` +
  `export const FILL_SCRIPT = ${JSON.stringify(FILL_SCRIPT)};\n` +
  `export const CYTOSCAPE_URL = ${JSON.stringify(CYTOSCAPE_URL)};\n`;
const PLATE_PAGE_DTS =
  PLATE_PAGE_GENERATED +
  '/** Marks a scrolled plate\'s end so the SCROLL → fade clears the drawing. */\n' +
  'export declare const PLATE_END_SCRIPT: string;\n' +
  '/** Answers every `.fill` button: fullscreen, or the is-filled overlay. */\n' +
  'export declare const FILL_SCRIPT: string;\n' +
  '/** The cytoscape build the lanes call, off cdnjs. */\n' +
  'export declare const CYTOSCAPE_URL: string;\n';

// the cover's key image, tagged with its own viewBox ratio: an inline SVG
// letterboxes under max-height, so index.html's contain cap spends itself on
// max-width instead — the same rule the plates use.
function heroPlate() {
  const svg = cityHero();
  const ar = plateRatio(svg);
  return ar ? svg.replace('<svg ', `<svg style="--plate-ar:${ar}" `) : svg;
}

/**
 * @param {object} args
 * @param {Array<object>} args.sheets      the SVG sheets, in build.mjs's order
 * @param {Array<object>} args.appendix    the appendix plates — letter-prefixed
 *        ids, OUTSIDE the ascent, emitted into `manifest.appendix`
 * @param {Array<[object, () => string]>} args.interactive sheet + its own renderer
 * @param {Array<[object, () => string]>} args.appendixInteractive the same, for
 *        an appendix lane — emitted into `manifest.appendix` beside its plate
 * @param {string} args.outDir             build.mjs's OUT argument
 * @param {Record<string, {scale: string, verdict: string}>} args.index the gallery
 *        index table — CANONICAL for a row's altitude wording and its fit verdict
 * @param {Record<string, string>} args.cover the cover's own rendered HTML
 * @returns {number} fragments written (sheets + extras)
 */
export function emitApp({ sheets, appendix = [], interactive, appendixInteractive = [], outDir, index, cover }) {
  const rows = [...sheets.map((s) => [s, null]), ...interactive].sort(([a], [b]) =>
    bySheet(a.num, b.num),
  );
  const appRows = [...appendix.map((s) => [s, null]), ...appendixInteractive].sort(([a], [b]) =>
    bySheet(a.num, b.num),
  );
  // Cross-references resolve across BOTH sets: sheet 13's notes may point at A1,
  // and A1's notes point back at 7, 7B and 13.
  const byUpper = new Map(
    [...rows, ...appRows].map(([s]) => [String(s.num).toUpperCase(), String(s.num)]),
  );

  const publicDir = join(outDir, 'app', 'public');
  const slugs = slugsOf([...rows, ...appRows].map(([s]) => s), join(publicDir, 'manifest.json'));
  const named = new Map([...rows, ...appRows].map(([s]) => [String(s.num), { slug: slugs.get(String(s.num)), title: s.title }]));
  const sheetsDir = join(publicDir, 'sheets');
  mkdirSync(sheetsDir, { recursive: true });
  writeFileSync(join(sheetsDir, 'atlas.css'), `${CSS}\n`);

  // EVERY CARD CARRIES A PICTURE. The pictures are drawn by generator/thumbs.mjs
  // against the built app's bare plates under app/dist/plate/ and its 3D pages,
  // so a NEW plate takes build, app build, thumbs, build, app build. Nothing here draws them — this only refuses
  // to emit a manifest that would leave a card blank.
  const thumbsDir = join(publicDir, THUMB_DIR);
  const thumbFor = (id) => {
    const paths = thumbPaths(id);
    for (const file of [paths.light, paths.dark]) {
      if (existsSync(join(publicDir, file))) continue;
      throw new Error(
        `${id}: no card picture at app/public/${file} — run ` +
          `\`node www/atlas.lit-ui-router.dev/generator/thumbs.mjs <outdir>\`, then build.mjs again`,
      );
    }
    return paths;
  };
  if (!existsSync(thumbsDir))
    throw new Error(
      `no card pictures at ${thumbsDir} — run \`node generator/thumbs.mjs <outdir>\` once, then build.mjs again`,
    );

  const rowFor = ([sheet, render]) => {
    const id = String(sheet.num).toLowerCase();
    const source = render ? render() : sheetSection(sheet);
    const needsCytoscape = source.includes('cdnjs.cloudflare.com/ajax/libs/cytoscape');
    const { html, refs } = linkRefs(source.replace(CDN_SCRIPT, ''), String(sheet.num), byUpper, named);
    writeFileSync(join(sheetsDir, `${id}.html`), `${html.trim()}\n`);
    return {
      id,
      num: String(sheet.num),
      slug: slugs.get(String(sheet.num)),
      title: sheet.title,
      sub: sheet.sub ?? '',
      caption: sheet.caption ?? '',
      // The index's ALTITUDE wording is canonical; a sheet's own `scale` is
      // the fallback for a row the table does not carry.
      scale: index[String(sheet.num)]?.scale ?? sheet.scale ?? '',
      verdict: index[String(sheet.num)]?.verdict ?? '',
      form: sheet.form ?? '',
      // FORM, split into keys — the phrase stays readable, these are indexed
      labels: labelsFor(sheet.num),
      rev: sheet.rev ?? 'A',
      file: `sheets/${id}.html`,
      interactive: Boolean(render),
      needsCytoscape,
      plates: platesOf(MODULE[String(sheet.num)]),
      // the card's picture of the plate, one file per theme
      thumb: thumbFor(id),
      refs,
    };
  };
  const manifest = rows.map(rowFor);
  const appManifest = appRows.map(rowFor);

  // EXTRAS — the 3D plates: the city, its working twin, sheet 2's model and sheet 2C's builds, which
  // only the app draws. None has a sheet number, so all are kept OUT of
  // `sheets`: the reel walk, the ascent order and the sheet mount all read that
  // array and must not see them. Each plate's wiring is an ES module rather than an
  // inline script: the app's runScripts() cannot run a <script type="module"> it inserts.
  const scenes = [[CITY_META, cityMarkup()], [PLANT_META, plantMarkup()], [BRICKS_META, bricksMarkup()], [BUILDS_META, buildsMarkup()]].map(([meta, markup]) => {
    const linked = linkRefs(markup, '', byUpper, named);
    writeFileSync(join(sheetsDir, `${meta.id}.html`), `${linked.html.trim()}\n`);
    return [meta, linked.refs];
  });
  const generatedDir = join(outDir, 'app', 'src', 'generated');
  mkdirSync(generatedDir, { recursive: true });
  // one init module wires both plates: each fragment's island carries its own data
  writeFileSync(join(generatedDir, 'city-init.js'), cityInitModule());
  writeFileSync(join(generatedDir, 'city-init.d.ts'), CITY_INIT_DTS);
  writeFileSync(join(generatedDir, 'bricks-init.js'), bricksInitModule());
  writeFileSync(join(generatedDir, 'bricks-init.d.ts'), BRICKS_INIT_DTS);
  writeFileSync(join(generatedDir, 'builds-init.js'), buildsInitModule());
  writeFileSync(join(generatedDir, 'builds-init.d.ts'), BUILDS_INIT_DTS);
  mkdirSync(join(publicDir, 'models'), { recursive: true });
  writeFileSync(join(publicDir, BRICKS_GLB), bricksGlb());
  mkdirSync(join(publicDir, 'models', 'builds'), { recursive: true });
  for (const [path, glb] of buildsGlbs()) writeFileSync(join(publicDir, path), glb);
  writeFileSync(join(publicDir, CITY_GLB), cityModel({ plant: false }).glb);
  writeFileSync(join(publicDir, TESTS_GLB), cityModel({ plant: false, tests: true }).glb);
  writeFileSync(join(publicDir, PLANT_GLB), cityModel({ plant: true }).glb);
  // SLICES: sheet 7's city cut to one family of published packages a page. Each carries a card and a
  // rail entry after the city's; none has a sheet number, an index row or a record heading, so they
  // ride their own array, outside `sheets` and `extras`.
  const slices = SLICE_METAS.map((meta) => {
    const linked = linkRefs(sliceMarkup(meta.slug), '', byUpper, named);
    writeFileSync(join(sheetsDir, `${meta.id}.html`), `${linked.html.trim()}\n`);
    return {
      id: meta.id,
      slug: meta.slug,
      title: meta.title,
      sub: meta.sub,
      rev: meta.rev,
      shno: meta.head,
      code: meta.code,
      scale: meta.scale,
      caption: meta.caption,
      // a slice is the city's own form, cut: it answers the index's keys as the city does
      labels: labelsFor('city'),
      thumb: thumbFor(meta.id),
      file: `sheets/${meta.id}.html`,
      // the published packages the slice opens, each under its sheet 7 number: `/package/<name>` lands on it
      packages: PACKAGE_HOMES.filter((home) => home.slug === meta.slug).map(({ name, n }) => ({ name, n })),
      refs: linked.refs,
    };
  });
  writeFileSync(join(generatedDir, 'slice-init.js'), sliceInitModule());
  writeFileSync(join(generatedDir, 'slice-init.d.ts'), SLICE_INIT_DTS);
  mkdirSync(join(publicDir, SLICE_GLB_DIR), { recursive: true });
  for (const [path, glb] of sliceGlbs()) writeFileSync(join(publicDir, path), glb);
  writeFileSync(join(generatedDir, 'icons.js'), iconsModule());
  writeFileSync(join(generatedDir, 'icons.d.ts'), ICONS_DTS);
  writeFileSync(join(generatedDir, 'brand.js'), brandModule());
  writeFileSync(join(generatedDir, 'brand.d.ts'), BRAND_DTS);
  writeFileSync(join(generatedDir, 'plate-page.js'), platePageModule());
  writeFileSync(join(generatedDir, 'plate-page.d.ts'), PLATE_PAGE_DTS);
  // every TEXT and MARK token over its floor on every background it is allowed on, or the build stops
  const color = colorTable();
  assertColor(color);
  writeFileSync(join(generatedDir, 'tokens.js'), tokensModule(color));
  writeFileSync(join(generatedDir, 'tokens.d.ts'), TOKENS_DTS);
  writeFileSync(join(publicDir, 'favicon.svg'), faviconSvg());
  const extras = scenes.map(([meta, refs]) => ({
    id: meta.id,
    title: meta.title,
    sub: meta.sub,
    rev: meta.rev,
    shno: meta.head,
    file: `sheets/${meta.id}.html`,
    scale: index[meta.id]?.scale ?? '',
    verdict: index[meta.id]?.verdict ?? '',
    labels: labelsFor(meta.id),
    thumb: thumbFor(meta.id),
    refs,
  }));

  // every plate labelled, every label in the vocabulary, or the build stops
  assertLabels([
    ...rows.map(([sheet, render]) => [String(sheet.num), Boolean(render)]),
    ...appRows.map(([sheet, render]) => [String(sheet.num), Boolean(render)]),
    ...extras.map((row) => [row.id, true]),
  ]);

  // the fragments get their chip breaks inside linkRefs; the cover bypasses it
  const coverParts = Object.fromEntries(
    Object.entries(cover).map(([k, v]) => [k, chipBreaks(v)]),
  );

  const issueLog = issueLogOf([
    ...manifest.map((r) => ({ num: r.num, head: `SHEET ${r.num}`, title: r.title })),
    ...appManifest.map((r) => ({ num: r.num, head: `APPENDIX ${r.num}`, title: r.title })),
    ...extras.map((r) => ({ num: r.id, head: r.shno, title: r.title })),
  ]);

  writeFileSync(
    join(publicDir, 'manifest.json'),
    `${JSON.stringify(
      {
        project: 'THE ALTITUDE ATLAS',
        client: 'lit-ui-router · simshanith',
        total: TOTAL,
        date: DATE,
        base: BASE,
        generatedBy: 'www/atlas.lit-ui-router.dev/generator/emit-app.mjs',
        // The gallery cover, rendered by build.mjs and carried verbatim: the
        // stat bar, the general survey, the prose column, the colophon line,
        // the README's thesis and generator notes, and the CSS they need.
        // + the key image: sheet 7's city alone, cropped to its extent
        // the hero carries its own viewBox ratio so the cover's contain cap can be
        // spent on max-width, exactly as a plate's is (see .plate in chrome.mjs)
        cover: { ...coverParts, hero: heroPlate() },
        // every REV in www/atlas.lit-ui-router.dev/HISTORY.md, dated newest first, undated after
        issueLog,
        sheets: manifest,
        // The appendix rides its own array for the same reason the city rides
        // `extras`: everything that walks the set in ascent order reads
        // `sheets`, and an appendix plate stands at no altitude.
        appendix: appManifest,
        extras,
        slices,
      },
      null,
      2,
    )}\n`,
  );
  return manifest.length + appManifest.length + extras.length;
}
