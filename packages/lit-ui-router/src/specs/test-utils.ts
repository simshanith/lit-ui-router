import { html, LitElement, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { memoryLocationPlugin, pushStateLocationPlugin } from '@uirouter/core';
import { appendParentFirst } from '@tools/happy-dom/append.ts';
import { waitForUpdate } from '@tools/lit-test-env/router.ts';
import { UIRouterLit } from '../core.js';
import type { UIRouterLitElement } from '../ui-router.js';
import '../ui-router.register.js';
import type { LitStateDeclaration } from '../interface.js';

export { routerGo, tick, waitForUpdate } from '@tools/lit-test-env/router.ts';

/**
 * Creates a test router instance with memory location plugin.
 * This allows testing without affecting browser URL.
 */
export function createTestRouter(
  states: LitStateDeclaration[] = [],
  options: { useHash?: boolean; usePushState?: boolean } = {},
): UIRouterLit {
  const router = new UIRouterLit();

  if (options.usePushState) {
    router.plugin(pushStateLocationPlugin);
  } else {
    router.plugin(memoryLocationPlugin);
  }

  states.forEach((state) => router.stateRegistry.register(state));

  return router;
}

/**
 * Simulates a mouse click on an element.
 */
export function clickElement(
  element: Element,
  options: Partial<MouseEventInit> = {},
): void {
  const event = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    button: 0,
    view: window,
    ...options,
  });

  element.dispatchEvent(event);
}

/**
 * Test container element that wraps content in a ui-router context.
 */
@customElement('test-router-container')
export class TestRouterContainer extends LitElement {
  router: UIRouterLit | undefined;

  createRenderRoot() {
    return this;
  }

  render() {
    return html`<ui-router .uiRouter=${this.router}><slot></slot></ui-router>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'test-router-container': TestRouterContainer;
  }
}

/**
 * Creates a test fixture with a router and container element.
 */
export interface TestFixture {
  container: HTMLElement;
  router: UIRouterLit;
  cleanup: () => void;
}

export async function createTestFixture(
  states: LitStateDeclaration[] = [],
  template?: TemplateResult,
): Promise<TestFixture> {
  const router = createTestRouter(states);
  const container = document.createElement('div');
  document.body.appendChild(container);

  if (template) {
    const wrapper = document.createElement('test-router-container');
    wrapper.router = router;
    container.appendChild(wrapper);

    // Create a temporary element to render the template into
    const tempContainer = document.createElement('div');
    const { render } = await import('lit');
    render(template, tempContainer);

    // Move rendered content into the wrapper's slot
    while (tempContainer.firstChild) {
      wrapper.appendChild(tempContainer.firstChild);
    }

    await waitForUpdate(wrapper);
  } else {
    const uiRouterEl = document.createElement('ui-router');
    uiRouterEl.uiRouter = router;
    container.appendChild(uiRouterEl);
    await waitForUpdate(uiRouterEl);
  }

  return {
    container,
    router,
    cleanup: () => {
      container.remove();
    },
  };
}

/**
 * Mounts an existing element inside a ui-router context.
 */
export async function mountElementInRouter<E extends Element>(
  element: E,
  router: UIRouterLit,
  container?: HTMLElement,
): Promise<{
  element: E;
  uiRouterEl: UIRouterLitElement;
  container: HTMLElement;
  cleanup: () => void;
}> {
  const ownsContainer = !container;
  const host = container ?? document.createElement('div');

  if (ownsContainer) {
    document.body.appendChild(host);
  }

  const uiRouterEl = document.createElement('ui-router');
  uiRouterEl.uiRouter = router;

  appendParentFirst(host, uiRouterEl, element);

  await waitForUpdate(uiRouterEl);

  if (element instanceof LitElement) {
    await waitForUpdate(element);
  }

  return {
    element,
    uiRouterEl,
    container: host,
    cleanup: () => {
      if (ownsContainer) {
        host.remove();
      } else {
        uiRouterEl.remove();
      }
    },
  };
}

/**
 * Mounts an element inside a ui-router context and returns it.
 */
export async function mountInRouter<K extends keyof HTMLElementTagNameMap>(
  tagName: K,
  router: UIRouterLit,
  attributes: Record<string, string> = {},
): Promise<{
  element: HTMLElementTagNameMap[K];
  container: HTMLElement;
  cleanup: () => void;
}> {
  const element = document.createElement(tagName);
  Object.entries(attributes).forEach(([key, value]) => {
    element.setAttribute(key, value);
  });

  return mountElementInRouter(element, router);
}

/**
 * Creates a simple test component for use in state declarations.
 */
export function createTestComponent(
  name: string,
  content: string = name,
): typeof LitElement {
  @customElement(name)
  class TestComponent extends LitElement {
    createRenderRoot() {
      return this;
    }
    render() {
      return html`<div class="test-component">${content}</div>`;
    }
  }

  return TestComponent;
}

/** A promise with its settlers exposed. */
export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: Error) => void;
}

/**
 * Creates a deferred promise that can be resolved/rejected externally.
 */
export function defer<T = void>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;

  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

/**
 * Suppress console errors during a test.
 */
export function suppressConsoleErrors(): () => void {
  const originalError = console.error;
  console.error = () => {};

  return () => {
    console.error = originalError;
  };
}
