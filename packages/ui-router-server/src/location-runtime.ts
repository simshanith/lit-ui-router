/**
 * `installServerLocation` for a `ui-router-runtime` router: the call
 * {@link location!installServerLocation | `ui-router-server/location`} takes,
 * on the runtime's own url rules and memory location, with no
 * `@uirouter/core` in the bundle.
 *
 * It imports `ui-router-runtime`, an optional peer: without it installed,
 * importing this entry fails with Node's `ERR_MODULE_NOT_FOUND`.
 *
 * Experimental: names and shape may change.
 *
 * @module location/runtime
 */

import type { UIRouter } from 'ui-router-runtime';
import type { RouterWith } from 'ui-router-runtime/installed';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import type { ServerLocationOptions } from './location-options.ts';
import { assertRespellable } from './trailing-slash.ts';
import { assertUncompiled } from './url-config-guards.ts';
import { applyUrlConfig } from './url-config.ts';
import type { RouterUrlConfig } from './url-config.ts';

export type {
  ServerLocationOptions,
  ServerLocationPluginOptions,
} from './location-options.ts';

const where = 'installServerLocation';

const isString = (value: unknown): value is string => typeof value === 'string';

// An object may not convert to a string.
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a JS caller can pass any value
const shown = (value: unknown): string =>
  Object(value) === value ? 'an object' : String(value);

// What a JS caller can pass against the types.
const assertValues = ({
  url,
  urlConfig,
  urlPattern,
}: ServerLocationOptions): void => {
  const { defaultSquashPolicy: squash = false, trailingSlash = {} } =
    urlConfig ?? {};

  if (url != null && !isString(url))
    throw new Error(
      `${where}: url takes a string, such as pathname + search, not ${shown(url)}`,
    );

  if (squash !== true && squash !== false && !isString(squash))
    throw new Error(
      `${where}: defaultSquashPolicy takes a boolean or a string, not ${shown(squash)}`,
    );

  // Any other falsy value is no policy, as on core.
  if (
    trailingSlash === null ||
    (trailingSlash && Object(trailingSlash) !== trailingSlash)
  )
    throw new Error(
      `${where}: trailingSlash takes an object, such as { pages: 'always' }, not ${shown(trailingSlash)}`,
    );

  // urlPatternMatcherCompiler's type has no plugin.
  if (urlPattern && !('plugin' in Object(urlPattern)))
    throw new Error(
      `${where}: urlPattern needs urlPatternCompiler; urlPatternMatcherCompiler carries no client plugin`,
    );
};

// One error for every plugin the options need, so the fix takes one try.
const assertPlugins = (
  router: UIRouter,
  { urlConfig, urlPattern }: ServerLocationOptions,
): void => {
  const forPattern = urlPattern ? ['urlPattern'] : [];

  const forViews =
    urlConfig?.trailingSlash === undefined
      ? forPattern
      : [...forPattern, 'trailingSlash'];

  const missing: string[] = [];

  const need = (plugin: string, entry: string, users: string[]): void => {
    missing.push(
      `\n  router.plugin(${plugin}); // from 'ui-router-runtime/${entry}', for ${users.join(' and ')}`,
    );
  };

  if (forViews.length > 0 && !('decorator' in router.stateRegistry))
    need('viewsPlugin', 'views', forViews);

  if (urlPattern && !('paramFactory' in (router.urlMatcherFactory ?? {})))
    need('customUrlMatchersPlugin', 'custom-url-matchers', forPattern);

  if (missing.length > 0)
    throw new Error(
      `${where}: the router lacks plugins these options need. Install them first:${missing.join('')}`,
    );
};

// What applyUrlConfig would throw for, which asks only once the url rules are in.
const assertUrlConfig = (router: UIRouter, config: RouterUrlConfig): void => {
  assertUncompiled(where, router);

  const { strict = router.urlMatcherFactory?.strictMode(), trailingSlash } =
    config;

  assertRespellable(where, { strict, trailingSlash });
};

// Every check runs before the first install, so a throw leaves the router unchanged.
const assertInstallable = (
  router: UIRouter,
  options: ServerLocationOptions,
): void => {
  // Every core router has urlRouter; no runtime one does, with ./compat or without.
  if ('urlRouter' in router)
    throw new Error(
      `${where}: this is a @uirouter/core router; import installServerLocation from ui-router-server/location for it`,
    );

  const { urlConfig } = options;

  assertValues(options);
  assertPlugins(router, options);

  if (urlConfig) assertUrlConfig(router, urlConfig);
};

