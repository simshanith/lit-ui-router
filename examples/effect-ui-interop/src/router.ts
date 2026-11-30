import {
  hashLocationPlugin,
  type RawParams,
  type Transition,
} from '@uirouter/core';
import { Context, Data, Effect, Exit, Schema } from 'effect';
import { type LitStateDeclaration, UIRouterLit } from 'lit-ui-router';

import { findStation, type Station } from './data.js';
import {
  AlertsViewElement,
  OverviewViewElement,
  StationViewElement,
} from './lit-island.js';

const resolveStation = (id: string): Promise<Station> =>
  new Promise((resolve, reject) => {
    setTimeout(() => {
      const station = findStation(id);

      if (station) {
        resolve(station);
      } else {
        reject(new Error(`Unknown station: ${id}`));
      }
    }, 240);
  });

const StationParamsSchema = Schema.Struct({
  stationId: Schema.String,
});

const decodeStationParams = Schema.decodeUnknownExit(StationParamsSchema);

export const readStationId = (params: RawParams): string | null =>
  Exit.match(decodeStationParams(params), {
    onFailure: () => null,
    onSuccess: ({ stationId }) => stationId,
  });

export class RouterService extends Context.Service<
  RouterService,
  UIRouterLit
>()('RouterService') {}

export class NavigationError extends Data.TaggedError('NavigationError')<{
  readonly message: string;
}> {}

export interface StationRouteParams {
  readonly stationId: string;
}

// Local wrapper around `router.stateService.go` — replaced by `go` from `ui-router-effect` once PR #2503 is released.
export const navigateTo = (
  router: UIRouterLit,
  state: string,
  params?: StationRouteParams,
): Effect.Effect<void, NavigationError> =>
  Effect.tryPromise({
    try: () => router.stateService.go(state, params),
    catch: (cause) =>
      new NavigationError({
        message: cause instanceof Error ? cause.message : String(cause),
      }),
  }).pipe(Effect.asVoid);

const states: readonly LitStateDeclaration[] = [
  {
    name: 'overview',
    url: '/overview',
    component: OverviewViewElement,
  },
  {
    name: 'station',
    url: '/stations/:stationId',
    component: StationViewElement,
    resolve: [
      {
        token: 'station',
        deps: ['$transition$'],
        resolveFn: (trans: Transition) => {
          const stationId = readStationId(trans.params());

          if (!stationId) {
            return Promise.reject(new Error('Missing stationId parameter'));
          }

          return resolveStation(stationId);
        },
      },
    ],
  },
  {
    name: 'alerts',
    url: '/alerts',
    component: AlertsViewElement,
  },
];

export function createAppRouter(): UIRouterLit {
  const router = new UIRouterLit();

  router.plugin(hashLocationPlugin);
  router.trace.enable('TRANSITION');

  for (const state of states) {
    router.stateRegistry.register(state);
  }

  router.urlService.rules.initial({ state: 'overview' });
  router.urlService.rules.otherwise({ state: 'overview' });

  router.start();

  return router;
}
