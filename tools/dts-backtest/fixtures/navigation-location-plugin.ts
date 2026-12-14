import type { UIRouter } from '@uirouter/core';
import {
  isUIRouterNavigateEvent,
  navigationLocationPlugin,
  type NavigationLocationService,
  type UIRouterNavigateEvent,
  type UIRouterNavigateInfo,
} from 'ui-router-navigation-location-plugin';
import {
  locationRollbackPlugin,
  type LocationRollbackPlugin,
  type RollbackStrategy,
} from 'ui-router-navigation-location-plugin/rollback';

export function setupNavigation(router: UIRouter): NavigationLocationService {
  router.plugin(navigationLocationPlugin);
  const { service } = navigationLocationPlugin(router);

  window.navigation.addEventListener('navigate', (event: NavigateEvent) => {
    if (isUIRouterNavigateEvent(event)) {
      const navigateEvent: UIRouterNavigateEvent = event;
      const info: UIRouterNavigateInfo = navigateEvent.info;
      void info.uiRouter.stateService;
    }
  });

  // SAFETY: navigationLocationPlugin's service is a NavigationLocationService
  return service as NavigationLocationService;
}

export function setupRollback(router: UIRouter): RollbackStrategy {
  const plugin: LocationRollbackPlugin = router.plugin(locationRollbackPlugin, {
    strategy: 'navigation',
  });

  return plugin.strategy;
}
