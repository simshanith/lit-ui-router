import {
  trace,
  Category,
  LocationPlugin,
  Rejection,
  UIRouter,
} from '@uirouter/core';
import { StickyStatesPlugin } from '@uirouter/sticky-states';
import { DSRPlugin } from '@uirouter/dsr';

import { UIRouterLit } from 'lit-ui-router';
import {
  navigationLocationPlugin,
  type NavigationLocationPluginOptions,
} from 'ui-router-navigation-location-plugin';
import { shellMounts } from 'sample-app-routes/shell-mounts';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';

import appStates from './app/main/states.js';
import reqAuthHook from './app/global/requiresAuth.hook.js';
import routeFocusHook from './app/global/routeFocus.hook.js';
import {
  exportsSpans,
  startAfterDevtools,
  tryInstallDevtools,
} from './app/global/devtools.js';
import googleAnalyticsHook from './app/util/ga.js';
import {
  featureFlags,
  describeLocationPlugin,
  setBootedLocationPlugin,
  LocationPluginFeatureSymbol,
} from './app/util/featureDetection.js';

export const HOME = 'home';

export const NESTED_HOME = 'home.nested';

export const UNLISTED_NESTED_HOME = 'home.unlisted';

type LocationPluginFactory = (
  router: UIRouter,
  options?: NavigationLocationPluginOptions,
) => LocationPlugin;

interface LocationPluginEntry {
  // Only the Baseline plugin is bundled; fallbacks load when chosen.
  load: () => LocationPluginFactory | Promise<LocationPluginFactory>;
  options?: NavigationLocationPluginOptions;
  message: string;
}

const locationPluginConfig = {
  navigation: {
    load: () => navigationLocationPlugin,
    message: 'navigationLocationPlugin enabled',
    options: {
      interceptTraverse: true,
      intercept: (event) => {
        const { transition } = event.info.uiRouter.globals;

        // SAFETY: StateDeclaration.data is `any`; the state declarations set `keepScroll` only as a boolean
        const data = transition?.to().data as
          | { keepScroll?: boolean }
          | undefined;

        if (data?.keepScroll) {
          return { scroll: 'manual' };
        }

        return {
          async handler() {
            await new Promise(requestAnimationFrame);
            event.scroll();
            console.debug(
              'uiRouter navigation',
              event.destination.url,
              event.info.uiRouter,
            );
          },
        };
      },
    },
  },
  pushState: {
    load: async () =>
      (await import('./app/util/pushStateLocation.js')).pushStateLocationPlugin,
    message: 'pushStateLocationPlugin enabled',
  },
  hash: {
    load: async () =>
      (await import('./app/util/replaceAwareHashLocation.js'))
        .replaceAwareHashLocationPlugin,
    message: 'hashLocationPlugin enabled',
  },
} satisfies Record<LocationPluginFeatureSymbol, LocationPluginEntry>;

export async function configureRouter(router = new UIRouterLit()) {
  // Mount-agnostic shell: recover the base from where we were served — the
  // longest known mount prefix location.pathname sits under (the `+ '/'`
  // boundary stops `/app` from swallowing `/app-hash` or `/app-mobx`). One
  // build per app deep-links under every prefix; the pushState plugin reads
  // this <base href> exactly as before. Falls back to the build-time base
  // (VITE_SAMPLE_APP_BASE_URL) when served off a known mount — e.g. the dev
  // server at the root — so the derivation only ever adds coverage.
  const path = location.pathname;

  const derived = shellMounts
    .filter((m) => path === m || path.startsWith(`${m}/`))
    .sort((a, b) => b.length - a.length)[0];

  const BASE_URL =
    (derived && `${derived}/`) || import.meta.env.VITE_SAMPLE_APP_BASE_URL;

  if (BASE_URL) {
    const base = document.createElement('base');
    base.href = BASE_URL;
    document.head.appendChild(base);
  }

  const booted = describeLocationPlugin();
  setBootedLocationPlugin(booted);

  const { load, options, message }: LocationPluginEntry =
    locationPluginConfig[booted.plugin];

  router.plugin(await load(), options);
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

  stateService.defaultErrorHandler(($error$) => {
    if ($error$ instanceof Error && $error$.stack) {
      console.error($error$);
      console.error($error$.stack);
    } else if ($error$ instanceof Rejection) {
      // custom downgrade to warning
      console.warn($error$.toString());
      // SAFETY: Rejection.detail is `any`; only a truthy `stack` is read from it
      const detail = $error$.detail as { stack?: string } | undefined;

      if (detail?.stack) console.warn(detail.stack);
    } else {
      console.error($error$);
    }
  });

  appStates().forEach((state) => stateRegistry.register(state));

  // The app root ('' or '/') has no state url. rules.initial() stops matching
  // once a transition has run, so Back to the base href would fall through to
  // otherwise() and 404; match it on every sync instead. `location: 'replace'`
  // keeps the root out of history, so Back from /welcome leaves the app.
  urlService.rules.when(/^\/?$/, () => ({
    state: 'welcome',
    options: { location: 'replace' },
  }));

  // 404: otherwise() only fires when no registered rule matches, so the
  // future states' wildcard rules still win and lazy loading keeps working.
  // URLs left unmatched after a lazy load re-sync land here too.
  urlService.rules.otherwise(() => ({
    state: 'notFound',
    params: { attemptedPath: urlService.path() },
  }));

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

  // Register the "requires auth" hook with the TransitionsService
  router.transitionService.onBefore(
    reqAuthHook.criteria,
    reqAuthHook.callback,
    { priority: 10 },
  );
  routeFocusHook(router.transitionService);
  googleAnalyticsHook(router.transitionService);

  // An exporting page waits for the install so its first transition is traced; any other starts at once.
  if (!featureFlags.get('enable-devtools')) {
    router.start();
  } else if (exportsSpans()) {
    void startAfterDevtools(router, () => router.start());
  } else {
    void tryInstallDevtools(router);
    router.start();
  }

  return router;
}

if (featureFlags.get('enable-trace')) {
  trace.enable(Category.TRANSITION, Category.VIEWCONFIG, Category.UIVIEW);
}
