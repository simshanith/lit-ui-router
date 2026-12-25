/** The router member a dispose callback registers through; both cores' `UIRouter` has it. */
export interface DisposableRouter {
  /** Registers an object whose `dispose` runs when the router is disposed. */
  disposable(disposable: { dispose(): void }): void;
}

const routerDisposers = new WeakMap<DisposableRouter, Set<() => void>>();

/** Runs `cleanup` when `router` is disposed, through one `disposable` per router; returns the deregistration. */
export function onRouterDispose(
  router: DisposableRouter,
  cleanup: () => void,
): () => void {
  let set = routerDisposers.get(router);

  if (!set) {
    const callbacks = new Set<() => void>();
    set = callbacks;
    routerDisposers.set(router, callbacks);
    router.disposable({
      dispose() {
        routerDisposers.delete(router);

        for (const fn of [...callbacks]) {
          fn();
        }

        callbacks.clear();
      },
    });
  }

  set.add(cleanup);

  return () => {
    set.delete(cleanup);
  };
}
