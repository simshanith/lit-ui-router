import { pushStateLocationPlugin, trace, Category } from '@uirouter/core';
import { StickyStatesPlugin } from '@uirouter/sticky-states';
import { DSRPlugin } from '@uirouter/dsr';

import { UIRouterLit } from 'lit-ui-router';
import {
  navigationLocationPlugin,
  type NavigationLocationPluginOptions,
} from 'ui-router-navigation-location-plugin';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';

import { requireAuth } from './app/global/appModules.js';
import appStates from './app/main/states.js';
import { featureFlags } from './app/util/featureDetection.js';
import { replaceAwareHashLocationPlugin } from './app/util/replaceAwareHashLocation.js';
import {
  addAppHooks,
  addAppRules,
  applyBaseHref,
  handleRouterError,
  installLocation,
  type LocationInstallers,
  navigationIntercept,
  startRouter,
} from './router.setup.js';

export const HOME = 'home';

export const NESTED_HOME = 'home.nested';

export const UNLISTED_NESTED_HOME = 'home.unlisted';

const locationInstallers: LocationInstallers<UIRouterLit> = {
  navigation: (router) =>
    router.plugin(navigationLocationPlugin, {
      interceptTraverse: true,
      intercept: navigationIntercept,
      fallback: pushStateLocationPlugin,
    } satisfies NavigationLocationPluginOptions),
  pushState: (router) => router.plugin(pushStateLocationPlugin),
  hash: (router) => router.plugin(replaceAwareHashLocationPlugin),
};

export function configureRouter(router = new UIRouterLit()) {
  applyBaseHref();

  installLocation(router, locationInstallers);

  if (featureFlags.get('enable-visualizer')) {
    void import('@uirouter/visualizer').then(({ Visualizer }) =>
      router.plugin(Visualizer),
    );
  }

  router.plugin(DSRPlugin);
  router.plugin(StickyStatesPlugin);
  // Before appStates registers: the messagePermalink url is a urlPattern().
  router.plugin(urlPatternPlugin);

  const { stateService, stateRegistry, urlService } = router;

  stateService.defaultErrorHandler(handleRouterError);

  appStates().forEach((state) => stateRegistry.register(state));

  addAppRules(urlService.rules, () => urlService.path());

  // When a URL matches a future state's prefix but nothing matches after its
  // module lazy loads, the core lazyLoad hook re-syncs the URL (triggering
  // otherwise -> notFound) and returns no redirect, so the original transition
  // to the now-replaced placeholder keeps running and supersedes the 404.
  // Abort the stale placeholder transition instead (priority below the core
  // lazyLoad hook's 0, so this runs after lazy loading resolves).
  router.transitionService.onBefore(
    { to: (state) => !!state?.name.endsWith('.**') },
    (transition) =>
      transition.router.stateRegistry.get(transition.to().name ?? '') === null
        ? false
        : undefined,
    { priority: -10 },
  );

  // Read here, after the app registered its modules.
  const appAuth = requireAuth;

  addAppHooks(router.transitionService, appAuth && (() => appAuth(router)));
  startRouter(router);

  return router;
}

if (featureFlags.get('enable-trace')) {
  trace.enable(Category.TRANSITION, Category.VIEWCONFIG, Category.UIVIEW);
}
