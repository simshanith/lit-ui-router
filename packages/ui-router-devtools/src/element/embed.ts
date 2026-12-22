import type { Size } from './pack.ts';

/** The panel's views, in the order its switch offers them. */
export const STATE_VIEWS = ['outline', 'map', 'timeline', 'views'] as const;

export type StateView = (typeof STATE_VIEWS)[number];

/** What `hide` can take away; everything else is the size tier's to decide. */
export const CHROME = ['log', 'inspector', 'path', 'controls'] as const;

export type Chrome = (typeof CHROME)[number];

/** The panel's layouts by its own size, smallest first; `styles.ts` draws each from container queries on the same bounds. */
export type Tier = 'strip' | 'single' | 'tabs' | 'sheet' | 'dock' | 'full';

/** Below this block size the panel is one line. */
export const STRIP_BELOW = 72;

/** Below this block size, at any inline size, the panel shows one view. */
export const SINGLE_BELOW = 240;

/** Below this inline size the panes stack or take turns. */
export const STACK_BELOW = 640;

/** Below this inline size, and under `SHEET_FROM` tall, the panes take turns behind tabs. */
export const TABS_BELOW = 480;

/** From this block size a narrow panel stacks its panes. */
export const SHEET_FROM = 560;

/** From this block size a panel under `STACK_BELOW` wide shows more than one view. */
export const PANES_FROM = 400;

/** From this block size a wide panel lays the drawing over the full log and inspector, as maximised. */
export const FULL_FROM = 640;

export const tierOf = ({ width, height }: Size): Tier => {
  if (height < STRIP_BELOW) return 'strip';

  if (height < SINGLE_BELOW || (width < STACK_BELOW && height < PANES_FROM))
    return 'single';

  if (width < TABS_BELOW) return height < SHEET_FROM ? 'tabs' : 'sheet';

  if (width < STACK_BELOW) return 'sheet';

  return height >= FULL_FROM ? 'full' : 'dock';
};

// The known words of a space-separated attribute, once each, in the order given; unknown words are dropped.
const wordsOf = <T extends string>(
  known: readonly T[],
  value: string | null,
): T[] => {
  const words = (value ?? '').split(/\s+/);

  return known
    .filter((word) => words.includes(word))
    .toSorted((a, b) => words.indexOf(a) - words.indexOf(b));
};

/** `views="map timeline"`: the views offered, in that order; none known offers them all. */
export const viewsOf = (value: string | null): StateView[] | undefined => {
  const views = wordsOf(STATE_VIEWS, value);

  return views.length ? views : undefined;
};

/** `hide="log inspector"`: the chrome taken away. */
export const hiddenOf = (value: string | null): Chrome[] =>
  wordsOf(CHROME, value);

export const isStateView = (value: string | null): value is StateView =>
  STATE_VIEWS.some((view) => view === value);
