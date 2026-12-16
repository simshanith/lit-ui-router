import { Context, Data, Effect } from 'effect';
import {
  type LitStateDeclaration,
  type StateOrName,
  UIRouterLit,
} from 'lit-ui-router/runtime';
import {
  type RouteRefRouter,
  type RouteSnapshot,
  snapshotRoute,
  type TransitionStatusRouter,
} from 'ui-router-effect';
import {
  type RawParams,
  Rejection,
  RejectType,
  type TransitionOptions,
  type UIRouter,
} from 'ui-router-runtime';
import { pushStateLocationPlugin } from 'ui-router-runtime/location/push-state';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { loadStationForTransition } from './data.js';
import {
  AlertsViewElement,
  OverviewViewElement,
  StationViewElement,
} from './lit-island.js';

export class RouterService extends Context.Service<
  RouterService,
  UIRouterLit
>()('RouterService') {}

type EffectRouter = RouteRefRouter & TransitionStatusRouter;

// ui-router-effect 0.4 omits `| undefined` on `RouterTransition.success` and `globals.transition`,
// which trips `exactOptionalPropertyTypes: true` (required by `@effect/ui`) against `ui-router-runtime` 0.4.
export const asEffectRouter = (router: UIRouter): EffectRouter =>
  // SAFETY: `ui-router-runtime`'s `UIRouter` satisfies `RouteRefRouter` and `TransitionStatusRouter` at runtime.
  router as EffectRouter;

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

  const fields = {
    rejection,
    message: rejection.message ?? RejectType[rejection.type],
  };

  switch (rejection.type) {
    case RejectType.SUPERSEDED:
      return new TransitionSuperseded(fields);
    case RejectType.ABORTED:
      return new TransitionAborted(fields);
    default:
      return new TransitionError(fields);
  }
};

// Local stand-in for `go` until `ui-router-effect` exports it (PR #2503); swapping later is an import change.
export function go(
  router: UIRouter,
  to: StateOrName,
  params?: RawParams,
  options?: TransitionOptions,
): Effect.Effect<RouteSnapshot, LocalNavigationError> {
  return Effect.tryPromise({
    try: (signal) => {
      const promise = router.stateService.go(to, params, options);
      const { transition } = promise;

      if (!transition) {
        return promise.then(() => snapshotRoute(asEffectRouter(router)));
      }

      const onAbort = (): void => {
        transition.abort();
      };

      signal.addEventListener('abort', onAbort, { once: true });

      return promise
        .then(() => snapshotRoute(asEffectRouter(router)))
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
    url: '/',
    component: OverviewViewElement,
  },
  {
    name: 'station',
    url: '/stations/:stationId',
    component: StationViewElement,
    onEnter: (trans) => loadStationForTransition(trans),
  },
  {
    name: 'alerts',
    url: '/alerts',
    component: AlertsViewElement,
  },
];

export function createAppRouter(): UIRouterLit {
  const router = new UIRouterLit();

  router.plugin(pushStateLocationPlugin);
  router.plugin(urlRulesPlugin);

  // Superseded and aborted navigations are expected under switch-mode Commands and rapid cross-framework clicks.
  router.stateService.defaultErrorHandler((error) => {
    if (
      error instanceof Rejection &&
      (error.type === RejectType.SUPERSEDED ||
        error.type === RejectType.ABORTED)
    ) {
      return;
    }

    console.error(error);
  });

  for (const state of states) {
    router.stateRegistry.register(state);
  }

  router.urlService?.rules?.initial({ state: 'overview' });
  router.urlService?.rules?.otherwise({ state: 'overview' });
  // ui-router-runtime 0.4 has no urlService.listen() yet; sync on popstate so Back/Forward stays wired.
  router.urlService?.onChange((event) => {
    router.urlService?.sync(event);
  });

  router.start();

  return router;
}
