import { mirrorsSignIn } from './authCookie.js';

// The mirroring build keeps its own sign-in, so agreeing with the server at boot can't sign the other mounts out.
const STORAGE_KEY = mirrorsSignIn ? 'fullStackAppConfig' : 'appConfig';

/**
 * This service stores and retrieves user preferences in session storage
 */
export class AppConfig {
  sort: string;
  emailAddress: string | undefined;
  restDelay: number;

  constructor() {
    this.sort = '+date';
    this.emailAddress = undefined;
    this.restDelay = 100;
    this.load();
  }

  load() {
    try {
      Object.assign(this, {
        ...JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '{}'),
      });
    } catch (error) {
      console.error(error);
    }
  }

  save() {
    // eslint-disable-next-line typescript/no-misused-spread -- serialize own props only
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...this }));
  }
}

const instance = new AppConfig();

export default instance;
