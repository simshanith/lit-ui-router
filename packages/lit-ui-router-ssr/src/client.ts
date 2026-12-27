/**
 * The client half: `bootstrap()` starts the router and hydrates the prerendered
 * root, or renders it cold, and each served `<ui-view>` the walk wakes adopts
 * its markup through `uiViewSlot`.
 *
 * @module
 */
import { hydrate } from '@lit-labs/ssr-client';
import { renderLight } from '@lit-labs/ssr-client/directives/render-light.js';
import type { RenderLightHost } from '@lit-labs/ssr-client/directives/render-light.js';
import { noChange, nothing, render } from 'lit';
import type { ChildPart, RenderOptions } from 'lit';
import { directive } from 'lit/directive.js';
import type { PartInfo } from 'lit/directive.js';
import { getDirectiveClass } from 'lit/directive-helpers.js';
import { provideContext, requestContext } from 'lit-ui-router/context';
import type { ContextRouter } from 'lit-ui-router/context';
import { UiView } from 'lit-ui-router/view';
import { seed } from 'ui-router-server/ssr/client';
import type {
  ResolvePayload,
  SeedOptions,
  SeedReport,
  TransitionOf,
} from 'ui-router-server/ssr/client';
import { devGate } from '#dev-gate';
import { adoptUiViewContext } from './adopt-context.js';
import { isFunction, isString } from './predicates.js';
import { stringify } from './stringify.js';
import { tracerFor } from './trace-categories.js';
import type { Trace } from './trace-categories.js';

export { registerTraceCategory } from './trace-categories.js';

import type { AdoptableView } from './adopt-context.js';
import { bootPendingContext } from './boot-pending.js';
import { UI_VIEW_END } from './served-fallback.js';
import { isLightDomElement } from './light-dom-brand.js';
import { servedMarkerPrefix } from './served-markers.js';
import {
  findSlotPair,
  hasSlotPart,
  isSlotless,
  markAdopted,
  markSlotless,
  partStep,
  recordSlotPart,
  servedPair,
  setServedSlot,
} from './served-slot.js';
import type { SlotPair } from './served-slot.js';
import {
  packageVersion,
  routeOf,
  signatureSelector,
  urlParamsOf,
} from './signature.js';
import type { HydrationSignature } from './signature.js';

export {
  adoptUiViewContext,
  type AdoptableView,
  type AdoptUiViewContext,
  type AdoptUiViewContextKey,
} from './adopt-context.js';

export {
  isServedViewClass,
  type ServedUiView,
  type ServedUiViewConstructor,
  servedViewBrand,
  withServedRender,
} from './served-view.js';

export {
  LightDomHydrating,
  type LightDomHydratingConstructor,
  type LightDomHydratingElement,
  type LitElementConstructor,
} from './light-dom.js';

export type { HydrationSignature } from './signature.js';

/** The attribute `@lit-labs/ssr` writes on a server-rendered custom element. */
const DEFER = 'defer-hydration';

/**
 * What a served `<ui-view>`'s wake came to.
 *
 * - `adopted`: the element hydrated its served nodes, and they are the live ones.
 * - `fell-back`: the served pair did not match the render the client booted
 *   into, was drawn for another state or other url parameters, or was lost;
 *   the view dropped the served interior and rendered cold.
 * - `none`: nothing to adopt — an empty served pair, the address no state
 *   routed, or a view the document served no markers for.
 */
export type AdoptOutcome = 'adopted' | 'fell-back' | 'none';

/**
 * The name of the event a served `<ui-view>` dispatches once its wake's
 * outcome is known.
 */
export const uiViewAdoptEventName = 'ui-view:adopt' as const;

/**
 * The detail of {@link UiViewAdoptEvent}.
 */
export interface UiViewAdoptDetail {
  /** What the wake came to. */
  readonly outcome: AdoptOutcome;
  /** What `hydrate()` threw, or why the view did not adopt; present only on `fell-back`. */
  readonly error?: unknown;
}

/**
 * Dispatched from a served `<ui-view>` at its wake, once per view, bubbling and
 * composed, in production as in development.
 */
export type UiViewAdoptEvent = CustomEvent<UiViewAdoptDetail>;

/**
 * The event a light-DOM hydrating element dispatches from itself at its wake,
 * once its outcome is known. It carries the same detail as {@link
 * uiViewAdoptEventName}, and it does not reach `onAdopt`, which reports views.
 */
export const lightDomAdoptEventName = 'light-dom:adopt' as const;

/** A light-DOM hydrating element's hydration outcome. */
export type LightDomAdoptEvent = CustomEvent<UiViewAdoptDetail>;

/**
 * Receives each served view's outcome, as {@link HydrateRootOptions.onAdopt}.
 */
export type AdoptReporter = (
  view: Element,
  outcome: AdoptOutcome,
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- the thrown value a fallback caught, as the platform reports one
  error?: unknown,
) => void;

/**
 * {@link hydrateRoot}'s options: lit's render options, plus the outcome
 * callback.
 */
export interface HydrateRootOptions extends RenderOptions {
  /**
   * Called with each served view's outcome, at the same moment as its
   * {@link UiViewAdoptEvent}, for every view this call's walk reaches —
   * including one the pin adopts after the provider is released.
   */
  onAdopt?: AdoptReporter;
}

declare global {
  interface HTMLElementEventMap {
    /** A served `<ui-view>`'s hydration outcome; see {@link UiViewAdoptEvent}. */
    'ui-view:adopt': UiViewAdoptEvent;
    /** A light-DOM hydrating element's hydration outcome; see {@link LightDomAdoptEvent}. */
    'light-dom:adopt': LightDomAdoptEvent;
  }
}

// The class `@lit-labs/ssr` routes to `renderLight()` is not exported; its directive function is, and lit's helper reads the class back off a call.
const RenderLightDirective = getDirectiveClass(renderLight())!;

// Subclassed rather than re-flagged: the flag is minified to a different name in the production build of `@lit-labs/ssr-client`, and inheritance carries whichever one this build ships.
class UiViewSlotDirective extends RenderLightDirective {
  /**
   * Wakes the `<ui-view>` this part sits in, with the adopter pinned to it.
   *
   * A directive is constructed at its part by the walk rendering the enclosing
   * template — the root template for a top-level view, the parent view's own
   * template for a nested one — so the views wake parent first, each one before
   * the walk reads its interior.
   */
  constructor(part: PartInfo) {
    super(part);
    // The marker lit's walk wakes a custom element on is emitted only under a host-stack entry `@lit-labs/ssr` leaks for light-DOM renderers, so the wake is owned here instead.
    // SAFETY: the directive renders only in child position, where lit passes the `ChildPart` itself.
    const childPart = part as ChildPart;
    const view = childPart.parentNode;

    if (!(view instanceof Element)) return;

    // The pin keys off the served pair, not the wake below: where that marker is there, lit's own walk cleared the attribute before this part was reached.
    if (isPart(childPart.startNode, 'lit-part')) {
      recordSlotPart(view, childPart);
    }

    if (servedPair(view)) pinAdopter(view, walkPolicy);

    if (view.hasAttribute(DEFER)) view.removeAttribute(DEFER);
  }

  /** The view owns everything between these markers, so the enclosing render leaves them as the view left them. */
  render(): typeof noChange {
    return noChange;
  }

