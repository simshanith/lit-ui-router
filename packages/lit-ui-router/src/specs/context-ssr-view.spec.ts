import { describe, expect, it } from 'vitest';
import { LitElementRenderer, render } from '@lit-labs/ssr';
import { collectResultSync } from '@lit-labs/ssr/lib/render-result.js';
import { UIRouter } from '@uirouter/core';
import { html, LitElement } from 'lit';

import { provideRouter, requestRouter } from '../context.js';
import type { ContextRouter } from '../context.js';
import { UIRouterLitElement } from '../view.js';

// No router entry loaded, so the <ui-router> under @lit-labs/ssr has neither a router nor a placeholder.
// SAFETY: the @lit-labs/ssr DOM shim installs `litServerRoot` on globalThis
const { litServerRoot } = globalThis as { litServerRoot?: EventTarget };

const answers: ContextRouter[] = [];

class ServedSubscriber extends LitElement {
  override connectedCallback(): void {
    super.connectedCallback();
    requestRouter(this, {
      subscribe: true,
      callback: (router) => answers.push(router),
    });
  }
}

customElements.define(
  'test-served-ui-router',
  class extends UIRouterLitElement {},
);

customElements.define('test-served-subscriber', ServedSubscriber);

declare global {
  interface HTMLElementTagNameMap {
    'test-served-subscriber': ServedSubscriber;
    'test-served-ui-router': UIRouterLitElement;
  }
}

describe('a server render of a <ui-router> with no router', () => {
  it("leaves a subscriber to the render's own provider", () => {
    // SAFETY: this spec hands the router on without reading it
    const router = new UIRouter() as ContextRouter;
    const uninstall = provideRouter(litServerRoot!, router);
    const connect = () => ({ connectedCallback: true });
    LitElementRenderer.renderOptions.unshift(connect);

    try {
      collectResultSync(
        render(
          html`<test-served-ui-router
            ><test-served-subscriber></test-served-subscriber
          ></test-served-ui-router>`,
        ),
      );
    } finally {
      LitElementRenderer.renderOptions.shift();
      uninstall();
    }

    expect(answers).toEqual([router]);
  });
});
