import {
  locationPluginFactory,
  memoryLocationPlugin,
  MemoryLocationConfig,
  MemoryLocationService,
  servicesPlugin,
  UIRouter,
} from '@uirouter/core';
import type { LocationPlugin } from '@uirouter/core';

// The oracle's router: @uirouter/core on an in-memory location. Core's own
// memory location is hash-shaped only, so html5 hrefs need the config below,
// as ui-router-server's serverLocationPlugin builds one.

class Html5MemoryLocationConfig extends MemoryLocationConfig {
  constructor(_router?: UIRouter, isHtml5?: boolean) {
    super();
    // core assigns html5Mode as an own property, so a subclass assigns too
    this.html5Mode = () => isHtml5 ?? true;
  }
}

// locationPluginFactory types the router as optional; MemoryLocationService requires it.
class OracleLocationService extends MemoryLocationService {
  constructor(router?: UIRouter) {
    super(router!);
  }
}

/** Core's memory location with html5 (path) hrefs. */
// A `function` declaration: core's `plugin()` calls it with `new`.
export function html5MemoryLocationPlugin(router: UIRouter): LocationPlugin {
  return locationPluginFactory(
    'oracle.memoryLocation',
    true,
    OracleLocationService,
    Html5MemoryLocationConfig,
  )(router);
}

/** A core router on an in-memory location: html5 hrefs by default, else core's hash-shaped one. */
export const coreRouter = (html5Mode = true): UIRouter => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(html5Mode ? html5MemoryLocationPlugin : memoryLocationPlugin);

  return router;
};
