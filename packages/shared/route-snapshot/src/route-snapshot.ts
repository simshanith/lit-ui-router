/** Untyped parameter bag shared by `@uirouter/core` and `ui-router-runtime`. */
export interface SnapshotParams {
  // oxlint-disable-next-line typescript/no-explicit-any, anti-slop/no-unsafe-dictionary-type -- core and runtime both type RawParams values as any
  [key: string]: any;
}

/** Minimal state declaration surface shared by `@uirouter/core` and `ui-router-runtime`. */
export interface SnapshotStateDeclaration {
  readonly name?: string;
  readonly abstract?: boolean;
  readonly data?: unknown;
}

/** A state name, declaration, or registered state object. */
export type SnapshotStateOrName = string | SnapshotStateDeclaration;

/** Minimal rejection surface shared by `@uirouter/core` and `ui-router-runtime`. */
export interface SnapshotRejection {
  readonly $id: number;
  readonly type: 2 | 3 | 4 | 5 | 6;
  readonly message?: string;
  readonly detail?: unknown;
  readonly redirected?: boolean;
  toString(): string;
}

/** Minimal transition surface shared by `@uirouter/core` and `ui-router-runtime`. */
export interface SnapshotTransition {
  readonly $id: number;
  readonly promise: Promise<unknown>;
  readonly success?: boolean;
  from(): SnapshotStateDeclaration;
  to(): SnapshotStateDeclaration;
  params(pathname?: 'to' | 'from'): SnapshotParams;
  error(): SnapshotRejection | undefined;
  abort(): void;
}

/** Minimal param surface read when matching parameters in {@link RouteSnapshot.includes}. */
export interface SnapshotParam {
  readonly id: string;
  readonly type: {
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- param values are untyped across both cores
    equals?(a: unknown, b: unknown): boolean;
  };
  // oxlint-disable-next-line anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- param values are untyped across both cores
  value(raw?: unknown): unknown;
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- param values are untyped across both cores
  equals?(a: unknown, b: unknown): boolean;
}

/** Minimal registered state object surface read by {@link snapshotRoute}. */
export interface SnapshotStateObject {
  readonly name: string;
  readonly includes: Readonly<Record<string, boolean | undefined>>;
  parameters(opts?: {
    inherit?: boolean;
    // oxlint-disable-next-line anti-slop/no-object-parameters -- matches core and runtime StateObject.parameters
    matchingKeys?: object | null;
  }): readonly SnapshotParam[];
}

/** Minimal router surface accepted by {@link snapshotRoute}. */
export interface SnapshotRouter {
  readonly globals: {
    readonly $current: SnapshotStateObject;
    readonly current: SnapshotStateDeclaration | undefined;
    readonly params: SnapshotParams;
    readonly successfulTransitions: {
      peekTail(): SnapshotTransition | undefined;
    };
  };
  readonly stateRegistry: {
    readonly matcher: {
      find(
        stateOrName: SnapshotStateOrName,
        base?: SnapshotStateOrName,
      ): SnapshotStateObject | undefined;
    };
  };
}

/**
 * The router's current state as one immutable value, for a reactive cell to hold.
 *
 * Taken once per successful transition; every field, `includes()` included,
 * answers for that moment. A selector asking during a later transition gets
 * the settled answer, not the in-flight one.
 */
export interface RouteSnapshot {
  /** The current state declaration (`globals.current`). */
  readonly current: SnapshotStateDeclaration | undefined;

  /** The current parameter values (`globals.params`), replaced per transition. */
  readonly params: SnapshotParams;

  /** The transition that produced this snapshot; `undefined` before the first. */
  readonly transition: SnapshotTransition | undefined;

  /**
   * `StateService.includes` evaluated against this snapshot: is the state (or
   * glob pattern, e.g. `'admin.**'`) included in the snapshot's active state,
   * with these parameter values?
   */
  includes(stateOrName: SnapshotStateOrName, params?: SnapshotParams): boolean;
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
  param: SnapshotParam,
  left: unknown,
  right: unknown,
): boolean => {
  if (param.equals) return param.equals(left, right);

  if (param.type.equals) return param.type.equals(left, right);

  // Core's ParamType.prototype.equals defaults to loose equality.
  // oxlint-disable-next-line eqeqeq -- matches core's ParamType.equals fallback
  return left == right;
};
/* oxlint-enable anti-slop/no-unknown-parameters */

/** The snapshot of a router right now; `StateService.includes` minus the live reads. */
export function snapshotRoute(
  router: SnapshotRouter,
  transition:
    | SnapshotTransition
    | undefined = router.globals.successfulTransitions.peekTail(),
): RouteSnapshot {
  const { $current, current } = router.globals;
  const params: SnapshotParams = { ...router.globals.params };
  const { matcher } = router.stateRegistry;

  return {
    current,
    params,
    transition,
    includes(stateOrName, values) {
      let target = stateOrName;

      // oxlint-disable-next-line anti-slop/no-runtime-typeof -- StateOrName's own union: a name or a declaration
      if (typeof stateOrName === 'string' && GLOB_LIKE.test(stateOrName)) {
        if (!matchesGlob(stateOrName, $current.name)) return false;
        target = $current.name;
      }

      const state = matcher.find(target, $current);

      if (!state || !$current.includes[state.name]) return false;

      if (!values) return true;
      const schema = state.parameters({ inherit: true, matchingKeys: values });

      return schema.every((param) =>
        paramEquals(param, param.value(params[param.id]), values[param.id]),
      );
    },
  };
}
