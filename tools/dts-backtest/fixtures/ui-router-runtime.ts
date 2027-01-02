import {
  UIRouter as CoreUIRouter,
  type Transition as CoreTransition,
} from '@uirouter/core';
import {
  isRejectionPromise,
  Rejection,
  UIRouter,
  type LocationServices,
  type PathNode,
  type RawParams,
  type StateDeclaration,
  type Transition,
  type UIRouterPlugin,
} from 'ui-router-runtime';
import { goAfterAbortPlugin } from 'ui-router-runtime/go-after-abort';
import {
  requireUrlRules,
  requireUrlService,
  withPlugins,
  type RouterWith,
} from 'ui-router-runtime/installed';
import {
  HashLocationService,
  hashLocationPlugin,
  type HashLocationOptions,
  type HashWindow,
} from 'ui-router-runtime/location/hash';
import {
  HashHistoryLocationService,
  hashHistoryLocationPlugin,
  type HashHistoryLocationOptions,
} from 'ui-router-runtime/location/hash-history';
import {
  hashNavigationLocationPlugin,
  type HashNavigationLocationOptions,
} from 'ui-router-runtime/location/hash-navigation';
import {
  lazyLoadPlugin,
  type LazyLoadResult,
} from 'ui-router-runtime/lazy-load';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import {
  memoryHistoryLocationPlugin,
  type MemoryHistory,
  type MemoryHistoryLocationService,
} from 'ui-router-runtime/location/memory-history';
import {
  navigationPrecommit,
  type NavigationPrecommit,
} from 'ui-router-runtime/location/navigation-precommit';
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
import {
  defaultResolvePolicy,
  Resolvable,
  ResolveContext,
  resolvesPlugin,
  services,
  type ResolvableLiteral,
  type ResolvePolicy,
  type UIInjector,
} from 'ui-router-runtime/resolves';
import {
  Category,
  Trace,
  tracePlugin,
  type CategoryName,
  type TraceCategory,
  type TracePlugin,
  type TracePluginOptions,
} from 'ui-router-runtime/trace';
import {
  customUrlMatchersPlugin,
  type CustomUrlMatcherFactory,
  type CustomUrlMatchersPlugin,
  type CustomUrlMatchersUrlService,
  type CustomUrlMatcherParam,
  type CustomUrlMatcher,
  type ParamFactory,
} from 'ui-router-runtime/custom-url-matchers';
import {
  trackTransitionStatus,
  type RejectionOf,
  type TransitionOf,
  type TransitionStatus,
  type TransitionStatusRouter,
} from 'ui-router-runtime/transition-status';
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

// @ts-expect-error -- not one of the plugin's options, beside a valid one
router.plugin(memoryLocationPlugin, { html5Mode: true, misspelled: true });

// @ts-expect-error -- urlRulesPlugin declares no options; the case above errored on 5.0 before `plugin()` was stricter, this one didn't
router.plugin(urlRulesPlugin, { misspelled: true });

const rules: UrlRules = router.plugin(urlRulesPlugin).rules;

export const stopListening: () => void = requireUrlService(router).listen();

export const stopped: undefined = router.urlService?.listen(false);

export const required: UrlRules = requireUrlRules(router);

const installed: RouterWith<
  typeof memoryLocationPlugin | typeof urlRulesPlugin
> = withPlugins(
  new UIRouter(),
  [memoryLocationPlugin, { html5Mode: true }],
  urlRulesPlugin,
);

export const installedRules: UrlRules = installed.urlService.rules;

// @ts-expect-error -- no urlRulesPlugin, no rules
withPlugins(new UIRouter(), memoryLocationPlugin).urlService.rules.otherwise();

router.plugin(onInvalidPlugin);

const toHome: OnInvalidCallback = () => router.stateService.target('home');

export const offInvalid: () => void = router.stateService.onInvalid(toHome);

export const goAfterAbort: UIRouterPlugin = router.plugin(goAfterAbortPlugin);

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

router.plugin(lazyLoadPlugin);

router.stateRegistry.register({
  name: 'lazy.**',
  url: '/lazy',
  lazyLoad: (transition: Transition, state: StateDeclaration) =>
    Promise.resolve({
      states: [{ name: 'lazy', data: [transition.to().name, state.name] }],
    }),
});

export const loaded: Promise<LazyLoadResult> =
  router.stateService.lazyLoad('lazy');

router.plugin(resolvesPlugin, { strictDi: false });

const eager: ResolvePolicy = { when: 'EAGER', async: 'NOWAIT' };

const literal: ResolvableLiteral = {
  token: 'user',
  deps: ['$stateParams'],
  resolveFn: (params: RawParams) => params,
  policy: eager,
};

router.stateRegistry.register({
  name: 'resolving',
  resolve: [literal, Resolvable.fromData('ready', true)],
  resolvePolicy: { async: 'WAIT' },
});

router.stateRegistry.register({
  name: 'resolvingObject',
  resolve: { one: () => 1, two: ['one', (one: number) => one + 1] },
});

export const policyDefault: ResolvePolicy = defaultResolvePolicy;

export const strictDi: boolean | undefined = services.$injector.strictDi;

export const onResolved: () => void = router.transitionService.onSuccess(
  {},
  (transition: Transition) => {
    const injector: UIInjector = transition.injector();
    const user: RawParams = injector.get<RawParams>('user');
    void user;
    void injector.getAsync('one');
    void transition.getResolveTokens();
    transition.addResolvable({ token: 'added', resolveFn: () => 1 });
    void new ResolveContext(transition.treeChanges('to')).getTokens();
  },
);

export const onSuccess: () => void = router.transitionService.onSuccess(
  {},
  (transition: Transition) => {
    void transition.to().name;
  },
);

