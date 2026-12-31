import { hashNavigationLocationPlugin } from '../../src/location-hash-navigation.ts';
import { navigationLocationPlugin } from '../../src/location-navigation.ts';
import type {
  BrowserNavigationInterceptOptions,
  BrowserNavigationPrecommitController,
  NavigationLocationServiceOptions,
  UIRouterNavigateEvent,
} from '../../src/location-navigation.ts';
import type { UIRouter } from '../../src/router.ts';

// Pure type-level: the `.types.ts` name keeps it out of the spec glob; the compile is the assertion.

declare const router: UIRouter;

declare function accepts<T>(value: T): T;

// A callback typed with lib.dom's options, as ui-router-navigation-location-plugin takes it (#3091).
const domTyped = (): NavigationInterceptOptions => ({ scroll: 'manual' });

for (const plugin of [navigationLocationPlugin, hashNavigationLocationPlugin]) {
  router.plugin(plugin, { intercept: domTyped });
  router.plugin(plugin, { interceptTraverse: domTyped });
}

// The members lib.dom types more widely, one at a time.
declare const domPrecommit: NonNullable<
  NavigationInterceptOptions['precommitHandler']
>;

declare const thenable: PromiseLike<void>;

type Intercepts = Pick<
  NavigationLocationServiceOptions,
  'intercept' | 'interceptTraverse'
>;

accepts<Intercepts>({
  intercept: () => ({ precommitHandler: domPrecommit }),
  interceptTraverse: () => ({ precommitHandler: domPrecommit }),
});

accepts<Intercepts>({
  intercept: () => ({ precommitHandler() {}, handler() {} }),
  interceptTraverse: () => ({ precommitHandler() {}, handler() {} }),
});

accepts<Intercepts>({
  intercept: () => ({
    precommitHandler: () => thenable,
    handler: () => thenable,
  }),
  interceptTraverse: () => ({ precommitHandler: () => thenable }),
});

// The runtime's own annotation still fits, and still reads as promises.
const runtimeTyped = (
  _event: UIRouterNavigateEvent,
): BrowserNavigationInterceptOptions => ({
  precommitHandler: (controller) => Promise.resolve(controller.redirect('/a')),
});

accepts<Intercepts>({ intercept: runtimeTyped });

declare const read: BrowserNavigationInterceptOptions;

accepts<(() => Promise<void>) | undefined>(read.handler);

accepts<
  | ((controller: BrowserNavigationPrecommitController) => Promise<void>)
  | undefined
>(read.precommitHandler);

// A controller stand-in needs no addHandler().
accepts<BrowserNavigationPrecommitController>({ redirect() {} });

accepts<Intercepts>({
  intercept: () => ({
    precommitHandler(controller) {
      controller.redirect('/a');
      // @ts-expect-error -- Chrome 141 to 145 and Firefox 147 have no addHandler()
      void controller.addHandler;
    },
  }),
});

// @ts-expect-error -- not a scroll behaviour
accepts<Intercepts>({ intercept: () => ({ scroll: 'misspelled' }) });

accepts<Intercepts>({
  // @ts-expect-error -- a handler returns nothing, or a thenable of nothing
  intercept: () => ({ handler: () => 1 }),
});
