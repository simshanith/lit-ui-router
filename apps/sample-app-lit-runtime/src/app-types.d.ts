import type { SampleAppStateData } from 'sample-app-shared/registry/bind.js';

declare global {
  // What `ui-router-runtime` types a state's `data` as in this app's program, the shared modules included.
  interface UIRouterAppTypes {
    data: SampleAppStateData;
  }
}