  /** A host `renderLight()` answers, as it does for ssr-client's own directive; a `<ui-view>` has none and keeps its nodes. */
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- hands on a host's renderLight(), which lit types unknown
  override update(part: ChildPart): unknown {
    // SAFETY: a host's `renderLight`, when present, is the `RenderLightHost` method ssr-client calls.
    const host = part.parentNode as Partial<RenderLightHost>;

    return isFunction(host.renderLight) ? host.renderLight() : noChange;
  }
}

/**
 * The hole a `<ui-view>` fills, written at the use site.
 *
 * On the server `@lit-labs/ssr` reaches the renderer's `renderLight()` only
 * through this directive in the element's child part, so the routed markup goes
 * where the template puts it. On the client it wakes the `<ui-view>` it sits
 * in — the enclosing template hydrating is what reaches the directive, parent
 * template first — and resolves to `noChange`, so the walk reads past the
 * interior the server prefixed and a later render of that template leaves the
 * view's own nodes alone. A view holding a served pair is also pinned to {@link
 * hydrateRoot}'s adopter, so a view the app detaches before its own update —
 * which sleeps until it is attached again — is adopted on its return; the pin
 * answers for that one view, once, and comes off. On a cold render there is no
 * pair to adopt and no attribute to remove.
 *
 * @example
 * ```ts
 * import { html } from 'lit';
 * import type { UIRouterLit } from 'lit-ui-router';
 * import { uiViewSlot } from 'lit-ui-router-ssr/client';
 *
 * declare const router: UIRouterLit;
 *
 * html`<ui-router .uiRouter=${router}><ui-view>${uiViewSlot()}</ui-view></ui-router>`;
 * ```
 */
export const uiViewSlot: typeof renderLight = directive(UiViewSlotDirective);

/**
 * The hole a `LightDomHydrating` element fills, written at the use site: the
 * {@link uiViewSlot} directive under a name that does not read as a view.
 *
 * On the server it reaches `LightElementRenderer`'s `renderLight()`, so the
 * element's own render goes where the template puts it. On the client it wakes
 * the element when the enclosing walk reaches it, parent first, and pins the
 * adopter to it.
 *
 * @example
 * ```ts
 * import { html } from 'lit';
 * import { lightSlot } from 'lit-ui-router-ssr/client';
 *
 * declare const title: string;
 *
 * html`<app-card .title=${title}>${lightSlot()}</app-card>`;
 * ```
 */
export const lightSlot: typeof renderLight = uiViewSlot;

/** How one walk's adoptions report: the walk's `onAdopt`, and whether a view's mismatch warns. */
interface AdoptPolicy {
  readonly reporter?: AdoptReporter;
  /** Set by a boot that already warned the document was drawn for another state. */
  readonly quiet?: boolean;
  /** Set by a boot that landed elsewhere: whether a view renders what the document was drawn for. */
  readonly drawn?: (view: AdoptableView) => boolean;
}

/** The policy of the walk in progress, which the pins it sets carry; none outside one, as when a host hydrates its own shadow root. */
let walkPolicy: AdoptPolicy | undefined;

/** Runs `walk` with `policy` as the one the pins it sets carry. */
const walkWith = (policy: AdoptPolicy, walk: () => void): void => {
  const outer = walkPolicy;
  walkPolicy = policy;

  try {
    walk();
  } finally {
    walkPolicy = outer;
  }
};

/**
 * Reports one view's outcome: the event from the view, then the root's
 * callback. A callback that throws goes to `reportError`, as the platform
 * reports a throwing event listener; without it (Node, DOM emulators) the
 * error escapes into the view's update, after its nodes are settled.
 */
const report = (
  view: Element,
  reporter: AdoptReporter | undefined,
  outcome: AdoptOutcome,
  cause?: unknown,
): void => {
  const detail: UiViewAdoptDetail =
    outcome === 'fell-back' ? { outcome, error: cause } : { outcome };

  const light = isLightDomElement(view);

  view.dispatchEvent(
    new CustomEvent(light ? lightDomAdoptEventName : uiViewAdoptEventName, {
      bubbles: true,
      composed: true,
      detail,
    }),
  );

  // `onAdopt` reports views; a light element's outcome is its event alone.
  if (light) return;

  traceAdopt(view, outcome, cause);

  try {
    reporter?.(view, outcome, cause);
  } catch (thrown) {
    if (!isFunction(globalThis.reportError)) {
      throw thrown;
    }

    globalThis.reportError(thrown);
  }
};

/** A thrown value as a trace line shows it: an `Error` by its message, anything else as core's trace writes it. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a thrown value, as the platform reports one
const traceString = (value: unknown): string =>
  value instanceof Error ? value.toString() : stringify(value);

/** The event core's `UIVIEW` trace names each wake outcome by. */
const adoptTraceEvent = {
  adopted: 'Adopted',
  'fell-back': 'Fell back',
  none: 'Rendered cold',
} as const;

// Core's `traceUIViewEvent` checks `UIVIEW` itself, so `HYDRATION` alone hands it a receiver that reads every category on.
const uiViewTracer = ({ uiRouter }: UiView): Trace | undefined => {
  const trace = tracerFor(uiRouter, 'UIVIEW', 'HYDRATION');

  if (!trace || trace.enabled('UIVIEW')) return trace;

  // SAFETY: an Object.create of core's Trace inherits every member; `enabled` keeps its signature.
  return Object.create(trace, { enabled: { value: () => true } }) as Trace;
};

const traceAdopt = (
  view: Element,
  outcome: AdoptOutcome,
  cause: unknown,
): void => {
  if (!(view instanceof UiView)) return;
  const tracer = uiViewTracer(view);
  const { uiViewData, viewContext } = view;

  if (!tracer || !uiViewData) return;
  const state = viewContext?.name;

  tracer.traceUIViewEvent(
    adoptTraceEvent[outcome],
    uiViewData,
    (state === undefined ? '' : ` for state='${state}'`) +
      (outcome === 'fell-back' ? `, cause: ${traceString(cause)}` : ''),
  );
};

const warnMismatch = (
  view: AdoptableView,
  cause: unknown,
  policy: AdoptPolicy,
): void => {
  // DEV folds away in dist/*.js; #dev-gate also closes it under node when NODE_ENV is production.
  if (!import.meta.env.DEV || !devGate() || policy.quiet) return;

  if (isLightDomElement(view)) {
    console.warn(
      'lit-ui-router-ssr: this light-DOM element could not adopt the server render, so it rendered over it instead. Its server and client render() disagree, or a child its use site wrote beside lightSlot() carries bindings of its own.',
      view.localName,
      cause,
    );

    return;
  }

  console.warn(
    'lit-ui-router-ssr: this element could not adopt the server render, so it rendered over it instead. One static document answers a whole family of urls, so a client that boots into another state reaches this legitimately.',
    view.localName,
    cause,
    // A view with no routed component of its own is also what an unbooted router looks like.
    ...(view instanceof UiView && view.viewContext
      ? []
      : [
          'lit-ui-router-ssr: this view had no routed component to adopt against, which is also what a router that never started, or whose first transition was not awaited, looks like: boot with bootstrap(), or call router.start(), await its first successful transition, then hydrateRoot().',
        ]),
  );
};

const isComment = (node: Node | null | undefined): node is Comment =>
  node?.nodeType === Node.COMMENT_NODE;

const isPart = (node: Node | null | undefined, data: string): node is Comment =>
  isComment(node) && node.data.startsWith(data);

