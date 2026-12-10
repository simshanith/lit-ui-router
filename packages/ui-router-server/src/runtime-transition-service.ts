/**
 * Core's `TransitionService` for the modular runtime (#2636): the global
 * hook registry, `create()`, and core's built-in hooks that need no views,
 * resolves or url sync, registered in core's order at core's priorities so
 * user hooks interleave with them exactly as they do in core. No-ops hold
 * the resolve hooks' slots, so the not-current checks run where they do in
 * core.
 *
 * @internal
 * @module
 */

import { HookRegistry } from './runtime-hook-registry.ts';
import type { HookResult, RegisteredHook } from './runtime-hook-registry.ts';
import type { Path } from './runtime-path.ts';
import { when } from './runtime-promise.ts';
import { Rejection } from './runtime-rejection.ts';
import type { StateDeclaration, StateOrName } from './runtime-state-tree.ts';
import { TargetState } from './runtime-target-state.ts';
import type { RawParams } from './runtime-target-state.ts';
import type { UIRouter } from './runtime-router.ts';
import { Transition } from './runtime-transition.ts';

/** What a state's `redirectTo` gives: a target, a state name, or a state and params. */
export type RedirectToResult =
  | TargetState
  | string
  | { state?: StateOrName; params?: RawParams }
  | null
  | undefined
  | void;

/** A state's own transition hook, called with the transition and its declaration. */
export type StateHookFn = (
  transition: Transition,
  state: StateDeclaration,
) => HookResult;

/** The state declaration fields the built-in hooks read. */
export interface TransitionStateDeclaration extends StateDeclaration {
  redirectTo?:
    | RedirectToResult
    | ((
        transition: Transition,
      ) => RedirectToResult | Promise<RedirectToResult>);
  onEnter?: StateHookFn;
  onExit?: StateHookFn;
  onRetain?: StateHookFn;
}

/** Core's `defaultTransOpts`: what `transitionTo` fills in. */
export const defaultTransOpts = {
  location: true,
  relative: null,
  inherit: false,
  notify: true,
  reload: false,
  supercede: true,
  custom: {},
  current: () => null,
  source: 'unknown',
} as const;

// SAFETY: a declaration carries core's hook fields beside the tree's.
const declared = (state: StateDeclaration) =>
  state as TransitionStateDeclaration;

const ignoredHook = (trans: Transition): HookResult => {
  const reason = trans._ignoredReason();

  if (!reason) return undefined;

  const pending = trans.router.globals.transition;

  // Back to the current state while another transition is in flight: abort that one.
  if (reason === 'SameAsCurrent' && pending) pending.abort();

  return Rejection.ignored().toPromise();
};

const invalidHook = (trans: Transition): HookResult => {
  // oxlint-disable-next-line typescript/no-base-to-string -- core stringifies the Rejection error() returns
  if (!trans.valid()) throw new Error(String(trans.error()));

  return undefined;
};

const redirectToHook = (trans: Transition, router: UIRouter): HookResult => {
  const redirect = declared(trans.to()).redirectTo;
  const { stateService } = router;

  const handleResult = (result: RedirectToResult) => {
    if (!result) return undefined;

    if (result instanceof TargetState) return result;

    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's redirectTo result: a target, a name or a {state, params} object
    if (typeof result === 'string')
      return stateService.target(result, trans.params(), trans.options());

    if (result.state || result.params)
      return stateService.target(
        result.state || trans.to(),
        result.params || trans.params(),
        trans.options(),
      );

    return undefined;
  };

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's redirectTo: a function or its result
  if (typeof redirect === 'function')
    return when(redirect(trans)).then(handleResult);

  return handleResult(redirect);
};

type StateHookName = 'onEnter' | 'onExit' | 'onRetain';

const stateHook =
  (name: StateHookName) =>
  (trans: Transition, state: StateDeclaration): HookResult => {
    const hookFn = declared(state)[name]!;

    return hookFn.call(undefined, trans, state);
  };

