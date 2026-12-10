import {
  Rejection,
  UIRouter,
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

const router = new UIRouter();

const location: UIRouterPlugin = router.plugin(memoryLocationPlugin, {
  html5Mode: true,
});

const rules: UrlRules = router.plugin(urlRulesPlugin).rules;

const home: StateDeclaration = { name: 'home', url: '/home' };

router.stateRegistry.register(home);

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
