import { LitElementRenderer } from '@lit-labs/ssr/lib/lit-element-renderer.js';
import { html, LitElement, nothing } from 'lit';
import type { TemplateResult } from 'lit';
import { requestContext } from 'lit-ui-router/context';
import { UIRouterLit, uiSref } from 'lit-ui-router/pure';
import type { LitStateDeclaration, UiView } from 'lit-ui-router/pure';
import { installServerLocation } from 'ui-router-server/location';
import { settle } from 'ui-router-server/ssr';
import { afterEach, describe, expect, it, vi } from 'vitest';

// ORDER IS THE POINT: `vitest.setup.coexist.ts` installs lit's own hydrate support before `lit`, which a shadow-DOM shell needs to hydrate its declarative shadow root.
import '../register.js';
import './tags.js';

import { adoptUiViewContext } from '../adopt-context.js';
import { readHydrationSignature, uiViewSlot } from '../client.js';
import type { AdoptOutcome } from '../client.js';
import { renderPage } from '../render.js';
import { countRetained } from '../testing.js';
import { UiViewRenderer } from '../ui-view-renderer.js';
import { uiView } from './fixture.js';
import { bootAt, drain, draw, hydrateInto, serve } from './round-trip.js';

/** The application shell: the routed `<ui-view>` sits in its shadow root, as hellosolarsystem lays it out. */
class AppRoot extends LitElement {
  override render(): TemplateResult {
    return html`<header>planets</header>
      ${uiView()}`;
  }
}

customElements.define('app-root', AppRoot);

let openGate = (): void => {};

/** The same shell, holding its first update, and so the hydrate of its shadow root, until the spec opens the gate. */
class LateRoot extends AppRoot {
  static gate: Promise<void> = Promise.resolve();

  protected override async scheduleUpdate(): Promise<void> {
    await LateRoot.gate;
    await super.scheduleUpdate();
  }
}

customElements.define('late-root', LateRoot);

/** `LitElementRenderer`, narrowed to the shell, so `<ui-view>` stays with its own renderer. */
class ShellRenderer extends LitElementRenderer {
  static override matchesClass(ctor: typeof HTMLElement): boolean {
    return ctor === AppRoot || ctor === LateRoot;
  }
}

