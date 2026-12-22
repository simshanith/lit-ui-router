/**
 * The resolve system's declaration types, apart from its classes so the
 * state tree can type `resolve` without importing the resolves module.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unsafe-dictionary-type, typescript/no-explicit-any, typescript/no-unsafe-function-type, typescript/no-unnecessary-type-parameters -- core's injector's `get<T>` is a caller-chosen cast, and core's DI tokens, resolve values and resolve functions are untyped (`any`, `Function`) */

import type { Resolvable } from './resolve-context.ts';

/** When a resolvable is fetched: as its state is entered, or as the transition starts. */
export type PolicyWhen = 'LAZY' | 'EAGER';

/** A function the resolve value passes through; the transition waits for its promise. */
export type CustomAsyncPolicy = (data: any) => Promise<any>;

/** Whether the transition waits for a resolvable's promise, and unwraps it. */
export type PolicyAsync = 'WAIT' | 'NOWAIT' | CustomAsyncPolicy;

/** How a resolvable is processed: core's `ResolvePolicy`. */
export interface ResolvePolicy {
  /** `LAZY` (the default) fetches as the state is entered, `EAGER` as the transition starts. */
  when?: PolicyWhen;
  /** `WAIT` (the default) waits for and unwraps a promise; `NOWAIT` hands the promise on. */
  async?: PolicyAsync;
}

/** A plain object that declares a resolvable: core's `ResolvableLiteral`. */
export interface ResolvableLiteral {
  /** The token the value is injected by. */
  token: any;
  /** Called with the `deps` values; returns the value or a promise of it. */
  resolveFn: Function;
  /** Overrides the state's and the default policy. */
  policy?: ResolvePolicy;
  /** The tokens of the values `resolveFn` is called with. */
  deps?: any[];
  /** Pre-resolved data. */
  data?: any;
}

/** An object shaped like an Angular provider: core's `ProviderLike`. */
export interface ProviderLike {
  /** The token the value is injected by. */
  provide: any;
  /** A class constructed with no arguments. */
  useClass?: any;
  /** Called with the `deps` values. */
  useFactory?: Function;
  /** The value itself. */
  useValue?: any;
  /** Another token, whose value is reused. */
  useExisting?: any;
  /** The tokens of the values `useFactory` is called with. */
  deps?: any[];
}

/** An entry of a state's array-form `resolve`: core's `ResolveTypes`. */
export type ResolveTypes = Resolvable | ResolvableLiteral | ProviderLike;

/** A function to inject, or array notation: its tokens, then the function. */
export type IInjectable = Function | any[];

/** A state's `resolve`: an array of resolvables, or an object of injectables by token. */
export type StateResolve = ResolveTypes[] | Record<string, IInjectable>;

/** Core's `$InjectorLike`: the native injector a `UIInjector` falls back to. */
export interface InjectorLike {
  /** Whether a function must name its dependencies rather than have them inferred. */
  strictDi?: boolean;
  /** The native value for the token. */
  get(token: any): any;
  /** Whether the native injector holds the token. */
  has(token: any): boolean;
  /** Calls the function with its dependencies. */
  invoke(fn: IInjectable, context?: any, locals?: Record<string, any>): any;
  /** The tokens the function depends on. */
  annotate(fn: IInjectable, strictDi?: boolean): any[];
}

/** Core's `services`, as far as resolves read them. */
export interface Services {
  /** The native injector, which also infers resolve functions' dependencies. */
  $injector: InjectorLike;
}

/** Resolve values for a path: core's `UIInjector`. */
export interface UIInjector {
  /**
   * The resolved value for the token, a `NOWAIT` resolvable's promise, or else
   * the native injector's value. Throws for a resolvable not yet resolved.
   */
  get<T = any>(token: any): T;
  /** A promise of the value for the token, fetching the resolvable if it hasn't been. */
  getAsync<T = any>(token: any): Promise<T>;
  /** The native injector's value for the token. */
  getNative<T = any>(token: any): T;
}
