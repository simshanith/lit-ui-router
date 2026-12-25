/**
 * Types and helpers for a router whose plugins are known. The services a
 * plugin installs, such as `urlService`, are optional on `UIRouter`, as a
 * headless router has none of them.
 *
 * @module installed
 */

import type { PluginFactory, UIRouter, UIRouterPlugin } from './router.ts';
import type { UrlRules, UrlServiceWithRules } from './rules.ts';
import type { InstalledLocation, UrlService } from './url-service.ts';

// Core's full message, except in dist/ (production), which throws a short code: see the README's error codes.
const DEV = import.meta.env?.DEV !== false;

// Any plugin, whatever its options.
// oxlint-disable-next-line typescript/no-explicit-any -- options are contravariant: only `any` accepts every plugin
type AnyPlugin = PluginFactory<UIRouterPlugin, any>;

type InstanceOf<P> = P extends new (...args: never) => infer T
  ? T
  : P extends (...args: never) => infer T
    ? T
    : never;

type DeclaredOptions<P> = P extends new (
  router: UIRouter,
  options: infer O,
  ...rest: never
) => UIRouterPlugin
  ? O
  : P extends (
        router: UIRouter,
        options: infer O,
        ...rest: never
      ) => UIRouterPlugin
    ? O
    : never;

// A plugin that declares no options infers `unknown`, which any object matches; `any` stays.
type OptionsOf<P, O = DeclaredOptions<P>> = unknown extends O
  ? 0 extends 1 & O
    ? O
    : Record<string, never>
  : O;

type IsUnion<T, Whole = T> = [T] extends [never]
  ? false
  : T extends unknown
    ? [Whole] extends [T]
      ? false
      : true
    : never;

// `never` for one argument that may be either of two plugins that install different things: only one of them is installed.
type OnePlugin<P> = true extends IsUnion<InstanceOf<P>> ? never : unknown;

type SharedKey<T> = Exclude<keyof T & keyof UIRouter, keyof UIRouterPlugin>;

// The instance's members that are also the router's, name and type: what the plugin installed there.
type Mirrored<T> = {
  [K in SharedKey<T> as T[K] extends UIRouter[K] ? K : never]: T[K];
};

// What a built-in installs beside those, which its instance doesn't repeat: a location under core's names for it, and the url rules' matcher factory.
type Installed<T> = Mirrored<T> &
  (T extends InstalledLocation
    ? Pick<Required<UIRouter>, 'locationService' | 'locationConfig'>
    : unknown) &
  (T extends { urlService: UrlServiceWithRules }
    ? Pick<Required<UIRouter>, 'urlMatcherFactory'>
    : unknown);

type UnionToIntersection<U> = (
  U extends unknown ? (value: U) => void : never
) extends (value: infer I) => void
  ? I
  : never;

/**
 * A router with these plugins installed: `R`, with the services they install
 * typed as present. A union means every plugin in it is installed, not one of
 * them. A plugin says what it
 * installs by carrying it on its instance under the router's own name for
 * it, as `urlRulesPlugin` does `urlService`.
 *
 * @example
 * ```ts
 * import type { RouterWith } from 'ui-router-runtime/installed';
 * import type { urlRulesPlugin } from 'ui-router-runtime/url-rules';
 *
 * export function addRules(router: RouterWith<typeof urlRulesPlugin>) {
 *   router.urlService.rules.otherwise('/home');
 * }
 * ```
 */
export type RouterWith<P extends AnyPlugin, R extends UIRouter = UIRouter> = R &
  UnionToIntersection<P extends unknown ? Installed<InstanceOf<P>> : never>;

type PluginEntry<P extends AnyPlugin> = (
  | P
  | readonly [plugin: P, options: OptionsOf<P>]
) &
  OnePlugin<P>;

/**
 * Installs the plugins in order and returns the same router, typed as
 * {@link RouterWith} them. Pass a plugin alone, or as `[plugin, options]`.
 * A value that may be one of two plugins that install different things, or
 * `undefined`, doesn't type-check: branch, and call it in each. For a
 * plugin's instance, call `router.plugin()`. It takes up to ten; for more,
 * call it again on what it returns.
 *
 * @example
 * ```ts
 * import { UIRouter } from 'ui-router-runtime';
 * import { withPlugins } from 'ui-router-runtime/installed';
 * import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
 * import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
 *
 * const router = withPlugins(
 *   new UIRouter(),
 *   [memoryLocationPlugin, { html5Mode: true }],
 *   urlRulesPlugin,
 * );
 *
 * router.urlService.rules.otherwise('/home');
 * router.urlService.listen();
 * ```
 */
