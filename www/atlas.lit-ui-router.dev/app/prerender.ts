/**
 * Build-time prerender: `ui-router-server` decides, `lit-ui-router-ssr` draws
 * and emits, this file supplies the page template, the titles and the router.
 *
 * `vite build` runs it: the `lit-ui-router-ssr/vite` plugin in vite.config.ts
 * loads this script in a worker after the client build, with the DOM shim and
 * `lit-ui-router-ssr/register` loaded first, so every import here is static.
 * The default export returns `prerender()`'s options; the plugin calls it with
 * the mount table in src/routes.ts, which gives a verdict on every path listed:
 *
 *   shell     → dist/<subpath>/index.html, rendered from src/views.ts
 *   plate     → dist/plate/<num>/index.html, one fragment in a bare document
 *   redirect  → a line in dist/_redirects (Cloudflare Pages), no page
 *   notFound  → dist/404.html, once, from the otherwise projection
 *
 * The verdicts come out of the same mount table the Vite dev/preview server
 * uses, so a route that 302s in development 302s on the deployed site. The
 * server replays them on the simulate tier, a pooled headless
 * `@uirouter/core` router with one prewarmed; dev and preview take the
 * default matcher tier, and both tiers read the mount's `strict: false`.
 *
 * ONE TEMPLATE SET, and one template: `views.page(router)`. `prerender()`
 * provides the router on the render root and scopes it around each render, so
 * the client's own views emit real hrefs, the `is-active` class and
 * `aria-current` for the state the page IS, and `UiViewRenderer` draws each
 * `<ui-view>`'s routed component into the element's light DOM.
 *
 * THE BARE PLATE is the one page outside that template: `plate` is a top-level
 * state in the same route table, and its render is the sheet's fragment as a
 * string in a document of its own — no shell, no hydration signature, no
 * client bundle — so a reader who opts out of the router still gets the plate
 * the route table defines.
 *
 * THE ATLAS'S OWN CHECKS run after the loop, on the result: every render read
 * the scoped router, every plate is a page, and no resolve but `viewer` is
 * left to re-run on the client. Each throws, which fails the build.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { UIRouter } from 'ui-router-runtime';
import type { Transition } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';
// types routerContext, <ui-router> and <ui-view> for the runtime's router
import type {} from 'lit-ui-router/runtime/tag-map';
import type { LitStateDeclaration, UIRouterLit as LitRouter } from 'lit-ui-router/runtime';
import { withRouterSync } from 'lit-ui-router/context';
import { UIRouterLit } from 'lit-ui-router/runtime/pure';
import { RouterRefController } from 'lit-ui-router-effect';
import { settle } from 'lit-ui-router-ssr';
import type { RedirectLine } from 'lit-ui-router-ssr';
import { definePrerender } from 'lit-ui-router-ssr/vite';
import type { PrerenderEntry } from 'lit-ui-router-ssr/vite';
import { createServerRouter, diagnoseMounts } from 'ui-router-server';
import { applyUrlConfig } from 'ui-router-server/url-config';
import { withBase } from 'ui-router-server/prerender';
import type { ExtraRow, Manifest, SheetRow, SliceRow } from './src/manifest.ts';
import { allSheets, findExtra, findSlice, fragmentPath, sheetAt } from './src/manifest.ts';
import { BASE, SHEET_ALIASES, SITE, URL_CONFIG, href, mountsFor, routes, sheetSpellings } from './src/routes.ts';
import { TITLES, sheetTitle, sliceTitle } from './src/titles.ts';
import { ICON_SPRITE } from './src/generated/icons.js';
import { CYTOSCAPE_URL, FILL_SCRIPT, PLATE_END_SCRIPT } from './src/generated/plate-page.js';
import * as views from './src/views.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(HERE, 'public');

const manifest: Manifest = JSON.parse(
  readFileSync(join(PUBLIC, 'manifest.json'), 'utf8'),
) as Manifest;

const ROOT_RE = /(<div id="root">)(\s*)(<\/div>)/;

/** A manifest string as attribute text: its markup dropped, its quotes escaped. */
const plain = (html: string): string => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const attr = (text: string): string => text.replace(/&(?!\w+;)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// The head tags a shell page rewrites; a tag the shell does not carry fails the build.
const HEAD_TAGS = {
  title: /<title>[^<]*<\/title>/,
  description: /(<meta\s+name="description"\s+content=")[^"]*(")/,
  ogTitle: /(<meta\s+property="og:title"\s+content=")[^"]*(")/,
  ogDescription: /(<meta\s+property="og:description"\s+content=")[^"]*(")/,
};

// BOTH lists narrow the `/sheet/{slug:...}` alternation: the appendix is out of
// the ascent, but /sheet/sprite-study/ is as real a url as /sheet/weathering-map/.
const PLATES = allSheets(manifest);

/**
 * ONE router, driven from page to page.
 *
 * The state table is src/routes.ts — the same projection the client's
 * src/router.ts hangs its components and resolves off, so a name or a url
 * cannot drift between the two. This half hangs the same components off it
 * and its own resolves: `UiViewRenderer` renders `component({ router,
 * resolves, transition })`, so the tokens a view reads have to be resolved on
 * the state's path by the time `renderShell` runs. Where the client fetches,
 * the build reads — the manifest is already parsed here and the fragments come
 * off disk.
 *
 * The url side is the other half of the router's job: `srefHref` reads
 * `stateService.href()`, `srefActiveClass` and `srefAriaCurrent` read
 * `globals.$current`, so it has to have entered the page's own state.
 */
// The one url shape (src/routes.ts): the client router and the mount take the same object.
// RUNTIME TRIAL: ui-router-server's dehydrate and lit-ui-router-ssr's signature call StateObject#parameters(),
// which only compat installs. A computed specifier keeps compat's types out of the program.
const COMPAT = 'ui-router-runtime/compat';
await import(/* @vite-ignore */ COMPAT);
const router: LitRouter = new UIRouterLit();
router.plugin(resolvesPlugin);
router.plugin(memoryLocationPlugin, { html5Mode: true, baseHref: BASE });
const { urlService } = router.plugin(urlRulesPlugin);
applyUrlConfig(router, URL_CONFIG);
const cityRow = findExtra(manifest, 'city');
const plantRow = findExtra(manifest, 'plant');
const bricksRow = findExtra(manifest, 'bricks');
const buildsRow = findExtra(manifest, 'builds');
const SLICES: SliceRow[] = manifest.slices ?? [];

const fragmentOf = (row: { file: string }): string => readFileSync(join(PUBLIC, row.file), 'utf8');

/** A 3D plate's resolves: its row and fragment, read from disk. */
const sceneResolves = (id: string, row: ExtraRow | undefined): LitStateDeclaration['resolve'] => [
  {
    token: 'extra',
    resolveFn: (): ExtraRow => {
      if (!row) throw new Error(`prerender: no ${id} row in the manifest`);
      return row;
    },
  },
  { token: 'fragment', deps: ['extra'], resolveFn: fragmentOf },
  // A client resolve: the model is wired on boot, so the served page has none.
  { token: 'viewer', resolveFn: (): undefined => undefined },
];

/** The routed component per state name — the client's own, from src/views.ts. */
const components: Record<string, LitStateDeclaration['component']> = {
  atlas: views.ShellView,
  'atlas.gallery': views.GalleryView,
  'atlas.sheet': views.SheetView,
  'atlas.city': views.CityView,
  'atlas.plant': views.CityView,
  'atlas.slice': views.SliceView,
  'atlas.bricks': views.BricksView,
  'atlas.builds': views.BuildsView,
  'atlas.specimen': views.SpecimenView,
  'atlas.color': views.ColorView,
  'atlas.about': views.AboutView,
  'atlas.log': views.LogView,
  'atlas.notFound': views.NotFoundView,
};

/**
 * The resolves per state name — the client's tokens, read rather than fetched.
 *
 * `atlas.gallery`, `atlas.about` and `atlas.log` read the shell's manifest and
 * have none of their own, exactly as src/router.ts has it.
 */
const serverResolves: Record<string, LitStateDeclaration['resolve']> = {
  atlas: [{ token: 'manifest', resolveFn: (): Manifest => manifest }],
  'atlas.sheet': [
    {
      token: 'sheet',
      deps: ['$transition$'],
      resolveFn: (transition: Transition): SheetRow => {
        const row = sheetAt(manifest, transition.params());
        // The mount narrows /sheet/{slug} to the drawn sheets, so this is types only.
        if (!row) throw new Error(`prerender: no sheet at ${JSON.stringify(transition.params())}`);
        return row;
      },
    },
    { token: 'fragment', deps: ['sheet'], resolveFn: fragmentOf },
  ],
  'atlas.city': sceneResolves('city', cityRow),
  'atlas.plant': sceneResolves('plant', plantRow),
  'atlas.slice': [
    {
      token: 'slice',
      deps: ['$transition$'],
      resolveFn: (transition: Transition): SliceRow => {
        const slug = String(transition.params().slug);
        const row = findSlice(manifest, slug);
        // The mount narrows /slice/{slug} to the slices that were cut, so this is types only.
        if (!row) throw new Error(`prerender: no slice ${slug}`);
        return row;
      },
    },
    { token: 'fragment', deps: ['slice'], resolveFn: fragmentOf },
    { token: 'viewer', resolveFn: (): undefined => undefined },
  ],
  'atlas.bricks': sceneResolves('bricks', bricksRow),
  'atlas.builds': sceneResolves('builds', buildsRow),
  // The bench's element IS the resolve on the client (src/router.ts). The
  // server has no bench to draw — every reading on it is a measurement of a
  // live document — so a truthy token stands in and the view emits its head
  // and an empty <atlas-specimen>; the color bench mounts the same way.
  'atlas.specimen': [{ token: 'specimen', resolveFn: (): boolean => true }],
  'atlas.color': [{ token: 'color', resolveFn: (): boolean => true }],
};

/** src/routes.ts's names and urls, with this half's components and resolves on them. */
const serverStates: LitStateDeclaration[] = routes.map((route) => ({
  ...(route as LitStateDeclaration),
  // Url-less and unreachable on its own: the shell is entered through a child.
  ...(route.name === 'atlas' ? { abstract: true } : {}),
  ...(components[route.name] ? { component: components[route.name] } : {}),
  ...(serverResolves[route.name] ? { resolve: serverResolves[route.name] } : {}),
}));
for (const state of serverStates) router.stateRegistry.register(state);
// Twins of src/router.ts: the function form of `initial` hands the query
// string through, and an unmatched path keeps its url on the notFound state.
urlService.rules.initial((_match, parsed) => ({
  state: 'atlas.gallery',
  params: parsed?.search ?? {},
}));
urlService.rules.otherwise({ state: 'atlas.notFound' });

/** A hook's path as its page is served: the hooks get each path with the base taken off, the tables below spell it. */
const served = (path: string): string => withBase(BASE, path);

/** The sheet each `/sheet/*` page is, by path. */
const sheetOf = new Map(PLATES.map((row): [string, string] => [href.sheet(row), row.num]));
/** The sheet each `/plate/*` page draws, by path. */
const plateOf = new Map(PLATES.map((row): [string, SheetRow] => [href.plate(row.num), row]));

/**
 * The bare plate's document: the fragment is already the whole sheet section
 * (chrome.mjs's `sheetSection`), so the page adds the head, the sprite, the
 * two inline scripts every standalone page carries, and the lanes' cytoscape.
 */
const plateDocument = (row: SheetRow, fragment: string, fontLinks: string[]): string => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${sheetTitle(row)}</title>
<meta name="description" content="${attr(plain(row.caption))}">
<link rel="canonical" href="${SITE}${href.sheet(row)}">
<link rel="icon" href="${BASE}favicon.ico" sizes="any">
<link rel="icon" href="${BASE}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${BASE}apple-touch-icon.png">
<link rel="stylesheet" href="${BASE}sheets/atlas.css">
${fontLinks.join('\n')}
${row.needsCytoscape ? `<script defer src="${CYTOSCAPE_URL}"></script>\n` : ''}</head>
<body>
<main>
${ICON_SPRITE}
${fragment}
</main>
<script>${PLATE_END_SCRIPT}
${FILL_SCRIPT}</script>
</body>
</html>
`;
/**
 * The resolve payload each shell page carries in its signature, for `bootstrap()` to seed.
 * `fragment` is the body's own HTML, `specimen` and `color` server stand-ins for the
 * benches the client imports, and `manifest` the 146 KB index the shell
 * preloads (index.html) and the browser caches, so `shouldDehydrate` keeps
 * the three out; `viewer` resolves `undefined` and `dehydrate` lists it as
 * unserializable.
 */
const LEFT_OUT = new Set(['fragment', 'specimen', 'color', 'manifest']);
const EXPECTED_UNSERIALIZABLE = new Set(['viewer']);

const routeRefFailures: string[] = [];
let routeRefReads = 0;
let routeRefMisses = 0;
let routeRefSheets = 0;

/**
 * The route ref's construction-time read, against the router the page was
 * rendered from: a `RouterRefController` on a host that never connects takes
 * the router `withRouterSync` scopes, reads its ref once, and `.value` must
 * be the settled route.
 */
const checkRouteRef = (path: string): void => {
  const host = Object.assign(document.createElement('div'), {
    addController() {},
    removeController() {},
    requestUpdate() {},
    updateComplete: Promise.resolve(true),
  });
  const { value } = withRouterSync(router, () => new RouterRefController(host, (route) => route));
  const { current, params } = router.globals;
  const sheet = sheetOf.get(path);
  const num = value.includes('atlas.sheet') ? sheetAt(manifest, value.params)?.num : undefined;
  const misses = [
    value.current?.name === current.name
      ? ''
      : `reads ${String(value.current?.name)}, globals ${current.name}`,
    isDeepStrictEqual(value.params, Object.fromEntries(Object.entries(params)))
      ? ''
      : 'params differ from globals.params',
    sheet === undefined || num === sheet ? '' : `reads sheet ${String(num)}, page is ${sheet}`,
  ].filter(Boolean);
  routeRefReads += 1;
  if (sheet !== undefined) routeRefSheets += 1;
  if (misses.length === 0) return;
  routeRefMisses += 1;
  for (const miss of misses) routeRefFailures.push(`${path}: routeRef ${miss}`);
};

/** Every path that gets a page, and the `<title>` its document carries. */
const titles = new Map<string, string>([
  [href.gallery, TITLES.gallery],
  [href.about, TITLES.about],
  [href.log, TITLES.log],
  ...(cityRow ? ([[href.city, TITLES.city]] as [string, string][]) : []),
  ...(plantRow ? ([[href.plant, TITLES.plant]] as [string, string][]) : []),
  ...(bricksRow ? ([[href.bricks, TITLES.bricks]] as [string, string][]) : []),
  ...(buildsRow ? ([[href.builds, TITLES.builds]] as [string, string][]) : []),
  ...SLICES.map((row): [string, string] => [href.slice(row.slug), sliceTitle(row)]),
  [href.specimen, TITLES.specimen],
  [href.color, TITLES.color],
  ...PLATES.map((row: SheetRow): [string, string] => [href.sheet(row), sheetTitle(row)]),
  ...PLATES.map((row: SheetRow): [string, string] => [href.plate(row.num), sheetTitle(row)]),
]);

/** The fragment each plate page's client fetches, by path. */
const fragmentFileOf = new Map<string, string>([
  ...PLATES.map((row: SheetRow): [string, string] => [href.sheet(row), row.file]),
  ...(cityRow ? ([[href.city, cityRow.file]] as [string, string][]) : []),
  ...(plantRow ? ([[href.plant, plantRow.file]] as [string, string][]) : []),
  ...(bricksRow ? ([[href.bricks, bricksRow.file]] as [string, string][]) : []),
  ...(buildsRow ? ([[href.builds, buildsRow.file]] as [string, string][]) : []),
  ...SLICES.map((row): [string, string] => [href.slice(row.slug), row.file]),
]);

// Verdict-only: /office is a redirect, every number a sheet answers to redirects to its
// name, and a lowercase or aliased plate id to its cased page. None gets a page; each gets a _redirects line.
const verdictOnly: string[] = [
  `${BASE}office`,
  ...[...sheetSpellings(PLATES).keys()].map((word) => `${BASE}sheet/${word}/`),
  ...PLATES.filter((row) => row.id !== row.num).map((row) => href.plate(row.id)),
  ...Object.keys(SHEET_ALIASES).map((alias) => href.plate(alias)),
  // a published package's own url redirects into its family's slice
  ...SLICES.flatMap((row) => row.packages.map((pkg) => href.package(pkg.name))),
];

// The megacanvas is not a state: both spellings of its url go to the index.
// The prerender pairs the generated lines only — these ride verbatim.
const megacanvas: RedirectLine[] = [
  { from: `${BASE}megacanvas`, to: href.gallery, status: 301 },
  { from: `${BASE}megacanvas/`, to: href.gallery, status: 301 },
  // the color standards answer their earlier spelling
  { from: `${BASE}colour`, to: href.color, status: 301 },
  { from: `${BASE}colour/`, to: href.color, status: 301 },
];

// The route table's own diagnostics, on the matcher tier: a mount that 404s its bare base fails the build here.
const findings = diagnoseMounts(createServerRouter({ base: BASE, mounts: mountsFor(PLATES, undefined, SLICES) }));
if (findings.length > 0) throw new Error(`prerender: ${findings.map((f) => `${f.mount} — ${f.message}`).join('; ')}`);

const site = definePrerender(({ shellHtml, base }) => {
  // The plugin hands over vite's resolved base, which it set from the server router's own.
  if (base !== BASE) throw new Error(`prerender: vite's base is ${base}, the route table's is ${BASE}`);
  if (!ROOT_RE.test(shellHtml)) throw new Error('prerender: dist/index.html has no empty <div id="root">');
  for (const [name, tag] of Object.entries(HEAD_TAGS))
    if (!tag.test(shellHtml)) throw new Error(`prerender: dist/index.html has no ${name} tag to rewrite`);
  // The stand-in font links, as the shell carries them; the stager swaps them for the kit.
  const fontLinks = shellHtml.match(/<link[^>]*(?:fonts\.googleapis\.com|fonts\.gstatic\.com)[^>]*>/g) ?? [];
  return {
    // One pooled router, built up front, serves the whole walk.
    mounts: mountsFor(
      PLATES,
      { strategy: 'simulate', prewarm: 1 },
      SLICES,
    ),
    // The simulate tier's pooled routers are headless runtime routers; the trailing-slash policy needs the views plugin.
    simulate: async () => {
      const { createSimulateStrategy } = await import('ui-router-server/strategies/simulate-router');
      return {
        simulateStrategy: createSimulateStrategy(() => {
          const pooled = new UIRouter();
          pooled.plugin(memoryLocationPlugin);
          pooled.plugin(urlRulesPlugin);
          pooled.plugin(viewsPlugin);
          return pooled;
        }),
      };
    },
    // RUNTIME TRIAL: lit-ui-router-ssr 0.16 types core's router alone.
    router: router as never,
    paths: [...titles.keys(), ...verdictOnly],
    extraRules: megacanvas,
    // The default `[UiViewRenderer, LightElementRenderer]` draws each
    // `<ui-view>` and the atlas's own `LightDomHydrating` elements in place.
    // `settle()` drives the url directly and never calls `router.start()`; a
    // page that fails to land rejects, which fails the build.
    renderShell: async (_verdict, { path }) => {
      await settle(router as never, path);
      checkRouteRef(served(path));
      // A string is written as-is, with no hydration signature: the bare plate.
      const plate = plateOf.get(served(path));
      if (plate) return fragmentOf(plate);
      return views.page(router);
    },
    // The landed transition's resolves, written into each shell page's signature block.
    dehydrate: { shouldDehydrate: ({ token }) => !LEFT_OUT.has(token) },
    document: (body, context) => {
      const path = served(context.path);
      const plate = plateOf.get(path);
      if (plate) return plateDocument(plate, body, fontLinks);
      const title = titles.get(path) ?? TITLES.notFound;
      const sheet = sheetOf.get(path);
      const row = sheet === undefined ? undefined : PLATES.find((plateRow) => plateRow.num === sheet);
      // A sheet's page carries its own verdict; the 404 names no canonical url.
      const describe = (html: string): string =>
        row
          ? html
              .replace(HEAD_TAGS.description, (_all, open: string, close: string) => `${open}${attr(plain(row.verdict))}${close}`)
              .replace(HEAD_TAGS.ogDescription, (_all, open: string, close: string) => `${open}${attr(plain(row.verdict))}${close}`)
          : html;
      const canonical = titles.has(path)
        ? `<link rel="canonical" href="${SITE}${path}"><meta property="og:url" content="${SITE}${path}">`
        : '';
      // The payload leaves the fragment out, so the page asks for it beside the script that reads it.
      const file = fragmentFileOf.get(path);
      const preload = file ? `<link rel="preload" as="fetch" href="${BASE}${fragmentPath(file)}" crossorigin>` : '';
      return describe(shellHtml)
        .replace(HEAD_TAGS.title, () => `<title>${title}</title>`)
        .replace(HEAD_TAGS.ogTitle, (_all, open: string, close: string) => `${open}${attr(title)}${close}`)
        .replace('</head>', () => `${canonical}${preload}</head>`)
        .replace(ROOT_RE, () => `<div id="root">${body}</div>`);
    },
  };
});

/** The atlas's checks on what the loop emitted; the plugin itself fails a path with no route. */
const entry: PrerenderEntry = async (build) => {
  const result = await site(build);
  const { pages } = result;

  console.log(
    `prerendered ${String(result.tally.shell)} pages + ` +
      `${String(result.tally.document)} × 404.html · ` +
      `${String(result.rules.length)} redirects → _redirects`,
  );

  // Every render was read, and every plate is a page.
  const rendered = result.tally.shell + result.tally.document;
  if (routeRefReads !== rendered)
    throw new Error(`prerender: routeRef read ${String(routeRefReads)} of ${String(rendered)} renders`);
  if (routeRefSheets !== PLATES.length)
    throw new Error(`prerender: routeRef read ${String(routeRefSheets)} of ${String(PLATES.length)} sheets`);
  console.log(
    `scoped router at construction: ${String(routeRefReads - routeRefMisses)}/` +
      `${String(routeRefReads)} renders match router.globals (${String(routeRefSheets)} sheets by slug)`,
  );
  if (routeRefFailures.length > 0) throw new Error(`prerender: ${routeRefFailures.join('; ')}`);

  // The payload report the lit prerender returns per page: its bytes in the signature as written.
  const carried = pages.flatMap((page) => (page.payload ? [{ path: page.path, ...page.payload }] : []));
  const sizes = carried.map(({ bytes }) => bytes).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)] ?? 0;
  console.log(
    `resolve payload: ${String(carried.length)} shell pages · ` +
      `${String(sizes[0] ?? 0)}–${String(sizes.at(-1) ?? 0)} bytes, median ${String(median)}`,
  );
  const unexpected: string[] = [];
  for (const { path, bytes, unserializable = [] } of carried) {
    const reruns = unserializable.map(({ state, token }) => `${state}.${token}`);
    console.log(`  ${path}: ${String(bytes)} bytes${reruns.length > 0 ? ` · re-runs ${reruns.join(', ')}` : ''}`);
    for (const { token } of unserializable)
      if (!EXPECTED_UNSERIALIZABLE.has(token)) unexpected.push(`${path}: ${token}`);
  }
  if (unexpected.length > 0) throw new Error(`prerender: unserializable resolve ${unexpected.join('; ')}`);
  return result;
};

export default entry;
