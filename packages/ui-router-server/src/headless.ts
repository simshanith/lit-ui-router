import type { StateDeclaration, UIRouter } from '@uirouter/core';

import { createCoreRouter } from './core-router.ts';
import { assertHeadlessOptions } from './headless-options.ts';
import type { HeadlessRouterOptions } from './headless-options.ts';
import { readyHeadlessRouter } from './headless-router.ts';
import { settleWith } from './once-settled.ts';
import type { RouterUrlConfig } from './url-config.ts';

export type { HeadlessRouterOptions } from './headless-options.ts';

/**
 * Core's own headless recipe: vanilla $q/$injector plus an in-memory location
 * need no DOM, so per-request instantiation is workerd-safe.
 *
 * Registers a shallow copy of each declaration, so one array can back many
 * concurrent routers. Inside a declaration's own functions (`redirectTo`,
 * resolves, hooks), `transition.to()` and `state.self` are the copy, not the
 * caller's object; compare states by `name`.
 *
 * States with {@link url-pattern!urlPattern | urlPattern} urls need
 * `options.urlPattern`, whose plugin is applied before they register.
 *
 * @throws if `options.urlPattern` carries no plugin, as
 * {@link url-pattern/server!urlPatternMatcherCompiler | `urlPatternMatcherCompiler`} doesn't
 */
export function createHeadlessRouter(
  states: readonly StateDeclaration[],
  config?: RouterUrlConfig,
  options: HeadlessRouterOptions = {},
): UIRouter {
  assertHeadlessOptions(options);

  const router = createCoreRouter();
  readyHeadlessRouter(router, {
    states,
    config,
    urlPattern: options.urlPattern,
  });

  return router;
}

/**
 * Resolves once the router's transition settles — true on success, false on a
 * real failure. Redirected rejections only hand off to a successor
 * transition, so the final transition's outcome is the answer.
 */
export function onceSettled(router: UIRouter): Promise<boolean> {
  return new Promise((resolve) => settleWith(router, resolve));
}
