// A ui-router-runtime state holds no field of its declaration's own, where core's inherits them; imports no router.

import type { HeadlessRouter } from './headless-router.ts';

interface Declaration {
  $$state?: () => Created;
}

interface Created {
  readonly self: Declaration;
}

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

/**
 * Makes each of the router's states inherit its declaration, as core's do, so
 * a guard that reads a declared field off the state runs as on core: those
 * registered or queued already, and those that register later. A router whose
 * states already do, such as core's or a compat location's, is left as it is.
 *
 * @internal
 */
export const withDeclaredFields = <
  R extends Pick<HeadlessRouter, 'stateRegistry'>,
>(
  router: R,
): R => {
  const root: Created = router.stateRegistry.root();

  if (inherits(root)) return router;

  // The state class's own, ahead of a declaration's as on core.
  const members = {
    // SAFETY: a registered state is an instance of a class.
    ...Object.getOwnPropertyDescriptors(Object.getPrototypeOf(root) as object),
    ...BUILT,
  };

  const link = (state: Created): Created => {
    if (!inherits(state))
      // SAFETY: Object.create gives an object.
      Object.setPrototypeOf(
        state,
        Object.create(state.self, members) as object,
      );

    return state;
  };

  // SAFETY: a router whose states don't inherit their declarations is the runtime's.
  const runtime = router as R & RuntimeRouter;
  const { stateRegistry } = runtime;
  const create = stateRegistry._create.bind(stateRegistry);
  const compile = runtime._compileState;

  stateRegistry._create = (declaration, name) =>
    link(create(declaration, name));
  // The root too, so a second call returns above.
  stateRegistry._states().forEach(link);

  // Defined, as viewsPlugin's setter would put this after the builders. A state the factory queued links here, and each declaration gets its last built state, as on core.
  Object.defineProperty(runtime, '_compileState', {
    configurable: true,
    writable: true,
    value: (state: Created) => {
      link(state).self.$$state = () => state;
      compile(state);
    },
  });

  return router;
};
