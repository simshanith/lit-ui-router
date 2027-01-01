// A ui-router-runtime state holds no field of its declaration's own, where core's inherits them; imports no router.

import type { HeadlessRouter } from './headless-router.ts';

/** A declaration as it registers: the registry assigns `$$state` as it creates the state. */
interface Registering {
  $$state?: () => Created;
}

interface Created {
  readonly self: Registering;
}

const UNSET = { value: undefined, writable: true, configurable: true };

// The runtime reads these off the state, where only its plugins set them: it would call a declared _initNode.
const BUILT = { views: UNSET, resolvables: UNSET, _initNode: UNSET };

/**
 * Makes each state the router registers from here on inherit its declaration,
 * as core's do, so a guard that reads a declared field off the state runs as
 * on core. Call it before any state registers. A router whose states already
 * do, such as core's, is left as it is.
 *
 * @internal
 */
export const withDeclaredFields = <
  R extends Pick<HeadlessRouter, 'stateRegistry'>,
>(
  router: R,
): R => {
  const { stateRegistry } = router;
  const root: Created = stateRegistry.root();

  if (Object.prototype.isPrototypeOf.call(root.self, root)) return router;

  const register = stateRegistry.register.bind(stateRegistry);

  // The state class's own, ahead of a declaration's as on core.
  const members = {
    // SAFETY: a registered state is an instance of a class.
    ...Object.getOwnPropertyDescriptors(Object.getPrototypeOf(root) as object),
    ...BUILT,
  };

  const link = (state: Created): void => {
    Object.setPrototypeOf(
      state,
      // SAFETY: Object.create gives an object.
      Object.create(state.self, members) as object,
    );
  };

  // So a second call returns above.
  link(root);

  stateRegistry.register = (declaration: Registering) => {
    const before = Object.getOwnPropertyDescriptor(declaration, '$$state');
    const previous = declaration.$$state;
    let linked = false;

    const assigned = (created: () => Created): void => {
      linked = true;
      link(created());
    };

    // As the state is created: a url rule, a builder, a listener or a throw later in the call comes after.
    if (before?.configurable !== false)
      Object.defineProperty(declaration, '$$state', {
        configurable: true,
        enumerable: true,
        get: () => previous,
        set: (created: () => Created) => {
          // Plain again at once, as a listener may register it on another router.
          Object.defineProperty(declaration, '$$state', {
            value: created,
            writable: true,
          });
          assigned(created);
        },
      });

    try {
      // SAFETY: the declaration the caller passed, which each router types as its own.
      return register(declaration as never);
    } finally {
      const { $$state } = declaration;

      if (!linked) {
        // A sealed declaration's state, once the call is over; else none was created.
        if ($$state && $$state !== previous) assigned($$state);
        else if (before) Object.defineProperty(declaration, '$$state', before);
        else delete declaration.$$state;
      }
    }
  };

  return router;
};
