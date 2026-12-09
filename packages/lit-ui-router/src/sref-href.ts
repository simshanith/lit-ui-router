import { RawParams, TargetState, TransitionOptions } from '@uirouter/core';
import { noChange, nothing, AttributePart } from 'lit';
import { directive, PartInfo, PartType } from 'lit/directive.js';
import type { DirectiveResult } from 'lit/directive.js';
import { AsyncDirective } from 'lit/async-directive.js';

import { getScopedRouter } from './context.js';
import { UIRouterLit } from './core.js';
import { warnMissingRouter } from './dev-warn.js';
import { subscribeRouter } from './router-subscription.js';
import { servedViewContext } from './scoped-view-context.js';
import {
  clickBelongsToBrowser,
  sameTarget,
  srefOptions,
  uiSrefTargetEvent,
  unresolvableRelative,
  uiSrefTargetRemovedEvent,
} from './sref-internals.js';
import type { ParentView } from './events.js';
import { UiView } from './ui-view.js';
import { ViewBase } from './view-state.js';

/**
 * The attribute-part sibling of {@link UiSrefDirective}: the same link, bound
 * where the `href` lives instead of on the element.
 *
 * `render()` is a function of the router and the arguments alone — it returns
 * the `href` and touches no DOM — which is the shape a server renderer needs,
 * since it runs `render()` and never `update()`. It finds its router from the
 * element in a document and from the server's render-scoped router under
 * `@lit-labs/ssr`. Everything else that needs the element (the click handler,
 * the target event for an enclosing `uiSrefActive`) lives in `update()`, which
 * only a live document runs.
 *
 * @see {@link srefHref} for the public API
 *
 * @category directives
 */
export class SrefHrefDirective extends AsyncDirective {
  /** the target state name from the last render */
  state: string | null = null;
  /** the target state params from the last render */
  params: RawParams = {};
  /** the transition options from the last render */
  options: TransitionOptions = {};

  /** @internal */
  element: Element | null = null;

  /** @internal */
  uiRouter: UIRouterLit | undefined;
  /** @internal */
  parentView: ParentView | null = null;

  /** the href computed for the target, or null when there is none */
  href: string | null = null;
  /** the resolved target, or null until the router is found */
  targetState: TargetState | null = null;

  /** whether the router seek has run — see {@link UiSrefDirective} */
  private _seekedRouter = false;
  private _firstUpdated = false;

  /** @internal */
  unsubscribe: (() => void) | undefined;

  /** drops the subscription to a provider that may still replace its router */
  private _unsubscribeRouter: (() => void) | undefined;

  /** the enclosing view's base, kept once known, and the wait for it */
  private readonly base = new ViewBase();

  /** the last render left a relative name for a base that may still arrive */
  private _waiting = false;

  /** @internal */
  constructor(partInfo: PartInfo) {
    super(partInfo);

    if (
      partInfo.type !== PartType.ATTRIBUTE ||
      partInfo.strings !== undefined
    ) {
      throw new Error(
        'The `srefHref` directive must be the only expression in an attribute: href=${srefHref(...)}',
      );
    }
  }

  /** @internal */
  getOptions(opts: TransitionOptions = this.options): TransitionOptions {
    return srefOptions(this.base.for(this.uiRouter), opts);
  }

