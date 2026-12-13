import AppConfig from './appConfig.js';
import { mirrorAuthCookie, serverSawSignIn } from './authCookie.js';

/**
 * This service emulates an Authentication Service.
 */
class AuthService {
  usernames: string[];

  constructor() {
    this.usernames = [
      'myself@angular.dev',
      'devgal@angular.dev',
      'devguy@angular.dev',
    ];

    // The server answered from the cookie, so boot agrees with it: no cookie, no sign-in.
    if (this.isAuthenticated() && !serverSawSignIn()) this.logout();
    // A new tab shares the cookie but not sessionStorage; clear a cookie nothing backs.
    else mirrorAuthCookie(this.isAuthenticated());
  }

  isAuthenticated() {
    return !!AppConfig.emailAddress;
  }

  /**
   * Fake authentication function that returns a promise that is either resolved or rejected.
   *
   * Given a username and password, checks that the username matches one of the known
   * usernames (this.usernames), and that the password matches 'password'.
   *
   * Delays 800ms to simulate an async REST API delay.
   */
  authenticate(username: string, password: string) {
    // checks if the username is one of the known usernames, and the password is 'password'
    const checkCredentials = () =>
      new Promise<string>((resolve, reject) => {
        const validUsername = this.usernames.includes(username);
        const validPassword = password === 'password';
        setTimeout(() => {
          if (validUsername && validPassword) resolve(username);
          else reject(new Error('Invalid username or password'));
        }, 800);
      });

    return checkCredentials().then((authenticatedUser) => {
      AppConfig.emailAddress = authenticatedUser;
      AppConfig.save();
      mirrorAuthCookie(true);
    });
  }

  /** Logs the current user out */
  logout() {
    AppConfig.emailAddress = undefined;
    AppConfig.save();
    mirrorAuthCookie(false);
  }
}

const instance = new AuthService();

export default instance;
