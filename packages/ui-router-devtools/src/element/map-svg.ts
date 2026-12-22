// The nested Map as an SVG string, in the panel's visual language: static, with no DOM and no lit, for a build step.
import { ancestorsOf, childrenOf } from '../fold.ts';
import { edgeWeight } from '../edges.ts';
import { tokenValue, type TokenName } from '../tokens.ts';
import {
  countUnder,
  monoWidth,
  nameOf,
  RADIUS,
  scaleOf,
  type MapState,
  type MapRow,
  type Measure,
  type NestedLayout,
} from './layout.ts';
import { depthClass, stateMarks, type Mark } from './marks.ts';
import { drawnIn, type Box, type Placed } from './pack.ts';
import {
  route,
  visibleEnd,
  type Point,
  type Rect,
  type RouteBox,
  type RouteEdge,
  type Routed,
} from './route.ts';

/** How an edge is drawn: `redirect` is dashed with an open chevron, `fault` is red. */
export type MapEdgeStyle = 'ok' | 'redirect' | 'fault';

/** An edge to draw between two states; an end hidden in a closed compound is drawn to that compound. */
export interface MapSvgEdge {
  /** The state the edge leaves. */
  from: string;
  /** The state the edge enters; the same as `from` draws a loop. */
  to: string;
  /** Defaults to `ok`. */
  style?: MapEdgeStyle;
  /** Transitions seen along the edge, which set its weight; without one it is drawn at the selected weight. */
  count?: number;
}

/** How {@link renderMapSvg} names and frames the figure. */
export interface MapSvgOptions {
  /** The figure's `<title>`, its accessible name and tooltip. Defaults to `label`, then `State map`. */
  title?: string;
  /** The figure's `<desc>`. Defaults to the drawn tree and its edges in words. */
  description?: string;
  /** An `aria-label` that names the figure in place of its title. */
  label?: string;
  /** Space around the drawing, in CSS pixels. Defaults to 12, the panel's margin. */
  margin?: number;
  /** Measures a label, to place the count after a closed compound's name; pass the layout's own. Defaults to {@link monoWidth}. */
  measure?: Measure;
}

const escape = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

// The colours the figure uses, set once on its root: each a token with the panel's own value as its fallback,
// so the figure draws in the panel's colours on a page without the sheet. A `<style>` element would be global,
// and a Vue template drops one.
const PAINTS = [
  'surface',
  'ink',
  'muted',
  'red',
  'depth-1',
  'depth-2',
  'depth-3',
  'depth-4',
] as const satisfies readonly TokenName[];

const paint = (name: (typeof PAINTS)[number]): string => `var(--map-${name})`;

const rootStyle = (): string =>
  [
    ...PAINTS.map(
      (name) => `--map-${name}: var(--uird-${name}, ${tokenValue(name)})`,
    ),
    'font-variant-ligatures: none',
    'font-variant-numeric: tabular-nums',
  ].join('; ');

// A solid part fills with the glyph's colour, which its group sets as `color`.
const SOLID = 'fill="currentColor" stroke="none"';

// The glyphs' geometry in their 12-unit box, as glyphs.ts draws them in the panel.
const RING = '<circle cx="6" cy="6" r="4.75" />';

const SQUARE = '<rect x="1.25" y="1.25" width="9.5" height="9.5" rx="1" />';

const MARKS: Record<Mark, string> = {
  initial: `<circle ${SOLID} cx="2.5" cy="6" r="2" /><path d="M4.5 6h5.5" /><polyline points="7.5,3.5 10,6 7.5,8.5" />`,
  history: `${RING}<path d="M4.25 3.5v5M7.75 3.5v5M4.25 6h3.5" />`,
  sticky:
    '<rect x="0.75" y="2.25" width="10.5" height="7.5" rx="1" /><path d="M6 3.75v4.5" stroke-dasharray="1.5" />',
};

const INITIAL =
  '<circle cx="4" cy="6" r="3" /><path d="M4 6H13" /><path stroke="none" d="M20 6l-8 -4v8z" />';

type Role = 'current' | 'ancestor' | 'inactive' | 'future';

