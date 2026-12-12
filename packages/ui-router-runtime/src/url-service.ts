/**
 * Core's `UrlService` and `UrlConfig` for the modular runtime (#2636): the
 * url facade over the router's location services, and url sync. A location
 * plugin or the url rules plugin installs it; a headless router has none.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- a rule's handler result and forwarded location methods use core's untyped (`any`) values */

import type { UIRouter, UIRouterPlugin } from './router.ts';
import type { StateParamType } from './params.ts';
import type { StateObject } from './state-tree.ts';
import type { RawParams } from './target-state.ts';
import type { Transition } from './transition.ts';
import { compileStateUrl, UrlMatcherFactory } from './url-matcher-factory.ts';
import type { ParamTypeDefinition, UrlMatcher } from './url-matcher-factory.ts';
import type { MatchResult, UrlParts, UrlRules } from './rules.ts';

/** A url change a location reports: core's `LocationServices` event. */
export interface UrlChangeEvent {
  /** The new url, when set by the location service. */
  url?: string;
  /** Whether a listener cancelled the change; `sync()` skips a prevented event. */
  defaultPrevented?: boolean;
}

/** The location a plugin provides: core's `LocationServices`. */
export interface LocationServices {
  /** Gets, or sets and then gets, the url. */
  url(newUrl?: string, replace?: boolean, state?: unknown): string;
  /** The location's path, without base href, query or hash. */
  path(): string;
  /** The location's decoded query parameters. */
  search(): RawParams;
  /** The location's hash fragment, without `#`. */
  hash(): string;
  /** Listens for location changes; returns the deregister function. */
  onChange(callback: (event: UrlChangeEvent) => void): () => void;
  /**
   * Optional hook invoked when a rejected or ignored transition rolls the
   * location back to `url`. Return `true` when the location service handled
   * the rollback itself to skip the default `url(url, true)` replace write.
   */
  rollback?(url: string, transition: Transition): boolean | void;
  /** Releases listeners and resources held by the location service. */
  dispose(router?: UIRouter): void;
}

/** A location's url shape: core's `LocationConfig`. */
export interface LocationConfig {
  /** The port number (defaulting to 80 for http and 443 for https). */
  port(): number;
  /** The protocol without trailing `:`. */
  protocol(): string;
  /** The hostname without port. */
  host(): string;
  /** The document base href path. */
  baseHref(): string;
  /** Whether urls use html5 paths rather than hash fragments. */
  html5Mode(): boolean;
  /** Gets or sets the hash prefix for hash-mode urls. */
  hashPrefix(newPrefix?: string): string;
  /** Releases resources held by the location config. */
  dispose(router?: UIRouter): void;
}

const requireLocation =
  <K extends 'locationConfig' | 'locationService'>(router: UIRouter, key: K) =>
  () => {
    const value = router[key];

    if (!value) throw new Error('No location plugin is installed');

    return value;
  };

const delegate = (
  // oxlint-disable-next-line anti-slop/no-object-parameters -- generic method forwarding helper
  target: object,
  get: () => object,
  keys: readonly string[],
) => {
  // SAFETY: every key in `keys` is a declared method on both `target` and the object `get()` returns.
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- dynamic property assignment for method forwarding
  const dest = target as Record<string, unknown>;

  for (const key of keys)
    dest[key] = (...args: unknown[]) => {
      // SAFETY: `get()` returns the target object whose methods `keys` lists.
      // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- dynamic method dispatch on forwarded target
      const receiver = get() as Record<string, (...a: unknown[]) => unknown>;

      return receiver[key](...args);
    };
};

/** The url settings: core's `UrlConfig`, over the location config and the matcher factory. */
export class UrlConfig {
  readonly #factory: UrlMatcherFactory;
  declare baseHref: () => string;
  declare hashPrefix: (newPrefix?: string) => string;
  declare host: () => string;
  declare html5Mode: () => boolean;
  declare port: () => number;
  declare protocol: () => string;
  declare caseInsensitive: (value?: boolean) => boolean;
  declare strictMode: (value?: boolean) => boolean;
  declare defaultSquashPolicy: (value?: boolean | string) => boolean | string;

  constructor(router: UIRouter, factory: UrlMatcherFactory) {
    this.#factory = factory;
    delegate(this, requireLocation(router, 'locationConfig'), [
      'baseHref',
      'hashPrefix',
      'host',
      'html5Mode',
      'port',
      'protocol',
    ]);
    delegate(this, () => factory, [
      'caseInsensitive',
      'strictMode',
      'defaultSquashPolicy',
    ]);
  }

  /** The registered param type by name. */
  type(name: string): StateParamType | undefined;
  /** Registers a param type; register it before the states that use it. */
  type(name: string, definition: ParamTypeDefinition): this;
  type(
    name: string,
    definition?: ParamTypeDefinition,
  ): StateParamType | undefined | this {
    if (definition === undefined) return this.#factory.type(name);

    this.#factory.type(name, definition);

    return this;
  }
}

/** The router's url facade: core's `UrlService`, plus the `UrlRouter` parts sync needs. */
export class UrlService {
  /** The url config: types, strict mode and case sensitivity. */
  readonly config: UrlConfig;
  /** Set by the url rules plugin. */
  rules?: UrlRules;
  /** @internal Set by a location plugin: core's updateUrl hook body. */
  _updateUrl?: (transition: Transition) => void;
  /** Set by `deferIntercept()`; an adapter reads it before it listens. */
  interceptDeferred = false;
  /** Gets, or sets and then gets, the url. */
  declare url: (newUrl?: string, replace?: boolean, state?: unknown) => string;
  /** The location's path. */
  declare path: () => string;
  /** The location's search values. */
  declare search: () => RawParams;
  /** The location's hash. */
  declare hash: () => string;
  /** Listens for location changes; returns the deregister function. */
  declare onChange: (callback: (event: UrlChangeEvent) => void) => () => void;
  readonly #router: UIRouter;
  // The url as of the last successful transition: core's UrlRouter.location.
  #location: string | undefined;

