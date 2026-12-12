/**
 * Shared browser location config and base-path helpers for HTML5/browser
 * location plugins (#2636): `BrowserLocationConfig` plus runtime-neutral
 * structural DOM host interfaces so `ui-router-runtime` compiles without
 * requiring DOM ambient lib types.
 *
 * @internal
 * @module
 */

import type { LocationConfig, UrlChangeEvent } from './url-service.ts';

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

/** The `window.history` members HTML5 push-state location writes through. */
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

/** The `window` members browser location plugins use. */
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

/** Options for {@link BrowserLocationConfig}. */
export interface BrowserLocationConfigOptions {
  /** Overrides the document's `<base href>` path. */
  baseHref?: string;
  /** Location object to read; defaults to `globalThis.location`. */
  location?: BrowserLocation;
  /** Document queried for `<base href>`; defaults to `globalThis.document` when `location` is omitted. */
  document?: BrowserDocument;
}

const stripOrigin = (href: string): string =>
  href.replace(/^([^/:]*:)?\/\/[^/]*/, '');

/** Core's `stripLastPathElement`: drops a trailing slash or filename from a base href. */
export const stripLastPathElement = (path: string): string =>
  path.replace(/\/[^/]*$/, '');

/** Reads the router-relative url from `location`, stripping `baseHref` as core does. */
export const readBrowserUrl = (
  location: BrowserLocation,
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

const defaultHost = (): Partial<BrowserWindow> =>
  // SAFETY: in a browser, globalThis is Window, which structurally satisfies Partial<BrowserWindow>.
  globalThis as Partial<BrowserWindow>;

/** Resolved browser host objects for a browser location plugin. */
export interface BrowserHost {
  /** The resolved browser window. */
  readonly win: BrowserWindow;
  /** The resolved document, if any. */
  readonly doc?: BrowserDocument;
}

/** Resolves the browser window and document from plugin options or `globalThis`. */
export const resolveBrowserHost = (options: {
  window?: BrowserWindow;
  document?: BrowserDocument;
}): BrowserHost => {
  if (options.window)
    return {
      win: options.window,
      doc: options.document ?? options.window.document,
    };

  const host = defaultHost();

  if (
    !host.location ||
    !host.history ||
    !host.addEventListener ||
    !host.removeEventListener
  )
    throw new Error(
      'pushStateLocationPlugin requires a browser window with location, history, and popstate events',
    );

  // SAFETY: every required BrowserWindow member was verified above.
  const win = host as BrowserWindow;

  return { win, doc: options.document ?? host.document };
};

/**
 * Core's `BrowserLocationConfig`: reads port, protocol, host and `<base href>`
 * from the browser's `location` and `document` (or injected host objects).
 */
export class BrowserLocationConfig implements LocationConfig {
  readonly #html5Mode: boolean;
  readonly #location: BrowserLocation;
  readonly #document: BrowserDocument | undefined;
  #baseHref: string | undefined;
  #hashPrefix = '';

  constructor(html5Mode = false, options: BrowserLocationConfigOptions = {}) {
    this.#html5Mode = html5Mode;

    const host = options.location ? undefined : defaultHost();
    const location = options.location ?? host?.location;

    if (!location)
      throw new Error(
        'BrowserLocationConfig requires a browser location object',
      );

    this.#location = location;
    this.#document = options.document ?? host?.document;

    if (options.baseHref !== undefined)
      this.#baseHref = stripOrigin(options.baseHref);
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

  /** Gets, or sets and returns, the base href path (reading `<base href>` lazily on first access). */
  baseHref(href?: string): string {
    if (href !== undefined) this.#baseHref = stripOrigin(href);

    if (this.#baseHref === undefined) this.#baseHref = this.#getBaseHref();

    return this.#baseHref;
  }

  /** No-op; `BrowserLocationConfig` holds no listeners. */
  dispose(): void {
    // Nothing to let go of, as core's.
  }

  #getBaseHref(): string {
    const baseTag = this.#document?.getElementsByTagName('base')[0];

    if (baseTag?.href) return stripOrigin(baseTag.href);

    return this.#html5Mode ? '/' : this.#location.pathname || '/';
  }
}
