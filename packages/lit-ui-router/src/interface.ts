import type {
  Transition,
  HookResult,
  _ViewDeclaration,
  StateDeclaration,
  UIRouter,
  RawParams,
} from '@uirouter/core';
import type { TemplateResult, LitElement } from 'lit';

/**
 * Interface for components that respond to parameter changes.
 *
 * When a component implements this interface, UI-Router will call the
 * `uiOnParamsChanged` method whenever dynamic parameter values change
 * without destroying and recreating the component.
 *
 * @example
 * ```ts
 * import type { RawParams, Transition } from '@uirouter/core';
 * import { LitElement } from 'lit';
 * import type { UiOnParamsChanged } from 'lit-ui-router';
 *
 * class UserDetail extends LitElement implements UiOnParamsChanged {
 *   uiOnParamsChanged(newParams: RawParams, trans?: Transition) {
 *     console.log('Parameters changed:', newParams);
 *     // React to the new userId
 *     if (newParams.userId) {
 *       this.loadUser(newParams.userId);
 *     }
 *   }
 *
 *   loadUser(userId: string) {
 *     // fetch and render the user
 *   }
 * }
 * ```
 *
 * @see {@link "@uirouter/core"!TransitionOptions | TransitionOptions}
 *
 * @category hooks
 */
export interface UiOnParamsChanged {
  /**
   * A UI-Router view has a Lit `Component` (see {@link NormalizedLitViewDeclaration.component}).
   * The `Component` may define component-level hooks which UI-Router will call at the appropriate times.
   * These callbacks are similar to Transition Hooks ({@link "@uirouter/core"!IHookRegistry | IHookRegistry}), but are only called if the view/component is currently active.
   *
   * The uiOnParamsChanged callback is called when parameter values change.
   *
   * This callback is used to respond dynamic parameter values changing.
   * It is called when a transition changed one or more dynamic parameter values,
   * and the routed component was not destroyed.
   *
   * It receives two parameters:
   *
   * - An object with (only) changed parameter values.
   *   The keys are the parameter names and the values are the new parameter values.
   * - The {@link Transition} which changed the parameter values.
   *
   */
  uiOnParamsChanged(newParams: RawParams, trans?: Transition): void;
}

/**
 * Interface for components that can prevent or confirm navigation away.
 *
 * When a component implements this interface, UI-Router will call the
 * `uiCanExit` method before navigating away from the component's state.
 * This can be used to prompt for confirmation or prevent navigation.
 *
 * @example
 * ```ts
 * import type { HookResult, Transition } from '@uirouter/core';
 * import { LitElement } from 'lit';
 * import type { UiOnExit } from 'lit-ui-router';
 *
 * class EditForm extends LitElement implements UiOnExit {
 *   hasUnsavedChanges = false;
 *
 *   uiCanExit(trans?: Transition): HookResult {
 *     if (this.hasUnsavedChanges) {
 *       return window.confirm('Discard unsaved changes?');
 *     }
 *     return true;
 *   }
 * }
 * ```
 *
 * @see {@link HookResult}
 * @see {@link Transition}
 *
 * @category hooks
 */
export interface UiOnExit {
  /**
   * A UI-Router view has a Lit `Component` (see {@link NormalizedLitViewDeclaration.component}).
   * The `Component` may define component-level hooks which UI-Router will call at the appropriate times.
   * These callbacks are similar to Transition Hooks ({@link "@uirouter/core"!IHookRegistry | IHookRegistry}), but are only called if the view/component is currently active.
   *
   * The uiCanExit callback is called when the routed component's state is about to be exited.
   *
   * The callback can be used to cancel or alter the new {@link Transition} that would otherwise exit the component's state.
   *
   * This callback is used to inform a view that it is about to be exited, due to a new {@link Transition}.
   * The callback can ask for user confirmation, and cancel or alter the new Transition. The callback should
   * return a value, or a promise for a value. If a promise is returned, the new Transition waits until the
   * promise settles.
   *
   * Called when:
   * - The component is still active inside a `ui-view`
   * - A new Transition is about to run
   * - The new Transition will exit the view's state
   *
   * Called with:
   * - The {@link Transition} that is about to exit the component's state
   *
   * @returns a hook result which may cancel or alter the pending Transition (see {@link HookResult})
   */
  uiCanExit(newTransition?: Transition): HookResult;
}