  constructor(router: UIRouter, factory: UrlMatcherFactory) {
    this.#router = router;
    this.config = new UrlConfig(router, factory);
    delegate(this, requireLocation(router, 'locationService'), [
      'url',
      'path',
      'search',
      'hash',
      'onChange',
    ]);
  }

  /** The url's path, search values and hash. */
  parts(): UrlParts {
    return { path: this.path(), search: this.search(), hash: this.hash() };
  }

  /** Flags that the app starts listening itself; `listen()` is Milestone 2. */
  deferIntercept(defer = true): void {
    this.interceptDeferred = defer;
  }

  /** The best rule for the url, as core picks it; undefined without the url rules plugin. */
  match(url: Partial<UrlParts>): MatchResult | undefined {
    return this.rules?._match(url);
  }

  /** Applies the best rule for the current url: a url to replace it with, or a state to go to. */
  sync(event?: UrlChangeEvent): void {
    this.rules?._sync(event);
  }

  /** @internal Core's `UrlRouter.update`: reads the url, or puts the last read one back. */
  _update(read?: boolean, transition?: Transition): void {
    const services = this.#router.locationService;

    if (!services) return;

    if (read) {
      this.#location = services.url();

      return;
    }

    if (this.#location === undefined || services.url() === this.#location)
      return;

    if (transition && services.rollback?.(this.#location, transition) === true)
      return;

    services.url(this.#location, true);
  }

  /** @internal Core's `UrlRouter.push`: sets the url to the matcher's for the params. */
  _push(
    matcher: UrlMatcher,
    params: RawParams,
    { replace }: { replace: boolean },
  ): void {
    // A url that fails to format leaves the location as it is.
    this.url(matcher.format(params) ?? undefined, replace);
  }

  /** @internal Core's `UrlRouter.href`: the matcher's url, shaped by the location config. */
  _href(
    matcher: UrlMatcher,
    params: RawParams,
    { absolute }: { absolute: boolean },
  ): string | null {
    let url = matcher.format(params);

    if (url === null) return null;

    const { config } = this;
    const isHtml5 = config.html5Mode();

    if (!isHtml5) url = `#${config.hashPrefix()}${url}`;

    const baseHref = config.baseHref();

    // Core's appendBasePath: html5 goes under the base's directory, hash under the base only when absolute.
    if (baseHref !== '/')
      url = isHtml5
        ? baseHref.replace(/\/[^/]*$/, '') + url
        : absolute
          ? baseHref.slice(1) + url
          : url;

    if (!absolute || !url) return url;

    const cfgPort = config.port();
    const port = cfgPort === 80 || cfgPort === 443 ? '' : `:${cfgPort}`;

    return `${config.protocol()}://${config.host()}${port}${isHtml5 ? '' : '/'}${url}`;
  }

  /** @internal Disposed with the url rules, before any other plugin. */
  readonly _disposeRank = 1;

  /** Disposes the url rules. */
  dispose(): void {
    this.rules?.dispose();
  }
}

/**
 * Installs url compilation and the router's url service on first use,
 * compiling any states already registered in root-to-leaf order.
 */
export const installUrlService = (router: UIRouter): UrlService => {
  if (router.urlService) return router.urlService;

  const factory = new UrlMatcherFactory();

  const compile = (state: StateObject) => {
    compileStateUrl(state, factory);
  };

  // Depth order guarantees each parent's urlPattern and url exist before its children, even for integer-like names.
  const states = router.stateRegistry
    ._states()
    .sort((a, b) => a.path.length - b.path.length);

  const prior = states.map(
    (state) => [state, state.params, state.urlPattern, state.url] as const,
  );

  try {
    for (const state of states) compile(state);
  } catch (error) {
    for (const [state, params, urlPattern, url] of prior) {
      state.params = params;
      state.urlPattern = urlPattern;
      state.url = url;
    }

    throw error;
  }

  router.urlMatcherFactory = factory;
  router._compileState = compile;

  const urlService = new UrlService(router, factory);
  router.urlService = urlService;
  router.disposable(urlService);

  return urlService;
};

// Core's updateUrl hook: a successful transition writes its state's url, then reads the url back.
const updateUrl = (transition: Transition): void => {
  const options = transition.options();
  const { stateService, urlService } = transition.router;
  const navigable = stateService.$current.navigable;

  // A navigable state registered through the router has a compiled url.
  if (options.source !== 'url' && options.location && navigable)
    urlService!._push(navigable.url!, stateService.params, {
      replace: options.location === 'replace',
    });

  urlService!._update(true);
};

/** What a location plugin returns: core's `LocationPlugin`. */
export interface LocationPlugin extends UIRouterPlugin {
  /** Reads and writes the location. */
  service: LocationServices;
  /** The location's base href and html5 mode. */
  configuration: LocationConfig;
}

/**
 * Installs a location on the router: its services and config, the url
 * service, and core's url-updating hook. Core's `locationPluginFactory`.
 */
export const installLocation = (
  router: UIRouter,
  name: string,
  service: LocationServices,
  configuration: LocationConfig,
): LocationPlugin => {
  // As core's built-in hook, the slot stays filled once a location installs, past its dispose.
  installUrlService(router)._updateUrl = updateUrl;
  router.locationService = service;
  router.locationConfig = configuration;

  return {
    name,
    service,
    configuration,
    dispose(owner: UIRouter) {
      owner.dispose(service);
      owner.dispose(configuration);
    },
  };
};
