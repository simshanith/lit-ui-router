/**
 * Core's future states and `lazyLoad` for the modular runtime (#2636): the
 * glob match for a name only a `name.**` placeholder covers, the placeholder's
 * replacement, the `lazyLoad` transition hook and `StateService.lazyLoad()`.
 * Installing `lazyLoadPlugin` is the only way this module enters a bundle.
 *
 * @internal
 * @module
 */

import { Glob } from './glob.ts';
import type { HookResult } from './hook-registry.ts';
import { paramValues } from './path.ts';
import { rejectWith, when } from './promise.ts';
import type { UIRouter, UIRouterPlugin } from './router.ts';
import type {
  LazyLoadResult,
  StateDeclaration,
  StateObject,
  StateOrName,
} from './state-tree.ts';
import { TargetState } from './target-state.ts';
import type { RawParams } from './target-state.ts';
import type { Transition } from './transition.ts';

// Core's full message, except in dist/ (production), which throws a short code: see the README's error codes.
const DEV = import.meta.env?.DEV !== false;

// ES2022 has no console.
declare const console: { error(...data: unknown[]): void };

declare module './router.js' {
  interface StateService {
    /**
     * Core's `lazyLoad()`: runs the state's `lazyLoad` function now, or joins
     * the load in flight, and registers the states it promises. Resolves with
     * its result; throws for a state with nothing to load. `lazyLoadPlugin`
     * installs it.
     */
    lazyLoad(
      stateOrName: StateOrName,
      transition?: Transition,
    ): Promise<LazyLoadResult>;
  }
}

type LazyLoadFn = NonNullable<StateDeclaration['lazyLoad']> & {
  /** The load in flight, kept on the function as core keeps it. */
  _promise?: Promise<LazyLoadResult>;
};

declare module './state-tree.js' {
  interface StateObject {
    /** @internal What a `'lazyLoad'` decorator built, in place of the declaration's. */
    lazyLoad?: StateDeclaration['lazyLoad'];
  }
}

// Core's state inherits its declaration, so a decorated `lazyLoad` wins.
const lazyLoadOf = (state: StateObject): LazyLoadFn | undefined =>
  'lazyLoad' in state ? state.lazyLoad : state.self.lazyLoad;

/** Core's `lazyLoadState`: one load at a time per function, forgotten when it settles so a failed one can be retried. */
const load = (
  transition: Transition,
  state: StateObject,
): Promise<LazyLoadResult> => {
  const { self } = state;
  // SAFETY: every caller checked that the state declares it.
  const lazyLoad = lazyLoadOf(state)!;

  return (lazyLoad._promise ??= when(lazyLoad(transition, self))
    .then((result) => {
      // SAFETY: core ignores a result without a `states` array, a missing one included.
      const states: unknown = (result as LazyLoadResult | undefined)?.states;

      if (Array.isArray(states))
        // SAFETY: `register` checks each declaration.
        for (const each of states as StateDeclaration[])
          transition.router.stateRegistry.register(each);

      return result;
    })
    .then(
      (result) => {
        delete self.lazyLoad;
        delete state.lazyLoad;
        delete lazyLoad._promise;

        return result;
      },
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection reason is untyped
      (error: unknown) => {
        delete lazyLoad._promise;

        return rejectWith(error);
      },
    ));
};

/** Core's `retryTransition`: the same target again, or, for a url sync, the state the url matches by now. */
const retry = (transition: Transition): TargetState | undefined => {
  const { stateService, urlService } = transition.router;
  let original = transition;

  for (
    let from = transition.redirectedFrom();
    from;
    from = from.redirectedFrom()
  )
    original = from;

  if (original.options().source !== 'url') {
    const target = transition.targetState();

    return stateService.target(
      target.identifier(),
      target.params(),
      target.options(),
    );
  }

  const best = urlService?.match(urlService.parts());

  // A redirect, as sync() would supersede this transition.
  if (best?.rule.type === 'STATE')
    return stateService.target(
      best.rule.state!,
      // SAFETY: a state rule's match is the params its url matcher returned.
      best.match as RawParams,
      transition.options(),
    );

  urlService?.sync();

  return undefined;
};

