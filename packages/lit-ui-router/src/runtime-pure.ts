/**
 * The `lit-ui-router/runtime` API without element registration.
 *
 * @experimental
 * @module runtime/pure
 */
/* oxlint-disable anti-slop/no-chained-type-assertions -- re-types shared core-free runtime implementations against ui-router-runtime so dist/runtime*.d.ts stays free of @uirouter/core */
import type {
  LitElement,
  ReactiveController,
  ReactiveControllerHost,
} from 'lit';
import type { nothing } from 'lit';
import type { DirectiveResult } from 'lit/directive.js';
import type { ClassInfo } from 'lit/directives/class-map.js';
import type {
  HookMatchCriteria,
  RawParams,
  StateDeclaration,
  TargetState,
  Transition,
  TransitionOptions,
  UIRouter,
  UIRouterGlobals,
  UIRouterPlugin,
} from 'ui-router-runtime';
import type { RouterWith } from 'ui-router-runtime/installed';

import {
  srefActiveClass as _srefActiveClass,
  srefAriaCurrent as _srefAriaCurrent,
} from './sref-active.js';
import { srefHref as _srefHref } from './sref-href.js';
import { SrefStatusController as _SrefStatusController } from './sref-status-controller.js';
import { TransitionController as _TransitionController } from './transition-controller.js';
import { UIRouterLitElement as _UIRouterLitElement } from './ui-router.js';
import { uiSref as _uiSref } from './ui-sref.js';
import { uiSrefActive as _uiSrefActive } from './ui-sref-active.js';
import { UiView as _UiView } from './ui-view.js';
import { UiViewController as _UiViewController } from './ui-view-controller.js';
import { viewRendered as _viewRendered } from './view-rendered.js';
import type { UIRouterLit } from './runtime-core.js';

export type {
  DefaultResolvesType,
  LitStateDeclaration,
  LitViewDeclaration,
  LitViewDeclarationElement,
  LitViewDeclarationObject,
  LitViewDeclarationTemplate,
  NormalizedLitViewDeclaration,
  RoutedLitComponent,
  RoutedLitElement,
  RoutedLitTemplate,
  TypedLitStateDeclaration,
  TypedLitViewComponent,
  TypedLitViewDeclaration,
  UiOnExit,
  UiOnParamsChanged,
  UIViewInjectedProps,
  UIViewResolves,
} from './runtime-interface.js';

export {
  isRoutedLitElement,
  LitViewConfig,
  type LitViewConfigConstructor,
  UIRouterLit,
} from './runtime-core.js';

// Any plugin, whatever its options.
type AnyPlugin =
  // oxlint-disable-next-line typescript/no-explicit-any -- options are contravariant: only `any` accepts every plugin
  | (new (router: UIRouter, options: any) => UIRouterPlugin)
  // oxlint-disable-next-line typescript/no-explicit-any -- as above
  | ((router: UIRouter, options: any) => UIRouterPlugin);

/**
 * A {@link UIRouterLit} with these plugins installed, their services typed as
 * present: `RouterWith<P, UIRouterLit>` from `ui-router-runtime/installed`. A
 * union means every plugin in it is installed.
 *
 * @example
 * ```ts
 * import type { UIRouterLitWith } from 'lit-ui-router/runtime';
 * import type { urlRulesPlugin } from 'ui-router-runtime/url-rules';
 *
 * export function addRules(router: UIRouterLitWith<typeof urlRulesPlugin>) {
 *   router.urlService.rules.otherwise('/home');
 *   router.start();
 * }
 * ```
 */
export type UIRouterLitWith<P extends AnyPlugin> = RouterWith<P, UIRouterLit>;

/** State name, declaration, or registered state object. */
export type StateOrName = Parameters<UIRouter['stateService']['includes']>[0];

/** Directive options for {@link uiSref}, passed alongside transition options. */
export interface UiSrefOptions {
  /** Where the generated `href` is written (`true`, `'auto'`, or `false`). */
  assignHref?: boolean | 'auto';
}

/** The third argument to {@link uiSref}: transition options plus directive options. */
export type UiSrefTransitionOptions = TransitionOptions & UiSrefOptions;

/** Valid `aria-current` token values. */
export type AriaCurrentValue =
  | 'page'
  | 'step'
  | 'location'
  | 'date'
  | 'time'
  | 'true';

/** Per-state `aria-current` values for exact and ancestor matches. */
export interface AriaCurrentValues {
  /** Applied when the exact state is active. */
  exact?: AriaCurrentValue | false;
  /** Applied when a child state is active. */
  active?: AriaCurrentValue | false;
}

