import { describe, it, expect } from 'vitest';

// Browser-only: `lit-ui-router/register` is the only lit-ui-router entry the
// file loads, so the default router comes from the entry itself. The file
// imports no lit-ui-router module statically.

describe('lit-ui-router/register alone', () => {
  it('gives <ui-router> a default router', async () => {
    await import('../register.js');

    const routerEl = document.createElement('ui-router');
    document.body.append(routerEl);
    await routerEl.updateComplete;

    expect(routerEl.uiRouter).toBeDefined();
    routerEl.remove();
  });

  it('keeps router requests inside an inner <ui-router> without a uiRouter', async () => {
    const host = document.createElement('div');
    host.innerHTML =
      '<ui-router><ui-router><span></span></ui-router></ui-router>';
    document.body.append(host);

    const { UIRouterLit } = await import('../pure.js');
    const { requestRouter } = await import('../context.js');
    const { UIRouterLitElement } = await import('../ui-router.js');
    const [outer, inner] = host.querySelectorAll('ui-router');
    const probe = host.querySelector('span')!;

    const appRouter = new UIRouterLit();
    outer.uiRouter = appRouter;
    await outer.updateComplete;

    // The inner element keeps its own placeholder router, as before the runtime entry.
    expect(inner.uiRouter).toBeDefined();
    expect(inner.uiRouter).not.toBe(appRouter);
    expect(requestRouter(probe)).toBe(inner.uiRouter);
    // eslint-disable-next-line typescript/no-deprecated -- the house ui-router-context path (#874)
    expect(UIRouterLitElement.seekRouter(probe)).toBe(inner.uiRouter);

    host.remove();
    appRouter.dispose();
  });
});
