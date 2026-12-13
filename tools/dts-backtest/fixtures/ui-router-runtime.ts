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
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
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

  type LocationServices,
  type PathNode,