/** Matches any Lit marker carrying one or more {@link servedMarkerPrefix} layers. */
const SERVED_LIT_MARKER = new RegExp(
  `^(?:${servedMarkerPrefix})+\\/?lit-(?:part|node)`,
);

const isServedMarker = (node: Node | null | undefined): node is Comment =>
  isComment(node) && SERVED_LIT_MARKER.test(node.data);

/** Whether anything under `node`, its own shadow root included, still carries {@link servedMarkerPrefix}. */
const hasServedMarkers = (node: Node): boolean => {
  if (
    node instanceof Element &&
    node.shadowRoot &&
    hasServedMarkers(node.shadowRoot)
  ) {
    return true;
  }

  return [...node.childNodes].some(
    (child) => isServedMarker(child) || hasServedMarkers(child),
  );
};

/** Strips one {@link servedMarkerPrefix} layer from a served marker comment, leaving anything else alone. */
const revealMarker = (node: Node | null | undefined): void => {
  if (!isServedMarker(node)) return;
  node.data = node.data.slice(servedMarkerPrefix.length);
};

/**
 * Peels one {@link servedMarkerPrefix} layer from every served marker under
 * `node`, shadow roots and nested boundaries included.
 *
 * Each enclosing served render added one layer on the server, so peeling one
 * layer reveals this render's own markers (including parent-authored fallback
 * inside a nested `<ui-view>`) while nested served interiors drop from N to
 * N-1 layers and stay hidden until their own boundary wakes.
 */
const revealSubtree = (node: Node): void => {
  for (const child of node.childNodes) {
    if (child.nodeType === Node.COMMENT_NODE) {
      revealMarker(child);
    } else if (child instanceof Element) {
      if (child.shadowRoot) revealSubtree(child.shadowRoot);
      revealSubtree(child);
    }
  }
};

/** Peels one {@link servedMarkerPrefix} layer from every served marker between `open` and `close`. */
const revealInterior = (open: Comment, close: Comment | undefined): void => {
  for (
    let node = open.nextSibling;
    node && node !== close;
    node = node.nextSibling
  ) {
    if (node.nodeType === Node.COMMENT_NODE) {
      revealMarker(node);
    } else if (node instanceof Element) {
      if (node.shadowRoot) revealSubtree(node.shadowRoot);
      revealSubtree(node);
    }
  }
};

/**
 * Drops a served render standing under no pair: every child from the first one
 * that is, or holds, a served marker, down to the end.
 *
 * What stands ahead of that is the author's, and core takes it as the view's
 * fallback set at this wake.
 */
const dropServedRender = (view: Element): void => {
  const children = [...view.childNodes];

  const from = children.findIndex(
    (child) => isServedMarker(child) || hasServedMarkers(child),
  );

  if (from < 0) return;

  for (const child of children.slice(from)) child.remove();
};

/**
 * Drops the server's nodes from between the pair, which the element renders
 * after: everything up to `close` (or the close matching `open`), nested parts
 * included.
 */
const clearInterior = (open: Comment, close?: Comment): void => {
  let depth = 0;

  for (let node = open.nextSibling; node; node = open.nextSibling) {
    if (node === close) return;
    const step = partStep(node);

    if (step < 0 && depth === 0) return;
    depth += step;
    node.remove();
  }
};

/**
 * Runs `run` while temporarily detaching any sibling nodes outside `[open .. close]`
 * on a `<ui-view>` (fallback not yet parked, e.g. on a mismatch or older core),
 * so `hydrate()` walks only the served pair.
 */
const withSlotIsolated = (
  view: Element,
  open: Comment,
  close: Comment,
  run: () => void,
): void => {
  const before: ChildNode[] = [];

  for (
    let node = view.firstChild;
    node && node !== open;
    node = node.nextSibling
  ) {
    before.push(node);
  }

  const after: ChildNode[] = [];

  for (let node = close.nextSibling; node; node = node.nextSibling) {
    after.push(node);
  }

  const onlyRenderEnd =
    after.length === 1 && isComment(after[0]) && after[0].data === UI_VIEW_END;

  if (!before.length && (!after.length || onlyRenderEnd)) {
    run();

    return;
  }

  for (const node of before) node.remove();

  for (const node of after) node.remove();

  try {
    run();
  } finally {
    for (const node of before) view.insertBefore(node, open);
    const anchor = close.nextSibling;

    for (const node of after) view.insertBefore(node, anchor);
  }
};

/** Whether `view` is a `<ui-view>` on core's own render with no component routed to it. */
const isUnrouted = (view: AdoptableView): boolean =>
  view instanceof UiView &&
  !view.viewContext &&
  view.render === UiView.prototype.render;

/**
 * Adopts one `<ui-view>`'s served markup, or leaves it ready for the cold
 * render that follows.
 *
 * The element holds what {@link UiViewRenderer} wrote for it: a plain outer
 * part pair, and every marker between them carrying {@link
 * servedMarkerPrefix}. Revealing those markers is what makes the interior
 * readable to `hydrate()`, and it happens here rather than in the enclosing
 * walk so a nested view's own interior stays hidden until that view wakes.
 *
 * An empty pair is the address no state routed. Both comments stay: they are
 * the enclosing template's own part markers, and the element renders after
 * them, which is also where a cleared interior leaves it.
 *
 * A view with no pair holds no render of ours: what stands in it is what the
 * author wrote around the hole, and this leaves it alone — the view takes it as
 * its own fallback set at this wake and parks it for the component it renders.
 * A view still carrying prefixed markers under a pair this cannot find is a
 * mismatch, and says so; those nodes are a render's, and they go — every child
 * from the first one that is, or holds, a served marker. What the author wrote
 * ahead of the render stays, and the view takes it as its fallback set.
 *
 * A mismatch is not a bug in every case: one static document answers a family
 * of urls, so a client can boot into a state the document was not drawn for.
 * `hydrate()` throws on that, and the answer is to drop that one element's
 * server nodes rather than a half-built page. `hydrate()` claims the container
 * on its last statement, so a walk that threw leaves nothing to undo.
 *
 * This is the adopter {@link hydrateRoot} provides. The view calls it itself,
 * inside its own `willUpdate`, so every throw path stays inside the mismatch
 * guard: the reveal and the hydrate sit in the fallback together, and nothing
 * escapes into the view's update.
 *
 * Every exit reports the outcome once, from the view and to the policy's reporter, after
 * the view's nodes are settled: `adopted` once hydrated, `fell-back` with the
 * cause once the served render is dropped, `none` when there was nothing to
 * adopt.
 */
