import { getByRole } from '@testing-library/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UiView } from 'lit-ui-router/pure';
import { settle } from 'ui-router-server/ssr';

// This runs in the coexist lane: a routed class's shadow root hydrates through lit's own support, which `vitest.setup.coexist.ts` installs.
import '../register.js';

import { hydrateRoot } from '../client.js';
import type { AdoptOutcome } from '../client.js';
import { renderPage } from '../render.js';
import { UiViewRenderer } from '../ui-view-renderer.js';
import {
  bookLeafAtConstruct,
  boundClicks,
  makeClassRouter,
} from './class-fixture.js';
import type {
  BookCard,
  BoundCard,
  ShelfCard,
  LightClassCard,
  NavCard,
  RoutedCard,
  StickyCard,
  UnderscoreCard,
} from './class-fixture.js';
import { rootTemplate } from './fixture.js';
import { bootAt, drain, serve } from './round-trip.js';

/** The document a build would have emitted for `path`. */
const drawClass = async (path: string): Promise<string> => {
  const router = makeClassRouter();
  await settle(router, path);

  return renderPage(rootTemplate(router), router, new EventTarget(), [
    UiViewRenderer,
  ]);
};

/** The router slot `UiViewRenderer` names the served view's state in. */
const viewContextSlot = Symbol.for('lit-ui-router#view-context');

/** What a boot came to: each view's outcome, and the live router. */
interface Booted {
  outcomes: AdoptOutcome[];
  view: UiView;
  router: ReturnType<typeof makeClassRouter>;
}

/** Hydrates `container` with a fresh client router settled on `path`. */
const bootClass = async (
  container: HTMLElement,
  path: string,
): Promise<Booted> => {
  const router = makeClassRouter();
  await settle(router, path);
  const view = container.querySelector('ui-view')!;
  const outcomes: AdoptOutcome[] = [];

  const release = hydrateRoot(container, rootTemplate(router), {
    onAdopt: (_view, outcome) => outcomes.push(outcome),
  });

  if (!release) throw new Error('hydrateRoot left the container cold');
  await drain(container);
  release();

  return { outcomes, view, router };
};

/** A card's shadow root, which testing-library queries as a ParentNode. */
const shadowOf = (card: Element): HTMLElement =>
  // SAFETY: a ShadowRoot is a ParentNode, all testing-library's queries read
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a ShadowRoot is a DocumentFragment, never an HTMLElement
  card.shadowRoot as unknown as HTMLElement;