const traceOptions: TracePluginOptions = { trace: new Trace() };

const tracing: TracePlugin = router.plugin(tracePlugin, traceOptions);

const transitionCategory: CategoryName = 'TRANSITION';

const categories: TraceCategory[] = [transitionCategory, Category.RESOLVE];

tracing.trace.enable(...categories);

tracing.trace.registerCategory('HYDRATION');

const tracedRouter: RouterWith<typeof tracePlugin> = withPlugins(
  new UIRouter(),
  tracePlugin,
);

tracedRouter.trace.enable('TRANSITION');

export const traced: boolean | undefined = router.trace?.enabled('HYDRATION');

const matching: CustomUrlMatchersPlugin = router.plugin(
  customUrlMatchersPlugin,
);

const matcherFactory: CustomUrlMatcherFactory = matching.urlMatcherFactory;

const paramFactory: ParamFactory = matcherFactory.paramFactory;

const matcherParam: CustomUrlMatcherParam = paramFactory.fromPath('id', null, {
  name: 'user',
});

export const matcherParamRaw: boolean = matcherParam.raw;

export const matcherParamArray: boolean = matcherParam.array;

const matchingUrlService: CustomUrlMatchersUrlService = matching.urlService;

export const decodesParams: boolean = matchingUrlService.config._decodeParams;

declare const matcherRouter: RouterWith<typeof customUrlMatchersPlugin>;

export const matcherRules: number =
  matcherRouter.urlService.rules.rules().length;

export const ownMatcher: CustomUrlMatcher = matcherFactory.compile('/a');

// As core's: `isMatcher()` is a plain test, so a value typed `any` stays `any`.
// oxlint-disable-next-line typescript/no-explicit-any -- the type under test
declare const builtUrl: any;

if (matcherFactory.isMatcher(builtUrl))
  // oxlint-disable-next-line typescript/no-unsafe-member-access, typescript/no-unsafe-call -- reads through `any`, as a 'url' builder does
  void builtUrl.isRoot(builtUrl.pattern);

export const matcherParamReplace: number = matcherParam.replace.length;

export const customUrlMatcher: boolean = withPlugins(
  new UIRouter(),
  customUrlMatchersPlugin,
).urlMatcherFactory.isMatcher(matcherParam);

declare const ruledRouter: RouterWith<typeof urlRulesPlugin>;

// @ts-expect-error -- paramFactory is absent without customUrlMatchersPlugin
void ruledRouter.urlMatcherFactory.paramFactory;

// @ts-expect-error -- isMatcher is absent without customUrlMatchersPlugin
void ruledRouter.urlMatcherFactory.isMatcher;

// @ts-expect-error -- raw is absent on a param the plugin's factory didn't build
void ruledRouter.urlMatcherFactory.compile('/:id').parameters()[0].raw;

const statusRouter: TransitionStatusRouter = router;

void statusRouter;

export const untrack: () => void = trackTransitionStatus(
  router,
  (
    status: TransitionStatus<
      TransitionOf<UIRouter>,
      RejectionOf<TransitionOf<UIRouter>>
    >,
  ) => {
    const pending: Transition | undefined = status.pending;
    const error: Rejection | undefined = status.error;
    void pending;
    void error;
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

const hashOptions: HashLocationOptions = {
  baseHref: '/app/',
  window,
  document,
  service: HashLocationService,
};

export const hashWindow: HashWindow = window;

export const hashPlugin: UIRouterPlugin = new UIRouter().plugin(
  hashLocationPlugin,
  hashOptions,
);

const hashHistoryOptions: HashHistoryLocationOptions = {
  baseHref: '/app/',
  window,
  document,
  service: HashHistoryLocationService,
};

export const hashHistoryPlugin: UIRouterPlugin = new UIRouter().plugin(
  hashHistoryLocationPlugin,
  hashHistoryOptions,
);

const savedHistory: MemoryHistory = { entries: [{ url: '/a' }], index: 0 };

export const memoryHistory: MemoryHistoryLocationService =
  new UIRouter().plugin(memoryHistoryLocationPlugin, {
    html5Mode: true,
    history: savedHistory,
  }).service;

export const tookBack: boolean = memoryHistory.back();

const hashNavigationOptions: HashNavigationLocationOptions = {
  window,
  interceptTraverse: true,
  fallback: hashHistoryLocationPlugin,
};

export const hashNavigationPlugin: UIRouterPlugin = new UIRouter().plugin(
  hashNavigationLocationPlugin,
  hashNavigationOptions,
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
  precommit: navigationPrecommit,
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

// Annotated with the DOM's type: lib.dom's from TypeScript 6, @types/dom-navigation's before.
const domIntercept = (): NavigationInterceptOptions => ({ scroll: 'manual' });

export const domNavOptions: NavigationLocationPluginOptions = {
  intercept: domIntercept,
  interceptTraverse: domIntercept,
};

export const domHashNavOptions: HashNavigationLocationOptions = {
  intercept: domIntercept,
  interceptTraverse: domIntercept,
};

export const precommit: NavigationPrecommit = navigationPrecommit;

const coreRouter = new CoreUIRouter();

// A core adapter's mapping: a boolean to the function, and core's update as the service's sync.
export const adaptCore = (
  precommit: boolean,
): NavigationLocationService<CoreTransition, CoreUIRouter> =>
  new NavigationLocationService<CoreTransition, CoreUIRouter>(
    Object.assign(coreRouter, {
      urlService: Object.assign(coreRouter.urlService, {
        _update: (read?: true) =>
          // oxlint-disable-next-line typescript/no-deprecated -- core 6's update is on its deprecated urlRouter
          coreRouter.urlRouter.update(read),
      }),
    }),
    {
      window,
      document,
      precommit: precommit ? navigationPrecommit : undefined,
    },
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