  /**
   * The `href` for the target state; `nothing` when the state has no url;
   * `noChange` until a router is found, so an attribute a server wrote
   * survives hydration untouched.
   *
   * The scoped slot is read per render rather than cached: a server directive
   * instance renders once, and a client one never finds a scoped router.
   */
  render(
    state: string,
    params?: RawParams,
    options?: TransitionOptions,
  ): string | typeof nothing | typeof noChange {
    const scoped = this.uiRouter ? undefined : getScopedRouter();
    const $state = (this.uiRouter ?? scoped)?.stateService;

    if (!$state) {
      if (this._seekedRouter) {
        this.warnMissingRouter(state);
      }

      return noChange;
    }

    const opts = scoped
      ? srefOptions(servedViewContext(scoped), options)
      : this.getOptions(options);

    // a base that may still arrive leaves the href as it stands: a server render outside a served view, or a view yet to learn its state
    this._waiting =
      (!!scoped || !!this.parentView) && unresolvableRelative(state, opts);

    if (this._waiting) {
      this.withdraw();

      return this.dropHref() ? nothing : noChange;
    }

    const targetState = $state.target(state, params, opts);
    const targetChanged = !sameTarget(this.targetState, targetState);
    this.targetState = targetState;

    // core returns null from href() for a state whose navigable has no url
    this.href = $state.href(state, params, opts);

    // the href is not the target: a url-less state has none, and non-url
    // params change the target without changing it
    if (targetChanged && this.element) {
      this.element.dispatchEvent(uiSrefTargetEvent(targetState));
    }

    return this.href ?? nothing;
  }

  /** @internal */
  update(
    part: AttributePart,
    [state, params = {}, options = {}]: [
      string,
      RawParams?,
      TransitionOptions?,
    ],
  ): ReturnType<SrefHrefDirective['render']> {
    this.state = state;
    this.params = params;
    this.options = options;

    if (this.element !== part.element) {
      this.element = part.element;
      this._firstUpdated = false;
      // the part's element is not in the document yet; the seek needs it there
      setTimeout(() => {
        this.firstUpdated();
      }, 0);
    }

    const value = this.render(state, params, options);

    // a name that turned relative while the view sleeps waits like a first one
    if (this._firstUpdated) this.awaitView();

    return value;
  }

  /** A base deregistered since it was read stops the wait and drops the href, as a missing absolute target does; a sleeping view keeps it. */
  private dropHref(): boolean {
    if (!this.base.deregistered(this.uiRouter)) return false;
    this._waiting = false;
    this.href = null;

    return true;
  }

  /** A waiting link has no target: a container drops the one it announced, and hears the next. */
  private withdraw(): void {
    if (!this.targetState) return;
    this.targetState = null;
    this.element?.dispatchEvent(uiSrefTargetRemovedEvent());
  }

  /** @internal */
  firstUpdated(): void {
    if (this._firstUpdated || !this.isConnected) {
      return;
    }

    const element = this.element!;

    this._unsubscribeRouter?.();

    const { router, unsubscribe } = subscribeRouter(
      element,
      this.onRouterReplaced,
    );

    this.uiRouter = router;
    this._unsubscribeRouter = unsubscribe;
    this._seekedRouter = true;
    this.parentView = UiView.seekParentView(element, router);
    this.base.view = this.parentView;
    // SAFETY: a 'click' event is a MouseEvent
    element.addEventListener('click', this.onClick as EventListener);

    if (this.uiRouter) {
      this.unsubscribe = this.uiRouter.stateRegistry.onStatesChanged(
        this.doRender,
      );
    }

    // the update that scheduled this rendered before the seek: push the value
    // it could not, or let the no-op report itself
    this.doRender();
    this.awaitView();
    this._firstUpdated = true;
  }

  /** What a disconnect and reconnect would do, for the router that replaced the one found. */
  private readonly onRouterReplaced = (router: UIRouterLit): void => {
    this.unsubscribe?.();
    this.uiRouter = router;

    const parentView = this.element
      ? UiView.seekParentView(this.element, router)
      : null;

    if (parentView !== this.parentView) {
      this.parentView = parentView;
      this.base.view = parentView;
    }

    this.unsubscribe = router.stateRegistry.onStatesChanged(this.doRender);
    this.doRender();
    this.awaitView();
  };

  /** Waits for the enclosing view's state while the last render waited on it. */
  private awaitView(): void {
    if (this._waiting && this.element) {
      this.base.wait(this.element, this.onViewKnown);
    }
  }

