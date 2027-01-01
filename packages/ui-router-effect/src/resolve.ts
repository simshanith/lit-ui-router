import { Effect } from 'effect';
import type { Scope } from 'effect';

import type { RouterTransition } from '@repo/router-types';

import type {
  EffectResolveLiteral,
  EffectResolvePolicy,
  InjectorOf,
  ResolveInjector,
  ResolveResolvable,
  ResolveRouter,
  ResolveTransition,
  ResolveTransitionOf,
} from './hook-types.js';
import {
  isCancellation,
  registerScoped,
  type ScopedRunner,
} from './transition-runner.js';

/** Options for {@link resolve} and {@link effectResolve}. */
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

        // An unconsumed cancellation stays quiet; a failure is reported as core reports one.
        if (!onRejected) {
          // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a promise rejection reason
          derived.catch((reason: unknown) => {
            if (!isCancellation(reason)) throw reason;
          });
        }

        return derived;
      },
    };

    // SAFETY: core's `resolvePath` only invokes `.then(...)` and `Promise.all` accepts any `PromiseLike`.
    return thenable as Promise<unknown>;
  };
}

// Attaches `runResolve` to `state`'s node on `transition`, replacing any resolvable there with the same token.
function attachResolvable<A, E, R>(
  runner: ScopedRunner<R>,
  transition: ResolveTransition,
  state: string,
  token: string,
  runResolve: EffectResolveFn<A, E, R>,
  options: ResolveOptions | undefined,
): ResolveResolvable {
  const resolvableSlot: ResolvableSlot = {
    current: undefined,
  };

  let isNowait = false;

  transition.addResolvable(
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
      deps: ['$transition$', ...(options?.deps ?? [])],
      ...(options?.policy && { policy: options.policy }),
    },
    state,
  );

  const node = transition
    .treeChanges('to')
    .find((each) => each.state.name === state)!;

  // `addResolvable` replaces same-token entries on `node` and appends the new resolvable last.
  resolvableSlot.current = node.resolvables!.at(-1)!;

  neutralizeDroppedNowaitThen(resolvableSlot.current, () => {
    isNowait = true;
  });

  return resolvableSlot.current;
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
 * When an in-flight transition is superseded,
 * aborted (`transition.abort()` or a hook returning `false`), redirected away,
 * fails on a sibling resolve, or when `router.dispose()` or caller
 * `Scope.close` runs while the resolve is in flight, interruption starts and
 * the resolve settles promptly; finalizers run in the background and may still
 * be finishing as the next transition proceeds
 * (closing the caller's `Scope` still awaits its in-flight fibers and
 * finalizers). A committed `NOWAIT` resolve stays alive across later
 * transitions that retain `state` and is cancelled — rejecting its promise so
 * awaiting views never hang — once a successful transition has left `state`
 * and no navigation still in its hooks is retaining or exiting `state`, on
 * `router.dispose()`, or when the registration `Scope` closes.
 *
 * A failure in `E` rejects the resolve with the value the Effect failed with,
 * and a defect or a synchronous throw with the value it died with:
 * `resolvable.promise` and `injector.getAsync(token)` reject with that value,
 * and a transition waiting on the resolve rejects with `RejectType.ERROR` and
 * the value as `detail`. {@link causeOf} reads the Effect `Cause` back from
 * it. A failure that is itself a router `Rejection` is wrapped, as in
 * {@link onBefore}.
 *
 * A cancelled resolve rejects with the router's own `Rejection`: superseded
 * or aborted, or the one its transition failed with. So the router skips the
 * resolves that depend on it, `getAsync` rejects with that rejection, and a
 * transition waiting on the resolve stays a cancellation. A `WAIT` resolve
 * that its `Scope` closing cancels, or that interrupts itself, also aborts
 * its transition, so a plain hook that swallows the rejection does not carry
 * the navigation on. A resolve read by an `onBefore` hook is not cancelled by
 * a newer navigation. The router drops its own `.then` on
 * a `NOWAIT` resolve: a cancellation there stays quiet, and a failure nothing
 * else handles is reported as an unhandled rejection, as the router reports
 * one from a plain `NOWAIT` resolve.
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
      // SAFETY: core hook registrations return their deregister fn, typed `Function`.
      return router.transitionService.onCreate(
        { entering: (enteringState) => enteringState?.name === state },
        (transition) => {
          attachResolvable(
            runner,
            // SAFETY: `TRouter extends ResolveRouter` guarantees its transitions satisfy `ResolveTransition`.
            transition as ResolveTransition,
            state,
            token,
            runResolve,
            options,
          );
        },
      ) as () => void;
    });
  });
}

