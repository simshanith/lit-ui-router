import type { UIRouter as CoreRouter } from '@uirouter/core';
import type { UIRouter as FloorRouter } from '@uirouter/core-floor';
import type { UIRouter as RuntimeRouter } from 'ui-router-runtime';

import type { ObservableRouter } from '../observable-router.ts';

type Assignable<From, To> = [From] extends [To] ? true : false;

export const routersFit: [
  Assignable<CoreRouter, ObservableRouter>,
  Assignable<FloorRouter, ObservableRouter>,
  Assignable<RuntimeRouter, ObservableRouter>,
] = [true, true, true];
