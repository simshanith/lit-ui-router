// Core's DefType.CONFIG, the `location` of a param no url carries.
export const CORE_CONFIG_LOCATION = 2;

// ui-router-runtime's `ParamLocation` for the same.
export const RUNTIME_CONFIG_LOCATION = 'config';

/** A registered state as the param walks read it, on either router; `P` is that router's `Param`. */
export interface StateWithParams<P> {
  /** The states from the root to this one. */
  readonly path: readonly {
    /** The state's own params, by id. */
    readonly params: Readonly<Record<string, P>>;
  }[];
}

/** `state`'s params, its ancestors' first: what core's `StateObject.parameters()` returns. */
export const parametersOf = <P>(state: StateWithParams<P>): P[] =>
  state.path.flatMap(({ params }) => Object.values(params));

/** `state`'s url params, its ancestors' first: {@link parametersOf} without the config params. */
export const urlParametersOf = <
  P extends { readonly location: number | string },
>(
  state: StateWithParams<P>,
): P[] =>
  parametersOf(state).filter(
    ({ location }) =>
      location !== CORE_CONFIG_LOCATION && location !== RUNTIME_CONFIG_LOCATION,
  );