/**
 * Default Resolves Types when not provided to Generic UIViewResolves
 * @see {@link UIViewResolves}
 * @category types
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any, anti-slop/no-unsafe-dictionary-type -- backwards compatible default until 2.0 (#1474)
export type DefaultResolvesType = Record<string, any>;

/**
 * Type alias for resolved values passed to routed components.
 *
 * @template T - The shape of the resolved values object
 *
 * @see {@link UIViewInjectedProps}
 * @see {@link DefaultResolvesType}
 * @see {@link StateDeclaration.resolve}
 *
 * @category types
 */
export type UIViewResolves<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- backwards compatible default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> = T;

/**
 * Props injected into routed components by the `<ui-view>` element.
 *
 * These props provide access to the current transition, resolved data,
 * and the router instance. Components can use these to access routing
 * state and navigate programmatically.
 *
 * @template T - The shape of the resolved values object
 *
 * @example Using in a template function
 * ```ts
 * import { html } from 'lit';
 * import type { RoutedLitTemplate } from 'lit-ui-router';
 *
 * const UserDetail: RoutedLitTemplate = (props) => {
 *   const { resolves, router } = props!;
 *   return html`
 *     <h1>User: ${resolves?.user?.name}</h1>
 *     <button @click=${() => router.stateService.go('users')}>
 *       Back to Users
 *     </button>
 *   `;
 * };
 * ```
 *
 * @example Using in a LitElement class
 * ```ts
 * import { html, LitElement } from 'lit';
 * import type { UIViewInjectedProps } from 'lit-ui-router';
 *
 * interface User {
 *   name: string;
 * }
 *
 * class UserDetail extends LitElement {
 *   uiViewProps?: UIViewInjectedProps<{ user: User }>;
 *
 *   render() {
 *     const user = this.uiViewProps?.resolves?.user;
 *     return html`<h1>${user?.name}</h1>`;
 *   }
 * }
 * ```
 *
 * @see {@link UIRouter}
 * @see {@link Transition}
 *
 * @category types
 */
export interface UIViewInjectedProps<
  T extends DefaultResolvesType = DefaultResolvesType,
> {
  /** The current transition (if one is in progress) */
  transition?: Transition;
  /** Resolved data from state declarations; a `NOWAIT` resolve arrives as its promise */
  resolves: UIViewResolves<T>;
  /** The UIRouter instance for programmatic navigation */
  router: UIRouter;
}

/**
 * A function that returns a Lit TemplateResult for rendering in a `<ui-view>`.
 *
 * This is the **simplest way** to define route components - no LitElement class needed.
 * The function optionally receives {@link UIViewInjectedProps} as its argument.
 *
 * @example Simple template (no props needed)
 * ```ts
 * import { html } from 'lit';
 * import type { LitStateDeclaration, RoutedLitTemplate } from 'lit-ui-router';
 *
 * const HomeView: RoutedLitTemplate = () => html`<h1>Welcome Home</h1>`;
 *
 * // Or inline in a state declaration:
 * const home: LitStateDeclaration = { name: 'home', url: '/', component: () => html`<h1>Home</h1>` };
 * ```
 *
 * @example With route parameters
 * ```ts
 * import { html } from 'lit';
 * import type { RoutedLitTemplate } from 'lit-ui-router';
 *
 * const UserView: RoutedLitTemplate = (props) => html`
 *   <h1>User: ${props?.transition?.params().id}</h1>
 * `;
 * ```
 *
 * @example With resolved data (typed)
 * ```ts
 * import { html } from 'lit';
 * import type { RoutedLitTemplate } from 'lit-ui-router';
 *
 * interface UserResolves { user: { name: string } }
 *
 * const UserDetail: RoutedLitTemplate<UserResolves> = (props) => html`
 *   <h1>${props?.resolves?.user?.name}</h1>
 * `;
 * ```
 *
 * @category types
 */
