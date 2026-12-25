// Internal seams linking core/runtime router entries to `<ui-router>` and `<ui-view>` without pulling `@uirouter/core` into shared rendering code.
import type {
  PathNode,
  RawParams,
  ResolveContext,
  UIRouter,
} from '@uirouter/core';

import type { UIRouterLit } from './core.js';
import { isFunction } from './predicates.js';

let resolveContextFactory: ((path: PathNode[]) => ResolveContext) | undefined;

/**
 * Registers how `<ui-view>` builds a `ResolveContext` over a core view
 * config's path; `core.js` sets it, so any `@uirouter/core` router gets
 * resolves, `UIRouterLit` or one wired by hand.
 *
 * @internal
 */
export const setResolveContextFactory = (
  factory: (path: PathNode[]) => ResolveContext,
): void => {
  resolveContextFactory ??= factory;
};

/** A router that builds resolve contexts itself: `UIRouterLit`, or `ui-router-runtime`'s with its resolves plugin. */
interface ResolveContextSource {
  readonly _resolveContext?: (path: PathNode[]) => ResolveContext;
}

/** Routers already reported as having no resolve context builder. */
const warnedNoResolveContext = new WeakSet<UIRouter>();

/**
 * The resolve context over a view config's path, when its nodes carry
 * resolvables: built by the router when it builds its own, as `UIRouterLit`
 * and a `ui-router-runtime` router with `resolvesPlugin` do, else by the
 * registered `@uirouter/core` factory, for a router wired by hand. A runtime
 * router without the plugin has none.
 *
 * @internal
 */
export const resolveContextOf = (
  path: PathNode[],
  router?: UIRouter & ResolveContextSource,
): ResolveContext | undefined => {
  if (!path[0] || !('resolvables' in path[0])) return undefined;

  const build = router?._resolveContext ?? resolveContextFactory;

  // A disposed `ui-router-runtime` router has let go of its builder on purpose.
  if (
    import.meta.env.DEV &&
    !build &&
    router &&
    !router._disposed &&
    !warnedNoResolveContext.has(router)
  ) {
    warnedNoResolveContext.add(router);
    console.warn(
      "lit-ui-router: nothing builds this router's resolve contexts, so its views get no resolves. " +
        'For a hand-wired @uirouter/core router, import UIRouterLit from the same copy of lit-ui-router, or load its lit-ui-router/pure entry, which registers the builder. ' +
        'For a ui-router-runtime router, install resolvesPlugin: it is missing or was disposed.',
    );
  }

  return build?.(path);
};

type ParamsEqual = (left: RawParams, right: RawParams) => boolean;

let paramsEqualImpl: ParamsEqual | undefined;

/**
 * Registers the deep compare `sameTarget` runs over two targets' params:
 * `core.js` sets `@uirouter/core`'s `equals`, `runtime-core.js` a local copy.
 *
 * @internal
 */
export const setParamsEqual = (compare: ParamsEqual): void => {
  paramsEqualImpl ??= compare;
};

let warnedNoParamsEqual = false;

/**
 * Deep structural compare of two params records (arrays, Date by `getTime`,
 * RegExp by source and flags, NaN), through the compare a router entry
 * registered; `false` while none has.
 *
 * @internal
 */
export const paramsEqual: ParamsEqual = (left, right) => {
  if (paramsEqualImpl) return paramsEqualImpl(left, right);

  if (import.meta.env.DEV && !warnedNoParamsEqual) {
    warnedNoParamsEqual = true;
    console.warn(
      'lit-ui-router: no router entry registered a params compare, so every uiSref target reads as changed. ' +
        'Import lit-ui-router, lit-ui-router/pure or lit-ui-router/runtime rather than a dist/ module.',
    );
  }

  return false;
};

let defaultRouterFactory: (() => UIRouterLit) | undefined;

/**
 * Registers the factory `<ui-router>` calls when connected without a `uiRouter`
 * property. First entry loaded wins so a runtime micro-app never hijacks a
 * host page already running on `@uirouter/core`.
 *
 * @internal
 */
export const setDefaultRouterFactory = (factory: () => UIRouterLit): void => {
  defaultRouterFactory ??= factory;
};

/**
 * Creates a default placeholder router for `<ui-router>`, or `undefined` if no
 * router entry has been loaded yet.
 *
 * @internal
 */
export const createDefaultRouter = (): UIRouterLit | undefined =>
  defaultRouterFactory?.();

/** Structural shape of a `@uirouter/core` or `ui-router-runtime` `Param`. */
export interface ParamLike {
  /* oxlint-disable anti-slop/no-unknown-parameters -- param values are core's untyped (`any`) values */
  readonly equals?: (left: unknown, right: unknown) => boolean;
  readonly type: {
    readonly equals?: (left: unknown, right: unknown) => boolean;
  };
  /* oxlint-enable anti-slop/no-unknown-parameters */
}

/**
 * Compares two values using a `Param` from either `ui-router-runtime` (which
 * exposes `param.equals`) or `@uirouter/core` (which exposes `param.type.equals`).
 *
 * @internal
 */
export const paramEquals = (
  param: ParamLike,
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- param values are core's untyped (`any`) values
  left: unknown,
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- param values are core's untyped (`any`) values
  right: unknown,
): boolean =>
  isFunction(param.equals)
    ? param.equals(left, right)
    : param.type.equals!(left, right);
