import {
  Context,
  Effect,
  Layer,
  Schedule,
  Schema,
  Stream,
  SubscriptionRef,
} from 'effect';
import {
  declaredResolves,
  effectResolve,
  errorRef,
  pendingRef,
  routeRef,
  stateScope,
} from 'ui-router-effect';
import type { StatesOf } from 'ui-router-registry';
// Types routeRef's snapshots by the states registered below.
import type {} from 'ui-router-registry/effect';
import { UIRouter } from 'ui-router-runtime';
import { withPlugins } from 'ui-router-runtime/installed';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { ModelViewerLibrary } from './model-viewer.ts';
import { provideResolve, provideResolveFrom } from './service-resolve.ts';
import { type Star, StarsApi } from './stars.ts';

/** What `galaxy.stars` resolves: once on entry, then kept while any star is open. */
export class Catalog extends Context.Service<Catalog, readonly Star[]>()(
  'hellogalaxy/Catalog',
) {}

/** What `galaxy.stars.star` resolves for its `:starId`. */
export class OpenStar extends Context.Service<OpenStar, Star>()(
  'hellogalaxy/OpenStar',
) {}

export class StarNotFound extends Schema.TaggedError<StarNotFound>()(
  'StarNotFound',
  { starId: Schema.String },
) {
  override get message() {
    return `No star named “${this.starId}”`;
  }
}

export const isStarNotFound = Schema.is(StarNotFound);

const loadStar = Effect.fn('loadStar')(function* (starId: string) {
  // The parent's resolve, asked for as a service: no token string, and typed by its key.
  const catalog = yield* Catalog;
  const star = catalog.find(({ id }) => id === starId);

  return star ?? (yield* new StarNotFound({ starId }));
});

// Outside the `as const` table: a StateDeclaration takes a mutable array.
const starsResolves = [
  provideResolve(Catalog, () =>
    Effect.flatMap(StarsApi, (api) => api.fetchAll),
  ),
];

const starResolves = [
  provideResolveFrom(Catalog, OpenStar, (transition) =>
    loadStar(String(transition.params().starId)),
  ),
];

// A resolve can wait for code, not just data: the state is entered once <model-viewer> is defined.
const astronautResolves = [
  effectResolve('modelViewer', () =>
    Effect.flatMap(ModelViewerLibrary, (library) => library.load),
  ),
];

const states = [
  // Visiting the bare parent forwards to the star list
  { name: 'galaxy', url: '/galaxy', redirectTo: 'galaxy.stars' },
  { name: 'galaxy.stars', url: '/stars', resolve: starsResolves },
  { name: 'galaxy.stars.star', url: '/:starId', resolve: starResolves },
  { name: 'galaxy.astronaut', url: '/astronaut', resolve: astronautResolves },
] as const;

declare module 'ui-router-registry' {
  interface RegisteredStates extends StatesOf<typeof states> {}
}

/** Seconds the open star has been on screen; `null` when none is. */
export class Observed extends Context.Service<
  Observed,
  SubscriptionRef.SubscriptionRef<number | null>
>()('hellogalaxy/Observed') {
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
export const createRouter = () => {
  // The runtime starts headless: without these, a state's url is not compiled and its `resolve` throws.
  const router = withPlugins(new UIRouter(), urlRulesPlugin, resolvesPlugin);

  states.forEach((state) => router.stateRegistry.register(state));

  router.urlService.rules.initial({ state: 'galaxy.stars' });
  router.urlService.rules.otherwise({ state: 'galaxy.stars' });
  // The page shows failures from errorRef; the default handler would also log each superseded click.
  router.stateService.defaultErrorHandler(() => {});

  return router;
};

export type AppRouter = ReturnType<typeof createRouter>;

/** A state's href. The runtime's is `null` without url rules or a url; `createRouter` installs the rules, and every state here has a url. */
export const hrefTo = (
  router: AppRouter,
  state: string,
  params?: Record<string, string>,
): string => router.stateService.href(state, params)!;

/** The router, as a service the page's Commands and Subscriptions ask for. */
export class Router extends Context.Service<Router, AppRouter>()(
  'hellogalaxy/Router',
) {
  /** Makes a router, binds the Effects its states need, then starts it; disposes it with the layer. */
  static readonly layer = (make: () => AppRouter) =>
    Layer.effect(
      Router,
      Effect.gen(function* () {
        const router = yield* Effect.acquireRelease(
          Effect.sync(make),
          (router) => Effect.sync(() => router.dispose()),
        );

        yield* declaredResolves<StarsApi | ModelViewerLibrary>(router);
        yield* stateScope(router, 'galaxy.stars.star', observeOpenStar);

        // The refs start watching when first asked for; the page asks too late to see the first transition fail.
        routeRef(router);
        pendingRef(router);
        errorRef(router);

        router.urlService.listen();
        router.urlService.sync();

        return router;
      }),
    );
}