  /** The enclosing view learned its state: render the name that waited for it, once. */
  private readonly onViewKnown = (): void => {
    if (!this._waiting) return;
    this.doRender();
    this.awaitView();
  };

  /** @internal */
  doRender = (): void => {
    const value = this.render(this.state!, this.params, this.options);

    if (value !== noChange && this.isConnected) {
      this.setValue(value);
    }
  };

  /** @internal */
  onClick = (event: MouseEvent): void => {
    const { uiRouter: router, state, params } = this;
    const $state = router?.stateService;

    if (!$state || !this.element?.isConnected || !state) {
      if (!$state && state && this.element?.isConnected) {
        this.warnMissingRouter(state);
      }

      return;
    }

    const options = this.getOptions();

    // SAFETY: `currentTarget` is the link element this listener was added to
    if (
      clickBelongsToBrowser(event, event.currentTarget as Element) ||
      // waiting on the view's state: the served href is the link
      unresolvableRelative(state, options)
    ) {
      return;
    }

    // fire-and-forget: @uirouter/core handles transition promise rejections
    void $state.go(state, params, options);
    event.preventDefault();
  };

  private warnMissingRouter(state: string): void {
    const element = this.element;

    if (!element) return;
    warnMissingRouter(
      element,
      `<${element.localName} href=\${srefHref('${state}')}>`,
      'will not navigate',
    );
  }

  /** @internal */
  disconnected(): void {
    // SAFETY: a 'click' event is a MouseEvent
    this.element?.removeEventListener('click', this.onClick as EventListener);
    // lit notifies before it removes the nodes: the container still hears this
    this.element?.dispatchEvent(uiSrefTargetRemovedEvent());
    // announce again once reconnected, to a container that forgot the link
    this.targetState = null;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this._unsubscribeRouter?.();
    this._unsubscribeRouter = undefined;
    this.base.view = undefined;
    this._firstUpdated = false;
  }

  /** @internal */
  reconnected(): void {
    // lit reconnects while the cached fragment is still detached; seek once
    // the element is back in the document
    setTimeout(() => {
      this.firstUpdated();
    }, 0);
  }
}

/**
 * Binds a state's `href` to an attribute: the attribute-part form of
 * {@link uiSref}.
 *
 * The two do the same job — generate the `href`, navigate on click, announce
 * the target to an enclosing {@link uiSrefActive} — and differ only in where
 * they sit. `uiSref` is an element part, which only a live browser can see;
 * this one *is* the `href`, so a static analyser reads the link the way the
 * browser does, and a server renderer can once it has a router to offer.
 * Use one or the other on an element, never both.
 *
 * **Arguments** are {@link uiSref}'s: the state name, its params, and core's
 * transition options. There is no `assignHref` — the attribute is the
 * binding, so it is written wherever it was bound.
 *
 * @example
 * ```ts
 * import { srefHref } from 'lit-ui-router';
 * import { html } from 'lit';
 *
 * html`<a href=${srefHref('users.detail', { userId: 123 })}>View User</a>`
 * ```
 *
 * @example With srefActiveClass and srefAriaCurrent
 * ```ts
 * import { html } from 'lit';
 * import { srefActiveClass, srefAriaCurrent, srefHref } from 'lit-ui-router';
 *
 * html`<a href=${srefHref('users')}
 *         class="nav-link ${srefActiveClass({ state: 'users', activeClasses: ['active'] })}"
 *         aria-current=${srefAriaCurrent({ state: 'users' })}>Users</a>`
 * ```
 *
 * @see {@link uiSref}
 * @see {@link srefActiveClass}
 * @see {@link srefAriaCurrent}
 *
 * @category directives
 */
export const srefHref: (
  state: string,
  params?: RawParams,
  options?: TransitionOptions,
) => DirectiveResult<typeof SrefHrefDirective> = directive(SrefHrefDirective);