type Kind = 'open' | 'collapsed' | 'leaf';

const glyphBody = (role: Role, abstract: boolean): string => {
  const outline = abstract ? SQUARE : RING;

  if (role === 'current') return `<circle ${SOLID} cx="6" cy="6" r="5.5" />`;

  if (role === 'ancestor')
    return `${outline}<circle ${SOLID} cx="6" cy="6" r="2" />`;

  return role === 'future'
    ? '<circle cx="6" cy="6" r="4.75" stroke-dasharray="2.487" />'
    : outline;
};

interface Drawing {
  box: Box;
  placed: Placed;
}

// Every drawn box with what the packer knows of it, the merged headers and default-child leads among it.
const drawings = (layout: NestedLayout): Map<string, Drawing> => {
  const found = new Map<string, Drawing>();
  const { placed, metrics } = layout;

  const walk = (at: Placed) => {
    for (const item of drawnIn(at, metrics)) {
      found.set(item.box.name, { box: item.box, placed: item.placed });
      walk(item.placed);
    }
  };

  if (placed.box) found.set(placed.box.name, { box: placed.box, placed });
  walk(placed);

  return found;
};

interface Header {
  layout: NestedLayout;
  state: MapState;
  rect: Rect;
  drawing: Drawing;
  kind: Kind;
  role: Role;
  hidden: number;
  measure: Measure;
}

// The header's parts from the inline start: glyph, name, count; and from the end: fold, marks, tag.
// oxlint-disable-next-line complexity -- one header's parts, each placed in turn; split, the offsets would be passed around
const renderHeader = (header: Header): string => {
  const { layout, state, rect, drawing, kind, role, hidden, measure } = header;
  const { metrics, rtl, family } = layout;
  const s = scaleOf(metrics);
  const mid = Math.min(metrics.head, rect.height) / 2;
  const x = (at: number, width = 0) => (rtl ? rect.width - at - width : at);
  const anchor = rtl ? 'end' : 'start';
  const start = drawing.placed.indent || 8 * s;

  const glyph = (at: number, body: string, cls: string, color: string) =>
    `<g class="${cls}" transform="translate(${x(at, 12 * s)} ${mid - 6 * s}) scale(${s})" fill="none" stroke="currentColor" stroke-width="1.5" style="color: ${color}">${body}</g>`;

  const text = (
    cls: string,
    at: number,
    color: string,
    rest: string,
    content: string,
  ) =>
    `<text class="${cls}" x="${at}" y="${mid}" dominant-baseline="central" style="fill: ${color}" ${rest}>${content}</text>`;

  const name = nameOf(state, layout.options);
  const weight = role === 'current' ? 700 : 400;
  const nameAt = start + 20 * s;

  const parts = [
    glyph(
      start,
      glyphBody(role, state.abstract ?? false),
      'glyph',
      'var(--map-id)',
    ),
    text(
      'name',
      x(nameAt),
      paint(state.future ? 'muted' : 'ink'),
      `text-anchor="${anchor}" font-size="${metrics.type}" font-weight="${weight}"${state.future ? ' font-style="italic"' : ''}`,
      escape(name),
    ),
  ];

  const after = nameAt + measure(name, `${weight} ${metrics.type}px ${family}`);

  if (drawing.box.merge)
    parts.push(
      text(
        'chevron',
        x(after + 8 * s),
        paint('muted'),
        `text-anchor="${anchor}" font-size="${metrics.type}"`,
        '›',
      ),
    );

  if (kind === 'collapsed')
    parts.push(
      text(
        'count',
        x(after + 8 * s),
        paint('muted'),
        `text-anchor="${anchor}" font-size="${metrics.type}"`,
        String(hidden),
      ),
    );

  let end = rect.width - 8 * s;

  if (kind !== 'leaf' && !drawing.box.merge) {
    end = rect.width - 20 * s;

    const points =
      kind === 'open'
        ? '2.5,4.5 6,8 9.5,4.5'
        : rtl
          ? '7.5,2.5 4,6 7.5,9.5'
          : '4.5,2.5 8,6 4.5,9.5';

    parts.push(
      glyph(
        end + 2 * s,
        `<polyline points="${points}" />`,
        'fold',
        paint('muted'),
      ),
    );
    end -= 8 * s;
  }

  // A merging header is sized for its glyph, name and chevron alone, so its marks have no room.
  const marks = drawing.box.merge ? [] : stateMarks(state, layout.states);

  for (const mark of [...marks].reverse()) {
    end -= 12 * s;
    parts.push(
      glyph(end, MARKS[mark.mark], `mark mark-${mark.mark}`, paint('muted')),
    );
    end -= 4 * s;
  }

  if (state.future)
    parts.push(
      text(
        'tag',
        x(end - (marks.length ? 4 * s : 0)),
        paint('muted'),
        `text-anchor="${rtl ? 'start' : 'end'}" font-size="${11 * s}" letter-spacing="0.08em"`,
        'LAZY',
      ),
    );

  return parts.join('');
};