interface DeclaredResolve {
  readonly resolveFn: EffectResolveFn<unknown, unknown, unknown>;
  readonly options: ResolveOptions | undefined;
}

// Keyed by each literal's own `resolveFn`, which both cores copy onto the resolvables they build from it.
const declaredResolveFns = new WeakMap<object, DeclaredResolve>();

/**
 * Declare a state resolve whose `resolveFn` runs as an Effect: a
 * resolvable literal for a state declaration's `resolve` array, where
 * {@link resolve} registers by state name from outside the state table.
 *
 * The literal only declares. {@link declaredResolves} runs it: while one of
 * its registrations is open on the router, every transition that enters the
 * declaring state runs `resolveFn(transition, injector)` on that
 * registration's context, with the cancellation, failure and `NOWAIT`
 * behaviour of {@link resolve}. With none open, the resolve fails and the
 * transition rejects with `RejectType.ERROR`, its `detail` an `Error` naming
 * `declaredResolves`.
 *
 * The literal's type records the services `resolveFn`'s Effect needs, for
 * {@link ResolveRequirementsOf} to read. Check the state with `satisfies
 * StateDeclaration`: an annotation forgets them.
 *
 * `options.deps` and `options.policy` are the literal's `deps` and `policy`,
 * so the state table and `router.stateRegistry` show the resolve as they show
 * any other. Annotate the `transition` parameter to work with the router's
 * concrete `Transition`; unannotated, it is the structural
 * {@link ResolveTransition}.
 *
 * @example
 * ```ts
 * import { Effect, Layer } from 'effect';
 * import type { StateDeclaration, UIRouter } from '@uirouter/core';
 * import {
 *   declaredResolves,
 *   effectResolve,
 *   type ResolveRequirementsOf,
 * } from 'ui-router-effect';
 *
 * declare const router: UIRouter;
 * declare const loadMessages: (folder: string) => Effect.Effect<readonly string[]>;
 *
 * const inbox = {
 *   name: 'inbox',
 *   url: '/inbox/:folder',
 *   resolve: [
 *     effectResolve('messages', (transition) =>
 *       loadMessages(String(transition.params().folder)),
 *     ),
 *   ],
 * } satisfies StateDeclaration;
 *
 * router.stateRegistry.register(inbox);
 *
 * export const resolvesLayer = Layer.effectDiscard(
 *   declaredResolves<ResolveRequirementsOf<[typeof inbox]>>(router),
 * );
 * ```
 */
export function effectResolve<
  A,
  E,
  R,
  TTransition extends ResolveTransition = ResolveTransition,
>(
  token: string,
  resolveFn: EffectResolveFn<A, E, R, TTransition, InjectorOf<TTransition>>,
  options?: ResolveOptions,
): EffectResolveLiteral<R> {
  const placeholder = (): never => {
    throw new Error(
      `ui-router-effect's \`effectResolve('${token}')\` ran with no \`declaredResolves(router)\` registration open on its router.`,
    );
  };

  declaredResolveFns.set(placeholder, {
    // SAFETY: the router delivers its own concrete transition and injector instances.
    resolveFn: resolveFn as DeclaredResolve['resolveFn'],
    options,
  });

  return {
    token,
    resolveFn: placeholder,
    deps: [...(options?.deps ?? [])],
    ...(options?.policy && { policy: options.policy }),
  };
}

