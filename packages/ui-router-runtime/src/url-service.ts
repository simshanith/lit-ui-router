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
import type { RawParams } from './target-state.ts';
import type { Transition } from './transition.ts';
import type {
  ParamTypeDefinition,
  UrlMatcher,
  UrlMatcherFactory,
} from './url-matcher-factory.ts';
import type { MatchResult, UrlParts, UrlRules } from './rules.ts';

/** A url change a location reports: core's `LocationServices` event. */
export interface UrlChangeEvent {
  url?: string;
  defaultPrevented?: boolean;
}

/** The location a plugin provides: core's `LocationServices`. */
export interface LocationServices {
  /** Gets, or sets and then gets, the url. */
  url(newUrl?: string, replace?: boolean, state?: unknown): string;
  path(): string;
  search(): RawParams;
  hash(): string;
  onChange(callback: (event: UrlChangeEvent) => void): () => void;
  dispose(router?: UIRouter): void;
}

/** A location's url shape: core's `LocationConfig`. */
export interface LocationConfig {
  port(): number;
  protocol(): string;
  host(): string;
  baseHref(): string;
  html5Mode(): boolean;
  hashPrefix(newPrefix?: string): string;
  dispose(router?: UIRouter): void;
}

const DEV = import.meta.env?.DEV !== false;

const requireService =
  <K extends 'locationConfig' | 'locationService' | 'urlMatcherFactory'>(
    router: UIRouter,
    key: K,
  ) =>
  () => {
    const value = router[key];

    if (!value)
      throw new Error(
        key === 'urlMatcherFactory'
          ? DEV
            ? 'No url rules plugin is installed'
            : 'UIR25'
          : DEV
            ? 'No location plugin is installed'
            : 'UIR24',
      );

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
  readonly #factory: () => UrlMatcherFactory;
  declare baseHref: () => string;
  declare hashPrefix: (newPrefix?: string) => string;
  declare host: () => string;
  declare html5Mode: () => boolean;
  declare port: () => number;
  declare protocol: () => string;
  declare caseInsensitive: (value?: boolean) => boolean;
  declare strictMode: (value?: boolean) => boolean;
  declare defaultSquashPolicy: (value?: boolean | string) => boolean | string;

  constructor(router: UIRouter) {
    this.#factory = requireService(router, 'urlMatcherFactory');
    delegate(this, requireService(router, 'locationConfig'), [
      'baseHref',
      'hashPrefix',
      'host',
      'html5Mode',
      'port',
      'protocol',
    ]);
    delegate(this, this.#factory, [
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
    const factory = this.#factory();

    if (definition === undefined) return factory.type(name);

    factory.type(name, definition);

    return this;
  }
}

/** The router's url facade: core's `UrlService`, plus the `UrlRouter` parts sync needs. */
export class UrlService {
  /** The url config: location shape, and (with url rules) param types and matching modes. */
  readonly config: UrlConfig;
  /** Set by the url rules plugin. */
  rules?: UrlRules;
  /** @internal Set by the url rules plugin: core's updateUrl hook body. */
  _updateUrl?: (transition: Transition) => void;
  /** @internal Set by the url rules plugin: reads the url, or puts the last read one back. */
  _update?: (read?: boolean) => void;
  /** @internal Set by the url rules plugin: sets the url to the matcher's for the params. */
  _push?: (
    matcher: UrlMatcher,
    params: RawParams,
    options: { replace: boolean },
  ) => void;
  /** @internal Set by the url rules plugin: the matcher's url, shaped by the location config. */
  _href?: (
    matcher: UrlMatcher,
    params: RawParams,
    options: { absolute: boolean },
  ) => string | null;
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

  constructor(router: UIRouter) {
    this.config = new UrlConfig(router);
    delegate(this, requireService(router, 'locationService'), [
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

  /** @internal Disposed with the url rules, before any other plugin. */
  readonly _disposeRank = 1;

  /** Disposes the url rules. */
  dispose(): void {
    this.rules?.dispose();
  }
}

/** Installs the router's url service facade on first use. */
export const installUrlService = (router: UIRouter): UrlService => {
  if (router.urlService) return router.urlService;

  const urlService = new UrlService(router);
  router.urlService = urlService;
  router.disposable(urlService);

  return urlService;
};

/** What a location plugin returns: core's `LocationPlugin`. */
export interface LocationPlugin extends UIRouterPlugin {
  /** Reads and writes the location. */
  service: LocationServices;
  /** The location's base href and html5 mode. */
  configuration: LocationConfig;
}

/**
 * Installs a location on the router: its services and config, and the url
 * service facade. Core's `locationPluginFactory`.
 */
export const installLocation = (
  router: UIRouter,
  name: string,
  service: LocationServices,
  configuration: LocationConfig,
): LocationPlugin => {
  router.locationService = service;
  router.locationConfig = configuration;
  installUrlService(router);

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
