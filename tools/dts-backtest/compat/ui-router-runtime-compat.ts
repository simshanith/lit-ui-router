import { UIRouter as RootRouter } from 'ui-router-runtime';
import * as compat from 'ui-router-runtime/compat';

const router = new compat.UIRouter();

router.stateRegistry.register({ name: 'home', url: '/home' });

export const compatRouter: RootRouter = router;

class MarkedState {
  static readonly __uiRouterState = true;
  name = 'marked';
  url = '/marked';
}

router.stateRegistry.register(MarkedState);

// The class overload leaves the declaration as register()'s parameter type.
export const registerParameter: Parameters<
  typeof router.stateRegistry.register
>[0] = { name: 'declared' };

export const registerWrapper = (
  ...args: Parameters<compat.StateRegistry['register']>
): compat.StateObject => router.stateRegistry.register(...args);

export const parameterIsDeclaration: compat.StateDeclaration extends Parameters<
  compat.StateRegistry['register']
>[0]
  ? true
  : false = true;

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

compat.trace.enable(compat.Category.TRANSITION);

export const compatTrace: compat.Trace = compat.trace;

export const compatTraced: boolean | undefined =
  router.trace?.enabled('TRANSITION');

// @ts-expect-error -- trace is optional on a router typed without its compat location
router.trace.enable();

export const compatTracer: compat.Trace = new compat.UIRouter().plugin(
  compat.memoryLocationPlugin,
).trace;

declare const matcherFactory: compat.UrlMatcherFactory;

declare const ruleFactory: compat.UrlRuleFactory;

declare const urlMatcher: compat.UrlMatcher;

// Left to inference, so this program's declaration emit has to name each type.
export const { fromConfig, fromPath } = matcherFactory.paramFactory;

export const configParam = fromConfig('id', null, {});

export const pathParam = fromPath('id', null, {});

export const configType = configParam.type;

export const typeEquals = configType.equals;

// Not destructured: 7.1 then reports no unnameable type.
export const configLocation = configParam.location;

export const configReplace = configParam.replace;

export const foundParam = urlMatcher.parameter('id');

export const findParam = urlMatcher.parameter;

export const compiledMatcher = ruleFactory.compile('/:id');

export const { compile } = ruleFactory;
