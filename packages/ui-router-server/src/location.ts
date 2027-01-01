/**
 * An in-memory location for a server-side router: the same DOM-free
 * `MemoryLocationService` core ships, paired with a config whose url shape you
 * choose, so `stateService.href()` builds `/sheet/7B` for a pushState client
 * and `#/sheet/7B` for a hash one, and a server render's links match what the
 * client writes.
 *
 * This tier imports `@uirouter/core` eagerly — it is the router's own
 * location machinery. The root entry stays core-free; only a consumer that
 * reaches for this subpath (or a `simulate` mount) loads core.
 */

import {
  locationPluginFactory,
  MemoryLocationConfig,
  MemoryLocationService,
} from '@uirouter/core';
import type { LocationPlugin, UIRouter } from '@uirouter/core';

import type {
  ServerLocationOptions,
  ServerLocationPluginOptions,
} from './location-options.ts';
import { applyUrlConfig } from './url-config.ts';
import type { UrlConfigRouter } from './url-config.ts';

/**
 * `@uirouter/core`'s `MemoryLocationConfig` with the `isHtml5` its location
 * plugin passes honored, which the shipped class ignores: it assigns
 * `html5Mode` as an own property in its constructor, so a subclass overrides
 * it by assigning too.
 */
export class ServerLocationConfig extends MemoryLocationConfig {
  /** Takes the router and `isHtml5` a location plugin passes; html5 unless told otherwise. */
  constructor(_router?: UIRouter, isHtml5?: boolean) {
    super();
    this.html5Mode = () => isHtml5 ?? true;
  }
}

// locationPluginFactory types a service's router as optional; the shipped
// MemoryLocationService requires it, and the factory always passes it.
class ServerLocationService extends MemoryLocationService {
  constructor(router?: UIRouter) {
    super(router!);
  }
}

export type {
  ServerLocationOptions,
  ServerLocationPluginOptions,
} from './location-options.ts';

/**
 * The memory location plugin a server render installs, in the url shape its
 * client uses.
 *
 * The router's own `memoryLocationPlugin` is hash-shaped and cannot be asked
 * for anything else — its `html5Mode()` is `false` — so
 * `stateService.href('sheet', { num: '7B' })` comes back as `#/sheet/7B` on
 * the server while a pushState browser writes `/sheet/7B`, and every
 * server-rendered link differs from its hydrated self. This plugin pairs the
 * same in-memory `MemoryLocationService` with
 * {@link ServerLocationConfig | `ServerLocationConfig`}, which takes the mode
 * from {@link ServerLocationPluginOptions.html5Mode | `html5Mode`}: paths by
 * default, to match `pushStateLocationPlugin` or the Navigation API plugin,
 * and fragments under `{ html5Mode: false }`, to match `hashLocationPlugin`.
 *
 * @param uiRouter - the router the plugin is installed on
 * @param options - the url shape the client uses
 * @returns the installed location plugin
 *
 * @example
 * ```ts
 * import { UIRouter } from '@uirouter/core';
 * import { serverLocationPlugin } from 'ui-router-server/location';
 *
 * const router = new UIRouter();
 * router.plugin(serverLocationPlugin);
 * // or, for a hash client:
 * router.plugin(serverLocationPlugin, { html5Mode: false });
 * ```
 */
// A `function` declaration, not an arrow: core's `plugin()` does `new plugin(router, options)`.
export function serverLocationPlugin(
  uiRouter: UIRouter,
  options?: ServerLocationPluginOptions,
): LocationPlugin {
  return locationPluginFactory(
    'server.memoryLocation',
    options?.html5Mode ?? true,
    ServerLocationService,
    ServerLocationConfig,
  )(uiRouter);
}

/**
 * The router {@link installServerLocation} takes: the members it reads off a
 * `@uirouter/core` `UIRouter` or a `ui-router-runtime` one. On the runtime,
 * `urlRulesPlugin` supplies `urlService`.
 *
 * Experimental: names and shape may change.
 */
export interface ServerLocationRouter extends UrlConfigRouter {
  /** The url service: its matching config and rules, and the url. */
  readonly urlService?: NonNullable<UrlConfigRouter['urlService']> & {
    /** Gets, or sets and then gets, the url. */
    url(url?: string): string;
  };
  /** The location's url shape, which the location plugin sets. */
  readonly locationConfig?: object;
  /** Installs a plugin; each router types the plugin as its own. */
  plugin(plugin: never, options?: never): void;
}

