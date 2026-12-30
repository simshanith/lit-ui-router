import type {} from '@uirouter/core';
import type {
  RegisteredRouteTypes,
  TypedRouteSnapshot,
} from 'ui-router-registry';

import type {} from '../states.js';

export const narrowed = (snapshot: TypedRouteSnapshot) =>
  snapshot.includes('item') ? snapshot : undefined;

export const members = (types: RegisteredRouteTypes) => ({ ...types });

// Annotated, a full spread emits on every version; ../registered-spread infers it.
export const spread = (
  snapshot: TypedRouteSnapshot,
): TypedRouteSnapshot & { extra: number } => ({ ...snapshot, extra: 1 });