/** Status object representing the active state of a `uiSref` target. */
export interface SrefStatus {
  active: boolean;
  exact: boolean;
  entering: boolean;
  exiting: boolean;
  targetStates: TargetState[];
}

/** Parameters for {@link uiSrefActive}. */
export interface UiSrefActiveParams {
  activeClasses?: string[];
  exactClasses?: string[];
  ariaCurrentValue?: AriaCurrentValue | false | AriaCurrentValues;
  state?: string;
  params?: RawParams;
  options?: TransitionOptions;
  targetStates?: TargetState[];
}

/** Shared target parameters for attribute-part active directives and {@link SrefStatusController}. */
export interface SrefTargetParams {
  state?: string;
  params?: RawParams;
  options?: TransitionOptions;
}

/** Parameters for {@link srefActiveClass}. */
export interface SrefActiveClassParams extends SrefTargetParams {
  activeClasses?: string[];
  exactClasses?: string[];
  classes?: ClassInfo;
}

/** Parameters for {@link srefAriaCurrent}. */
export interface SrefAriaCurrentParams extends SrefTargetParams {
  value?: AriaCurrentValue | AriaCurrentValues;
}

/** Options for {@link SrefStatusController}. */
export interface SrefStatusControllerOptions extends SrefTargetParams {
  router?: UIRouter;
}

/** Transition lifecycle events observed by {@link TransitionController}. */
export type TransitionEventType =
  | 'onBefore'
  | 'onStart'
  | 'onSuccess'
  | 'onError';

/** Reason a {@link TransitionController} callback was invoked. */
export type TransitionCallbackReason = TransitionEventType | 'hostConnected';

/** Callback invoked by {@link TransitionController}. */
export type TransitionCallback = (
  transition: Transition | undefined,
  reason: TransitionCallbackReason,
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- public callback type accepting any hook result
) => unknown;

/** Options for {@link TransitionController}. */
export interface TransitionControllerOptions {
  router?: UIRouter;
  criteria?: HookMatchCriteria;
  events?: TransitionEventType[];
  callback?: TransitionCallback;
}

/** The `<ui-router>` custom element class, typed for `lit-ui-router/runtime`. */
export interface UIRouterLitElement extends LitElement {
  uiRouter: UIRouterLit | undefined;
}

/** Constructor type of {@link UIRouterLitElement}. */
export interface UIRouterLitElementConstructor {
  readonly prototype: UIRouterLitElement;
  new (): UIRouterLitElement;
  seekRouter(candidate: Element): UIRouterLit | undefined;
}

// SAFETY: shared custom element class accepts `ui-router-runtime`'s `UIRouterLit`
export const UIRouterLitElement: UIRouterLitElementConstructor =
  _UIRouterLitElement as unknown as UIRouterLitElementConstructor;

/** The `<ui-view>` custom element class, typed for `lit-ui-router/runtime`. */
export interface UiView extends LitElement {
  name: string;
  uiRouter: UIRouterLit;
  readonly routedElement: Element | null;
}

/** Constructor type of {@link UiView}. */
export interface UiViewConstructor {
  readonly prototype: UiView;
  new (): UiView;
}

// SAFETY: shared custom element class renders views from `ui-router-runtime/views`
export const UiView: UiViewConstructor =
  _UiView as unknown as UiViewConstructor;

/** Options for {@link UiViewController}. */
export interface UiViewControllerOptions {
  /** The view name the outlet fills; omitted or empty selects the `$default` view, as on `<ui-view>`. */
  name?: string;
  /** The router to render for; when omitted, the controller discovers it from an ancestor `<ui-router>` or `<ui-view>`. */
  router?: UIRouterLit;
}

/** Reactive controller rendering a routed view through its {@link UiViewController.outlet | outlet}, without a `<ui-view>`. */
export interface UiViewController extends ReactiveController {
  /** The routed element the outlet rendered, or `null` for a template component. */
  readonly routedElement: Element | null;
  /** The directive to place, in child position, where the host renders its view. */
  outlet(): DirectiveResult;
}

/** Constructor type of {@link UiViewController}. */
export interface UiViewControllerConstructor {
  readonly prototype: UiViewController;
  new (
    host: ReactiveControllerHost & HTMLElement,
    options?: UiViewControllerOptions,
  ): UiViewController;
}

