import { afterEach, describe, expect, it, vi } from 'vitest';
import { html, LitElement, render, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import {
  memoryLocationPlugin as coreMemoryLocationPlugin,
  PathNode,
  ResolveContext,
  servicesPlugin,
  UIRouter as CoreUIRouter,
} from '@uirouter/core';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { litViewsBuilder, UIRouterLit as CoreUIRouterLit } from '../core.js';
import type { UIRouterLit as AnyUIRouterLit } from '../core.js';
import { defineElement } from '../define-element.js';
import type { UIViewInjectedProps } from '../interface.js';
import { UIRouterLit } from '../runtime-core.js';
import {
  isRoutedClassRenderer,
  isRoutedLitElement,
  LitViewConfig,
  routedElementOf,
  routedViewTemplateFor,
  UiView,
  type ViewComponent,
} from '../view.js';
import { waitForUpdate } from './test-utils.js';

defineElement('ui-view', UiView);

const seen: UIViewInjectedProps[] = [];

const template = (props: UIViewInjectedProps): TemplateResult => {
  seen.push(props);

  return html`<p>${Object.keys(props.resolves).sort().join()}</p>`;
};

@customElement('view-render-card')
class Card extends LitElement {
  uiViewProps?: UIViewInjectedProps;

  render() {
    return html`<p>card</p>`;
  }
}

@customElement('view-render-sticky')
class Sticky extends Card {
  static sticky = true;
}

const resolve = { user: () => 'ada' };

const coreRouter = (): AnyUIRouterLit => {
  const router = new CoreUIRouterLit();
  router.plugin(coreMemoryLocationPlugin);

  return router;
};

const handWiredRouter = (): AnyUIRouterLit => {
  const router = new CoreUIRouter();
  router.plugin(servicesPlugin);
  router.plugin(coreMemoryLocationPlugin);
  router.viewService._pluginapi._viewConfigFactory(
    'lit',
    // SAFETY: core's path and declaration are what the config holds
    (path, decl) => new LitViewConfig(path as never, decl as never) as never,
  );
  // oxlint-disable-next-line typescript/no-deprecated -- the hand-wiring hand-wired-core.spec.ts covers
  router.stateRegistry.decorator('views', litViewsBuilder);

  // SAFETY: <ui-view> drives a core router structurally; UIRouterLit only adds start()
  return router as AnyUIRouterLit;
};

const runtimeRouter = (): AnyUIRouterLit => {
  const router = new UIRouterLit();
  router.plugin(memoryLocationPlugin);
  router.plugin(urlRulesPlugin);

  // SAFETY: <ui-view> drives either router structurally
  return router as never;
};

const runtimeRouterWithResolves = (): AnyUIRouterLit => {
  const router = runtimeRouter();
  // SAFETY: a runtime router, typed above as core's
  router.plugin(resolvesPlugin as never);

  return router;
};

const ALL = ['$state$', '$stateParams', '$transition$', 'user'];

const ROUTERS = [
  ['a core router', coreRouter, ALL],
  ['a hand-wired core router', handWiredRouter, ALL],
  ['a runtime router with resolvesPlugin', runtimeRouterWithResolves, ALL],
  ['a runtime router without it', runtimeRouter, ['$transition$']],
] as const;

let cleanup: (() => void)[] = [];

afterEach(() => {
  for (const each of cleanup) each();

  cleanup = [];
  seen.length = 0;
});

/** Routes a live `<ui-view>` to a state, and returns it with the config and component it drew. */
const route = async (
  make: () => AnyUIRouterLit,
  component: ViewComponent,
  resolves: boolean,
) => {
  const router = make();

  // SAFETY: the component takes the props either router's views get
  const state = { name: 'home', component: component as never };

  router.stateRegistry.register(resolves ? { ...state, resolve } : state);

  const view = new UiView();
  view.uiRouter = router;
  document.body.append(view);
  cleanup.push(() => {
    view.remove();
    router.dispose();
  });

  await router.stateService.go('home');
  await waitForUpdate(view);

  const transition = router.globals.successfulTransitions.peekTail();
  const [config] = transition.views('entering');

  if (!(config instanceof LitViewConfig)) throw new Error('not a lit view');

  return {
    router,
    view,
    transition,
    path: config.path,
    component: config.viewDecl.component!,
  };
};

describe.each(ROUTERS)('routedViewTemplateFor on %s', (_label, make, keys) => {
  const resolves = keys.length > 1;

  it('hands a template the props <ui-view> hands it, and renders the same', async () => {
    const { router, view, transition, path, component } = await route(
      make,
      template,
      resolves,
    );

    const fromView = seen.at(-1)!;
    const drawn = routedViewTemplateFor(component, router, path);
    const own = seen.at(-1)!;

    expect(own).not.toBe(fromView);
    expect(Object.keys(own.resolves).sort()).toEqual(keys);
    expect(own.resolves.$transition$).toBe(transition);
    expect(own.resolves.user).toBe(resolves ? 'ada' : undefined);
    expect(own.transition).toBe(transition);
    expect(own.router).toBe(router);

    // The same objects, not equal copies.
    expect(Object.keys(fromView)).toEqual(Object.keys(own));
    expect(own.transition).toBe(fromView.transition);
    expect(own.router).toBe(fromView.router);
    expect(Object.keys(own.resolves)).toEqual(Object.keys(fromView.resolves));

    for (const [key, value] of Object.entries(own.resolves)) {
      expect(value, key).toBe(fromView.resolves[key]);
    }

    const container = document.createElement('div');
    render(drawn, container);

    // `<ui-view>` marks what it placed with `routed`, so compare inside it.
    expect(container.querySelector('p')?.textContent).toBe(keys.join());
    expect(container.querySelector('p')?.innerHTML).toBe(
      view.querySelector('p')?.innerHTML,
    );
    expect(routedElementOf(drawn)).toBeUndefined();
  });

  it('gives a class the props <ui-view> gives it, on an element of its own', async () => {
    const { router, view, path, component } = await route(make, Card, resolves);

    expect(isRoutedLitElement(component)).toBe(true);
    expect(isRoutedClassRenderer(component)).toBe(false);

    const drawn = routedViewTemplateFor(component, router, path);
    // SAFETY: the state routes a Card

    const [own, inView] = [routedElementOf(drawn), view.routedElement] as [
      Card,
      Card,
    ];

    expect(own).toBeInstanceOf(Card);
    expect(own).not.toBe(inView);
    expect(drawn.values[0]).toBe(own);
    expect(Object.keys(own.uiViewProps!.resolves).sort()).toEqual(keys);
    expect(own.uiViewProps).toEqual(inView.uiViewProps);
  });

  it('adopts a served element of the class', async () => {
    const { router, path, component } = await route(make, Card, resolves);
    const served = new Card();

    expect(
      routedElementOf(routedViewTemplateFor(component, router, path, served)),
    ).toBe(served);
  });

  it("renders a sticky declaration's one element", async () => {
    const { router, view, path, component } = await route(
      make,
      Sticky,
      resolves,
    );

    expect(isRoutedClassRenderer(component)).toBe(true);
    expect(
      routedElementOf(routedViewTemplateFor(component, router, path)),
    ).toBe(view.routedElement);
  });
});

it("builds a core router's resolve context with the router's own builder", async () => {
  const { router, path } = await route(coreRouter, template, true);

  const context = new ResolveContext([
    new PathNode(router.stateRegistry.root()),
  ]);

  const build = vi.fn(() => context);
  Object.defineProperty(router, '_resolveContext', { value: build });

  routedViewTemplateFor(template, router, path);

  expect(build).toHaveBeenCalledExactlyOnceWith(path);
  expect(seen.at(-1)?.resolves).not.toHaveProperty('user');
});
