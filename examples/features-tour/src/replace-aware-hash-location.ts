import type { UIRouter } from 'ui-router-runtime';
import {
  BrowserLocationConfig,
  type LocationPlugin,
} from 'ui-router-runtime/location/hash';

import { replaceFragment, stateUrlOf } from './state-links.ts';

export interface ReplaceAwareHashLocationOptions {
  /**
   * What a state fragment starts with, ahead of the state's URL. With `tour`,
   * `#tour/views` is the state URL `/views`, and `#tour` alone stays the
   * page's anchor. The default, `''`, owns every `#/…` fragment.
   */
  prefix?: string;
  /**
   * The path of the page the fragment belongs to; the location writes to no
   * other. The default is the path as the router is made. A host that may by
   * then have moved the URL on to its next page passes the path it mounted on.
   */
  page?: string;
  /**
   * How a `{ location: 'replace' }` transition takes over the history entry.
   * `replaceState`, the default, keeps the entry's `history.state`, which a
   * host page's own router may use, and dispatches the `hashchange` the
   * History API does not fire, as a link inside a host's landmark does.
   * `location.replace` lets the browser fire it and drops `history.state`; it
   * suits an app that is the whole document.
   */
  replace?: 'replaceState' | 'location.replace';
}

type LocationServices = LocationPlugin['service'];

/**
 * A hash location that can share the fragment with the page around it: it owns
 * the fragments that start with its prefix, any other fragment is the page's
 * own anchor, and the router keeps the state it is in.
 */
export class ReplaceAwareHashLocationService implements LocationServices {
  private readonly prefix: string;

  // A host's router changes the URL before it takes this page down.
  private readonly page: string;

  private readonly replace: 'replaceState' | 'location.replace';

  private readonly disposed = new AbortController();

  // The last state URL the fragment carried: what the router reads while the fragment is the page's.
  private stateUrl = '';

  // The URL of the state the router is in.
  private entered = '';

  constructor({
    prefix = '',
    page = location.pathname,
    replace = 'replaceState',
  }: ReplaceAwareHashLocationOptions = {}) {
    this.prefix = prefix;
    this.page = page;
    this.replace = replace;
  }

  url(written?: string, replace = true): string {
    if (written !== undefined && written !== this.read())
      this.write(written, replace);

    return this.read();
  }

  path(): string {
    return this.read().replace(/[?#].*$/s, '');
  }

  /** The query parameters, left encoded for the URL matcher; a repeated one is an array. */
  search(): ReturnType<LocationServices['search']> {
    const query = /^[^?#]*\?([^#]*)/.exec(this.read())?.[1] ?? '';
    const values: Record<string, string | string[]> = {};

    for (const pair of query.split('&').filter(Boolean)) {
      const [key] = pair.split('=', 1);
      const value = pair.slice(key.length + 1);

      values[key] = Object.hasOwn(values, key)
        ? [values[key], value].flat()
        : value;
    }

    return values;
  }

  hash(): string {
    return /#(.*)$/s.exec(this.read())?.[1] ?? '';
  }

  // The router syncs only on a fragment of its own; the page's anchors pass it by.
  onChange(callback: Parameters<LocationServices['onChange']>[0]): () => void {
    const listener = (event: HashChangeEvent) => {
      if (stateUrlOf(location.hash, this.prefix) !== undefined) callback(event);
    };

    window.addEventListener('hashchange', listener, {
      signal: this.disposed.signal,
    });

    return () => window.removeEventListener('hashchange', listener);
  }

  /** Records the URL of the state the router has entered, whether or not it was written to the fragment. */
  adopt(url: string | undefined): void {
    this.entered = url ?? this.entered;
    this.stateUrl = this.entered;
  }

  dispose(): void {
    this.disposed.abort();
  }

  private read(): string {
    this.stateUrl = stateUrlOf(location.hash, this.prefix) ?? this.stateUrl;

    return this.stateUrl;
  }

  private write(written: string, replace: boolean): void {
    // The router rolls a refused transition back to the URL it last read, which is '' until a state URL has been in the fragment. That means the state the router is in, never the bare prefix, which is a page anchor.
    const url = written.startsWith('/') ? written : this.entered;

    if (!url || location.pathname !== this.page) return;

    const hash = `#${this.prefix}${url}`;

    if (!replace) {
      location.hash = hash;

      return;
    }

    if (this.replace === 'location.replace') {
      // The path and query are spelled out: a bare `#…` resolves against a <base href>, not the page's URL.
      location.replace(`${location.pathname}${location.search}${hash}`);

      return;
    }

    replaceFragment(hash);
  }
}

/** The plugin, with its concrete service. */
export interface ReplaceAwareHashLocationPlugin extends LocationPlugin {
  service: ReplaceAwareHashLocationService;
}

/**
 * `router.plugin(replaceAwareHashLocationPlugin, { prefix: 'tour' })`, with
 * `urlRulesPlugin`, which installs the router's url service.
 */
export function replaceAwareHashLocationPlugin(
  router: UIRouter,
  options: ReplaceAwareHashLocationOptions = {},
): ReplaceAwareHashLocationPlugin {
  const service = new ReplaceAwareHashLocationService(options);
  const configuration = new BrowserLocationConfig();
  const prefix = options.prefix ?? '';

  router.locationService = service;
  router.locationConfig = configuration;
  // href() builds `#<hashPrefix><url>`, so uiSref links and hand-written anchors agree.
  configuration.hashPrefix(prefix);

  // After the router's own URL hook has written the fragment, or not: { location: false } writes none.
  router.transitionService.onSuccess({}, (transition) => {
    const href = router.stateService.href(transition.to(), transition.params());

    service.adopt(href ? stateUrlOf(href, prefix) : undefined);
  });

  return {
    name: 'featuresTour.replaceAwareHashLocation',
    service,
    configuration,
    dispose(disposing: UIRouter) {
      disposing.dispose(service);
      disposing.dispose(configuration);
    },
  };
}