interface Figure {
  layout: NestedLayout;
  children: ReadonlyMap<string | null, readonly MapState[]>;
  path: ReadonlySet<string>;
  found: ReadonlyMap<string, Drawing>;
  measure: Measure;
}

const kindOf = ({ layout, children }: Figure, name: string): Kind => {
  if (layout.open.has(name)) return 'open';

  return (children.get(name) ?? []).length ? 'collapsed' : 'leaf';
};

// At rest only the active path has a role; a lazy state off it is drawn as future.
const roleOf = ({ layout, path }: Figure, state: MapState): Role => {
  if (state.name === layout.current) return 'current';

  if (path.has(state.name)) return 'ancestor';

  return state.future ? 'future' : 'inactive';
};

const renderBox = (figure: Figure, { state, depth }: MapRow): string => {
  const { layout, children, found, measure } = figure;
  const { name } = state;
  const rect = layout.rects.get(name)!;
  const drawing = found.get(name)!;
  const kind = kindOf(figure, name);
  const role = roleOf(figure, state);

  const s = scaleOf(layout.metrics);
  const merged = drawing.placed.indent > 0;
  const stroke = role === 'current' || role === 'ancestor' ? 2 : 1;
  const radius = RADIUS * s;

  const surface = paint('surface');

  // The current state's box is washed with its identity colour; a lazy one's border is dashed.
  const fill =
    role === 'current'
      ? `color-mix(in oklch, var(--map-id) 12%, ${surface})`
      : surface;

  const frame = (dx: number, cls: string, width: number, wash: string) =>
    `<rect class="${cls}" x="${dx + width / 2}" y="${dx + width / 2}" width="${rect.width - width}" height="${rect.height - width}" rx="${radius - width / 2}" stroke-width="${width}"${role === 'future' && cls === 'frame' ? ' stroke-dasharray="4 3"' : ''} style="fill: ${wash}; stroke: var(--map-id)" />`;

  const classes = [
    'box',
    depthClass(depth),
    kind,
    `role-${role}`,
    state.future && 'future',
    merged && 'merged',
    drawing.box.merge && 'merging',
  ].filter(Boolean);

  const lead = drawing.box.lead
    ? `<g class="initial" transform="translate(${layout.rtl ? rect.width + 22 : -22} ${Math.min(layout.metrics.head, rect.height) / 2 - 6})${layout.rtl ? ' scale(-1 1)' : ''}" style="fill: ${paint('ink')}; stroke: ${paint('ink')}">${INITIAL}</g>`
    : '';

  const header = renderHeader({
    layout,
    state,
    rect,
    drawing,
    kind,
    role,
    hidden: kind === 'collapsed' ? countUnder(children, name) : 0,
    measure,
  });

  return `<g class="${classes.join(' ')}" data-name="${escape(name)}" transform="translate(${rect.x} ${rect.y})" style="--map-id: var(--map-depth-${depthClass(depth).slice(1)})">${
    kind === 'collapsed' ? frame(3, 'stack', 1, surface) : ''
  }${merged ? '' : frame(0, 'frame', stroke, fill)}${lead}${header}</g>`;
};

