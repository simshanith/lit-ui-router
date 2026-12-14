import {
  isRejectionPromise,
  type Rejection,
  UIRouter,
  type LocationServices,
  type PathNode,
  type RawParams,
  type StateDeclaration,
  type Transition,
  type UIRouterPlugin,
} from 'ui-router-runtime';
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
  PushStateLocationService,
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
import {
  onInvalidPlugin,
  type OnInvalidCallback,
} from 'ui-router-runtime/on-invalid';
import { urlRulesPlugin, type UrlRules } from 'ui-router-runtime/url-rules';
import {
  ViewService,
  viewsPlugin,
  type ActiveUIView,
  type BuilderFunction,
  type ViewConfig,
  type ViewContext,
  type ViewTuple,
  type _ViewDeclaration,
} from 'ui-router-runtime/views';

const router = new UIRouter();

const location: UIRouterPlugin = router.plugin(memoryLocationPlugin, {
  html5Mode: true,
});

const rules: UrlRules = router.plugin(urlRulesPlugin).rules;

router.plugin(onInvalidPlugin);

const toHome: OnInvalidCallback = () => router.stateService.target('home');

export const offInvalid: () => void = router.stateService.onInvalid(toHome);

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

rules.otherwise('/home');

export const onSuccess: () => void = router.transitionService.onSuccess(
  {},
  (transition: Transition) => {
    void transition.to().name;
  },
);

const going = router.stateService.go('home');

export const rejected: boolean = isRejectionPromise(going);

// @ts-expect-error -- compat only: this program loads no compat augmentation
export type CompatOnly = typeof Rejection.isRejectionPromise;

const config: UrlCompileConfig = { strict: false, caseInsensitive: true };

const matcher: CompiledMatcher = urlMatcherFactory(config).compile('/x/:id');

export const params: RawParams | null = exec(matcher, '/x/1');

export const pluginName: string = location.name;

const viewService: ViewService = router.plugin(viewsPlugin).viewService;

const viewsBuilder: BuilderFunction = (state, parent) => {
  void parent(state);
  const target = ViewService.normalizeUIViewTarget(state, '$default');

  return {
    $default: {
      $type: 'dts',
      $context: state,
      $name: '$default',
      $uiViewName: target.uiViewName,
      $uiViewContextAnchor: target.uiViewContextAnchor,
    },
  };
};

export const unDecorate: () => void = router.stateRegistry.decorator(
  'views',
  viewsBuilder,
);

viewService._pluginapi._viewConfigFactory(
  'dts',
  (path: PathNode[], viewDecl: _ViewDeclaration): ViewConfig => ({
    $id: 0,
    path,
    viewDecl,
    loaded: true,
    load() {
      return Promise.resolve(this);
    },
  }),
);

const rootContext: ViewContext = router.stateRegistry.root();

const uiView: ActiveUIView = {
  $type: 'dts',
  id: 0,
  name: '$default',
  fqn: '$default',
  config: undefined,
  creationContext: rootContext,
  configUpdated: (config: ViewConfig | undefined) => {
    void config?.path.at(-1)?.views;
  },
};

export const unRegisterView: () => void = viewService.registerUIView(uiView);

export const unSync: () => void = viewService._pluginapi._onSync(
  (tuples: ViewTuple[]) => {
    void tuples.length;
  },
);

const pushStateOptions: PushStateLocationOptions = {
  baseHref: '/app/',
  window,
  document,
  service: PushStateLocationService,
};

export const domWindow: BrowserWindow = window;

export const pushStatePlugin: UIRouterPlugin = router.plugin(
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
  fallback: pushStateLocationPlugin,
  service: NavigationLocationService,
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
  new NavigationLocationService(router, { window, document });

window.navigation.addEventListener('navigate', (event) => {
  const navEvent: BrowserNavigateEvent = event;

  if (isUIRouterNavigateEvent(navEvent)) {
    const owner: UIRouter = navEvent.info.uiRouter;
    const destUrl: string | undefined = navEvent.destination?.url;
    void owner;
    void destUrl;
  }
});
