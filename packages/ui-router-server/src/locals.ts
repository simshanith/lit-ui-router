// Per-request locals for a 'simulate' mount's hooks: bound to each transition, never to the router.

import { sharedWeakMap } from './delegate-registry.ts';
import type { SimulateTransition } from './mount-hooks.ts';

/**
 * What a host knows about a request that the url doesn't carry, such as
 * whether it is signed in, as SvelteKit's and Astro's `locals`. Empty here:
 * augment it with the fields your hooks read. It exists only on the server.
 *
 * @example
 * ```ts
 * declare module 'ui-router-server' {
 *   interface Locals {
 *     authenticated: boolean;
 *   }
 * }
 * ```
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- hosts augment it
export interface Locals {}

/** Options for {@link index!ServerRouter.resolve | resolve}. */
export interface ResolveOptions {
  /**
   * The request's {@link Locals}, read only for a 'simulate' mount with
   * {@link index!MountConfig.setup | setup}, and only for a url that needs a
   * transition: a delegate or response url answers without calling it.
   * It's awaited before the transition starts, so its I/O doesn't count
   * toward the settle timeout. Its hooks read them with {@link locals}. A
   * throw or rejection reaches the caller.
   */
  locals?: () => Locals | Promise<Locals>;
}

// Keyed by transition; a redirect is found through its redirectedFrom() chain.
const bound = sharedWeakMap<SimulateTransition, Locals>(
  'ui-router-server/locals',
);

/**
 * Binds a request's locals to a transition.
 *
 * @internal
 */
export const bindLocals = (
  transition: SimulateTransition,
  value: Locals,
): void => {
  bound.set(transition, value);
};

/**
 * The {@link Locals} of the request a transition replays, from
 * {@link ResolveOptions.locals}: call it in a hook a 'simulate' mount's
 * {@link index!MountConfig.setup | setup} registers. A redirected transition
 * reads its original's. `undefined` when the request carried none, as under
 * `prerender`, or when the transition didn't come from `resolve`.
 *
 * @param transition - the transition a hook received
 *
 * @example
 * ```ts
 * import { locals } from 'ui-router-server';
 * import type { MountConfig } from 'ui-router-server';
 *
 * declare module 'ui-router-server' {
 *   interface Locals {
 *     authenticated: boolean;
 *   }
 * }
 *
 * const app: MountConfig = {
 *   routes: [
 *     { name: 'login', url: '/login' },
 *     { name: 'inbox', url: '/inbox', data: { requiresAuth: true } },
 *   ],
 *   strategy: 'simulate',
 *   setup(router) {
 *     router.transitionService.onBefore(
 *       { to: (state) => Boolean((state?.data as { requiresAuth?: boolean } | undefined)?.requiresAuth) },
 *       (transition) =>
 *         locals(transition)?.authenticated
 *           ? undefined
 *           : transition.router.stateService.target('login', undefined, { location: false }),
 *       { priority: 10 },
 *     );
 *   },
 * };
 * ```
 */
export function locals(transition: SimulateTransition): Locals | undefined {
  for (
    let current: SimulateTransition | null = transition;
    current !== null;
    current = current.redirectedFrom()
  ) {
    if (bound.has(current)) return bound.get(current);
  }

  return undefined;
}