/** The drawn boxes as the edge router takes them. */
export const mapBoxes = (layout: NestedLayout): RouteBox[] => {
  const parents = new Map(layout.states.map((s) => [s.name, s.parent]));

  return [...layout.rects].map(([id, rect]) => ({
    id,
    parent: parents.get(id) ?? null,
    rect,
    head: Math.min(layout.metrics.head, rect.height),
  }));
};

type Drawn = Routed & {
  from: string;
  to: string;
  style: MapEdgeStyle;
  width: number;
};

// Ends hidden in a closed compound move to it, and edges that then share a pair and a style merge.
const routeEdges = (
  layout: NestedLayout,
  edges: readonly MapSvgEdge[],
): Drawn[] => {
  const parents = new Map(layout.states.map((s) => [s.name, s.parent]));

  const end = (name: string) =>
    visibleEnd(
      name,
      (at) => parents.get(at),
      (at) => layout.rects.has(at),
    );

  const wanted = new Map<
    string,
    RouteEdge & { style: MapEdgeStyle; count: number }
  >();

  for (const edge of edges) {
    const from = end(edge.from);
    const to = end(edge.to);

    if (!from || !to) continue;

    const style = edge.style ?? 'ok';
    const id = JSON.stringify([from.id, to.id, style]);
    const seen = wanted.get(id);

    wanted.set(id, {
      id,
      from: from.id,
      to: to.id,
      style,
      count: (seen?.count ?? 0) + (edge.count ?? 0),
      fromStub: seen?.fromStub || from.stub,
      toStub: seen?.toStub || to.stub,
    });
  }

  const sized = [...wanted.values()].map((edge) => ({
    ...edge,
    width: edge.count ? edgeWeight(edge.count) : 2,
  }));

  const byId = new Map(sized.map((edge) => [edge.id, edge]));

  const order = [...byId.keys()];

  // The router returns its own order; the figure keeps the caller's, so a later edge is painted over an earlier one.
  return route(mapBoxes(layout), sized, { dpr: 1 })
    .map((routed) => {
      const edge = byId.get(routed.id)!;

      return {
        ...routed,
        from: edge.from,
        to: edge.to,
        style: edge.style,
        width: edge.width,
      };
    })
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
};

// A line is 1px, 2px when selected or a redirect, 3px for heavy traffic; its caps are 2px or 1px.
const renderEdge = ({ style, width, kind, d, head, caps }: Drawn) => {
  const cap = width === 2 || style === 'redirect' ? 2 : 1;
  const line = width === 3 ? 3 : cap;

  const dash =
    style === 'redirect'
      ? ' stroke-dasharray="5 4"'
      : kind === 'fallback'
        ? ' stroke-dasharray="1 3"'
        : '';

  // A redirect's head is an open chevron, so the two read apart without colour.
  const tip =
    style === 'redirect'
      ? 'd="M-6.5 -3.5L0 0L-6.5 3.5" fill="none" stroke="currentColor" stroke-width="1.5"'
      : 'd="M0 0L-7 -3.5V3.5z" fill="currentColor"';

  const heads = `<path class="head" transform="translate(${head.x} ${head.y}) rotate(${head.angle})" ${tip} />`;

  const capped = caps
    .map(
      (at) =>
        `<path class="cap" d="${at.upright ? `M${at.x} ${at.y - 4}v8` : `M${at.x - 4} ${at.y}h8`}" fill="none" stroke="currentColor" stroke-width="${cap}" />`,
    )
    .join('');

  const classes = [
    'edge',
    `edge-${style}`,
    `w${width}`,
    kind !== 'route' && kind,
  ];

  const color = paint(style === 'fault' ? 'red' : 'ink');

  return `<g class="${classes.filter(Boolean).join(' ')}" style="color: ${color}"><path class="halo" d="${d}" fill="none" stroke-width="6" style="stroke: ${paint('surface')}" /><path class="line" d="${d}" fill="none" stroke="currentColor" stroke-width="${line}"${dash} />${heads}${capped}</g>`;
};

