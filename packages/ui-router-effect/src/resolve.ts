import { Effect } from 'effect';
import type { Scope } from 'effect';

import type { RouterTransition } from '@repo/router-types';

import type {
  EffectResolvePolicy,
  InjectorOf,
  ResolveInjector,
  ResolveResolvable,
  ResolveRouter,
  ResolveTransition,
  ResolveTransitionOf,
} from './hook-types.js';
import { registerScoped } from './transition-runner.js';

/** Options for {@link resolve}. */
export interface ResolveOptions {
  /**
   * Resolve tokens that the router resolves before invoking the callback.
   * Declare dependencies on sibling or ancestor resolves here so the router
   * orders them and skips this resolve when a dependency fails; read their
   * resolved values via `injector.get<T>(token)`.
   */
  readonly deps?: readonly string[];
  /**
   * Resolve policy (`when: 'LAZY' | 'EAGER'`, `async: 'WAIT' | 'NOWAIT'`, or a
   * custom async policy function).
   */
  readonly policy?: EffectResolvePolicy;
}

/**
 * Callback for {@link resolve}. Receives the current `Transition` and a
 * `UIInjector` scoped to the resolve's state and its ancestors.
 */
export type EffectResolveFn<
  A,
  E,
  R,
  TTransition extends RouterTransition = ResolveTransition,
  TInjector extends ResolveInjector = ResolveInjector,
> = (transition: TTransition, injector: TInjector) => Effect.Effect<A, E, R>;

interface ResolvableSlot {
  current: ResolveResolvable | undefined;
}

interface RuntimeResolveCapability {
  readonly _buildResolvables?: unknown;
  readonly _resolveContext?: unknown;
}

// Coupled to `ui-router-runtime`'s private `_buildResolvables` / `_resolveContext` fields (`_resolveContext` is set only while `resolvesPlugin` is installed).
function assertResolvesAvailable(router: ResolveRouter): void {
  // SAFETY: probing optional internal fields that `ui-router-runtime` attaches to its `UIRouter` instances.
  const runtimeRouter = router as ResolveRouter & RuntimeResolveCapability;

  if ('_buildResolvables' in runtimeRouter && !runtimeRouter._resolveContext) {
    throw new Error(
      "ui-router-effect's `resolve()` requires UI-Router's resolve subsystem. On `ui-router-runtime`, install `resolvesPlugin` from `ui-router-runtime/resolves`.",
    );
  }
}

// Core's `nowait.forEach(getResult)` drops `r.get(subContext, trans).then(...)` without a rejection handler.
function neutralizeDroppedNowaitThen(
  resolvable: ResolveResolvable,
  onNowait: () => void,
): void {
  const origGet = resolvable.get.bind(resolvable);

  resolvable.get = (resolveContext, trans) => {
    const isNowait = resolveContext.getPolicy(resolvable).async === 'NOWAIT';

    if (isNowait) onNowait();

    const promise = origGet(resolveContext, trans);

    if (!trans || !isNowait) {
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
 * Requires a router whose transitions provide UI-Router's resolve subsystem
 * (`injector` and `addResolvable`): `@uirouter/core`'s `UIRouter` and
 * `ui-router-runtime`'s `UIRouter` with `resolvesPlugin`
 * (`ui-router-runtime/resolves`) both satisfy {@link ResolveRouter}. On
 * `ui-router-runtime`, `resolvesPlugin` must be installed before `resolve(...)`
 * is registered: registering first fails at registration time with a defect
 * (an `Error` naming `resolvesPlugin` from `ui-router-runtime/resolves`, not a
 * typed error in `E`), even if the plugin is installed before the first
 * navigation.
 *
 * Registration lives in the caller's `Scope` and captures the caller's context
 * (services, logger, tracer) without any registration-time parent span.
 * Whenever a transition enters `state` (a non-empty exact state name, not a
 * glob or the root state `''`), an `onCreate` hook attaches a resolvable for
 * `token` to `state`'s path node — before `onBefore`, `onStart`,
 * `ui-router-otel`'s resolve span wrapper, and the router's resolve hooks run.
 * Retained states keep their previously resolved value without re-running,
 * reloads and parameter changes that re-enter `state` re-run fresh, and
 * redirects reuse resolved values on matching entering nodes.
 *
 * If `state` already declares a resolve with the same `token`, the Effect
 * resolve replaces that declared resolve for matching transitions. If multiple
 * Effect `resolve(...)` registrations target the same `state` and `token`, the
 * last registration wins; closing the later registration's `Scope` lets an
 * earlier still-active registration take effect on subsequent transitions.
 * Because the resolvable attaches in `onCreate`, a registration made while a
 * transition is already in flight does not apply to that transition.
 *
 * Declare other resolve tokens this resolve depends on in `options.deps` and
 * read them from the `injector` argument via `injector.get<T>(token)` (or
 * `injector.getAsync<T>(token)` for dynamic lookups). Both plain core resolves
 * and other Effect resolves interoperate in either direction.
 *
 * When an in-flight transition is superseded (for an unstarted `BEFORE`-phase
 * transition, only once its Effect hook or resolve is already in flight),
 * aborted (`transition.abort()` or a hook returning `false`), redirected away,
 * fails on a sibling resolve, or when `router.dispose()` or caller
 * `Scope.close` runs while the resolve is in flight, interruption starts and
 * the resolve settles promptly; finalizers run in the background and may still
 * be finishing as the next transition proceeds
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
 * import { resolve, type ResolveRouter } from 'ui-router-effect';
 *
 * declare const router: ResolveRouter;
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
export function resolve<
  TRouter extends ResolveRouter,
  A,
  E,
  R,
  S extends string = string,
>(
  router: TRouter,
  state: S extends '' ? never : S,
  token: string,
  resolveFn: EffectResolveFn<
    A,
    E,
    R,
    ResolveTransitionOf<TRouter>,
    InjectorOf<ResolveTransitionOf<TRouter>>
  >,
  options?: ResolveOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  // SAFETY: the router delivers its own concrete transition and injector instances.
  const runResolve = resolveFn as EffectResolveFn<A, E, R>;

  return Effect.suspend(() => {
    assertResolvesAvailable(router);

    return registerScoped<R>(router, 'Resolve scope closed', (runner) => {
      const deps = ['$transition$', ...(options?.deps ?? [])];

      // SAFETY: core hook registrations return their deregister fn, typed `Function`.
      return router.transitionService.onCreate(
        { entering: (enteringState) => enteringState?.name === state },
        (transition) => {
          // SAFETY: `TRouter extends ResolveRouter` guarantees its transitions satisfy `ResolveTransition`.
          const resolveTransition = transition as ResolveTransition;

          const resolvableSlot: ResolvableSlot = {
            current: undefined,
          };

          let isNowait = false;

          resolveTransition.addResolvable(
            {
              token,
              resolveFn: (trans: ResolveTransition) => {
                const injector = trans.injector(state);

                return runner.run(
                  trans,
                  isNowait ? 'nowait-resolve' : 'wait-resolve',
                  Effect.suspend(() => runResolve(trans, injector)),
                  (value) => value,
                  resolvableSlot.current,
                );
              },
              deps,
              policy: options?.policy,
            },
            state,
          );

          const node = resolveTransition
            .treeChanges('to')
            .find((each) => each.state.name === state)!;

          // `addResolvable` replaces same-token entries on `node` and appends the new resolvable last.
          resolvableSlot.current = node.resolvables!.at(-1)!;

          neutralizeDroppedNowaitThen(resolvableSlot.current, () => {
            isNowait = true;
          });
        },
      ) as () => void;
    });
  });
}
