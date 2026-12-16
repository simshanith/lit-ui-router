import { describe, it, expect, afterEach } from 'vitest';
import { html, LitElement, nothing } from 'lit';
import type { PropertyValues } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { ResolveContext } from '@uirouter/core';

import '../ui-view.register.js';
import { UiView } from '../ui-view.js';
import type { UIRouterLit } from '../core.js';
import type { LitStateDeclaration, UIViewInjectedProps } from '../interface.js';
import { routedLitElementRenderer } from '../routed-element.js';
import {
  adoptServedElement,
  routedElementOf,
  routedViewTemplate,
} from '../pure.js';
import { createTestRouter, routerGo, waitForUpdate } from './test-utils.js';

/** Waits out `defer-hydration` the way lit's hydrate support does, and records what its first update saw. */
class DeferredCard extends LitElement {
  declare _uiViewProps?: UIViewInjectedProps;

  @property({ type: Boolean, attribute: 'defer-hydration' })
  deferHydration = false;

  propsAtFirstUpdate?: UIViewInjectedProps;

  protected shouldUpdate(): boolean {
    return !this.deferHydration;
  }

  protected firstUpdated(): void {
    this.propsAtFirstUpdate = this._uiViewProps;
  }

  render() {
    return html`<p>${this._uiViewProps?.resolves.detail ?? 'unrouted'}</p>`;
  }
}

@customElement('routed-view-card')
class RoutedViewCard extends DeferredCard {
  static tag = 'routed-view-card';
}

@customElement('routed-view-sticky')
class RoutedViewSticky extends DeferredCard {
  static tag = 'routed-view-sticky';
  static sticky = true;
}

/** Renders into its light DOM, as a class applying `LightDomHydrating` from lit-ui-router-ssr does. */
@customElement('routed-view-light')
class RoutedViewLight extends DeferredCard {
  static tag = 'routed-view-light';

  protected createRenderRoot(): HTMLElement {
    return this;
  }
}

@customElement('routed-view-other')
class RoutedViewOther extends LitElement {
  static tag = 'routed-view-other';
  render() {
    return html`<p class="other">other</p>`;
  }
}

/** Renders ahead of its first update, then drops what it holds, as a served view's adopter does when the hydrate throws. */
@customElement('fell-back-view')
class FellBackView extends UiView {
  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!this.hasUpdated) {
      this.render();
      this.replaceChildren();
    }

    super.willUpdate(changed);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'fell-back-view': FellBackView;
    'routed-view-card': RoutedViewCard;
    'routed-view-sticky': RoutedViewSticky;
    'routed-view-other': RoutedViewOther;
    'routed-view-light': RoutedViewLight;
  }
}

const states: LitStateDeclaration[] = [
  {
    name: 'light',
    url: '/light',
    component: RoutedViewLight,
    resolve: [{ token: 'detail', resolveFn: () => 'light leaf' }],
  },
  {
    name: 'card',
    url: '/card',
    component: RoutedViewCard,
    resolve: [{ token: 'detail', resolveFn: () => 'card leaf' }],
  },
  {
    name: 'sticky',
    url: '/sticky',
    component: RoutedViewSticky,
    resolve: [{ token: 'detail', resolveFn: () => 'sticky leaf' }],
  },
  { name: 'other', url: '/other', component: RoutedViewOther },
  {
    name: 'template',
    url: '/template',
    component: () => html`<p class="template">template</p>`,
  },
];

/** What the server writes for a class view: the element in slot 0's pair, slot 1 empty. */
const servedView = (tag: string, inner = ''): string =>
  '<ui-view><!--lit-part BRUAAAUVAAA=--><!--lit-part-->' +
  `<${tag} defer-hydration>${inner}</${tag}>` +
  '<!--/lit-part--><!--lit-part--><!--/lit-part--><!--/lit-part--></ui-view>';

let router: UIRouterLit;

let container: HTMLElement;

afterEach(() => {
  container?.remove();
  router?.dispose();
});

/**
 * Mounts a served view for `state`, with the router already settled there, as
 * a wake finds it, handing the view the served element through `handOver`.
 */
const wake = async (
  state: string,
  tag: string,
  handOver:
    | ((view: UiView, served: Element) => void)
    | null = adoptServedElement,
  inner = '',
): Promise<{ view: UiView; served: Element }> => {
  router = createTestRouter(states);
  router.start();
  await routerGo(router, state);

  container = document.createElement('div');
  container.innerHTML = servedView(tag, inner);
  const view = container.querySelector('ui-view')!;
  const served = view.querySelector(tag)!;
  view.uiRouter = router;

  handOver?.(view, served);

  document.body.append(container);
  await waitForUpdate(view);

  return { view, served };
};

