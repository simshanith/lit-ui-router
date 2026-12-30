import type {} from '@uirouter/core';
import type {
  RegisteredRouteTypes,
  TypedRouteSnapshot,
} from 'ui-router-registry';
import type {} from 'ui-router-registry/signals';
import type { RouterSignals } from 'ui-router-signals';

import type {} from '../states.js';

// No return type is annotated: declaration emit has to name each one.
export const returned = (snapshot: TypedRouteSnapshot) => snapshot;

export const signalsRoute = (signals: RouterSignals) => signals.route.get();

export const isItem = (snapshot: TypedRouteSnapshot) =>
  snapshot.includes('item');

export const narrowed = (snapshot: TypedRouteSnapshot) =>
  snapshot.includes('item') ? snapshot : undefined;

export const members = (types: RegisteredRouteTypes) => ({ ...types });

// Annotated, a full spread emits on every version; ../registered-spread infers it.
export const spread = (
  snapshot: TypedRouteSnapshot,
): TypedRouteSnapshot & { extra: number } => ({ ...snapshot, extra: 1 });

export const narrowedSpread = (
  snapshot: TypedRouteSnapshot,
):
  | (RegisteredRouteTypes['snapshots']['item'] & { extra: number })
  | undefined =>
  snapshot.includes('item') ? { ...snapshot, extra: 1 } : undefined;

export const id = (snapshot: TypedRouteSnapshot): number | undefined =>
  narrowedSpread(snapshot)?.params.id;
