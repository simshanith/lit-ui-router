/** The generated index of the drawing set (www/atlas.lit-ui-router.dev/generator/emit-app.mjs). */
import { BASE, sheetSpellings } from './routes.ts';
import type { SheetAddress } from './routes.ts';

/**
 * FORM, split into keys (www/atlas.lit-ui-router.dev/generator/labels.mjs). The title block keeps
 * the readable phrase; these are what the index and the card filter read.
 * `basis` qualifies the city subject only — what the same city is counted on.
 */
export interface SheetLabels {
  subject: string;
  projection: string;
  mode: 'interactive' | 'static';
  basis?: string;
}

/** The key order every index row, chip and card line prints in. */
export const LABEL_KEYS = ['subject', 'projection', 'mode', 'basis'] as const;
export type LabelKey = (typeof LABEL_KEYS)[number];

/** The one subject `basis` says anything about. */
export const BASIS_SUBJECT = 'city';

/** The card's picture of the plate — one 300 x 400 WebP per theme. */
export interface Thumb {
  light: string;
  dark: string;
}

export interface SheetRow extends SheetAddress {
  id: string;
  num: string;
  /** The url's own word, `slugOfTitle(title)` (routes.ts): `/sheet/<slug>/`. */
  slug: string;
  title: string;
  sub: string;
  /** HTML — the same string the plate's figcaption prints. */
  caption: string;
  /** The gallery index's ALTITUDE wording — canonical, not the sheet's own. */
  scale: string;
  form: string;
  /** FORM's keys — emitted by the generator, never typed on a sheet. */
  labels: SheetLabels;
  /** The index's FIT VERDICT line: one editorial sentence per plate. */
  verdict: string;
  rev: string;
  file: string;
  interactive: boolean;
  needsCytoscape: boolean;
  plates: string[];
  /** Paths under the app's base, written by generator/thumbs.mjs. */
  thumb: Thumb;
  refs: string[];
}

/**
 * A plate with no sheet number. Kept OUT of `sheets` on purpose: the reel
 * walk, the ascent order and the server's narrowed `/sheet/:slug` all read
 * that array.
 */
export interface ExtraRow {
  id: string;
  title: string;
  sub: string;
  rev: string;
  shno: string;
  scale: string;
  verdict: string;
  labels: SheetLabels;
  file: string;
  /** Paths under the app's base, photographed from the built app by generator/thumbs.mjs. */
  thumb: Thumb;
  refs: string[];
}

/**
 * A slice: sheet 7's city cut to one family of published packages. Kept OUT of
 * `sheets` and `extras` on purpose: a slice has no sheet number, no index row
 * and no record of its own. The rail and the index seat the slices after the
 * city's plates in the round, and they walk their own list (`sliceWalk`).
 */
export interface SliceRow {
  id: string;
  /** The url's own word: `/slice/<slug>/`. */
  slug: string;
  title: string;
  sub: string;
  rev: string;
  shno: string;
  /** The family's place in the plate's order, 'S1': the rail's code under sheet 7. */
  code: string;
  /** The card's two lines: how much the slice holds, and whose. */
  scale: string;
  caption: string;
  labels: SheetLabels;
  thumb: Thumb;
  file: string;
  /** The published packages the slice opens, each under its sheet 7 number. */
  packages: { name: string; n: number }[];
  refs: string[];
}

/**
 * The gallery cover, rendered by the generator and carried verbatim. Every
 * field is HTML, inserted with `unsafeHTML`; `css` is the half of the cover's
 * stylesheet these blocks need.
 */
export interface Cover {
  css: string;
  statBar: string;
  survey: string;
  prose: string;
  provenance: string;
  /** Sheet 7's city alone, an inline SVG cropped to its extent: the key image. */
  hero: string;
  /** The README's thesis sentence, as one line of HTML. */
  thesis: string;
  /** The README's generator notes, as one line of HTML. */
  notes: string;
}

/** One REV from a sheet's frozen sub line — an issue of the set. */
export interface IssueEntry {
  /** YYYY-MM-DD, or '' when the rev carries no date. */
  date: string;
  /** The sheet number, or 'city' for the 3D plate. */
  num: string;
  head: string;
  title: string;
  rev: string;
  /** The rev's first clause, plain text; the full text is on the sheet. */
  desc: string;
}

