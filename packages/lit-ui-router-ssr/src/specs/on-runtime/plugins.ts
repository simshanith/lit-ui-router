// The ui-router-runtime plugins that stand in for what a core router has built in.
import type { UIRouter } from 'ui-router-runtime';
import { lazyLoadPlugin } from 'ui-router-runtime/lazy-load';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { Trace, tracePlugin } from 'ui-router-runtime/trace';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';

/** One tracer for every router, as core's singleton is. */
export const trace = new Trace();

export const installCoreServices = (router: UIRouter): void => {
  router.plugin(urlRulesPlugin);
  router.plugin(viewsPlugin);
  router.plugin(resolvesPlugin);
  router.plugin(lazyLoadPlugin);
  router.plugin(tracePlugin, { trace });
};
