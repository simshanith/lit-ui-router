/**
 * `@uirouter/core` in this app, for vite and tsc alike: `ui-router-runtime`'s
 * compat entry, plus the names the shared code imports that it lacks.
 */
import type { StateDeclaration, StateObject } from 'ui-router-runtime/compat';

export * from 'ui-router-runtime/compat';

// isFunction, StateOrName and LazyLoadResult live here until compat exports them (#2845).
export const isFunction = (
  value: unknown,
): value is (...args: never[]) => void => typeof value === 'function';

export type StateOrName = string | StateDeclaration | StateObject;

export interface LazyLoadResult {
  states?: StateDeclaration[];
}

// The shared states declare these, so they type-check here too; the runtime ignores them.
declare module 'ui-router-runtime' {
  interface StateDeclaration {
    // Sticky states and DSR are @uirouter/core plugins, out of the alpha (#2846).
    dsr?: unknown;
    sticky?: boolean;
    // Future states throw on the runtime (#2840).
    lazyLoad?: () => Promise<LazyLoadResult>;
  }
}
