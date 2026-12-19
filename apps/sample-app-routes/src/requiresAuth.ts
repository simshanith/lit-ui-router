// Dependency-free on its own `./requires-auth` subpath, so the client's hook and the server's setup share one criterion.

/** What a table row may put in `data`; the rows check theirs against it with `satisfies`. */
export interface StateData {
  readonly requiresAuth?: boolean;
}

/**
 * The auth guard's criteria: a destination whose `data`, merged over its
 * ancestors', sets `requiresAuth`. The table rows carry the flag, so the
 * client's hook and the `/full-stack-app` mount's `setup` match the same states.
 */
export const requiresAuth = {
  to: (state?: { readonly data?: unknown }): boolean =>
    // SAFETY: every row's data satisfies StateData where it's declared
    Boolean((state?.data as StateData | undefined)?.requiresAuth),
};
