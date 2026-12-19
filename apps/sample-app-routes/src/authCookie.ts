// Dependency-free on its own `./auth-cookie` subpath: the /full-stack-app build writes it, the worker reads it.

/**
 * The cookie the `/full-stack-app` build mirrors its sign-in into. The apps
 * keep auth in sessionStorage, which a GET request doesn't carry; the cookie
 * does. It's a flag, not a credential: the shell it gates is public.
 */
export const authCookie = {
  name: 'sample-app-auth',
  value: '1',
  path: '/full-stack-app',
} as const;

/** Whether a `Cookie` request header carries the {@link authCookie} flag. */
export const hasAuthCookie = (header: string | null): boolean =>
  (header ?? '')
    .split(';')
    .some((pair) => pair.trim() === `${authCookie.name}=${authCookie.value}`);
