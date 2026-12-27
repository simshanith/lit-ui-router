import type { TemplateResult } from 'lit';
import type { ViewConfig } from '@uirouter/core';
import {
  UIRouterLit,
  UiView as PureUiView,
  UIRouterLitElement as PureUIRouterLitElement,
  type LitViewConfig as EntryViewConfig,
  type RoutedLitComponent,
} from 'lit-ui-router/pure';
import {
  adoptServedElement,
  isRoutedClassRenderer,
  isRoutedLitElement,
  LitViewConfig,
  routedElementOf,
  routedViewTemplateFor,
  UIRouterLitElement,
  UiView,
  type LitViewConfigConstructor,
  type ViewClass,
  type ViewComponent,
  type ViewRouter,
  type ViewTemplate,
} from 'lit-ui-router/view';

export const same: typeof PureUiView = UiView;

export const sameRouterElement: typeof PureUIRouterLitElement =
  UIRouterLitElement;

export const router: UIRouterLit = new UIRouterLit();

export class ServedView extends UiView {
  protected override captureContentInPlace(): void {
    super.captureContentInPlace();
  }
}

export const view: ServedView = new ServedView();

view.uiRouter = router;

// Both ways: an `any` or the other entry's router would fail one.
export const viewRouter: UIRouterLit = view.uiRouter;

export const routerEl: UIRouterLitElement = new UIRouterLitElement();

routerEl.uiRouter = router;

export const found: UIRouterLit | undefined =
  // oxlint-disable-next-line typescript/no-deprecated -- its return type follows the program's router too
  UIRouterLitElement.seekRouter(view);

const neutral: ViewRouter = router;

export const draw = (
  config: ViewConfig,
  component: RoutedLitComponent,
  served?: Element,
): Element | undefined => {
  if (!(config instanceof LitViewConfig)) return undefined;

  const drawn: TemplateResult = routedViewTemplateFor(
    config.viewDecl.component ?? component,
    router,
    config.path,
    served,
  );

  return routedElementOf(drawn);
};

// A holder keeps the type `instanceof` narrows to, with its component and the router's own path.
export const held: (ViewConfig & LitViewConfig)[] = [];

export const hold = (config: ViewConfig): void => {
  if (config instanceof LitViewConfig) held.push(config);
};

declare const unnarrowed: ViewConfig;

declare const entryConfig: EntryViewConfig;

// @ts-expect-error TS2322: only `instanceof` reaches the entry's type
export const fromRouter: LitViewConfig = unnarrowed;

// @ts-expect-error TS2322: nor is the router entry's own LitViewConfig type assignable
export const fromEntry: LitViewConfig = entryConfig;

// Unannotated, so declaration emit has to name what the guards narrow to.
export const narrowed = (component: ViewComponent) => ({
  bound: isRoutedClassRenderer(component) ? component : undefined,
  element: isRoutedLitElement(component) ? component : undefined,
});

export const narrowedConfig = (config: ViewConfig) =>
  config instanceof LitViewConfig ? config.viewDecl.component : undefined;

export const drawAny = (
  component: ViewComponent,
  path: object[],
): TemplateResult => routedViewTemplateFor(component, neutral, path);

export const kindOf = (component: ViewComponent): ViewClass | ViewTemplate => {
  if (isRoutedLitElement(component)) {
    const routed: ViewClass = component;

    return routed;
  }

  // The guard leaves a plain template function a template.
  const template: ViewTemplate = component;

  return isRoutedClassRenderer(component) ? component : template;
};

export const configType: LitViewConfigConstructor = LitViewConfig;

adoptServedElement(view, routerEl);
