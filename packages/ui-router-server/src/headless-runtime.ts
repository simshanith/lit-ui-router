/**
 * `createHeadlessRouter` for `ui-router-runtime`: the call
 * {@link headless!createHeadlessRouter | `ui-router-server/headless`} takes,
 * building a runtime router with its plugins installed, with no
 * `@uirouter/core` in the bundle.
 *
 * It imports `ui-router-runtime`, an optional peer: without it installed,
 * importing this entry fails with Node's `ERR_MODULE_NOT_FOUND`.
 *
 * Experimental: names and shape may change.
 *
 * @module headless/runtime
 */

import { Rejection, RejectType, UIRouter } from 'ui-router-runtime';
import type { StateDeclaration } from 'ui-router-runtime';
import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
import { withPlugins } from 'ui-router-runtime/installed';
import type { RouterWith } from 'ui-router-runtime/installed';
import { lazyLoadPlugin } from 'ui-router-runtime/lazy-load';
import type { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { onInvalidPlugin } from 'ui-router-runtime/on-invalid';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import type { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';

import { withDeclaredFields } from './declared-fields.ts';
import { assertHeadlessOptions } from './headless-options.ts';
import type { HeadlessRouterOptions } from './headless-options.ts';
import { readyHeadlessRouter } from './headless-router.ts';
import { installServerLocation } from './location-runtime.ts';
import { settleWith } from './once-settled.ts';
import { withRefusedCriteria } from './undefined-criteria.ts';
import type { RouterUrlConfig } from './url-config.ts';

export type { HeadlessRouterOptions } from './headless-options.ts';

/** The router {@link createHeadlessRouter} builds: a `ui-router-runtime` one, typed with the plugins it has. */
export type HeadlessRouter = RouterWith<
  | typeof urlRulesPlugin
  | typeof memoryLocationPlugin
  | typeof viewsPlugin
  | typeof customUrlMatchersPlugin
  | typeof resolvesPlugin
  | typeof lazyLoadPlugin
  | typeof onInvalidPlugin
>;

/**
 * Builds a `ui-router-runtime` router for one request: an in-memory location
 * with path hrefs, `config` applied, a quiet error handler, and a shallow
 * copy of each declaration registered, so one array can back many concurrent
 * routers. Inside a declaration's own functions (`redirectTo`, resolves,
 * hooks), `transition.to()` is the copy; compare states by `name`.
 *
 * It installs every plugin a state declaration can need, so no state or
 * option asks for one: url rules, the memory location, views, custom url
 * matchers, resolves, lazy loading, and `stateService.onInvalid()`.
 * `tracePlugin` and `goAfterAbortPlugin` are left to the caller.
 *
 * The arguments are those of {@link headless!createHeadlessRouter | core's `createHeadlessRouter`}.
 * What differs on this router:
 * - a function param default, or a `replace` param config, throws as its state registers
 * - a state has its declaration's fields, your own included, except one named `urlPattern` or `_initNode`: read that from `state.self`
 * - a state whose url can't be built leaves the url as it was, where core writes `''`
 * - `Transition` and `StateObject` lack some of core's methods, such as `entering()` and `parameters()`: calling one in a guard throws, which rejects the transition; the {@link https://lit-ui-router.dev/packages/ui-router-runtime#what-replaces-each-core-member | runtime's table} has each replacement
 * - there is no `router.urlRouter`, and no `router.trace` until `tracePlugin` is installed
 *
 * @param states - the state declarations to register
 * @param config - the url config, as a mount's `config`
 * @param options - `urlPattern`, for states with {@link url-pattern!urlPattern | urlPattern} urls
 * @returns the router, typed with its plugins: `router.urlService.rules` needs no `!`
 * @throws if `options.urlPattern` carries no plugin, as
 * {@link url-pattern/server!urlPatternMatcherCompiler | `urlPatternMatcherCompiler`} doesn't
 *
 * @example
 * ```ts
 * import type { StateDeclaration } from 'ui-router-runtime';
 * import { createHeadlessRouter, onceSettled } from 'ui-router-server/headless/runtime';
 *
 * const states: StateDeclaration[] = [
 *   { name: 'sheet', url: '/sheet/:num' },
 *   { name: 'old', url: '/old', redirectTo: { state: 'sheet', params: { num: '1A' } } },
 * ];
 *
 * const router = createHeadlessRouter(states, { strict: false });
 * const settled = onceSettled(router);
 * router.urlService.url('/old/');
 * router.urlService.sync();
 *
 * if (await settled) router.urlService.url(); // '/sheet/1A'
 * ```
 */
export function createHeadlessRouter(
  states: readonly StateDeclaration[],
  config?: RouterUrlConfig,
  options: HeadlessRouterOptions = {},
): HeadlessRouter {
  assertHeadlessOptions(options);

  const router = withRefusedCriteria(
    withDeclaredFields(
      installServerLocation(
        withPlugins(
          new UIRouter(),
          viewsPlugin,
          customUrlMatchersPlugin,
          resolvesPlugin,
          lazyLoadPlugin,
          onInvalidPlugin,
        ),
      ),
    ),
  );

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
 *
 * Unlike {@link headless!onceSettled | core's}, it rejects with the error an
 * `onCreate` hook, or an `onCreate` or `onBefore` hook's criterion, throws
 * after a redirect or a lazy load, where no transition is left to settle, and
 * when a redirect names no state. On the url's first transition
 * `urlService.sync()` throws that error instead, and this stays pending.
 */
export function onceSettled(router: UIRouter): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const { stateService } = router;
    const transitionTo = stateService.transitionTo.bind(stateService);

    settleWith(router, resolve);

    // The navigation's promise is all that carries such an error.
    stateService.transitionTo = (...args) => {
      const navigation = transitionTo(...args);

      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a hook can throw any value
      navigation.catch((reason: unknown) => {
        // A criterion's error comes bare; an onCreate hook's in a Rejection, whose other types are outcomes.
        const thrown =
          !(reason instanceof Rejection) || reason.type === RejectType.ERROR;

        if (thrown)
          // oxlint-disable-next-line typescript/prefer-promise-reject-errors -- what the hook threw, as it threw it
          reject(reason instanceof Rejection ? reason.detail : reason);
      });

      return navigation;
    };
  });
}
