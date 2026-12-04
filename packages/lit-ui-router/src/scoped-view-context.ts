import type { UIRouter } from '@uirouter/core';

/**
 * Keys, on the router a server render uses, the state the enclosing
 * `<ui-view>` renders for: the server twin of a client view's `viewContext`.
 *
 * A `Symbol.for` key, not an export: `lit-ui-router-ssr` sets it on any copy
 * of `lit-ui-router`, and a copy that predates it ignores it.
 *
 * @internal
 */
export const viewContextSlot: unique symbol = Symbol.for(
  'lit-ui-router#view-context',
);

/** A router as `lit-ui-router-ssr` writes it; `UIRouter` declares no such member. */
interface ViewContextSlot {
  [viewContextSlot]?: string;
}

/**
 * The state name the served `<ui-view>` now rendering with `router` set as
 * the relative base, or `undefined` outside one.
 *
 * @internal
 */
export const servedViewContext = (router: UIRouter): string | undefined =>
  // SAFETY: the slot is optional; a router no served view wrote reads undefined
  (router as ViewContextSlot)[viewContextSlot];