/** The node the server drew inside a card's shadow root. */
const servedLeaf = (card: Element | null): Element | null | undefined =>
  card?.shadowRoot?.querySelector('p, span');

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('a prerendered routed LitElement class', () => {
  it('keeps the element the server wrote, and its shadow root, without a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawClass('/card'));
    const served = container.querySelector<RoutedCard>('routed-card');
    const leaf = servedLeaf(served);
    expect(leaf?.textContent).toBe('card leaf');

    const { outcomes, view } = await bootClass(container, '/card');

    expect(outcomes).toEqual(['adopted']);
    expect(view.routedElement).toBe(served);
    expect(container.querySelector('routed-card')).toBe(served);
    expect(served?.hasAttribute('routed')).toBe(true);
    // the same node, so the element hydrated its served shadow root rather than rendering over it
    expect(servedLeaf(served)).toBe(leaf);
    expect(served?.shadowRoot?.querySelectorAll('p, span')).toHaveLength(1);
    expect(served?.uiViewProps?.resolves.detail).toBe('card leaf');
    expect(container.querySelectorAll('[defer-hydration]')).toHaveLength(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it('hands the adopted element its props before its own first update', async () => {
    const { container } = serve(await drawClass('/card'));
    const served = container.querySelector<RoutedCard>('routed-card')!;

    await bootClass(container, '/card');
    await served.updateComplete;

    // without props the card renders `.unrouted`, which its hydrate would have thrown on
    expect(served.hasUpdated).toBe(true);
    expect(served.shadowRoot?.querySelector('.unrouted')).toBeNull();
  });

  it.each([
    ['uiViewProps', 'card', 'routed-card'],
    ['_uiViewProps', 'underscore', 'underscore-card'],
  ])(
    'hands a class declaring only %s its props, served and after a transition',
    async (_member, state, tag) => {
      const { container } = serve(await drawClass(`/${state}`));
      const served = container.querySelector<RoutedCard | UnderscoreCard>(tag)!;
      // the server's own render read the props: without them the card writes `.unrouted`
      expect(servedLeaf(served)?.textContent).toBe(`${state} leaf`);

      const { outcomes, router, view } = await bootClass(
        container,
        `/${state}`,
      );

      await served.updateComplete;

      expect(outcomes).toEqual(['adopted']);
      expect(served.props?.router).toBe(router);
      expect(served.shadowRoot?.querySelector('.unrouted')).toBeNull();
      const adoptedWith = served.props;

      await router.stateService.go(state, { rev: '2' });
      await view.updateComplete;
      await served.updateComplete;

      expect(view.routedElement).toBe(served);
      expect(served.props).not.toBe(adoptedWith);
      expect(served.props?.transition?.params().rev).toBe('2');
      expect(servedLeaf(served)?.textContent).toBe(`${state} leaf`);
    },
  );

  it('keeps the element a sticky class wrote', async () => {
    const { container } = serve(await drawClass('/sticky'));
    const served = container.querySelector<StickyCard>('sticky-card');
    const leaf = servedLeaf(served);

    const { outcomes, view } = await bootClass(container, '/sticky');

    expect(outcomes).toEqual(['adopted']);
    expect(view.routedElement).toBe(served);
    expect(container.querySelector('sticky-card')).toBe(served);
    expect(servedLeaf(served)).toBe(leaf);
    expect(leaf?.textContent).toBe('sticky leaf');
  });

  it('serves a sticky class the status of each path one router prerenders', async () => {
    const router = makeClassRouter();

    const draw = async (path: string): Promise<HTMLElement> => {
      await settle(router, path);

      const { container } = serve(
        renderPage(rootTemplate(router), router, new EventTarget(), [
          UiViewRenderer,
        ]),
      );

      return shadowOf(container.querySelector<ShelfCard>('shelf-card')!);
    };

    const first = await draw('/shelf/a');
    getByRole(first, 'link', { name: 'A', current: 'page' });
    expect(
      getByRole(first, 'link', { name: 'B' }).hasAttribute('aria-current'),
    ).toBe(false);

    const second = await draw('/shelf/b');
    getByRole(second, 'link', { name: 'B', current: 'page' });
    expect(
      getByRole(second, 'link', { name: 'A' }).hasAttribute('aria-current'),
    ).toBe(false);
  });

  it('keeps the node markers its own render binds against, so inner bindings hydrate', async () => {
    const markup = await drawClass('/bound');
    const { container } = serve(markup);
    const served = container.querySelector<BoundCard>('bound-card')!;
    const button = served.shadowRoot?.querySelector('button');
    expect(button?.title).toBe('bound leaf');

    const { outcomes, view } = await bootClass(container, '/bound');
    await served.updateComplete;

    expect(outcomes).toEqual(['adopted']);
    expect(view.routedElement).toBe(served);
    expect(served.shadowRoot?.querySelector('button')).toBe(button);
    button?.click();
    expect(boundClicks).toEqual(['bound leaf']);
  });

  it('serves and hydrates the link status a router-discovering SrefStatusController reports', async () => {
    const { container } = serve(await drawClass('/nav'));
    const served = container.querySelector<NavCard>('nav-card')!;

    const link = getByRole(shadowOf(served), 'link', {
      name: 'Nav',
      current: 'page',
    });

    expect(link.classList.contains('active')).toBe(true);

    const { outcomes } = await bootClass(container, '/nav');
    await served.updateComplete;

    expect(outcomes).toEqual(['adopted']);
    expect(served.shadowRoot?.querySelector('a')).toBe(link);
    expect(link.getAttribute('aria-current')).toBe('page');
    expect(link.classList.contains('active')).toBe(true);
  });

  it('serves a relative name resolved against the view, and moves the status on the adopted links after a transition', async () => {
    const { container } = serve(await drawClass('/nav/child'));
    const served = container.querySelector<NavCard>('nav-card')!;
    const nav = getByRole(shadowOf(served), 'link', { name: 'Nav' });

    const child = getByRole(shadowOf(served), 'link', {
      name: 'Child',
      current: 'page',
    });

    expect(child.getAttribute('href')).toBe('/nav/child');
    expect(nav.hasAttribute('aria-current')).toBe(false);
    expect(nav.classList.contains('active')).toBe(true);

    const { outcomes, router } = await bootClass(container, '/nav/child');
    await served.updateComplete;

    expect(outcomes).toEqual(['adopted']);
    expect(child.getAttribute('aria-current')).toBe('page');

    await router.stateService.go('nav');
    await served.updateComplete;

    expect(getByRole(shadowOf(served), 'link', { name: 'Child' })).toBe(child);
    expect(child.hasAttribute('aria-current')).toBe(false);
    expect(child.classList.contains('active')).toBe(false);
    expect(nav.getAttribute('aria-current')).toBe('page');
  });

  it('swaps the adopted element out on a later transition', async () => {
    const { container } = serve(await drawClass('/card'));
    const served = container.querySelector('routed-card');

    const { router, view } = await bootClass(container, '/card');

    await router.stateService.go('other');
    await view.updateComplete;

    expect(container.contains(served)).toBe(false);
    expect(container.querySelector('.other')?.textContent).toBe('other');
  });

  it('keeps a light-DOM element the server wrote bare, and renders it cold into its light DOM', async () => {
    const { container } = serve(await drawClass('/light'));
    const served = container.querySelector<LightClassCard>('light-class-card')!;

    const { outcomes, view } = await bootClass(container, '/light');
    await served.updateComplete;

    expect(outcomes).toEqual(['adopted']);
    expect(view.routedElement).toBe(served);
    expect(served.shadowRoot).toBeNull();
    expect(served.querySelectorAll(':scope > .light')).toHaveLength(1);
    expect(served.querySelector('.light')?.textContent?.trim()).toBe(
      'light leaf',
    );
  });
});

/** The plain part opening the served view's render, which the hydrate reads first. */
const viewPart = (container: HTMLElement): Comment => {
  const view = container.querySelector('ui-view')!;

  for (const node of view.childNodes) {
    if (node instanceof Comment && node.data.startsWith('lit-part ')) {
      return node;
    }
  }

  throw new Error('the served view has no plain part');
};

describe('a prerendered routed LitElement class that falls back', () => {
  /** Asserts `view` renders a fresh, awake element in place of `served`, showing `text`. */
  const expectFresh = async (
    view: UiView,
    served: Element,
    text: string,
  ): Promise<RoutedCard> => {
    await view.updateComplete;
    // SAFETY: every state these specs boot into routes a `RoutedCard`
    const fresh = view.routedElement as RoutedCard;

    // The discarded element sleeps under `defer-hydration`, so its update never settles.
    expect(fresh).not.toBe(served);
    await fresh.updateComplete;
    expect(view.querySelectorAll(':scope > *')).toHaveLength(1);
    expect(fresh.parentElement).toBe(view);
    expect(fresh.hasUpdated).toBe(true);
    expect(fresh.hasAttribute('defer-hydration')).toBe(false);
    expect(servedLeaf(fresh)?.textContent).toBe(text);

    return fresh;
  };

  it('renders a fresh element when the served part pair is gone', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawClass('/card'));
    const served = container.querySelector('routed-card')!;
    const view = container.querySelector('ui-view')!;
    viewPart(container).remove();
    // SAFETY: the plain close ends the served view's children, behind every served marker
    (view.lastChild as Comment).remove();

    const { outcomes } = await bootClass(container, '/card');

    expect(outcomes).toEqual(['fell-back']);
    await expectFresh(view, served, 'card leaf');
  });

  it('renders a fresh element when the document was drawn with other url parameters', async () => {
    const { container } = serve(await drawClass('/card'));
    const served = container.querySelector('routed-card')!;
    const reports: unknown[][] = [];

    await bootAt(
      container,
      rootTemplate,
      '/card?rev=2',
      { onAdopt: (_view, outcome, error) => reports.push([outcome, error]) },
      makeClassRouter(),
    );
    const view = container.querySelector('ui-view')!;

    expect(reports).toEqual([
      [
        'fell-back',
        'the view was drawn for another state or other url parameters',
      ],
    ]);
    await expectFresh(view, served, 'card leaf');
  });

  it('renders a fresh element when the hydrate throws after the view rendered', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawClass('/card'));
    const served = container.querySelector('routed-card')!;
    viewPart(container).data = 'lit-part mismatch';

    const { outcomes, view } = await bootClass(container, '/card');

    expect(outcomes).toEqual(['fell-back']);
    await expectFresh(view, served, 'card leaf');
  });

  it('binds a sticky class to the fresh element, not the one it discarded', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawClass('/sticky'));
    const served = container.querySelector('sticky-card')!;
    viewPart(container).data = 'lit-part mismatch';

    const { outcomes, router, view } = await bootClass(container, '/sticky');

    expect(outcomes).toEqual(['fell-back']);
    const fresh = await expectFresh(view, served, 'sticky leaf');

    await router.stateService.go('other');
    await view.updateComplete;
    await router.stateService.go('sticky');
    await view.updateComplete;

    expect(view.routedElement).toBe(fresh);
  });
});

