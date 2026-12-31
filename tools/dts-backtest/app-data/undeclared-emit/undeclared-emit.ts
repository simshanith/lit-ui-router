import type {
  StateDeclaration,
  StateObject,
  UIRouter,
} from 'ui-router-runtime';
// Loads compat: the spreads' emit needs names the root leaves out, such as `Resolvable`.
import type { StateOrName } from 'ui-router-runtime/compat';

import type { Equal } from '../reads.js';

declare const router: UIRouter;

export const find = router.stateRegistry.matcher.find;

export const helpers = { find: router.stateRegistry.matcher.find };

export const useFind = () => router.stateRegistry.matcher.find;

export class Lookup {
  find = router.stateRegistry.matcher.find;
}

// oxlint-disable-next-line typescript/no-misused-spread -- emit prints the class's fields
export const spreadObject = (state: StateObject) => ({ ...state });

export const spreadDeclaration = (state: StateDeclaration) => ({ ...state });

// @ts-expect-error -- exported, emit would print a name that older releases lack
export type Unexported = import('ui-router-runtime').StateData;

// What each inferred type was before the slot.
type Find = (
  stateOrName: StateOrName | null | undefined,
  base?: StateOrName,
) => StateObject | undefined;

export const finds: Find[] = [find, helpers.find, useFind(), new Lookup().find];

export const asBefore: [
  Equal<Parameters<typeof find>, Parameters<Find>>,
  Equal<ReturnType<typeof find>, ReturnType<Find>>,
  Equal<ReturnType<typeof spreadObject>['data'], unknown>,
  Equal<ReturnType<typeof spreadDeclaration>['data'], unknown>,
] = [true, true, true, true];