/**
 * Run the router's {@link effectResolve} declarations as Effects on the
 * caller's runtime.
 *
 * Registration lives in the caller's `Scope` and captures the caller's
 * context, as {@link resolve} does. While it is open, an `onCreate` hook
 * binds every `effectResolve` literal on the states a transition enters;
 * closing the `Scope` unbinds them for later transitions and interrupts the
 * ones in flight. A transition already in flight when the registration opens
 * is not bound. When more than one registration is open, the one registered
 * last binds, as with {@link resolve}.
 *
 * `R` is the services the declared Effects need. Read it from the states, and
 * the registration requires every one of them:
 * `declaredResolves<ResolveRequirementsOf<typeof states>>(router)`. A service
 * that nothing provides is then a type error where the Effect runs. One that
 * a parent state's resolve supplies is provided inside the child's
 * `resolveFn`, with `Effect.provideService`; left out, it is required here
 * too. Keep the argument where no state needs a service yet, so that a later
 * one is checked. Left off or written by hand, `R` is not checked against the
 * declarations, and a missing service fails the resolve that asks for it, as
 * a defect. Lazy-loaded states the type does not list are bound all the same.
 *
 * Requires the same router as {@link resolve}: on `ui-router-runtime`,
 * install `resolvesPlugin` first.
 *
 * @example
 * ```ts
 * import { Effect, Layer, ManagedRuntime } from 'effect';
 * import {
 *   declaredResolves,
 *   effectResolve,
 *   type ResolveRequirementsOf,
 * } from 'ui-router-effect';
 * import type { UIRouter } from '@uirouter/core';
 *
 * declare const router: UIRouter;
 * declare const loadMessages: Effect.Effect<readonly string[]>;
 *
 * const home = { name: 'home', url: '/' };
 * const inbox = {
 *   name: 'inbox',
 *   url: '/inbox',
 *   resolve: [effectResolve('messages', () => loadMessages)],
 * };
 * const states = [home, inbox] as const;
 *
 * states.forEach((state) => router.stateRegistry.register(state));
 *
 * const runtime = ManagedRuntime.make(
 *   Layer.effectDiscard(
 *     declaredResolves<ResolveRequirementsOf<typeof states>>(router),
 *   ),
 * );
 *
 * // ManagedRuntime builds layers lazily; run once to bind the declarations.
 * void runtime.runPromise(Effect.void);
 * ```
 */
// Defaults to what the result needs anyway: with `never`, lint would ask to drop a `ResolveRequirementsOf` that is `never` so far.
export function declaredResolves<R = Scope.Scope>(
  router: ResolveRouter,
): Effect.Effect<void, never, Scope.Scope | R> {
  return Effect.suspend(() => {
    assertResolvesAvailable(router);

    return registerScoped<R>(router, 'Resolve scope closed', (runner) => {
      // SAFETY: core hook registrations return their deregister fn, typed `Function`.
      return router.transitionService.onCreate({}, (transition) => {
        // SAFETY: a `ResolveRouter`'s transitions satisfy `ResolveTransition`.
        const resolveTransition = transition as ResolveTransition;

        for (const node of resolveTransition.treeChanges('entering')) {
          for (const resolvable of [...node.resolvables!]) {
            const declared = declaredResolveFns.get(resolvable.resolveFn);

            if (declared) {
              const bound = attachResolvable(
                runner,
                resolveTransition,
                node.state.name,
                // SAFETY: `effectResolve` takes a string token.
                resolvable.token as string,
                // SAFETY: `R` is the caller's statement of what the declared Effects need.
                declared.resolveFn as EffectResolveFn<unknown, unknown, R>,
                declared.options,
              );

              // A later registration's hook finds the declaration again and binds in its turn.
              declaredResolveFns.set(bound.resolveFn, declared);
            }
          }
        }
      }) as () => void;
    });
  });
}
