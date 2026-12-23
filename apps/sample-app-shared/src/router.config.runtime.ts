/**
 * `router.config.ts` for `sample-app-lit-runtime`: the same app on
 * `ui-router-runtime`'s plugins. Only that app's program compiles it, with
 * `@uirouter/core` aliased to `ui-router-runtime/compat`.
 */
import type { StateDeclaration } from 'ui-router-runtime';
import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
import { hashLocationPlugin } from 'ui-router-runtime/location/hash';
import { navigationLocationPlugin } from 'ui-router-runtime/location/navigation';
import { pushStateLocationPlugin } from 'ui-router-runtime/location/push-state';
import { onInvalidPlugin } from 'ui-router-runtime/on-invalid';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { Category, tracePlugin } from 'ui-router-runtime/trace';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';
import type { UIRouterLit } from 'lit-ui-router/runtime';

import appStates from './app/main/states.js';
import {
  describeLocationPlugin,
  featureFlags,
  setBootedLocationPlugin,
} from './app/util/featureDetection.js';
import {
  addAppHooks,
  addAppRules,
  applyBaseHref,
  handleRouterError,
  navigationIntercept,
  startRouter,
} from './router.setup.js';

// The runtime's hash location already replaces the history entry on a replace write.
const installLocation = {
  navigation: (router: UIRouterLit) => {
    router.plugin(navigationLocationPlugin, {
      interceptTraverse: true,
      intercept: navigationIntercept,
    });
    console.info('navigationLocationPlugin enabled');
  },
  pushState: (router: UIRouterLit) => {
    router.plugin(pushStateLocationPlugin);
    console.info('pushStateLocationPlugin enabled');
  },
  hash: (router: UIRouterLit) => {
    router.plugin(hashLocationPlugin);
    console.info('hashLocationPlugin enabled');
  },
};

/** Each lazy module's states, loaded at boot in its own chunk. */
// The app doesn't install lazyLoadPlugin yet, so no module waits for its url.
const moduleStates = (): Promise<StateDeclaration[][]> =>
  Promise.all([
    import('./app/contacts/states.js').then((module) => module.states),
    import('./app/prefs/states.js').then((module) => module.states),
    import('./app/mymessages/states.js').then((module) => module.states),
  ]);

/** The runtime's stand-ins for what it can't register as the app declares it. */
const forRuntime = (state: StateDeclaration): StateDeclaration => {
  switch (state.name) {
    // Sticky states and DSR are @uirouter/core plugins, out of the alpha (#2846): a plain redirect stands in for DSR's default.
    case 'mymessages':
      return { ...state, redirectTo: () => 'mymessages.messagelist' };
    default:
      return state;
  }
};

export async function configureRouter(router: UIRouterLit) {
  const modules = moduleStates();

  applyBaseHref();

  const booted = describeLocationPlugin();
  setBootedLocationPlugin(booted);
  installLocation[booted.plugin](router);

  const { urlService, rules } = router.plugin(urlRulesPlugin);
  router.plugin(resolvesPlugin);
  router.plugin(onInvalidPlugin);
  // Before appStates registers: the messagePermalink url is a urlPattern(), a matcher of another kind to the runtime.
  router.plugin(customUrlMatchersPlugin);
  router.plugin(urlPatternPlugin);

  // The router's own tracer, in place of core's singleton.
  if (featureFlags.get('enable-trace'))
    router
      .plugin(tracePlugin)
      .trace.enable(Category.TRANSITION, Category.VIEWCONFIG, Category.UIVIEW);

  const { stateService, stateRegistry } = router;

  stateService.defaultErrorHandler(handleRouterError);

  const states = [
    ...appStates().filter((state) => !state.name?.endsWith('.**')),
    ...(await modules).flat(),
  ];

  states.map(forRuntime).forEach((state) => stateRegistry.register(state));

  addAppRules(rules, () => urlService.path());
  addAppHooks(router.transitionService);
  startRouter(router);

  return router;
}
