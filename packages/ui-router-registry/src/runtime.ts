/**
 * The registry for a `ui-router-runtime` router: the root's types, with
 * `TypedStateService` over the runtime's `StateService`. Register states with
 * `declare module 'ui-router-registry'`, never on this entry: a program that
 * augments both can lose the states registered here.
 * The root's `TypedRouteSnapshot` and `RegisteredRouteTypes` aren't here:
 * their transition is core's `Transition` where core is installed, and
 * `FallbackTransition` where it isn't, unless the app declares another for
 * `ui-router-registry/effect`. It emits nothing.
 *
 * @experimental
 * @module
 */
import type {
  HrefOptions,
  RawParams,
  StateDeclaration,
  StateObject,
  StateService,
  TargetState,
  TransitionOptions,
  TransitionPromise,
} from 'ui-router-runtime';

import type { TypedMethods } from './typed-methods.js';

// The root, not ./registry.js: an app's `declare module 'ui-router-registry'` needs it loaded.
export type {
  AssertNoCollisions,
  CollisionsOf,
  LineageOf,
  Register,
  RegisteredStates,
  RelativeRef,
  StateGlob,
  StateName,
  StatesOf,
  UncheckedRef,
} from './index.js';

export type {
  ParamArgs,
  ParamsOf,
  ResolvedParamsOf,
  TargetArgs,
} from './runtime-params.js';

interface RuntimeEngine {
  ref: StateDeclaration | StateObject;
  params: RawParams;
  options: TransitionOptions;
  hrefOptions: HrefOptions;
  includesOptions: { relative?: StateDeclaration | StateObject | string };
  target: TargetState;
  promise: TransitionPromise;
  reloaded: TransitionPromise;
  href: string | null;
  active: boolean | undefined;
}

type Methods = TypedMethods<RuntimeEngine>;

/**
 * A typed view of the runtime's `StateService`, with the root
 * `TypedStateService`'s checks. It is assignable both ways: a runtime router's
 * `stateService` fills it with no cast, and the view passes wherever the
 * runtime's `StateService` is expected.
 */
export interface TypedStateService extends StateService {
  /** `StateService.go`, with a registered name's params required as declared. */
  go: Methods['go'];

  /** `StateService.transitionTo`, typed as for `go`. */
  transitionTo: Methods['transitionTo'];

  /** `StateService.target`, typed as for `go`. */
  target: Methods['target'];

  /**
   * `StateService.href`, typed as for `go`; `null` when the router has no
   * `urlRulesPlugin`, or the state has no url or does not exist.
   */
  href: Methods['href'];

  /** `StateService.reload`: a registered name, an object target or an `UncheckedRef`. */
  reload: Methods['reload'];

  /** `StateService.is`, over registered names and their params; `undefined` when no such state exists. */
  is: Methods['is'];

  /** `StateService.includes`, over registered names, globs and their params; `undefined` when no such state exists. */
  includes: Methods['includes'];
}
