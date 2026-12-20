import type { UIRouter as CoreRouter } from '@uirouter/core';
import type { UIRouter as RuntimeRouter } from 'ui-router-runtime';

import type { SnapshotRouter } from '../route-snapshot.ts';

type Assignable<From, To> = [From] extends [To] ? true : false;

export const routersFit: [
  Assignable<CoreRouter, SnapshotRouter>,
  Assignable<RuntimeRouter, SnapshotRouter>,
] = [true, true];
