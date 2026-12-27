// Shared cross-copy slot tracking for served `<ui-view>` and `LightDomHydrating` elements, with no runtime imports so `register` stays light.
import type { ChildPart } from 'lit';

/** Spelled out because the @lit-labs/ssr DOM shim has no `Node`. */
const COMMENT_NODE = 8 satisfies Node['COMMENT_NODE'];

/**
 * Holds, on a served element, the `ChildPart` of its `uiViewSlot()` /
 * `lightSlot()` directive. Keyed by `Symbol.for` so coexisting package copies
 * read the same record.
 */
const slotPartSymbol: unique symbol = Symbol.for('lit-ui-router-ssr#slot-part');

/** Marks a served view whose render this package hydrated in place. */
const adoptedSymbol: unique symbol = Symbol.for('lit-ui-router-ssr#adopted');

/** Marks a `<ui-view>` walked by `hydrate()` with no `uiViewSlot()` and no served markers. */
const slotlessSymbol: unique symbol = Symbol.for('lit-ui-router-ssr#slotless');

/**
 * Read by this package's served view, and by core 1.26's `UiView`:
 * `{ open, close }` names the served slot pair, and `null` marks a slotless
 * served view whose entire child list is authored fallback.
 */
const servedSlotSymbol: unique symbol = Symbol.for('lit-ui-router#served-slot');

/**
 * The `[open, close]` comment pair bounding a served render.
 *
 * @internal
 */
export interface SlotPair {
  readonly open: Comment;
  readonly close: Comment;
}

/**
 * What a served view reads under `servedSlotSymbol`.
 *
 * @internal
 */
export type ServedSlotBoundary = SlotPair | null;

interface SlotHost {
  [slotPartSymbol]?: ChildPart;
  [slotlessSymbol]?: true;
  [adoptedSymbol]?: true;
  [servedSlotSymbol]?: ServedSlotBoundary;
}

const isComment = (node: Node | null | undefined): node is Comment =>
  node?.nodeType === COMMENT_NODE;

const isPartComment = (
  node: Node | null | undefined,
  prefix: string,
): node is Comment => isComment(node) && node.data.startsWith(prefix);

/**
 * How far `node` moves the plain `lit-part` depth: 1 opens, -1 closes, 0 is anything else.
 *
 * @internal
 */
export const partStep = (node: Node): number => {
  if (isPartComment(node, 'lit-part')) return 1;

  return isPartComment(node, '/lit-part') ? -1 : 0;
};

/**
 * The plain `<!--/lit-part-->` closing `open`, balancing any nested plain pairs between them.
 *
 * @internal
 */
export const matchingClose = (open: Comment): Comment | undefined => {
  let depth = 0;

  for (let node = open.nextSibling; node; node = node.nextSibling) {
    const step = partStep(node);

    if (step < 0 && depth === 0) {
      // SAFETY: `partStep` returns -1 only on a `/lit-part` Comment.
      return node as Comment;
    }

    depth += step;
  }

  return undefined;
};

/**
 * The opening marker of the pair the server wrote around an element's render:
 * the recorded `uiViewSlot()` / `lightSlot()` part's `startNode` when the
 * enclosing hydrate walk passed one, or the first plain `lit-part` direct child.
 *
 * @internal
 */
export const servedPair = (view: Element): Comment | undefined => {
  // SAFETY: symbol-keyed expando on a served element.
  const host = view as Element & SlotHost;

  if (host[slotlessSymbol]) return undefined;

  const part = host[slotPartSymbol];

  if (part) {
    const start = part.startNode;

    return start?.parentNode === view && isPartComment(start, 'lit-part')
      ? start
      : undefined;
  }

  for (const child of view.childNodes) {
    if (isPartComment(child, 'lit-part')) return child;
  }

  return undefined;
};

/**
 * Records the `ChildPart` of a hydrated `uiViewSlot()` / `lightSlot()` on its host element.
 *
 * @internal
 */
export const recordSlotPart = (view: Element, part: ChildPart): void => {
  // SAFETY: symbol-keyed expando on a served element.
  (view as Element & SlotHost)[slotPartSymbol] = part;
};

/**
 * Whether `view` has a recorded `uiViewSlot()` / `lightSlot()` part from the enclosing walk.
 *
 * @internal
 */
export const hasSlotPart = (view: Element): boolean =>
  // SAFETY: symbol-keyed expando on a served element.
  !!(view as Element & SlotHost)[slotPartSymbol];

/**
 * Marks `view` as a slotless `<ui-view>` whose entire child list is authored fallback.
 *
 * @internal
 */
export const markSlotless = (view: Element): void => {
  // SAFETY: symbol-keyed expando on a served element.
  const host = view as Element & SlotHost;
  host[slotlessSymbol] = true;
  host[servedSlotSymbol] = null;
};

/**
 * Whether the enclosing hydrate walk marked `view` as slotless.
 *
 * @internal
 */
export const isSlotless = (view: Element): boolean =>
  // SAFETY: symbol-keyed expando on a served element.
  !!(view as Element & SlotHost)[slotlessSymbol];

/**
 * Resolves the `[open, close]` pair for `view`, if both ends still stand in `view`.
 *
 * @internal
 */
export const findSlotPair = (view: Element): SlotPair | undefined => {
  // SAFETY: symbol-keyed expando on a served element.
  const host = view as Element & SlotHost;

  if (host[slotlessSymbol]) return undefined;

  const part = host[slotPartSymbol];

  if (part) {
    const start = part.startNode;

    if (start?.parentNode !== view || !isPartComment(start, 'lit-part')) {
      return undefined;
    }

    const end = part.endNode;

    const close =
      end?.parentNode === view && isPartComment(end, '/lit-part')
        ? end
        : matchingClose(start);

    return close ? { open: start, close } : undefined;
  }

  const open = servedPair(view);
  const close = open ? matchingClose(open) : undefined;

  return open && close ? { open, close } : undefined;
};

/**
 * Resolves what `UiView` should see as `servedSlot`: `{ open, close }`, `null` for slotless, or `undefined` when no pair is present.
 *
 * @internal
 */
export const resolveServedSlot = (
  view: Element,
): ServedSlotBoundary | undefined => {
  if (isSlotless(view)) return null;

  return findSlotPair(view);
};

/**
 * The published boundary, while both ends of its pair still stand in `view`.
 *
 * @internal
 */
export const servedSlotOf = (view: Element): ServedSlotBoundary | undefined => {
  // SAFETY: symbol-keyed expando on a served element.
  const boundary = (view as Element & SlotHost)[servedSlotSymbol];

  if (!boundary) return boundary;

  return boundary.open.parentNode === view && boundary.close.parentNode === view
    ? boundary
    : undefined;
};

/**
 * Publishes `boundary` for the served view to read on capture and context-request forwarding.
 *
 * @internal
 */
export const setServedSlot = (
  view: Element,
  boundary: ServedSlotBoundary | undefined,
): void => {
  // SAFETY: symbol-keyed expando read by the served view.
  (view as Element & SlotHost)[servedSlotSymbol] = boundary;
};

/**
 * Marks `view` as hydrated in place, so its later renders belong in the part `hydrate()` built.
 *
 * @internal
 */
export const markAdopted = (view: Element): void => {
  // SAFETY: symbol-keyed expando on a served element.
  (view as Element & SlotHost)[adoptedSymbol] = true;
};

/**
 * Whether `view` was hydrated in place.
 *
 * @internal
 */
export const isAdopted = (view: Element): boolean =>
  // SAFETY: symbol-keyed expando on a served element.
  !!(view as Element & SlotHost)[adoptedSymbol];
