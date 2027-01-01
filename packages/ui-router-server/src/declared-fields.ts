// A ui-router-runtime state holds no field of its declaration's own, where core's inherits them; imports no router.

import type { HeadlessRouter } from './headless-router.ts';

interface Declaration {
  $$state?: () => Created;
}

interface Created {
  readonly self: Declaration;
}

const { setPrototypeOf } = Object;

const UNSET = { writable: true };

// The runtime reads these off the state, where only its plugins set them: it would call a declared _initNode.
const BUILT = { views: UNSET, resolvables: UNSET, _initNode: UNSET };

// What this needs of the runtime, all of it internal there.
interface RuntimeRouter {
  /** Builds a registered state, its builders included: late for one that waited for its parent. */
  _compileState(state: Created): void;
  readonly stateRegistry: {
    /** Creates a state, as it registers or queues. */
    _create(declaration: Declaration, name: string): Created;
    /** Every registered state, queued ones left out. */
    _states(): readonly Created[];
  };
}

const inherits = (state: Created): boolean =>
  Object.prototype.isPrototypeOf.call(state.self, state);

// The runtime takes a state by `instanceof Object`, which one that inherits a declaration without Object.prototype fails.
const chainOf = (declaration: Declaration): Declaration =>
  declaration instanceof Object
    ? declaration
    : new Proxy(declaration, {
        // Once it can't be extended, a proxy must report its target's own.
        getPrototypeOf: (target) =>
          Object.isExtensible(target)
            ? Object.prototype
            : Reflect.getPrototypeOf(target),
      });

/**
 * Makes each of the router's states inherit its declaration, as core's do, so
 * a guard that reads a declared field off the state runs as on core: those
 * registered or queued already, and those that register later. On a router with
 * a compat location, whose states do already, it links those that location
 * hasn't yet. A core router is left as it is.
 *
 * @throws if the router is neither core's nor a runtime one that has what this needs
 *
 * @internal
 */
export const withDeclaredFields = <
  R extends Pick<HeadlessRouter, 'stateRegistry'>,
>(
  router: R,
): R => {
  // SAFETY: each member is checked below.
  const runtime = router as R & Partial<RuntimeRouter>;
  const { stateRegistry, _compileState: compile } = runtime;
  const root: Created = stateRegistry.root();

  // Core's own: a compat location's states inherit too, over a registry that has _create.
  if (!compile && !stateRegistry._create && inherits(root)) return router;

  if (!compile || !stateRegistry._create || !stateRegistry._states)
    throw new Error('needs ui-router-runtime 0.10.0 or later');

  // The state class's own, ahead of a declaration's as on core.
  const members = {
    // SAFETY: a registered state is an instance of a class.
    ...Object.getOwnPropertyDescriptors(Object.getPrototypeOf(root) as object),
    ...BUILT,
  };

  const link = (state: Created): Created => {
    // A compat location's state inherits a declaration without Object.prototype as it is.
    if (!inherits(state) || !(state instanceof Object)) {
      // The state's own copy, made as it was created.
      Reflect.deleteProperty(state, 'abstract');

      setPrototypeOf(
        state,
        // SAFETY: setPrototypeOf returns the object it is given.
        setPrototypeOf(
          // For memory only, and no test covers it: once a prototype, V8 stores the state compactly, where the delete left it a hash table.
          setPrototypeOf(Object.create(null, members), state),
          chainOf(state.self),
        ) as object,
      );
    }

    return state;
  };

  const create = stateRegistry._create.bind(stateRegistry);

  stateRegistry._create = (declaration, name) =>
    link(create(declaration, name));
  stateRegistry._states().forEach(link);

  // Defined, as viewsPlugin's setter would put this after the builders. A state the factory queued links here, and each declaration gets its last built state, as on core.
  Object.defineProperty(runtime, '_compileState', {
    value: (state: Created) => {
      link(state).self.$$state = () => state;
      compile(state);
    },
  });

  return router;
};
