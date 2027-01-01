// Has ui-router-runtime read a hook's criteria as core does, which throws for one set to undefined; imports no router.

type Criterion = string | readonly string[] | boolean | (() => boolean);

interface Criteria {
  readonly [path: string | symbol]: Criterion | undefined;
}

interface Hook {
  /** Nullish on ui-router-runtime 0.10.0, when registered so. */
  matchCriteria: Criteria | null | undefined;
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

// What core reads of the criteria, at each match: the enumerable keys alone, a missing value as one that throws, and an array's holes as missing globs.
const coreView = (criteria: Criteria): Criteria =>
  // An empty target, so a frozen object's values can be replaced.
  new Proxy(
    {},
    {
      getOwnPropertyDescriptor: (_, key) =>
        Object.prototype.propertyIsEnumerable.call(criteria, key)
          ? { configurable: true, enumerable: true }
          : undefined,
      get: (_, key) => {
        const criterion = criteria[key];

        if (criterion === undefined) return refuse;

        return Array.isArray(criterion) ? Array.from(criterion) : criterion;
      },
    },
  );

// Applied as each event reads its hooks, so this reaches one registered at any time, by any route.
const refuseIn = (source: HookSource): void => {
  const getHooks = source.getHooks.bind(source);
  const viewed = new WeakSet<Hook>();

  source.getHooks = (event) => {
    const hooks = getHooks(event);

    hooks?.forEach((hook) => {
      if (viewed.has(hook)) return;

      viewed.add(hook);
      hook.matchCriteria = coreView(hook.matchCriteria ?? {});
    });

    return hooks;
  };
};

/**
 * Reads each hook's criteria as core does, on the router's transition service
 * and on each of its transitions: one set to `undefined`, such as
 * `{ to: undefined }`, throws core's error when a transition reaches it.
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
