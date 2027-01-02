import { Effect } from 'effect';

import type {
  EffectResolveLiteral,
  InjectorOf,
  ResolveInjector,
  ResolveTransition,
} from './hook-types.js';
import {
  effectResolve,
  type EffectResolveFn,
  type ResolveOptions,
} from './resolve.js';

/**
 * An Effect service key: the members Effect 4's `Context.Key` and Effect 3's
 * `Context.Tag` share. A class made with `Context.Service` or `Context.Tag` is
 * one.
 *
 * @experimental
 */
export interface ServiceKey<Identifier = unknown, Service = unknown> {
  /** The key's id, which {@link provideResolve} uses as the resolve token. */
  readonly key: string;
  /** The type of the service's value; Effect sets it for the compiler alone. */
  readonly Service: Service;
  /** What an Effect that needs the service requires; Effect sets it for the compiler alone. */
  readonly Identifier: Identifier;
}

/** The identifier of the one service `P` names, or `never` when its type is a union of keys or does not say which. */
type ProvidedBy<P extends ServiceKey> = unknown extends P['Identifier']
  ? never
  : (P extends unknown ? (key: P) => void : never) extends (
        key: infer One,
      ) => void
    ? [P] extends [One]
      ? P['Identifier']
      : never
    : never;

/**
 * Options for {@link provideResolve}.
 *
 * @experimental
 */
export interface ProvideResolveOptions<
  P extends ServiceKey = ServiceKey,
> extends ResolveOptions {
  /**
   * A service that the same state or an ancestor provides with
   * {@link provideResolve}. The router resolves it first, and `load` can then
   * ask for it as a service. It is one key, other than the one being declared;
   * `load` still requires the service when the type is a union of keys or a
   * plain {@link ServiceKey}. Nothing checks that one of those states declares
   * it: when none does, the navigation fails with an error that names the key.
   * Nor do the types see that a `parent` may be `undefined`, so pass it
   * unconditionally.
   */
  readonly parent?: P;
}

/**
 * Declare a state resolve under an Effect service key: {@link effectResolve}
 * with the key's id as the token and the key's service as the type of the
 * value. {@link readResolve} reads it back by the same key.
 *
 * It is a literal for a state declaration's `resolve` array, which
 * {@link declaredResolves} runs, and {@link ResolveRequirementsOf} reads the
 * services `load` needs from it. With `options.parent`, `load` may ask for a
 * service that the same state or an ancestor provides; the literal then no
 * longer requires that service. Read a second resolve from `load`'s
 * `injector` argument, and list its `key` in `options.deps`.
 *
 * It does not provide the service to the app's runtime: only a `load` that
 * names the key as its `parent` can ask for it. Two keys with the same id are
 * the same token, as they are the same service to Effect.
 *
 * @experimental
 *
 * @example
 * ```ts
 * import { Context, Effect, Layer } from 'effect';
 * import type { UIRouter } from '@uirouter/core';
 * import {
 *   declaredResolves,
 *   provideResolve,
 *   type ResolveRequirementsOf,
 * } from 'ui-router-effect';
 *
 * interface Star {
 *   readonly id: string;
 * }
 *
 * class Catalog extends Context.Service<Catalog, readonly Star[]>()(
 *   'app/Catalog',
 * ) {}
 *
 * class OpenStar extends Context.Service<OpenStar, Star | undefined>()(
 *   'app/OpenStar',
 * ) {}
 *
 * declare const router: UIRouter;
 * declare const fetchStars: Effect.Effect<readonly Star[]>;
 *
 * const stars = {
 *   name: 'stars',
 *   url: '/stars',
 *   resolve: [provideResolve(Catalog, () => fetchStars)],
 * };
 * const star = {
 *   name: 'stars.star',
 *   url: '/:starId',
 *   resolve: [
 *     provideResolve(
 *       OpenStar,
 *       (transition) =>
 *         Effect.map(Catalog, (catalog) =>
 *           catalog.find(({ id }) => id === transition.params().starId),
 *         ),
 *       { parent: Catalog },
 *     ),
 *   ],
 * };
 * const states = [stars, star] as const;
 *
 * states.forEach((state) => router.stateRegistry.register(state));
 *
 * export const resolvesLayer = Layer.effectDiscard(
 *   declaredResolves<ResolveRequirementsOf<typeof states>>(router),
 * );
 * ```
 */
export function provideResolve<
  K extends ServiceKey,
  E,
  R,
  P extends ServiceKey = never,
  TTransition extends ResolveTransition = ResolveTransition,
>(
  key: K,
  load: EffectResolveFn<
    K['Service'],
    E,
    R,
    TTransition,
    InjectorOf<TTransition>
  >,
  options?: ProvideResolveOptions<P>,
): EffectResolveLiteral<Exclude<R, ProvidedBy<P>>> {
  const parent = options?.parent;

  return effectResolve(
    key.key,
    (transition: TTransition, injector) => {
      const loading = load(transition, injector);

      // SAFETY: a ServiceKey is an Effect key of the installed major; without one known parent, `ProvidedBy` is `never` and excludes nothing.
      return (
        parent
          ? Effect.flatMap(
              // `get` returns the promise of a NOWAIT resolve.
              Effect.promise(() =>
                Promise.resolve(readResolve(injector, parent)),
              ),
              (value) =>
                Effect.provideService(loading, parent as never, value as never),
            )
          : loading
      ) as Effect.Effect<K['Service'], E, Exclude<R, ProvidedBy<P>>>;
    },
    parent
      ? { ...options, deps: [parent.key, ...(options.deps ?? [])] }
      : options,
  );
}

/**
 * Read a resolve that {@link provideResolve} declared, typed by its key. It is
 * `injector.get(key.key)`, for a `WAIT` resolve that has finished.
 *
 * The key gives the type and nothing checks the rest: where no state on the
 * injector's path declares the key, it returns what the router returns for an
 * unknown token, which is usually `undefined`. For a `NOWAIT` resolve the
 * router returns a promise; read one with `injector.getAsync(key.key)`.
 *
 * To read from a route snapshot, declare the type of its `transition` in
 * {@link "ui-router-effect"!RouteTypes | RouteTypes}, and pass
 * `snapshot.transition.injector()`. Undeclared, the type has no `injector()`,
 * unless `ui-router-registry/effect` fills it in with `@uirouter/core`
 * installed, and the transition needs a cast to your router's `Transition`.
 *
 * @experimental
 *
 * @example
 * ```ts
 * import { Context } from 'effect';
 * import type { Transition } from '@uirouter/core';
 * import { readResolve } from 'ui-router-effect';
 *
 * class Catalog extends Context.Service<Catalog, readonly string[]>()(
 *   'app/Catalog',
 * ) {}
 *
 * export const starCount = (transition: Transition): number =>
 *   readResolve(transition.injector(), Catalog).length;
 * ```
 */
export function readResolve<K extends ServiceKey>(
  injector: ResolveInjector,
  key: K,
): K['Service'] {
  return injector.get<K['Service']>(key.key);
}
