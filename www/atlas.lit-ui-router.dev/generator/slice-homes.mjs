// A published package's slice and its sheet 7 number, for the sheets and scenes that know a package by name alone.
import { PLACED } from './sheet7.mjs';
import { dirOf, sliceLink, slugOf } from './slice-links.mjs';

const N_OF_DIR = new Map(PLACED.map((p) => [p[2], p[0]]));

/** `{ slug, n }` for a published package, or undefined for any other name. */
export function homeOf(name) {
  const slug = slugOf(name);
  if (!slug) return undefined;
  const n = N_OF_DIR.get(dirOf(name));
  if (n === undefined) throw new Error(`slice-homes: ${name} is a slice's subject and stands on no lot of sheet 7`);
  return { slug, n };
}

/** The package's name as a link into its slice, focused on it; throws on a name no slice opens. */
export const homeLink = (name, inner = name) => sliceLink(name, homeOf(name)?.n, inner);
