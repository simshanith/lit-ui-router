// oxlint-disable typescript/no-deprecated -- the deprecated house ui-router-context path lives here until 2.0 (#874)
import { html, LitElement } from 'lit';
import type { PropertyValues, TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';

import {
  contextRequestEventName,
  isContextRequest,
  parentUiViewContext,
  requestRouter,
} from './context.js';
import type { ContextRouter } from './context.js';
import type { UIRouterLit } from './core.js';
import { warnRouterSwapped } from './dev-warn.js';
import {
  UI_SREF_TARGET_EVENT,
  UI_SREF_TARGET_REMOVED_EVENT,
  uiRouterContextEventName,
  uiViewContextEventName,
} from './events.js';
import type { UiRouterContextEvent, UiViewContextEvent } from './events.js';
import { createDefaultRouter } from './router-hooks.js';
import { RouterSubscribers } from './router-subscription.js';

export type {
  UiRouterContextEvent,
  /**
   * @internal
   * @deprecated `<ui-view>` plumbing, not a supported import (#541).
   */
  UiViewContextEvent,
} from './events.js';

/**
 * @hideconstructor
 * @category components
 *
 * @slot - <code>&lt;ui-router&gt;</code> renders slotted content.
 *
 * @fires {CustomEvent} ui-router-context
 *
 * <code>&lt;ui-router&gt;</code> listens to the
 * <code>ui-router-context</code> event
 * and provides the <code>uiRouter</code> instance.
 *
 * It answers the community <code>context-request</code> protocol for
 * {@link routerContext} from the same listener position, so an element built
 * on <code>@lit/context</code> gets the router too. The two paths coexist and
 * neither sees the other's event: {@link UIRouterLitElement.seekRouter} asks
 * on <code>ui-router-context</code> first and falls back to
 * {@link requestRouter}. The <code>ui-router-context</code> event is
 * deprecated in favour of <code>context-request</code>.
 *
 * @summary
 *
 * This is the root ui-router component.
 *
 */
export class UIRouterLitElement extends LitElement {
  /**
   * Root <code>uiRouter</code> singleton.
   * If not provided, the element creates and assigns a new instance.
   */
  @property({ attribute: false })
  uiRouter: ContextRouter | undefined;

  /**
   * @internal
   * @deprecated Use the `context-request` protocol instead: `requestRouter` or `routerContext` from `lit-ui-router/context`.
   */
  static uiRouterContextEventName: string = uiRouterContextEventName;

  /** @internal */
  static uiViewContextEventName: string = uiViewContextEventName;

  /**
   * @internal
   * @deprecated Use the `context-request` protocol instead: `requestRouter` or `routerContext` from `lit-ui-router/context`.
   */
  static uiRouterContextEvent(uiRouter?: UIRouterLit): UiRouterContextEvent {
    return new CustomEvent(this.uiRouterContextEventName, {
      bubbles: true,
      composed: true,
      detail: {
        uiRouter,
      },
    });
  }

  /**
   * Discovers the {@link UIRouterLit} instance provided by the nearest
   * enclosing <code>&lt;ui-router&gt;</code> element.
   *
   * Dispatches a bubbling, composed <code>ui-router-context</code> event from
   * the candidate element; the enclosing <code>&lt;ui-router&gt;</code>
   * answers it with its router instance. Returns <code>undefined</code> when
   * the candidate is not inside a <code>&lt;ui-router&gt;</code> (e.g. not
   * yet connected).
   *
   * This is the dependency-injection primitive for integrating external
   * reactivity systems (state stores, controllers) with the router context —
   * call it from <code>hostConnected()</code> / <code>connectedCallback()</code>
   * instead of prop-drilling the router instance.
   *
   * When no <code>&lt;ui-router&gt;</code> answers, it asks again with
   * {@link requestRouter}, so an ancestor providing {@link routerContext}
   * over the community protocol — a bare <code>@lit/context</code>
   * <code>ContextProvider</code>, say — is found as well.
   *
   * @deprecated Use the `context-request` protocol instead: `requestRouter` or `routerContext` from `lit-ui-router/context`.
   */
  static seekRouter(candidate: Element): ContextRouter | undefined {
    const uiRouterContextEvent = this.uiRouterContextEvent();
    candidate.dispatchEvent(uiRouterContextEvent);

    return uiRouterContextEvent.detail.uiRouter ?? requestRouter(candidate);
  }

  /**
   * @internal
   * @deprecated Use the `context-request` protocol instead: `requestRouter` or `routerContext` from `lit-ui-router/context`.
   */
  static onUiRouterContextEvent(
    uiRouter?: UIRouterLit,
  ): (event: UiRouterContextEvent) => void {
    return (event: UiRouterContextEvent) => {
      event.stopPropagation();
      event.detail.uiRouter = uiRouter;
    };
  }

  private readonly onUiRouterContextEvent = (event: UiRouterContextEvent) => {
    this.constructor.onUiRouterContextEvent(this.uiRouter)(event);
  };

  /** Subscribers that took the placeholder, or asked before there was a router, owed the app's router. */
  private readonly routerSubscribers = new RouterSubscribers();

  /**
   * Answers a `context-request` for the router context, and blocks
   * {@link parentUiViewContext} so a nested `<ui-router>` does not expose an
   * outer `<ui-view>` above any inner view.
   *
   * While the placeholder minted on connect stands, a `subscribe` request is
   * kept and called once more with the router that replaces it, and gets an
   * unsubscribe that drops it. Any other answer is final: one call and a no-op
   * unsubscribe, since a later swap is unsupported and only warns.
   *
   * With no router and no placeholder, as from `lit-ui-router/view` alone, a
   * `subscribe` request is held and answered by the rules above once there is a
   * router. Any other request passes on to an outer provider.
   */
  private readonly onContextRequest = (event: Event) => {
    if (isContextRequest(event, parentUiViewContext)) {
      event.stopImmediatePropagation();

      return;
    }

    // Not on the server, which never connects or updates it: the render's own provider answers.
    if (
      !this.uiRouter &&
      this.isConnected &&
      this.routerSubscribers.hold(event)
    ) {
      return;
    }

    this.routerSubscribers.answer(
      event,
      this.uiRouter,
      !!this.ownRouter && this.uiRouter === this.ownRouter,
    );
  };

  /**
   * Keeps inner `uiSref` / `srefHref` target registrations scoped to this
   * router so they do not bubble into an outer `uiSrefActive`,
   * `srefActiveClass`, `srefAriaCurrent`, or `SrefStatusController`.
   */
  private readonly stopSrefTargetPropagation = (event: Event) => {
    event.stopPropagation();
  };

  /**
   * Answers the parent-view seek of every `<ui-view>` below, declining to name
   * one.
   *
   * A nested `<ui-router>` roots its own view tree: an enclosing
   * `<ui-view>` belongs to the outer router's tree, and its fully qualified
   * name and `ViewContext` would send the inner view looking for a view config
   * the inner router never has.
   */
  private readonly onUiViewContextEvent = (event: UiViewContextEvent) => {
    event.stopPropagation();
    event.detail.parentView = null;
  };

  /** @internal */
  connectedCallback(): void {
    super.connectedCallback();

    if (!this.uiRouter) {
      const router = createDefaultRouter();

      if (router) {
        this.ownRouter = router;
        this.uiRouter = router;
      }
    }

    this.addEventListener(
      this.constructor.uiRouterContextEventName,
      // SAFETY: only `UiRouterContextEvent`s are dispatched under this name
      this.onUiRouterContextEvent as EventListener,
    );
    this.addEventListener(contextRequestEventName, this.onContextRequest);
    this.addEventListener(
      this.constructor.uiViewContextEventName,
      // SAFETY: only `UiViewContextEvent`s are dispatched under this name
      this.onUiViewContextEvent as EventListener,
    );
    this.addEventListener(UI_SREF_TARGET_EVENT, this.stopSrefTargetPropagation);
    this.addEventListener(
      UI_SREF_TARGET_REMOVED_EVENT,
      this.stopSrefTargetPropagation,
    );

    this.dispatchEvent(this.constructor.uiRouterContextEvent(this.uiRouter));
  }

  /** The router this element minted for itself, which the app is expected to replace once it has one. */
  private ownRouter?: UIRouterLit;

  /** @internal */
  protected willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);

    // Registered views keep the router they took, so a swap splits the page; replacing the placeholder minted above is the sanctioned upgrade.
    if (
      this.hasUpdated &&
      changed.has('uiRouter') &&
      changed.get('uiRouter') !== this.ownRouter
    ) {
      warnRouterSwapped(this);
    }

    // Only a placeholder's answers are kept, so this reaches subscribers on the upgrade alone.
    if (this.uiRouter && this.uiRouter !== this.ownRouter) {
      this.routerSubscribers.deliver(this.uiRouter);
    }

    // After the delivery, which moves a <ui-view> between here and a held requester to this router, and may have cleared it.
    if (this.uiRouter) {
      this.routerSubscribers.answerHeld(
        this.uiRouter,
        this.uiRouter === this.ownRouter,
      );
    }
  }

  /** @internal */
  render(): TemplateResult {
    return html`<slot></slot>`;
  }
}

export interface UIRouterLitElement {
  /** @internal */
  constructor: typeof UIRouterLitElement;
}