// SAFETY: shared controller renders views from `ui-router-runtime/views`
export const UiViewController: UiViewControllerConstructor =
  _UiViewController as unknown as UiViewControllerConstructor;

/** Reactive controller exposing a target state's {@link SrefStatus}. */
export interface SrefStatusController extends ReactiveController {
  readonly router: UIRouter | undefined;
  readonly status: SrefStatus | undefined;
  readonly active: boolean;
  readonly exact: boolean;
  readonly entering: boolean;
  readonly exiting: boolean;
  readonly targetStates: TargetState[];
  retarget(params: SrefTargetParams): void;
  ariaCurrent(
    value?: AriaCurrentValue | AriaCurrentValues,
  ): AriaCurrentValue | typeof nothing;
}

/** Constructor type of {@link SrefStatusController}. */
export interface SrefStatusControllerConstructor {
  readonly prototype: SrefStatusController;
  new (
    host: ReactiveControllerHost & Element,
    options?: SrefStatusControllerOptions,
  ): SrefStatusController;
}

// SAFETY: shared controller operates structurally on `ui-router-runtime`'s `UIRouter`
export const SrefStatusController: SrefStatusControllerConstructor =
  _SrefStatusController as unknown as SrefStatusControllerConstructor;

/** Reactive controller synchronizing a host element with router transitions. */
export interface TransitionController extends ReactiveController {
  readonly router: UIRouter | undefined;
  readonly globals: UIRouterGlobals | undefined;
  readonly params: RawParams;
  readonly current: StateDeclaration | undefined;
  readonly transition: Transition | undefined;
  includes(stateOrName: StateOrName, params?: RawParams): boolean;
}

/** Constructor type of {@link TransitionController}. */
export interface TransitionControllerConstructor {
  readonly prototype: TransitionController;
  new (
    host: ReactiveControllerHost & Element,
    options?: TransitionControllerOptions,
  ): TransitionController;
}

// SAFETY: shared controller operates structurally on `ui-router-runtime`'s `UIRouter`
export const TransitionController: TransitionControllerConstructor =
  _TransitionController as unknown as TransitionControllerConstructor;

/** Resolves once every `<ui-view>` registered with `router` has rendered `transition`. */
// SAFETY: `viewRendered` only uses `globals`, `viewService._pluginapi._registeredUIViews()` and `transition.promise`
export const viewRendered: (
  router: UIRouter,
  transition?: Transition,
) => Promise<void> = _viewRendered as unknown as (
  router: UIRouter,
  transition?: Transition,
) => Promise<void>;

/** Element-part directive creating state-based navigation links. */
// SAFETY: `uiSref` operates structurally on `ui-router-runtime`'s `StateService` and `StateRegistry`
export const uiSref: (
  state: string,
  params?: RawParams,
  options?: UiSrefTransitionOptions,
) => DirectiveResult = _uiSref as unknown as (
  state: string,
  params?: RawParams,
  options?: UiSrefTransitionOptions,
) => DirectiveResult;

/** Attribute-part directive binding a state's `href` and handling navigation clicks. */
// SAFETY: `srefHref` operates structurally on `ui-router-runtime`'s `StateService` and `StateRegistry`
export const srefHref: (
  state: string,
  params?: RawParams,
  options?: TransitionOptions,
) => DirectiveResult = _srefHref as unknown as (
  state: string,
  params?: RawParams,
  options?: TransitionOptions,
) => DirectiveResult;

/** Element-part directive toggling active classes and `aria-current`. */
// SAFETY: `uiSrefActive` operates structurally on `ui-router-runtime`'s router services
export const uiSrefActive: (
  params: Partial<UiSrefActiveParams>,
) => DirectiveResult = _uiSrefActive as unknown as (
  params: Partial<UiSrefActiveParams>,
) => DirectiveResult;

/** Attribute-part directive toggling classes in a `class` attribute by active state. */
// SAFETY: `srefActiveClass` operates structurally on `ui-router-runtime`'s router services
export const srefActiveClass: (
  params: SrefActiveClassParams,
) => DirectiveResult = _srefActiveClass as unknown as (
  params: SrefActiveClassParams,
) => DirectiveResult;

/** Attribute-part directive binding `aria-current` by active state. */
// SAFETY: `srefAriaCurrent` operates structurally on `ui-router-runtime`'s router services
export const srefAriaCurrent: (
  params: SrefAriaCurrentParams,
) => DirectiveResult = _srefAriaCurrent as unknown as (
  params: SrefAriaCurrentParams,
) => DirectiveResult;
