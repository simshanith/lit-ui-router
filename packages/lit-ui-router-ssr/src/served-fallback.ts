// The fallback half of a served `<ui-view>`: what stands around its slot, and how it parks. Core's `UiView` calls it.
import type { RenderOptions } from 'lit';

import { servedSlotOf } from './served-slot.js';

const FOLLOWING = 4 satisfies Node['DOCUMENT_POSITION_FOLLOWING'];

/**
 * The text of the comment core's `<ui-view>` ends a render with, ahead of
 * trailing fallback. Core looks for the same text in a cloned view.
 *
 * @internal
 */
export const UI_VIEW_END = 'ui-view-end';

/**
 * The key core's `UiView` finds a view's {@link ServedFallback} under, from
 * `lit-ui-router` 1.27. Core 1.26 reads the served slot itself.
 *
 * @internal
 */
export const servedFallbackSymbol: unique symbol = Symbol.for(
  'lit-ui-router#served-fallback',
);

/** The view as its fallback is captured. */
interface FallbackView extends HTMLElement {
  readonly renderOptions: RenderOptions;
}

const follows = (node: Node, other: Node): boolean =>
  !!(node.compareDocumentPosition(other) & FOLLOWING);

/** The siblings past `node`. */
const nodesAfter = (node: ChildNode): ChildNode[] => {
  const nodes: ChildNode[] = [];

  for (let next = node.nextSibling; next; next = next.nextSibling) {
    nodes.push(next);
  }

  return nodes;
};

/** The children of `view` ahead of `node`. */
const nodesBefore = (view: Element, node: ChildNode): ChildNode[] => {
  const nodes: ChildNode[] = [];

  for (
    let child = view.firstChild;
    child && child !== node;
    child = child.nextSibling
  ) {
    nodes.push(child);
  }

  return nodes;
};

/** Ends `view`'s render ahead of `trailing`, the first fallback node after it. */
const endRender = (view: FallbackView, trailing: ChildNode): Comment => {
  const end = document.createComment(UI_VIEW_END);
  view.insertBefore(end, trailing);
  view.renderOptions.renderBefore = end;

  return end;
};

/** Where a captured set stands around the render. */
interface RenderBounds {
  /** Opens the render behind fallback standing ahead of it. */
  readonly open?: Comment;
  /** Ends the render ahead of fallback standing after it. */
  readonly end?: Comment;
  /** Divides the parked set where the render stood. */
  readonly divider: Comment;
}

/**
 * Answers core for the fallback around a served slot, or for every child of a
 * slotless view. Without a published slot each answer declines, and core takes
 * what stands ahead of the render.
 *
 * Frozen by its releases: `lit-ui-router` 1.27 and `lit-ui-router-ssr` 0.16 pin these three methods and the key.
 *
 * @internal
 */
export class ServedFallback {
  private readonly view: FallbackView;

  /** Set by a capture that found fallback. */
  private bounds?: RenderBounds;

  constructor(view: FallbackView) {
    this.view = view;
  }

  /** Whether `child` stands outside the slot. */
  holds(child: ChildNode): boolean | undefined {
    const slot = servedSlotOf(this.view);

    if (slot === undefined) return undefined;

    return (
      child.parentNode === this.view &&
      (!slot || follows(child, slot.open) || follows(slot.close, child))
    );
  }

  /** The children outside the slot, with the render bounded against them. */
  capture(): ChildNode[] | undefined {
    const { view } = this;
    const slot = servedSlotOf(view);

    if (slot === undefined) return undefined;

    const before = slot ? nodesBefore(view, slot.open) : [];
    const after = slot ? nodesAfter(slot.close) : [...view.childNodes];
    const captured = [...before, ...after];

    if (!captured.length) return captured;

    this.bounds = {
      open: before.length ? slot?.open : undefined,
      end: after.length ? endRender(view, after[0]) : undefined,
      divider: document.createComment(''),
    };

    return captured;
  }

  /**
   * Parks every node outside the render, any the parent's template rendered
   * since the capture included, or puts them back on the side they came from.
   */
  place(fragment: DocumentFragment, park: boolean): boolean {
    const { view, bounds } = this;

    if (!bounds) return false;

    const { open, end, divider } = bounds;

    if (park) {
      fragment.append(
        ...(open ? nodesBefore(view, open) : []),
        divider,
        ...(end ? nodesAfter(end) : []),
      );
    } else {
      end?.after(...nodesAfter(divider));
      divider.remove();

      if (open) view.insertBefore(fragment, open);
    }

    return true;
  }
}