export interface Manifest {
  project: string;
  client: string;
  total: number;
  date: string;
  base: string;
  generatedBy: string;
  cover: Cover;
  /** Every REV across the set: dated ones latest first, then the undated. */
  issueLog: IssueEntry[];
  sheets: SheetRow[];
  /**
   * Plates whose subject is the atlas itself, not the codebase — letter-
   * prefixed ids ('A1'), deliberately OUTSIDE `sheets`. Everything that walks
   * the set in ascent order (the rail's ascent block; the server's narrowed
   * `/sheet/{slug:…}` alternation is fed BOTH) reads `sheets`; the appendix
   * rides its own section after the city and walks its own list (`walkOf`).
   */
  appendix: SheetRow[];
  extras: ExtraRow[];
  /** The slices of sheet 7's city, one per family of published packages. */
  slices: SliceRow[];
}

/**
 * The artifact build's baked-in payload (see artifact.ts): the index and its card
 * pictures in one `<script type="application/json">`, because a published Artifact may
 * not fetch anything. Absent on the site, where the fetches below run.
 */
interface Island {
  manifest: Manifest;
  /** `<id>` and `<id>-dark` to a data: url — the artifact may not fetch a file. */
  thumbs: Record<string, string>;
}

let island: Island | null | undefined;

function readIsland(): Island | null {
  if (island !== undefined) return island;
  // Optional chaining throughout: prerender.ts runs this under @lit-labs/ssr's
  // dom shim, where `document` exists but carries no query methods.
  const node = typeof document === 'undefined' ? null : document.getElementById?.('atlas-data');
  island = node?.textContent ? (JSON.parse(node.textContent) as Island) : null;
  return island;
}

/** One read of the index: the baked island in the artifact, `manifest.json` on the site. */
export function requestManifest(): Promise<Manifest> {
  const baked = readIsland();
  if (baked) return Promise.resolve(baked.manifest);
  return fetch(`${BASE}manifest.json`).then((res) => {
    if (!res.ok) throw new Error(`manifest.json: ${res.status}`);
    return res.json() as Promise<Manifest>;
  });
}

/**
 * A card picture's src. On the site it is a file under the base and the card
 * lazy-loads it; in the artifact the same path resolves to a baked data: url,
 * because a published Artifact may not fetch anything.
 */
export function thumbSrc(path: string): string {
  const baked = readIsland()?.thumbs?.[path];
  return baked ?? `${BASE}${path}`;
}

/** The colophon's figure, the equation card — one 1200 x 630 WebP per theme, written by generator/brand/card/render-card.mjs. */
export const CARD: Thumb = { light: 'brand/card-light.webp', dark: 'brand/card-dark.webp' };

/** The one extra, by id — `undefined` if an older manifest predates it. */
export function findExtra(manifest: Manifest, id: string): ExtraRow | undefined {
  return manifest.extras?.find((row) => row.id === id);
}

/** The one slice, by its url's word. */
export function findSlice(manifest: Manifest, slug: string): SliceRow | undefined {
  return manifest.slices?.find((row) => row.slug === slug);
}

/** The slice that opens a published package, and the package's sheet 7 number on it. */
export function homeOf(manifest: Manifest, name: string): { slug: string; n: number } | undefined {
  for (const row of manifest.slices ?? []) {
    const own = row.packages.find((pkg) => pkg.name === name);
    if (own) return { slug: row.slug, n: own.n };
  }
  return undefined;
}

/** Every plate a `/sheet/:slug` url can reach — the ascent, then the appendix. */
export function allSheets(manifest: Manifest): SheetRow[] {
  return [...manifest.sheets, ...(manifest.appendix ?? [])];
}

/**
 * The ascent as the rail and the index file it: the numbered sheets, each 3D
 * plate seated after the last sheet of the group its head names — the city and
 * its working twin after 7B, the bricks and the builds after 2C. They are those sheets' own
 * plates in the round, so that is where they belong, not at the end of the list.
 * The city's slices follow its two plates in the round.
 */
export type AscentRow =
  | { kind: 'sheet'; row: SheetRow }
  | { kind: 'city'; row: ExtraRow }
  | { kind: 'slice'; row: SliceRow };
const group = (num: string): number => Number.parseInt(num, 10);
/** 'SHEET 2 · 3D' → 2 */
const groupOf = (row: { shno: string }): number => group(row.shno.replace(/^SHEET /, ''));
export function ascent(manifest: Manifest): AscentRow[] {
  const lastOf = new Map<number, string>();
  for (const row of manifest.sheets) lastOf.set(group(row.num), row.num);
  const scenes = manifest.extras ?? [];
  return manifest.sheets.flatMap((row): AscentRow[] => [
    { kind: 'sheet', row },
    ...scenes.filter((extra) => lastOf.get(groupOf(extra)) === row.num).map((extra): AscentRow => ({ kind: 'city', row: extra })),
    // the slices follow their group's plates in the round, in the plate's family order
    ...(manifest.slices ?? []).filter((slice) => lastOf.get(groupOf(slice)) === row.num).map((slice): AscentRow => ({ kind: 'slice', row: slice })),
  ]);
}

