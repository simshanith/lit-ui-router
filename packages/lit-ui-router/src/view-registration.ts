// The view registration `<ui-view>` and `UiViewController` share: the ActiveUIView, its hooks, and the component a config routes.
import type {
  ActiveUIView,
  Param,
  PathNode,
  RawParams,
  StateDeclaration,
  StateObject,
  Transition,
  UIRouter,
  ViewConfig,
} from '@uirouter/core';

import type { UIRouterLit } from './core.js';
import { warnForeignClass } from './dev-warn.js';
import type { ParentView } from './events.js';
import type {
  NormalizedLitViewDeclaration,
  RoutedLitTemplate,
  UiOnExit,
  UiOnParamsChanged,
} from './interface.js';
import { isFunction } from './predicates.js';
import {
  isRoutedLitElement,
  routedLitElementRenderer,
} from './routed-element.js';
import { runtimeCreationTransition } from './routed-view.js';
import { paramEquals, resolveContextOf } from './router-hooks.js';

/** @internal */
export type DeregisterFn = () => void;

let viewIdCounter = 0;

/**
 * The next view registration id, unique across `<ui-view>`s and controllers.
 *
 * @internal
 */
export const nextViewId = (): number => viewIdCounter++;

/**
 * What a view registration reads off whatever renders it: the routed element
 * its component hooks live on, and the update that re-renders it.
 *
 * @internal
 */
export interface ViewTarget {
  readonly routedElement: Element | null;
  requestUpdate(): void;
}

/** @internal */
export interface ViewRegistrationOptions {
  id: number;
  /** the view name; empty selects `$default` */
  name: string;
  parentView: ParentView | null;
  router: UIRouter | undefined;
  configUpdated: (config: ViewConfig) => void;
}

/**
 * Builds the `ActiveUIView` a view registers, named under its parent view and
 * created in the parent's context, or the root state's at the top.
 *
 * @internal
 */
export const createViewRegistration = ({
  id,
  name,
  parentView,
  router,
  configUpdated,
}: ViewRegistrationOptions): ActiveUIView => {
  const viewName = name || '$default';
  const parentFqn = parentView?.fqn;

  const registration: Omit<ActiveUIView, 'config' | 'creationContext'> &
    Partial<Pick<ActiveUIView, 'config' | 'creationContext'>> = {
    $type: 'lit',
    id,
    name: viewName,
    fqn: parentFqn ? parentFqn + '.' + viewName : viewName,
    creationContext: parentView?.viewContext || router?.stateRegistry.root(),
    configUpdated,
    config: undefined,
  };

  // SAFETY: ui-router calls `configUpdated` with a config before anything reads `config`; a routerless view never registers
  return registration as ActiveUIView;
};

/** Whether `trans` exits `state`. */
const exits = (trans: Transition, state: StateDeclaration): boolean =>
  trans.treeChanges('exiting').some((node) => node.state.self === state);

/** The state that declared the view `registration` holds. */
const viewState = (registration: ActiveUIView): StateDeclaration =>
  // SAFETY: a lit view's `$context` is the StateObject that declared it
  (registration.config.viewDecl.$context as StateObject).self;

/**
 * Adds the routed element's `uiCanExit` to `trans` when it exits the view's
 * state.
 */
const invokeUiCanExit = (
  registration: ActiveUIView,
  target: ViewTarget,
  trans: Transition,
): void => {
  const instance: (Partial<UiOnExit> & Element) | null = target.routedElement;
  const uiCanExitFn = instance?.uiCanExit;

  if (isFunction(uiCanExitFn) && exits(trans, viewState(registration))) {
    trans.onStart({}, function () {
      return uiCanExitFn.call(instance, trans);
    });
  }
};

/**
 * The params `$transition$` added or changed, among those its `to` path
 * declares; against `since`'s when the element missed the transitions between.
 */
const changedParams = (
  $transition$: Transition,
  since?: Transition,
): RawParams | undefined => {
  const toParams: RawParams = $transition$.params('to');

  const fromParams: RawParams = since
    ? since.params('to')
    : $transition$.params('from');

  const getNodeSchema = (node: PathNode) => node.paramSchema;

  const toSchema: Param[] = $transition$
    .treeChanges('to')
    .flatMap(getNodeSchema);

  const fromSchema: Param[] = (since ?? $transition$)
    .treeChanges(since ? 'to' : 'from')
    .flatMap(getNodeSchema);

  const changedKeys = new Set<string>();

  for (const param of toSchema) {
    const idx = fromSchema.indexOf(param);

    if (
      idx === -1 ||
      !paramEquals(fromSchema[idx], toParams[param.id], fromParams[param.id])
    ) {
      changedKeys.add(param.id);
    }
  }

  if (!changedKeys.size) {
    return undefined;
  }

  // `$transition$.params()` still has every param.
  return Object.fromEntries(
    Object.entries(toParams).filter(([key]) => changedKeys.has(key)),
  );
};