export type RoutedLitTemplate<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- backwards compatible default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> = (props: UIViewInjectedProps<T>) => TemplateResult;

/**
 * A template function that can be used as a view declaration.
 *
 * A {@link RoutedLitTemplate} intersected with the core view declaration
 * metadata (all optional, so plain template functions remain assignable).
 *
 * @category types
 */
export type LitViewDeclarationTemplate<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- backwards compatible default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> = RoutedLitTemplate<T> & _ViewDeclaration;

/**
 * A LitElement class constructor that can be used in state declarations.
 *
 * The class should extend LitElement. The router delivers {@link UIViewInjectedProps}
 * two ways: as a constructor argument on first render, and by assigning the
 * `uiViewProps` property on every render (the only channel that fires when a
 * `sticky` instance is reused). Constructor args are optional — argless
 * constructors, as is typical for custom elements, work too. The `sticky`
 * property can be set to `true` to reuse the same component instance across
 * state transitions.
 *
 * The same props are assigned to `_uiViewProps`, the property's name before
 * 1.20, so a class that declares only that name keeps working.
 *
 * The router owns both names on a routed class: it assigns them on every
 * render, so a class cannot keep its own data there or define either as a
 * getter without a setter.
 *
 * @example Constructor injection
 * ```ts
 * import { html, LitElement } from 'lit';
 * import type {
 *   LitStateDeclaration,
 *   UIRouterLit,
 *   UIViewInjectedProps,
 * } from 'lit-ui-router';
 *
 * declare const router: UIRouterLit;
 *
 * class UserList extends LitElement {
 *   uiViewProps: UIViewInjectedProps;
 *
 *   constructor(props: UIViewInjectedProps) {
 *     super();
 *     this.uiViewProps = props;
 *   }
 *
 *   render() {
 *     return html`<h1>Users</h1>`;
 *   }
 * }
 *
 * const usersState: LitStateDeclaration = {
 *   name: 'users',
 *   url: '/users',
 *   component: UserList
 * };
 * router.stateRegistry.register(usersState);
 * ```
 *
 * @example Argless constructor with property injection (typical Lit)
 * ```ts
 * import { html, LitElement } from 'lit';
 * import { property } from 'lit/decorators.js';
 * import type { UIViewInjectedProps } from 'lit-ui-router';
 *
 * class UserDetail extends LitElement {
 *   // reactive property: sticky reuse re-renders when props are reassigned
 *   @property({ attribute: false }) uiViewProps?: UIViewInjectedProps;
 *
 *   render() {
 *     return html`<h1>${this.uiViewProps?.transition?.params().id}</h1>`;
 *   }
 * }
 * ```
 *
 * @category types
 */
export interface RoutedLitElement<
  T extends DefaultResolvesType = DefaultResolvesType,
> {
  /**
   * Construct signature. The router always passes props; classes may declare
   * the parameter required, optional, or not at all.
   */
  new (props: UIViewInjectedProps<T>): LitElement & {
    /** assigned on every render; declare it reactive to re-render when reused */
    uiViewProps?: UIViewInjectedProps<T>;
    /**
     * assigned on every render, alongside `uiViewProps`
     *
     * @deprecated Declare `uiViewProps` instead. Removed in 2.0.
     */
    _uiViewProps?: UIViewInjectedProps<T>;
  };

  /** If true, the same component instance is reused across state transitions */
  sticky?: boolean;
}

