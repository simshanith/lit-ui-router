/**
 * What a matcher of another kind reads from the router, as core gives it:
 * a param factory, `raw` and `replace` on the params it builds, `isMatcher`
 * and the rule sort by the matcher's weights. `./compat` installs it too.
 *
 * @internal
 * @module
 */

import { Param, unwrapShorthand } from './params.ts';
import type { StateParamType } from './params.ts';
import type { UIRouter, UIRouterPlugin } from './router.ts';
import { urlRulesPlugin } from './rules.ts';
import type { StateDeclaration } from './state-tree.ts';
import { isMatcher } from './url-matcher-factory.ts';
import type { UrlMatcher, UrlMatcherFactory } from './url-matcher-factory.ts';
import type { CompiledParam, Replace } from '@repo/router-url/compiled-param';
import { compileParam } from '@repo/router-url/url-format';
import type { MatcherParts } from '@repo/router-url/url-format';

/** A `Param` a {@link ParamFactory} built, with core's `raw` and `replace` on it. */
export type MatcherParam = Param & {
  /** Core's `raw`: whether a url holds the value unencoded. */
  readonly raw: boolean;
  /** Core's `replace`: the input values the param reads as another, such as an empty one as absent. */
  readonly replace: readonly Replace[];
};

/** Core's `ParamFactory`: builds a state's `Param` for a url that isn't a compiled pattern. */
export interface ParamFactory {
  /** A path param; `type` is the url's own type for it, or null. */
  fromPath(
    id: string,
    type: StateParamType | null,
    state: StateDeclaration,
  ): MatcherParam;
  /** A search param; `type` is the url's own type for it, or null. */
  fromSearch(
    id: string,
    type: StateParamType | null,
    state: StateDeclaration,
  ): MatcherParam;
}

/** The router's `urlMatcherFactory` once {@link customMatchersPlugin} is installed. */
export interface CustomMatcherFactory extends UrlMatcherFactory {
  /** Core's `paramFactory`. */
  paramFactory: ParamFactory;
  /** Core's `isMatcher()`: whether the value has the functions the runtime calls on a state's url. */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- core takes any value
  isMatcher(value: unknown): boolean;
}

/** What {@link customMatchersPlugin} returns. */
export interface CustomMatchersPlugin extends UIRouterPlugin {
  /** The router's matcher factory, with the members the plugin adds. */
  urlMatcherFactory: CustomMatcherFactory;
}

/** @internal Puts core's `raw` and `replace` on a param, as it was compiled. */
export const markParam = (
  param: Param,
  compiled: CompiledParam,
): MatcherParam =>
  // SAFETY: the two properties defined here are the ones the type adds.
  Object.defineProperties(param, {
    // compileParam always settles it: the declaration's, else the type's.
    raw: { value: Boolean(compiled.raw) },
    replace: { value: compiled.replace },
  }) as MatcherParam;

// A matcher of another kind sorts by the weights core reads off it: `_cache.weights`, '/' 1, static text 2, a param 3.
const weightParts = (matcher: UrlMatcher): MatcherParts => {
  // SAFETY: core's matcher cache, which a matcher of another kind fills in.
  const { _cache } = matcher as { _cache?: { weights?: readonly number[] } };

  const segments = (_cache?.weights ?? [])
    .map((weight) => '/a:'[weight - 1])
    .join('')
    .split(':');

  return {
    segments,
    // SAFETY: the sort reads only whether a param follows a segment.
    pathParams: segments.slice(1).map(() => ({}) as CompiledParam),
    searchParams: [],
  };
};

/**
 * Lets a state's url be a matcher of another kind: an object that is no
 * `UrlMatcher` but has `exec()`, `format()`, `validates()`, `parameters()` and
 * `append()`, declared as the state's `url` or returned by a `'url'` builder.
 * It installs `urlRulesPlugin` when the router has none, adds core's
 * `paramFactory` and `isMatcher()` to `router.urlMatcherFactory`, and sorts
 * such a matcher's rule by its `_cache.weights`, as core does.
 *
 * @example
 * ```ts
 * import { UIRouter } from 'ui-router-runtime';
 * import { customMatchersPlugin } from 'ui-router-runtime/custom-matchers';
 *
 * const router = new UIRouter();
 * const { urlMatcherFactory } = router.plugin(customMatchersPlugin);
 * const state = { name: 'user', params: { id: { type: 'int' } } };
 *
 * // What a matcher of another kind builds its `parameters()` from.
 * const id = urlMatcherFactory.paramFactory.fromPath('id', null, state);
 *
 * console.log(id.type.name, id.raw); // 'int', false
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function customMatchersPlugin(router: UIRouter): CustomMatchersPlugin {
  const { urlRuleFactory } = router.plugin(urlRulesPlugin).rules;
  // SAFETY: urlRulesPlugin set it; the members below make it the wider type.
  const factory = router.urlMatcherFactory as CustomMatcherFactory;

  const plugin = { name: 'runtime.customMatchers', urlMatcherFactory: factory };

  // Once per matcher factory: url rules installed again have a new one.
  if (Object.hasOwn(factory, 'paramFactory')) return plugin;

  const param =
    (isSearch: boolean): ParamFactory['fromPath'] =>
    (id, type, state) => {
      const compiled = compileParam(
        id,
        type,
        isSearch,
        factory._config(state.params ?? {}),
        '',
      );

      return markParam(
        new Param(
          compiled,
          isSearch ? 'search' : 'path',
          unwrapShorthand(state.params?.[id]),
          state,
        ),
        compiled,
      );
    };

  factory.isMatcher = factory._isMatcher = isMatcher;
  factory.paramFactory = { fromPath: param(false), fromSearch: param(true) };

  // SAFETY: core's internal flag, which such a matcher reads; `./compat` types it.
  (router.urlService!.config as { _decodeParams?: boolean })._decodeParams ??=
    true;

  const fromUrlMatcher = urlRuleFactory.fromUrlMatcher.bind(urlRuleFactory);

  urlRuleFactory.fromUrlMatcher = (matcher, handler) => {
    const rule = fromUrlMatcher(matcher, handler);

    // SAFETY: only the runtime's own matchers carry a compiled pattern.
    if (!(matcher as Partial<UrlMatcher>)._compiled)
      rule._parts = weightParts(matcher);

    return rule;
  };

  return plugin;
}
