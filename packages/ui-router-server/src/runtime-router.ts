/**
 * The modular runtime's router so far (#2636): the state tree, globals and
 * transition service, plus the `StateService` slice that runs a transition
 * and follows its redirects. `go`, `href`, `is`, `includes`, `onInvalid`
 * and url sync are R3's.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters -- an error handler takes core's untyped (`any`) failure */

import { UIRouterGlobals } from './runtime-globals.ts';
import { buildParams, isString } from './runtime-params.ts';
import { PathNode } from './runtime-path.ts';
import type { Path } from './runtime-path.ts';
import { rejectWith, silenceUncaught, when } from './runtime-promise.ts';
import { Rejection, RejectType } from './runtime-rejection.ts';
import { StateRegistry } from './runtime-state-tree.ts';
import type { StateDeclaration, StateOrName } from './runtime-state-tree.ts';
import { TargetState } from './runtime-target-state.ts';
import type { RawParams } from './runtime-target-state.ts';
import type { Transition, TransitionRunOptions } from './runtime-transition.ts';
import {
  defaultTransOpts,
  TransitionService,
} from './runtime-transition-service.ts';

export type ErrorHandler = (error: unknown) => void;

/** What `transitionTo` returns: its promise, carrying the transition it started. */
export type TransitionPromise = Promise<StateDeclaration> & {
  transition?: Transition;
};

// What core's default handler logs: the failure, and its stack or its detail's stack when it has one.
const loggedArgs = (error: unknown): unknown[] => {
  if (error instanceof Error && error.stack) return [error, error.stack];

  if (!(error instanceof Rejection)) return [error];

  const { detail } = error;

  // Core logs any detail's truthy `stack`, Error or not.
  const stack: unknown =
    detail instanceof Object && 'stack' in detail ? detail.stack : undefined;

  return stack ? [error.toString(), stack] : [error.toString()];
};

/**
 * The default error handler: what core's logs, in one `console.error` call.
 * Not `reportError`, which reports an uncaught error; core only logs.
 */
const logError: ErrorHandler = (error) => {
  console.error(...loggedArgs(error));
};

// Core's `defaults`: only the default keys, the caller's value where it set one.
const withDefaults = (
  options: TransitionRunOptions,
  defaults: TransitionRunOptions,
): TransitionRunOptions => {
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type, anti-slop/no-known-value-widening -- core's defaults copies any option value
  const result: Record<string, unknown> = { ...defaults };

  for (const key of Object.keys(result))
    if (key in options)
      // SAFETY: `key in options` held just above.
      result[key] = options[key as keyof TransitionRunOptions];

  return result;
};

/** The transition-running slice of core's `StateService`. */
export class StateService {
  readonly #router: UIRouter;
  #defaultErrorHandler: ErrorHandler = logError;

  constructor(router: UIRouter) {
    this.#router = router;
  }

  get transition(): Transition | null | undefined {
    return this.#router.globals.transition;
  }

  get params(): RawParams {
    return this.#router.globals.params;
  }

  get current(): StateDeclaration {
    return this.#router.globals.current;
  }

  get $current(): UIRouterGlobals['$current'] {
    return this.#router.globals.$current;
  }