/** The slices before and after `slug`, in the plate's family order: PREV, NEXT and the ← / → keys read it. */
export function sliceWalk(manifest: Manifest, slug: string): [SliceRow?, SliceRow?] {
  const list = manifest.slices ?? [];
  const index = list.findIndex((row) => row.slug === slug);
  return index < 0 ? [] : [list[index - 1], list[index + 1]];
}

/** A 3D plate's state name: the manifest id under the shell. */
export const sceneState = (row: ExtraRow): string => `atlas.${row.id}`;

/**
 * THE RAIL'S BANDS — the ascent cut by altitude. A band opens at `from` and
 * runs to the next band's first altitude, so a plate files by its number and
 * no sheet is listed here. A band's label is its opening sheet's index
 * wording (`scale`), read from the manifest, save sheets 7–10, which the
 * cover calls a survey quartet.
 */
export const BANDS: ReadonlyArray<{ from: number; label?: string }> = [
  { from: 1 },
  { from: 2 },
  { from: 3 },
  { from: 4 },
  { from: 7, label: 'SURVEY QUARTET' },
  { from: 11 },
  { from: 12 },
  { from: 13 },
  { from: 14 },
];

/** One band as the rail draws it: its key, its altitudes ('7–10'), its label and its plates. */
export interface Band {
  key: string;
  n: string;
  label: string;
  rows: AscentRow[];
}

const altitudeOf = (entry: AscentRow): number =>
  entry.kind === 'sheet' ? group(entry.row.num) : groupOf(entry.row);

/** The ascent in BANDS, then the appendix as one band more; a band with no plates is dropped. */
export function bands(manifest: Manifest): Band[] {
  const cut = BANDS.map(({ from, label }) => {
    const opening = label ?? findSheet(manifest, String(from))?.scale;
    if (!opening) throw new Error(`rail band ${String(from)}: no label and no sheet ${String(from)} in the manifest`);
    return { from, label: opening, rows: [] as AscentRow[] };
  });
  for (const entry of ascent(manifest)) {
    const altitude = altitudeOf(entry);
    cut.filter((band) => band.from <= altitude).at(-1)?.rows.push(entry);
  }
  const ascentBands = cut
    .filter((band) => band.rows.length > 0)
    .map(({ from, label, rows }): Band => {
      const top = Math.max(...rows.map(altitudeOf));
      return { key: `alt-${String(from)}`, n: top > from ? `${String(from)}–${String(top)}` : String(from), label, rows };
    });
  const appendix = (manifest.appendix ?? []).map((row): AscentRow => ({ kind: 'sheet', row }));
  return appendix.length > 0
    ? [...ascentBands, { key: 'appendix', n: 'A', label: 'APPENDIX', rows: appendix }]
    : ascentBands;
}

/** The leading article of a title. The manifest strings themselves stay frozen. */
export const ARTICLE = /^THE\s+/;

/** Rail entries drop the article (T9); every full title keeps it as `sup.art`. */
export const entryTitle = (title: string): string => title.replace(ARTICLE, '');

/** The sheet drawn under a number. Numbers are cased ('2A', '12i', 'A1'); a url may not be. */
export function findSheet(manifest: Manifest, num: string): SheetRow | undefined {
  const wanted = num.toLowerCase();
  return allSheets(manifest).find((sheet) => sheet.id === wanted);
}

/** The sheet an `atlas.sheet` transition's params name, once its guard has passed them. */
export const sheetAt = (manifest: Manifest, params: Readonly<Record<string, unknown>>): SheetRow | undefined =>
  allSheets(manifest).find((sheet) => sheet.slug === params.slug);

/** The sheet another word under `/sheet/` redirects to: its number in any case, an alias, or a retired slug. */
export const sheetSpelled = (manifest: Manifest, word: string): SheetRow | undefined =>
  findSheet(manifest, word) ?? sheetSpellings(allSheets(manifest)).get(word);

/** An appendix plate is letter-first: it carries no altitude and no "OF n". */
export const isAppendix = (num: string): boolean => /^[A-Za-z]/.test(num);

/**
 * The plates before and after `id`: the PREV and NEXT links and the ← / → keys read the one
 * walk. It stays inside the ascent; an appendix plate walks its own list.
 */
