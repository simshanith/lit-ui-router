import { servicesPlugin, UIRouter } from '@uirouter/core';
import {
  Context,
  Data,
  Effect,
  Layer,
  Schedule,
  Stream,
  SubscriptionRef,
} from 'effect';
import { declaredResolves, stateScope } from 'ui-router-effect';
import type { StatesOf } from 'ui-router-registry';
// Types routeRef's snapshots by the states registered below.
import type {} from 'ui-router-registry/effect';

import { provideResolve, provideResolveFrom } from './service-resolve.ts';
import { type Star, StarsApi } from './stars.ts';

/** What the `stars` state resolves: once on entry, then kept while any star is open. */
export class Catalog extends Context.Service<Catalog, readonly Star[]>()(
  'Catalog',
) {}

/** What the `stars.star` state resolves for its `:starId`. */
export class OpenStar extends Context.Service<
  OpenStar,
  { readonly star: Star; readonly fact: string }
>()('OpenStar') {}

export class StarNotFound extends Data.TaggedError('StarNotFound')<{
  readonly message: string;
}> {}

const loadCatalog = () => Effect.flatMap(StarsApi, (api) => api.list);

const loadStar = Effect.fn('loadStar')(function* (starId: string) {
  // The parent's resolve, asked for as a service: no token string, and typed by its key.
  const catalog = yield* Catalog;
  const star = catalog.find(({ id }) => id === starId);

  if (!star) {
    return yield* new StarNotFound({ message: `No star named “${starId}”` });
  }

  const api = yield* StarsApi;

  return { star, fact: yield* api.fact(star.id) };
});

// Outside the `as const` table: core's StateDeclaration takes a mutable array.
const starsResolves = [provideResolve(Catalog, loadCatalog)];

const starResolves = [
  provideResolveFrom(Catalog, OpenStar, (transition) =>
    loadStar(String(transition.params().starId)),
  ),
];

const states = [
  { name: 'stars', url: '/stars', resolve: starsResolves },
  { name: 'stars.star', url: '/:starId', resolve: starResolves },
] as const;

declare module 'ui-router-registry' {
  interface RegisteredStates extends StatesOf<typeof states> {}
}

/** Seconds the open star has been on screen; `null` when none is. */
export class Observed extends Context.Service<
  Observed,
  SubscriptionRef.SubscriptionRef<number | null>
>()('Observed') {
  static readonly layer = Layer.effect(
    Observed,
    SubscriptionRef.make<number | null>(null),
  );
}

// The page is one component for every state, so "while this star is open" is a state's lifetime, not a component's.
const observeOpenStar = Effect.gen(function* () {
  const observed = yield* Observed;

  yield* Effect.addFinalizer(() => SubscriptionRef.set(observed, null));
  yield* Stream.fromSchedule(Schedule.spaced('1 second')).pipe(
    Stream.runForEach((tick) => SubscriptionRef.set(observed, tick + 1)),
  );
});

/** A router with the app's states; the caller picks its location plugin. */
export const createRouter = (): UIRouter => {
  const router = new UIRouter();

  router.plugin(servicesPlugin);

  states.forEach((state) => router.stateRegistry.register(state));

  router.urlService.rules.initial({ state: 'stars' });
  router.urlService.rules.otherwise({ state: 'stars' });
  // The page shows failures from errorRef; core would also log each superseded click.
  router.stateService.defaultErrorHandler(() => {});

  return router;
};

/** The router, as a service the page's Commands and Subscriptions ask for. */
export class Router extends Context.Service<Router, UIRouter>()('Router') {
  /** Binds the Effects the states need to `router`, then starts it. */
  static readonly layer = (router: UIRouter) =>
    Layer.effect(
      Router,
      Effect.gen(function* () {
        yield* Effect.addFinalizer(() => Effect.sync(() => router.dispose()));
        yield* declaredResolves<StarsApi>(router);
        yield* stateScope(router, 'stars.star', observeOpenStar);

        router.urlService.listen();
        router.urlService.sync();

        return router;
      }),
    );
}
