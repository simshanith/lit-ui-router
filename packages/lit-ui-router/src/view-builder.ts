// The `views` state builder `UIRouterLit` registers, and the guard it uses.
import type { StateObject, ViewContext } from '@uirouter/core';

import type {
  DefaultResolvesType,
  LitViewDeclaration,
  LitViewDeclarationElement,
  LitViewDeclarationTemplate,
  NormalizedLitViewDeclaration,
} from './interface.js';
import { isFunction, isString } from './predicates.js';
import {
  isRoutedLitElement,
  routedLitElementRenderer,
} from './routed-element.js';

interface NormalizedUIViewTarget {
  uiViewName: string;
  uiViewContextAnchor: string;
}

/**
 * Normalizes a raw view key (`''`, `'header'`, `'header@app'`, `'!abs'`, `'^.foo'`)
 * into its target `uiViewName` and `uiViewContextAnchor`, matching both
 * `@uirouter/core` and `ui-router-runtime`'s `ViewService.normalizeUIViewTarget`.
 */
function normalizeUIViewTarget(
  context: ViewContext,
  rawViewName = '',
): NormalizedUIViewTarget {
  const viewAtContext = rawViewName.split('@');
  let uiViewName = viewAtContext[0] || '$default';

  let uiViewContextAnchor = isString(viewAtContext[1]) ? viewAtContext[1] : '^';

  const relativeViewNameSugar = /^(\^(?:\.\^)*)\.(.*$)/.exec(uiViewName);

  if (relativeViewNameSugar) {
    uiViewContextAnchor = relativeViewNameSugar[1];
    uiViewName = relativeViewNameSugar[2];
  }

  if (uiViewName.startsWith('!')) {
    uiViewName = uiViewName.slice(1);
    uiViewContextAnchor = '';
  }

  if (/^(\^(?:\.\^)*)$/.test(uiViewContextAnchor)) {
    let anchor: ViewContext = context;

    for (const _ of uiViewContextAnchor.split('.')) {
      anchor = anchor.parent;
    }

    uiViewContextAnchor = anchor.name;
  } else if (uiViewContextAnchor === '.') {
    uiViewContextAnchor = context.name;
  }

  return { uiViewName, uiViewContextAnchor };
}

/**
 * Type guard to check if a view declaration is a template function.
 *
 * A template function is either:
 * - A function that returns a Lit TemplateResult
 * - A LitElement class (constructor props optional — props are also delivered
 *   via the `uiViewProps` property; see {@link RoutedLitElement})
 *
 * @param config - The view declaration to check
 * @returns True if the config is a template function
 * @internal
 */
export function isLitViewDeclarationTemplate<
  T extends DefaultResolvesType = DefaultResolvesType,
>(
  config: LitViewDeclaration<T>,
): config is LitViewDeclarationTemplate<T> | LitViewDeclarationElement<T> {
  return isFunction(config);
}

/**
 * State builder function for Lit views.
 *
 * When the StateBuilder builds a State object from a raw StateDeclaration, this builder
 * handles the `views` property with logic specific to lit-ui-router.
 *
 * If no `views: {}` property exists on the StateDeclaration, then it creates the `views` object and
 * applies the state-level configuration to a view named `$default`.
 *
 * @param state - The state object being built
 * @returns The normalized views object
 * @internal
 */
export function litViewsBuilder<
  T extends DefaultResolvesType = DefaultResolvesType,
>(state: StateObject): Record<string, NormalizedLitViewDeclaration<T>> {
  const views = new Map<string, NormalizedLitViewDeclaration<T>>();

  // SAFETY: lit states declare `views` (or a `component`) as lit view declarations
  const viewsObject = (state.views || {
    $default: 'component' in state ? { component: state.component } : {},
  }) as Record<string, LitViewDeclaration<T>>;

  for (const [rawName, config] of Object.entries(viewsObject)) {
    const name = rawName || '$default'; // Account for views: { "": { template... } }

    const normalizedConfig: NormalizedLitViewDeclaration<T> =
      isLitViewDeclarationTemplate<T>(config) ? { component: config } : config;

    if (Object.keys(normalizedConfig || {}).length === 0) continue;

    normalizedConfig.$type = 'lit';
    normalizedConfig.$context = state;
    normalizedConfig.$name = name;

    const normalizedTarget = normalizeUIViewTarget(
      normalizedConfig.$context,
      normalizedConfig.$name,
    );

    normalizedConfig.$uiViewName = normalizedTarget.uiViewName;
    normalizedConfig.$uiViewContextAnchor =
      normalizedTarget.uiViewContextAnchor;

    // The declaration outlives every `<ui-view>` that renders it, so a renderer
    // held here makes a `sticky` class survive exits. Other classes are left for
    // `<ui-view>` to bind, which resets them when the view config changes.
    if (
      isRoutedLitElement<T>(normalizedConfig.component) &&
      normalizedConfig.component.sticky
    ) {
      normalizedConfig.component = routedLitElementRenderer<T>(
        normalizedConfig.component,
      );
    }

    views.set(name, (viewsObject[name] = normalizedConfig));
  }

  return Object.fromEntries(views);
}
