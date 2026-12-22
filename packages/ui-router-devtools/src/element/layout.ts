// The nested Map's layout: states in, packed boxes out. It reads no DOM, so a build step can lay a Map out in Node.
import { ancestorsOf, bareName, childrenOf } from '../fold.ts';
import { segment, truncateMiddle } from '../notation.ts';
import { stateMarks } from './marks.ts';
import {
  chooseRung,
  drawnIn,
  LARGE_METRICS,
  METRICS,
  pack,
  ROOMY_METRICS,
  SMALL_METRICS,
  type Box,
  type Metrics,
  type Placed,
  type Rung,
  type Size,
} from './pack.ts';
import type { Rect } from './route.ts';

/** What the Map reads of a state; a recorded `StateInfo` has all of it. */
export interface MapState {
  /** The state's full name; a box shows its last segment. */
  name: string;
  /** The parent's full name; `null`, absent or a name not among the states makes it top-level. */
  parent?: string | null;
  /** A lazy state, not loaded yet: its name is set in italics with a `Lazy` tag. */
  future?: boolean;
  /** An abstract state: its glyph is a box in place of a ring. */
  abstract?: boolean;
  /** The state declares `redirectTo`. */
  redirects?: boolean;
  /** The redirect's target, when it names one; a direct child is drawn as the default child. */
  redirectTo?: string;
  /** A deep state redirect from `@uirouter/dsr`. */
  dsr?: {
    /** The state the redirect falls back to, if one is declared. */
    default: string | null;
  };
  /** A sticky state from `@uirouter/sticky-states`. */
  sticky?: boolean;
}

/** A drawn box in tree order, as the arrow keys step through them. */
export interface MapRow<S extends MapState = MapState> {
  /** The state the box draws. */
  state: S;
  /** Its depth in the declared tree, from 1; its identity colour follows it. */
  depth: number;
  /** It has child states, drawn or not. */
  hasChildren: boolean;
  /** How many siblings it has, itself included. */
  setsize: number;
  /** Its place among its siblings, from 1. */
  posinset: number;
}

/** A label's width in CSS pixels, set in a CSS `font` shorthand such as `400 12px monospace`. */
export type Measure = (text: string, font: string) => number;

/** What one rung of the fit ladder does to the tree. */
export interface RungOptions {
  /** Compounds off the kept path start closed. */
  collapse: boolean;
  /** A compound whose only child is a compound shares one header with it. */
  merge: boolean;
  /** Long name segments are shortened in the middle. */
  truncate: boolean;
  /** The type size and spacing the rung is drawn at. */
  metrics: Metrics;
}

/** What {@link layoutNested} lays out, and the room and options it lays it out for. */
export interface LayoutInput<S extends MapState = MapState> {
  /** Every state, parents before their children as a router registers them. */
  states: readonly S[];
  /** The room the diagram should fit, in CSS pixels. */
  size: Size;
  /** Measures a label; defaults to {@link monoWidth}, an estimate for a monospace face. */
  measure?: Measure;
  /** The current state, whose name is set bold and whose ancestors stay open. */
  current?: string;
  /** Compounds opened (`true`) or closed (`false`) by hand; the rest follow the rung. */
  folds?: ReadonlyMap<string, boolean>;
  /** @internal Compounds that stay open whatever the rung; the current state's ancestors always do. */
  keep?: Iterable<string>;
  /** @internal The font family the labels are measured in, as `measure` takes it; defaults to the panel's monospace stack. */
  family?: string;
  /** The inline direction runs right to left. */
  rtl?: boolean;
  /** @internal Tries the enlarged rungs, `large` and `roomy`, before the natural one. */
  enlarge?: boolean;
  /** @internal Draws at this place in `ZOOMS` instead of the fitted type size, packed for a room scaled with it. */
  zoom?: number;
  /** @internal The rung a previous layout of the same tree took, which a milder rung must beat by a margin. */
  previous?: Rung;
}

/** A packed Map: where each drawn box is, at which rung of the fit ladder, ready to draw or route edges over. */
export interface NestedLayout<S extends MapState = MapState> {
  /** The states the layout was given, drawn or not. */
  states: readonly S[];
  /** The current state the layout was given. */
  current: string | undefined;
  /** @internal The fit ladder's rung the layout took; `pan` fits nothing. */
  rung: Rung;
  /** @internal What the rung did to the tree. */
  options: RungOptions;
  /** @internal The type size and spacing the boxes are drawn at. */
  metrics: Metrics;
  /** @internal The packed tree, each box offset from its container. */
  placed: Placed;
  /** Every drawn box, relative to the diagram's origin; the edge router and the popover read these. */
  rects: ReadonlyMap<string, Rect>;
  /** @internal Drawn boxes in tree order, for the arrow keys. */
  rows: MapRow<S>[];
  /** @internal Names of the compounds drawn with their children. */
  open: ReadonlySet<string>;
  /** @internal The monospace face the labels were measured in. */
  family: string;
  /** The boxes are mirrored for a right-to-left page. */
  rtl: boolean;
  /** @internal The layout's place in `ZOOMS`. */
  step: number;
}

