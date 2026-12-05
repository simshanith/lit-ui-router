import {
  hashLocationPlugin,
  type RawParams,
  Rejection,
  RejectType,
  type StateOrName,
  type Transition,
  type TransitionOptions,
  type UIRouter,
} from '@uirouter/core';
import { Context, Data, Effect, Exit, Schema } from 'effect';
import { type LitStateDeclaration, UIRouterLit } from 'lit-ui-router';
import { type RouteSnapshot, snapshotRoute } from 'ui-router-effect';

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

class TransitionSuperseded extends Data.TaggedError('TransitionSuperseded')<{
  readonly rejection: Rejection;
  readonly message: string;
}> {}

class TransitionAborted extends Data.TaggedError('TransitionAborted')<{
  readonly rejection: Rejection;
  readonly message: string;
}> {}

class TransitionError extends Data.TaggedError('TransitionError')<{
  readonly rejection: Rejection;
  readonly message: string;
}> {}

type LocalNavigationError =
  | TransitionSuperseded
  | TransitionAborted
  | TransitionError;

const toLocalNavigationError = (cause: unknown): LocalNavigationError => {
  const rejection = Rejection.normalize(cause);
  const fields = { rejection, message: rejection.message };

  switch (rejection.type) {
    case RejectType.SUPERSEDED:
      return new TransitionSuperseded(fields);
    case RejectType.ABORTED:
      return new TransitionAborted(fields);
    default:
      return new TransitionError(fields);
  }
};

// Local stand-in for `go` until `ui-router-effect` exports it (PR #2503).
export function go(
  router: UIRouter,
  to: StateOrName,
  params?: RawParams,
  options?: TransitionOptions,
): Effect.Effect<RouteSnapshot, LocalNavigationError> {
  return Effect.tryPromise({
    try: (signal) => {
      const promise = router.stateService.go(to, params, options);
      // SAFETY: core omits `transition` on early rejections (invalid target, `supercede: false`).
      const transition = promise.transition as Transition | undefined;

      if (!transition) {
        return promise.then(() => snapshotRoute(router));
      }

      const onAbort = (): void => {
        transition.abort();
      };

      signal.addEventListener('abort', onAbort, { once: true });

      return promise
        .then(() => snapshotRoute(router))
        .finally(() => {
          signal.removeEventListener('abort', onAbort);
        });
    },
    catch: toLocalNavigationError,
  });
}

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
