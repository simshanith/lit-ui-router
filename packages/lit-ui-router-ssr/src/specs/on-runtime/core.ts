// What a spec's `@uirouter/core` import becomes in the runtime lanes: ui-router-runtime, with the plugins a core router has built in.
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';

import { installCoreServices } from './plugins.ts';

export { Rejection, RejectType } from 'ui-router-runtime';

export { memoryLocationPlugin } from 'ui-router-runtime/location/memory';

export { trace } from './plugins.ts';

/** `new UIRouter()`, on the runtime. */
export class UIRouter extends RuntimeRouter {
  constructor() {
    super();
    installCoreServices(this);
  }
}
