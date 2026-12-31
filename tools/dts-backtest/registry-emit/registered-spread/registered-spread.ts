import type {} from '@uirouter/core';
import type { TypedRouteSnapshot } from 'ui-router-registry';

import type {} from '../states.js';

// Copied out of its interface, `includes` spells out every registered state's snapshot: too long to serialize.
export const spread = (snapshot: TypedRouteSnapshot) => ({
  ...snapshot,
  extra: 1,
});

export const rest = ({ current, ...others }: TypedRouteSnapshot) => ({
  current,
  others,
});

export const pulled = ({ includes }: TypedRouteSnapshot) => includes;
