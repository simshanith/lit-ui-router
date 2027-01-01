// A ui-router-runtime state holds no custom field of its declaration, where core's reads through to it; imports no router.

import type { HeadlessRouter } from './headless-router.ts';

// 'views' and 'resolvables' are built, never declared; the rest the runtime reads off `self` until the state has its own, so a copy would hide a later edit.
const NOT_COPIED: readonly PropertyKey[] = [
  'views',
  'resolvables',
  'onEnter',
  'onExit',
  'onRetain',
  'lazyLoad',
  'resolvePolicy',
];

const copyFields = (registry: HeadlessRouter['stateRegistry']): void => {
  registry.onStatesChanged((event, declarations) => {
    if (event !== 'registered') return;

    for (const declaration of declarations) {
      // Not $$state(), which another router's registration of the same object replaces.
      // SAFETY: the registry's own declaration, which each router types as its own.
      const state = registry.matcher.find(declaration as never);

      if (!state) continue;

      for (const key of Reflect.ownKeys(declaration))
        if (!(key in state) && !NOT_COPIED.includes(key))
          Object.defineProperty(
            state,
            key,
            Object.getOwnPropertyDescriptor(declaration, key)!,
          );
    }
  });
};

/**
 * Gives each state the router registers from here on its declaration's own
 * fields, so a guard that reads one off the state runs as on core, whose
 * states have them already. Call it before any state registers.
 *
 * @internal
 */
export const withDeclaredFields = <
  R extends Pick<HeadlessRouter, 'stateRegistry'>,
>(
  router: R,
): R => {
  const { stateRegistry } = router;

  if (stateRegistry.decorator) {
    // With any builder registered, the runtime's viewsPlugin copies the fields itself; this one changes nothing.
    const builder = <S, B>(state: S, parent: (state: S) => B): B =>
      parent(state);

    // SAFETY: each router types a builder's state as its own.
    stateRegistry.decorator('self', builder as never);
  } else {
    copyFields(stateRegistry);
  }

  return router;
};