/** Releases a served element after its view's hydrate, as `lit-ui-router-ssr/client` does. */
const release = async (element: DeferredCard): Promise<void> => {
  element.removeAttribute('defer-hydration');
  await element.updateComplete;
};

describe('routedViewTemplate', () => {
  const settled = async (state: string) => {
    router = createTestRouter(states);
    router.start();
    await routerGo(router, state);

    return new ResolveContext(
      router.globals.successfulTransitions.peekTail().treeChanges('to'),
    );
  };

  it('places a class element in the first of two empty slots', async () => {
    const context = await settled('card');
    const result = routedViewTemplate(RoutedViewCard, router, context);
    const element = routedElementOf(result);

    expect([...result.strings]).toEqual(['', '', '']);
    expect(element).toBeInstanceOf(RoutedViewCard);
    expect(result.values[0]).toBe(element);
    // SAFETY: checked to be a RoutedViewCard above
    expect((element as RoutedViewCard)._uiViewProps?.resolves.detail).toBe(
      'card leaf',
    );
  });

  it('adopts an element of the class, and constructs past anything else', async () => {
    const context = await settled('card');
    const served = new RoutedViewCard();
    const adopted = routedViewTemplate(RoutedViewCard, router, context, served);

    const foreign = routedViewTemplate(
      RoutedViewCard,
      router,
      context,
      new RoutedViewOther(),
    );

    expect(routedElementOf(adopted)).toBe(served);
    expect(routedElementOf(foreign)).toBeInstanceOf(RoutedViewCard);
  });

  it('hands a template component the props alone, and carries no element', async () => {
    const context = await settled('template');
    const calls: unknown[][] = [];

    const component = (...args: [UIViewInjectedProps]) => {
      calls.push(args);

      return html`<p></p>`;
    };

    const result = routedViewTemplate(
      component,
      router,
      context,
      new RoutedViewCard(),
    );

    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveLength(1);
    expect(routedElementOf(result)).toBeUndefined();
  });
});

describe('<ui-view> handed a served class element', () => {
  it('adopts it, with its props before its first update', async () => {
    const { view, served } = await wake('card', 'routed-view-card');
    // SAFETY: the served tag is a RoutedViewCard
    const card = served as RoutedViewCard;

    expect(view.routedElement).toBe(card);
    expect(card.hasUpdated).toBe(false);
    // the release is the client's, after the view's hydrate
    expect(card.hasAttribute('defer-hydration')).toBe(true);

    await release(card);

    expect(card.propsAtFirstUpdate?.resolves.detail).toBe('card leaf');
    expect(card.hasAttribute('routed')).toBe(true);
  });

  it('adopts a sticky class through its declaration-bound renderer', async () => {
    const { view, served } = await wake('sticky', 'routed-view-sticky');
    // SAFETY: the served tag is a RoutedViewSticky
    const card = served as RoutedViewSticky;
    await release(card);

    expect(view.routedElement).toBe(card);
    expect(card.propsAtFirstUpdate?.resolves.detail).toBe('sticky leaf');

    await routerGo(router, 'other');
    await waitForUpdate(view);
    await routerGo(router, 'sticky');
    await waitForUpdate(view);

    expect(view.routedElement).toBe(card);
  });

  it('replaces the adopted element on a later swap', async () => {
    const { view, served } = await wake('card', 'routed-view-card');
    // SAFETY: the served tag is a RoutedViewCard
    await release(served as RoutedViewCard);

    await routerGo(router, 'other');
    await waitForUpdate(view);
    // SAFETY: the incoming element is a RoutedViewOther, a LitElement
    await (view.routedElement as LitElement).updateComplete;
    await waitForUpdate(view);

    expect(view.routedElement).toBeInstanceOf(RoutedViewOther);
    expect(served.isConnected).toBe(false);
  });

  it('adopts a light-DOM class without reaching into its render root', async () => {
    const { view, served } = await wake(
      'light',
      'routed-view-light',
      adoptServedElement,
      '<p class="served">light leaf</p>',
    );

    // SAFETY: the served tag is a RoutedViewLight
    const light = served as RoutedViewLight;
    const leaf = light.querySelector('.served');

    expect(view.routedElement).toBe(light);
    expect(light.shadowRoot).toBeNull();
    expect(light.hasUpdated).toBe(false);
    // the served nodes are the element's to hydrate; the view leaves them in place
    expect(light.firstElementChild).toBe(leaf);

    await release(light);

    expect(light.propsAtFirstUpdate?.resolves.detail).toBe('light leaf');
    expect(light.hasAttribute('routed')).toBe(true);
  });

  it('refuses an element of another class', async () => {
    const { view, served } = await wake('card', 'routed-view-other');

    expect(view.routedElement).toBeInstanceOf(RoutedViewCard);
    expect(view.routedElement).not.toBe(served);
  });

  it('constructs past an element the adopter dropped', async () => {
    const { view, served } = await wake('card', 'routed-view-card', (v, s) => {
      adoptServedElement(v, s);
      s.remove();
    });

    expect(view.routedElement).toBeInstanceOf(RoutedViewCard);
    expect(view.routedElement).not.toBe(served);
  });

  it.each([
    ['card', 'routed-view-card'],
    ['sticky', 'routed-view-sticky'],
  ] as const)(
    'releases the %s element a render placed before its adopter dropped it',
    async (state, tag) => {
      router = createTestRouter(states);
      router.start();
      await routerGo(router, state);

      container = document.createElement('div');
      container.innerHTML = servedView(tag).replaceAll(
        'ui-view',
        'fell-back-view',
      );
      const view = container.querySelector('fell-back-view')!;
      const served = view.querySelector(tag)!;
      view.uiRouter = router;
      adoptServedElement(view, served);
      document.body.append(container);
      await waitForUpdate(view);

      const fresh = view.routedElement;

      expect(fresh).toBeInstanceOf(DeferredCard);
      expect(fresh).not.toBe(served);
      expect(fresh?.parentElement).toBe(view);
      expect(view.children).toHaveLength(1);

      await routerGo(router, 'other');
      await waitForUpdate(view);
      await routerGo(router, state);
      await waitForUpdate(view);

      expect(view.routedElement === fresh).toBe(state === 'sticky');
      expect(view.routedElement).not.toBe(served);
    },
  );

  it('adopts nothing when no element is handed over', async () => {
    const { view, served } = await wake('card', 'routed-view-card', null);

    expect(view.routedElement).toBeInstanceOf(RoutedViewCard);
    expect(view.routedElement).not.toBe(served);
  });
});

