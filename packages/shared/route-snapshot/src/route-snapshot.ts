import type {
  RouterParam,
  RouterParams,
  RouterStateDeclaration,
  RouterStateObject,
  RouterStateOrName,
  RouterTransition,
} from '@repo/router-types';

/** The router surface `snapshotRoute` reads; both cores' `UIRouter` satisfies it. */
export interface SnapshotRouter {
  /** The router's current state, params and transition history. */
  readonly globals: {
    readonly $current: RouterStateObject;
    readonly current: RouterStateDeclaration | undefined;
    readonly params: RouterParams;
    readonly successfulTransitions: {
      peekTail(): RouterTransition | undefined;
    };
  };
  /** The router's state registry, to look a state up by name. */
  readonly stateRegistry: {
    readonly matcher: {
      find(
        stateOrName: RouterStateOrName,
        base?: RouterStateOrName,
      ): RouterStateObject | undefined;
    };
  };
}

const isString = (value: RouterStateOrName): value is string =>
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
  readonly current: RouterStateDeclaration | undefined;

  /** The current parameter values (`globals.params`), replaced per transition. */
  readonly params: RouterParams;

  /** The transition that produced this snapshot; `undefined` before the first. */
  readonly transition: RouterTransition | undefined;

  /**
   * `StateService.includes` evaluated against this snapshot: is the state (or
   * glob pattern, e.g. `'admin.**'`) included in the snapshot's active state,
   * with these parameter values?
   */
  includes(stateOrName: RouterStateOrName, params?: RouterParams): boolean;
}

const GLOB_LIKE = /[!,*]+/;

// Matches @uirouter/core's Glob: `*` is one segment, `**` zero or more, literals keep regex meaning.
const segmentSource = (segment: string): string => {
  if (segment === '**') return String.raw`(?:|(?:\.[^.]*)*)`;

  if (segment === '*') return String.raw`\.[^.]*`;

  return String.raw`\.` + segment;
};

const matchesGlob = (pattern: string, name: string): boolean =>
  new RegExp(`^${pattern.split('.').map(segmentSource).join('')}$`).test(
    `.${name}`,
  );

/* oxlint-disable anti-slop/no-unknown-parameters -- param values are untyped across both cores */
const paramEquals = (
  param: RouterParam,
  left: unknown,
  right: unknown,
): boolean => {
  try {
    if (param.equals) return param.equals(left, right);

    if (param.type.equals) return param.type.equals(left, right);
  } catch (error) {
    // Unlike core's includes(), which lets `date` throw on null.
    if (left != null && right != null) throw error;
  }

  // Core's ParamType.prototype.equals defaults to loose equality.
  return left == right;
};
/* oxlint-enable anti-slop/no-unknown-parameters */

/** The snapshot of a router right now; `StateService.includes` minus the live reads. */
export function snapshotRoute(
  router: SnapshotRouter,
  transition:
    | RouterTransition
    | undefined = router.globals.successfulTransitions.peekTail(),
): RouteSnapshot {
  const { $current, current } = router.globals;
  const params: RouterParams = { ...router.globals.params };
  const { matcher } = router.stateRegistry;

  return {
    current,
    params,
    transition,
    includes(stateOrName, values) {
      let target = stateOrName;

      if (isString(stateOrName) && GLOB_LIKE.test(stateOrName)) {
        if (!matchesGlob(stateOrName, $current.name)) return false;
        target = $current.name;
      }

      const state = matcher.find(target, $current);

      if (!state || !$current.includes[state.name]) return false;

      if (!values) return true;

      // Core's parameters({ inherit: true, matchingKeys }), from the path both cores keep.
      const schema = state.path
        .flatMap((node) => Object.values(node.params))
        .filter(({ id }) => Object.hasOwn(values, id));

      // Core's Param.equals(schema, Param.values(schema, values), params): type the supplied side.
      return schema.every((param) =>
        paramEquals(param, param.value(values[param.id]), params[param.id]),
      );
    },
  };
}
