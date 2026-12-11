/**
 * Core's `UrlService` and `UrlConfig` for the modular runtime (#2636): the
 * url facade over the router's location services, and url sync. A location
 * plugin or the url rules plugin installs it; a headless router has none.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters -- a rule's handler result is core's untyped (`any`) value */

import type { UIRouter, UIRouterPlugin } from './router.ts';
import type { StateParamType } from './params.ts';
import { isString } from './params.ts';
import type { StateObject } from './state-tree.ts';
import { TargetState } from './target-state.ts';
import type { RawParams } from './target-state.ts';
import type { Transition } from './transition.ts';
import { compileStateUrl, UrlMatcherFactory } from './url-matcher-factory.ts';
import type { ParamTypeDefinition, UrlMatcher } from './url-matcher-factory.ts';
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

const noLocation = () => new Error('No location plugin is installed');

// Core's appendBasePath: an html5 url goes under the base's directory, a hash one under the base only when absolute.
const appendBasePath = (
  url: string,
  isHtml5: boolean,
  absolute: boolean,
  baseHref: string,
) => {
  if (baseHref === '/') return url;

  if (isHtml5) return baseHref.replace(/\/[^/]*$/, '') + url;

  return absolute ? baseHref.slice(1) + url : url;
};

/** The url settings: core's `UrlConfig`, over the location config and the matcher factory. */
export class UrlConfig {
  readonly #router: UIRouter;

  constructor(router: UIRouter) {
    this.#router = router;
  }

  #location(): LocationConfig {
    const config = this.#router.locationConfig;

    if (!config) throw noLocation();

    return config;
  }

  baseHref(): string {
    return this.#location().baseHref();
  }

  hashPrefix(newPrefix?: string): string {
    return this.#location().hashPrefix(newPrefix);
  }

  host(): string {
    return this.#location().host();
  }

  html5Mode(): boolean {
    return this.#location().html5Mode();
  }

  port(): number {
    return this.#location().port();
  }

  protocol(): string {
    return this.#location().protocol();
  }

  caseInsensitive(value?: boolean): boolean {
    return this.#router.urlMatcherFactory!.caseInsensitive(value);
  }

  strictMode(value?: boolean): boolean {
    return this.#router.urlMatcherFactory!.strictMode(value);
  }

  defaultSquashPolicy(value?: boolean | string): boolean | string {
    return this.#router.urlMatcherFactory!.defaultSquashPolicy(value);
  }

  /** The registered param type by name. */
  type(name: string): StateParamType | undefined;
  /** Registers a param type; register it before the states that use it. */
  type(name: string, definition: ParamTypeDefinition): this;
  type(
    name: string,
    definition?: ParamTypeDefinition,
  ): StateParamType | undefined | this {
    const factory = this.#router.urlMatcherFactory!;

    if (definition === undefined) return factory.type(name);

    factory.type(name, definition);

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
  readonly #router: UIRouter;
  // The url as of the last successful transition: core's UrlRouter.location.
  #location: string | undefined;

  constructor(router: UIRouter) {
    this.#router = router;
    this.config = new UrlConfig(router);
    this.url = this.url.bind(this);
    this.path = this.path.bind(this);
    this.search = this.search.bind(this);
    this.hash = this.hash.bind(this);
    this.onChange = this.onChange.bind(this);
  }

  #services(): LocationServices {
    const services = this.#router.locationService;

    if (!services) throw noLocation();

    return services;
  }

  /** Gets, or sets and then gets, the url. */
  url(newUrl?: string, replace?: boolean, state?: unknown): string {
    return this.#services().url(newUrl, replace, state);
  }

  /** The location's path. */
  path(): string {
    return this.#services().path();
  }

  /** The location's search values. */
  search(): RawParams {
    return this.#services().search();
  }

  /** The location's hash. */
  hash(): string {
    return this.#services().hash();
  }

  /** Listens for location changes; returns the deregister function. */
  onChange(callback: (event: UrlChangeEvent) => void): () => void {
    return this.#services().onChange(callback);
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
    return this.rules?._match({ path: '', search: {}, hash: '', ...url });
  }

  /** Applies the best rule for the current url: a url to replace it with, or a state to go to. */
  sync(event?: UrlChangeEvent): void {
    if (event?.defaultPrevented) return;

    const { stateService } = this.#router;
    const url = this.parts();
    const best = this.match(url);
    const result = best?.rule.handler(best.match, url, this.#router);

    if (isString(result)) this.url(result, true);
    else if (TargetState.isDef(result))
      void stateService.go(result.state, result.params, result.options);
    else if (result instanceof TargetState)
      void stateService.go(result.state()!, result.params(), result.options());
  }

  /** @internal Core's `UrlRouter.update`: reads the url, or puts the last read one back. */
  _update(read?: boolean): void {
    const services = this.#router.locationService;

    if (!services) return;

    if (read) {
      this.#location = services.url();

      return;
    }

    if (services.url() === this.#location) return;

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

    url = appendBasePath(url, isHtml5, absolute, config.baseHref());

    if (!absolute || !url) return url;

    const slash = isHtml5 ? '' : '/';
    const cfgPort = config.port();
    const port = cfgPort === 80 || cfgPort === 443 ? '' : `:${cfgPort}`;

    return `${config.protocol()}://${config.host()}${port}${slash}${url}`;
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

  const urlService = new UrlService(router);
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
