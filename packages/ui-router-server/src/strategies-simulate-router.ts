/**
 * The 'simulate' strategy on a router you build: each 'simulate' mount
 * replays each path through a new router from your factory, such as
 * `ui-router-runtime` ones, so the strategy brings no `@uirouter/core`.
 * `ui-router-server/strategies/simulate` is the same strategy on core.
 *
 * Experimental: names and shape may change.
 *
 * @example
 * ```ts
 * import { UIRouter } from 'ui-router-runtime';
 * import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
 * import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
 * import { createServerRouter } from 'ui-router-server';
 *
 * const router = createServerRouter({
 *   mounts: {
 *     '/': { routes: [{ name: 'home', url: '' }], strategy: 'simulate' },
 *   },
 *   simulate: async () => {
 *     const { createSimulateStrategy } = await import(
 *       'ui-router-server/strategies/simulate-router'
 *     );
 *
 *     return {
 *       simulateStrategy: createSimulateStrategy(() => {
 *         const router = new UIRouter();
 *         router.plugin(memoryLocationPlugin, { html5Mode: true });
 *         router.plugin(urlRulesPlugin);
 *
 *         return router;
 *       }),
 *     };
 *   },
 * });
 * ```
 *
 * @module strategies/simulate-router
 */

import { withDeclaredFields } from './declared-fields.ts';
import type { HeadlessRouter } from './headless-router.ts';
import type { SimulateRouter } from './mount-hooks.ts';
import { simulateStrategyBrand } from './server-router.ts';
import type { SimulateStrategy } from './server-router.ts';
import { createSimulateTier } from './simulate-tier.ts';
import type { CriterionView } from './simulate-tier.ts';

export type { SimulateRouter } from './mount-hooks.ts';

export type { SimulateStrategy } from './server-router.ts';

// What every mount needs, whatever it declares; checked as the strategy loads.
const checked = (router: SimulateRouter): HeadlessRouter => {
  // SAFETY: read-only probe; the checks below decide.
  const { urlService, locationService } = router as Partial<HeadlessRouter> & {
    readonly locationService?: unknown;
  };

  if (!urlService?.rules)
    throw new TypeError(
      'createSimulateStrategy: the router has no url rules; on a ui-router-runtime router install urlRulesPlugin from ui-router-runtime/url-rules',
    );

  if (!locationService)
    throw new TypeError(
      'createSimulateStrategy: the router has no location; on a ui-router-runtime router install memoryLocationPlugin from ui-router-runtime/location/memory',
    );

  // SAFETY: a router has every other member from construction, and the two that plugins add are there.
  return router as HeadlessRouter;
};

// Core reads any other criterion as globs, by its live `length`, holes included and a Set's or a number's as none; the runtime calls its `some`. `undefined`, which throws on core, matches nothing here.
const asGlobs: CriterionView = (criterion) => {
  if (
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's union: globs or a boolean
    typeof criterion === 'string' ||
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- as above
    typeof criterion === 'boolean' ||
    criterion === undefined
  )
    return undefined;

  const globs: readonly string[] = criterion;

  // SAFETY: the value itself is the target, so what getHooks() returns reads and writes it.
  return new Proxy<never>(Object(globs) as never, {
    get: (_, key) =>
      key === 'some'
        ? (
            matches: (
              ...entry: [string | undefined, number, object]
            ) => boolean,
          ) => {
            for (let index = 0; index < globs.length; index++)
              if (matches(globs[index], index, globs)) return true;

            return false;
          }
        : // SAFETY: a router reads the length and entries of any value but undefined.
          globs[key as never],
  });
};

/** What either router's transition service has past a mount's types: its events, and the live list of each one's hooks. */
interface FactoryHooks {
  readonly transitionService: {
    readonly _pluginapi: {
      _getEvents(): readonly { readonly name: string }[];
    };
    getHooks(event: string): readonly { matchCriteria: object | null }[];
  };
}

