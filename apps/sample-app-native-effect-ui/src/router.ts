import { Context, Effect, Schema } from 'effect';
import { provideResolve, type ResolveRequirementsOf } from 'ui-router-effect';
import { type Transition, UIRouter } from 'ui-router-runtime';
import { withPlugins } from 'ui-router-runtime/installed';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { type Star, StarsApi } from './stars.ts';

declare module 'ui-router-effect' {
  interface RouteTypes {
    transition: Transition;
  }
}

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

const loadStar = Effect.fn('loadStar')(function* (starId: string) {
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
  provideResolve(
    OpenStar,
    (transition) => loadStar(String(transition.params().starId)),
    { parent: Catalog },
  ),
];

// The states of examples/hellogalaxy-effect-ui; the astronaut page needs no <model-viewer> here.
const states = [
  { name: 'galaxy', url: '/galaxy', redirectTo: 'galaxy.stars' },
  { name: 'galaxy.stars', url: '/stars', resolve: starsResolves },
  // Not `/:starId`, which takes `/stars/` for a star with no id.
  { name: 'galaxy.stars.star', url: '/{starId:[^/]+}', resolve: starResolves },
  { name: 'galaxy.astronaut', url: '/astronaut' },
] as const;

/** The services the states' resolves ask for. */
export type StateRequirements = ResolveRequirementsOf<typeof states>;

/** The app's first screen. */
export const START_STATE = 'galaxy.stars';

/** Its url. */
export const START_URL = '/galaxy/stars';

/** A router with the app's states and no location yet. */
export const createRouter = () => {
  const router = withPlugins(new UIRouter(), urlRulesPlugin, resolvesPlugin);

  states.forEach((state) => router.stateRegistry.register(state));

  router.urlService.rules.initial({ state: START_STATE });
  router.urlService.rules.otherwise({ state: START_STATE });
  // The page shows failures from errorRef.
  router.stateService.defaultErrorHandler(() => undefined);

  return router;
};

export type AppRouter = ReturnType<typeof createRouter>;
