import type { LitElement, TemplateResult } from 'lit';
import type {
  HookResult,
  RawParams,
  StateDeclaration,
  Transition,
  UIRouter,
} from 'ui-router-runtime';
import type { _ViewDeclaration } from 'ui-router-runtime/views';

/**
 * Interface for routed components that respond to dynamic parameter changes.
 *
 * @category hooks
 */
export interface UiOnParamsChanged {
  uiOnParamsChanged(newParams: RawParams, trans?: Transition): void;
}

/**
 * Interface for routed components that can confirm or cancel navigation away.
 *
 * @category hooks
 */
export interface UiOnExit {
  uiCanExit(newTransition?: Transition): HookResult;
}

/**
 * Resolved values record; `ui-router-runtime` declarations carry no per-state resolve types.
 *
 * @category types
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any, anti-slop/no-unsafe-dictionary-type -- matches lit-ui-router's default resolves shape
export type DefaultResolvesType = Record<string, any>;

/**
 * Type alias for resolved values passed to routed components.
 *
 * @category types
 */
// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- matches lit-ui-router's default resolves shape
export type UIViewResolves = DefaultResolvesType;

/**
 * Props injected into routed components by `<ui-view>` when using `lit-ui-router/runtime`.
 *
 * @category types
 */
export interface UIViewInjectedProps {
  /** The transition that activated or updated the view, if any. */
  transition?: Transition;
  /** Values exposed under `resolves` (includes `$transition$` on `ui-router-runtime`). */
  resolves: UIViewResolves;
  /** The `ui-router-runtime` `UIRouter` instance. */
  router: UIRouter;
}

/**
 * A function that returns a Lit `TemplateResult` for rendering in a `<ui-view>`.
 *
 * @category types
 */
export type RoutedLitTemplate = (props: UIViewInjectedProps) => TemplateResult;

/**
 * A template function used directly as a view declaration.
 *
 * @category types
 */
export type LitViewDeclarationTemplate = RoutedLitTemplate & _ViewDeclaration;

/**
 * A `LitElement` class constructor used in state declarations.
 *
 * @category types
 */
export interface RoutedLitElement {
  new (props: UIViewInjectedProps): LitElement & {
    /** Assigned on every render; declare reactive to re-render when reused. */
    uiViewProps?: UIViewInjectedProps;
  };

  /** If true, the same component instance is reused across state transitions. */
  sticky?: boolean;
}

/**
 * A routed component: either a template function or a `LitElement` class.
 *
 * @category types
 */
export type RoutedLitComponent = RoutedLitTemplate | RoutedLitElement;

/**
 * A `LitElement` class used directly as a view declaration.
 *
 * @category types
 */
export interface LitViewDeclarationElement
  extends RoutedLitElement, _ViewDeclaration {}

/**
 * A view declaration object with an explicit `component` property.
 *
 * @category types
 */
export interface LitViewDeclarationObject extends _ViewDeclaration {
  /** The routed component: a `LitElement` class or a template function. */
  component: RoutedLitComponent;
}

/**
 * Union of all supported view declaration formats.
 *
 * @category types
 */
export type LitViewDeclaration =
  | LitViewDeclarationObject
  | LitViewDeclarationElement
  | LitViewDeclarationTemplate;

/**
 * State declaration interface for Lit applications running on `ui-router-runtime`.
 *
 * @category types
 */
export interface LitStateDeclaration extends Omit<
  StateDeclaration,
  'component' | 'views'
> {
  /** The Lit component to render for this state. */
  component?: LitViewDeclaration;

  /** Named view declarations for this state. */
  views?: { [key: string]: LitViewDeclaration };
}

/**
 * A routed component as {@link TypedLitStateDeclaration} checks it, without
 * inferring the component's own return type.
 *
 * @category types
 */
export type TypedLitViewComponent =
  | ((props: UIViewInjectedProps) => void)
  | {
      new (props: UIViewInjectedProps): Pick<LitElement, keyof LitElement> & {
        uiViewProps?: UIViewInjectedProps;
      };

      sticky?: boolean;
    };

/**
 * A view declaration as {@link TypedLitStateDeclaration} checks it.
 *
 * @category types
 */
export type TypedLitViewDeclaration =
  | (TypedLitViewComponent & _ViewDeclaration)
  | (_ViewDeclaration & {
      component: TypedLitViewComponent;
    });

/**
 * A {@link LitStateDeclaration} checking components without inferring their bodies.
 *
 * @category types
 */
export interface TypedLitStateDeclaration extends Omit<
  StateDeclaration,
  'component' | 'views'
> {
  /** The Lit component to render for this state. */
  component?: TypedLitViewDeclaration;

  /** Named view declarations for this state. */
  views?: { [key: string]: TypedLitViewDeclaration };
}

/**
 * Normalized view declaration produced by `litViewsBuilder`.
 *
 * @category types
 */
export interface NormalizedLitViewDeclaration extends _ViewDeclaration {
  /** Normalized template function or `LitElement` class. */
  component: RoutedLitComponent;
}