const lazyLoadHook = (transition: Transition): HookResult =>
  Promise.all(
    transition
      .treeChanges('entering')
      .filter(({ state }) => lazyLoadOf(state))
      .map(({ state }) => load(transition, state)),
  ).then(() => retry(transition));

/**
 * Installs core's future states and `lazyLoad`: a `name.**` state stands in
 * for the states, and the urls, under its name until its `lazyLoad` promises
 * the real ones, and `stateService.lazyLoad()` loads one ahead of a
 * transition. Without it, a future state, or a state that declares
 * `lazyLoad`, throws when it registers.
 *
 * @example
 * ```ts
 * import { UIRouter } from 'ui-router-runtime';
 * import { lazyLoadPlugin } from 'ui-router-runtime/lazy-load';
 *
 * const router = new UIRouter();
 * router.plugin(lazyLoadPlugin);
 * router.stateRegistry.register({
 *   name: 'contacts.**',
 *   url: '/contacts',
 *   lazyLoad: () =>
 *     Promise.resolve({ states: [{ name: 'contacts', url: '/contacts' }] }),
 * });
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function lazyLoadPlugin(router: UIRouter): UIRouterPlugin {
  const name = 'runtime.lazyLoad';
  const { stateRegistry, stateService, transitionService } = router;

  // SAFETY: `_future` is set only while a plugin of this name is installed.
  if (stateRegistry._future) return router.getPlugin(name)!;

  // As core's matcher, any state named with a glob, future or not.
  const globs = new Map<StateObject, Glob>();

  const addGlob = (state: StateObject) => {
    const glob = Glob.fromString(state.name);

    if (glob) globs.set(state, glob);
  };

  stateRegistry._states().forEach(addGlob);

  stateRegistry._future = (stateName) => {
    const matches = [...globs.keys()].filter((state) =>
      globs.get(state)!.matches(stateName),
    );

    if (DEV && matches.length > 1)
      console.error(
        `stateMatcher.find: Found multiple matches for ${stateName} using glob: `,
        matches.map((match) => match.name),
      );

    return matches[0];
  };

  const unsubscribe = stateRegistry._onState({
    registered(state) {
      const future = `${state.name}.**`;

      for (const each of globs.keys())
        if (each.name === future) stateRegistry.deregister(each);

      addGlob(state);

      // The views plugin copies the declaration's; only a decorator's own stays.
      if (state.lazyLoad === state.self.lazyLoad) delete state.lazyLoad;
    },
    deregistered(state) {
      globs.delete(state);
    },
  });

  const deregister = transitionService.onBefore(
    { entering: (state) => Boolean(lazyLoadOf(state)) },
    lazyLoadHook,
  );

  Object.assign(transitionService._deregisterHookFns, { lazyLoad: deregister });
  // Core registers it at construction: ahead of any hook the app registered earlier.
  const hooks = transitionService.getHooks('onBefore');
  hooks.unshift(hooks.pop()!);

  stateService.lazyLoad = (stateOrName, transition) => {
    const state = stateService.get(stateOrName)?.$$state!();

    if (!state?.self.lazyLoad)
      throw new Error(
        // oxlint-disable-next-line typescript/no-base-to-string -- core's message stringifies the argument as given
        `${DEV ? 'Can not lazy load' : 'UIR48'} ${String(stateOrName)}`,
      );

    const path = stateService.getCurrentPath();

    return load(
      transition ??
        transitionService.create(
          path,
          new TargetState(
            stateRegistry,
            path.at(-1)!.state,
            paramValues(path),
            {},
          ),
        ),
      state,
    );
  };

  return {
    name,
    dispose() {
      deregister();
      unsubscribe();
      stateRegistry._future = undefined;
      Reflect.deleteProperty(stateService, 'lazyLoad');
    },
  };
}