/**
 * Union type for components that can be used in state declarations.
 *
 * A routed component can be either:
 * - A {@link RoutedLitTemplate} function that returns a TemplateResult
 * - A {@link RoutedLitElement} class that extends LitElement
 *
 * @category types
 */
export type RoutedLitComponent<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- backwards compatible default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> = RoutedLitTemplate<T> | RoutedLitElement<T>;

/**
 * A LitElement class used directly as a view declaration.
 *
 * @category types
 */
export interface LitViewDeclarationElement<
  T extends DefaultResolvesType = DefaultResolvesType,
>
  extends RoutedLitElement<T>, _ViewDeclaration {}

/**
 * A view declaration object with an explicit component property.
 *
 * @category types
 */
export interface LitViewDeclarationObject<
  T extends DefaultResolvesType = DefaultResolvesType,
> extends _ViewDeclaration {
  /** the routed component: a LitElement class or a template function */
  component: RoutedLitComponent<T>;
}

/**
 * Union type for all valid view declaration formats.
 *
 * A view can be declared as:
 * - An object with a `component` property ({@link LitViewDeclarationObject})
 * - A LitElement class directly ({@link LitViewDeclarationElement})
 * - A template function directly ({@link LitViewDeclarationTemplate})
 *
 * @category types
 */
export type LitViewDeclaration<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- backwards compatible default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> =
  | LitViewDeclarationObject<T>
  | LitViewDeclarationElement<T>
  | LitViewDeclarationTemplate<T>;

/**
 * State declaration interface for Lit applications.
 *
 * Extends the core {@link StateDeclaration} with Lit-specific component support.
 * The `component` property accepts template functions, LitElement classes, or both.
 *
 * @example Simplest: inline template function
 * ```ts nocheck
 * { name: 'home', url: '/', component: () => html`<h1>Home</h1>` }
 * ```
 *
 * @example Template with route parameters
 * ```ts nocheck
 * {
 *   name: 'user',
 *   url: '/user/:id',
 *   component: (props) => html`<h1>User ${props?.transition?.params().id}</h1>`
 * }
 * ```
 *
 * @example Template with resolved data
 * ```ts nocheck
 * {
 *   name: 'users',
 *   url: '/users',
 *   component: (props) => html`
 *     <ul>${props?.resolves?.users?.map(u => html`<li>${u.name}</li>`)}</ul>
 *   `,
 *   resolve: [{ token: 'users', resolveFn: () => fetch('/api/users').then(r => r.json()) }]
 * }
 * ```
 *
 * @example LitElement class (for complex components)
 * ```ts nocheck
 * { name: 'dashboard', url: '/dashboard', component: DashboardElement }
 * ```
 *
 * @example Nested states
 * ```ts
 * import { html, LitElement } from 'lit';
 * import type { LitStateDeclaration } from 'lit-ui-router';
 *
 * class AppShell extends LitElement {}
 * class UsersView extends LitElement {}
 *
 * const states: LitStateDeclaration[] = [
 *   { name: 'app', abstract: true, component: AppShell },
 *   { name: 'app.home', url: '/home', component: () => html`<h1>Home</h1>` },
 *   { name: 'app.users', url: '/users', component: UsersView }
 * ];
 * ```
 *
 * @see {@link StateDeclaration}
 * @see {@link RoutedLitTemplate}
 * @see {@link RoutedLitElement}
 *
 * @category types
 */
export interface LitStateDeclaration<
  T extends DefaultResolvesType = DefaultResolvesType,
> extends StateDeclaration {
  /**
   * The Lit component to render for this state.
   *
   * A view typed with required resolves is rejected here unless `T` is
   * threaded onto the declaration, as in `LitStateDeclaration<T>[]`.
   */
  component?: LitViewDeclaration<T>;

  /**
   * An optional object used to define multiple named views.
   *
   * Overrides the core {@link StateDeclaration.views} property so each named view
   * accepts any {@link LitViewDeclaration} format — a bare component or an
   * object with a `component` property — threading the resolves generic.
   *
   * @see {@link LitViewDeclaration}
   */
  views?: { [key: string]: LitViewDeclaration<T> };
}