const adopt = (view: AdoptableView, policy: AdoptPolicy): void => {
  const { reporter } = policy;

  if (isSlotless(view)) {
    report(view, reporter, 'none');

    return;
  }

  const slot = findSlotPair(view);
  const open = slot?.open ?? servedPair(view);
  const close = slot?.close;

  if (!open) {
    if (!hasServedMarkers(view)) {
      report(view, reporter, 'none');

      return;
    }

    const error = 'the served part pair is gone';
    warnMismatch(view, error, policy);
    dropServedRender(view);
    report(view, reporter, 'fell-back', error);

    return;
  }

  // The address no state routed: nothing between the pair to adopt, and the element renders after it.
  if (isPart(open.nextSibling, '/lit-part')) {
    report(view, reporter, 'none');

    return;
  }

  // Lit's hydrate takes the client's values as committed without writing them, so drawn text would stay.
  if (policy.drawn && !policy.drawn(view)) {
    clearInterior(open, close);
    report(view, reporter, 'fell-back', notDrawn);

    return;
  }

  try {
    revealInterior(open, close);
    const rendered = view.render();

    // With fallback it renders `nothing`, which `hydrate()` accepts as a primitive without clearing the stale served child.
    if (rendered === nothing && isUnrouted(view)) {
      throw new Error('the view has no routed component to adopt against');
    }

    const runHydrate = (): void => {
      walkWith(policy, () => hydrate(rendered, view, view.renderOptions));
      wakeUnmarked([...view.childNodes]);
    };

    if (view instanceof UiView && close) {
      withSlotIsolated(view, open, close, runHydrate);
    } else {
      runHydrate();
    }
  } catch (error) {
    warnMismatch(view, error, policy);
    clearInterior(open, close);
    report(view, reporter, 'fell-back', error);

    return;
  }

  markAdopted(view);
  report(view, reporter, 'adopted');
};

/** Wakes `element`, met outside every nested served interior, when no marker's walk will. */
const wakeElement = (element: Element): void => {
  if (!(element instanceof UiView)) {
    element.removeAttribute(DEFER);
  } else if (hasSlotPart(element)) {
    setServedSlot(element, findSlotPair(element));
  } else if (!hasServedMarkers(element)) {
    markSlotless(element);
    element.removeAttribute(DEFER);
  }
};

/**
 * Wakes what `@lit-labs/ssr` deferred under `nodes` and wrote no marker for, so
 * no walk reaches it: every deferred element outside a nested served interior,
 * plus any slotless `<ui-view>` whose entire child list is authored fallback.
 * Also publishes the resolved slot pair onto each nested `<ui-view>` so
 * the served view can tell core which children are fallback before its wake runs.
 *
 * The walk steps over a nested served interior, which that boundary's own wake
 * walks, so each element is visited once however deep the views nest.
 *
 * The walk visits the children each element had when the walk reached it: one a
 * waking element adds synchronously is not visited, and one it removes or moves
 * is still woken, wherever it now stands.
 *
 * @param nodes - a child list copied before anything in it woke
 * @param interior - the pair among `nodes` to step over, when they are a nested view's
 */
const wakeUnmarked = (
  nodes: readonly ChildNode[],
  interior?: SlotPair,
): void => {
  let inside = false;

  for (const node of nodes) {
    if (node === interior?.open) inside = true;

    if (node === interior?.close) inside = false;

    if (inside || !(node instanceof Element)) continue;
    const children = [...node.childNodes];
    wakeElement(node);

    if (isLightDomElement(node)) continue;

    if (!(node instanceof UiView) || isSlotless(node)) {
      wakeUnmarked(children);

      continue;
    }

    const slot = findSlotPair(node);

    if (slot) wakeUnmarked(children, slot);
  }
};

/** The views this walk, or an earlier one, already pinned. */
const pinned = new WeakSet<Element>();

/**
 * Pins {@link adopt} to the one served view the walk is passing.
 *
 * A view requests the adopter on its own update, which runs after the walk that
 * woke it, and a request only reaches the container's provider while the view
 * is still under the container. A view the app detaches in between sleeps until
 * it is attached again, and that can be anywhere. This provider sits on the
 * element itself, so the view's own request reaches it at the target phase
 * wherever it wakes, and whether or not the root provider is still installed.
 *
 * It answers its own view once and stands down, and a second walk over that
 * element adds nothing; an element that never wakes carries its listener to the
 * garbage collector. A descendant view whose request passes through on its way
 * out is adopted too, and leaves the pin armed for the view it belongs to.
 * The pin carries the policy of the walk that set it, so the view reports to
 * its `onAdopt` wherever and whenever it wakes. A pin set outside any walk —
 * by a host hydrating its own shadow root after the root walk — asks the
 * adopter above the view first, so a view in a shadow root reports to the
 * `onAdopt` of the container it sits in, and adopts on its own only when
 * nothing above answers.
 */
const pinAdopter = (view: Element, policy: AdoptPolicy | undefined): void => {
  if (pinned.has(view)) return;
  pinned.add(view);
  let release = (): void => {};

  release = provideContext(view, adoptUiViewContext, (woken) => {
    // A descendant's request passes through this element and is answered; only this view's own spends the pin.
    if (woken === view) release();

    if (policy) {
      adopt(woken, policy);

      return;
    }

    // SAFETY: a served view requests the adopter only on an attached update, and a descendant only under it.
    const above = requestContext(view.parentNode!, adoptUiViewContext);

    if (above) {
      above(woken);

      return;
    }

    adopt(woken, {});
  });
};

/** Whether parsed JSON is an object whose `version` is a string, the only member HydrationSignature requires. */
const isHydrationSignature = (value: unknown): value is HydrationSignature =>
  typeof value === 'object' &&
  value !== null &&
  'version' in value &&
  typeof value.version === 'string';

/** The JSON a signature block carries, or null when it does not parse to one with a version. */
const parseSignature = (json: string): HydrationSignature | null => {
  try {
    const signature: unknown = JSON.parse(json);

    return isHydrationSignature(signature) ? signature : null;
  } catch {
    return null;
  }
};

/**
 * Reads the hydration signature `prerender()` wrote ahead of the render a
 * container holds: the version of this package that drew the document, and
 * the state and parameter values it was drawn for.
 *
 * The signature is a `<script type="application/json" data-lit-ui-router-ssr>`
 * data block among the container's own children, so this reads no deeper than
 * they are; the first one wins. It reads the same before and after a
 * {@link hydrateRoot} that adopts, which leaves the block in place; one that
 * returns `false` clears the container.
 *
 * Only `version` is checked. `state` and `params` are whatever the block
 * carries, so narrow them before use. Read it before {@link hydrateRoot}, which
 * clears a container it does not adopt.
 *
 * @example
 * ```ts
 * import { hydrateRoot, readHydrationSignature } from 'lit-ui-router-ssr/client';
 * import type { TemplateResult } from 'lit';
 * import type { UIRouterLit } from 'lit-ui-router';
 *
 * declare const booted: Promise<void>;
 * declare const root: HTMLElement;
 * declare const router: UIRouterLit;
 * declare function page(router: UIRouterLit): TemplateResult;
 *
 * await booted;
 * const { state } = readHydrationSignature(root) ?? {};
 * const bootedWhereDrawn = state === router.globals.current.name;
 * const release = hydrateRoot(root, page(router));
 * ```
 *
 * @param container - the element the server's markup was written into
 * @returns the signature, or `null` when the container holds none, or one that
 * does not parse to an object with a string `version`
 */
export function readHydrationSignature(
  container: ParentNode,
): HydrationSignature | null {
  const block = signatureBlockIn(container);

  return block ? parseSignature(block.text) : null;
}

