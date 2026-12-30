import type {} from '@uirouter/core';
import type { TypedRouteSnapshot } from 'ui-router-registry';

import type {} from '../states.js';

// Inferred, it spells out every registered state's snapshot: too long to serialize.
export const spread = (snapshot: TypedRouteSnapshot) => ({
  ...snapshot,
  extra: 1,
});
