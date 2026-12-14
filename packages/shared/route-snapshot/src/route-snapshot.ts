import {
  Glob,
  Param,
  RawParams,
  StateDeclaration,
  StateOrName,
  Transition,
  UIRouter,
} from '@uirouter/core';

// Core's isString, kept local so the snapshot takes no value import of core for it (#2667).
const isString = (value: StateOrName): value is string =>
  typeof value === 'string';

/**
 * The router's current state as one immutable value, for a reactive cell to hold.
 *
 * Taken once per successful transition; every field, `includes()` included,
 * answers for that moment. A selector asking during a later transition gets
 * the settled answer, not the in-flight one.
 */
export interface RouteSnapshot {
  /** The current state declaration (`globals.current`). */
  readonly current: StateDeclaration | undefined;

  /** The current parameter values (`globals.params`), replaced per transition. */
  readonly params: RawParams;

  /** The transition that produced this snapshot; `undefined` before the first. */
  readonly transition: Transition | undefined;

  /**
   * `StateService.includes` evaluated against this snapshot: is the state (or
   * glob pattern, e.g. `'admin.**'`) included in the snapshot's active state,
   * with these parameter values?
   */
  includes(stateOrName: StateOrName, params?: RawParams): boolean;
}

/** The snapshot of a router right now; `StateService.includes` minus the live reads. */
export function snapshotRoute(
  router: UIRouter,
  transition:
    | Transition
    | undefined = router.globals.successfulTransitions.peekTail(),
): RouteSnapshot {
  const { $current, current } = router.globals;
  // eslint-disable-next-line typescript/no-misused-spread -- snapshot StateParams' own props as a fresh plain object per transition
  const params: RawParams = { ...router.globals.params };
  const { matcher } = router.stateRegistry;

  return {
    current,
    params,
    transition,
    includes(stateOrName, values) {
      let target = stateOrName;

      if (isString(stateOrName) && Glob.is(stateOrName)) {
        if (!Glob.fromString(stateOrName).matches($current.name)) return false;
        target = $current.name;
      }

      // SAFETY: `find` returns undefined for an unregistered state, which its signature omits.
      const state = matcher.find(target, $current) as
        | ReturnType<typeof matcher.find>
        | undefined;

      if (!state || !$current.includes[state.name]) return false;

      if (!values) return true;
      const schema = state.parameters({ inherit: true, matchingKeys: values });

      // Core's Param.equals(schema, Param.values(schema, values), params): type the supplied side.
      return Param.equals(schema, Param.values(schema, values), params);
    },
  };
}
