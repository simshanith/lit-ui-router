import type { StateDeclaration } from '@uirouter/core';
import type { TypedRouteSnapshot } from 'ui-router-registry';

import type { Equal, ReadsAs, Untyped } from '../reads.js';

export const reads: ReadsAs<Untyped> = [true, true];

type Snapshot = TypedRouteSnapshot['current'];

// Nothing declared and nothing registered: core's own type, not a copy of it.
export const same: Equal<Snapshot, StateDeclaration | undefined> = true;
