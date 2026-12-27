// Which router the shared specs build: @uirouter/core's by default, or a ui-router-runtime one with its plugins when a *.runtime.test.ts file asks for it before importing the spec.
import { servicesPlugin, UIRouter } from '@uirouter/core';
import type {
  StateRegistry,
  TransitionService,
  UrlService,
} from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
import { lazyLoadPlugin } from 'ui-router-runtime/lazy-load';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';

/** Core's own, where a spec's core import is swapped. */
export { Rejection as CoreRejection } from '@uirouter/core';

export type RouterKind = '@uirouter/core' | 'ui-router-runtime';

let kind: RouterKind = '@uirouter/core';

/** Switches this process's specs; `node --test` runs each file in its own. */
export const useRouterKind = (next: RouterKind): void => {
  kind = next;
};

export const routerKind = (): RouterKind => kind;

/** A runtime router with every plugin a server mount can use, and no location. */
export const createRuntimeRouter = (): RuntimeRouter => {
  const router = new RuntimeRouter();

  for (const plugin of [
    urlRulesPlugin,
    viewsPlugin,
    resolvesPlugin,
    lazyLoadPlugin,
    customUrlMatchersPlugin,
  ])
    router.plugin(plugin);

  return router;
};

/** The factory the runtime simulate strategy takes: with the runtime's own memory location. */
export const createRuntimeServerRouter = (): RuntimeRouter => {
  const router = createRuntimeRouter();
  router.plugin(memoryLocationPlugin, { html5Mode: true });

  return router;
};

/** The current kind's router, with its services and no location. */
export const createRouter = (): UIRouter => {
  if (kind === 'ui-router-runtime')
    // SAFETY: the shared specs call only members both routers have.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
    return createRuntimeRouter() as unknown as UIRouter;

  const router = new UIRouter();
  router.plugin(servicesPlugin);

  return router;
};

interface RouterPrototypes {
  readonly stateRegistry: StateRegistry;
  readonly transitionService: TransitionService;
  readonly urlService: UrlService;
}

/** The prototypes a spec mocks to watch every router the current kind builds. */
export const routerPrototypes = (): RouterPrototypes => {
  const { stateRegistry, transitionService, urlService } = createRouter();

  // SAFETY: each service is an instance of its class, whose prototype has that class's methods.
  return {
    stateRegistry: Object.getPrototypeOf(stateRegistry) as StateRegistry,
    transitionService: Object.getPrototypeOf(
      transitionService,
    ) as TransitionService,
    urlService: Object.getPrototypeOf(urlService) as UrlService,
  };
};
