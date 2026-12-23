/**
 * The typed state service for a `ui-router-runtime` router. Register states
 * through `ui-router-registry` as usual, and import `TypedStateService` from
 * here instead of the root. It emits nothing.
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