/** The panel's monospace stack, which `--uird-font-mono` also sets. */
export const FONT_MONO =
  "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";

export { childrenOf };

const CHAR = 0.6;

/** A monospace label's width without a canvas: six tenths of the font size per character. */
export const monoWidth: Measure = (text, font) =>
  text.length * CHAR * Number(/([\d.]+)px/.exec(font)?.[1] ?? 12);

const LEAD = 20;

const OPEN = { collapse: false, merge: false, truncate: false };

const SHUT = { collapse: true, merge: true, truncate: true };

export const OPTIONS: Record<Rung, RungOptions> = {
  large: { ...OPEN, metrics: LARGE_METRICS },
  roomy: { ...OPEN, metrics: ROOMY_METRICS },
  expanded: { ...OPEN, metrics: METRICS },
  collapsed: { ...OPEN, collapse: true, metrics: METRICS },
  merged: { ...SHUT, truncate: false, metrics: METRICS },
  truncated: { ...SHUT, metrics: METRICS },
  small: { ...SHUT, metrics: SMALL_METRICS },
  // Nothing fits, so the type stays the dock's, names stay whole and the viewport pans.
  pan: { ...SHUT, truncate: false, metrics: METRICS },
};

/** The type steps a diagram can be drawn at; zooming moves between them, so type and hairlines are never scaled. */
export const ZOOMS: readonly Metrics[] = [
  SMALL_METRICS,
  METRICS,
  ROOMY_METRICS,
  LARGE_METRICS,
];

/** How far the header's fixed parts are enlarged with the type; the caption rung keeps them. */
export const scaleOf = (metrics: Metrics): number =>
  Math.max(1, metrics.type / METRICS.type);

/** A box's corner radius at the natural type size; `scaleOf` enlarges it with the rest of the header. */
export const RADIUS = 4;

/** How many states a box holds at any depth, which a closed compound shows as its count. */
export const countUnder = (
  children: ReadonlyMap<string | null, readonly MapState[]>,
  name: string,
): number =>
  (children.get(name) ?? []).reduce(
    (total, child) => total + 1 + countUnder(children, child.name),
    0,
  );

/** The name a box shows: the last segment, shortened in the middle on the truncating rungs. */
export const nameOf = (state: MapState, options: RungOptions): string =>
  options.truncate ? truncateMiddle(segment(state.name)) : segment(state.name);

// What every rung shares, worked out once per layout.
interface Tree {
  input: LayoutInput;
  children: ReadonlyMap<string | null, readonly MapState[]>;
  /** Compounds on the active path or holding the selection; these never collapse on their own. */
  keep: ReadonlySet<string>;
  family: string;
  measure: Measure;
}

interface Build extends Tree {
  options: RungOptions;
}

const isOpen = ({ input, keep, options }: Build, name: string): boolean =>
  input.folds?.get(name) ?? (!options.collapse || keep.has(name));

const labelWidth = (
  build: Build,
  state: MapState,
  collapsed: boolean,
  merging: boolean,
): number => {
  const { input, options, family, measure } = build;
  const size = options.metrics.type;
  const scale = scaleOf(options.metrics);
  const weight = state.name === input.current ? 700 : 400;
  const marks = stateMarks(state, input.states).length;
  const font = (w: number) => `${w} ${size}px ${family}`;

  // The count is measured like the name, so a header is never a fraction of a pixel short and elided.
  const count = collapsed
    ? 8 * scale +
      measure(String(countUnder(build.children, state.name)), font(400))
    : 0;

  const name = measure(nameOf(state, options), font(weight));

  // A merging header is the glyph, the name and the chevron that leads to the next one.
  if (merging) return Math.ceil(44 * scale + name);

  const fixed =
    36 +
    (marks ? 4 + marks * 16 : 0) +
    (state.future ? 40 : 0) +
    ((build.children.get(state.name) ?? []).length ? 20 : 0);

  // Padding, the glyph and its gap, then the name and whatever trails it.
  return Math.ceil(fixed * scale + name + count);
};

const buildBox = (build: Build, state: MapState): Box => {
  const kids = build.children.get(state.name) ?? [];
  const open = kids.length > 0 && isOpen(build, state.name);
  const children = open ? kids.map((kid) => buildBox(build, kid)) : [];

  const merge =
    build.options.merge &&
    children.length === 1 &&
    children[0].children.length > 0;

  for (const child of children)
    if (!merge && state.redirectTo === bareName(child.name)) child.lead = LEAD;

  return {
    name: state.name,
    label: labelWidth(build, state, kids.length > 0 && !open, merge),
    merge,
    children,
  };
};