const appRoot = (router: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${router}><app-root></app-root></ui-router>`;

const lateRoot = (router: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${router}><late-root></late-root></ui-router>`;

/** An app's own served element, which asks the adopter for itself as it connects, as a `<ui-view>` does on its wake. */
class OwnPanel extends HTMLElement {
  readonly renderOptions = {};

  render(): typeof nothing {
    return nothing;
  }

  connectedCallback(): void {
    requestContext(this, adoptUiViewContext)?.(this);
  }
}

customElements.define('own-panel', OwnPanel);

/** Holds the late shell's hydrate until the spec opens the gate. */
const closeGate = (): void => {
  LateRoot.gate = new Promise((resolve) => {
    openGate = resolve;
  });
};

/** The late shell's view, which waits in its declarative shadow root. */
const lateView = (container: HTMLElement): UiView | null | undefined =>
  container.querySelector('late-root')?.shadowRoot?.querySelector('ui-view');

/** Every `<ui-view>` in the shell's open shadow root, nested ones included. */
const shadowViews = (container: HTMLElement): UiView[] => [
  ...(container
    .querySelector('app-root')
    ?.shadowRoot?.querySelectorAll<UiView>('ui-view') ?? []),
];

type Report = [view: Element, outcome: AdoptOutcome];

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('a <ui-view> inside the shell’s declarative shadow root', () => {
  it('signs the views the document drew, nested ones included', async () => {
    const { container } = serve(
      await draw(appRoot, [UiViewRenderer, ShellRenderer], '/shell/detail'),
    );

    expect(readHydrationSignature(container)).toMatchObject({
      views: ['$default', '$default.$default'],
    });
  });

  it('reaches onAdopt, and bootstrap resolves once it has updated', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { container, stamp } = serve(
      await draw(appRoot, [UiViewRenderer, ShellRenderer], '/shell/detail'),
    );

    const received: Report[] = [];

    const result = await bootAt(container, appRoot, '/shell/detail', {
      onAdopt: (view, outcome) => received.push([view, outcome]),
    });

    const [outer, nested] = shadowViews(container);
    expect(received).toEqual([
      [outer, 'adopted'],
      [nested, 'adopted'],
    ]);
    expect(result.outcome).toBe('adopted');
    expect(Object.fromEntries(result.views)).toEqual({
      $default: { outcome: 'adopted', view: outer },
      '$default.$default': { outcome: 'adopted', view: nested },
    });

    for (const view of [outer, nested]) {
      expect(view?.hasUpdated).toBe(true);
      expect(view?.isUpdatePending).toBe(false);
    }

    expect(countRetained(stamp)).toMatchObject({ removed: 0 });
    expect(requestContext(container, adoptUiViewContext)).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps the adopter for views whose host hydrates after bootstrap resolves', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { container } = serve(
      await draw(lateRoot, [UiViewRenderer, ShellRenderer], '/shell/detail'),
    );

    closeGate();
    const received: AdoptOutcome[] = [];

    const result = await bootAt(container, lateRoot, '/shell/detail', {
      onAdopt: (_view, outcome) => received.push(outcome),
    });

    expect(Object.fromEntries(result.views)).toEqual({
      $default: { outcome: 'pending' },
      '$default.$default': { outcome: 'pending' },
    });
    expect(received).toEqual([]);
    expect(requestContext(container, adoptUiViewContext)).toBeDefined();

    openGate();
    await drain(container);

    expect(received).toEqual(['adopted', 'adopted']);
    expect(
      container.querySelector('late-root')?.shadowRoot?.textContent,
    ).toContain('leaf');
    expect(requestContext(container, adoptUiViewContext)).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it('reports an element of the app’s own that asks the adopter to onAdopt, and leaves it out of views', async () => {
    const { container } = serve(
      await draw(lateRoot, [UiViewRenderer, ShellRenderer], '/shell/detail'),
    );

    closeGate();
    const received: Report[] = [];

    const result = await bootAt(container, lateRoot, '/shell/detail', {
      onAdopt: (view, outcome) => received.push([view, outcome]),
    });

    const panel = new OwnPanel();
    container.append(panel);

    expect(received).toEqual([[panel, 'none']]);

    openGate();
    await drain(container);

    expect(received.map(([, outcome]) => outcome)).toEqual([
      'none',
      'adopted',
      'adopted',
    ]);
    expect([...result.views.keys()]).toEqual(['$default', '$default.$default']);
    expect(requestContext(container, adoptUiViewContext)).toBeUndefined();
  });

  it('warns once its views have all reported, when none of them adopted', async () => {
    const { container } = serve(
      await draw(lateRoot, [UiViewRenderer, ShellRenderer], '/badge'),
    );

    // Spied after the draw: the render's own development warnings are not this spec's.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Everything between the served pair dropped, as a re-render that wrote an empty view leaves it.
    const view = lateView(container)!;

    const pair = [...view.childNodes].filter(
      (node) => node.nodeType === Node.COMMENT_NODE,
    );

    view.replaceChildren(pair[0], pair.at(-1)!);

    closeGate();

    const result = await bootAt(container, lateRoot, '/badge');

    expect(Object.fromEntries(result.views)).toEqual({
      $default: { outcome: 'pending' },
    });
    expect(warn).not.toHaveBeenCalled();

    openGate();
    await drain(container);

    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]?.[0])).toContain(
      'none of the views it was drawn with adopted',
    );
    expect(warn.mock.calls[0]?.[1]).toEqual({ $default: 'none' });
  });

  it('adopts on its own when its host hydrates after hydrateRoot is released', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { container, stamp } = serve(
      await draw(lateRoot, [UiViewRenderer, ShellRenderer], '/shell/detail'),
    );

    closeGate();
    const { release } = await hydrateInto(container, lateRoot, '/shell/detail');
    release();

    openGate();
    await drain(container);

    expect(lateView(container)?.hasUpdated).toBe(true);
    expect(
      container.querySelector('late-root')?.shadowRoot?.textContent,
    ).toContain('leaf');
    expect(countRetained(stamp)).toMatchObject({ removed: 0 });
    expect(warn).not.toHaveBeenCalled();
  });
});

/** Where a card's fallback stands around its slot; `slotless` cards have none. */
type Placement = 'after' | 'before' | 'both' | 'whitespace' | 'slotless';

/** A routed card holding a nested `<ui-view>` in its own shadow root, with a bound link and a reactive part as fallback. */
abstract class FallbackCard extends LitElement {
  static override properties = { hint: { state: true } };

  abstract readonly placement: Placement;
  hint = 'initial';

  override render(): TemplateResult {
    const hint = html`<span class="hint">${this.hint}</span>`;
    const link = html`<a class="link" ${uiSref('.child')}>child</a>`;

    switch (this.placement) {
      case 'after':
        return html`<ui-view>${uiViewSlot()}${hint}${link}</ui-view>`;
      case 'before':
        return html`<ui-view>${hint}${link}${uiViewSlot()}</ui-view>`;
      case 'both':
        return html`<ui-view>${hint}${uiViewSlot()}${link}</ui-view>`;
      case 'whitespace':
        return html`<ui-view> ${uiViewSlot()} </ui-view>`;
      default:
        return html`<ui-view>${hint}${link}</ui-view>`;
    }
  }
}

const placements = [
  'after',
  'before',
  'both',
  'whitespace',
  'slotless',
] as const satisfies readonly Placement[];