// A hook the factory registers never passes the wrapper a setup's do, which gives missing criteria `{}`: a runtime router throws for them.
const withCriteria = <R extends HeadlessRouter>(router: R): R => {
  // SAFETY: as above, on either router.
  const { transitionService } = router as R & FactoryHooks;

  for (const { name } of transitionService._pluginapi._getEvents())
    for (const hook of transitionService.getHooks(name))
      // Readonly in the runtime's types, which assign it once, as the hook registers.
      hook.matchCriteria ??= {};

  return router;
};

// Every router a factory has returned, the one the load checks included, to any strategy from this loaded copy of the package.
const returned = new WeakSet<HeadlessRouter>();

const unused = (router: HeadlessRouter): HeadlessRouter => {
  if (returned.has(router))
    throw new TypeError(
      'createSimulateStrategy: the factory returned a router that was returned before; return a new router from every call',
    );
  returned.add(router);

  return router;
};

/**
 * The strategy `createServerRouter`'s `simulate` loader resolves to, on
 * routers `createRouter` builds. Experimental: names and shape may change.
 *
 * Every call returns a new router, never one it returned before, with a
 * memory location and url rules; the strategy applies the mount's `config`,
 * `urlPattern` plugin, routes, redirects and `setup` to it.
 * On a `ui-router-runtime` router, install `memoryLocationPlugin` and `urlRulesPlugin`, and what the mounts use:
 *
 * - `viewsPlugin` for a `trailingSlash` policy or `urlPattern`;
 * - `customUrlMatchersPlugin` for `urlPattern`;
 * - `resolvesPlugin` and `lazyLoadPlugin` for routes that declare `resolve`
 *   or `lazyLoad`.
 *
 * A state the factory registers itself, or queues for its parent, is guarded as
 * on core, except in the cases the package README lists. One with a `url` goes
 * in `routes` or `setup`: on either router, every 'simulate' mount rejects its
 * requests if the factory registered one, unless it still waits for its parent.
 *
 * A mount whose router fails to build, such as one missing a plugin its
 * routes use, rejects its requests with an error naming the mount; other
 * mounts keep serving. On `ui-router-server/strategies/simulate` such a mount
 * answers the shell.
 *
 * A request whose `setup` hook, or a function in its criteria, throws or
 * rejects is rejected with that error, where `ui-router-server/strategies/simulate`
 * answers the shell. A failed resolve, a hook that returns `false` and a hook
 * that outlasts the settle timeout answer the shell on both.
 *
 * The first call checks the factory as the strategy loads. If it throws, or
 * its router lacks a location or url rules or was returned before, for example
 * to another server router, every 'simulate' mount rejects with that error
 * until you build a new server router.
 *
 * The strategy refuses a router that a factory has returned before, the one
 * from that first call included. A request whose build is refused rejects. A
 * refused `prewarm` build is dropped silently, and requests build their own. A
 * factory that always returns the same router is refused from the first
 * request.
 *
 * A guard may read any field a route declares off the state, such as
 * `state.requiresAuth` or `transition.$to().requiresAuth`, as on core. One that
 * calls a member only core has, such as `state.root()`, throws on a
 * `ui-router-runtime` router without a `ui-router-runtime/compat` location.
 *
 * @param createRouter - builds one router; called once as the strategy loads to check it, then once for each router a mount builds
 * @returns the strategy, to resolve as the loader's `simulateStrategy`
 */
export const createSimulateStrategy = (
  createRouter: () => SimulateRouter,
): SimulateStrategy => ({
  [simulateStrategyBrand]: true,
  createSimulateTier: () => {
    const create = () => withCriteria(unused(checked(createRouter())));
    create();

    return createSimulateTier(
      () => withDeclaredFields(create()),
      ({ base }, error, what) => {
        let thrown = 'an object';

        try {
          thrown = String(error);
        } catch {
          // One with no string form, such as Object.create(null).
        }

        return new Error(
          `createSimulateStrategy: mount '${base}' ${what}: ${thrown}`,
          error === undefined ? undefined : { cause: error },
        );
      },
      asGlobs,
    );
  },
});
