import type { RouteSnapshot } from '@repo/route-snapshot';

/**
 * Typed route snapshots, filled in by module augmentation. Empty, the
 * snapshot is {@link RouteSnapshot}, as it always has been; nothing here
 * emits JavaScript.
 *
 * An app or a registry such as `ui-router-registry` fills it in. Declare either
 * member or both, without `?`; an optional one is ignored:
 *
 * - `snapshot`: the type `routeRef`'s ref holds, a typed view of
 *   {@link RouteSnapshot} whose `includes(name)` narrows `current` and
 *   `params`.
 * - `transition`: the type of the snapshot's `transition`, with or without a
 *   `snapshot` member. An app declares its router's own `Transition`, or
 *   `ResolveTransition` to read resolves from it, and needs no cast. Nothing
 *   checks the type against the router, or that it is a transition at all: a
 *   wrong one is an error only where the snapshot is used.
 *
 * ```ts
 * declare module 'ui-router-effect' {
 *   interface RouteTypes {
 *     snapshot: AppRouteSnapshot;
 *   }
 * }
 * ```
 *
 * @example
 * Read a resolve from the settled route, on either router:
 *
 * ```ts nocheck
 * import { Effect, SubscriptionRef } from 'effect';
 * import {
 *   type ResolveTransition,
 *   routeRef,
 *   type RouteRefRouter,
 * } from 'ui-router-effect';
 *
 * declare module 'ui-router-effect' {
 *   interface RouteTypes {
 *     transition: ResolveTransition;
 *   }
 * }
 *
 * declare const router: RouteRefRouter;
 *
 * export const messages = Effect.map(
 *   SubscriptionRef.get(routeRef(router)),
 *   (route) => route.transition?.injector().get<string[]>('messages'),
 * );
 * ```
 *
 * @category types
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- filled in by module augmentation
export interface RouteTypes {}

type DeclaredSnapshot = RouteTypes extends {
  /** The filled-in snapshot type. */
  snapshot: infer S;
}
  ? S
  : RouteSnapshot;

// Distributes, so a union of snapshots stays one.
type WithTransition<S, T> = S extends unknown
  ? Omit<S, 'transition'> & {
      /** The transition that produced this snapshot; `undefined` before the first. */
      readonly transition: T | undefined;
    }
  : never;

/**
 * The route snapshot as {@link RouteTypes} types it: its `snapshot` member,
 * or {@link RouteSnapshot} until it is filled in, with `transition` typed by
 * its `transition` member, if it has one.
 *
 * @category types
 */
export type TypedRouteSnapshot = RouteTypes extends {
  /** The filled-in transition type. */
  transition: infer T;
}
  ? WithTransition<DeclaredSnapshot, T>
  : DeclaredSnapshot;
