import {
  Rejection,
  UIRouter,
  type LocationServices,
  type RawParams,
  type StateDeclaration,
  type Transition,
  type UIRouterPlugin,
} from 'ui-router-runtime';
import * as compat from 'ui-router-runtime/compat';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import {
  isUIRouterNavigateEvent,
  NavigationLocationService,
  navigationLocationPlugin,
  type BrowserNavigateEvent,
  type BrowserNavigationWindow,
  type NavigationLocationPluginOptions,
  type NavigationTraverseInterceptOptions,
  type UIRouterNavigateEvent,
  type UIRouterNavigateInfo,
} from 'ui-router-runtime/location/navigation';
import {
  BrowserLocationConfig,
  pushStateLocationPlugin,
  type BrowserWindow,
  type PushStateLocationOptions,
} from 'ui-router-runtime/location/push-state';
import {
  exec,
  urlMatcherFactory,
  type CompiledMatcher,
  type UrlCompileConfig,
} from 'ui-router-runtime/url-matcher';
import { urlRulesPlugin, type UrlRules } from 'ui-router-runtime/url-rules';

const router = new UIRouter();

const location: UIRouterPlugin = router.plugin(memoryLocationPlugin, {
  html5Mode: true,
});

const rules: UrlRules = router.plugin(urlRulesPlugin).rules;

const home: StateDeclaration = { name: 'home', url: '/home' };

router.stateRegistry.register(home);

const stateHook = (transition: Transition, state: StateDeclaration): void => {
  void transition.to().name;
  void state.name;
};

router.stateRegistry.register({ name: 'parent', abstract: true, data: {} });

router.stateRegistry.register({
  name: 'every',
  parent: 'parent',
  abstract: false,
  data: { title: 'Every' },
  url: '/every/:id?q',
  params: { id: { type: 'int', value: 1 }, q: 'x' },
  dynamic: true,
  reloadOnSearch: false,
  redirectTo: (transition: Transition) =>
    Promise.resolve({ state: 'home', params: transition.params() }),
  onEnter: stateHook,
  onExit: stateHook,
  onRetain: stateHook,
});

export const hasParams: boolean =
  router.stateRegistry.get('every')?.$$state?.().parameters().length !== 0;

rules.otherwise('/home');

export const onSuccess: () => void = router.transitionService.onSuccess(
  {},
  (transition: Transition) => {
    void transition.to().name;
  },
);

const going = router.stateService.go('home');

export const rejected: boolean = Rejection.isRejectionPromise(going);

const config: UrlCompileConfig = { strict: false, caseInsensitive: true };

const matcher: CompiledMatcher = urlMatcherFactory(config).compile('/x/:id');

export const params: RawParams | null = exec(matcher, '/x/1');

export const compatRouter: compat.UIRouter = new compat.UIRouter();

export const pluginName: string = location.name;

const pushStateOptions: PushStateLocationOptions = {
  baseHref: '/app/',
  window,
  document,
};

export const domWindow: BrowserWindow = window;

export const pushStatePlugin: UIRouterPlugin = compatRouter.plugin(
  pushStateLocationPlugin,
  pushStateOptions,
);

export const browserConfig: BrowserLocationConfig = new BrowserLocationConfig(
  true,
  { location: window.location, document },
);

export const rollbackHook: NonNullable<LocationServices['rollback']> = (
  url: string,
  transition: Transition,
) => Boolean(url && transition.to().name);

export const navWindow: BrowserNavigationWindow = window;

const navOptions: NavigationLocationPluginOptions = {
  baseHref: '/app/',
  window,
  document,
  navigation: window.navigation,
  rollback: true,
  intercept: (event: UIRouterNavigateEvent) => {
    const info: UIRouterNavigateInfo = event.info;
    void info.uiRouter;

    return { scroll: 'manual' };
  },
  interceptTraverse: (): NavigationTraverseInterceptOptions => ({
    scroll: 'manual',
    handler(transition) {
      void transition?.to().name;
    },
  }),
};

export const navigationPlugin: UIRouterPlugin = router.plugin(
  navigationLocationPlugin,
  navOptions,
);

export const navService: NavigationLocationService =
  new NavigationLocationService(router, browserConfig, navOptions);

window.navigation.addEventListener('navigate', (event) => {
  const navEvent: BrowserNavigateEvent = event;

  if (isUIRouterNavigateEvent(navEvent)) {
    const owner: UIRouter = navEvent.info.uiRouter;
    const destUrl: string | undefined = navEvent.destination?.url;
    void owner;
    void destUrl;
  }
});
