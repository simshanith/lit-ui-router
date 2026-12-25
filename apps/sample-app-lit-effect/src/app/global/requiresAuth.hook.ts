import { Effect, Scope } from 'effect';
import type { UIRouterLit } from 'lit-ui-router';
import { requiresAuth } from 'sample-app-routes/requires-auth';
import { onBefore, redirect } from 'ui-router-effect';

import { runtime } from '../effect/runtime.js';
import AuthService from './authService.js';

/**
 * Protects a route that requires authentication, as an Effect transition hook.
 *
 * Redirects to /login when the user is not authenticated and the destination
 * state's `data.requiresAuth` is truthy. The redirect is a return value, so a
 * failure of the Effect stays a failure of the transition.
 */
const guard = (router: UIRouterLit) =>
  onBefore(
    router,
    // The criterion every sample app and the /full-stack-app mount's server-side guard share.
    requiresAuth,
    () =>
      Effect.sync(() =>
        AuthService.isAuthenticated()
          ? undefined
          : redirect('login', undefined, { location: false }),
      ),
    { priority: 10 },
  );

/** Registers the guard for the life of the page, on the app's runtime. */
export default function requireAuth(router: UIRouterLit): void {
  // The scope is never closed: the hook lives as long as the router does.
  const scope = runtime.runSync(Scope.make());

  runtime.runSync(Effect.provideService(guard(router), Scope.Scope, scope));
}