// Another copy of lit-ui-router shares only the `Symbol.for` keys, never this copy's constants.
const foreignRoutedClass: unique symbol = Symbol.for(
  'lit-ui-router#routed-class',
);

const foreignServedElement: unique symbol = Symbol.for(
  'lit-ui-router#served-element',
);

const foreignReleaseElement: unique symbol = Symbol.for(
  'lit-ui-router#release-element',
);

/** A bound renderer as another copy reads it, through the shared release key. */
interface ForeignRelease {
  readonly [foreignReleaseElement]: (element: Element) => void;
}

describe('brands read across copies of lit-ui-router', () => {
  it('stamps a bound renderer with its class', () => {
    const renderer = routedLitElementRenderer(RoutedViewCard);

    expect(foreignRoutedClass in renderer && renderer[foreignRoutedClass]).toBe(
      RoutedViewCard,
    );
  });

  it('adopts through a renderer another copy bound', async () => {
    router = createTestRouter(states);
    router.start();
    await routerGo(router, 'card');

    const context = new ResolveContext(
      router.globals.successfulTransitions.peekTail().treeChanges('to'),
    );

    const served = new RoutedViewCard();
    let element: RoutedViewCard | undefined;

    const foreign = Object.assign(
      (props: UIViewInjectedProps, adopted?: Element) => {
        element ??=
          adopted instanceof RoutedViewCard ? adopted : new RoutedViewCard();
        element._uiViewProps = props;

        return html`${element}${nothing}`;
      },
      { [foreignRoutedClass]: RoutedViewCard },
    );

    const result = routedViewTemplate(foreign, router, context, served);

    expect(routedElementOf(result)).toBe(served);
    expect(served._uiViewProps?.resolves.detail).toBe('card leaf');
  });

  it('lets another copy release the element a bound renderer holds', async () => {
    router = createTestRouter(states);
    router.start();
    await routerGo(router, 'card');

    const context = new ResolveContext(
      router.globals.successfulTransitions.peekTail().treeChanges('to'),
    );

    const renderer = routedLitElementRenderer(RoutedViewCard);
    const served = new RoutedViewCard();
    const render = () => routedViewTemplate(renderer, router, context, served);
    expect(routedElementOf(render())).toBe(served);

    // SAFETY: a bound renderer carries its release under the shared key
    const { [foreignReleaseElement]: release } = renderer as typeof renderer &
      ForeignRelease;

    expect(release).toBeTypeOf('function');
    release(new RoutedViewCard());
    expect(routedElementOf(render())).toBe(served);

    release(served);

    const fresh = routedElementOf(
      routedViewTemplate(renderer, router, context),
    );

    expect(fresh).toBeInstanceOf(RoutedViewCard);
    expect(fresh).not.toBe(served);
  });

  it('adopts an element another copy handed over, and clears it', async () => {
    const { view, served } = await wake('card', 'routed-view-card', (v, s) => {
      Object.assign(v, { [foreignServedElement]: s });
    });

    expect(view.routedElement).toBe(served);
    expect(foreignServedElement in view).toBe(false);
  });
});
