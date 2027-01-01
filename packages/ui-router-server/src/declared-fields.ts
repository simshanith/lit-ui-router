// A ui-router-runtime state holds no field of its declaration's own, where core's inherits them; imports no router.

import type { HeadlessRouter } from './headless-router.ts';

/** A declaration as it registers: the registry assigns `$$state` as it creates the state. */
interface Registering {
  $$state?: () => Created;
}

interface Created {
  readonly self: Registering;
}

const UNSET = { writable: true };

// The runtime reads these off the state, where only its plugins set them: it would call a declared _initNode.
const BUILT = { views: UNSET, resolvables: UNSET, _initNode: UNSET };

type StateRegistry = Pick<HeadlessRouter, 'stateRegistry'>['stateRegistry'];

// Core's states inherit their declarations, as do a compat location's, queued ones too.
const inheritsDeclared = (registry: StateRegistry): boolean => {
  const root = registry.root();

  // oxlint-disable-next-line no-prototype-builtins -- the router's own literal, so it has the method
  return root.self.isPrototypeOf(root);
};

/** The `register` of a registry's class. */
interface RegistryClass {
  register(this: StateRegistry, declaration: never): void;
}

/**
 * `createRouter`, refusing to give it states: `withDeclaredFields` comes too
 * late for those. Routers whose states inherit their declarations, such as
 * core's, may have some.
 *
 * @param createRouter - builds one router
 * @param sample - a router it built
 *
 * @internal
 */
export const refusingStates = <R extends Pick<HeadlessRouter, 'stateRegistry'>>(
  createRouter: () => R,
  { stateRegistry }: R,
): (() => R) => {
  if (inheritsDeclared(stateRegistry)) return createRouter;

  // SAFETY: a registry is an instance of its class.
  const registryClass = Object.getPrototypeOf(stateRegistry) as RegistryClass;

  const refuse = () => {
    throw new Error('register states in routes or setup, not in the factory');
  };

  return () => {
    const { register } = registryClass;

    // On the class while the factory runs, as a state queued for its parent shows nowhere on the registry.
    registryClass.register = refuse;

    try {
      const router = createRouter();

      // Registered before the factory ran.
      if (router.stateRegistry.get()[1]) refuse();

      return router;
    } finally {
      registryClass.register = register;
    }
  };
};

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

  if (inheritsDeclared(stateRegistry)) return router;

  const root: Created = stateRegistry.root();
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
    let linked = false;

    const define = (descriptor: PropertyDescriptor): void => {
      Object.defineProperty(declaration, '$$state', descriptor);
    };

    // As the state is created: a url rule, a builder, a listener or a throw later in the call comes after.
    if (before?.configurable !== false)
      define({
        configurable: true,
        enumerable: true,
        set: (created: () => Created) => {
          // Plain again at once, as a listener may register it on another router.
          define({ value: created, writable: true });
          linked = true;
          link(created());
        },
      });

    try {
      // SAFETY: the declaration the caller passed, which each router types as its own.
      return register(declaration as never);
    } finally {
      if (!linked) {
        const { $$state } = declaration;

        // A sealed declaration's state, once the call is over; else none was created.
        if ($$state && $$state !== before?.value) link($$state());
        else if (before) define(before);
        else delete declaration.$$state;
      }
    }
  };

  return router;
};
