import { Effect, Scope } from 'effect';
import {
  Resolvable,
  ResolvePolicy,
  Transition,
  UIInjector,
  UIRouter,
} from '@uirouter/core';

import { registerScoped } from './transition-runner.js';

/** Options for {@link resolve}. */
export interface ResolveOptions {
  /**
   * Resolve tokens that core resolves before invoking the callback.
   * Declare dependencies on sibling or ancestor resolves here so core orders
   * them and skips this resolve when a dependency fails; read their resolved
   * values via `injector.get<T>(token)`.
   */
  readonly deps?: readonly string[];
  /**
   * Core resolve policy (`when: 'LAZY' | 'EAGER'`, `async: 'WAIT' | 'NOWAIT'`,
   * or a custom async policy function).
   */
  readonly policy?: ResolvePolicy;
}

/**
 * Callback for {@link resolve}. Receives the current `Transition` and a
 * `UIInjector` scoped to the resolve's state and its ancestors.
 */
export type EffectResolveFn<A, E, R> = (
  transition: Transition,
  injector: UIInjector,
) => Effect.Effect<A, E, R>;

function injectorForState(
  router: UIRouter,
  transition: Transition,
  state: string,
): UIInjector {
  // Core treats an empty string as falsy in `transition.injector(state)`, so pass the root StateObject.
  return state === ''
    ? transition.injector(router.stateRegistry.root())
    : transition.injector(state);
}

/**
 * Register a state resolve whose `resolveFn` runs as an Effect on the caller's
 * runtime.
 *
 * Registration lives in the caller's `Scope` and captures the caller's context
 * (services, logger, tracer). Whenever a transition enters `state` (an exact
 * state name, not a glob), an `onCreate` hook attaches a core `Resolvable` for
 * `token` to `state`'s path node — before `onBefore`, `onStart`, `ui-router-otel`'s
 * resolve span wrapper, and core's resolve hooks run. Retained states keep
 * their previously resolved value without re-running, reloads and parameter
 * changes that re-enter `state` re-run fresh, and redirects reuse resolved
 * values on matching entering nodes.
 *
 * Declare other resolve tokens this resolve depends on in `options.deps` and
 * read them from the `injector` argument via `injector.get<T>(token)` (or
 * `injector.getAsync<T>(token)` for dynamic lookups). Both plain core resolves
 * and other Effect resolves interoperate in either direction.
 *
 * When the transition is superseded, aborted (`transition.abort()` or a hook
 * returning `false`), redirected away, fails on a sibling resolve, or when
 * `router.dispose()` or caller `Scope.close` runs while the resolve is in
 * flight, its fiber is interrupted promptly and finalizers run. Failures in `E`
 * and defects reject the transition with `RejectType.ERROR` whose `detail` is
 * the Effect `Cause`.
 *
 * Adds no spans of its own so `Effect.withSpan` composes cleanly without
 * duplicating `ui-router-otel` resolve spans.
 *
 * @example
 * ```ts
 * import { Effect } from 'effect';
 * import type { UIRouter } from '@uirouter/core';
 * import { resolve } from 'ui-router-effect';
 *
 * declare const router: UIRouter;
 * declare const loadMessages: (folder: string) => Effect.Effect<readonly string[]>;
 *
 * const program = Effect.scoped(
 *   Effect.all([
 *     resolve(router, 'inbox', 'messages', (transition) =>
 *       loadMessages(String(transition.params().folder)),
 *     ),
 *     resolve(
 *       router,
 *       'inbox.message',
 *       'firstMessage',
 *       (_transition, injector) =>
 *         Effect.sync(() => injector.get<readonly string[]>('messages')[0]),
 *       { deps: ['messages'] },
 *     ),
 *   ]),
 * );
 * ```
 */
export function resolve<A, E, R>(
  router: UIRouter,
  state: string,
  token: string,
  resolveFn: EffectResolveFn<A, E, R>,
  options?: ResolveOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  return registerScoped<R>(router, 'Resolve scope closed', (runner) => {
    const deps = ['$transition$', ...(options?.deps ?? [])];

    // SAFETY: core hook registrations return their deregister fn, typed `Function`.
    return router.transitionService.onCreate(
      { entering: (enteringState) => enteringState?.name === state },
      (transition: Transition) => {
        const resolvable = new Resolvable(
          token,
          (trans: Transition) => {
            const injector = injectorForState(router, trans, state);

            return runner.run(
              trans,
              Effect.suspend(() => resolveFn(trans, injector)),
              (value) => value,
              resolvable,
            );
          },
          deps,
          options?.policy,
        );

        transition.addResolvable(resolvable, state);
      },
    ) as () => void;
  });
}
