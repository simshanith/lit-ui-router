/**
 * Structural router types that both `@uirouter/core` and `ui-router-runtime`
 * satisfy, so a package can accept either router without importing either
 * core's types. They name only what both cores keep on their headless
 * objects: no `StateObject.parameters()` and no `Transition.dynamic()`,
 * which `ui-router-runtime` moves to its `./compat` entry.
 *
 * @module
 */

declare global {
  // No doc comment: ui-router-runtime's copy has it, and typedoc warns on a second one for a merged interface.
  // oxlint-disable-next-line typescript/no-empty-object-type -- filled in by declaration merging
  interface UIRouterAppTypes {}
}

// Not exported: a consumer's declarations would print it as an import of our `dist/shared`.
/** What a state's `data` reads as: `UIRouterAppTypes`' `data`, or `unknown`. */
type StateData = UIRouterAppTypes extends {
  /** The declared type. */
  data?: infer D;
}
  ? D
  : unknown;

/** Untyped parameter bag: core's and the runtime's `RawParams`. */
export interface RouterParams {
  // oxlint-disable-next-line typescript/no-explicit-any, anti-slop/no-unsafe-dictionary-type -- core and runtime both type RawParams values as any
  [key: string]: any;
}

/** A transition's rejection: the fields core's and the runtime's `Rejection` share. */
export interface RouterRejection {
  /** The rejection's sequence id. */
  readonly $id: number;
  /** Core's `RejectType`: 2 superseded, 3 aborted, 4 invalid, 5 ignored, 6 error. */
  readonly type: 2 | 3 | 4 | 5 | 6;
  /** A short description of the rejection. */
  readonly message?: string | undefined;
  /** What the transition was rejected with, such as a thrown error. */
  readonly detail?: unknown;
  /** Whether a redirect superseded the transition. */
  readonly redirected?: boolean;
  /** The rejection as a printable string. */
  toString(): string;
}

/**
 * A state declaration: the fields the mirrors read. Every field is optional
 * and assignable both ways with each core's `StateDeclaration`, so it also
 * stands where a core takes a declaration as an argument.
 */
export interface RouterStateDeclaration {
  /** The state's name. */
  readonly name?: string;
  /** Whether the state is abstract. */
  readonly abstract?: boolean;
  /** The app's data for the state. */
  readonly data?: StateData;
}

/** A state name, declaration, or registered state object. */
export type RouterStateOrName = string | RouterStateDeclaration;

/** A state's param: the members core's and the runtime's `Param` share. */
export interface RouterParam {
  /** The param's id. */
  readonly id: string;
  /** The param's type. */
  readonly type: {
    /** The type's name. */
    readonly name: string;
    /** The type's equality; absent on a runtime type that compares loosely. */
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- param values are untyped across both cores
    equals?(left: unknown, right: unknown): boolean;
  };
  /** Whether the param has a default value. */
  readonly isOptional: boolean;
  /** Whether a change to the param alone leaves its state entered. */
  readonly dynamic: boolean;
  /** Whether the param holds an array; core only. */
  readonly array?: boolean;
  /** Whether a transition inherits the param's current value. */
  readonly inherit: boolean;
  /** How the url squashes the param's default value. */
  readonly squash?: boolean | string;
  /** The typed value for a raw input, or the default when absent. */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- param values are untyped across both cores
  value(raw?: unknown): unknown;
  /** Whether a value is valid for the param. */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- param values are untyped across both cores
  validates(value: unknown): boolean;
  /** The type's equality, with the loose default; runtime only. */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- param values are untyped across both cores
  equals?(left: unknown, right: unknown): boolean;
}

/** A registered state: the members core's and the runtime's `StateObject` share. */
export interface RouterStateObject {
  /** The state's name. */
  readonly name: string;
  /** The names of the state and its ancestors. */
  readonly includes: Readonly<Record<string, boolean | undefined>>;
  /** The state's ancestors from the root, the state last. */
  readonly path: readonly RouterStateObject[];
  /** The state's own params, by id. */
  readonly params: Readonly<Record<string, RouterParam>>;
  /** The state's lazy loader; core only. */
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- core's lazyLoad returns Promise<LazyLoadResult>
  lazyLoad?: (...args: never[]) => unknown;
}

/** A transition: the members core's and the runtime's `Transition` share that the mirrors read. */
export interface RouterTransition {
  /** The transition's sequence id. */
  readonly $id: number;
  /** Settles when the transition does. */
  readonly promise: Promise<unknown>;
  /** Whether the transition succeeded; `undefined` while it runs. */
  readonly success?: boolean | undefined;
  /** The state the transition leaves. */
  from(): RouterStateDeclaration;
  /** The state the transition enters. */
  to(): RouterStateDeclaration;
  /** The param values of the `to` (default) or `from` path. */
  params(pathname?: 'to' | 'from'): RouterParams;
  /** The transition's rejection, if it was rejected. */
  error(): RouterRejection | undefined;
  /** Aborts the transition. */
  abort(): void;
}

/** Hook deregistration handle: core's `Function`, the runtime's `() => void`. */
// oxlint-disable-next-line typescript/no-unsafe-function-type -- core types hook deregistration as Function
export type RouterDeregisterFn = Function;