/**
 * Reads the resolve payload `prerender()` wrote into the container's
 * {@link readHydrationSignature | hydration signature}: the state and url
 * parameters the document was drawn for, and the values its resolves settled
 * on, keyed by state name, then by resolve token.
 *
 * {@link bootstrap} reads it on its own. A boot that calls {@link hydrateRoot}
 * directly hands it to `seed` from `ui-router-server/ssr/client` before the
 * router starts.
 *
 * @example
 * ```ts
 * import { readResolvePayload } from 'lit-ui-router-ssr/client';
 * import { seed } from 'ui-router-server/ssr/client';
 * import type { UIRouterLit } from 'lit-ui-router';
 *
 * declare const root: HTMLElement;
 * declare const router: UIRouterLit;
 *
 * seed(router, readResolvePayload(root));
 * router.start();
 * ```
 *
 * @param container - the element the server's markup was written into
 * @returns the payload, or `undefined` when the container holds no signature,
 * one from another release line of this package, or one without `resolves`
 */
export function readResolvePayload(
  container: ParentNode,
): ResolvePayload | undefined {
  return payloadIn(readHydrationSignature(container));
}

/** The payload a signature from this release line carries, if it carries one. */
const payloadIn = (
  signature: HydrationSignature | null,
): ResolvePayload | undefined => {
  if (
    signature?.resolves === undefined ||
    releaseLine(signature.version) !== releaseLine(packageVersion)
  )
    return undefined;

  // SAFETY: `prerender()` writes `resolves` from a `ResolvePayload`, beside the state and params it was drawn for; `seed` throws on a `null` one.
  return signature as ResolvePayload;
};

/** The container's own signature block, if it holds one. */
const signatureBlockIn = (
  container: ParentNode,
): HTMLScriptElement | undefined =>
  [...container.children].find((child): child is HTMLScriptElement =>
    child.matches(signatureSelector),
  );

/** Whether the block is followed, past whitespace, by the opening marker of the render it precedes. */
const precedesRender = (block: Element): boolean => {
  let node = block.nextSibling;

  // SAFETY: `nodeType` is `TEXT_NODE`, checked first.
  while (node?.nodeType === Node.TEXT_NODE && !(node as Text).data.trim()) {
    node = node.nextSibling;
  }

  return isPart(node, 'lit-part');
};

/** The release line a version belongs to: `0.<minor>` below 1.0, where a minor breaks, and the major above it. */
const releaseLine = (version: string): string => {
  const [major = '', minor = ''] = version.split('.');

  return major === '0' ? `0.${minor}` : major;
};

const warnVersionSkew = (served: string): void => {
  // DEV folds away in dist/*.js; #dev-gate also closes it under node when NODE_ENV is production.
  if (!import.meta.env.DEV || !devGate()) return;
  console.warn(
    'lit-ui-router-ssr: this document was prerendered by a release line this client does not adopt, so hydrateRoot() left it to a cold render. Prerender it again with the version the client ships. Prerendered by, then client:',
    served,
    packageVersion,
  );
};

const warnMarkersStripped = (): void => {
  // DEV folds away in dist/*.js; #dev-gate also closes it under node when NODE_ENV is production.
  if (!import.meta.env.DEV || !devGate()) return;
  console.warn(
    'lit-ui-router-ssr: this document carries a hydration signature but no lit-part marker follows it, so hydrateRoot() left it to a cold render. hydrate() reads html comments: serve prerendered pages without stripping them.',
  );
};

/** The container's signature when this build adopts it, ahead of a render with its markers; either miss warns in development. */
const readAdoptable = (container: HTMLElement): HydrationSignature | null => {
  const block = signatureBlockIn(container);
  const signature = block && parseSignature(block.text);

  if (!signature) return null;

  if (releaseLine(signature.version) !== releaseLine(packageVersion)) {
    warnVersionSkew(signature.version);

    return null;
  }

  if (precedesRender(block)) return signature;
  warnMarkersStripped();

  return null;
};

/** Empties the container, so a cold render draws the page once and no served view wakes without an adopter. */
const makeCold = (container: HTMLElement): void => {
  container.replaceChildren();
};

/**
 * Adopts a server-rendered container, and the `<ui-view>`s that wake under it.
 *
 * The container's {@link readHydrationSignature | hydration signature} is read
 * first, and decides whether there is anything to adopt. A container with no
 * signature renders cold, and so does one whose signature names another release
 * line of this package — another minor below 1.0, another major from 1.0 — with
 * a development warning naming both versions, and so does one whose signature
 * no `lit-part` marker follows, as a comment-stripping minifier leaves it. Each
 * time the container is emptied and this returns `false`, so the caller's
 * `render()` draws the page once. A container this adopts keeps its signature.
 *
 * {@link adoptUiViewContext} is provided on `container` with core's
 * `provideContext()` first, so a view woken by the walk finds it; `hydrate()`
 * then runs over `container`. The walk reaches each `<ui-view>`'s {@link
 * uiViewSlot} part, which wakes that view; the view re-seeks its router,
 * requests the adopter and calls it, which reveals the markers the server
 * prefixed for that view and hydrates the element's own render against them.
 * That hydrate reaches the slot parts of the views nested inside the routed
 * component the same way, parent first. The walk also pins the adopter to every
 * served view it passes: a view the app detaches between the walk and its own
 * update sleeps until it is attached again, and the pin is what adopts it then,
 * after this call's provider is released. A view the walk never reached — one
 * outside `container`, or one whose attribute the app cleared itself after the
 * release — is answered by nobody: core drops its held nodes and warns in
 * development. An element the render deferred and wrote no marker for is woken
 * once the walk has finished, since nothing in the walk reaches it — except
 * one inside a `<ui-view>`, which wakes once that view has hydrated its own
 * render, so a routed element never wakes ahead of the view that routes it.
 *
 * The provider answers synchronously and stops immediate propagation, so an
 * outer provider never answers the same request twice. It outlives this call,
 * because a nested view wakes on its parent's own update rather than inside the
 * root walk. Release it once the page has settled. A second call on the same
 * container throws out of `hydrate()`, which already holds a live render there,
 * and releases its own provider before rethrowing, so the live one keeps
 * answering.
 *
 * Each served view that wakes under the walk reports what its wake came to — an
 * {@link AdoptOutcome} — once, as a {@link UiViewAdoptEvent} dispatched from
 * the view, and to `options.onAdopt` when given. The pin carries that callback,
 * so a view adopted after the release still reaches it.
 *
 * A `hydrate()` that throws is rethrown, over a container emptied the same
 * way. The caller renders into it.
 *
 * {@link bootstrap} runs the whole boot around this call. Called directly, the
 * boot is the router first: `seed` the router with {@link readResolvePayload},
 * `router.start()`, await its first successful transition, then this call.
 * The walk commits `.uiRouter` onto `<ui-router>` and each woken `<ui-view>`
 * re-seeks the router before its own first render, so the views find the
 * settled router rather than the placeholder they registered against. Nothing constrains when `lit-ui-router-ssr/register` is
 * imported.
 *
 * @example
 * ```ts
 * import { hydrateRoot } from 'lit-ui-router-ssr/client';
 * import { render, type TemplateResult } from 'lit';
 * import type { UIRouterLit } from 'lit-ui-router';
 *
 * declare const booted: Promise<void>;
 * declare const root: HTMLElement;
 * declare const router: UIRouterLit;
 * declare function page(router: UIRouterLit): TemplateResult;
 *
 * await booted;
 * const release = hydrateRoot(root, page(router));
 * if (!release) render(page(router), root);
 * ```
 *
 * @param container - the element the server's markup was written into
 * @param value - the same template the server rendered, with every `<ui-view>` hole empty
 * @param options - lit render options, passed on to `hydrate()`, and `onAdopt`
 * @returns the function that releases the provider, or `false`, over an emptied container, when there is nothing to adopt — no signature, as on a cold client render or a dev server, one from another release line, or one no render marker follows
 */
