/**
 * `<ui-view>`, `<ui-router>`, and what renders a routed view, for
 * `@uirouter/core` and `ui-router-runtime` alike. Importing it registers no
 * element, creates no router, and loads neither router package.
 *
 * It is for `lit-ui-router-ssr` and other renderers. An app takes the elements
 * from the entry its router comes from.
 *
 * @module view
 */
/* oxlint-disable anti-slop/no-chained-type-assertions -- re-types the shared implementations structurally, so either router's values pass */
import type { LitElement, TemplateResult } from 'lit';

import { LitViewConfig as BaseLitViewConfig } from './lit-view-config.js';
import {
  isRoutedClassRenderer as _isRoutedClassRenderer,
  isRoutedLitElement as _isRoutedLitElement,
} from './routed-element.js';
import type { routedClass } from './routed-element.js';
import { routedViewTemplateFor as _routedViewTemplateFor } from './routed-view.js';

export { UIRouterLitElement } from './ui-router.js';

export { UiView } from './ui-view.js';

// @internal plumbing shared with lit-ui-router-ssr, as on `pure`.
export { routedElementOf } from './routed-element.js';

export { adoptServedElement } from './ui-view.js';

/**
 * What a view render reads off a router; either package's router has it.
 *
 * @experimental
 */
export interface ViewRouter {
  /** The router's globals. */
  readonly globals: {
    /** The transitions that succeeded, the latest last. */
    readonly successfulTransitions: {
      /** The latest one. */
      peekTail(): object | undefined;
    };
  };
}

/**
 * A routed `LitElement` class, on either router: an opaque handle to pass on,
 * which can't be constructed through this type.
 *
 * @experimental
 */
export type ViewClass = abstract new (props: never) => LitElement;

/**
 * A routed template function, or the renderer a `sticky` declaration binds to
 * its class, on either router: an opaque handle to pass on, which can't be
 * called through this type.
 *
 * @experimental
 */
export type ViewTemplate = (props: never, adopted?: Element) => TemplateResult;

/**
 * A view's normalized `component`, on either router.
 *
 * @experimental
 */
export type ViewComponent = ViewClass | ViewTemplate;

/**
 * The brand {@link isRoutedClassRenderer} narrows to.
 *
 * @internal
 */
export interface BoundClass {
  /** The class the renderer is bound to. */
  readonly [routedClass]: ViewClass;
}

/**
 * The view config either entry's `UIRouterLit` builds for a lit view
 * declaration. A renderer that draws lit views outside `<ui-view>` checks
 * `instanceof` before it reads `viewDecl`, as `<ui-view>` does.
 */
export interface LitViewConfig {
  /** Unique identifier for this view config. */
  $id: number;
  /** Whether the view configuration has been loaded. */
  loaded: boolean;
  /** Path nodes for this view. */
  path: object[];
  /** Normalized view declaration. */
  viewDecl: {
    /** What the view renders. */
    readonly component?: ViewComponent;
  };
  /** Load the view configuration. */
  load(): Promise<this>;
}

/** Constructor type of {@link LitViewConfig}. */
export interface LitViewConfigConstructor {
  readonly prototype: LitViewConfig;
  new (path: never, viewDecl: never): LitViewConfig;
}

// SAFETY: the class only stores what either router hands it; `component` is what the views builder puts on a lit declaration
export const LitViewConfig: LitViewConfigConstructor =
  BaseLitViewConfig as unknown as LitViewConfigConstructor;

/**
 * Whether a view's `component` is a routed `LitElement` class rather than a
 * template function.
 */
export const isRoutedLitElement: (
  component?: unknown,
) => component is ViewClass = _isRoutedLitElement;

/**
 * Whether `component` is the renderer a `sticky` declaration binds to its
 * class, rather than a template function or the class itself.
 *
 * Plumbing shared with `lit-ui-router-ssr`, not a supported import.
 *
 * @internal
 */
// SAFETY: the guard reads the class brand, independent of router engine
export const isRoutedClassRenderer: (
  component: ViewComponent,
) => component is ViewTemplate & BoundClass =
  _isRoutedClassRenderer as unknown as (
    component: ViewComponent,
  ) => component is ViewTemplate & BoundClass;

/**
 * The template a routed view renders: what `<ui-view>` renders for `component`
 * on `router`, from the view config's `path`.
 *
 * The view's `resolves` come from the router's own resolve context. A
 * `ui-router-runtime` router without `resolvesPlugin` has none, and its views
 * get `$transition$` alone.
 *
 * A bare class gets a new element on each call. `adopted` is the element a
 * server rendered for the view, placed in the class's stead.
 *
 * For `lit-ui-router-ssr` and other renderers. The signature is stable. The
 * rendered output is internal: it follows the markup `<ui-view>` and
 * `lit-ui-router-ssr` share, and can change in any release.
 *
 * @example
 * ```ts
 * import type { TemplateResult } from 'lit';
 * import {
 *   LitViewConfig,
 *   routedViewTemplateFor,
 *   type ViewRouter,
 * } from 'lit-ui-router/view';
 *
 * export function draw(
 *   router: ViewRouter,
 *   config: unknown,
 * ): TemplateResult | undefined {
 *   if (!(config instanceof LitViewConfig)) return undefined;
 *
 *   const { component } = config.viewDecl;
 *
 *   return component && routedViewTemplateFor(component, router, config.path);
 * }
 * ```
 *
 * @experimental
 */
// SAFETY: the render reads `globals` and the resolve context the router builds, which both routers share
export const routedViewTemplateFor: (
  component: ViewComponent,
  router: ViewRouter,
  path: readonly object[],
  adopted?: Element,
) => TemplateResult = _routedViewTemplateFor as unknown as (
  component: ViewComponent,
  router: ViewRouter,
  path: readonly object[],
  adopted?: Element,
) => TemplateResult;