export function walkOf(manifest: Manifest, id: string): [SheetRow?, SheetRow?] {
  const list = isAppendix(id) ? (manifest.appendix ?? []) : manifest.sheets;
  const index = list.findIndex((row) => row.id === id);
  return index < 0 ? [] : [list[index - 1], list[index + 1]];
}

// --- the key index: FORM's keys as filterable, shareable state --------------

/**
 * The filter, as the gallery's route params carry it. Four typed keys plus
 * `kv`, the general `key=value` fallback for a combination the chips cannot
 * express. Every field is null when that key is off, which is the param
 * default declared in routes.ts — so the unfiltered index has no query string.
 */
export interface Filter {
  subject: string | null;
  projection: string | null;
  mode: string | null;
  basis: string | null;
  kv: string | null;
}

export const EMPTY_FILTER: Filter = {
  subject: null,
  projection: null,
  mode: null,
  basis: null,
  kv: null,
};

const str = (value: unknown): string | null => {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return text.length > 0 ? text : null;
};

/** Read the filter out of a transition's params; anything else is ignored. */
export function readFilter(params: Record<string, unknown> | undefined): Filter {
  if (!params) return EMPTY_FILTER;
  return {
    subject: str(params['subject']),
    projection: str(params['projection']),
    mode: str(params['mode']),
    basis: str(params['basis']),
    kv: str(params['kv']),
  };
}

/** `subject=city projection=plan` — the kv box's own little grammar. */
export function kvPairs(kv: string | null): Array<[string, string]> {
  if (!kv) return [];
  return kv
    .split(/[\s,]+/)
    .filter((token) => token.includes('='))
    .map((token): [string, string] => {
      const at = token.indexOf('=');
      return [token.slice(0, at).trim(), token.slice(at + 1).trim()];
    })
    .filter(([key, value]) => key.length > 0 && value.length > 0);
}

export const isFiltered = (filter: Filter): boolean =>
  Object.values(filter).some((value) => value !== null);

const valueOf = (labels: SheetLabels, key: string): string | undefined =>
  key === 'subject' || key === 'projection' || key === 'mode' || key === 'basis'
    ? labels[key]
    : undefined;

/** Does a plate's key set answer the filter? An unknown kv key matches nothing. */
export function matchesFilter(labels: SheetLabels, filter: Filter): boolean {
  for (const key of LABEL_KEYS) {
    const wanted = filter[key];
    if (wanted !== null && labels[key] !== wanted) return false;
  }
  for (const [key, value] of kvPairs(filter.kv)) {
    if (valueOf(labels, key) !== value) return false;
  }
  return true;
}

/** The filter with one key cleared — what a facet count is taken against. */
export const without = (filter: Filter, key: LabelKey): Filter => ({ ...filter, [key]: null });

/** Every value a key takes across the set, commonest first, with facet counts. */
export function facet(
  rows: readonly { labels: SheetLabels }[],
  key: LabelKey,
  filter: Filter,
): Array<{ value: string; count: number }> {
  const base = without(filter, key);
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = row.labels[key];
    if (value === undefined) continue;
    const hit = matchesFilter(row.labels, base) ? 1 : 0;
    counts.set(value, (counts.get(value) ?? 0) + hit);
  }
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

/** Every `key=value` the set carries — the kv box's suggestion list. */
export function kvVocabulary(rows: readonly { labels: SheetLabels }[]): string[] {
  const out = new Set<string>();
  for (const row of rows) {
    for (const key of LABEL_KEYS) {
      const value = row.labels[key];
      if (value !== undefined) out.add(`${key}=${value}`);
    }
  }
  return [...out].sort();
}

/** Every plate the index can show: the ascent, the 3D plates and the slices, then the appendix. */
export function labelledRows(manifest: Manifest): Array<{ labels: SheetLabels }> {
  return [...manifest.sheets, ...(manifest.extras ?? []), ...(manifest.slices ?? []), ...(manifest.appendix ?? [])];
}

/** A fragment's url path as the Worker serves it: the file's own name redirects there. */
export const fragmentPath = (file: string): string => file.replace(/\.html$/, '');

/** Either kind of row carries the two fields a fragment fetch needs. */
export function requestFragment(sheet: { id: string; file: string }): Promise<string> {
  // vite's dev server answers only the file's own name
  const path = import.meta.env.DEV ? sheet.file : fragmentPath(sheet.file);
  return fetch(`${BASE}${path}`).then((res) => {
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res.text();
  });
}
