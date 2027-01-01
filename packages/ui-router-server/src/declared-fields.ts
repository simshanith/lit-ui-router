// A ui-router-runtime state holds no field of its declaration's own, where core's inherits them; imports no router.

import type { HeadlessRouter } from './headless-router.ts';

/** A declaration as it registers: the registry assigns `$$state` as it creates the state. */
interface Registering {
  $$state?: () => object;
}

const UNSET = { value: undefined, writable: true, configurable: true };

// Set by the runtime's plugins alone: a declaration's own value under these names is never theirs.
const BUILT = { views: UNSET, resolvables: UNSET, _initNode: UNSET };

/**
 * Makes each state the router registers from here on inherit its declaration,
 * as core's do, so a guard that reads a declared field off the state runs as
 * on core. Call it before any state registers.
 *
 * @internal
 */
export const withDeclaredFields = <
  R extends Pick<HeadlessRouter, 'stateRegistry'>,
>(
  router: R,
): R => {
  const { stateRegistry } = router;
  const register = stateRegistry.register.bind(stateRegistry);

  // The state class's own, ahead of a declaration's as on core.
  const members = {
    // SAFETY: a registered state is an instance of a class.
    ...Object.getOwnPropertyDescriptors(
      Object.getPrototypeOf(stateRegistry.root()) as object,
    ),
    ...BUILT,
  };

  stateRegistry.register = (declaration: Registering) => {
    let { $$state } = declaration;

    // As the state is created: a url rule, a builder, a listener or a throw later in the call comes after.
    Object.defineProperty(declaration, '$$state', {
      configurable: true,
      enumerable: true,
      get: () => $$state,
      set: (created: () => object) => {
        $$state = created;
        const state = created();

        // Core's states inherit it already.
        if (Object.prototype.isPrototypeOf.call(declaration, state)) return;

        Object.setPrototypeOf(
          state,
          // SAFETY: Object.create gives an object.
          Object.create(declaration, members) as object,
        );
      },
    });

    try {
      // SAFETY: the declaration the caller passed, which each router types as its own.
      return register(declaration as never);
    } finally {
      Object.defineProperty(declaration, '$$state', {
        value: $$state,
        writable: true,
      });
    }
  };

  return router;
};
