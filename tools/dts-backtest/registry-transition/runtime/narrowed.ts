// A narrowed snapshot's `current` is core's type where core is installed, so emitting it takes core loaded by name.
import type {} from '@uirouter/core';
import type { TypedRouteSnapshot } from 'ui-router-effect';

// Declaration emit must be able to name what this infers.
export const narrowed = (snapshot: TypedRouteSnapshot) =>
  snapshot.includes('item') ? snapshot : undefined;
