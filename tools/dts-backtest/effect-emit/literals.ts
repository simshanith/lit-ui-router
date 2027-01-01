import { Context, type Effect, type Scope } from 'effect';
import type { ResolveRouter } from 'ui-router-effect';
import {
  declaredResolves,
  effectResolve,
  provideResolve,
  type EffectResolveLiteral,
  type ProvideResolveOptions,
  type ResolveRequirementsOf,
  type ServiceKey,
} from 'ui-router-effect';

export interface Api {
  readonly api: string;
}

declare const needsApi: Effect.Effect<string, never, Api>;

declare const router: ResolveRouter;

// No type is annotated: a spread copies the literal's members, so declaration emit has to name each one.
export const spread = {
  ...effectResolve('data', () => needsApi),
  policy: { when: 'EAGER' as const },
};

export const state = {
  name: 'inbox',
  resolve: [
    {
      ...effectResolve('data', () => needsApi),
      policy: { when: 'EAGER' as const },
    },
  ],
};

export function returned(token: string) {
  return {
    ...effectResolve(token, () => needsApi),
    policy: { when: 'EAGER' as const },
  };
}

export const whole = effectResolve('data', () => needsApi);

export const provided: Effect.Effect<void, never, Scope.Scope | Api> =
  declaredResolves<ResolveRequirementsOf<[typeof state]>>(router);

// @ts-expect-error -- the spread literal still needs Api
export const missing: Effect.Effect<void, never, Scope.Scope> =
  declaredResolves<ResolveRequirementsOf<[typeof state]>>(router);

export class Catalog extends Context.Service<Catalog, string>()(
  'dts/Catalog',
) {}

export class Title extends Context.Service<Title, string>()('dts/Title') {}

export const keyedSpread = { ...provideResolve(Catalog, () => needsApi) };

export function keyedReturned() {
  return { ...provideResolve(Title, () => Catalog, { parent: Catalog }) };
}

declare const someKey: ServiceKey;

declare const annotatedOptions: ProvideResolveOptions;

declare const eitherKey: typeof Catalog | typeof Title;

/** Options that name no one parent: each load still needs Catalog. */
export const keyedUnnamed = {
  annotated: provideResolve(Title, () => Catalog, annotatedOptions),
  undefined: provideResolve(Title, () => Catalog, { parent: undefined }),
  plain: provideResolve(Title, () => Catalog, { parent: someKey }),
  union: provideResolve(Title, () => Catalog, { parent: eitherKey }),
};

export const keyedUnnamedMissing: EffectResolveLiteral<never>[] = [
  // @ts-expect-error -- still needs Catalog
  keyedUnnamed.annotated,
  // @ts-expect-error -- still needs Catalog
  keyedUnnamed.undefined,
  // @ts-expect-error -- still needs Catalog
  keyedUnnamed.plain,
  // @ts-expect-error -- still needs Catalog
  keyedUnnamed.union,
];

/** A wrapper's declaration prints the parent's exclusion unresolved. */
export function keyedGeneric<P extends ServiceKey>(parent: P) {
  return provideResolve(Title, () => Catalog, { parent });
}

export const keyedWhole = provideResolve(Catalog, () => needsApi);

export const keyedState = {
  name: 'keyed',
  resolve: [keyedSpread, keyedReturned()],
};

export const keyedProvided: Effect.Effect<void, never, Scope.Scope | Api> =
  declaredResolves<ResolveRequirementsOf<[typeof keyedState]>>(router);

// @ts-expect-error -- the spread literal still needs Api
export const keyedMissing: Effect.Effect<void, never, Scope.Scope> =
  declaredResolves<ResolveRequirementsOf<[typeof keyedState]>>(router);
