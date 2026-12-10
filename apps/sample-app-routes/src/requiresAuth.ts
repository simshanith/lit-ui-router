// Dependency-free on its own `./requires-auth` subpath, so the client's hook and the server's setup share one criterion.

/**
 * The auth guard's criteria: a destination whose `data`, merged over its
 * ancestors', sets `requiresAuth`. The table rows carry the flag, so the
 * client's hook and the `/full-stack-app` mount's `setup` match the same states.
 */
export const requiresAuth = {
  to: (state?: { readonly data?: unknown }): boolean =>
    // SAFETY: the table rows set requiresAuth only as a boolean
    Boolean(
      (state?.data as { requiresAuth?: boolean } | undefined)?.requiresAuth,
    ),
};
