/**
 * The resolves plugin: core's `Resolvable` and `ResolveContext`, states'
 * `resolve` and `resolvePolicy`, `Transition#injector()`, `getResolveTokens()`
 * and `addResolvable()`, and the resolve transition hooks, opt-in so headless
 * bundles hold none of them.
 *
 * @module resolves
 */

export {
  defaultResolvePolicy,
  NATIVE_INJECTOR_TOKEN,
  Resolvable,
  ResolveContext,
  resolvePolicies,
  resolvesPlugin,
  services,
} from './resolve-context.ts';

export type {
  ResolvesPlugin,
  ResolvesPluginOptions,
} from './resolve-context.ts';

export type {
  CustomAsyncPolicy,
  IInjectable,
  InjectorLike,
  PolicyAsync,
  PolicyWhen,
  ProviderLike,
  ResolvableLiteral,
  ResolvePolicy,
  ResolveTypes,
  Services,
  StateResolve,
  UIInjector,
} from './resolve-types.ts';
