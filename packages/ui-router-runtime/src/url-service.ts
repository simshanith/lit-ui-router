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
  /** The url the location service set. */
  url?: string;
  /** Whether a listener cancelled the change; `sync()` skips a prevented event. */
  defaultPrevented?: boolean;
}

/** The location a plugin provides: core's `LocationServices`. */
export interface LocationServices {
  /** Gets, or sets and then gets, the url. */
  url(newUrl?: string, replace?: boolean, state?: unknown): string;
  /** The url's path, without the base href, query or hash. */
  path(): string;
  /** The url's query parameters, values left encoded. */
  search(): RawParams;
  /** The url's hash, without `#`. */
  hash(): string;
  /** Listens for url changes; returns the deregister function. */
  onChange(callback: (event: UrlChangeEvent) => void): () => void;
  /**
   * Puts the url back after a rejected transition, in place of core's
   * `url(url, true)` replace. Return `true` when the service handled it;
   * anything else falls back to the replace.
   *
   * - The url rules call it only for the latest transition rejected as
   *   IGNORED or ABORTED, with `url`, the url of the last successful
   *   transition, even when the url already equals it: a rollback in flight
   *   may still be about to change it. The service decides which of those it
   *   rolls back, by `transition.error()` and the transition's source.
   * - Only the runtime's own location services are asked, by brand: the
   *   browser location plugins and the memory-history one install the call,
   *   and it reaches instances of their location classes and subclasses,
   *   however they are installed. Any other service, even one handed to a
   *   plugin, keeps core's replace, as the memory location does.
   * - A rollback may be asynchronous, such as a history traversal. Until it
   *   lands, the url stays the rejected one.
   * - The service swallows the url change its own rollback causes: the router
   *   already holds the state it rolls back to, so it must not sync again.
   *
   * The push-state service implements none, so it keeps core's replace: a
   * rejected Back turns history `[A, B]` into `[B, B]`.
   */
  rollback?(url: string, transition: Transition): boolean | void;
  /** Lets go of the listeners and anything else the service holds. */
  dispose(router?: UIRouter): void;
}

/** A location's url shape: core's `LocationConfig`. */
export interface LocationConfig {
  /** The port number, defaulting to 80 for http and 443 for https. */
  port(): number;
  /** The protocol, without the trailing `:`. */
  protocol(): string;
  /** The hostname, without the port. */
  host(): string;
  /** The base href path. */
  baseHref(): string;
  /** Whether urls are html5 paths rather than hash fragments. */
  html5Mode(): boolean;
  /** Gets, or sets and then gets, the hash prefix for hash-mode urls. */
  hashPrefix(newPrefix?: string): string;
  /** Lets go of anything the config holds. */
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
    definitionFn?: unknown,
  ): StateParamType | undefined | this {
    // @ts-expect-error -- the factory's overloads leave out the definition function, which it throws for
    const type = this.#factory().type(name, definition, definitionFn);

    return definition === undefined ? type : this;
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
  /**
   * @internal Set by the url rules plugin: `true` reads the url; otherwise it
   * puts the last read one back after the rejected transition, offering it to
   * `_rollback` first.
   */
  _update?: (read?: true | Transition) => void;
  /**
   * @internal Set by a browser location plugin: offers the rejected
   * transition to the location's `rollback`; `true` when it handled it.
   */
  _rollback?: (last: string, transition: Transition) => boolean;
  /**
   * @internal Set by a browser location plugin: whether the location's
   * rollback is in flight, so the url rules skip reading the rejected url.
   */
  _rollingBack?: () => boolean;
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
  /** Set by `deferIntercept()`; `listen()` ignores it, as core's does. */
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

  /** Flags that the app starts listening itself; {@link listen} ignores the flag, as core's does. */
  deferIntercept(defer = true): void {
    this.interceptDeferred = defer;
  }

  /**
   * The best rule for the url, as core picks it: null when no rule matches,
   * undefined when there are none, as without the url rules plugin.
   */
  match(url: Partial<UrlParts>): MatchResult | null | undefined {
    return this.rules?._match(url);
  }

  /** Applies the best rule for the current url: a url to replace it with, or a state to go to. */
  sync(event?: UrlChangeEvent): void {
    this.rules?._sync(event);
  }

  #stopListening?: () => void;

  /**
   * Starts syncing each url change, as core's `listen()`: returns the stop
   * function, the same one until `listen(false)` calls and clears it.
   */
  listen(enabled?: true): () => void;
  /** Stops syncing url changes. */
  listen(enabled: false): undefined;
  listen(enabled?: boolean): (() => void) | undefined;
  listen(enabled?: boolean): (() => void) | undefined {
    if (enabled === false) {
      this.#stopListening?.();
      this.#stopListening = undefined;

      return undefined;
    }

    return (this.#stopListening ??= this.onChange((event) => this.sync(event)));
  }

  /** @internal Disposed with the url rules, before any other plugin. */
  readonly _disposeRank = 1;

  /** Stops listening, and disposes the url rules. */
  dispose(): void {
    this.listen(false);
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

/** What the runtime's own location plugins return: a {@link LocationPlugin}, with the url service it installed. */
export interface InstalledLocation extends LocationPlugin {
  /** The router's url service. */
  urlService: UrlService;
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
): InstalledLocation => {
  router.locationService = service;
  router.locationConfig = configuration;

  return {
    name,
    service,
    configuration,
    urlService: installUrlService(router),
    dispose(owner: UIRouter) {
      owner.dispose(service);
      owner.dispose(configuration);
    },
  };
};