/**
 * Installs the runtime's `urlRulesPlugin` and `memoryLocationPlugin` on
 * `router`, points it at the requested url, and returns the same router,
 * typed with both installed: `router.urlService.rules` needs no `!`. Url rules
 * the router already has are kept.
 *
 * It installs nothing else. A state's `resolve` needs `resolvesPlugin`, a
 * `trailingSlash` policy needs `viewsPlugin`, and `urlPattern` needs
 * `viewsPlugin` and `customUrlMatchersPlugin`. `UIRouterLit` from
 * `lit-ui-router/runtime` has `viewsPlugin` already.
 *
 * As on core, the url is set before any transition runs: `urlService.sync()`,
 * or `start()` on a `UIRouterLit`, heads for the state the request asked for.
 *
 * @typeParam R - the router type
 * @param router - a freshly constructed router, with no location plugin yet
 * @param options - the request's url, the mount's shape, the url shape, the url config, and the urlPattern plugin
 * @returns `router`, for chaining
 * @throws before installing anything, so the router is left unchanged:
 * - if the router lacks a plugin `urlConfig.trailingSlash` or `urlPattern` needs; the one error lists each with its `router.plugin()` line
 * - if `urlConfig` is given and a state with a url, or a `when()` url rule, is already registered
 * - if `urlConfig` has a `trailingSlash` that respells a kind of state without `strict: false`, or an invalid `defaultSquashPolicy`
 * - if `urlPattern` carries no plugin, as {@link url-pattern/server!urlPatternMatcherCompiler | `urlPatternMatcherCompiler`} doesn't
 * - if `url` isn't a string, as a `URL` isn't
 * - if `router` is a `@uirouter/core` router
 *
 * @example
 * ```ts
 * import { UIRouter, type StateDeclaration } from 'ui-router-runtime';
 * import { installServerLocation } from 'ui-router-server/location/runtime';
 *
 * declare const request: Request;
 * declare const states: StateDeclaration[];
 *
 * const { pathname, search } = new URL(request.url);
 * const router = installServerLocation(new UIRouter(), {
 *   url: pathname + search,
 *   urlConfig: { strict: false },
 * });
 * states.forEach((state) => router.stateRegistry.register({ ...state }));
 * const settled = new Promise<void>((resolve) => {
 *   router.transitionService.onSuccess({}, () => resolve());
 * });
 * router.urlService.sync();
 * await settled;
 * ```
 *
 * @example
 * States with {@link url-pattern!urlPattern | urlPattern} urls, and a
 * trailing-slash policy, on a router with the plugins they need:
 * ```ts
 * import { UIRouter } from 'ui-router-runtime';
 * import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
 * import { withPlugins } from 'ui-router-runtime/installed';
 * import { viewsPlugin } from 'ui-router-runtime/views';
 * import { installServerLocation } from 'ui-router-server/location/runtime';
 * import { urlPattern } from 'ui-router-server/url-pattern';
 * import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';
 *
 * const router = installServerLocation(
 *   withPlugins(new UIRouter(), viewsPlugin, customUrlMatchersPlugin),
 *   {
 *     url: '/releases/lit-ui-router',
 *     urlConfig: { strict: false, trailingSlash: { pages: 'always' } },
 *     urlPattern: { plugin: urlPatternPlugin },
 *   },
 * );
 * router.stateRegistry.register({
 *   name: 'release',
 *   url: urlPattern('/releases/:pkg'),
 * });
 * router.stateService.href('release', { pkg: 'lit-ui-router' }); // '/releases/lit-ui-router/'
 * ```
 */
export function installServerLocation<R extends UIRouter>(
  router: R,
  options: ServerLocationOptions = {},
): RouterWith<typeof urlRulesPlugin | typeof memoryLocationPlugin, R> {
  const { baseHref, html5Mode = true, url, urlConfig, urlPattern } = options;

  assertInstallable(router, options);

  // Before the url config, whose url decorator then wraps the plugin's matchers too.
  if (urlPattern) router.plugin(urlPattern.plugin);

  // Hands back the url rules already installed, if any.
  router.plugin(urlRulesPlugin);

  if (urlConfig) applyUrlConfig(router, urlConfig);

  const { urlService } = router.plugin(memoryLocationPlugin, {
    html5Mode,
    baseHref,
  });

  if (url !== undefined) urlService.url(url);

  const installed: UIRouter = router;

  // SAFETY: both plugins the type names are installed above.
  return installed as RouterWith<
    typeof urlRulesPlugin | typeof memoryLocationPlugin,
    R
  >;
}
