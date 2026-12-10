import { authCookie } from 'sample-app-routes/auth-cookie';

// A session cookie, like the sessionStorage it mirrors; Secure wherever the page is.
const write = (signedIn: boolean) => {
  const { name, value, path } = authCookie;
  const secure = location.protocol === 'https:' ? '; Secure' : '';

  document.cookie = signedIn
    ? `${name}=${value}; Path=${path}; SameSite=Lax${secure}`
    : `${name}=; Path=${path}; Max-Age=0; SameSite=Lax${secure}`;
};

/**
 * Mirrors sign-in into the cookie the docs worker's `/full-stack-app` guard
 * reads, in the `--mode full-stack-app` build only; elsewhere it does nothing.
 * sessionStorage stays the source of truth.
 */
export const mirrorAuthCookie =
  import.meta.env.VITE_SAMPLE_APP_AUTH_COOKIE === 'true'
    ? write
    : (_signedIn: boolean) => {};
