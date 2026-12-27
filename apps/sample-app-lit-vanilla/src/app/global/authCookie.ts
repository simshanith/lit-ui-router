import { authCookie, hasAuthCookie } from 'sample-app-routes/auth-cookie';

// A session cookie, like the sessionStorage it mirrors; Secure wherever the page is.
const write = (signedIn: boolean) => {
  const { name, value, path } = authCookie;
  const secure = location.protocol === 'https:' ? '; Secure' : '';

  document.cookie = signedIn
    ? `${name}=${value}; Path=${path}; SameSite=Lax${secure}`
    : `${name}=; Path=${path}; Max-Age=0; SameSite=Lax${secure}`;
};

/** Set in the `--mode full-stack-app` build only. */
export const mirrorsSignIn =
  import.meta.env.VITE_SAMPLE_APP_AUTH_COOKIE === 'true';

/**
 * Mirrors sign-in into the cookie the docs worker's `/full-stack-app` guard
 * reads, in the `--mode full-stack-app` build only; elsewhere it does nothing.
 * After boot, sessionStorage is the source of truth.
 */
export const mirrorAuthCookie = mirrorsSignIn
  ? write
  : (_signedIn: boolean) => {};

/**
 * Whether the server saw the sign-in on the request that loaded this page.
 * Always true outside the `--mode full-stack-app` build.
 */
export const serverSawSignIn = mirrorsSignIn
  ? () => hasAuthCookie(document.cookie)
  : () => true;
