/**
 * Core's `TransitionHook` and `HookBuilder` for the modular runtime (#2636):
 * one registered hook bound to a transition and a state, how its result
 * steps the transition, and the chains that run a phase's hooks in order.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- a hook's result and error are core's untyped (`any`) values */

import { CREATE, matchingHooks, RUN, STATE } from './hook-registry.ts';
import type {
  HookInvocation,
  TransitionHookPhase,
  RegisteredHook,
  TransitionEventType,
} from './hook-registry.ts';
import type { PathNode } from './path.ts';
import { isPromise } from './promise.ts';
import { Rejection } from './rejection.ts';
import type { StateDeclaration } from './state-tree.ts';
import { TargetState } from './target-state.ts';
import type { Transition } from './transition.ts';

// Core's full message, except in dist/ (production), which throws a short code: see the README's error codes.
const DEV = import.meta.env?.DEV !== false;

/** A hook step: nothing to wait for, or a promise the chain waits on. */
export type HookStep = Promise<unknown> | undefined;

/** A registered hook bound to a transition and, for a state event, a state. */
export class TransitionHook implements HookInvocation {
  readonly #transition: Transition;
  // The state a state event's hook runs for, else null.
  readonly #state: StateDeclaration | null;
  readonly #hook: RegisteredHook<Transition>;
  readonly #type: TransitionEventType;

  constructor(
    transition: Transition,
    stateContext: StateDeclaration | null,
    registeredHook: RegisteredHook<Transition>,
  ) {
    this.#transition = transition;
    this.#state = stateContext;
    this.#hook = registeredHook;
    this.#type = registeredHook.eventType;
  }

  logError(error: unknown): void {
    this.#transition.router.stateService.defaultErrorHandler()(error);
  }

  invokeHook(): HookStep {
    const hook = this.#hook;

    if (hook._deregistered) return undefined;

    const notCurrent = this.#notCurrent();

    if (notCurrent) return notCurrent;

    // Counted after the result is handled, as core's `finally`; only an onCreate throw escapes.
    try {
      return this.#invokeCallback();
    } finally {
      if (hook.invokeLimit && ++hook.invokeCount >= hook.invokeLimit)
        hook.deregister();
    }
  }

  #invokeCallback(): HookStep {
    const hook = this.#hook;
    const type = this.#type;
    const handleResult = type.getResultHandler(this);
    const handleError = type.getErrorHandler(this);

    try {
      const result: unknown = hook.callback.call(
        hook.bind,
        this.#transition,
        // SAFETY: a state event always has a state context; others ignore it.
        this.#state!,
      );

      if (!type.synchronous && isPromise(result))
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
    const notCurrent = this.#notCurrent();

    if (notCurrent) return notCurrent;

    if (isPromise(result))
      // SAFETY: a hook's promise is native; core chains `then` off it.
      return (result as Promise<unknown>).then((value) =>
        this.handleHookResult(value),
      );

    if (result === false)
      return Rejection.aborted(
        DEV ? 'Hook aborted transition' : 'UIR16',
      ).toPromise();

    if (result instanceof TargetState)
      return Rejection.redirected(result).toPromise();

    return undefined;
  }

  // Core's getNotCurrentRejection: the router is disposed, the transition aborted, or (for a RUN hook) a newer one superseded it.
  #notCurrent(): Promise<never> | undefined {
    const transition = this.#transition;
    const { router } = transition;

    if (router._disposed)
      return Rejection.aborted(
        DEV
          ? `UIRouter instance #${router.$id} has been stopped (disposed)`
          : `UIR17 ${router.$id}`,
      ).toPromise();

    if (transition._aborted) return Rejection.aborted().toPromise();

    if (this.#type.hookPhase === RUN && !transition.isActive())
      return Rejection.superseded(transition.options().current?.()).toPromise();

    return undefined;
  }
}

/** Runs the hooks one after another, each after the previous one's promise settles. */
const chainHooks = (
  hooks: readonly TransitionHook[],
  waitFor: PromiseLike<unknown>,
): Promise<unknown> =>
  hooks.reduce<Promise<unknown>>(
    (previous, hook) => previous.then(() => hook.invokeHook()),
    // SAFETY: core chains off any thenable a hook step returns; each step is a native promise.
    waitFor as Promise<unknown>,
  );

/**
 * Runs the hooks synchronously until one returns a promise, then chains
 * the rest after it; `done` runs last either way.
 */
export const invokeHooks = <T>(
  hooks: readonly TransitionHook[],
  done: () => T,
): T | Promise<T> => {
  for (let index = 0; index < hooks.length; index++) {
    const result = hooks[index].invokeHook();

    if (isPromise(result))
      return chainHooks(hooks.slice(index + 1), result).then(done);
  }

  return done();
};

/** Runs every hook, ignoring the results. */
export const runAllHooks = (hooks: readonly TransitionHook[]): void => {
  for (const hook of hooks) void hook.invokeHook();
};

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
  const isCreate = eventType.hookPhase === CREATE;

  const tuples = matchingHooks<PathNode, Transition>(
    isCreate ? [service] : [transition, service],
    eventType,
    transition.treeChanges(),
    transition,
  );

  const isState = eventType.criteriaMatchPath.scope === STATE;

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
  transition.router.transitionService._pluginapi
    ._getEvents(phase)
    .flatMap((type) => buildHooks(transition, type));
