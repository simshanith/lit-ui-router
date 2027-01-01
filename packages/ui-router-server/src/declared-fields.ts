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

interface RuntimeRegistry {
  /** Internal to the runtime: every registered state, queued ones left out. */
  _states(): readonly Created[];
  /** Internal to the runtime: runs as each state registers, ahead of every listener. */
  _onState(hooks: {
    registered(state: Created): void;
    deregistered(): void;
  }): void;
}

/**
 * Makes each of the router's states inherit its declaration, as core's do, so
 * a guard that reads a declared field off the state runs as on core: those
 * registered or queued already, and those that register later. A router whose
 * states already do, such as core's, is left as it is.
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

  // SAFETY: a registry whose states don't inherit their declarations is the runtime's.
  const registry = stateRegistry as StateRegistry & RuntimeRegistry;

  // A state the wrapped register below didn't link, such as one the factory queued.
  const linkOther = (state: Created): void => {
    if (!Object.prototype.isPrototypeOf.call(state.self, state)) link(state);
  };

  // The root too, so a second call returns above.
  registry._states().forEach(linkOther);
  registry._onState({ registered: linkOther, deregistered: () => undefined });

  stateRegistry.register = (declaration: Registering) => {
    // SAFETY: the declaration the caller passed, which each router types as its own.
    const create = () => register(declaration as never);

    const before = Object.getOwnPropertyDescriptor(declaration, '$$state');

    // Sealed since an earlier registration: linkOther links its state.
    if (before?.configurable === false) return create();

    let linked = false;

    const define = (descriptor: PropertyDescriptor): void => {
      Object.defineProperty(declaration, '$$state', descriptor);
    };

    // As the state is created: a url rule, a builder, a listener or a throw later in the call comes after.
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
      return create();
    } finally {
      if (!linked) {
        if (before) define(before);
        else delete declaration.$$state;
      }
    }
  };

  return router;
};
