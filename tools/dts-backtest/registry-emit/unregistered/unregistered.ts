import type {} from '@uirouter/core';
import type {
  RegisteredRouteTypes,
  TypedRouteSnapshot,
} from 'ui-router-registry';
import type {} from 'ui-router-registry/signals';
import type { TypedRouteSnapshot as SignalsSnapshot } from 'ui-router-signals';

// No return type is annotated: declaration emit has to name each one.
export const spread = (snapshot: TypedRouteSnapshot) => ({
  ...snapshot,
  extra: 1,
});

export const spreadSignals = (snapshot: SignalsSnapshot) => ({
  ...snapshot,
  extra: 1,
});

export const narrowed = (snapshot: TypedRouteSnapshot) =>
  snapshot.includes('item') ? snapshot : undefined;

export const members = (types: RegisteredRouteTypes) => ({ ...types });
