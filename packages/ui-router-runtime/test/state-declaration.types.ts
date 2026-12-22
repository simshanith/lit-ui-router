import type {
  HrefOptions as CoreHrefOptions,
  RawParams as CoreRawParams,
  StateDeclaration as CoreStateDeclaration,
  StateObject as CoreStateObject,
  TransitionPromise as CoreTransitionPromise,
} from '@uirouter/core';

import { TargetState, UIRouter } from '../src/index.ts';
import type {
  HrefOptions,
  PathNode,
  RawParams,
  StateDeclaration,
  StateService,
  Transition,
  TransitionHookFn,
  TransitionPromise,
  TransitionStateHookFn,
} from '../src/index.ts';
import { ViewService, viewsPlugin } from '../src/views.ts';
import type {
  ActiveUIView,
  BuilderFunction,
  ViewConfig,
  ViewContext,
  ViewTuple,
  _ViewDeclaration,
} from '../src/views.ts';

// Pure type-level: the `.types.ts` name keeps it out of the test glob; the compile is the assertion.

// Strict identity: tells `any` from `unknown` and optional from required.
type Equal<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the deferred T is the identity check
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

type Field<K extends keyof StateDeclaration & keyof CoreStateDeclaration> = [
  Equal<StateDeclaration[K], CoreStateDeclaration[K]>,
];

// The fields that name no router class take core's types as they are.
export const coreFields: [
  ...Field<'params'>,
  ...Field<'dynamic'>,
  ...Field<'reloadOnSearch'>,
  Equal<RawParams, CoreRawParams>,
] = [true, true, true, true];

// The entry names what StateService takes and returns, with core's option names.
export const stateServiceTypes: [
  Equal<NonNullable<Parameters<StateService['href']>[2]>, HrefOptions>,
  Equal<ReturnType<StateService['go']>, TransitionPromise>,
  Equal<ReturnType<StateService['transitionTo']>, TransitionPromise>,
  Equal<ReturnType<StateService['reload']>, TransitionPromise>,
  Equal<keyof HrefOptions, keyof CoreHrefOptions>,
] = [true, true, true, true, true];

// Where TransitionPromise departs from core's type on purpose; router.test.ts shows core does what the runtime's says.
export const transitionPromise: [
  Equal<keyof TransitionPromise, keyof CoreTransitionPromise>,
  Equal<Awaited<TransitionPromise>, StateDeclaration>,
  Equal<Awaited<CoreTransitionPromise>, CoreStateObject>,
  Equal<TransitionPromise['transition'], Transition | undefined>,
] = [true, true, true, true];

// The hook types default their transition to the runtime's, so a bare annotation types `trans`.
export const bareHooks: [TransitionHookFn, TransitionStateHookFn] = [
  (trans) => trans.to().name !== 'blocked',
  (trans, state) => trans.to().name === state.name,
];

const router = new UIRouter();

const hook = (transition: Transition, state: StateDeclaration): void => {
  void transition.to();
  void state.name;
};

// Every field the runtime implements registers without a cast.
router.stateRegistry.register({
  name: 'every',
  url: '/every/:id?q',
  params: { id: { type: 'int', value: 1, dynamic: true }, q: 'x' },
  dynamic: true,
  reloadOnSearch: false,
  redirectTo: 'other',
  onEnter: hook,
  onExit: hook,
  onRetain: hook,
});

export const redirects: StateDeclaration['redirectTo'][] = [
  'other',
  { state: 'other', params: { id: 1 } },
  (transition) => transition.router.stateService.target('other'),
  async () => Promise.resolve(undefined),
  () => new TargetState(router.stateRegistry, 'other'),
];

// Extension-friendly: a framework subtype narrows `component` and `views` without Omit.
interface FrameworkViewDecl extends _ViewDeclaration {
  component: () => string;
}

interface FrameworkStateDeclaration extends StateDeclaration {
  component?: () => string;
  views?: Record<string, FrameworkViewDecl>;
}

const frameworkState: FrameworkStateDeclaration = {
  name: 'fw',
  component: () => 'ok',
  views: { $default: { component: () => 'ok' } },
};

router.stateRegistry.register(frameworkState);

const builder: BuilderFunction = (state, parent) => parent(state);

export const deregisterBuilder: () => void = router.stateRegistry.decorator(
  'views',
  builder,
);

const views = router.plugin(viewsPlugin).viewService;

export const viewApiCheck: [
  ViewService,
  ViewContext,
  (path: PathNode[], decl: _ViewDeclaration) => ViewConfig,
  (tuples: ViewTuple[]) => void,
  ActiveUIView,
] = [
  views,
  router.stateRegistry.root(),
  (path, decl) => ({
    $id: 0,
    path,
    viewDecl: decl,
    loaded: true,
    load() {
      return Promise.resolve(this);
    },
  }),
  (tuples) => {
    for (const tuple of tuples) {
      if (tuple.uiView) {
        const _name: string = tuple.uiView.name;
        const _maybeConfig: ViewConfig | undefined = tuple.viewConfig;
        void [_name, _maybeConfig];
      } else {
        const _unmatched: ViewConfig = tuple.viewConfig;
        void _unmatched;
      }
    }
  },
  {
    $type: 'fw',
    id: 0,
    name: '$default',
    fqn: '$default',
    config: undefined,
    creationContext: router.stateRegistry.root(),
    configUpdated: () => undefined,
  },
];
