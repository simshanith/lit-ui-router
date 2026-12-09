/**
 * Core's `TransitionHook` and `HookBuilder` for the modular runtime (#2636):
 * one registered hook bound to a transition and a state, how its result
 * steps the transition, and the chains that run a phase's hooks in order.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- a hook's result and error are core's untyped (`any`) values */

import {
  getEvents,
  matchingHooks,
  TransitionHookPhase,
  TransitionHookScope,
} from './runtime-hook-registry.ts';
import type {
  HookInvocation,
  RegisteredHook,
  TransitionEventType,
} from './runtime-hook-registry.ts';
import type { PathNode } from './runtime-path.ts';
import { isPromise, when } from './runtime-promise.ts';
import { Rejection } from './runtime-rejection.ts';
import type { StateDeclaration } from './runtime-state-tree.ts';
import { TargetState } from './runtime-target-state.ts';
import type { Transition } from './runtime-transition.ts';

/** A hook step: nothing to wait for, or a promise the chain waits on. */
export type HookStep = Promise<unknown> | undefined;

/** A registered hook bound to a transition and, for a state event, a state. */
export class TransitionHook implements HookInvocation {
  readonly transition: Transition;
  /** The state a state event's hook runs for, else null. */
  readonly stateContext: StateDeclaration | null;
  readonly registeredHook: RegisteredHook<Transition>;
  readonly type: TransitionEventType;

  constructor(
    transition: Transition,
    stateContext: StateDeclaration | null,
    registeredHook: RegisteredHook<Transition>,
  ) {
    this.transition = transition;
    this.stateContext = stateContext;
    this.registeredHook = registeredHook;
    this.type = registeredHook.eventType;
  }

  /** Runs the hooks one after another, each after the previous one's promise settles. */
  static chain(
    hooks: readonly TransitionHook[],
    waitFor?: PromiseLike<unknown>,
  ): Promise<unknown> {
    return hooks.reduce<Promise<unknown>>(
      (previous, hook) => previous.then(() => hook.invokeHook()),
      // SAFETY: core chains off any thenable a hook step returns; each step is a native promise.
      (waitFor as Promise<unknown> | undefined) ?? when(undefined),
    );
  }

  /**
   * Runs the hooks synchronously until one returns a promise, then chains
   * the rest after it; `done` runs last either way.
   */
  static invokeHooks<T>(
    hooks: readonly TransitionHook[],
    done: () => T,
  ): T | Promise<T> {
    for (let index = 0; index < hooks.length; index++) {
      const result = hooks[index].invokeHook();

      if (isPromise(result))
        return TransitionHook.chain(hooks.slice(index + 1), result).then(done);
    }

    return done();
  }

  /** Runs every hook, ignoring the results. */
  static runAllHooks(hooks: readonly TransitionHook[]): void {
    for (const hook of hooks) void hook.invokeHook();
  }

  /** A RUN hook of a transition that is no longer the one in flight. */
  isSuperseded(): boolean {
    return (
      this.type.hookPhase === TransitionHookPhase.RUN &&
      !this.transition.isActive()
    );
  }

  logError(error: unknown): void {
    this.transition.router.stateService.defaultErrorHandler()(error);
  }

  invokeHook(): HookStep {
    const hook = this.registeredHook;

    if (hook._deregistered) return undefined;

    const notCurrent = this.getNotCurrentRejection();

    if (notCurrent) return notCurrent;

    let step: HookStep;

    // Counted after the result is handled, as core's `finally`; only an onCreate throw escapes.
    try {
      step = this.#invokeCallback();
    } catch (error) {
      this.#count();
      throw error;
    }

    this.#count();

    return step;
  }

  #count() {
    const hook = this.registeredHook;

    if (hook.invokeLimit && ++hook.invokeCount >= hook.invokeLimit)
      hook.deregister();
  }

  #invokeCallback(): HookStep {
    const hook = this.registeredHook;
    const handleResult = this.type.getResultHandler(this);
    const handleError = this.type.getErrorHandler(this);

    try {
      const result: unknown = hook.callback.call(
        hook.bind,
        this.transition,
        // SAFETY: a state event always has a state context; others ignore it.
        this.stateContext!,
      );

      if (!this.type.synchronous && isPromise(result))
        // SAFETY: core chains `catch` off a hook's promise; native promises have it.
        return (result as Promise<unknown>)
          .catch(normalizeError)
          .then(handleResult, handleError);

      return handleResult(result);
    } catch (error) {
      return handleError(Rejection.normalize(error));
    }
  }

  /**
   * Core's result handling: `false` aborts, a target redirects, a promise
   * is waited for and its value handled in turn.
   */
  handleHookResult(result: unknown): Promise<unknown> | undefined {
    const notCurrent = this.getNotCurrentRejection();

    if (notCurrent) return notCurrent;

    if (isPromise(result))
      // SAFETY: a hook's promise is native; core chains `then` off it.
      return (result as Promise<unknown>).then((value) =>
        this.handleHookResult(value),
      );

    if (result === false)
      return Rejection.aborted('Hook aborted transition').toPromise();

    if (result instanceof TargetState)
      return Rejection.redirected(result).toPromise();

    return undefined;
  }

  /**
   * A rejection when the router is disposed, the transition aborted, or a
   * newer transition superseded it; else undefined.
   */
  getNotCurrentRejection(): Promise<never> | undefined {
    const { router } = this.transition;

    if (router._disposed)
      return Rejection.aborted(
        `UIRouter instance #${router.$id} has been stopped (disposed)`,
      ).toPromise();

    if (this.transition._aborted) return Rejection.aborted().toPromise();

    if (this.isSuperseded())
      return Rejection.superseded(
        this.transition.options().current?.(),
      ).toPromise();

    return undefined;
  }
}

const normalizeError = (error: unknown) =>
  Rejection.normalize(error).toPromise();

/**
 * Core's `HookBuilder.buildHooks`: the event's matching hooks as
 * `TransitionHook`s, the transition's own registry first except for CREATE.
 */
export const buildHooks = (
  transition: Transition,
  eventType: TransitionEventType,
): TransitionHook[] => {
  const service = transition.router.transitionService;
  const isCreate = eventType.hookPhase === TransitionHookPhase.CREATE;

  const tuples = matchingHooks<PathNode, Transition>(
    isCreate ? [service] : [transition, service],
    eventType,
    transition.treeChanges(),
    transition,
  );

  const isState =
    eventType.criteriaMatchPath.scope === TransitionHookScope.STATE;

  return tuples.map(
    ({ hook, node }) =>
      new TransitionHook(transition, isState ? node.state.self : null, hook),
  );
};

/** Core's `HookBuilder.buildHooksForPhase`: each event of the phase, in order. */
export const buildHooksForPhase = (
  transition: Transition,
  phase: TransitionHookPhase,
): TransitionHook[] =>
  getEvents(phase).flatMap((type) => buildHooks(transition, type));