const describe = (layout: NestedLayout, edges: readonly Drawn[]): string => {
  const children = childrenOf(layout.states);
  const byName = new Map(layout.rows.map((row) => [row.state.name, row]));

  const words = (name: string): string => {
    const label = nameOf(byName.get(name)!.state, layout.options);

    if (layout.open.has(name))
      return `${label} (${children
        .get(name)!
        .filter((child) => byName.has(child.name))
        .map((child) => words(child.name))
        .join(', ')})`;

    const hidden = countUnder(children, name);

    return hidden ? `${label} (${hidden} more inside)` : label;
  };

  const tops = layout.rows.filter((row) => row.depth === 1);

  const tree = tops.length
    ? `States: ${tops.map((row) => words(row.state.name)).join(', ')}.`
    : 'No states.';

  const lines = edges.map((edge) => {
    const { from, to } = edge;

    return `${from === to ? `${from} to itself` : `${from} to ${to}`}${edge.style === 'ok' ? '' : `, ${edge.style}`}`;
  });

  return lines.length ? `${tree} Edges: ${lines.join('; ')}.` : tree;
};

const bounds = (
  rects: Iterable<Rect>,
  points: Iterable<Point>,
  lead: number,
) => {
  let [left, top, right, bottom] = [0, 0, 0, 0];

  for (const rect of rects) {
    left = Math.min(left, rect.x - lead);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.width + lead);
    bottom = Math.max(bottom, rect.y + rect.height);
  }

  for (const point of points) {
    left = Math.min(left, point.x);
    top = Math.min(top, point.y);
    right = Math.max(right, point.x);
    bottom = Math.max(bottom, point.y);
  }

  return { x: left, y: top, width: right - left, height: bottom - top };
};

/**
 * Draws a laid-out Map as a standalone SVG string: a box per state, child states inside their parent, and the edges
 * routed between them, in the panel's visual language. Colours come from the `--uird-*` custom properties, each with
 * the panel's own value as its fallback, so a page themes the figure with `ui-router-devtools/tokens.css` or its own.
 * The figure is static: it has no interaction and no motion.
 *
 * @example
 * ```ts
 * import { layoutNested, renderMapSvg } from 'ui-router-devtools/map';
 *
 * const layout = layoutNested({
 *   states: [
 *     { name: 'app' },
 *     { name: 'app.home', parent: 'app' },
 *     { name: 'app.about', parent: 'app' },
 *   ],
 *   size: { width: 480, height: 240 },
 *   current: 'app.about',
 * });
 *
 * const svg = renderMapSvg(layout, [{ from: 'app.home', to: 'app.about' }], {
 *   title: 'Going from home to about',
 * });
 *
 * console.log(svg);
 * ```
 */
export const renderMapSvg = (
  layout: NestedLayout,
  edges: readonly MapSvgEdge[] = [],
  options: MapSvgOptions = {},
): string => {
  const margin = options.margin ?? 12;
  const measure = options.measure ?? monoWidth;
  const found = drawings(layout);
  const routed = routeEdges(layout, edges);

  const figure = {
    layout,
    children: childrenOf(layout.states),
    path: new Set(
      layout.current === undefined
        ? []
        : ancestorsOf(layout.states, layout.current),
    ),
    found,
    measure,
  };

  const boxes = layout.rows.map((row) => renderBox(figure, row));

  const area = bounds(
    layout.rects.values(),
    routed.flatMap((r) => r.points),
    [...found.values()].some(({ box }) => box.lead) ? 22 : 0,
  );

  const x = area.x - margin;
  const y = area.y - margin;
  const width = area.width + margin * 2;
  const height = area.height + margin * 2;
  const label = options.label ? ` aria-label="${escape(options.label)}"` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" class="uird-map" role="img"${label} viewBox="${x} ${y} ${width} ${height}" width="${width}" height="${height}" font-family="${escape(layout.family)}" style="${rootStyle()}"><title>${escape(
    options.title ?? options.label ?? 'State map',
  )}</title><desc>${escape(options.description ?? describe(layout, routed))}</desc><g class="boxes">${boxes.join('')}</g><g class="edges">${routed
    .map(renderEdge)
    .join('')}</g></svg>`;
};
