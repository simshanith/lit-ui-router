// A ui-router-runtime hook with a criterion set to undefined never runs, where core throws for it; imports no router.

interface Hook {
  /** Nullish on ui-router-runtime 0.10.0, when registered so. */
  matchCriteria: object | null | undefined;
}

interface HookSource {
  getHooks(event: string): readonly Hook[] | undefined;
}

interface HookedRouter {
  readonly transitionService: HookSource & {
    create(...args: never[]): HookSource;
  };
}

// A router calls a criterion for each state on its path, which is where core reads the missing one's globs.
const refuse = (): never => {
  throw new TypeError("Cannot read properties of undefined (reading 'length')");
};

// Read as each event matches its hooks, so this sees one registered at any time, by any route.
const refuseIn = (source: HookSource): void => {
  const getHooks = source.getHooks.bind(source);

  source.getHooks = (event) => {
    const hooks = getHooks(event);

    hooks?.forEach((hook) => {
      for (const [path, criterion] of Object.entries(hook.matchCriteria ?? {}))
        if (criterion === undefined)
          hook.matchCriteria = { ...hook.matchCriteria, [path]: refuse };
    });

    return hooks;
  };
};

/**
 * Makes a hook with a criterion set to `undefined`, such as
 * `{ to: undefined }`, throw core's error when a transition reaches it, on the
 * router's transition service and on each of its transitions.
 *
 * @internal
 */
export const withRefusedCriteria = <R extends object>(router: R): R => {
  // SAFETY: both routers' transition service and transitions have these, typed as their own.
  const { transitionService } = router as R & HookedRouter;
  const create = transitionService.create.bind(transitionService);

  refuseIn(transitionService);

  transitionService.create = (...args) => {
    const transition = create(...args);
    refuseIn(transition);

    return transition;
  };

  return router;
};
