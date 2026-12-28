// Lit may never disconnect a removed link (hydrate support, standalone `render()`), so whatever outlives its page holds it weakly.
import type { UIRouterLit } from './core.js';
import { noUnsubscribe } from './no-unsubscribe.js';
import { subscribeRouter } from './router-subscription.js';
import type { RouterSubscription } from './router-subscription.js';

/** What a source holds for a link: the call through to it, and the way to unsubscribe that call. */
interface Stub<Args extends unknown[]> {
  (...args: Args): void;
  drop?: () => void;
}

/** At module scope: made in {@link subscribeWeakly}, it would keep that call's scope, and so the first router, for good. */
const dropStub = (held: WeakRef<Pick<Stub<never>, 'drop'>>): void => {
  held.deref()?.drop?.();
};

/**
 * Drops a stub once its callback is collected. It holds the stub weakly: the
 * unsubscribe reaches the source, and a router may lead back to the page.
 * Made on first use: some server runtimes lack the global, and a server render
 * subscribes to nothing.
 */
let collected:
  | FinalizationRegistry<WeakRef<Pick<Stub<never>, 'drop'>>>
  | undefined;

/**
 * Subscribes a stub that calls `callback` for as long as it is reachable from
 * elsewhere, and unsubscribes once it is collected. The source alone keeps the
 * stub, so nothing here outlives the source.
 *
 * @param register - subscribes the stub, and returns the unsubscribe, or
 *   {@link noUnsubscribe} when the source kept nothing
 * @returns the unsubscribe
 * @internal
 */
export const subscribeWeakly = <Args extends unknown[]>(
  callback: (...args: Args) => void,
  register: (stub: (...args: Args) => void) => () => void,
): (() => void) => {
  const ref = new WeakRef(callback);

  const stub: Stub<Args> = (...args) => {
    ref.deref()?.(...args);
  };

  const unsubscribe = register(stub);

  if (unsubscribe === noUnsubscribe) return noUnsubscribe;

  stub.drop = unsubscribe;
  collected ??= new FinalizationRegistry(dropStub);
  collected.register(callback, new WeakRef(stub), ref);

  return () => {
    collected?.unregister(ref);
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