export function hydrateRoot(
  container: HTMLElement,
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- any value lit renders, as lit's render() and hydrate() take it
  value: unknown,
  options: HydrateRootOptions = {},
): false | (() => void) {
  const { onAdopt, ...renderOptions } = options;

  if (!readAdoptable(container)) {
    makeCold(container);

    return false;
  }

  return adoptRoot(container, value, renderOptions, { reporter: onAdopt });
}

/** {@link hydrateRoot} past its signature check: provide the adopter, walk, and wake what the walk passed by. */
const adoptRoot = (
  container: HTMLElement,
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- any value lit renders, as lit's render() and hydrate() take it
  value: unknown,
  renderOptions: RenderOptions,
  policy: AdoptPolicy,
): (() => void) => {
  const release = provideContext(container, adoptUiViewContext, (view) =>
    adopt(view, policy),
  );

  try {
    walkWith(policy, () => hydrate(value, container, renderOptions));
  } catch (error) {
    release();
    makeCold(container);
    throw error;
  }

  wakeUnmarked([...container.childNodes]);

  return release;
};

/** What {@link bootstrap} came to, once the page is live. */
export type BootstrapOutcome = 'adopted' | 'cold';

/**
 * How a boot compares with the {@link readHydrationSignature | hydration
 * signature} the document carried.
 *
 * - `matched`: the boot transition landed on the state and url parameters the
 *   signature names.
 * - `elsewhere`: the document carried a signature, and the boot landed on
 *   another state or other parameters — a redirect, or a static host serving
 *   one document for a family of urls. A signed document whose boot landed no
 *   transition reports this too, beside `outcome: 'cold'` and its `error`.
 * - `absent`: the document carried no signature.
 *
 * A signature from another release line, or one no render marker follows, is
 * still compared, though the container renders cold.
 */
export type BootstrapSignature = 'matched' | 'elsewhere' | 'absent';

/**
 * What one view came to, as {@link BootstrapResult.views} reports it: its
 * {@link AdoptOutcome}, or `pending` for a view the document was drawn with
 * that had not woken when {@link bootstrap} resolved.
 */
export type BootstrapViewOutcome = AdoptOutcome | 'pending';

/** One view's entry in {@link BootstrapResult.views}. */
export interface BootstrapViewReport {
  /** What the view came to; see {@link BootstrapViewOutcome}. */
  readonly outcome: BootstrapViewOutcome;
  /** The view that reported; absent on a `pending` one. */
  readonly view?: Element;
  /** What `hydrate()` threw, or why the view did not adopt; present only on `fell-back`. */
  readonly error?: unknown;
}

/** What {@link bootstrap} resolves with. */
export interface BootstrapResult {
  /**
   * What the root hydrate came to, not each view. `adopted`: the served
   * document was hydrated, and each served view reported its own {@link
   * AdoptOutcome}, which {@link BootstrapResult.views} collects; a document
   * whose views all rendered cold still reports `adopted` here. `cold`: the
   * container was emptied and the template rendered into it.
   */
  readonly outcome: BootstrapOutcome;
  /** How the boot compares with the document's hydration signature; see {@link BootstrapSignature}. */
  readonly signature: BootstrapSignature;
  /**
   * Each served view's outcome, keyed by the view's fully qualified name
   * (`$default`, `$default.$default`, `$default.aside`): every view the
   * signature says the document was drawn with, in the order it lists them,
   * then any other view that woke and requested the adopter, such as one that
   * woke with no served render. A drawn view not yet woken is `pending`; the
   * first view to report under a name holds it. A snapshot taken as the call
   * resolves: a view that adopts later still reports to `onAdopt` and its
   * {@link UiViewAdoptEvent}. Empty on a cold boot.
   */
  readonly views: ReadonlyMap<string, BootstrapViewReport>;
  /**
   * The boot transition's `Rejection`, or what the root `hydrate()` threw;
   * present only on a cold boot that one of them caused.
   */
  readonly error?: unknown;
}

/**
 * {@link bootstrap}'s options: {@link HydrateRootOptions}, plus the boot
 * transition's seed, and the `transport` and `onSeed` handed to `seed` with it.
 */
export interface BootstrapOptions
  // oxlint-disable-next-line typescript/no-unnecessary-type-arguments -- the default is core's transition, and this one is the runtime's under its tag map
  extends HydrateRootOptions, SeedOptions<TransitionOf<ContextRouter>> {
  /**
   * Resolved values the document was drawn with, handed to `seed` from
   * `ui-router-server/ssr/client` before the router starts, so the boot
   * transition adopts them in place of running their resolve functions. It
   * takes the place of the payload the container's signature carries.
   */
  readonly payload?: ResolvePayload;
}

/** Core's `RejectType.SUPERSEDED`, the same number on `ui-router-runtime`. */
const SUPERSEDED = 2;

/** How the boot transition ended: the transition that succeeded, the rejection that failed it, or neither when the url started none. */
type BootLanding =
  | { readonly transition: TransitionOf<ContextRouter> }
  | { readonly error: unknown }
  | Record<string, never>;

/** Starts `router` and settles on its boot transition, following redirects and supersessions to the one that lands. */
const startBoot = (router: ContextRouter): Promise<BootLanding> =>
  new Promise<BootLanding>((resolve) => {
    const { transitionService } = router;
    let created = false;

    const off = (): void => {
      offCreate();
      offSuccess();
      offError();
    };

    const land = (landing: BootLanding): void => {
      off();
      resolve(landing);
    };

    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const offCreate = transitionService.onCreate({}, () => {
      created = true;
    }) as () => void;

    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const offSuccess = transitionService.onSuccess({}, (transition) =>
      land({ transition }),
    ) as () => void;

    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const offError = transitionService.onError({}, (transition) => {
      const error = transition.error();
      const type: number = error.type;

      // A redirect or a newer transition took over; the boot lands with whichever succeeds.
      if (type !== SUPERSEDED) land({ error });
    }) as () => void;

    try {
      router.start();
    } catch (error) {
      off();
      throw error;
    }

    if (!created) land({});
  });

/** Why a view drawn for another state or other url parameters fell back. */
const notDrawn = 'the view was drawn for another state or other url parameters';

/**
 * Whether a view renders a state on the path the document was drawn for, with
 * the url parameter values it was drawn with, its own and inherited. A view
 * with no routed state is left to its hydrate.
 */
const drawnView =
  (signature: HydrationSignature, router: ContextRouter) =>
  (view: AdoptableView): boolean => {
    if (!(view instanceof UiView) || !view.viewContext) return true;
    // SAFETY: a lit view's `$context` is the state object that declared it.
    const state = view.viewContext as ContextRouter['globals']['$current'];
    const drawnState = router.stateRegistry.get(String(signature.state));

    if (!drawnState?.$$state?.().path.includes(state)) return false;

    // SAFETY: `prerender()` writes `params` as an object keyed by parameter id; a missing key compares as undefined.
    const drawnParams = (signature.params ?? {}) as Partial<
      ReturnType<typeof urlParamsOf>
    >;

    return Object.entries(urlParamsOf(state, router.globals.params)).every(
      ([id, value]) =>
        JSON.stringify(value) === JSON.stringify(drawnParams[id]),
    );
  };

