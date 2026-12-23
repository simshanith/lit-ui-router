/**
 * What the browser location plugins share (#2636): core's
 * `BrowserLocationConfig`, the `<base href>` helpers, structural types for the
 * DOM members they touch (so the runtime compiles without the DOM lib), and
 * the install that adds rollback dispatch.
 *
 * @internal
 * @module
 */

import type { UIRouter } from './router.ts';
import type { RawParams } from './target-state.ts';
import { installLocation } from './url-service.ts';
import type {
  LocationConfig,
  InstalledLocation,
  LocationServices,
  UrlChangeEvent,
} from './url-service.ts';

/** The `window.location` members browser location plugins read. */
export interface BrowserLocation {
  /** The location's pathname, including any base path. */
  readonly pathname: string;
  /** The location's query string, including leading `?` when non-empty. */
  readonly search: string;
  /** The location's fragment, including leading `#` when non-empty. */
  readonly hash: string;
  /** The location's protocol, including trailing `:`. */
  readonly protocol: string;
  /** The location's hostname without port. */
  readonly hostname: string;
  /** The location's port string, or `''` for the protocol default. */
  readonly port: string;
}

/** The `window.history` members the push-state location writes through. */
export interface BrowserHistory {
  /** Pushes a new entry onto the session history stack. */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- opaque History API state value
  pushState(data: unknown, unused: string, url?: string): void;
  /** Replaces the current entry on the session history stack. */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- opaque History API state value
  replaceState(data: unknown, unused: string, url?: string): void;
}

/** The `<base>` element property read for `baseHref()`. */
export interface BrowserBaseElement {
  /** The resolved `<base href>` URL string. */
  readonly href: string;
}

/** The `document` member read for `<base href>` and layout flushes. */
export interface BrowserDocument {
  /** Returns `<base>` elements in document order. */
  getElementsByTagName(qualifiedName: 'base'): ArrayLike<BrowserBaseElement>;
  /** The root element, read to flush layout before scroll restoration when present. */
  readonly documentElement?: {
    /** Current layout scroll height in pixels. */
    readonly scrollHeight: number;
  } | null;
}

/** The `window` members the push-state location uses. */
export interface BrowserWindow {
  /** The window's location object. */
  readonly location: BrowserLocation;
  /** The window's history object. */
  readonly history: BrowserHistory;
  /** The window's document, when present. */
  readonly document?: BrowserDocument;
  /** Subscribes to `popstate` events. */
  addEventListener(
    type: 'popstate',
    listener: (event: UrlChangeEvent) => void,
    options?: boolean,
  ): void;
  /** Unsubscribes from `popstate` events. */
  removeEventListener(
    type: 'popstate',
    listener: (event: UrlChangeEvent) => void,
    options?: boolean,
  ): void;
}

/** The `window.location` members the hash location reads and writes. */
export interface HashLocation extends BrowserLocation {
  /** The location's fragment, including leading `#` when non-empty; setting it adds a history entry. */
  hash: string;
  /** The location's full url. */
  readonly href: string;
  /** Navigates to `url` in place of the current history entry. */
  replace(url: string): void;
}

/** The `window` members the hash location uses. */
export interface HashWindow {
  /** The window's location object. */
  readonly location: HashLocation;
  /** The window's document, when present. */
  readonly document?: BrowserDocument;
  /** Subscribes to `hashchange` events. */
  addEventListener(
    type: 'hashchange',
    listener: (event: UrlChangeEvent) => void,
    options?: boolean,
  ): void;
  /** Unsubscribes from `hashchange` events. */
  removeEventListener(
    type: 'hashchange',
    listener: (event: UrlChangeEvent) => void,
    options?: boolean,
  ): void;
}

/** Options for {@link BrowserLocationConfig}. */
export interface BrowserLocationConfigOptions {
  /** The base href, in place of the document's `<base href>`. */
  baseHref?: string;
  /** The location to read; defaults to `globalThis.location`. */
  location?: BrowserLocation;
  /** The document to read `<base href>` from; defaults to `globalThis.document` when `location` is omitted. */
  document?: BrowserDocument;
}

/** The browser's globals, when there are any: in a browser, globalThis is a Window. */
// SAFETY: every member is optional, so nothing is claimed outside a browser.
export const browserGlobals = globalThis as Partial<BrowserWindow> &
  Partial<HashWindow>;

/** Core's `stripLastPathElement`: drops a trailing slash or filename from a base href. */
export const stripLastPathElement = (path: string): string =>
  path.replace(/\/[^/]*$/, '');

/** Reads the router-relative url from `location`, stripping `baseHref` as core does. */
export const readBrowserUrl = (
  location: BrowserUrlParts,
  baseHref: string,
): string => {
  const { pathname, search, hash } = location;
  const q = search.indexOf('?');
  const query = q === -1 ? '' : search.slice(q + 1);
  const h = hash.indexOf('#');
  const frag = h === -1 ? '' : hash.slice(h + 1);
  const basePrefix = stripLastPathElement(baseHref);

  const path =
    pathname === baseHref
      ? '/'
      : pathname.startsWith(basePrefix)
        ? pathname.slice(basePrefix.length)
        : pathname;

  return path + (query ? `?${query}` : '') + (frag ? `#${frag}` : '');
};

/** Composes the full browser url for `history.pushState` / `replaceState` under `baseHref`. */
export const composeBrowserUrl = (url: string, baseHref: string): string => {
  if (url === '' || url === '/') return baseHref;

  const slash = url.startsWith('/') ? '' : '/';

  return stripLastPathElement(baseHref) + slash + url;
};

