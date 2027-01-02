import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContextProvider, ContextRoot } from '@lit/context';
import { LitElement } from 'lit';
import { UIRouterLit } from 'lit-ui-router';
import { routerContext } from 'lit-ui-router/context';

import { RouterReactionController } from '../router-reaction-controller.js';
import {
  createTestRouter,
  routerGo,
  testStates,
  tick,
  waitForUpdate,
} from './test-utils.js';

class ContextProviderHost extends LitElement {}

class RouterProvider extends ContextProvider<typeof routerContext> {
  get subscribers(): number {
    return this.subscriptions.size;
  }
}

customElements.define('mobx-context-provider-host', ContextProviderHost);

describe('RouterReactionController under a @lit/context ContextProvider', () => {
  let root: HTMLElement;
  let host: ContextProviderHost;
  let onChange: ReturnType<typeof vi.fn<(name?: string) => void>>;
  let controller: RouterReactionController<string | undefined>;

  beforeEach(() => {
    root = document.body.appendChild(document.createElement('div'));
    host = new ContextProviderHost();
    onChange = vi.fn<(name?: string) => void>();

    controller = new RouterReactionController(
      host,
      (route) => route.current?.name,
      { onChange },
    );
  });

  afterEach(() => {
    root.remove();
    vi.restoreAllMocks();
  });

  async function routerAt(name: string): Promise<UIRouterLit> {
    const router = createTestRouter(testStates.map((state) => ({ ...state })));
    await routerGo(router, name, { id: '1' });

    return router;
  }

  const provide = (element: HTMLElement, initialValue?: UIRouterLit) =>
    new RouterProvider(element, { context: routerContext, initialValue });

  /** What `hostConnected` does for a provider on a plain element: announces it to outer providers and roots. */
  const announce = (provider: { hostConnected(): void }) =>
    provider.hostConnected();

  const attachRoot = (element: HTMLElement): void =>
    new ContextRoot().attach(element);

  /** Collects garbage, as a `ContextRoot` keeps a request only weakly. `--expose-gc` reaches contexts created after it is set. */
  const collect = async (): Promise<void> => {
    setFlagsFromString('--expose-gc');
    // A WeakRef holds its target until the job that made it ends.
    await tick();
    runInNewContext('gc')();
  };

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

  it('keeps its router when the provider loses its own', async () => {
    const router = await routerAt('a');
    const provider = provide(root, router);
    await mount();

    // @ts-expect-error -- a provider with no value yet calls back with undefined
    expect(() => provider.setValue(undefined)).not.toThrow();
    await routerGo(router, 'b', { id: '2' });
    expect(controller.value).toBe('b');

    provider.setValue(await routerAt('a'));
    expect(controller.value).toBe('a');
  });

  it('unsubscribes from a provider that mounted after it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    attachRoot(root);
    const outer = root.appendChild(document.createElement('div'));
    await mount(outer);
    await collect();

    const provider = provide(outer, await routerAt('a'));
    announce(provider);
    expect(controller.value).toBe('a');
    expect(provider.subscribers).toBe(1);

    host.remove();
    expect(provider.subscribers).toBe(0);
  });

  it('drops a subscription a provider opens after it disconnected', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    attachRoot(root);
    const outer = root.appendChild(document.createElement('div'));
    await mount(outer);
    host.remove();

    const provider = provide(outer, await routerAt('a'));
    outer.addEventListener('context-provider', () => outer.appendChild(host), {
      once: true,
    });
    announce(provider);
    host.remove();

    expect(provider.subscribers).toBe(0);
  });

  it('follows a provider that mounts late with the router it followed before', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const router = await routerAt('a');
    provide(root, router);
    await mount();
    host.remove();

    const elsewhere = document.body.appendChild(document.createElement('div'));
    attachRoot(elsewhere);
    const late = elsewhere.appendChild(document.createElement('div'));
    await mount(late);
    await collect();
    announce(provide(late, router));

    await routerGo(router, 'b', { id: '2' });
    expect(controller.value).toBe('b');
    elsewhere.remove();
  });

  it('moves to an inner provider that mounts later, and leaves the outer one', async () => {
    const outer = provide(root, await routerAt('a'));
    const element = root.appendChild(document.createElement('div'));
    await mount(element);

    const inner = provide(element, await routerAt('b'));
    announce(inner);
    expect(controller.value).toBe('b');
    expect(outer.subscribers).toBe(0);
    expect(inner.subscribers).toBe(1);

    outer.setValue(await routerAt('a'));
    expect(controller.value).toBe('b');

    host.remove();
    expect(inner.subscribers).toBe(0);
  });
});
