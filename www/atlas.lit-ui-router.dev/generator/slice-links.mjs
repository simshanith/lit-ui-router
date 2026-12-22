// The way from a published package's name to its family's slice, checked against
// data/census-slices.json. It imports no sheet, so sheet 7 can link through it.
import { readFileSync } from 'node:fs';
import { BASE } from '../app/src/routes.ts';

const PLATE = JSON.parse(readFileSync(new URL('../data/census-slices.json', import.meta.url), 'utf8'));
const SUBJECTS = PLATE.rows.filter((r) => r.kind === 'subject');
const SLUG_OF = new Map(SUBJECTS.map((r) => [r.name, r.slice]));
const SLUG_OF_DIR = new Map(SUBJECTS.map((r) => [r.dir, r.slice]));
const DIR_OF = new Map(SUBJECTS.map((r) => [r.name, r.dir]));
if (SLUG_OF.size !== PLATE.published) throw new Error(`slice-links: ${SLUG_OF.size} packages have a slice, and ${PLATE.published} are published`);

/** The slugs, in the plate's family order. */
export const SLICE_SLUGS = PLATE.slices.map((s) => s.slug);

/** Each slice's subjects, by slug. */
export const SLICE_SUBJECTS = Object.fromEntries(PLATE.slices.map((s) => [s.slug, s.subjects]));

/** The slice that opens a published package, or undefined for any other name. */
export const slugOf = (name) => SLUG_OF.get(name);

/** The same by the member's directory, sheet 7's own key. */
export const slugOfDir = (dir) => SLUG_OF_DIR.get(dir);

/** A published package's directory. */
export const dirOf = (name) => DIR_OF.get(name);

export const sliceHref = (slug, focus) => `${BASE}slice/${slug}/${focus === undefined ? '' : `?focus=${encodeURIComponent(focus)}`}`;
export const roundHref = (id, focus) => `${BASE}${id}/${focus === undefined ? '' : `?focus=${encodeURIComponent(focus)}`}`;

const focusAttr = (focus) => (focus === undefined ? '' : ` data-focus="${focus}"`);

/** A routed link to a slice: the app's delegated click reads `data-slice` and `data-focus`; the href is the no-script path. */
export function sliceAnchor(slug, focus, inner) {
  if (!SLICE_SLUGS.includes(slug)) throw new Error(`slice-links: no slice ${slug}`);
  return `<a class="xref" data-slice="${slug}"${focusAttr(focus)} href="${sliceHref(slug, focus)}">${inner}</a>`;
}

/** A routed link to the city or the plant, focused on a member. */
export const roundAnchor = (id, focus, inner) => `<a class="xref" data-round="${id}"${focusAttr(focus)} href="${roundHref(id, focus)}">${inner}</a>`;

/** A published package's name as a link into its slice, focused on its sheet 7 number `n`; throws on a name no slice opens. */
export function sliceLink(name, n, inner = name) {
  const slug = SLUG_OF.get(name);
  if (!slug) throw new Error(`slice-links: ${name} is a subject of no slice`);
  return sliceAnchor(slug, n, inner);
}
