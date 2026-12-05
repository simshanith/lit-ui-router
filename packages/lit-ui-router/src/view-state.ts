// The enclosing view's state as an sref's relative base, and the push for one that met its view before the view knew it.
import type { UIRouter } from '@uirouter/core';

import { requestContext } from './context.js';
import type { Context } from './context.js';
import type { ParentView } from './events.js';

/**
 * The identity of {@link viewStateContext}.
 *
 * @internal
 */
export interface ViewStateKey {
  /** Names the key for a debugger; identity, not this string, is what matches. */
  readonly name: 'lit-ui-router#view-state';
}

/**
 * Answered by a `<ui-view>` with itself. A `subscribe` request made while the
 * view does not know its state yet is called once more, when it learns it.
 *
 * @internal
 */
export type ViewStateContext = Context<ViewStateKey, ParentView>;

/** @internal */
// SAFETY: `__context__` is a phantom brand with no runtime value
export const viewStateContext: ViewStateContext = Object.freeze({
  name: 'lit-ui-router#view-state',
}) as ViewStateContext;

const noUnsubscribe = (): void => {};

/**
 * The state `view` renders for, as the default `relative` of a name built
 * against `router`; a view renders for one router, so another gets none.
 *
 * @internal
 */
export const viewBase = (
  router: UIRouter | undefined,
  view: ParentView | null | undefined,
): string | undefined =>
  router && view?.uiRouter === router ? view.viewContext?.name : undefined;

/**
 * Asks `view`, from `target`, to call `onKnown` once it learns its state;
 * returns the unsubscribe. A view that knows it already is not asked.
 *
 * @internal
 */
export const awaitViewState = (
  target: EventTarget,
  view: ParentView | null,
  onKnown: () => void,
): (() => void) => {
  if (!view || view.viewContext) return noUnsubscribe;
  let answered = false;
  let unsubscribe = noUnsubscribe;

  requestContext(target, viewStateContext, {
    subscribe: true,
    callback: (_view, offered) => {
      // SAFETY: a `<ui-view>` answers a subscribe request with its unsubscribe
      unsubscribe = offered!;

      if (answered) onKnown();
      answered = true;
    },
  });

  return () => unsubscribe();
};
