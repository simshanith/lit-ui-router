// The README's order in one static module: `register`, the app's elements, then the boot.
import '../../register.js';
import './app-nav.js';
import * as client from '../../client.js';
import { boot } from './boot.js';
import * as fixture from './fixture.js';

window.earlyPage.app = boot(fixture, client);