/**
 * Installs {@link serverLocationPlugin | `serverLocationPlugin`} on `router`,
 * points it at the requested url, and returns the same router.
 *
 * It takes a router rather than constructing one: a server render drives
 * whatever `UIRouter` its client uses — `lit-ui-router`'s `UIRouterLit`
 * included — and constructing one here pins that choice. Build the router
 * yourself and hand it over; it comes back at the type it went in as.
 *
 * For a `ui-router-runtime` router, import
 * {@link location/runtime!installServerLocation | `installServerLocation`}
 * from `ui-router-server/location/runtime`, which loads no `@uirouter/core`.
 * This one takes a runtime router too, once it has `urlRulesPlugin`, but
 * installs core's memory location on it.
 *
 * The url is set before any transition runs, so the router's first sync
 * (`start()` on a `UIRouterLit`, `urlService.sync()` on a core router) heads
 * for the state the request asked for. Neither returns anything, and the
 * transition settles asynchronously, resolves included: await it before
 * reading the router. `transitionService.onSuccess` fires when it lands;
 * `stateService.go()` returns the transition promise where those do not.
 *
 * @typeParam T - the router type, returned unchanged
 * @param router - a freshly constructed router, with no location plugin yet
 * @param options - the request's url, the mount's shape, the url shape, the url config, and the urlPattern compiler
 * @returns `router`, for chaining
 * @throws if `urlConfig` is given and a state with a url, or a `when()` url rule, is already registered; the router is left unchanged
 * @throws if `router` is a `ui-router-runtime` router without `urlRulesPlugin`; the router is left unchanged
 * @throws if `urlPattern` carries no plugin, as {@link url-pattern/server!urlPatternMatcherCompiler | `urlPatternMatcherCompiler`} doesn't; the router is left unchanged
 *
 * @example
 * ```ts
 * import { servicesPlugin, UIRouter, type StateDeclaration } from '@uirouter/core';
 * import { installServerLocation } from 'ui-router-server/location';
 *
 * declare const request: Request;
 * declare const states: StateDeclaration[];
 *
 * const { pathname, search } = new URL(request.url);
 * const router = new UIRouter();
 * router.plugin(servicesPlugin);
 * installServerLocation(router, {
 *   url: pathname + search,
 *   urlConfig: { strict: false },
 * });
 * // core stamps each registered declaration with $$state, so register a copy per router
 * states.forEach((state) => router.stateRegistry.register({ ...state }));
 * const settled = new Promise<void>((resolve) => {
 *   router.transitionService.onSuccess({}, () => resolve());
 * });
 * router.urlService.sync();
 * await settled;
 * ```
 *
 * @example
 * States with {@link url-pattern!urlPattern | urlPattern} urls take the
 * compiler a mount takes:
 * ```ts
 * import { servicesPlugin, UIRouter } from '@uirouter/core';
 * import { installServerLocation } from 'ui-router-server/location';
 * import { urlPattern } from 'ui-router-server/url-pattern';
 * import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';
 *
 * const router = new UIRouter();
 * router.plugin(servicesPlugin);
 * installServerLocation(router, {
 *   url: '/releases/lit-ui-router',
 *   urlConfig: { strict: false, trailingSlash: { pages: 'always' } },
 *   urlPattern: urlPatternCompiler,
 * });
 * router.stateRegistry.register({
 *   name: 'release',
 *   url: urlPattern('/releases/:pkg'),
 * });
 * router.stateService.href('release', { pkg: 'lit-ui-router' }); // '/releases/lit-ui-router/'
 * ```
 */
export const installServerLocation: <T extends ServerLocationRouter>(
  router: T,
  options?: ServerLocationOptions,
) => T = <T extends ServerLocationRouter>(
  router: T,
  options: ServerLocationOptions = {},
): T => {
  // A JS caller can hand over urlPatternMatcherCompiler, whose type has no plugin.
  if (options.urlPattern && !('plugin' in options.urlPattern))
    throw new Error(
      'installServerLocation: urlPattern needs urlPatternCompiler; urlPatternMatcherCompiler carries no client plugin',
    );

  const { urlService } = router;

  if (!urlService)
    throw new Error(
      'installServerLocation needs the url service; for a ui-router-runtime router import installServerLocation from ui-router-server/location/runtime, which installs it',
    );

  // With no config, applyUrlConfig only runs its ordering guard: first, so a throw leaves the router unchanged.
  if (options.urlConfig) applyUrlConfig(router);

  // Before the url config, whose url decorator then wraps the plugin's matchers too.
  if (options.urlPattern) {
    // SAFETY: urlPatternPlugin installs on either router; each types a plugin's router as its own.
    router.plugin(options.urlPattern.plugin as never);
  }

  if (options.urlConfig) applyUrlConfig(router, options.urlConfig);

  const location: ServerLocationPluginOptions = {
    html5Mode: options.html5Mode,
  };

  // SAFETY: serverLocationPlugin only sets the location members, which both routers read; each types a plugin's router and options as its own.
  router.plugin(serverLocationPlugin as never, location as never);

  // `urlService.config.baseHref()` only reads; the memory config holds the value
  if (options.baseHref !== undefined)
    // SAFETY: serverLocationPlugin, installed above, sets a ServerLocationConfig.
    (router.locationConfig as MemoryLocationConfig)._baseHref =
      options.baseHref;

  if (options.url !== undefined) urlService.url(options.url);

  return router;
};
