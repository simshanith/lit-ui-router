// Internal seams linking core/runtime router entries to `<ui-router>` and `<ui-view>` without pulling `@uirouter/core` into shared rendering code.
import type { UIRouterLit } from './core.js';
import { isFunction } from './predicates.js';

/**
 * Symbol-keyed method on core's `UIRouterLit` that builds a `ResolveContext`
 * for a view config's path; absent on `ui-router-runtime` routers.
 *
 * @internal
 */
export const createResolveContext: unique symbol = Symbol.for(
  'lit-ui-router#create-resolve-context',
);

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
