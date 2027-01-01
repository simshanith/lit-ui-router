import type { UrlPatternCompiler } from './redirects.ts';
import type { RouterUrlConfig } from './url-config.ts';

/** Options for {@link location!serverLocationPlugin | `serverLocationPlugin`}. */
export interface ServerLocationPluginOptions {
  /**
   * Whether hrefs are paths (`/sheet/7B`) rather than fragments
   * (`#/sheet/7B`). Defaults to `true`; pass `false` for a hash client.
   */
  html5Mode?: boolean;
}

/** Options for `installServerLocation`, on either router. */
export interface ServerLocationOptions extends ServerLocationPluginOptions {
  /** The requested path, query included, as the server received it — `/sheet/7B?tab=notes`. */
  url?: string;
  /**
   * The prefix the app is mounted under, added to every href. End it with a
   * `/`, as a `<base href>`: what follows the last `/` is dropped, so `/app`
   * adds nothing. Pass `url` without it — the router matches paths relative
   * to the mount, exactly as a `<base href>` client does.
   */
  baseHref?: string;
  /**
   * The url options the router compiles its urls with, applied through
   * {@link url-config!applyUrlConfig | `applyUrlConfig`} before the location
   * plugin and after only `urlPattern`'s plugin, so a mount's `config` passes
   * as is. On a `ui-router-runtime` router, a `trailingSlash` policy needs
   * `viewsPlugin`.
   */
  urlConfig?: RouterUrlConfig;
  /**
   * The compiler for {@link url-pattern!urlPattern | urlPattern} urls:
   * {@link url-pattern/server!urlPatternCompiler | `urlPatternCompiler`}, as a
   * mount takes, or `{ plugin: urlPatternPlugin }`, which leaves the server
   * compiler out of a bundle. Its plugin is applied before `urlConfig`, so a
   * `trailingSlash` policy formats these urls too. A `ui-router-runtime`
   * router needs `viewsPlugin` and `customUrlMatchersPlugin` first.
   */
  urlPattern?: Pick<UrlPatternCompiler, 'plugin'>;
}
