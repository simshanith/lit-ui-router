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

import { HookRegistry } from './hook-registry.ts';
import type { HookResult, RegisteredHook } from './hook-registry.ts';
import { isString } from './params.ts';
import type { Path } from './path.ts';
import { when } from './promise.ts';
import { Rejection, rejectionString } from './rejection.ts';
import type { StateDeclaration } from './state-tree.ts';
import { TargetState } from './target-state.ts';
import type { RawParams } from './target-state.ts';
import type { UIRouter } from './router.ts';
import { Transition } from './transition.ts';

// Core's full message, except in dist/ (production), which throws a short code: see the README's error codes.
const DEV = import.meta.env?.DEV !== false;

/** What a state's `redirectTo` gives, as core's: a target, a state name, or a state and params. */
export type RedirectToResult =
  | string
  | TargetState
  | {
      /** The state to redirect to; the transition's target when omitted. */
      state?: string;
      /** The params to redirect with; the transition's params when omitted. */
      params?: RawParams;
    }
  | void;

/** Core's `defaultTransOpts`: what `transitionTo` fills in. */
export const defaultTransOpts = {
  location: true,
  relative: null,
  inherit: false,
  notify: true,
  reload: false,
  supercede: true,
  custom: {},
  current: (): null => null,
  source: 'unknown',
} as const;

const ignoredHook = (trans: Transition): HookResult => {
  const reason = trans._ignoredReason();

  if (!reason) return undefined;

  const pending = trans.router.globals.transition;

  // Back to the current state while another transition is in flight: abort that one.
  if (reason === 'SameAsCurrent' && pending) pending.abort();

  return Rejection.ignored().toPromise();
};

// Core throws the INVALID rejection's toString(); production throws its detail, the code.
const invalidHook = (trans: Transition): HookResult => {
  const rejection = trans.error();

  if (rejection && !trans.valid())
    throw new Error(
      DEV ? rejectionString(rejection) : String(rejection.detail),
    );

  return undefined;
};

const redirectToHook = (trans: Transition, router: UIRouter): HookResult => {
  const redirect = trans.to().redirectTo;

  const handleResult = (result: RedirectToResult) => {
    if (!result) return undefined;

    if (result instanceof TargetState) return result;

    if (isString(result) || result.state || result.params)
      return router.stateService.target(
        isString(result) ? result : result.state || trans.to(),
        (!isString(result) && result.params) || trans.params(),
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

    const regState = (
      name: StateHookName,
      path: 'exiting' | 'retained' | 'entering',
    ) =>
      this[name](
        {
          [path]: ({ self }: { self: StateDeclaration }) => Boolean(self[name]),
        },
        (trans, state) => state[name]!.call(undefined, trans, state),
      );

    // Core's _registerCoreTransitionHooks order, minus the view and lazyLoad hooks, which their plugins add.
    this._deregisterHookFns = {
      ignored: this.onBefore({}, ignoredHook, { priority: -9999 }),
      invalid: this.onBefore({}, invalidHook, { priority: -10000 }),
      redirectTo: this.onStart(
        { to: (state) => Boolean(state.self.redirectTo) },
        (trans) => redirectToHook(trans, router),
      ),
      onExit: regState('onExit', 'exiting'),
      onRetain: regState('onRetain', 'retained'),
      onEnter: regState('onEnter', 'entering'),
      eagerResolve: this.onStart({}, noop, { priority: RESOLVE_PRIORITY }),
      lazyResolve: this.onEnter({ entering: () => true }, noop, {
        priority: RESOLVE_PRIORITY,
      }),
      resolveAll: this.onFinish({}, noop, { priority: RESOLVE_PRIORITY }),
      updateGlobals: this.onCreate({}, updateGlobals),
      // Holds core's updateUrl slot, after updateGlobals; urlRulesPlugin fills it.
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
    const creating = this.getHooks('onCreate');
    this.#builtIns = new Set(
      this._allHooks().filter((hook) => !creating.includes(hook)),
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
