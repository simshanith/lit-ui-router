import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContextProvider } from '@lit/context';
import { LitElement } from 'lit';
import { UIRouterLit } from 'lit-ui-router';
import { routerContext } from 'lit-ui-router/context';

import { RouterReactionController } from '../router-reaction-controller.js';
import {
  createTestRouter,
  routerGo,
  testStates,
  waitForUpdate,
} from './test-utils.js';

class ContextProviderHost extends LitElement {}

customElements.define('mobx-context-provider-host', ContextProviderHost);

describe('RouterReactionController under a @lit/context ContextProvider', () => {
  let root: HTMLElement;
  let host: ContextProviderHost;
  let onChange: ReturnType<typeof vi.fn<(name?: string) => void>>;

  beforeEach(() => {
    root = document.body.appendChild(document.createElement('div'));
    host = new ContextProviderHost();
    onChange = vi.fn<(name?: string) => void>();

    new RouterReactionController(host, (route) => route.current?.name, {
      onChange,
    });
  });

  afterEach(() => {
    root.remove();
  });

  async function routerAt(name: string): Promise<UIRouterLit> {
    const router = createTestRouter(testStates.map((state) => ({ ...state })));
    await routerGo(router, name, { id: '1' });

    return router;
  }

  const provide = (element: HTMLElement, initialValue?: UIRouterLit) =>
    new ContextProvider(element, { context: routerContext, initialValue });

  /** What `hostConnected` does for a provider on a plain element: announces it to outer providers and roots. */
  const announce = (provider: { hostConnected(): void }) =>
    provider.hostConnected();

  async function mount(parent: HTMLElement = root): Promise<void> {
    parent.appendChild(host);
    await waitForUpdate(host);
  }

  it('leaves onChange alone when the provider hands over the same router again', async () => {
    const provider = provide(root, await routerAt('a'));
    await mount();
    expect(onChange).toHaveBeenCalledExactlyOnceWith('a');
    onChange.mockClear();

    provider.updateObservers();
    announce(provide(root.appendChild(document.createElement('div'))));
    await waitForUpdate(host);

    expect(onChange).not.toHaveBeenCalled();
  });
});