/** The last transition each target's params hook saw, so a re-attach can diff against it. */
const paramsSeenBy = new WeakMap<ViewTarget, Transition>();

/**
 * Records the transition `target`'s routed element is built in, as the one
 * its params hook saw last.
 *
 * @internal
 */
export const markParamsSeen = (
  router: UIRouter | undefined,
  target: ViewTarget,
): void => {
  // Core's globals hook runs ahead of view activation, so the tail is the transition the element is built in.
  const built = router?.globals.successfulTransitions.peekTail();

  // A config reaches a view only once a transition has succeeded.
  if (built) {
    paramsSeenBy.set(target, built);
  }
};

/**
 * Re-renders the view after a successful transition, and hands the routed
 * element's `uiOnParamsChanged` the params that changed, unless the transition
 * created the view or exits its state.
 *
 * @param since - the transition the element last saw, when it missed the ones in between
 */
const invokeUiOnParamsChanged = (
  router: UIRouterLit | undefined,
  registration: ActiveUIView,
  target: ViewTarget,
  $transition$: Transition,
  since?: Transition,
): void => {
  // Fresh resolves need a re-render; rendering reuses the element rather than rebuilding it.
  target.requestUpdate();
  paramsSeenBy.set(target, $transition$);

  const instance: (Partial<UiOnParamsChanged> & Element) | null =
    target.routedElement;

  if (!isFunction(instance?.uiOnParamsChanged)) {
    return;
  }

  const path = registration.config.path;
  const resolveContext = resolveContextOf(path, router);

  const viewCreationTrans: unknown = resolveContext
    ? resolveContext.getResolvable('$transition$').data
    : runtimeCreationTransition(path);

  if (
    $transition$ === viewCreationTrans ||
    exits($transition$, viewState(registration))
  ) {
    return;
  }

  const newValues = changedParams($transition$, since);

  if (newValues) {
    instance.uiOnParamsChanged(newValues, $transition$);
  }
};

/**
 * Hands a re-attached element the latest transition, with params diffed
 * against the last one it saw.
 *
 * @internal
 */
export const replayMissedParams = (
  router: UIRouterLit | undefined,
  registration: ActiveUIView,
  target: ViewTarget,
): void => {
  const latest = router?.globals.successfulTransitions.peekTail();
  const since = paramsSeenBy.get(target);

  if (!latest || !since || latest === since) {
    target.requestUpdate();

    return;
  }

  invokeUiOnParamsChanged(router, registration, target, latest, since);
};

/**
 * Registers `registration` with `router`'s view service, with the transition
 * hooks that drive `target`'s routed element.
 *
 * @returns the deregistrations, to run on disconnect
 *
 * @internal
 */
export const registerView = (
  router: UIRouterLit,
  registration: ActiveUIView,
  target: ViewTarget,
): DeregisterFn[] => {
  const hooks = [
    // SAFETY: hook registration returns its deregistration function
    router.transitionService.onBefore({}, (trans) => {
      invokeUiCanExit(registration, target, trans);
    }) as DeregisterFn,
    // SAFETY: hook registration returns its deregistration function
    router.transitionService.onSuccess({}, (trans) => {
      invokeUiOnParamsChanged(router, registration, target, trans);
    }) as DeregisterFn,
  ];

  try {
    return [...hooks, router.viewService.registerUIView(registration)];
  } catch (thrown) {
    // The sync ran app code that threw: the caller never gets the hooks to drop.
    for (const deregister of hooks) deregister();

    throw thrown;
  }
};

/**
 * The template a lit view config routes: a class bound to a fresh renderer,
 * so a changed config drops the old element, or the template function itself.
 *
 * @internal
 */
export const routedComponentOf = (config: ViewConfig): RoutedLitTemplate => {
  // SAFETY: `litViewsBuilder` normalizes every view declaration of a lit state
  const { component } = config.viewDecl as NormalizedLitViewDeclaration;

  if (isRoutedLitElement(component)) {
    return routedLitElementRenderer(component);
  }

  warnForeignClass(component);

  return component;
};
