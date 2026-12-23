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
 * The resolved values' type when a declaration gets no type argument.
 *
 * @category types
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any, anti-slop/no-unsafe-dictionary-type -- matches lit-ui-router's default until 2.0 (#1474)
export type DefaultResolvesType = Record<string, any>;

/**
 * Type alias for resolved values passed to routed components.
 *
 * @template T - The shape of the resolved values object
 *
 * @category types
 */
export type UIViewResolves<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- matches lit-ui-router's default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> = T;

/**
 * Props injected into routed components by `<ui-view>` when using `lit-ui-router/runtime`.
 *
 * @template T - The shape of the resolved values object
 *
 * @category types
 */
export interface UIViewInjectedProps<
  T extends DefaultResolvesType = DefaultResolvesType,
> {
  /** The transition that activated or updated the view, if any. */
  transition?: Transition;
  /** Values exposed under `resolves` (includes `$transition$` on `ui-router-runtime`). */
  resolves: UIViewResolves<T>;
  /** The `ui-router-runtime` `UIRouter` instance. */
  router: UIRouter;
}

/**
 * A function that returns a Lit `TemplateResult` for rendering in a `<ui-view>`.
 *
 * @category types
 */
export type RoutedLitTemplate<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- matches lit-ui-router's default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> = (props: UIViewInjectedProps<T>) => TemplateResult;

/**
 * A template function used directly as a view declaration.
 *
 * @category types
 */
export type LitViewDeclarationTemplate<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- matches lit-ui-router's default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> = RoutedLitTemplate<T> & _ViewDeclaration;

/**
 * A `LitElement` class constructor used in state declarations.
 *
 * @category types
 */
export interface RoutedLitElement<
  T extends DefaultResolvesType = DefaultResolvesType,
> {
  new (props: UIViewInjectedProps<T>): LitElement & {
    /** Assigned on every render; declare reactive to re-render when reused. */
    uiViewProps?: UIViewInjectedProps<T>;
  };

  /** If true, the same component instance is reused across state transitions. */
  sticky?: boolean;
}

/**
 * A routed component: either a template function or a `LitElement` class.
 *
 * @category types
 */
export type RoutedLitComponent<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- matches lit-ui-router's default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> = RoutedLitTemplate<T> | RoutedLitElement<T>;

/**
 * A `LitElement` class used directly as a view declaration.
 *
 * @category types
 */
export interface LitViewDeclarationElement<
  T extends DefaultResolvesType = DefaultResolvesType,
>
  extends RoutedLitElement<T>, _ViewDeclaration {}

/**
 * A view declaration object with an explicit `component` property.
 *
 * @category types
 */
export interface LitViewDeclarationObject<
  T extends DefaultResolvesType = DefaultResolvesType,
> extends _ViewDeclaration {
  /** The routed component: a `LitElement` class or a template function. */
  component: RoutedLitComponent<T>;
}

/**
 * Union of all supported view declaration formats.
 *
 * @category types
 */
export type LitViewDeclaration<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- matches lit-ui-router's default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> =
  | LitViewDeclarationObject<T>
  | LitViewDeclarationElement<T>
  | LitViewDeclarationTemplate<T>;

/**
 * State declaration interface for Lit applications running on `ui-router-runtime`.
 *
 * @category types
 */
export interface LitStateDeclaration<
  T extends DefaultResolvesType = DefaultResolvesType,
> extends Omit<StateDeclaration, 'component' | 'views'> {
  /**
   * The Lit component to render for this state.
   *
   * A view typed with required resolves is rejected here unless `T` is
   * threaded onto the declaration, as in `LitStateDeclaration<T>[]`.
   */
  component?: LitViewDeclaration<T>;

  /** Named view declarations for this state. */
  views?: { [key: string]: LitViewDeclaration<T> };
}

/**
 * A routed component as {@link TypedLitStateDeclaration} checks it, without
 * inferring the component's own return type.
 *
 * @category types
 */
export type TypedLitViewComponent<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- matches lit-ui-router's default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> =
  | ((props: UIViewInjectedProps<T>) => void)
  | {
      new (props: UIViewInjectedProps<T>): Pick<
        LitElement,
        keyof LitElement
      > & {
        uiViewProps?: UIViewInjectedProps<T>;
      };

      sticky?: boolean;
    };

/**
 * A view declaration as {@link TypedLitStateDeclaration} checks it.
 *
 * @category types
 */
export type TypedLitViewDeclaration<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- matches lit-ui-router's default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> =
  | (TypedLitViewComponent<T> & _ViewDeclaration)
  | (_ViewDeclaration & {
      component: TypedLitViewComponent<T>;
    });

/**
 * A {@link LitStateDeclaration} checking components without inferring their bodies.
 *
 * @category types
 */
export interface TypedLitStateDeclaration<
  T extends DefaultResolvesType = DefaultResolvesType,
> extends Omit<StateDeclaration, 'component' | 'views'> {
  /** The Lit component to render for this state. */
  component?: TypedLitViewDeclaration<T>;

  /** Named view declarations for this state. */
  views?: { [key: string]: TypedLitViewDeclaration<T> };
}

/**
 * Normalized view declaration produced by `litViewsBuilder`.
 *
 * @category types
 */
export interface NormalizedLitViewDeclaration<
  T extends DefaultResolvesType = DefaultResolvesType,
> extends _ViewDeclaration {
  /** Normalized template function or `LitElement` class. */
  component: RoutedLitComponent<T>;
}
