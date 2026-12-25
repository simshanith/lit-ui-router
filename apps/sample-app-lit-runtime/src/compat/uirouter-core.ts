/**
 * `@uirouter/core` in this app, for vite and tsc alike: `ui-router-runtime`'s
 * compat entry, with the declaration properties of two core plugins typed.
 */
export * from 'ui-router-runtime/compat';

// The shared states declare these, and each plugin's own typings augment core's modules, not the runtime's.
declare module 'ui-router-runtime' {
  interface StateDeclaration {
    /** Read by `@uirouter/dsr`. */
    dsr?: unknown;
    /** Ignored until the sticky-states plugin loads on the runtime (#3050). */
    sticky?: boolean;
  }
}
