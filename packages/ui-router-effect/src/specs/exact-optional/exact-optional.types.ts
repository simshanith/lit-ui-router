import type { UIRouter as CoreRouter } from '@uirouter/core';
import type { UIRouter as FloorRouter } from '@uirouter/core-floor';
import { Effect } from 'effect';
import type { UIRouter as RuntimeRouter } from 'ui-router-runtime';

import { errorRef, go, pendingRef, routeRef, stateScope } from '../../index.js';

declare const coreRouter: CoreRouter;

declare const floorRouter: FloorRouter;

declare const runtimeRouter: RuntimeRouter;

export const navigations = [
  go(coreRouter, 'a'),
  go(floorRouter, 'a'),
  go(runtimeRouter, 'a'),
];

export const redactedNavigations = [
  go(coreRouter, 'a', {}, { redaction: {} }),
  go(runtimeRouter, 'a', {}, { redaction: { params: 'all' } }),
  // @ts-expect-error -- `params` is a list of keys or `'all'`
  go(coreRouter, 'a', {}, { redaction: { params: 'none' } }),
];

export const coreBindings = [
  routeRef(coreRouter),
  pendingRef(coreRouter),
  errorRef(coreRouter),
  stateScope(coreRouter, 'a', Effect.void),
];

export const runtimeBindings = [
  routeRef(runtimeRouter),
  pendingRef(runtimeRouter),
  errorRef(runtimeRouter),
  stateScope(runtimeRouter, 'a', Effect.void),
];
