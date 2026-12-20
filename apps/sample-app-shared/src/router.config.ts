import {
  pushStateLocationPlugin,
  trace,
  Category,
  LocationPlugin,
  UIRouter,
} from '@uirouter/core';
import { StickyStatesPlugin } from '@uirouter/sticky-states';
import { DSRPlugin } from '@uirouter/dsr';

import { UIRouterLit } from 'lit-ui-router';
import {
  navigationLocationPlugin,
  type NavigationLocationPluginOptions,
} from 'ui-router-navigation-location-plugin';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';

import appStates from './app/main/states.js';
import {
  featureFlags,
  describeLocationPlugin,
  setBootedLocationPlugin,
  LocationPluginFeatureSymbol,
} from './app/util/featureDetection.js';
import { replaceAwareHashLocationPlugin } from './app/util/replaceAwareHashLocation.js';
import {
  addAppHooks,
  addAppRules,
  applyBaseHref,
  handleRouterError,
  navigationIntercept,
  startRouter,
} from './router.setup.js';

export const HOME = 'home';

export const NESTED_HOME = 'home.nested';

export const UNLISTED_NESTED_HOME = 'home.unlisted';

interface LocationPluginEntry {
  plugin: (
    router: UIRouter,
    options?: NavigationLocationPluginOptions,
  ) => LocationPlugin;
  options?: NavigationLocationPluginOptions;
  message: string;
}

const locationPluginConfig = {
  navigation: {
    plugin: navigationLocationPlugin,
    message: 'navigationLocationPlugin enabled',
    options: {
      interceptTraverse: true,
      intercept: navigationIntercept,
    },
  },
  pushState: {
    plugin: pushStateLocationPlugin,
    message: 'pushStateLocationPlugin enabled',
  },
  hash: {
    plugin: replaceAwareHashLocationPlugin,
    message: 'hashLocationPlugin enabled',
  },
} satisfies Record<LocationPluginFeatureSymbol, LocationPluginEntry>;

export function configureRouter(router = new UIRouterLit()) {
  applyBaseHref();

  const booted = describeLocationPlugin();
  setBootedLocationPlugin(booted);

  const {
    plugin: locationPlugin,
    options,
    message,
  }: LocationPluginEntry = locationPluginConfig[booted.plugin];

  router.plugin(locationPlugin, options);
  console.info(message);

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

  addAppHooks(router.transitionService);
  startRouter(router);

  return router;
}

if (featureFlags.get('enable-trace')) {
  trace.enable(Category.TRANSITION, Category.VIEWCONFIG, Category.UIVIEW);
}
