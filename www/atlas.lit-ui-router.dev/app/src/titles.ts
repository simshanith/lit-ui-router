/**
 * Document titles, in one place: prerender.ts writes them into each page's
 * <title>, and the router sets document.title from the same strings on every
 * client navigation, so the two can never drift.
 */
import type { SheetRow, SliceRow } from './manifest.ts';

const SET = 'The Altitude Atlas';

export const TITLES = {
  gallery: `${SET} — Drawing Set`,
  about: `About — ${SET}`,
  city: `The City, in the Round — ${SET}`,
  plant: `The Working City, in the Round — ${SET}`,
  bricks: `The Brick Assembly, in the Round — ${SET}`,
  builds: `The Builds, in the Round — ${SET}`,
  specimen: `The Type Specimen — ${SET}`,
  colour: `The Colour Standards — ${SET}`,
  log: `Issue Log — ${SET}`,
  notFound: `Not in the set — ${SET}`,
} as const;

// Appendix ids are letter-first: A1 is not "Sheet A1".
export const sheetTitle = (row: SheetRow): string =>
  /^[A-Za-z]/.test(row.num)
    ? `${row.title} — Appendix ${row.num} · ${SET}`
    : `${row.title} — Sheet ${row.num} · ${SET}`;

/** 'THE ELEMENT SLICE' → 'The Element Slice — The Altitude Atlas' */
export const sliceTitle = (row: SliceRow): string =>
  `${row.title.toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase())} — ${SET}`;

/** The title for a state, given the resolved sheet or slice when the state is one. */
export function titleFor(state: string | undefined, sheet?: SheetRow, slice?: SliceRow): string {
  switch (state) {
    case 'atlas.slice':
      return slice ? sliceTitle(slice) : TITLES.gallery;
    case 'atlas.sheet':
      return sheet ? sheetTitle(sheet) : TITLES.gallery;
    case 'atlas.about':
      return TITLES.about;
    case 'atlas.city':
      return TITLES.city;
    case 'atlas.plant':
      return TITLES.plant;
    case 'atlas.bricks':
      return TITLES.bricks;
    case 'atlas.builds':
      return TITLES.builds;
    case 'atlas.specimen':
      return TITLES.specimen;
    case 'atlas.colour':
      return TITLES.colour;
    case 'atlas.log':
      return TITLES.log;
    case 'atlas.notFound':
      return TITLES.notFound;
    default:
      return TITLES.gallery;
  }
}
