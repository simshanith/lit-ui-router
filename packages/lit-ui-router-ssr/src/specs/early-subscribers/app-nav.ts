// Defines `<app-nav>`, which asks for its router as it connects: two controllers, an sref directive, and requests of its own.
import { html, LitElement } from 'lit';
import type { TemplateResult } from 'lit';
import { requestRouter } from 'lit-ui-router/context';
import type { ContextRouter } from 'lit-ui-router/context';
import {
  srefHref,
  SrefStatusController,
  TransitionController,
} from 'lit-ui-router/pure';

export class AppNav extends LitElement {
  readonly transitions = new TransitionController(this);
  readonly status = new SrefStatusController(this, { state: 'shell.detail' });

  /** The router each call to a `subscribe: true` request carried. */
  readonly received: (ContextRouter | undefined)[] = [];

  /** What the same request without `subscribe` returned. */
  once?: ContextRouter;

  override connectedCallback(): void {
    super.connectedCallback();
    this.once = requestRouter(this);
    requestRouter(this, {
      subscribe: true,
      callback: (router) => {
        this.received.push(router);
      },
    });
  }

  override render(): TemplateResult {
    const state = this.transitions.current?.name || 'none';

    return html`<a href=${srefHref('shell.detail')}
      >${state}|${this.status.active ? 'active' : 'inactive'}</a
    >`;
  }
}

customElements.define('app-nav', AppNav);

declare global {
  interface HTMLElementTagNameMap {
    'app-nav': AppNav;
  }
}