const hasStateHook =
  (name: StateHookName) =>
  ({ self }: { self: StateDeclaration }) =>
    Boolean(declared(self)[name]);

const updateGlobals = (trans: Transition): HookResult => {
  const { globals } = trans.router;

  trans.onSuccess(
    {},
    () => {
      globals.successfulTransitions.enqueue(trans);
      globals.$current = trans.$to();
      globals.current = globals.$current.self;

      for (const key of Object.keys(globals.params)) delete globals.params[key];
      Object.assign(globals.params, trans.params());
    },
    { priority: 10000 },
  );

  // Another transition may be in flight by now: only clear this one.
  const clear = () => {
    if (globals.transition === trans) globals.transition = null;
  };

  trans.promise.then(clear, clear);

  return undefined;
};

// Core's RESOLVE_HOOK_PRIORITY.
const RESOLVE_PRIORITY = 1000;

// Holds a resolve hook's slot until resolves land (Milestone 2).
const noop = (): HookResult => undefined;

/** The global transition hooks and the transition factory: core's `TransitionService`. */
export class TransitionService extends HookRegistry<Transition> {
  /** @internal The next transition's `$id`. */
  _transitionCount = 0;
  /** @internal Each built-in hook's deregister function, by core's name. */
  readonly _deregisterHookFns: Readonly<Record<string, () => void>>;
  readonly #router: UIRouter;
  readonly #builtIns: ReadonlySet<RegisteredHook<Transition>>;

  constructor(router: UIRouter) {
    super();
    this.#router = router;

    // Core's _registerCoreTransitionHooks order, minus the view, url and lazyLoad hooks.
    this._deregisterHookFns = {
      ignored: this.onBefore({}, ignoredHook, { priority: -9999 }),
      invalid: this.onBefore({}, invalidHook, { priority: -10000 }),
      redirectTo: this.onStart(
        { to: (state) => Boolean(declared(state.self).redirectTo) },
        (trans) => redirectToHook(trans, router),
      ),
      onExit: this.onExit(
        { exiting: hasStateHook('onExit') },
        stateHook('onExit'),
      ),
      onRetain: this.onRetain(
        { retained: hasStateHook('onRetain') },
        stateHook('onRetain'),
      ),
      onEnter: this.onEnter(
        { entering: hasStateHook('onEnter') },
        stateHook('onEnter'),
      ),
      eagerResolve: this.onStart({}, noop, { priority: RESOLVE_PRIORITY }),
      lazyResolve: this.onEnter({ entering: () => true }, noop, {
        priority: RESOLVE_PRIORITY,
      }),
      resolveAll: this.onFinish({}, noop, { priority: RESOLVE_PRIORITY }),
      updateGlobals: this.onCreate({}, updateGlobals),
      // Holds core's updateUrl slot, after updateGlobals; a location plugin fills it.
      updateUrl: this.onSuccess(
        {},
        (trans) => {
          trans.router.urlService?._updateUrl?.(trans);

          return undefined;
        },
        { priority: 9999 },
      ),
    };
    // The globals hook goes with the rest: live, it would reject a later CREATE phase with no handler.
    const creating = new Set(this.getHooks('onCreate'));
    this.#builtIns = new Set(
      this._allHooks().filter((hook) => !creating.has(hook)),
    );
  }

  /**
   * Deregisters every hook but the built-ins after CREATE: their not-current
   * checks then reject a disposed router's transitions ABORTED, as the
   * built-ins core's dispose leaves registered do.
   */
  override dispose(): void {
    this._deregisterAll(this.#builtIns);
  }

  /**
   * A transition from the path to the target. Throws for an invalid target;
   * `transitionTo` checks the target first.
   */
  create(fromPath: Path, targetState: TargetState): Transition {
    return new Transition(fromPath, targetState, this.#router);
  }
}
