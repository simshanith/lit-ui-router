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
import type { UrlServiceWithRules } from './rules.ts';
import type { StateDeclaration } from './state-tree.ts';
import type { RawParams } from './target-state.ts';
import { isMatcher, UrlMatcher } from './url-matcher-factory.ts';
import type { UrlMatcherFactory } from './url-matcher-factory.ts';
import type {
  ArrayParamType,
  CompiledParam,
  Replace,
} from '@repo/router-url/compiled-param';
import { compileParam } from '@repo/router-url/url-format';
import type { MatcherParts } from '@repo/router-url/url-format';

/** A `Param` a {@link ParamFactory} built, with core's `array`, `raw` and `replace` on it. */
export type CustomUrlMatcherParam = Param & {
  /** Core's `array`, typed as core types it: the array mode, `'auto'` for a search param that declares none. */
  readonly array: boolean;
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
  ): CustomUrlMatcherParam;
  /** A search param; `type` is the url's own type for it, or null. */
  fromSearch(
    id: string,
    type: StateParamType | null,
    state: StateDeclaration,
  ): CustomUrlMatcherParam;
}

/** The router's `urlMatcherFactory` once {@link customUrlMatchersPlugin} is installed. */
export interface CustomUrlMatcherFactory extends UrlMatcherFactory {
  /** Core's `paramFactory`. */
  paramFactory: ParamFactory;
  /** Core's `isMatcher()`: whether the value has the functions the runtime calls on a state's url. */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- core takes any value
  isMatcher(value: unknown): boolean;
}

/**
 * What a state's url has when it is no `UrlMatcher`: the functions the runtime
 * calls on it, and the weights its url rule sorts by.
 */
export interface CustomUrlMatcher {
  /** The param values for a url that matches, else null. */
  exec(path: string, search?: RawParams, hash?: string): RawParams | null;
  /** The url for the values, or null when they don't validate. */
  format(values?: RawParams): string | null;
  /** Whether every given value passes its param's validation. */
  validates(params?: RawParams): boolean;
  /** The matcher's params, parents' first; with `inherit: false`, only its own. Each is one the param factory built, typed by its id alone so a matcher typed against core fits. */
  parameters(opts?: { inherit?: boolean }): readonly {
    /** The param's name. */
    readonly id: string;
  }[];
  /** Called with a string child's `UrlMatcher`; what it returns is the child's url. Typed loosely so a matcher typed against core fits. */
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- core's matcher type and the runtime's share no declared type
  append(url: never): unknown;
  /** The pattern, as `state.urlPattern` and error messages show it. */
  toString(): string;
  /** Core's matcher cache; the runtime reads only `weights`. */
  _cache?: {
    /** One number per piece of the pattern, in order: 1 for a `/`, 2 for static text and 3 for a param. The matcher's url rule sorts by them. */
    weights?: readonly number[];
  };
}

/** The router's url service once {@link customUrlMatchersPlugin} is installed. */
export interface CustomUrlMatchersUrlService extends UrlServiceWithRules {
  /** The url settings, with core's internal `_decodeParams`. */
  config: UrlServiceWithRules['config'] & {
    /** Core's internal flag, which a matcher written for core reads: `false` leaves a matched path value encoded. */
    _decodeParams: boolean;
  };
}

/** What {@link customUrlMatchersPlugin} returns. */
export interface CustomUrlMatchersPlugin extends UIRouterPlugin {
  /** The router's matcher factory, with the members the plugin adds. */
  urlMatcherFactory: CustomUrlMatcherFactory;
  /** The router's url service: the plugin installs the url rules when the router has none. */
  urlService: CustomUrlMatchersUrlService;
}

/** @internal Puts core's `array`, `raw` and `replace` on a param, as it was compiled. */
export const markParam = (
  param: Param,
  compiled: CompiledParam,
): CustomUrlMatcherParam =>
  // SAFETY: the properties defined here are the ones the type adds.
  Object.defineProperties(param, {
    // SAFETY: only an array type carries the mode; any other reads undefined.
    array: {
      value: (compiled.type as Partial<ArrayParamType>).$arrayMode ?? false,
    },
    // compileParam always settles it: the declaration's, else the type's.
    raw: { value: Boolean(compiled.raw) },
    // A compat param's own takes the declaration's `replace` too.
    replace: { value: (param._compiled ?? compiled).replace },
  }) as CustomUrlMatcherParam;

// A matcher of another kind sorts by the weights core reads off it: `_cache.weights`, '/' 1, static text 2, a param 3.
const weightParts = ({ _cache }: CustomUrlMatcher): MatcherParts => {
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
 * import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
 *
 * const router = new UIRouter();
 * const { urlMatcherFactory } = router.plugin(customUrlMatchersPlugin);
 * const state = { name: 'user', params: { id: { type: 'int' } } };
 *
 * // What a matcher of another kind builds its `parameters()` from.
 * const id = urlMatcherFactory.paramFactory.fromPath('id', null, state);
 *
 * console.log(id.type.name, id.raw); // 'int', false
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function customUrlMatchersPlugin(
  router: UIRouter,
): CustomUrlMatchersPlugin {
  // SAFETY: `_decodeParams` is set below.
  const urlService = router.plugin(urlRulesPlugin)
    .urlService as CustomUrlMatchersUrlService;

  // SAFETY: urlRulesPlugin set it; the members below make it the wider type.
  const factory = router.urlMatcherFactory as CustomUrlMatcherFactory;

  const plugin = {
    name: 'runtime.customUrlMatchers',
    urlMatcherFactory: factory,
    urlService,
  };

  // Core's internal flag, which a matcher written for core reads.
  urlService.config._decodeParams ??= true;

  // Once per matcher factory, which url rules installed again keep.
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

  factory.isMatcher = isMatcher;

  // Url compilation asks this of every url that is no string: the rule sort then reads a matcher of another kind's weights off it, as it reads a compiled pattern off the runtime's own.
  factory._isMatcher = (value): value is UrlMatcher => {
    if (!isMatcher(value)) return false;

    if (!(value instanceof UrlMatcher))
      Object.defineProperty(value, '_parts', {
        configurable: true,
        // SAFETY: a matcher of another kind, by the test above.
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime types every state url as its own matcher
        value: weightParts(value as unknown as CustomUrlMatcher),
      });

    return true;
  };

  // SAFETY: `./compat` declares `fromConfig`, and its location plugins add it.
  factory.paramFactory = {
    fromPath: param(false),
    fromSearch: param(true),
  } as ParamFactory;

  return plugin;
}
