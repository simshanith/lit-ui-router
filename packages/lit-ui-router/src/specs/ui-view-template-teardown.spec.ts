import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContextProvider } from '@lit/context';
import { html, render } from 'lit';

import { routerContext } from '../context.js';
import type { UIRouterLit } from '../core.js';
import type { LitStateDeclaration } from '../interface.js';
import '../ui-router.register.js';
import '../ui-view.register.js';

import { createTestRouter, routerGo, tick } from './test-utils.js';
import {
  alternate,
  clickListeners,
  innerView,
  routerListeners,
  teardownStates,
  viewSubscribers,
} from './template-teardown.js';

const rounds = 20;

let container: HTMLElement;

const mount = (router: UIRouterLit): HTMLElement => {
  container = document.createElement('div');
  document.body.append(container);
  render(
    html`<ui-router .uiRouter=${router}><ui-view></ui-view></ui-router>`,
    container,
  );

  return container;
};

/** Fresh declarations of `app.p` and `app.p.child`, to register again. */
const reregistered = (): [LitStateDeclaration, LitStateDeclaration] => {
  const [, p, child] = teardownStates();

  return [p, child];
};

/** The relative `.child` link in `app.p`'s template. */
const childLink = (): HTMLAnchorElement => {
  const link = innerView(container).querySelector('a');

  expect(link).not.toBeNull();

  return link!;
};

afterEach(() => {
  render(html``, container);
  container.remove();
  vi.restoreAllMocks();
});

describe('a view alternating between template components', () => {
  it('releases the links of the template it leaves', async () => {
    container = document.createElement('div');
    document.body.append(container);

    const { before, after } = await alternate(container, rounds);

    expect(after).toEqual(before);
    expect(before.onStatesChanged).toBeGreaterThan(0);
    expect(before.onStart).toBeGreaterThan(0);
    expect(before.clicks).toBeGreaterThan(0);
  });

  it('releases them under a ContextProvider that swaps routers', async () => {
    const on = async (state: string): Promise<UIRouterLit> => {
      const router = createTestRouter(teardownStates());

      await routerGo(router, state);

      return router;
    };

    const r1 = await on('app.p');
    const r2 = await on('app.sib');
    const [c1, c2] = [routerListeners(r1), routerListeners(r2)];
    const clicks = clickListeners();

    container = document.createElement('div');
    document.body.append(container);

    const provider = new ContextProvider(container, {
      context: routerContext,
      initialValue: r1,
    });

    provider.hostConnected();
    render(html`<ui-view></ui-view>`, container);
    await tick();

    const swap = async (router: UIRouterLit): Promise<void> => {
      provider.setValue(router);
      await tick();
      await tick();
    };

    const snapshot = () => ({
      r1: { ...c1 },
      r2: { ...c2 },
      clicks: clicks.count,
      subscribers: viewSubscribers(innerView(container)),
    });

    await swap(r2);
    await swap(r1);

    const before = snapshot();

    for (let i = 0; i < rounds; i++) {
      await swap(r2);
      await swap(r1);
    }

    expect(snapshot()).toEqual(before);
    expect(before.r1.onStatesChanged).toBeGreaterThan(0);
    [r1, r2].forEach((router) => router.dispose());
  });

  it('deregisters a state it left whose template held a relative link', async () => {
    const router = createTestRouter(teardownStates());
    const listeners = routerListeners(router);
    const [p, child] = reregistered();

    mount(router);
    await routerGo(router, 'app.sib');
    await tick();

    const left = { ...listeners };

    await routerGo(router, 'app.p');
    await routerGo(router, 'app.sib');
    await tick();
    expect(listeners).toEqual(left);

    expect(() => router.stateRegistry.deregister('app.p')).not.toThrow();
    expect(() => router.stateRegistry.register(p)).not.toThrow();
    expect(() => router.stateRegistry.register(child)).not.toThrow();
    await routerGo(router, 'app.p');
    await tick();

    expect(childLink().getAttribute('href')).toBe('#/app/p/child');
    router.dispose();
  });

  it('outlasts deregistering the state the view renders, and links again once it returns', async () => {
    const router = createTestRouter(teardownStates());
    const [p, child] = reregistered();

    mount(router);
    await routerGo(router, 'app.p');
    await tick();

    const hrefs = (): (string | null)[] =>
      [...innerView(container).querySelectorAll('a')].map((link) =>
        link.getAttribute('href'),
      );

    expect(childLink().getAttribute('href')).toBe('#/app/p/child');
    expect(new Set(hrefs())).toEqual(new Set(['#/app/p/child']));

    expect(() => router.stateRegistry.deregister('app.p')).not.toThrow();
    await tick();

    // a deregistered base drops the href, as an absolute link to the missing state does
    expect(new Set(hrefs())).toEqual(new Set([null]));

    expect(() => router.stateRegistry.register(p)).not.toThrow();
    expect(() =>
      router.stateRegistry.register({ ...child, url: '/kid' }),
    ).not.toThrow();
    await tick();

    expect(new Set(hrefs())).toEqual(new Set(['#/app/p/kid']));
    router.dispose();
  });
});
