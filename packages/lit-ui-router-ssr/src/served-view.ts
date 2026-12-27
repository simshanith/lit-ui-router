// The served variant of `<ui-view>`: the class `lit-ui-router-ssr/register` defines the tag with.
import { noChange } from 'lit';
import type { PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { requestContext } from 'lit-ui-router/context';
import { adoptServedElement, UiView } from 'lit-ui-router/view';
import { devGate } from '#dev-gate';

import { adoptUiViewContext } from './adopt-context.js';
import { bootPendingContext } from './boot-pending.js';
import {
  warnDeferredNeverWoken,
  warnDeferredWithoutClient,
} from './dev-warn.js';
import { ServedFallback, servedFallbackSymbol } from './served-fallback.js';
import { servedMarkerPrefix } from './served-markers.js';
import {
  findSlotPair,
  hasSlotPart,
  isAdopted,
  isSlotless,
  markSlotless,
  resolveServedSlot,
  setServedSlot,
} from './served-slot.js';

/** The attribute `@lit-labs/ssr` writes on a server-rendered custom element. */
const DEFER = 'defer-hydration';

/** Spelled out because the @lit-labs/ssr DOM shim has no `Node`. */
const COMMENT_NODE = 8 satisfies Node['COMMENT_NODE'];

const ELEMENT_NODE = 1 satisfies Node['ELEMENT_NODE'];

/**
 * Whether `node` opens a render's output: lit's own empty child-part comment,
 * or a part marker a render wrote under whatever prefix.
 */
const isRenderMarker = (node: ChildNode | null): boolean => {
  if (!node || node.nodeType !== COMMENT_NODE) return false;
  // SAFETY: `nodeType` is `COMMENT_NODE`, checked above.
  const { data } = node as Comment;

  return data === '' || data.includes('lit-part');
};

/** Whether a served render's own markers, still prefixed, stand among the element's children. */
const holdsServedInterior = (element: Element): boolean =>
  [...element.childNodes].some(
    (node) =>
      node.nodeType === COMMENT_NODE &&
      // SAFETY: `nodeType` is `COMMENT_NODE`, checked above.
      (node as Comment).data.startsWith(servedMarkerPrefix),
  );

/**
 * An element that sleeps under `defer-hydration` while it holds a server
 * render: a served `<ui-view>`, or a light-DOM hydrating element.
 *
 * @internal
 */
export interface ServedSleeper extends HTMLElement {
  /** Mirrors the `defer-hydration` attribute. */
  deferHydration: boolean;
  /** Lit's update request, which a re-attach still asleep makes for itself. */
  requestUpdate(): void;
}

/**
 * The connect half of the sleep: whether the element is deferred from this
 * connect on. A re-attach still owed its wake asks for that update itself,
 * since nothing else will.
 *
 * @param element - the element connecting
 * @param deferredAtConnect - whether an earlier connect found it deferred and it has not woken since
 * @returns the element's new `deferredAtConnect`
 *
 * @internal
 */
export const connectServed = (
  element: ServedSleeper,
  deferredAtConnect: boolean,
): boolean => {
  if (element.deferHydration) return true;

  if (deferredAtConnect) element.requestUpdate();

  return deferredAtConnect;
};

/**
 * Whether the element declines this update: asleep, or detached before its
 * wake ran, which keeps the held nodes and the wake until a re-attach.
 *
 * @param element - the element updating
 * @param deferredAtConnect - whether it is still owed its wake
 *
 * @internal
 */
export const sleepsThrough = (
  element: ServedSleeper,
  deferredAtConnect: boolean,
): boolean =>
  element.deferHydration || (deferredAtConnect && !element.isConnected);

/**
 * Drops the held render: the recorded slot pair when one is known, otherwise
 * every child from the first render marker down, leaving what the author wrote
 * outside it.
 *
 * @param element - the element holding the render
 *
 * @internal
 */
export const dropHeldRender = (element: Element): void => {
  if (hasSlotPart(element)) {
    const slot = findSlotPair(element);

    if (slot) {
      let node: ChildNode | null = slot.open;

      while (node) {
        const next: ChildNode | null = node.nextSibling;
        node.remove?.();

        if (node === slot.close) break;
        node = next;
      }

      return;
    }
  }

  const children = [...element.childNodes];
  const from = children.findIndex((child) => isRenderMarker(child));

  if (from < 0) return;

  // Optionally called: the @lit-labs/ssr DOM shim gives its nodes no `remove`.
  for (const child of children.slice(from)) child.remove?.();
};

/**
 * The first element of the held render: where the server wrote a routed
 * class's element, in the first of `<ui-view>`'s two element slots.
 *
 * @param element - the element holding the render
 *
 * @internal
 */
export const heldElement = (element: Element): Element | undefined => {
  if (isSlotless(element)) return undefined;

  const slot = hasSlotPart(element) ? findSlotPair(element) : undefined;

  if (slot) {
    for (
      let node = slot.open.nextSibling;
      node && node !== slot.close;
      node = node.nextSibling
    ) {
      if (node.nodeType === ELEMENT_NODE) {
        // SAFETY: `nodeType` is `ELEMENT_NODE`, checked above.
        return node as Element;
      }
    }

    return undefined;
  }

  const children = [...element.childNodes];
  const from = children.findIndex((child) => isRenderMarker(child));

  if (from < 0) return undefined;

  for (const child of children.slice(from)) {
    if (child.nodeType === ELEMENT_NODE) {
      // SAFETY: `nodeType` is `ELEMENT_NODE`, checked above.
      return child as Element;
    }
  }

  return undefined;
};

/**
 * Brands the served class, so a second copy of this package recognises the one
 * already registered. `customElements` identity cannot: two copies build two
 * classes.
 */
export const servedViewBrand: unique symbol = Symbol.for(
  'lit-ui-router-ssr#served-view',
);

/**
 * A `<ui-view>` that owns its side of a server render.
 */
export interface ServedUiView extends UiView {
  /**
   * Written by the server on a prerendered view; while it is present the view
   * renders nothing, and removing it wakes and hydrates the element.
   */
  deferHydration: boolean;
  /**
   * Answers the {@link uiViewSlot} part with `noChange`, so the render that
   * reaches it leaves this view's own nodes where they stand.
   */
  renderLight(): typeof noChange;
}

/**
 * The class {@link withServedRender} produces: a `<ui-view>` constructor,
 * branded.
 */
export interface ServedUiViewConstructor {
  /** Builds one served view; the element takes no constructor arguments. */
  new (): ServedUiView;
  /** Identifies this class as a served `<ui-view>` across package copies. */
  readonly [servedViewBrand]: true;
}

/**
 * Whether `constructor` is a served `<ui-view>` class — this package's, or
 * another copy's.
 *
 * @param constructor - the class a registry holds for a tag
 */
export const isServedViewClass = (
  constructor: CustomElementConstructor | undefined,
): boolean =>
  !!constructor &&
  servedViewBrand in constructor &&
  constructor[servedViewBrand] === true;

/**
 * Adds the served-render side of `<ui-view>` to `Base`.
 *
 * The result is still a `<ui-view>`: it extends the class it is given, so
 * `instanceof UiView` holds, an enclosing view adopts it as a parent, and the
 * `ui-view` tag map entry still describes it.
 *
 * What it adds is the element's half of a prerendered page. The view sleeps
 * while `defer-hydration` is on it, rendering nothing and holding the nodes the
 * server drew. Removing the attribute wakes it: it re-seeks its router, so the
 * render it is about to make reads the settled registration, then requests
 * {@link adoptUiViewContext} once and calls the adopter it gets, first
 * handing core the element a routed class rendered on the server, so the
 * view adopts that element rather than building its own. With none, it
 * drops the held render and renders cold, warning in development. A view
 * detached before that wake update runs stays asleep, holding its nodes, until
 * it is attached again. Whatever the author wrote around the held render is
 * the view's fallback set, taken at the wake.
 * `renderLight()` answers the {@link uiViewSlot} part with `noChange`.
 *
 * `lit-ui-router-ssr/register` applies it to `lit-ui-router`'s `UiView` and
 * defines the `ui-view` tag with the result. Apply it by hand to put a served
 * view under a tag of your own, alongside `lit-ui-router/pure` or
 * `lit-ui-router/runtime/pure`, which register nothing.
 *
 * @param Base - `lit-ui-router`'s `UiView`
 * @returns the served class, branded
 *
 * @example
 * ```ts
 * import { adoptServedElement, UiView } from 'lit-ui-router/pure';
 * import { withServedRender } from 'lit-ui-router-ssr/client';
 *
 * customElements.define('app-view', withServedRender(UiView));
 * ```
 */
export const withServedRender = (
  Base: typeof UiView,
): ServedUiViewConstructor & typeof UiView => {
  class ServedView extends Base {
    static readonly [servedViewBrand] = true as const;

    /** @internal */
    @property({ type: Boolean, attribute: DEFER })
    deferHydration = false;

    /** Answers core for the fallback around this view's slot. */
    readonly [servedFallbackSymbol] = new ServedFallback(this);

    /** Set at connect on a deferred view, so the first update that runs is known to be the wake. */
    private deferredAtConnect = false;

    /** @internal */
    override connectedCallback(): void {
      super.connectedCallback();

      this.deferredAtConnect = connectServed(this, this.deferredAtConnect);

      // A deferred view holds a render's nodes behind whatever the author wrote ahead of them.
      if (this.deferHydration && import.meta.env.DEV && devGate()) {
        // A macrotask: the hydrate walk clears the attribute within this task, and a pin answers on the wake update queued inside it; a pending bootstrap re-arms it after its walk.
        const check = (): void => {
          setTimeout(() => {
            if (!this.isConnected || !this.deferHydration || this.hasUpdated)
              return;
            const pending = requestContext(this, bootPendingContext);

            if (pending) {
              pending(check);

              return;
            }

            warnDeferredNeverWoken(this);
          }, 0);
        };

        check();
      }
    }

    /**
     * Declines the connect-time capture while this view holds a server render.
     *
     * A deferred view is a parsed one, and the document parser can connect an
     * element before it fills it, so the capture is the wake's.
     *
     * @internal
     */
    protected override captureContent(): void {
      if (this.deferHydration || this.deferredAtConnect) return;
      super.captureContent();
    }

    /**
     * Declines every update while the view sleeps.
     *
     * A declined update still settles: `updateComplete` resolves `true` while
     * the view is asleep, so awaiting it proves nothing about a render having
     * happened — `hasUpdated` tells the two states apart. lit also marks the
     * declined update complete, so the changed-properties map arrives empty at
     * the wake and carries nothing that changed during a detached sleep.
     *
     * @internal
     */
    protected override shouldUpdate(changed: PropertyValues<this>): boolean {
      // Asleep, or detached before the wake ran: `hasUpdated` stays false and `willUpdate` is skipped, so the held nodes and the wake survive.
      if (sleepsThrough(this, this.deferredAtConnect)) return false;

      return super.shouldUpdate(changed);
    }

    /** @internal */
    protected override willUpdate(changed: PropertyValues<this>): void {
      const waking = this.deferredAtConnect;

      if (waking) {
        this.adoptHeldNodes();
        // The wake is this view's first look at its children.
        this.captureContentInPlace();
      }

      super.willUpdate(changed);

      // lit looks a root part up on `renderBefore` when one is set, and `hydrate()` keyed the adopted one on this element.
      if (waking && isAdopted(this)) {
        this.renderOptions.renderBefore = undefined;
      }
    }

    /** The first attached update after a wake: re-seek the router the hydrate reads, then hand the view to an adopter or drop the foreign nodes. */
    private adoptHeldNodes(): void {
      this.deferredAtConnect = false;
      this.adoptProvidedRouter();

      // The walk that wakes a view in light DOM marks it, and lit's own hydrate of a shadow root has passed every slot by now.
      if (
        !hasSlotPart(this) &&
        this.getRootNode() instanceof ShadowRoot &&
        !holdsServedInterior(this)
      ) {
        markSlotless(this);
      }

      const adopt = requestContext(this, adoptUiViewContext);

      if (adopt) {
        setServedSlot(this, resolveServedSlot(this));

        // Capture (and park when a routed component is active) before `hydrate()` walks this view's children.
        this.captureContentInPlace();

        // Core places the element only when it is an instance of the routed class, so a template view's first element is ignored.
        const served = heldElement(this);

        if (served) adoptServedElement(this, served);

        adopt(this);

        return;
      }

      // Every child is the author's: no render to drop.
      if (isSlotless(this)) return;

      // Rendering over a render's nodes doubles the markup; what the author wrote ahead of them is the capture's.
      dropHeldRender(this);
      warnDeferredWithoutClient(this);
    }

    /** @internal */
    renderLight(): typeof noChange {
      return noChange;
    }
  }

  return ServedView;
};
