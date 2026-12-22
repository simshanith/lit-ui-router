/**
 * `@uirouter/core` in this app, for vite and tsc alike: `ui-router-runtime`'s
 * compat entry, with the declaration properties of two core plugins typed.
 */
export * from 'ui-router-runtime/compat';

// The shared states declare these, so they type-check here too; the runtime ignores them.
declare module 'ui-router-runtime' {
  interface StateDeclaration {
    // Sticky states and DSR are @uirouter/core plugins, out of the alpha (#2846).
    dsr?: unknown;
    sticky?: boolean;
  }
}