/** Whether the router stands where the signature says the document was drawn. */
const signatureMatches = (
  signature: HydrationSignature,
  router: ContextRouter,
): boolean =>
  JSON.stringify([signature.state, signature.params]) ===
  JSON.stringify(routeOf(router.globals));

const warnBootElsewhere = (
  signature: HydrationSignature,
  router: ContextRouter,
  fellBack: number,
): void => {
  // DEV folds away in dist/*.js; #dev-gate also closes it under node when NODE_ENV is production.
  if (!import.meta.env.DEV || !devGate()) return;
  console.warn(
    'lit-ui-router-ssr: this document was drawn for another state than the one the client booted into, so bootstrap() rendered the views that differ cold and adopted the rest. One static document answers a whole family of urls, and a boot transition can redirect, so this is legitimate. Drawn for, booted into, views rendered cold:',
    signature.state,
    router.globals.current.name,
    fellBack,
  );
};

const warnNoneAdopted = (
  views: ReadonlyMap<string, BootstrapViewReport>,
): void => {
  // DEV folds away in dist/*.js; #dev-gate also closes it under node when NODE_ENV is production.
  if (!import.meta.env.DEV || !devGate()) return;
  console.warn(
    'lit-ui-router-ssr: this document booted into the state it was drawn for, but none of the views it was drawn with adopted the served render, so the page shows a client render. A build step that renders the finished page again, or a script that replaces the served views before boot, leaves this. Each view, by name:',
    Object.fromEntries(
      [...views].map(([name, { outcome }]) => [name, outcome]),
    ),
  );
};

/** Whether none of `reports` adopted. */
const noneAdopted = (reports: readonly BootstrapViewReport[]): boolean =>
  !reports.some(({ outcome }) => outcome === 'adopted');

/**
 * Warns once in development when no drawn view adopted: at resolve, once one
 * has reported; with every drawn view still pending, once they all have. A
 * document drawn with no view has none to adopt, and stays silent.
 */
const checkSomeAdopted = (tracker: ViewTracker): void => {
  const reports = tracker.drawnReports();

  if (reports.length === 0 || !noneAdopted(reports)) return;

  if (reports.some(({ outcome }) => outcome !== 'pending')) {
    warnNoneAdopted(tracker.snapshot());

    return;
  }

  tracker.whenDrawnReported(() => {
    if (noneAdopted(tracker.drawnReports()))
      warnNoneAdopted(tracker.snapshot());
  });
};

/** The view names a signature lists, or none when it lists none. */
const drawnViewsOf = (signature: HydrationSignature): readonly string[] =>
  Array.isArray(signature.views) ? signature.views.filter(isString) : [];

/** Collects what each view reports to a boot's adopter, against the views its document was drawn with. */
interface ViewTracker {
  /** Records a report, then hands it on. */
  readonly reporter: AdoptReporter;
  /** Every view that has reported, so awake: one that sleeps never reports. */
  readonly awake: () => readonly UiView[];
  /** Each view's report so far, drawn views first, the pending ones included. */
  readonly snapshot: () => ReadonlyMap<string, BootstrapViewReport>;
  /** Each drawn view's report so far, in the signature's order, the pending ones included. */
  readonly drawnReports: () => readonly BootstrapViewReport[];
  /** Runs `done` once every drawn view has reported, at once when they have. */
  readonly whenDrawnReported: (done: () => void) => void;
}

const trackViews = (
  drawn: readonly string[],
  onward: AdoptReporter,
): ViewTracker => {
  const reports = new Map<string, BootstrapViewReport>();
  const waiting = new Set(drawn);
  const awake: UiView[] = [];
  const done: (() => void)[] = [];

  const settle = (): void => {
    if (waiting.size > 0) return;

    for (const run of done.splice(0)) run();
  };

  const reporter: AdoptReporter = (view, outcome, error) => {
    if (view instanceof UiView) awake.push(view);
    const name = view instanceof UiView ? view.fqn : undefined;

    if (name !== undefined && !reports.has(name)) {
      reports.set(
        name,
        outcome === 'fell-back' ? { outcome, view, error } : { outcome, view },
      );
      waiting.delete(name);
      settle();
    }

    onward(view, outcome, error);
  };

  const drawnEntries = (): [string, BootstrapViewReport][] =>
    drawn.map((name) => [name, reports.get(name) ?? { outcome: 'pending' }]);

  return {
    reporter,
    awake: () => awake,
    snapshot: () => new Map([...drawnEntries(), ...reports]),
    drawnReports: () => drawnEntries().map(([, report]) => report),
    whenDrawnReported: (run) => {
      done.push(run);
      settle();
    },
  };
};

const nextTask = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/**
 * Resolves once the views awake under the boot have settled: a task, so every
 * wake an update chains has run, then the update of every view that reported,
 * again until a round brings no new report. Only a view that reported is
 * awaited, so a view whose host never wakes it is not.
 */
const settleReports = async (tracker: ViewTracker): Promise<void> => {
  for (let seen = -1; seen !== tracker.awake().length;) {
    seen = tracker.awake().length;
    await nextTask();
    await Promise.all(tracker.awake().map((view) => view.updateComplete));
  }
};

/** Holds back a sleeping view's development warning until the boot's walk has settled; the returned function re-arms the checks it held. */
const holdAsleepWarnings = (container: HTMLElement): (() => void) => {
  // DEV folds away in dist/*.js; #dev-gate also closes it under node when NODE_ENV is production.
  if (!import.meta.env.DEV || !devGate()) return () => {};

  const held: (() => void)[] = [];

  const uninstall = provideContext(container, bootPendingContext, (recheck) => {
    held.push(recheck);
  });

  return () => {
    uninstall();

    for (const recheck of held.splice(0)) recheck();
  };
};

/** Empties the container and renders `value` into it. */
const renderCold = (
  container: HTMLElement,
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- any value lit renders, as lit's render() takes it
  value: unknown,
  renderOptions: RenderOptions,
): void => {
  makeCold(container);
  render(value, container, renderOptions);
};

