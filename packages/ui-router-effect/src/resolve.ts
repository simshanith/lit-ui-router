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

// Core's `nowait.forEach(getResult)` drops `r.get(subContext, trans).then(...)` without a rejection handler.
function neutralizeDroppedNowaitThen(resolvable: Resolvable): void {
  const origGet = resolvable.get.bind(resolvable);

  resolvable.get = (resolveContext, trans) => {
    const promise = origGet(resolveContext, trans);

    if (!trans || resolveContext.getPolicy(resolvable).async !== 'NOWAIT') {
      return promise;
    }

    const thenable: PromiseLike<unknown> = {
      then(onFulfilled, onRejected) {
        const derived = promise.then(onFulfilled, onRejected);

        if (!onRejected) derived.catch(() => {});

        return derived;
      },
    };

    // SAFETY: core's `resolvePath` only invokes `.then(...)` and `Promise.all` accepts any `PromiseLike`.
    return thenable as Promise<unknown>;
  };
}

/**
 * Register a state resolve whose `resolveFn` runs as an Effect on the caller's
 * runtime.
 *
 * Registration lives in the caller's `Scope` and captures the caller's context
 * (services, logger, tracer) without any registration-time parent span.
 * Whenever a transition enters `state` (a non-empty exact state name, not a
 * glob or the root state `''`), an `onCreate` hook attaches a core `Resolvable`
 * for `token` to `state`'s path node — before `onBefore`, `onStart`,
 * `ui-router-otel`'s resolve span wrapper, and core's resolve hooks run.
 * Retained states keep their previously resolved value without re-running,
 * reloads and parameter changes that re-enter `state` re-run fresh, and
 * redirects reuse resolved values on matching entering nodes.
 *
 * If `state` already declares a resolve with the same `token`, the Effect
 * resolve replaces that declared resolve for matching transitions. Because the
 * resolvable attaches in `onCreate`, a registration made while a transition is
 * already in flight does not apply to that transition.
 *
 * Declare other resolve tokens this resolve depends on in `options.deps` and
 * read them from the `injector` argument via `injector.get<T>(token)` (or
 * `injector.getAsync<T>(token)` for dynamic lookups). Both plain core resolves
 * and other Effect resolves interoperate in either direction.
 *
 * When an in-flight transition is superseded, aborted (`transition.abort()` or
 * a hook returning `false`), redirected away, fails on a sibling resolve, or
 * when `router.dispose()` or caller `Scope.close` runs while the resolve is in
 * flight, interruption starts and the resolve rejects promptly; finalizers run
 * in the background and may still be finishing as the next transition proceeds
 * (closing the caller's `Scope` still awaits its in-flight fibers and
 * finalizers). A committed `NOWAIT` resolve stays alive across later
 * transitions that retain `state` and is cancelled — rejecting its promise so
 * awaiting views never hang — when a successful transition exits `state`, on
 * `router.dispose()`, or when the registration `Scope` closes. Failures in `E`
 * and defects reject with `RejectType.ERROR` whose `detail` is the Effect
 * `Cause`.
 *
 * Adds no spans of its own and strips any registration-time parent span, so
 * `Effect.withSpan` inside `resolveFn` starts with no inherited registration
 * span.
 *
 * @example
 * ```ts
 * import { Effect, Layer, ManagedRuntime } from 'effect';
 * import type { UIRouter } from '@uirouter/core';
 * import { resolve } from 'ui-router-effect';
 *
 * declare const router: UIRouter;
 * declare const loadMessages: (folder: string) => Effect.Effect<readonly string[]>;
 *
 * const resolvesLayer = Layer.effectDiscard(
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
 *
 * // ManagedRuntime builds layers lazily; run once to attach the resolves.
 * const runtime = ManagedRuntime.make(resolvesLayer);
 * void runtime.runPromise(Effect.void);
 * ```
 */
export function resolve<A, E, R, S extends string = string>(
  router: UIRouter,
  state: S extends '' ? never : S,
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
            const injector = trans.injector(state);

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

        neutralizeDroppedNowaitThen(resolvable);
        transition.addResolvable(resolvable, state);
      },
    ) as () => void;
  });
}