/** A routed class child that logs each connect and disconnect. */
class LeafCard extends LitElement {
  static log: string[] = [];

  override connectedCallback(): void {
    super.connectedCallback();
    LeafCard.log.push('connect');
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    LeafCard.log.push('disconnect');
  }

  override render(): TemplateResult {
    return html`<p class="leaf">${'leaf'}</p>`;
  }
}

customElements.define('leaf-card', LeafCard);

const cards = placements.map((placement) => {
  class PlacedCard extends FallbackCard {
    readonly placement = placement;
  }

  customElements.define(`${placement}-card`, PlacedCard);

  return { placement, component: PlacedCard };
});

const makeCardRouter = (): UIRouterLit => {
  const router = installServerLocation(new UIRouterLit(), {
    urlConfig: { strict: false },
  });

  const states: LitStateDeclaration[] = cards.flatMap(
    ({ placement, component }) => [
      { name: placement, url: `/${placement}`, component },
      { name: `${placement}.child`, url: '/child', component: LeafCard },
    ],
  );

  for (const state of states) router.stateRegistry.register(state);

  return router;
};

const cardPage = (router: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${router}>${uiView()}</ui-router>`;

const drawCard = async (path: string): Promise<string> => {
  const router = makeCardRouter();
  await settle(router, path);

  return renderPage(cardPage(router), router, new EventTarget(), [
    UiViewRenderer,
  ]);
};

/** The routed card, and everything its shadow root holds. */
const cardIn = (container: HTMLElement, placement: Placement) => {
  const card = container.querySelector<FallbackCard>(`${placement}-card`)!;

  return { card, root: card.shadowRoot! };
};

describe('a nested <ui-view> in a routed class’s shadow root', () => {
  it.each(['after', 'before', 'both', 'whitespace'] as const)(
    'adopts a class child once, without moving it, with content %s the slot',
    async (placement) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = serve(await drawCard(`/${placement}/child`));

      const served = [
        ...cardIn(container, placement).root.querySelectorAll('leaf-card'),
      ];

      expect(served).toHaveLength(1);
      LeafCard.log = [];

      const { router, views } = await bootAt(
        container,
        cardPage,
        `/${placement}/child`,
        {},
        makeCardRouter(),
      );

      await drain(container);
      const { root } = cardIn(container, placement);

      expect(warn).not.toHaveBeenCalled();
      expect(views.get('$default.$default')?.outcome).toBe('adopted');
      expect(root.querySelectorAll('leaf-card')).toHaveLength(1);
      expect(root.querySelectorAll('leaf-card')[0]).toBe(served[0]);
      expect(LeafCard.log).toEqual([]);

      await router.stateService.go(placement);
      await drain(container);
      expect(root.querySelectorAll('leaf-card')).toHaveLength(0);
      expect(LeafCard.log).toEqual(['disconnect']);
    },
  );

  it('keeps the bindings of a slotless view live when the document was drawn at the parent', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container, stamp } = serve(await drawCard('/slotless'));

    const { router, views } = await bootAt(
      container,
      cardPage,
      '/slotless',
      {},
      makeCardRouter(),
    );

    await drain(container);
    const { card, root } = cardIn(container, 'slotless');

    expect(warn).not.toHaveBeenCalled();
    expect(views.get('$default.$default')?.outcome).toBe('none');
    expect(countRetained(stamp)).toMatchObject({ added: 1, removed: 0 });
    expect(root.querySelector('.link')?.getAttribute('href')).toBe(
      '/slotless/child',
    );

    card.hint = 'updated';
    await card.updateComplete;
    expect(root.querySelector('.hint')?.textContent).toBe('updated');

    await router.stateService.go('slotless.child');
    await drain(container);
    expect(root.querySelectorAll('leaf-card')).toHaveLength(1);
    expect(root.querySelector('.hint')).toBeNull();

    card.hint = 'parked';
    await card.updateComplete;
    await router.stateService.go('slotless');
    await drain(container);
    expect(root.querySelector('leaf-card')).toBeNull();
    expect(root.querySelector('.hint')?.textContent).toBe('parked');
  });

  it('restores the bindings of a slotless view drawn at the child', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawCard('/slotless/child'));

    const { router } = await bootAt(
      container,
      cardPage,
      '/slotless/child',
      {},
      makeCardRouter(),
    );

    await drain(container);
    const { card, root } = cardIn(container, 'slotless');

    expect(warn).not.toHaveBeenCalled();
    expect(root.querySelectorAll('leaf-card')).toHaveLength(1);
    expect(root.querySelector('.hint')).toBeNull();

    await router.stateService.go('slotless');
    await drain(container);
    expect(root.querySelector('leaf-card')).toBeNull();

    card.hint = 'updated';
    await card.updateComplete;
    expect(root.querySelector('.hint')?.textContent).toBe('updated');
  });
});
