import { UIRouter as RootRouter } from 'ui-router-runtime';
import * as compat from 'ui-router-runtime/compat';

const router = new compat.UIRouter();

router.stateRegistry.register({ name: 'home', url: '/home' });

export const compatRouter: RootRouter = router;

export const hasParams: boolean =
  router.stateRegistry.get('home')?.$$state?.().parameters().length !== 0;

export const rejected: boolean = compat.Rejection.isRejectionPromise(
  router.stateService.go('home'),
);

export const isDef: boolean = compat.TargetState.isDef({ state: 'home' });

export const offInvalid: () => void = router.stateService.onInvalid(
  (): undefined => undefined,
);

// Headless here; a compat location plugin installs it.
router.plugin(compat.lazyLoadPlugin);

export const loaded: Promise<compat.LazyLoadResult> =
  router.stateService.lazyLoad('home');

export type InvalidCallback = compat.OnInvalidCallback;

export const compatConfig: compat.BrowserLocationConfig =
  new compat.BrowserLocationConfig(router, true);

export const compatPushState: compat.UIRouterPlugin = router.plugin(
  compat.pushStateLocationPlugin,
  { baseHref: '/app/' },
);

const navigationOptions: compat.NavigationLocationPluginOptions = {
  baseHref: '/app/',
  interceptTraverse: true,
  fallback: compat.pushStateLocationPlugin,
  service: compat.NavigationLocationService,
};

export const compatNavigation: compat.UIRouterPlugin =
  new compat.UIRouter().plugin(
    compat.navigationLocationPlugin,
    navigationOptions,
  );