// One type parameter per plugin: an inferred tuple of them can't take a plugin and a pair in one call, nor type a callback in the options.
// A tuple per length, as an optional element would take `undefined`.
export function withPlugins<
  R extends UIRouter,
  P1 extends AnyPlugin = never,
  P2 extends AnyPlugin = never,
  P3 extends AnyPlugin = never,
  P4 extends AnyPlugin = never,
  P5 extends AnyPlugin = never,
  P6 extends AnyPlugin = never,
  P7 extends AnyPlugin = never,
  P8 extends AnyPlugin = never,
  P9 extends AnyPlugin = never,
  P10 extends AnyPlugin = never,
>(
  router: R,
  ...plugins:
    | []
    | [PluginEntry<P1>]
    | [PluginEntry<P1>, PluginEntry<P2>]
    | [PluginEntry<P1>, PluginEntry<P2>, PluginEntry<P3>]
    | [PluginEntry<P1>, PluginEntry<P2>, PluginEntry<P3>, PluginEntry<P4>]
    | [
        PluginEntry<P1>,
        PluginEntry<P2>,
        PluginEntry<P3>,
        PluginEntry<P4>,
        PluginEntry<P5>,
      ]
    | [
        PluginEntry<P1>,
        PluginEntry<P2>,
        PluginEntry<P3>,
        PluginEntry<P4>,
        PluginEntry<P5>,
        PluginEntry<P6>,
      ]
    | [
        PluginEntry<P1>,
        PluginEntry<P2>,
        PluginEntry<P3>,
        PluginEntry<P4>,
        PluginEntry<P5>,
        PluginEntry<P6>,
        PluginEntry<P7>,
      ]
    | [
        PluginEntry<P1>,
        PluginEntry<P2>,
        PluginEntry<P3>,
        PluginEntry<P4>,
        PluginEntry<P5>,
        PluginEntry<P6>,
        PluginEntry<P7>,
        PluginEntry<P8>,
      ]
    | [
        PluginEntry<P1>,
        PluginEntry<P2>,
        PluginEntry<P3>,
        PluginEntry<P4>,
        PluginEntry<P5>,
        PluginEntry<P6>,
        PluginEntry<P7>,
        PluginEntry<P8>,
        PluginEntry<P9>,
      ]
    | [
        PluginEntry<P1>,
        PluginEntry<P2>,
        PluginEntry<P3>,
        PluginEntry<P4>,
        PluginEntry<P5>,
        PluginEntry<P6>,
        PluginEntry<P7>,
        PluginEntry<P8>,
        PluginEntry<P9>,
        PluginEntry<P10>,
      ]
): RouterWith<P1 | P2 | P3 | P4 | P5 | P6 | P7 | P8 | P9 | P10, R> {
  // SAFETY: the parameter's type lists each entry as one of these.
  for (const entry of plugins as readonly PluginEntry<AnyPlugin>[]) {
    const [plugin, options] = entry instanceof Array ? entry : [entry];
    router.plugin(plugin, options);
  }

  const installed: UIRouter = router;

  // SAFETY: `router`, on which the loop above installed every plugin the type names.
  return installed as RouterWith<
    P1 | P2 | P3 | P4 | P5 | P6 | P7 | P8 | P9 | P10,
    R
  >;
}

/**
 * The router's url service, for code that is handed a plain router. Throws
 * when no location or url rules plugin is installed, where
 * `router.urlService?.` would do nothing.
 */
export function requireUrlService(router: UIRouter): UrlService {
  if (!router.urlService)
    throw new Error(
      DEV
        ? 'No url service is installed: install a location plugin or urlRulesPlugin'
        : 'UIR50',
    );

  return router.urlService;
}

/** The router's url rules, as {@link requireUrlService}: throws when `urlRulesPlugin` is not installed. */
export function requireUrlRules(router: UIRouter): UrlRules {
  const rules = router.urlService?.rules;

  if (!rules)
    throw new Error(DEV ? 'No url rules plugin is installed' : 'UIR25');

  return rules;
}