  /**
   * Sets, and returns, the handler `transitionTo` passes a failure to: every
   * one but IGNORED, ABORTED and a redirect, so a plain SUPERSEDED reaches it.
   */
  defaultErrorHandler(handler?: ErrorHandler): ErrorHandler {
    return (this.#defaultErrorHandler = handler || this.#defaultErrorHandler);
  }

  /**
   * A target, with `options.reloadState` set from `options.reload`: true
   * reloads from the root. Throws for an unknown reload state.
   */
  target(
    identifier: StateOrName,
    params?: RawParams,
    options: TransitionRunOptions = {},
  ): TargetState {
    const { reload } = options;
    const registry = this.#router.stateRegistry;

    if (reload instanceof Object && !reload.name)
      throw new Error('Invalid reload state object');

    options.reloadState =
      reload === true
        ? registry.root()
        : registry.matcher.find(
            // '' is the root's name: core reloads from it.
            reload === false ? undefined : reload,
            options.relative ?? undefined,
          );

    if (reload && !options.reloadState) {
      // As core: a string names itself, anything else its `name`, so a number reads 'undefined'.
      // SAFETY: an untyped caller may pass any truthy value; Object() boxes a primitive.
      const { name } = Object(reload) as { name?: unknown };

      throw new Error(
        `No such reload state '${String(isString(reload) ? reload : name)}'`,
      );
    }

    // SAFETY: the options carry transitions; TargetState keeps them opaque.
    return new TargetState(registry, identifier, params, options);
  }

  /** The last successful transition's `to` path, else the root's. */
  getCurrentPath(): Path {
    const latest = this.#router.globals.successfulTransitions.peekTail();

    return latest
      ? latest.treeChanges().to
      : [new PathNode(this.#router.stateRegistry.root())];
  }

  /**
   * Starts a transition and follows its redirects. Resolves with the final
   * target's declaration, or the current one when ignored; rejects otherwise.
   */
  transitionTo(
    to: StateOrName,
    toParams: RawParams = {},
    options: TransitionRunOptions = {},
  ): TransitionPromise {
    const router = this.#router;
    const { globals } = router;
    const getCurrent = () => globals.transition;

    const runOptions = Object.assign(withDefaults(options, defaultTransOpts), {
      current: getCurrent,
    });

    const ref = this.target(to, toParams, runOptions);
    const currentPath = this.getCurrentPath();

    // No onInvalid callbacks until R3, so an unknown target rejects INVALID at once.
    if (!ref.exists()) return Rejection.invalid(ref.error()).toPromise();

    if (runOptions.supercede === false && getCurrent())
      return Rejection.ignored(
        'Another transition is in progress and supercede has been set to false in TransitionOptions for the transition. So the transition was ignored in favour of the existing one in progress.',
      ).toPromise();

    // url sync (core's urlRouter.update on IGNORED and ABORTED) is R3's.
    const rejected =
      (trans: Transition) =>
      (error: unknown): Promise<StateDeclaration> => {
        if (error instanceof Rejection) {
          if (error.type === RejectType.IGNORED) return when(globals.current);

          const { detail } = error;

          if (
            error.type === RejectType.SUPERSEDED &&
            error.redirected &&
            detail instanceof TargetState
          ) {
            const redirect = trans.redirect(detail);

            return redirect.run().catch(rejected(redirect));
          }

          if (error.type === RejectType.ABORTED) return rejectWith(error);
        }

        this.defaultErrorHandler()(error);

        return rejectWith(error);
      };

    const transition = router.transitionService.create(currentPath, ref);
    const promise = transition.run().catch(rejected(transition));
    void silenceUncaught(promise);

    return Object.assign(promise, { transition });
  }

  dispose(): void {
    this.defaultErrorHandler(() => undefined);
  }
}

let nextId = 0;

/** A router with core's state tree, globals, transition service and transition-running state service. */
export class UIRouter {
  readonly $id: number = nextId++;
  /** @internal Set by `dispose()`; hooks still queued reject ABORTED. */
  _disposed = false;
  readonly globals: UIRouterGlobals = new UIRouterGlobals();
  readonly stateRegistry: StateRegistry = new StateRegistry(buildParams);
  readonly transitionService: TransitionService = new TransitionService(this);
  readonly stateService: StateService = new StateService(this);

  constructor() {
    this.globals.$current = this.stateRegistry.root();
    this.globals.current = this.globals.$current.self;
  }

  /** Stops the router: queued hooks reject, and every service lets go of its state. */
  dispose(): void {
    // Core empties its disposables on the first call, so a second one does nothing.
    if (this._disposed) return;

    this._disposed = true;
    this.globals.dispose();
    this.stateService.dispose();
    this.stateRegistry.dispose();
    this.transitionService.dispose();
  }
}
