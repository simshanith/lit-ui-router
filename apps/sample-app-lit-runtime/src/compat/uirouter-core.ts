/**
 * `@uirouter/core` in this app, for vite and tsc alike: `ui-router-runtime`'s
 * compat entry, with the declaration property of the DSR plugin typed.
 */
export * from 'ui-router-runtime/compat';

// The shared states declare it, and the plugin's own typings augment core's modules, not the runtime's.
declare module 'ui-router-runtime' {
  interface StateDeclaration {
    /** Read by `@uirouter/dsr`. */
    dsr?: unknown;
  }
}
