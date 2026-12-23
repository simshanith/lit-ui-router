// Server-side marker rewriting shared by the view renderer and the light-element renderer, in a module neither imports through the other.
import { servedMarkerPrefix } from './served-markers.js';

/** The close of the part pair `renderValue` writes around a hydratable value. */
export const PART_CLOSE = '<!--/lit-part-->';

/** Matches every Lit marker comment, plain or already carrying one or more `served:` layers. */
const MARKER_OPEN = new RegExp(
  `<!--(?=(?:${servedMarkerPrefix})*\\/?lit-(?:part|node))`,
  'g',
);

/**
 * Hides the markers this render wrote inside the view from the walk hydrating
 * its surroundings, leaving the outer pair plain for that walk to read.
 *
 * Each enclosing served render adds one `served:` layer, so depth-N interiors
 * carry N layers and peel back one layer per waking boundary.
 *
 * @internal
 */
export const prefixInterior = (markup: string): string => {
  // renderValue always wraps a hydratable value in the pair, so the ends are the pair by construction.
  const open = markup.indexOf('-->') + 3;
  const close = markup.length - PART_CLOSE.length;

  // Every Lit marker inside (plain or already prefixed) gains one layer so nested renders stay hidden until their own boundary wakes.
  const interior = markup
    .slice(open, close)
    .replace(MARKER_OPEN, `<!--${servedMarkerPrefix}`);

  return markup.slice(0, open) + interior + markup.slice(close);
};
