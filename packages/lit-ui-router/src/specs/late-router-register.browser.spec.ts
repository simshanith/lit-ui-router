import { describe, it, expect, vi } from 'vitest';

import type { LitStateDeclaration } from '../index.js';

// Browser-only: `<ui-router><ui-view>` already in the page when `lit-ui-router/register`
// loads, so the elements upgrade as the entry defines them, and the app
// assigns its router later. The file imports no lit-ui-router module
// statically, so the elements are still undefined when the page parses them.

describe('a router assigned after the elements upgrade', () => {
  it('renders with the router in a later chunk than lit-ui-router/register', async () => {
    const warn = vi.spyOn(console, 'warn');
    const host = document.createElement('div');
    host.innerHTML = '<ui-router><ui-view></ui-view></ui-router>';
    document.body.appendChild(host);
    expect(customElements.get('ui-router')).toBeUndefined();

    await import('../register.js');

    // The router's chunk: nothing below the elements has a router until now.
    const { UIRouterLit } = await import('../core.js');
    const { viewRendered } = await import('../view-rendered.js');
    const { memoryLocationPlugin } = await import('@uirouter/core');
    const { html } = await import('lit');

    // The entry defined <ui-router>, which upgraded in place.
    const routerEl = host.querySelector('ui-router')!;
    await routerEl.updateComplete;
    await host.querySelector('ui-view')!.updateComplete;
    // The placeholder router reached <ui-view>, so it warns of no missing router.
    expect(routerEl.uiRouter).toBeDefined();

    const router = new UIRouterLit();
    router.plugin(memoryLocationPlugin);

    const home: LitStateDeclaration = {
      name: 'home',
      url: '/home',
      component: () => html`<p class="late">Home</p>`,
    };

    router.stateRegistry.register(home);
    routerEl.uiRouter = router;
    await routerEl.updateComplete;
    router.start();

    const going = router.stateService.go('home');
    await viewRendered(router, going.transition);

    expect(host.querySelector('.late')?.textContent).toBe('Home');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();

    host.remove();
    router.dispose();
  });
});
