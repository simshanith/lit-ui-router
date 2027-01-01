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
import { assertDecorator, assertUncompiled } from './url-config-guards.ts';
import { applyUrlConfig } from './url-config.ts';

export type {
  ServerLocationOptions,
  ServerLocationPluginOptions,
} from './location-options.ts';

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
 * @throws if `urlConfig` is given and a state with a url, or a `when()` url rule, is already registered; the router is left unchanged
 * @throws if `urlConfig` has a `trailingSlash`, or `urlPattern` is given, and the router lacks a plugin it needs; the router is left unchanged
 * @throws if `urlPattern` carries no plugin, as {@link url-pattern/server!urlPatternMatcherCompiler | `urlPatternMatcherCompiler`} doesn't; the router is left unchanged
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

  // A JS caller can hand over urlPatternMatcherCompiler, whose type has no plugin.
  if (urlPattern && !('plugin' in urlPattern))
    throw new Error(
      'installServerLocation: urlPattern needs urlPatternCompiler; urlPatternMatcherCompiler carries no client plugin',
    );

  // urlPatternPlugin itself asks only when a state registers.
  if (urlPattern && !('paramFactory' in (router.urlMatcherFactory ?? {})))
    throw new Error(
      'installServerLocation: urlPattern needs customUrlMatchersPlugin; install it from ui-router-runtime/custom-url-matchers first',
    );

  // applyUrlConfig asks both again, but only once the url rules are in: here, a throw leaves the router unchanged.
  if (urlConfig) {
    assertUncompiled(router);
    assertDecorator(router, urlConfig);
  }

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
