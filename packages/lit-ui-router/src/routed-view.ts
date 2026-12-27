import type { TemplateResult } from 'lit';
import type {
  PathNode,
  ResolveContext,
  Transition,
  UIRouter,
} from '@uirouter/core';

import type {
  RoutedLitComponent,
  UIViewInjectedProps,
  UIViewResolves,
} from './interface.js';
import { isString } from './predicates.js';
import {
  isRoutedLitElement,
  renderRoutedView,
  routedLitElementRenderer,
} from './routed-element.js';
import { resolveContextOf } from './router-hooks.js';

/**
 * The props `<ui-view>` hands a routed component: the router, the transition,
 * and every resolve that has resolved or is `NOWAIT`.
 */
const routedViewProps = (
  router: UIRouter,
  context: ResolveContext,
): UIViewInjectedProps => {
  const injector = context.injector();

  // Core nulls the transition tokens on an evicted transition's path; a view holding one was retained through the latest success, which is its transition.
  const transition =
    injector.get<Transition | null>('$transition$') ??
    router.globals.successfulTransitions.peekTail();

  // The injector hands a NOWAIT token's promise, which renders before it settles.
  const resolves = context
    .getTokens()
    .reduce<UIViewResolves>((pairs, token) => {
      if (!isString(token)) {
        return pairs;
      }

      const resolvable = context.getResolvable(token);

      if (
        resolvable.resolved ||
        context.getPolicy(resolvable).async === 'NOWAIT'
      ) {
        pairs[token] =
          token === '$transition$' ? transition : injector.get<unknown>(token);
      }

      return pairs;
    }, {});

  return { router, resolves, transition };
};

/** Path node shape exposed by `ui-router-runtime/views` without `ResolveContext`. */
export interface RuntimePathNode extends PathNode {
  /** @internal The transition that created the node; `ui-router-runtime/views` sets it. */
  _transition?: Transition | null;
}

/**
 * The transition that created the view config's path when running on
 * `ui-router-runtime/views` (which attaches `_transition` to each `PathNode`).
 *
 * @internal
 */
export const runtimeCreationTransition = (
  path: readonly RuntimePathNode[],
): Transition | null | undefined => path.at(-1)?._transition;

const runtimeViewProps = (
  router: UIRouter,
  path: readonly RuntimePathNode[],
): UIViewInjectedProps => {
  const transition =
    path.at(-1)?._transition ?? router.globals.successfulTransitions.peekTail();

  return {
    router,
    resolves: { $transition$: transition },
    transition,
  };
};

/** Renders `component` with `props`, binding a bare class to a renderer of its own. */
const renderRouted = (
  component: RoutedLitComponent,
  props: UIViewInjectedProps,
  adopted?: Element,
): TemplateResult =>
  renderRoutedView(
    isRoutedLitElement(component)
      ? routedLitElementRenderer(component)
      : component,
    props,
    adopted,
  );

/**
 * The template a routed view renders for its single entry, from the props
 * `<ui-view>` injects, built from `context`.
 *
 * A template component is called with the props. A class component renders
 * its element in the first of `<ui-view>`'s two element slots,
 * `` html`${element}${nothing}` ``, and `routedElementOf` reads the
 * element back from the result. Pass a class itself for a one-off render, or
 * the renderer `<ui-view>` or a `sticky` declaration bound it to, so the
 * element outlives the call. `adopted` is the element a server rendered for
 * the view: a bound class takes it, on its first call, instead of
 * constructing one.
 *
 * `<ui-view>` renders through it, and `lit-ui-router-ssr` serves through it, so
 * the served markup and the client's first render come from one place.
 *
 * Plumbing shared with `lit-ui-router-ssr`, not a supported import: its
 * signature and output follow the served `<ui-view>` markup, which is internal
 * to the two packages.
 *
 * @param component - the view's component, or the renderer bound to its class
 * @param router - the router handed to the component
 * @param context - the resolve context over the view config's path
 * @param adopted - the element a server rendered for the view, if any
 * @returns the component's template
 *
 * @internal
 */
export const routedViewTemplate = (
  component: RoutedLitComponent,
  router: UIRouter,
  context: ResolveContext,
  adopted?: Element,
): TemplateResult =>
  renderRouted(component, routedViewProps(router, context), adopted);

/**
 * What a routed view renders from its path and `context`, the resolve context
 * over it: `resolves` read from the context, or `$transition$` alone where
 * there is none.
 *
 * @internal
 */
export const routedViewTemplateWith = (
  component: RoutedLitComponent,
  router: UIRouter,
  path: readonly RuntimePathNode[],
  context: ResolveContext | undefined,
  adopted?: Element,
): TemplateResult =>
  context
    ? routedViewTemplate(component, router, context, adopted)
    : renderRouted(component, runtimeViewProps(router, path), adopted);

/**
 * The template a routed view renders from its view config's `path`, on either
 * router: the resolve context is the router's own, as `<ui-view>` finds it.
 *
 * @internal
 */
export const routedViewTemplateFor = (
  component: RoutedLitComponent,
  router: UIRouter,
  path: RuntimePathNode[],
  adopted?: Element,
): TemplateResult =>
  routedViewTemplateWith(
    component,
    router,
    path,
    resolveContextOf(path, router),
    adopted,
  );
