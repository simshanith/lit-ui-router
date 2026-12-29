/**
 * The router wiring `router.config.ts` and `router.config.runtime.ts` share.
 * It names only what `@uirouter/core` and `ui-router-runtime/compat` both
 * export, so it compiles against either router.
 */
import {
  Rejection,
  type StateService,
  type TransitionService,
  type UIRouter,
  type UrlRules,
} from '@uirouter/core';
import type { UIRouterLit } from 'lit-ui-router';
import { shellMounts } from 'sample-app-routes/shell-mounts';

import reqAuthHook from './app/global/requiresAuth.hook.js';
import routeFocusHook from './app/global/routeFocus.hook.js';
import {
  exportsSpans,
  startAfterDevtools,
  tryInstallDevtools,
} from './app/global/devtools.js';
import googleAnalyticsHook from './app/util/ga.js';
import {
  chooseLocationPlugin,
  describeInstalledLocationPlugin,
  featureFlags,
  setBootedLocationPlugin,
  type LocationPluginFeatureSymbol,
} from './app/util/featureDetection.js';

/**
 * Mount-agnostic shell: recover the base from where we were served — the
 * longest known mount prefix location.pathname sits under (the `+ '/'`
 * boundary stops `/app` from swallowing `/app-hash` or `/app-mobx`). One
 * build per app deep-links under every prefix; the pushState plugin reads
 * this <base href> exactly as before. Falls back to the build-time base
 * (VITE_SAMPLE_APP_BASE_URL) when served off a known mount — e.g. the dev
 * server at the root — so the derivation only ever adds coverage.
 */
export function applyBaseHref(): void {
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
}

/** A navigation-location `intercept` event, as both routers' plugins type it. */
interface NavigationInterceptEvent {
  info: { uiRouter: UIRouter };
  destination?: { url: string } | null;
  scroll(): void;
}

/** The navigation location's `intercept`: keep scroll where a state asks, else scroll after the next frame. */
export function navigationIntercept(event: NavigationInterceptEvent) {
  const { transition } = event.info.uiRouter.globals;

  // SAFETY: StateDeclaration.data is `any`; the state declarations set `keepScroll` only as a boolean
  const data = transition?.to().data as { keepScroll?: boolean } | undefined;

  if (data?.keepScroll) {
    return { scroll: 'manual' } as const;
  }

  return {
    async handler() {
      await new Promise(requestAnimationFrame);
      event.scroll();
      console.debug(
        'uiRouter navigation',
        event.destination?.url,
        event.info.uiRouter,
      );
    },
  };
}

/** Installs each location plugin a preference can name, and returns what the router got. */
export type LocationInstallers<R> = Record<
  LocationPluginFeatureSymbol,
  (router: R) => { name: string }
>;

/** Installs the app's choice of location plugin and records what it came to. */
export function installLocation<R>(
  router: R,
  installers: LocationInstallers<R>,
): void {
  const choice = chooseLocationPlugin();

  const booted = describeInstalledLocationPlugin(
    choice,
    installers[choice.plugin](router),
  );

  setBootedLocationPlugin(booted);
  console.info(`${booted.plugin}LocationPlugin enabled`);
}

type RouterErrorHandler = NonNullable<
  Parameters<StateService['defaultErrorHandler']>[0]
>;

/** Logs a transition error, downgrading a rejection to a warning. */
export const handleRouterError: RouterErrorHandler = ($error$) => {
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
};

/** The app root's rule and the 404 fallback. */
export function addAppRules(rules: UrlRules, path: () => string): void {
  // The app root ('' or '/') has no state url. rules.initial() stops matching
  // once a transition has run, so Back to the base href would fall through to
  // otherwise() and 404; match it on every sync instead. `location: 'replace'`
  // keeps the root out of history, so Back from /welcome leaves the app.
  rules.when(/^\/?$/, () => ({
    state: 'welcome',
    options: { location: 'replace' },
  }));

  // 404: otherwise() only fires when no registered rule matches, so the
  // future states' wildcard rules still win and lazy loading keeps working.
  // URLs left unmatched after a lazy load re-sync land here too.
  rules.otherwise(() => ({
    state: 'notFound',
    params: { attemptedPath: path() },
  }));
}

/** The stale placeholder, auth, route focus and analytics hooks. */
export function addAppHooks(
  transitionService: TransitionService,
  requireAuth?: () => void,
): void {
  // When a URL matches a future state's prefix but nothing matches after its
  // module lazy loads, the router's lazyLoad hook re-syncs the URL (triggering
  // otherwise -> notFound) and returns no redirect, so the original transition
  // to the now-replaced placeholder keeps running and supersedes the 404.
  // Abort the stale placeholder transition instead (priority below the
  // lazyLoad hook's 0, so this runs after lazy loading resolves).
  transitionService.onBefore(
    { to: (state) => !!state?.name.endsWith('.**') },
    (transition) =>
      transition.router.stateRegistry.get(transition.to().name ?? '') === null
        ? false
        : undefined,
    { priority: -10 },
  );

  if (requireAuth) {
    requireAuth();
  } else {
    // Register the "requires auth" hook with the TransitionsService
    transitionService.onBefore(reqAuthHook.criteria, reqAuthHook.callback, {
      priority: 10,
    });
  }

  routeFocusHook(transitionService);
  googleAnalyticsHook(transitionService);
}

/** Starts the router, after the devtools when the page exports spans. */
export function startRouter(router: UIRouterLit): void {
  // An exporting page waits for the install so its first transition is traced; any other starts at once.
  if (!featureFlags.get('enable-devtools')) {
    router.start();
  } else if (exportsSpans()) {
    void startAfterDevtools(router, () => router.start());
  } else {
    void tryInstallDevtools(router);
    router.start();
  }
}
