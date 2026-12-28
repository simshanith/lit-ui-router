// Lit may never disconnect a removed link (hydrate support, standalone `render()`), so whatever outlives its page holds it weakly.
import type { UIRouterLit } from './core.js';
import { noUnsubscribe } from './no-unsubscribe.js';
import { subscribeRouter } from './router-subscription.js';
import type { RouterSubscription } from './router-subscription.js';

/** Runs a subscription's unsubscribe once its callback is collected. Made on first use: some server runtimes lack the global, and a server render subscribes to nothing. */
let dropped: FinalizationRegistry<() => void> | undefined;

/**
 * Subscribes a stub that calls `callback` for as long as it is reachable from
 * elsewhere, and unsubscribes once it is collected.
 *
 * Whatever `register` returns or keeps must not lead back to `callback`: the
 * registry holds it until `callback` is collected, which would then never be.
 *
 * @param register - subscribes the stub, and returns the unsubscribe
 * @returns the unsubscribe
 * @internal
 */
export const subscribeWeakly = <Args extends unknown[]>(
  callback: (...args: Args) => void,
  register: (stub: (...args: Args) => void) => () => void,
): (() => void) => {
  const ref = new WeakRef(callback);

  const unsubscribe = register((...args) => {
    ref.deref()?.(...args);
  });

  dropped ??= new FinalizationRegistry((drop) => {
    drop();
  });
  dropped.register(callback, unsubscribe, ref);

  return () => {
    dropped?.unregister(ref);
    unsubscribe();
  };
};

/**
 * `router.stateRegistry.onStatesChanged`, through {@link subscribeWeakly}.
 *
 * @internal
 */
export const onStatesChangedWeakly = (
  router: UIRouterLit,
  callback: () => void,
): (() => void) =>
  subscribeWeakly(callback, (stub) =>
    router.stateRegistry.onStatesChanged(stub),
  );

/**
 * {@link subscribeRouter}, through {@link subscribeWeakly}: a `<ui-router>`
 * on its placeholder router keeps every subscriber.
 *
 * @internal
 */
export const subscribeRouterWeakly = (
  target: Element,
  onReplaced: (router: UIRouterLit, ended: boolean) => void,
): RouterSubscription => {
  let found!: RouterSubscription;

  const unsubscribe = subscribeWeakly(onReplaced, (stub) => {
    found = subscribeRouter(target, stub);

    return found.unsubscribe ?? noUnsubscribe;
  });

  return {
    router: found.router,
    unsubscribe: found.unsubscribe && unsubscribe,
  };
};
