/**
 * The nested Map without the panel: lay a state tree out, route edges between its boxes and draw it as an SVG string.
 * It imports neither lit nor the DOM, so a build step can draw a Map in Node.
 *
 * @module
 */
export {
  childrenOf,
  FONT_MONO,
  layoutNested,
  monoWidth,
  RADIUS,
  scaleOf,
  ZOOMS,
  type LayoutInput,
  type MapRow,
  type MapState,
  type Measure,
  type NestedLayout,
  type RungOptions,
} from './element/layout.ts';

export {
  mapBoxes,
  renderMapSvg,
  type MapEdgeStyle,
  type MapSvgEdge,
  type MapSvgOptions,
} from './element/map-svg.ts';

export {
  chooseRung,
  drawnIn,
  fits,
  LARGE_METRICS,
  METRICS,
  pack,
  ROOMY_METRICS,
  RUNGS,
  SMALL_METRICS,
  type Box,
  type Drawn,
  type Metrics,
  type Placed,
  type Rung,
  type Size,
} from './element/pack.ts';

export {
  route,
  visibleEnd,
  type Cap,
  type Point,
  type Rect,
  type RouteBox,
  type RouteEdge,
  type Routed,
  type RouteOptions,
} from './element/route.ts';

export { edgeWeight, observedEdges, type ObservedEdge } from './edges.ts';
