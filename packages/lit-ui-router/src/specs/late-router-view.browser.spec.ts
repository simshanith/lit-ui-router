import { describe, expect, it, vi } from 'vitest';

import { requestRouter } from '../context.js';
import type { LitStateDeclaration } from '../pure.js';
import { UIRouterLitElement } from '../view.js';
import { describeLateRouter } from './late-router-view.js';

// Browser-only: `<ui-router>` from `lit-ui-router/view`, which creates no
// placeholder, upgraded in the page before the app's `@uirouter/core` router.

describe('lit-ui-router/view, then a @uirouter/core router', () => {
  describeLateRouter(async () => {
    const { UIRouterLit, viewRendered } = await import('../pure.js');
    const { memoryLocationPlugin } = await import('@uirouter/core');
    const { html } = await import('lit');

    const states: LitStateDeclaration[] = [
      {
        name: 'shell',
        url: '/shell',
        component: () => html`<p class="view">Shell</p>`,
      },
      {
        name: 'shell.detail',
        url: '/detail',
        views: {
          '$default@^.^': {
            component: () => html`<p class="view">Detail</p>`,
          },
        },
      },
    ];

    return () => {
      const router = new UIRouterLit();
      router.plugin(memoryLocationPlugin);
      states.forEach((state) => router.stateRegistry.register(state));

      return {
        router,
        go: async (name) => {
          const { transition } = router.stateService.go(name);
          await viewRendered(router, transition);
        },
      };
    };
  });
  // Connected before any test loads a router entry, so without a placeholder.
  const routerEl = new UIRouterLitElement();
  document.body.append(routerEl);

  it('answers the other subscribers when one throws, and reports the error', async () => {
    const { UIRouterLit } = await import('../pure.js');
    expect(routerEl.uiRouter).toBeUndefined();
    const failure = new Error('subscriber failed');
    const errors: unknown[] = [];

    const onError = (event: ErrorEvent): void => {
      event.preventDefault();
      errors.push(event.error);
    };

    window.addEventListener('error', onError);

    requestRouter(routerEl.appendChild(document.createElement('div')), {
      subscribe: true,
      callback: () => {
        throw failure;
      },
    });
    const target = routerEl.appendChild(document.createElement('div'));
    const callback = vi.fn();
    requestRouter(target, { subscribe: true, callback });
    requestRouter(target, { subscribe: true, callback: callback.bind(null) });

    const router = new UIRouterLit();
    routerEl.uiRouter = router;
    await routerEl.updateComplete;
    window.removeEventListener('error', onError);

    expect(callback.mock.calls.map(([value]) => value)).toEqual([
      router,
      router,
    ]);
    expect(errors).toEqual([failure]);

    routerEl.remove();
    router.dispose();
  });
});