// The current state and its ancestors stay open, with whatever the caller keeps.
const keepOf = (input: LayoutInput): Set<string> => {
  const keep = new Set(input.keep);

  if (input.current === undefined) return keep;

  keep.add(input.current);
  ancestorsOf(input.states, input.current).forEach((name) => keep.add(name));

  return keep;
};

const rowsOf = <S extends MapState>(
  boxes: readonly Box[],
  states: ReadonlyMap<string, S>,
  children: ReadonlyMap<string | null, readonly MapState[]>,
  depth = 1,
): MapRow<S>[] =>
  boxes.flatMap((box, index) => [
    {
      state: states.get(box.name)!,
      depth,
      hasChildren: (children.get(box.name) ?? []).length > 0,
      setsize: boxes.length,
      posinset: index + 1,
    },
    ...rowsOf(box.children, states, children, depth + 1),
  ]);

const openOf = (boxes: readonly Box[]): string[] =>
  boxes.flatMap((box) =>
    box.children.length ? [box.name, ...openOf(box.children)] : [],
  );

const rectsOf = (
  placed: Placed,
  metrics: Metrics,
  origin: { x: number; y: number },
  into: Map<string, Rect> = new Map(),
): Map<string, Rect> => {
  for (const item of drawnIn(placed, metrics)) {
    const at = { x: origin.x + item.x, y: origin.y + item.y };
    into.set(item.box.name, { ...at, width: item.width, height: item.height });
    rectsOf(item.placed, metrics, at, into);
  }

  return into;
};

// The diagram's own box: a single top-level state is drawn at the origin, several share it.
const allRects = (
  placed: Placed,
  metrics: Metrics,
  rtl: boolean,
): Map<string, Rect> => {
  const rects = new Map<string, Rect>();
  const origin = { x: 0, y: 0 };

  if (placed.box)
    rects.set(placed.box.name, {
      ...origin,
      width: placed.width,
      height: placed.height,
    });

  rectsOf(placed, metrics, origin, rects);

  // Boxes are placed from the inline start; the router works in physical coordinates.
  if (rtl)
    for (const [name, rect] of rects)
      rects.set(name, { ...rect, x: placed.width - rect.x - rect.width });

  return rects;
};

const treeOf = (input: LayoutInput): Tree => ({
  input,
  children: childrenOf(input.states),
  keep: keepOf(input),
  family: input.family ?? FONT_MONO,
  measure: input.measure ?? monoWidth,
});

const boxesOf = (tree: Tree, options: RungOptions): Box[] => {
  const build = { ...tree, options };

  return (tree.children.get(null) ?? []).map((state) => buildBox(build, state));
};

/** The first rung of the fit ladder whose packing fits `input.size`, or `pan`. */
export const fitRung = (input: LayoutInput): Rung => {
  const tree = treeOf(input);

  const sizeAt = (rung: Rung, room: Size): Size =>
    pack(boxesOf(tree, OPTIONS[rung]), room, OPTIONS[rung].metrics);

  return chooseRung(sizeAt, input.size, input.previous, input.enlarge);
};

/** Packs the tree at one rung; a zoomed diagram is packed for a room scaled with its type, so it keeps the fitted arrangement. */
export const layoutAt = <S extends MapState>(
  input: LayoutInput<S>,
  rung: Rung,
): NestedLayout<S> => {
  const zoom = input.zoom === undefined ? undefined : ZOOMS[input.zoom];
  const options = zoom ? { ...OPTIONS[rung], metrics: zoom } : OPTIONS[rung];
  const scale = options.metrics.type / OPTIONS[rung].metrics.type;
  const tree = treeOf(input);
  const boxes = boxesOf(tree, options);
  const { size } = input;

  const placed = pack(
    boxes,
    { width: size.width * scale, height: size.height * scale },
    options.metrics,
  );

  const byName = new Map(input.states.map((state) => [state.name, state]));
  const rtl = input.rtl ?? false;

  return {
    states: input.states,
    current: input.current,
    rung,
    options,
    metrics: options.metrics,
    placed,
    rects: allRects(placed, options.metrics, rtl),
    rows: rowsOf(boxes, byName, tree.children),
    open: new Set(openOf(boxes)),
    family: tree.family,
    rtl,
    step: ZOOMS.indexOf(options.metrics),
  };
};

/**
 * Packs the state tree for a room of `input.size`, stepping down the fit ladder until it fits, as the panel's Map does.
 *
 * @example
 * ```ts
 * import { layoutNested } from 'ui-router-devtools/map';
 *
 * const layout = layoutNested({
 *   states: [
 *     { name: 'app' },
 *     { name: 'app.home', parent: 'app' },
 *     { name: 'app.about', parent: 'app' },
 *   ],
 *   size: { width: 480, height: 240 },
 *   current: 'app.home',
 * });
 *
 * console.log(layout.rung, layout.rects.get('app.home'));
 * ```
 */
export const layoutNested = <S extends MapState>(
  input: LayoutInput<S>,
): NestedLayout<S> => layoutAt(input, fitRung(input));