/** The url config members a {@link BrowserUrls} reads. */
export interface BrowserUrlConfig {
  /** The base href path. */
  baseHref(): string;
  /** The hash prefix: `!` for `#!/path` urls. */
  hashPrefix(): string;
}

/** The parts of a browser url a {@link BrowserUrls} reads the router's from. */
export type BrowserUrlParts = Pick<
  BrowserLocation,
  'pathname' | 'search' | 'hash'
>;

/** Where the router's url sits in the browser's: its path, or its fragment. */
export interface BrowserUrls {
  /** Reads the router-relative url from the browser's. */
  read(location: BrowserUrlParts, config: BrowserUrlConfig): string;
  /** Whether a navigation to `destination` stays in the router's urls. */
  owns(
    destination: BrowserUrlParts,
    location: BrowserLocation,
    config: BrowserUrlConfig,
  ): boolean;
  /** Composes the browser url a write navigates to. */
  write(
    url: string,
    location: BrowserLocation,
    config: BrowserUrlConfig,
  ): string;
}

/** Core's `buildUrl`: the url rebuilt from the service's own members, so an override agrees with `urlService.parts()`. */
export const buildUrl = (service: {
  path(): string;
  search(): RawParams;
  hash(): string;
}): string => {
  // Core reads them in this order.
  const path = service.path();
  const search = service.search();
  const hash = service.hash();

  const query = Object.entries(search)
    .flatMap(([key, value]) =>
      (Array.isArray(value) ? value : [value]).map(
        (each) => `${key}=${String(each)}`,
      ),
    )
    .join('&');

  return path + (query ? `?${query}` : '') + (hash ? `#${hash}` : '');
};

// The runtime's own browser location services, subclasses included, each with whether its rollback is in flight: rollback dispatch asks only these.
const own = new WeakMap<LocationServices, (() => boolean) | undefined>();

/**
 * Brands a service as one of the runtime's browser location services; their
 * constructors call it. `rollingBack` holds the url service's read while a
 * rollback the service started is in flight; the service reads again once it
 * lands.
 */
export const brandLocation = (
  service: LocationServices,
  rollingBack?: () => boolean,
): void => {
  own.set(service, rollingBack);
};

// Offers the latest IGNORED or ABORTED transition to the location's rollback before the url rules' replace.
const installRollback = (router: UIRouter): void => {
  // SAFETY: installLocation installed the url service just before.
  const urlService = router.urlService!;

  // The url is the rejected one a rollback traversal is leaving.
  urlService._rollingBack = () => {
    const services = router.locationService;

    return services !== undefined && own.get(services)?.() === true;
  };

  urlService._rollback = (last, transition) => {
    const services = router.locationService;

    return (
      services !== undefined &&
      own.has(services) &&
      services.rollback?.(last, transition) === true
    );
  };
};

/** Installs a browser location: core's `locationPluginFactory`, plus rollback dispatch. */
export const installBrowserLocation = (
  router: UIRouter,
  name: string,
  service: LocationServices,
  configuration: LocationConfig,
): InstalledLocation => {
  const plugin = installLocation(router, name, service, configuration);
  installRollback(router);

  return plugin;
};

/**
 * Core's `BrowserLocationConfig`: reads port, protocol, host and `<base href>`
 * from the browser's `location` and `document`, or the ones passed in.
 */
export class BrowserLocationConfig implements LocationConfig {
  readonly #html5Mode: boolean;
  readonly #location: BrowserLocation;
  readonly #document: BrowserDocument | undefined;
  #baseHref: string | undefined;
  #hashPrefix = '';

  constructor(html5Mode = false, options: BrowserLocationConfigOptions = {}) {
    this.#html5Mode = html5Mode;
    // As core's, a missing location throws when first read.
    this.#location = (options.location ?? browserGlobals.location)!;
    this.#document =
      options.document ??
      (options.location ? undefined : browserGlobals.document);
    this.#baseHref = options.baseHref;
  }

  /** The port number, defaulting to 443 for https and 80 otherwise. */
  port(): number {
    if (this.#location.port) return Number(this.#location.port);

    return this.protocol() === 'https' ? 443 : 80;
  }

  /** The protocol without trailing `:`. */
  protocol(): string {
    return this.#location.protocol.replace(/:/g, '');
  }

  /** The hostname without port. */
  host(): string {
    return this.#location.hostname;
  }

  /** Whether urls use html5 paths rather than hash fragments. */
  html5Mode(): boolean {
    return this.#html5Mode;
  }

  /** Gets or sets the hash prefix used in hash mode. */
  hashPrefix(newPrefix?: string): string {
    if (newPrefix !== undefined) this.#hashPrefix = newPrefix;

    return this.#hashPrefix;
  }

  /** Gets, or sets as given and returns, the base href; reads `<base href>` on first use. */
  baseHref(href?: string): string {
    if (href !== undefined) this.#baseHref = href;

    if (this.#baseHref === undefined) this.#baseHref = this.#getBaseHref();

    return this.#baseHref;
  }

  /** Holds nothing to let go of, as core's. */
  dispose(): void {
    // Nothing to let go of, as core's.
  }

  #getBaseHref(): string {
    const baseTag = this.#document?.getElementsByTagName('base')[0];

    if (baseTag?.href) return baseTag.href.replace(/^([^/:]*:)?\/\/[^/]*/, '');

    return this.#html5Mode ? '/' : this.#location.pathname || '/';
  }
}