describe('relative sref names in nested and named served views', () => {
  /** A served link outside any shadow root, by accessible name. */
  const link = (container: HTMLElement, name: string): HTMLElement =>
    getByRole(container, 'link', { name });

  it('resolves each view against its own state, constructors included, and restores the outer one after a nested view', async () => {
    bookLeafAtConstruct.length = 0;
    const markup = await drawClass('/lib/book/leaf');
    // the nested class's constructor already saw `lib.book`, not `lib`
    expect(bookLeafAtConstruct.length).toBeGreaterThan(0);
    expect(bookLeafAtConstruct.every(Boolean)).toBe(true);
    const { container } = serve(markup);

    // `lib`'s own links, before and after its nested views rendered
    for (const name of ['Book before', 'Book after']) {
      expect(link(container, name).getAttribute('href')).toBe('/lib/book');
      expect([...link(container, name).classList]).toEqual(['active']);
      expect(link(container, name).hasAttribute('aria-current')).toBe(false);
    }

    // `side@lib`, declared by `lib.book`: `.leaf` and `^` resolve against `lib.book`
    const leaf = getByRole(container, 'link', {
      name: 'Leaf',
      current: 'page',
    });

    expect(leaf.getAttribute('href')).toBe('/lib/book/leaf');
    expect(link(container, 'Up').getAttribute('href')).toBe('/lib');
    expect([...link(container, 'Up').classList]).toEqual(['active']);

    const card = container.querySelector<BookCard>('book-card')!;
    getByRole(shadowOf(card), 'link', { name: 'Book leaf', current: 'page' });
    expect(
      getByRole(shadowOf(card), 'link', { name: 'Lib' }).getAttribute('href'),
    ).toBe('/lib');
  });

  it('hydrates the served statuses on the same nodes, and moves the relative status after a transition', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawClass('/lib/book/leaf'));
    const card = container.querySelector<BookCard>('book-card')!;
    const leaf = getByRole(shadowOf(card), 'link', { name: 'Book leaf' });
    const side = link(container, 'Leaf');
    // the server has no links to announce: container mode serves no status
    expect(shadowOf(card).querySelector('nav')?.classList).toHaveLength(0);

    const { outcomes, router } = await bootClass(container, '/lib/book/leaf');
    await card.updateComplete;

    expect(outcomes).toEqual(['adopted', 'adopted', 'adopted']);
    expect(container.querySelector('book-card')).toBe(card);
    expect(getByRole(shadowOf(card), 'link', { name: 'Book leaf' })).toBe(leaf);
    expect(leaf.getAttribute('aria-current')).toBe('page');
    expect(link(container, 'Leaf')).toBe(side);
    expect(side.getAttribute('aria-current')).toBe('page');

    await router.stateService.go('lib.book');
    await card.updateComplete;

    expect(card.leaf.active).toBe(false);
    expect(leaf.hasAttribute('aria-current')).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it('restores the view context and drops the registration when a nested view throws', async () => {
    const router = makeClassRouter();
    await settle(router, '/lib/broken');

    expect(() =>
      renderPage(rootTemplate(router), router, new EventTarget(), [
        UiViewRenderer,
      ]),
    ).toThrow('broken card');

    expect(Object.getOwnPropertySymbols(router)).toContain(viewContextSlot);
    expect(
      Object.getOwnPropertyDescriptor(router, viewContextSlot)?.value,
    ).toBeUndefined();
    expect(router.viewService.available()).toEqual([]);
  });
});