/**
 * Boots `router` into the page `container` holds, and resolves once that page
 * is live.
 *
 * It owns the whole client boot. The boot transition is seeded first, with
 * `options.payload` when given, and otherwise with the resolves the
 * container's signature carries ({@link readResolvePayload}): each resolve the
 * document was drawn with adopts its value in place of running its function,
 * and every other resolve runs as it would without a payload. The
 * container's {@link readHydrationSignature | signature} is read before
 * anything else touches the document; a container {@link
 * hydrateRoot} would not adopt — no signature, another release line, stripped
 * markers — is emptied and `value` rendered into it at once, and the router
 * then starts. Otherwise the router starts, the call waits for the boot
 * transition to land, following redirects to the one that succeeds, and then
 * hydrates the container with `value`.
 *
 * The boot decides once what the page does:
 *
 * - The boot lands where the signature says the document was drawn: every
 *   served view adopts, and a view that still mismatches warns in development,
 *   since that is a template the two halves render differently.
 * - The boot lands elsewhere — a static host serving one document for a
 *   family of urls, or a redirect: the views that match adopt, and the views
 *   that differ render cold without a warning of their own. A view whose
 *   state, or whose url parameters, its own and inherited, differ from the
 *   drawn ones renders cold. Once the page is live, a boot into another state
 *   warns once in development, naming both states and how many views rendered
 *   cold; a boot into other url parameters of the drawn state is silent.
 * - The boot fails, or the url starts no transition: the container is emptied
 *   and `value` rendered cold. The root `hydrate()` throwing, as over a
 *   mutated document, does the same. The call resolves rather than rejects.
 *
 * Every served view still reports its own {@link AdoptOutcome}, as a {@link
 * UiViewAdoptEvent} and to `options.onAdopt`, and the result collects them in
 * {@link BootstrapResult.views}. Views are tracked by what they report to the
 * adopter, whose request is a composed event, so a view in a shadow root is
 * reported like any other; nothing queries the document for views. The call
 * waits until the views awake under the boot have
 * updated, nested views and views in shadow roots their hosts hydrated
 * included, and resolves then, reporting a view the signature lists that has
 * not woken as `pending`. The adopter stays installed on `container` until
 * every view the signature lists has reported, so a view whose host hydrates
 * later still adopts and still reaches `onAdopt`; a view the app detached
 * keeps its pin. A signed document that booted where it was drawn and adopted
 * none of the views it was drawn with warns once in development.
 *
 * In development a sleeping view's "still asleep" warning stands down while
 * the boot transition runs, and is checked again once the walk has settled.
 *
 * @example
 * ```ts
 * import { bootstrap } from 'lit-ui-router-ssr/client';
 * import type { TemplateResult } from 'lit';
 * import type { UIRouterLit } from 'lit-ui-router';
 *
 * declare const root: HTMLElement;
 * declare const router: UIRouterLit;
 * declare function page(router: UIRouterLit): TemplateResult;
 *
 * const { outcome } = await bootstrap(router, root, page(router));
 * ```
 *
 * @param router - the client router, its states registered and not yet started
 * @param container - the element the server's markup was written into, or an empty one
 * @param value - the same template the server rendered, with every `<ui-view>` hole empty
 * @param options - lit render options, `onAdopt`, and the boot transition's `payload` and `transport`
 * @returns what the boot came to, and what each view came to, once the awake views have updated
 * @throws what `router.start()` throws, as on a router already started
 * @throws the `TypeError` `seed` throws on a payload with no `resolves`, before the router starts
 */
export async function bootstrap(
  router: ContextRouter,
  container: HTMLElement,
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- any value lit renders, as lit's render() and hydrate() take it
  value: unknown,
  options: BootstrapOptions = {},
): Promise<BootstrapResult> {
  const { onAdopt, onSeed, payload, transport, ...renderOptions } = options;
  const served = readHydrationSignature(container);

  const disarm = seed(router, payload ?? payloadIn(served), {
    transport,
    onSeed: (transition, report) => {
      traceSeed(transition, report);
      onSeed?.(transition, report);
    },
  });

  const signature = readAdoptable(container);

  if (!signature) {
    renderCold(container, value, renderOptions);
    const landing = await startBoot(router);
    disarm();
    await nextTask();

    return traceBoot(router, served, {
      outcome: 'cold',
      signature: compareSignature(served, landing, router),
      views: new Map(),
      ...pickError(landing),
    });
  }

  const rearm = holdAsleepWarnings(container);

  try {
    return traceBoot(
      router,
      served,
      await bootServed(router, container, value, signature, {
        onAdopt,
        renderOptions,
        disarm,
      }),
    );
  } finally {
    rearm();
  }
}

/** Logs what the seed adopted under core's `RESOLVE` trace, beside core's own resolve lines. */
const traceSeed = (
  transition: TransitionOf<ContextRouter>,
  { matched, adopted, rerun }: SeedReport,
): void => {
  if (!tracerFor(transition.router, 'RESOLVE', 'HYDRATION')) return;

  console.log(
    `Transition #${transition.$id}-${transition.router.$id}:         Seeded from payload: ` +
      (matched
        ? `adopted [${adopted.join(', ')}], re-runs [${rerun.join(', ')}]`
        : `drawn for another transition, re-runs [${rerun.join(', ')}]`),
  );
};

/** Logs the boot's comparison with the document's signature when core's `TRANSITION` trace is on. */
const traceBoot = (
  router: ContextRouter,
  served: HydrationSignature | null,
  result: BootstrapResult,
): BootstrapResult => {
  if (!tracerFor(router, 'TRANSITION', 'HYDRATION')) return result;

  const { outcome, signature, views, error } = result;
  const drawn = served ? `drawn for '${String(served.state)}', ` : '';
  const viewList = [...views].map(([fqn, view]) => `${fqn}=${view.outcome}`);

  console.log(
    `bootstrap: ${outcome}, signature ${signature} (${drawn}booted into '${router.globals.current.name || '(root)'}')` +
      (viewList.length > 0 ? `, views: ${viewList.join(' ')}` : '') +
      (error === undefined ? '' : `, error: ${traceString(error)}`),
  );

  return result;
};

/** {@link bootstrap} over a document it adopts: the boot transition, then the walk, then the views it woke. */
const bootServed = async (
  router: ContextRouter,
  container: HTMLElement,
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- any value lit renders, as lit's render() and hydrate() take it
  value: unknown,
  signature: HydrationSignature,
  {
    onAdopt,
    renderOptions,
    disarm,
  }: {
    readonly onAdopt?: AdoptReporter;
    readonly renderOptions: RenderOptions;
    readonly disarm: () => void;
  },
): Promise<BootstrapResult> => {
  const landing = await startBoot(router);
  disarm();

  if (!('transition' in landing)) {
    renderCold(container, value, renderOptions);
    await nextTask();

    return {
      outcome: 'cold',
      signature: 'elsewhere',
      views: new Map(),
      ...pickError(landing),
    };
  }

  const compared = compareSignature(signature, landing, router);
  const drawn = compared === 'matched';
  let fellBack = 0;

  const tracker = trackViews(
    drawnViewsOf(signature),
    (view, outcome, error) => {
      if (outcome === 'fell-back') fellBack += 1;
      onAdopt?.(view, outcome, error);
    },
  );

  const { reporter } = tracker;

  let release: () => void;

  try {
    release = adoptRoot(
      container,
      value,
      renderOptions,
      drawn
        ? { reporter, quiet: false }
        : { reporter, quiet: true, drawn: drawnView(signature, router) },
    );
  } catch (error) {
    render(value, container, renderOptions);
    await nextTask();

    return { outcome: 'cold', signature: compared, views: new Map(), error };
  }

  await settleReports(tracker);
  // A drawn view still asleep, as in a shadow root whose host has yet to hydrate, adopts through the provider when it wakes.
  tracker.whenDrawnReported(release);
  const views = tracker.snapshot();

  // Other url parameters for the same state are a shared shell's normal case, and stay silent.
  if (fellBack > 0 && signature.state !== router.globals.current.name)
    warnBootElsewhere(signature, router, fellBack);

  if (drawn) checkSomeAdopted(tracker);

  return { outcome: 'adopted', signature: compared, views };
};

/** How the boot that came to `landing` compares with the document's signature, `null` when it carried none. */
const compareSignature = (
  signature: HydrationSignature | null,
  landing: BootLanding,
  router: ContextRouter,
): BootstrapSignature => {
  if (!signature) return 'absent';

  return 'transition' in landing && signatureMatches(signature, router)
    ? 'matched'
    : 'elsewhere';
};

/** The landing's error, as a result member, when it carries one. */
const pickError = (landing: BootLanding): { error?: unknown } =>
  'error' in landing ? { error: landing.error } : {};
