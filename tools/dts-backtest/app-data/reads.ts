import type {
  StateData,
  StateDeclaration,
  StateObject,
  Transition,
  UIRouter,
} from 'ui-router-runtime';

type Equal<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the deferred T is the identity check
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

/** Whether every read of a state's `data` has type `D`. */
export type ReadsAs<D> = [
  Equal<StateData, D>,
  Equal<StateDeclaration['data'], D | undefined>,
  Equal<StateObject['data'], D | undefined>,
  Equal<UIRouter['globals']['current']['data'], D | undefined>,
  Equal<ReturnType<Transition['to']>['data'], D | undefined>,
];

/** {@link ReadsAs} when every read does. */
export type AllTrue = [true, true, true, true, true];

/** A companion package's router type: its `find` takes no `null`, and it knows no app's `data`. */
export interface CompanionRouter {
  readonly stateRegistry: {
    readonly matcher: {
      find(
        stateOrName: string | { readonly data?: unknown },
      ): { readonly data?: unknown } | undefined;
    };
  };
}
