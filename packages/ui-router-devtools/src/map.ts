/**
 * The nested Map without the panel: lay a state tree out, route edges between its boxes and draw it as an SVG string.
 * It imports neither lit nor the DOM, so a build step can draw a Map in Node.
 *
 * @module
 */
export {
  layoutNested,
  monoWidth,
  type LayoutInput,
  type MapState,
  type Measure,
  type NestedLayout,
} from './element/layout.ts';

export {
  mapBoxes,
  renderMapSvg,
  type MapEdgeStyle,
  type MapSvgEdge,
  type MapSvgOptions,
} from './element/map-svg.ts';

export type { Size } from './element/pack.ts';

export {
  route,
  type Cap,
  type Point,
  type Rect,
  type RouteBox,
  type RouteEdge,
  type Routed,
  type RouteOptions,
} from './element/route.ts';
