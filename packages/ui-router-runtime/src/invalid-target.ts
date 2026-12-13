/**
 * Core's `StateService.onInvalid()` and the handler that runs its callbacks
 * for a target that names no registered state. `onInvalidPlugin` installs
 * both on a router's state service; `./compat` installs them on every one.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-returns -- an onInvalid callback returns core's untyped (`any`) value */

import { addListener } from './globals.ts';
import { paramValues } from './path.ts';
import type { Path } from './path.ts';
import { when } from './promise.ts';
import { Rejection } from './rejection.ts';
import type {
  OnInvalidCallback,
  StateService,
  UIRouter,
  UIRouterPlugin,
} from './router.ts';
import type { StateDeclaration } from './state-tree.ts';
import { TargetState } from './target-state.ts';

declare module './router.js' {
  interface StateService {
    /**
     * Core's `onInvalid()`: adds a callback for a target that names no
     * registered state. A callback may return a target (or a promise of one)
     * to go to instead; the first that does wins. Returns the deregister
     * function. `onInvalidPlugin` or `ui-router-runtime/compat` installs it.
     */
    onInvalid(callback: OnInvalidCallback): () => void;
  }
}

/** Core's `onInvalid()`, on the state service it is called on. */
export function onInvalid(
  this: StateService,
  callback: OnInvalidCallback,
): () => void {
  return addListener((this._invalidCallbacks ??= []), callback);
}

/** Core's `_handleInvalidTargetState`: each onInvalid callback in turn, until one redirects. */
export function handleInvalid(
  this: StateService,
  router: UIRouter,
  fromPath: Path,
  toState: TargetState,
): Promise<StateDeclaration> {
  const { globals, stateRegistry } = router;

  const fromState = new TargetState(
    stateRegistry,
    fromPath.at(-1)!.state,
    paramValues(fromPath),
    {},
  );

  const latestThing = () => globals.transitionHistory.peekTail();
  const latest = latestThing();
  const callbacks = [...(this._invalidCallbacks ?? [])];

  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- an onInvalid callback's result, which core types any
  const checkForRedirect = (result: unknown) => {
    if (!(result instanceof TargetState)) return undefined;

    // Recreated, in case the state is defined by now.
    const target = this.target(
      result.identifier(),
      result.params(),
      result.options(),
    );

    if (!target.valid()) return Rejection.invalid(target.error()).toPromise();

    if (latestThing() !== latest) return Rejection.superseded().toPromise();

    return this.transitionTo(
      target.identifier(),
      target.params(),
      target.options(),
    );
  };

  const invokeNext = (): Promise<StateDeclaration> => {
    const callback = callbacks.shift();

    if (callback === undefined)
      return Rejection.invalid(toState.error()).toPromise();

    return when(callback(toState, fromState))
      .then(checkForRedirect)
      .then((result) => result || invokeNext());
  };

  return invokeNext();
}

/**
 * Installs core's `stateService.onInvalid()`. Without it, a target that names
 * no registered state rejects INVALID straight away.
 *
 * @example
 * ```ts
 * import { UIRouter } from 'ui-router-runtime';
 * import { onInvalidPlugin } from 'ui-router-runtime/on-invalid';
 *
 * const router = new UIRouter();
 * router.plugin(onInvalidPlugin);
 * router.stateService.onInvalid(() => router.stateService.target('home'));
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function onInvalidPlugin(router: UIRouter): UIRouterPlugin {
  const { stateService } = router;

  stateService.onInvalid = onInvalid.bind(stateService);
  stateService._handleInvalid = handleInvalid;

  return { name: 'runtime.onInvalid' };
}
