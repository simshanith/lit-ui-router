import { memoryLocationPlugin, servicesPlugin, UIRouter } from '@uirouter/core';
import { StickyStatesPlugin } from '@uirouter/sticky-states';
import { describe, expect, it } from 'vitest';

// Sticky states keep a branch retained while another is active; regions need both active.
describe('regions as sticky states', () => {
  async function stickyRegions() {
    const router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(memoryLocationPlugin);
    const sticky = router.plugin(StickyStatesPlugin);
    router.stateService.defaultErrorHandler(() => undefined);

    for (const name of ['flow', 'help']) {
      router.stateRegistry.register({ name, sticky: true });
    }

    for (const name of [
      'flow.cart',
      'flow.shipping',
      'help.closed',
      'help.open',
    ]) {
      router.stateRegistry.register({
        name,
        url: `/${name.replace('.', '/')}`,
      });
    }

    await router.stateService.go('flow.cart');
    await router.stateService.go('help.closed');

    return { router, sticky };
  }

  it('inactivates one region to activate the other', async () => {
    const { router, sticky } = await stickyRegions();
    const $state = router.stateService;

    expect(router.globals.current.name).toBe('help.closed');
    expect(sticky.inactives().map((s) => s.name)).toEqual([
      'flow',
      'flow.cart',
    ]);
    expect($state.includes('flow')).toBe(false);
    expect(router.urlService.url()).toBe('/help/closed');
  });

  it('moves one region per transition, since a transition has one target', async () => {
    const { router, sticky } = await stickyRegions();

    await router.stateService.go('flow.shipping');

    // flow moved and help went inactive; nothing can move help in the same transition
    expect(router.globals.current.name).toBe('flow.shipping');
    expect(sticky.inactives().map((s) => s.name)).toEqual([
      'help',
      'help.closed',
    ]);
  });
});
