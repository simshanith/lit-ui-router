// A ui-router-runtime state holds no field of its declaration's own, where core's inherits them; imports no router.

import type { HeadlessRouter } from './headless-router.ts';

interface Declaration {
  readonly name?: string;
}

interface Created {
  readonly self: Declaration;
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
  /** Internal to the runtime: builds a state, ahead of every url rule, builder and listener. */
  _create(declaration: Declaration, name: string): Created;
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

  // The state class's own, ahead of a declaration's as on core.
  const members = {
    // SAFETY: a registered state is an instance of a class.
    ...Object.getOwnPropertyDescriptors(Object.getPrototypeOf(root) as object),
    ...BUILT,
  };

  const link = <S extends Created>(state: S): S =>
    // SAFETY: setPrototypeOf returns the state it was given.
    Object.setPrototypeOf(
      state,
      // SAFETY: Object.create gives an object.
      Object.create(state.self, members) as object,
    ) as S;

  // SAFETY: a registry whose states don't inherit their declarations is the runtime's.
  const registry = stateRegistry as StateRegistry & RuntimeRegistry;

  // A state created before this, such as one the factory queued.
  const linkOther = (state: Created): void => {
    if (Object.prototype.isPrototypeOf.call(state.self, state)) return;

    // A builder left it copies of its declaration's fields, which would hide later edits.
    for (const [key, value] of Object.entries(state)) {
      const own = Object.getOwnPropertyDescriptor(state.self, key);

      // A getter may give a new object each time; one with a setter may hold what a builder wrote.
      if (
        !(key in root) &&
        ((own?.get && !own.set) ||
          // oxlint-disable-next-line anti-slop/no-reflect-get -- property access can't pass the receiver
          value === Reflect.get(state.self, key, state))
      )
        Reflect.deleteProperty(state, key);
    }

    link(state);
  };

  const create = registry._create.bind(registry);

  registry._create = (declaration, name) => link(create(declaration, name));
  // The root too, so a second call returns above.
  registry._states().forEach(linkOther);
  registry._onState({ registered: linkOther, deregistered: () => undefined });

  return router;
};
