import { type Context, Effect } from 'effect';
import {
  effectResolve,
  type ResolveInjector,
  type ResolveTransition,
  type RouterTransition,
} from 'ui-router-effect';

/** Declare a resolve whose value is the service `key`; the key's id is the resolve token. */
export const provideResolve = <I, S, E, R>(
  key: Context.Key<I, S>,
  load: (transition: ResolveTransition) => Effect.Effect<S, E, R>,
) => effectResolve(key.key, load);

/** Like `provideResolve`, for a child state: `load` may ask for `parent`, a service an ancestor state resolves. */
export const provideResolveFrom = <PI, PS, I, S, E, R>(
  parent: Context.Key<PI, PS>,
  key: Context.Key<I, S>,
  load: (transition: ResolveTransition) => Effect.Effect<S, E, R>,
) =>
  effectResolve(
    key.key,
    (transition, injector) =>
      load(transition).pipe(
        Effect.provideService(parent, readResolve(injector, parent)),
      ),
    { deps: [parent.key] },
  );

/** Read a resolved service from an injector, typed by its key. */
export const readResolve = <I, S>(
  injector: ResolveInjector,
  key: Context.Key<I, S>,
): S => injector.get<S>(key.key);

/** The injector of a settled transition. */
export const settledInjector = (
  transition: RouterTransition,
): ResolveInjector =>
  // SAFETY: a route snapshot types its transition as RouterTransition, which has no injector; resolvesPlugin gives every transition one.
  (transition as ResolveTransition).injector();
