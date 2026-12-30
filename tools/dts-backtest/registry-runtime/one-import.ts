// Imports the registry from its runtime entry alone, and no file that registers a state.
import type {
  LineageOf,
  ParamsOf,
  RegisteredStates,
  RelativeRef,
  ResolvedParamsOf,
  StateGlob,
  StateName,
  TypedStateService,
  UncheckedRef,
} from 'ui-router-registry/runtime';

export const name: StateName = 'item';

export const params: ParamsOf<'item'> = { id: 2 };

export const read = ({ id }: ResolvedParamsOf<'item'>): number => id;

export const lineage: LineageOf<'item'> = 'item';

export const glob: StateGlob = 'item.**';

export const sibling: RelativeRef = '^.item';

// ./ui-router-registry-runtime.ts fills `Register`, not `RegisteredStates`.
export type ByHand = keyof RegisteredStates;

export const open = (service: TypedStateService, to: UncheckedRef): void => {
  void service.go('item', { id: 2 });
  void service.go(to, { anything: 1 });
};

// @ts-expect-error a misspelled state name
export const misspelled: StateName = 'itme';

// @ts-expect-error a missing required param
export const missing: ParamsOf<'item'> = {};
