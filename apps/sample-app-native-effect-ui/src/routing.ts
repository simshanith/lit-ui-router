import * as Linking from '@effect/ui-native/kit/Linking';
import { Context, Effect, Layer, Option } from 'effect';
import { declaredResolves, errorRef, routeRef } from 'ui-router-effect';
import {
  memoryHistoryLocationPlugin,
  type MemoryHistoryLocationService,
} from 'ui-router-runtime/location/memory-history';

import {
  type AppRouter,
  createRouter,
  type StateRequirements,
} from './router.ts';
import { launchHistory, type SavedSession, SessionStorage } from './session.ts';

/** The router and its location, as a service the page's Commands and Subscriptions ask for. */
export class Routing extends Context.Service<
  Routing,
  {
    readonly router: AppRouter;
    readonly location: MemoryHistoryLocationService;
  }
>()('hellogalaxy/Routing') {
  /** Starts the router where the launch says, and saves the session after each navigation. */
  static readonly layer = Layer.effect(
    Routing,
    Effect.gen(function* () {
      const storage = yield* SessionStorage;

      const router = yield* Effect.acquireRelease(
        Effect.sync(createRouter),
        (router) => Effect.sync(() => router.dispose()),
      );

      yield* declaredResolves<StateRequirements>(router);

      // Read once: Android keeps reporting the launch link while the app runs, warm links included.
      const launchUrl = yield* Linking.initialURL.pipe(
        Effect.map(Option.getOrNull),
        Effect.orElseSucceed(() => null),
      );

      const text = storage.read();

      // SAFETY: only the onSuccess hook below writes it.
      const saved = text === null ? null : (JSON.parse(text) as SavedSession);

      const { service: location } = router.plugin(memoryHistoryLocationPlugin, {
        html5Mode: true,
        history: launchHistory(router, launchUrl, saved),
      });

      router.transitionService.onSuccess({}, () => {
        storage.write(
          JSON.stringify({
            history: location.history,
            launchUrl,
          } satisfies SavedSession),
        );
      });

      // The refs start watching when first asked for; the page asks too late to see the first transition fail.
      routeRef(router);
      errorRef(router);

      router.urlService.listen();
      router.urlService.sync();

      return { router, location };
    }),
  );
}
