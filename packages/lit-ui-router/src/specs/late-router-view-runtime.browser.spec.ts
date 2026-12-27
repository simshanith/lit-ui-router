import { describe } from 'vitest';

import type { LitStateDeclaration } from '../runtime-pure.js';
import { describeLateRouter } from './late-router-view.js';

// Browser-only: `<ui-router>` from `lit-ui-router/view`, which creates no
// placeholder, upgraded in the page before the app's `ui-router-runtime` router.

describe('lit-ui-router/view, then a ui-router-runtime router', () => {
  describeLateRouter(async () => {
    const { UIRouterLit, viewRendered } = await import('../runtime-pure.js');

    const { memoryLocationPlugin } =
      await import('ui-router-runtime/location/memory');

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
});
