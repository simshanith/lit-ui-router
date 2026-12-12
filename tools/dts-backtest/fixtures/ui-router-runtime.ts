import {
  PathNode,
  Rejection,
  UIRouter,
  type BuilderFunction,
  type RawParams,
  type StateDeclaration,
  type Transition,
  type UIRouterPlugin,
} from 'ui-router-runtime';
import * as compat from 'ui-router-runtime/compat';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import {
  exec,
  urlMatcherFactory,
  type CompiledMatcher,
  type UrlCompileConfig,
} from 'ui-router-runtime/url-matcher';
import { urlRulesPlugin, type UrlRules } from 'ui-router-runtime/url-rules';
import {
  ViewService,
  viewsPlugin,
  type ActiveUIView,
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
    void config?.path.at(-1)?.transition;
  },
};

export const unRegisterView: () => void = viewService.registerUIView(uiView);

export const unSync: () => void = viewService._pluginapi._onSync(
  (tuples: ViewTuple[]) => {
    void tuples.length;
  },
);

export const compatViews: typeof viewsPlugin = compat.viewsPlugin;
