import type {
  StateDeclaration as CoreStateDeclaration,
  Transition as CoreTransition,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import { Context, Effect, type Scope } from 'effect';
import type {
  StateDeclaration as RuntimeStateDeclaration,
  Transition as RuntimeTransition,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';
// The runtime's `Transition` gains `injector` and `addResolvable` from this entry.
import type {} from 'ui-router-runtime/resolves';

import {
  declaredResolves,
  effectResolve,
  provideResolve,
  type ProvideResolveOptions,
  readResolve,
  type ResolveInjector,
  type ResolveRequirementsOf,
  type RouteSnapshot,
  type ServiceKey,
} from '../index.js';

interface Star {
  readonly id: string;
  readonly mass: number;
}

class StarsApi extends Context.Service<
  StarsApi,
  { readonly fetchAll: Effect.Effect<readonly Star[], Error> }
>()('types/StarsApi') {}

class Session extends Context.Service<Session, { readonly user: string }>()(
  'types/Session',
) {}

class Catalog extends Context.Service<Catalog, readonly Star[]>()(
  'types/Catalog',
) {}

class OpenStar extends Context.Service<OpenStar, Star>()('types/OpenStar') {}

/** A key made without a class. */
const Title = Context.Service<string>('types/Title');

declare const coreRouter: CoreRouter;

declare const runtimeRouter: RuntimeRouter;

declare const injector: ResolveInjector;

declare const coreTransition: CoreTransition;

declare const runtimeTransition: RuntimeTransition;

/** What a runtime that provides `R`, and a scope, can run. */
type Runs<R> = Effect.Effect<void, never, Scope.Scope | R>;

const fetchAll = Effect.flatMap(StarsApi, (api) => api.fetchAll);

const firstStar = Effect.map(Catalog, (catalog) => catalog[0]);

const stars = {
  name: 'stars',
  resolve: [provideResolve(Catalog, () => fetchAll)],
} satisfies CoreStateDeclaration;

const star = {
  name: 'stars.star',
  resolve: [provideResolve(OpenStar, () => firstStar, { parent: Catalog })],
} satisfies RuntimeStateDeclaration;

const starWithoutParent = {
  name: 'stars.star',
  resolve: [provideResolve(OpenStar, () => firstStar)],
};

const starWithWrongParent = {
  name: 'stars.star',
  resolve: [provideResolve(OpenStar, () => firstStar, { parent: Session })],
};

const starWithPolicy = {
  name: 'stars.star',
  resolve: [
    provideResolve(OpenStar, () => firstStar, {
      deps: ['other'],
      policy: { async: 'NOWAIT' },
    }),
  ],
};

const beside = {
  name: 'beside',
  resolve: [
    effectResolve('user', () => Effect.map(Session, ({ user }) => user)),
    provideResolve(Title, () => Effect.succeed('title')),
  ],
};

export const provided: Runs<StarsApi> =
  declaredResolves<ResolveRequirementsOf<[typeof stars, typeof star]>>(
    coreRouter,
  );

export const besideEffectResolve: Runs<StarsApi | Session> =
  declaredResolves<ResolveRequirementsOf<[typeof stars, typeof beside]>>(
    runtimeRouter,
  );

// @ts-expect-error -- nothing provides StarsApi
export const missing: Runs<never> =
  declaredResolves<ResolveRequirementsOf<[typeof stars]>>(coreRouter);

// @ts-expect-error -- `load` asks for Catalog and names no parent
export const parentLeftOut: Runs<StarsApi> =
  declaredResolves<
    ResolveRequirementsOf<[typeof stars, typeof starWithoutParent]>
  >(coreRouter);

// @ts-expect-error -- `load` asks for Catalog, and its parent is another key
export const wrongParent: Runs<StarsApi> =
  declaredResolves<
    ResolveRequirementsOf<[typeof stars, typeof starWithWrongParent]>
  >(coreRouter);

// @ts-expect-error -- options without a parent provide nothing
export const optionsOnly: Runs<StarsApi> =
  declaredResolves<ResolveRequirementsOf<[typeof starWithPolicy]>>(coreRouter);

declare const flag: boolean;

declare const someKey: ServiceKey;

const annotatedOptions: ProvideResolveOptions = { policy: { async: 'NOWAIT' } };

const conditionalOptions: ProvideResolveOptions<typeof Catalog> = {};

/** Options whose type names no one parent: each load still needs Catalog. */
const unnamedParents = {
  annotated: provideResolve(OpenStar, () => firstStar, annotatedOptions),
  undefined: provideResolve(OpenStar, () => firstStar, { parent: undefined }),
  plain: provideResolve(OpenStar, () => firstStar, { parent: someKey }),
  union: provideResolve(OpenStar, () => firstStar, {
    parent: flag ? Catalog : Session,
  }),
};

type Requires<L> = ResolveRequirementsOf<[{ resolve: L[] }]>;

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

type UnnamedParentsRequire = {
  readonly [K in keyof typeof unnamedParents]: Same<
    Requires<(typeof unnamedParents)[K]>,
    Scope.Scope | Catalog
  >;
};

export const unnamedParentsRequire = {
  annotated: true,
  undefined: true,
  plain: true,
  union: true,
} satisfies UnnamedParentsRequire;

// @ts-expect-error -- annotated options name no parent
export const annotatedMissing: Runs<never> =
  declaredResolves<Requires<typeof unnamedParents.annotated>>(coreRouter);

const conditionalParent = provideResolve(
  OpenStar,
  () => firstStar,
  conditionalOptions,
);

// Unseen: options annotated with a parent's key exclude it, set or not.
export const conditionalUnseen: Runs<never> =
  declaredResolves<Requires<typeof conditionalParent>>(coreRouter);

export const wrongValues = [
  // @ts-expect-error -- Catalog holds stars
  provideResolve(Catalog, () => Effect.succeed('stars')),
  // @ts-expect-error -- a value wider than the service is not the service
  provideResolve(OpenStar, () => Effect.succeed({ id: 'sol' })),
  // @ts-expect-error -- a value wider than the service is not the service
  provideResolve(OpenStar, () => Effect.succeed<unknown>(1)),
  // @ts-expect-error -- a token string is not a key
  provideResolve('types/Catalog', () => fetchAll),
  // @ts-expect-error -- a token string is not a key
  provideResolve(OpenStar, () => firstStar, { parent: 'types/Catalog' }),
];

// These programs set `declaration`: what an app exports from a literal has to print.
export const literal = provideResolve(Catalog, () => fetchAll);

export const spread = { ...provideResolve(Catalog, () => fetchAll) };

export const makeLiteral = () =>
  provideResolve(OpenStar, () => firstStar, { parent: Catalog });

export const makeSpread = () => ({
  ...provideResolve(OpenStar, () => firstStar, { parent: Catalog }),
});

const withSpread = { name: 'spread', resolve: [spread, makeSpread()] };

export const fromSpread: Runs<StarsApi> =
  declaredResolves<ResolveRequirementsOf<[typeof withSpread]>>(coreRouter);

// @ts-expect-error -- a spread literal keeps its services
export const spreadMissing: Runs<never> =
  declaredResolves<ResolveRequirementsOf<[typeof withSpread]>>(coreRouter);

export const annotated = [
  provideResolve(Title, (transition: CoreTransition) =>
    Effect.succeed(transition.to().name ?? ''),
  ),
  provideResolve(Title, (transition: RuntimeTransition) =>
    Effect.succeed(transition.to().name ?? ''),
  ),
];

export const catalog: readonly Star[] = readResolve(injector, Catalog);

export const fromCore: Star = readResolve(coreTransition.injector(), OpenStar);

export const fromRuntime: Star = readResolve(
  runtimeTransition.injector(),
  OpenStar,
);

declare const snapshot: RouteSnapshot;

export const fromSnapshot: Star = readResolve(
  // SAFETY: a core router's snapshot holds its own transition.
  (snapshot.transition as CoreTransition).injector(),
  OpenStar,
);

/** Why the docs tell a reader to cast. */
export const snapshotLacksInjector: 'injector' extends keyof NonNullable<
  RouteSnapshot['transition']
>
  ? false
  : true = true;

export const title: string = readResolve(injector, Title);

// @ts-expect-error -- Session's value is not a catalog
export const wrongKey: readonly Star[] = readResolve(injector, Session);

// @ts-expect-error -- a token string is not a key
export const byToken: unknown = readResolve(injector, 'types/Catalog');

/** As `typeof import('./admin.js')` gives a lazy-loaded module's `states`. */
const lazyStates = [stars] as const;

const futureState = {
  name: 'stars.**',
  lazyLoad: () => Promise.resolve({ states: [...lazyStates] }),
} satisfies CoreStateDeclaration;

// Unseen: the future state says nothing of the StarsApi its lazy-loaded states need.
export const lazyUnseen: Runs<Session> =
  declaredResolves<ResolveRequirementsOf<[typeof beside, typeof futureState]>>(
    coreRouter,
  );

// @ts-expect-error -- naming the lazy-loaded list beside it has it checked
export const lazyNamed: Runs<Session> = declaredResolves<
  | ResolveRequirementsOf<[typeof beside, typeof futureState]>
  | ResolveRequirementsOf<typeof lazyStates>
>(coreRouter);
