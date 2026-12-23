import {
  type LocationPlugin,
  pushStateLocationPlugin,
  servicesPlugin,
  UIRouter,
} from '@uirouter/core';

import { navigationLocationPlugin } from '../index.js';
import {
  locationRollbackPlugin,
  type LocationRollbackPlugin,
} from '../rollback.js';

const quietListeners: Pick<
  Navigation,
  'addEventListener' | 'removeEventListener'
> = { addEventListener: () => {}, removeEventListener: () => {} };

describe('the fallback option', () => {
  let router: UIRouter;

  beforeEach(() => {
    router = new UIRouter();
    router.plugin(servicesPlugin);
    history.replaceState(null, '', '/');
  });

  afterEach(() => {
    router.dispose();
    vi.unstubAllGlobals();
  });

  describe('without the Navigation API', () => {
    beforeEach(() => {
      vi.stubGlobal('navigation', undefined);
    });

    it('installs the fallback in place of this plugin', () => {
      const plugin = router.plugin<LocationPlugin>(navigationLocationPlugin, {
        interceptTraverse: true,
        fallback: pushStateLocationPlugin,
      });

      expect(plugin.name).toBe('vanilla.pushStateLocation');
      expect(router.getPlugin('vanilla.pushStateLocation')).toBe(plugin);
      expect(router.locationService).toBe(plugin.service);
      expect(router.locationConfig).toBe(plugin.configuration);
    });

    it('reads and writes urls through the fallback', () => {
      router.plugin(navigationLocationPlugin, {
        fallback: pushStateLocationPlugin,
      });

      router.urlService.url('/fallback?q=1');

      expect(location.pathname + location.search).toBe('/fallback?q=1');
      expect(router.urlService.path()).toBe('/fallback');
    });

    it('disposes the fallback with the router', () => {
      const plugin = router.plugin<LocationPlugin>(navigationLocationPlugin, {
        fallback: pushStateLocationPlugin,
      });

      const listener = vi.fn();
      plugin.service.onChange(listener);
      window.dispatchEvent(new PopStateEvent('popstate'));
      expect(listener).toHaveBeenCalledOnce();

      router.dispose();
      listener.mockClear();
      window.dispatchEvent(new PopStateEvent('popstate'));

      expect(listener).not.toHaveBeenCalled();
    });

    it('calls the fallback with the router alone', () => {
      const fallback = vi.fn((r: UIRouter): LocationPlugin =>
        pushStateLocationPlugin(r),
      );

      router.plugin(navigationLocationPlugin, { fallback });

      expect(fallback.mock.calls).toEqual([[router]]);
    });

    it('leaves the rollback plugin a no-op over the fallback', () => {
      router.plugin(navigationLocationPlugin, {
        fallback: pushStateLocationPlugin,
      });

      const rollback = router.plugin<LocationRollbackPlugin>(
        locationRollbackPlugin,
      );

      expect(rollback.strategy).toBe('none');
    });

    it('throws when no fallback is passed', () => {
      expect(() =>
        router.plugin(navigationLocationPlugin, { interceptTraverse: true }),
      ).toThrow('NavigationLocationService requires the Navigation API');
    });
  });

  it('ignores the fallback where the Navigation API exists', () => {
    vi.stubGlobal('navigation', quietListeners);
    const fallback = vi.fn(pushStateLocationPlugin);

    const plugin = router.plugin(navigationLocationPlugin, { fallback });

    expect(plugin.name).toBe('vanilla.navigationLocation');
    expect(fallback).not.toHaveBeenCalled();
  });
});
