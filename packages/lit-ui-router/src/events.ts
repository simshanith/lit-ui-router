// The house events `<ui-router>` and `<ui-view>` seek each other with.
import type { UIRouter, ViewContext } from '@uirouter/core';

import type { UIRouterLit } from './core.js';

/**
 * @internal
 * @deprecated Use the `context-request` protocol instead: `requestRouter` or `routerContext` from `lit-ui-router/context`.
 */
export const uiRouterContextEventName = 'ui-router-context';

/** @internal */
export const uiViewContextEventName = 'ui-view-context';

/**
 * Event name dispatched when a uiSref target state changes.
 * @internal
 */
export const UI_SREF_TARGET_EVENT = 'uiSrefTarget';

/**
 * Event name dispatched when a link's part leaves the DOM, so an enclosing
 * container drops its target at once instead of on the next transition.
 * @internal
 */
export const UI_SREF_TARGET_REMOVED_EVENT = 'uiSrefTargetRemoved';

interface UiRouterContextEventDetail {
  uiRouter?: UIRouterLit;
}

/**
 * @internal
 * @deprecated Use the `context-request` protocol instead: `requestRouter` or `routerContext` from `lit-ui-router/context`.
 */
export type UiRouterContextEvent = CustomEvent<UiRouterContextEventDetail>;

/**
 * What a nested `<ui-view>` reads off the view that answers its seek.
 *
 * @internal
 */
export interface ParentView {
  readonly fqn: string | undefined;
  readonly viewContext: ViewContext | undefined;
  /** The router the view renders for; its `viewContext` is a base for that router's names only. */
  readonly uiRouter?: UIRouter;
}

interface UiViewContextEventDetail {
  parentView: ParentView | null;
}

/**
 * @internal
 */
export type UiViewContextEvent = CustomEvent<UiViewContextEventDetail>;

/**
 * Seeks the view enclosing `candidate`; a view of another router than `router` is no parent.
 *
 * @internal
 */
export const seekParentView = (
  candidate: Element,
  router?: UIRouter,
): ParentView | null => {
  const event: UiViewContextEvent = new CustomEvent(uiViewContextEventName, {
    bubbles: true,
    composed: true,
    detail: { parentView: null },
  });

  candidate.dispatchEvent(event);

  const { parentView } = event.detail;

  return router && parentView?.uiRouter !== router ? null : parentView;
};

let registrant: Element | undefined;

/**
 * Seeks the parent `candidate` registers its view under. An enclosing
 * `<ui-view>` answers this seek even from its fallback content, which it
 * otherwise leaves to the view above.
 *
 * @internal
 */
export const seekRegistrationParent = (
  candidate: Element,
  router?: UIRouter,
  seek: typeof seekParentView = seekParentView,
): ParentView | null => {
  // the seek dispatches synchronously, so the mark covers this one event
  registrant = candidate;

  try {
    return seek(candidate, router);
  } finally {
    registrant = undefined;
  }
};

/**
 * Whether `seeker` is a view seeking its parent to register.
 *
 * @internal
 */
export const isRegistrationSeek = (seeker: EventTarget | undefined): boolean =>
  !!seeker && seeker === registrant;

/**
 * The element a `context-request` was made for; `@lit/context` names it on a request it dispatches again.
 *
 * @internal
 */
export const contextRequester = (event: Event): EventTarget | undefined =>
  // SAFETY: `contextTarget` is the optional field `@lit/context` adds to its own request event
  (event as Event & { contextTarget?: EventTarget }).contextTarget ??
  event.composedPath()[0];
