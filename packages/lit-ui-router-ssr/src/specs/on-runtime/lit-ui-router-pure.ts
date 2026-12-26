// What a spec's `lit-ui-router/pure` import becomes in the runtime lanes. No tag is defined here: the specs register the served ones.
import { UIRouterLit as RuntimeRouterLit } from '../../../../lit-ui-router/src/runtime-pure.ts';

import { installCoreServices } from './plugins.ts';

export * from '../../../../lit-ui-router/src/runtime-pure.ts';

/** `new UIRouterLit()`, on the runtime. */
export class UIRouterLit extends RuntimeRouterLit {
  constructor() {
    super();
    installCoreServices(this);
  }
}
