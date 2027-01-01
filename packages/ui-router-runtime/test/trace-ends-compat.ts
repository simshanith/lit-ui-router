import {
  memoryLocationPlugin,
  resolvesPlugin,
  trace,
  UIRouter,
  viewsPlugin,
} from '../src/compat.ts';

import { traceKit } from './trace-cases.ts';
import type { TraceEngine } from './trace-cases.ts';

/** The runtime through ./compat: its location plugin installs the `trace` singleton. */
export const compatTrace: TraceEngine = {
  name: 'ui-router-runtime/compat',
  create() {
    const router = new UIRouter();

    router.plugin(memoryLocationPlugin);
    router.plugin(resolvesPlugin);
    const { viewService } = router.plugin(viewsPlugin);

    return traceKit(Object.assign(router, { viewService }), trace);
  },
};
