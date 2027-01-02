// The enclosing view's state as an sref's relative base, and the push for one that met its view before the view knew it.
import type { UIRouter } from '@uirouter/core';

import { ContextRequestEvent } from './context.js';
import type { Context } from './context.js';
import type { ParentView } from './events.js';
import { noUnsubscribe } from './no-unsubscribe.js';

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
 * returns the unsubscribe, or {@link noUnsubscribe} when nothing was kept. A
 * view that knows it already is not asked.
 *
 * @internal
 */
export const awaitViewState = (
  target: EventTarget,
  view: ParentView | null | undefined,
  onKnown: () => void,
): (() => void) => {
  if (!view || view.viewContext) return noUnsubscribe;
  let answered = false;
  let unsubscribe = noUnsubscribe;

  // dispatched here, not through `requestContext`, which would keep an unanswered request: no view answers this key late
  target.dispatchEvent(
    new ContextRequestEvent(
      viewStateContext,
      (_view, offered) => {
        // SAFETY: a `<ui-view>` answers a subscribe request with its unsubscribe
        unsubscribe = offered!;

        if (answered) onKnown();
        answered = true;
      },
      true,
    ),
  );

  // unanswered, or answered for good: nothing to drop, and `ViewBase.wait` sees no open wait
  return unsubscribe === noUnsubscribe ? noUnsubscribe : () => unsubscribe();
};

/**
 * One consumer's relative base: the enclosing view, the state it renders
 * for, and the one wait for that state the consumer may have open.
 *
 * The base is kept from its first non-empty read until the view or the router
 * changes, so an element a class swap is replacing keeps its own base while
 * the view already renders the incoming state.
 *
 * @internal
 */
export class ViewBase {
  private _view: ParentView | null | undefined;

  /** the router `frozen` was read for */
  private router: UIRouter | undefined;

  private frozen: string | undefined;

  private unsubscribe: () => void = noUnsubscribe;

  /** whether a wait is open: asked, and the view not yet known */
  private open = false;

  /** The enclosing view: `undefined` before any seek, `null` when a seek found none. */
  get view(): ParentView | null | undefined {
    return this._view;
  }

  /** Replaces the view, dropping its base and any wait on it. */
  set view(view: ParentView | null | undefined) {
    this.stop();
    this._view = view;
    this.frozen = undefined;
  }

  /** The base for names built against `router`, or `undefined` while the view has none for it. */
  for(router: UIRouter | undefined): string | undefined {
    if (router !== this.router) {
      this.router = router;
      this.frozen = undefined;
    }

    this.frozen ||= viewBase(router, this._view) || undefined;

    // a deregistered base builds nothing, as an absolute name to it does, until it is registered again
    return this.frozen && router?.stateRegistry.get(this.frozen)
      ? this.frozen
      : undefined;
  }

  /** Whether the base last read for `router` has since been deregistered: links to it lose their href until it returns. */
  deregistered(router: UIRouter | undefined): boolean {
    return (
      !!this.frozen &&
      router === this.router &&
      !router?.stateRegistry.get(this.frozen)
    );
  }

  /**
   * Waits, from `target`, for the view to learn its state; an open wait
   * stands, and a spent one is dropped before the new one is asked.
   */
  wait(target: EventTarget, onKnown: () => void): void {
    if (this.open) return;
    this.stop();
    this.open = true;
    this.unsubscribe = awaitViewState(target, this._view, () => {
      this.open = false;
      onKnown();
    });

    // a view that knows its state already is not asked
    if (this.unsubscribe === noUnsubscribe) this.open = false;
  }

  /** Drops the wait, if any. */
  stop(): void {
    const { unsubscribe } = this;
    this.unsubscribe = noUnsubscribe;
    this.open = false;
    unsubscribe();
  }
}
