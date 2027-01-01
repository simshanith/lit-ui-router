import type {
  StateDeclaration as CoreStateDeclaration,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import { type Context, Effect, type Scope } from 'effect';
import type {
  StateDeclaration as RuntimeStateDeclaration,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';
// The runtime's `Transition` gains `injector` and `addResolvable` from this entry.
import type {} from 'ui-router-runtime/resolves';

import {
  declaredResolves,
  effectResolve,
  type EffectResolveLiteral,
  type ResolveLiteral,
  type ResolveRequirementsOf,
} from '../index.js';

interface Api {
  readonly api: string;
}

interface Session {
  readonly session: string;
}

interface Catalog {
  readonly catalog: string;
}

declare const coreRouter: CoreRouter;

declare const runtimeRouter: RuntimeRouter;

declare const needsApi: Effect.Effect<string, Error, Api>;

declare const needsScope: Effect.Effect<string, never, Scope.Scope>;

declare const needsScopeAndApi: Effect.Effect<string, never, Scope.Scope | Api>;

declare const needsSession: Effect.Effect<number, never, Session>;

declare const needsCatalog: Effect.Effect<string, never, Catalog | Api>;

declare const catalogKey: Context.Key<Catalog, string>;

const home = { name: 'home', url: '/home' };

const plain = {
  name: 'plain',
  resolve: [{ token: 'x', deps: [], resolveFn: () => 1 }],
};

const objectForm = { name: 'object', resolve: { x: () => 1 } };

const pure = {
  name: 'pure',
  resolve: [effectResolve('data', () => Effect.succeed(1))],
};

const scoped = {
  name: 'scoped',
  resolve: [effectResolve('scoped', () => needsScope)],
};

const scopedApi = {
  name: 'scopedApi',
  resolve: [effectResolve('scopedApi', () => needsScopeAndApi)],
};

const stars = {
  name: 'stars',
  resolve: [effectResolve('catalog', () => needsApi)],
} satisfies CoreStateDeclaration;

const mixed = {
  name: 'mixed',
  resolve: [
    { token: 'x', resolveFn: () => 1 },
    effectResolve('pure', () => Effect.succeed(1)),
    effectResolve('session', () => needsSession),
    effectResolve('api', () => needsApi),
  ],
} satisfies RuntimeStateDeclaration;

const childWithout = {
  name: 'stars.star',
  resolve: [effectResolve('star', () => needsCatalog, { deps: ['catalog'] })],
};

const childWith = {
  name: 'stars.star',
  resolve: [
    effectResolve(
      'star',
      (_transition, injector) =>
        needsCatalog.pipe(
          Effect.provideService(catalogKey, injector.get<string>('catalog')),
        ),
      { deps: ['catalog'] },
    ),
  ],
};

/** What a runtime that provides `R`, and a scope, can run. */
type Runs<R> = Effect.Effect<void, never, Scope.Scope | R>;

type ScopeAlone<R> = [R, Scope.Scope] extends [Scope.Scope, R] ? true : false;

export const noStates: ScopeAlone<ResolveRequirementsOf<[]>> = true;

export const nothingNeeded: ScopeAlone<
  ResolveRequirementsOf<
    [typeof home, typeof plain, typeof objectForm, typeof pure]
  >
> = true;

// `no-unnecessary-type-arguments` must not ask to drop the argument in these two: later services go unchecked without it.
export const nothingYet: Runs<never> =
  declaredResolves<ResolveRequirementsOf<[typeof home, typeof pure]>>(
    coreRouter,
  );

export const scopeOnly: Runs<never> =
  declaredResolves<ResolveRequirementsOf<[typeof scoped]>>(coreRouter);

export const scopeAndApi: Runs<Api> =
  declaredResolves<ResolveRequirementsOf<[typeof scopedApi]>>(coreRouter);

// @ts-expect-error -- a scope does not provide Api
export const scopeAndApiMissing: Runs<never> =
  declaredResolves<ResolveRequirementsOf<[typeof scopedApi]>>(coreRouter);

export const provided: Runs<Api> =
  declaredResolves<ResolveRequirementsOf<[typeof home, typeof stars]>>(
    coreRouter,
  );

export const everyState: Runs<Api | Session> =
  declaredResolves<ResolveRequirementsOf<[typeof mixed, typeof pure]>>(
    runtimeRouter,
  );

export const parentProvides: Runs<Api> =
  declaredResolves<ResolveRequirementsOf<[typeof stars, typeof childWith]>>(
    coreRouter,
  );

// @ts-expect-error -- nothing provides Api
export const missing: Runs<never> =
  declaredResolves<ResolveRequirementsOf<[typeof home, typeof stars]>>(
    coreRouter,
  );

// @ts-expect-error -- Session is provided, Api is not
export const oneMissing: Runs<Session> =
  declaredResolves<ResolveRequirementsOf<[typeof mixed]>>(runtimeRouter);

// @ts-expect-error -- the child leaves out the Catalog its parent resolves
export const parentLeftOut: Runs<Api> =
  declaredResolves<ResolveRequirementsOf<[typeof stars, typeof childWithout]>>(
    coreRouter,
  );

const table = [
  home,
  { name: 'inline', resolve: [effectResolve('data', () => needsApi)] },
] as const;

export const fromTable: Runs<Api> =
  declaredResolves<ResolveRequirementsOf<typeof table>>(coreRouter);

// @ts-expect-error -- `home` beside it does not hide what the table needs
export const tableMissing: Runs<never> =
  declaredResolves<ResolveRequirementsOf<typeof table>>(coreRouter);

const list = [home, stars];

// @ts-expect-error -- a plain array can drop a member's type, so it needs `unknown`
export const fromList: Runs<Api> =
  declaredResolves<ResolveRequirementsOf<typeof list>>(coreRouter);

const annotated: CoreStateDeclaration = stars;

// @ts-expect-error -- an annotated state forgets its services
export const fromAnnotated: Runs<Api> =
  declaredResolves<ResolveRequirementsOf<[typeof annotated]>>(coreRouter);

const annotatedRuntime: RuntimeStateDeclaration = stars;

// @ts-expect-error -- an annotated state forgets its services
export const fromAnnotatedRuntime: Runs<Api> =
  declaredResolves<ResolveRequirementsOf<[typeof annotatedRuntime]>>(
    runtimeRouter,
  );

const literal: ResolveLiteral = effectResolve('data', () => needsApi);

const withLiteral = { name: 'literal', resolve: [literal] };

// @ts-expect-error -- an annotated literal forgets its services
export const fromLiteral: Runs<Api> =
  declaredResolves<ResolveRequirementsOf<[typeof withLiteral]>>(coreRouter);

const spread = {
  name: 'spread',
  resolve: [
    {
      ...effectResolve('data', () => needsApi),
      policy: { when: 'EAGER' as const },
    },
  ],
};

export const fromSpread: Runs<Api> =
  declaredResolves<ResolveRequirementsOf<[typeof spread]>>(coreRouter);

// @ts-expect-error -- a spread literal keeps its services
export const spreadMissing: Runs<never> =
  declaredResolves<ResolveRequirementsOf<[typeof spread]>>(coreRouter);

const widened = {
  name: 'widened',
  resolve: [
    { ...effectResolve('data', () => needsApi), policy: { when: 'EAGER' } },
  ],
};

export const fromWidened: Runs<Api> =
  declaredResolves<ResolveRequirementsOf<[typeof widened]>>(coreRouter);

// @ts-expect-error -- a widened policy does not hide the services
export const widenedMissing: Runs<never> =
  declaredResolves<ResolveRequirementsOf<[typeof widened]>>(coreRouter);

const inferred = [effectResolve('data', () => needsApi)];

// @ts-expect-error -- the array is inferred from a literal that needs Api alone
inferred.push(effectResolve('session', () => needsSession));

const untracked: ResolveLiteral[] = [effectResolve('data', () => needsApi)];

untracked.push(effectResolve('session', () => needsSession));

const tracked: EffectResolveLiteral<Api | Session>[] = [
  effectResolve('data', () => needsApi),
];

tracked.push(
  effectResolve('api', () => needsApi),
  effectResolve('session', () => needsSession),
);

const collected = { name: 'collected', resolve: tracked };

export const fromCollected: Runs<Api | Session> =
  declaredResolves<ResolveRequirementsOf<[typeof collected]>>(coreRouter);

// @ts-expect-error -- the annotation names Session too
export const collectedMissing: Runs<Api> =
  declaredResolves<ResolveRequirementsOf<[typeof collected]>>(coreRouter);

// Uses of `declaredResolves` itself that a second parameter or an overload would break.
export const byReference: Runs<never> = Effect.flatMap(
  Effect.succeed(coreRouter),
  declaredResolves,
);

export const perRouter = Effect.forEach([coreRouter], declaredResolves);

// Unchecked: `R` is the caller's word when it is not read from the states.
export const leftOff: Runs<never> = declaredResolves(coreRouter);

export const byHand: Runs<Api> = declaredResolves<Api>(coreRouter);