/**
 * A routed component as a {@link TypedLitStateDeclaration} checks it, without
 * inferring the component's own return type.
 *
 * - A template function returning `void`, which accepts any renderable (as
 *   Lit's `render(): unknown` does), so the template's body is never inferred.
 * - A LitElement class, checked against LitElement's public members, so its
 *   protected `render()` is never inferred.
 *
 * @category types
 */
export type TypedLitViewComponent<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- matches LitStateDeclaration's default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> =
  | ((props: UIViewInjectedProps<T>) => void)
  | {
      /** The router always passes props; classes may declare the parameter or not. */
      new (props: UIViewInjectedProps<T>): Pick<
        LitElement,
        keyof LitElement
      > & {
        /** assigned on every render; declare it reactive to re-render when reused */
        uiViewProps?: UIViewInjectedProps<T>;
        /**
         * assigned on every render, alongside `uiViewProps`
         *
         * @deprecated Declare `uiViewProps` instead. Removed in 2.0.
         */
        _uiViewProps?: UIViewInjectedProps<T>;
      };

      /** If true, the same component instance is reused across state transitions */
      sticky?: boolean;
    };

/**
 * A view declaration as a {@link TypedLitStateDeclaration} checks it: a bare
 * {@link TypedLitViewComponent}, or an object with one as its `component`.
 *
 * @category types
 */
export type TypedLitViewDeclaration<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- matches LitStateDeclaration's default until 2.0 (#1474)
  T extends DefaultResolvesType = DefaultResolvesType,
> =
  | (TypedLitViewComponent<T> & _ViewDeclaration)
  | (_ViewDeclaration & {
      /** the routed component: a LitElement class or a template function */
      component: TypedLitViewComponent<T>;
    });

/**
 * A {@link LitStateDeclaration} for state tables registered with
 * `ui-router-registry`, whose components may call typed targets for states in
 * the same table.
 *
 * Checking such a table against {@link LitStateDeclaration} infers each
 * component's `render()` or template body, which reads the registry, which
 * reads the table: TypeScript reports the table as circular (TS7022). This type
 * checks components by {@link TypedLitViewComponent} instead. Classes clear on
 * every supported TypeScript; template functions clear on TypeScript 5.5 and
 * later, and earlier compilers still need an explicit return type on them.
 *
 * Checking by public members also admits a LitElement class from a second
 * copy of lit, which `<ui-view>` cannot render; development builds warn.
 *
 * @example
 * ```ts
 * import { LitElement } from 'lit';
 * import type { TypedLitStateDeclaration } from 'lit-ui-router';
 *
 * class ContactView extends LitElement {}
 *
 * const contactState = {
 *   name: 'contacts.contact',
 *   url: '/:contactId',
 *   component: ContactView,
 * } as const satisfies TypedLitStateDeclaration;
 * ```
 *
 * @category types
 */
export interface TypedLitStateDeclaration<
  T extends DefaultResolvesType = DefaultResolvesType,
> extends StateDeclaration {
  /** The Lit component to render for this state. */
  component?: TypedLitViewDeclaration<T>;

  /** An optional object used to define multiple named views. */
  views?: { [key: string]: TypedLitViewDeclaration<T> };
}

/**
 * The `litViewsBuilder` registered by the {@link !UIRouterLit | UIRouterLit} constructor normalizes config to this internal interface.
 *
 * @category types
 */
export interface NormalizedLitViewDeclaration<
  T extends DefaultResolvesType = DefaultResolvesType,
> extends _ViewDeclaration {
  /**
   * A template function, or a {@link RoutedLitElement} class that the rendering
   * `<ui-view>` instantiates and owns. `sticky` classes are normalized to a
   * template function so their single instance outlives any one `<ui-view>`.
   */
  component: RoutedLitComponent<T>;
}
