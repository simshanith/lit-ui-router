import type { ViewConfig as CoreViewConfig } from '@uirouter/core';
import type { ViewConfig as RuntimeViewConfig } from 'ui-router-runtime/views';
import type * as Pure from '../pure.js';
import type * as RuntimePure from '../runtime-pure.js';
import type * as View from '../view.js';

// Type-level pin of lit-ui-router/view: either router's values pass, and the guards narrow. The compile is the assertion.

type Identical<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- comparing two deferred conditionals is how TypeScript tests type identity
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;

declare function accepts<T>(value: T): T;

accepts<Identical<typeof View.UiView, typeof Pure.UiView>>(true);

accepts<
  Identical<typeof View.UIRouterLitElement, typeof Pure.UIRouterLitElement>
>(true);

declare const coreRouter: Pure.UIRouterLit;

declare const runtimeRouter: RuntimePure.UIRouterLit;

accepts<View.ViewRouter[]>([coreRouter, runtimeRouter]);

declare const coreComponent: Pure.RoutedLitComponent;

declare const runtimeComponent: RuntimePure.RoutedLitComponent;

accepts<View.ViewComponent[]>([coreComponent, runtimeComponent]);

declare const isRoutedClassRenderer: typeof View.isRoutedClassRenderer;

declare const isRoutedLitElement: typeof View.isRoutedLitElement;

declare const component: View.ViewComponent;

if (isRoutedClassRenderer(component)) {
  accepts<View.ViewTemplate>(component);
} else {
  // The brand keeps a template function here; without it the guard would claim every function.
  accepts<Identical<typeof component, View.ViewComponent>>(true);
}

if (isRoutedLitElement(component)) {
  accepts<Identical<typeof component, View.ViewClass>>(true);
} else {
  accepts<Identical<typeof component, View.ViewTemplate>>(true);
}

type ViewDecl = View.LitViewConfig['viewDecl'];

accepts<Identical<ViewDecl['component'], View.ViewComponent | undefined>>(true);

declare const LitViewConfig: typeof View.LitViewConfig;

declare const coreConfig: CoreViewConfig;

declare const runtimeConfig: RuntimeViewConfig;

// The narrowed config is the router's own type and the entry's, so its component needs no cast.
if (coreConfig instanceof LitViewConfig) {
  accepts<View.ViewComponent | undefined>(coreConfig.viewDecl.component);
  accepts<CoreViewConfig['path']>(coreConfig.path);
} else {
  accepts<Identical<typeof coreConfig, CoreViewConfig>>(true);
}

if (runtimeConfig instanceof LitViewConfig) {
  accepts<View.ViewComponent | undefined>(runtimeConfig.viewDecl.component);
} else {
  accepts<Identical<typeof runtimeConfig, RuntimeViewConfig>>(true);
}

declare const template: View.ViewTemplate;

declare const ViewElement: View.ViewClass;

// @ts-expect-error -- an opaque handle: this type can't be called
template({});

// @ts-expect-error -- an opaque handle: this type can't be constructed
new ViewElement({});

// @ts-expect-error -- a view render reads the router's globals
accepts<View.ViewRouter>({});
