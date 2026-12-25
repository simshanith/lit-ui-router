import { getByText } from '@testing-library/dom';
import { html, LitElement } from 'lit';
import type { TemplateResult } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  srefActiveClass,
  srefAriaCurrent,
  SrefStatusController,
  srefHref,
  uiSref,
  uiSrefActive,
  UIRouterLit,
} from 'lit-ui-router/pure';
import type {
  LitStateDeclaration,
  RoutedLitTemplate,
  UIViewInjectedProps,
} from 'lit-ui-router/pure';
import { installServerLocation } from 'ui-router-server/location';
import { settle } from 'ui-router-server/ssr';

import '../register.js';
import './tags.js';
import { bootstrap, hydrateRoot, uiViewSlot } from '../client.js';
import { renderPage } from '../render.js';
import { LightDomHydrating, lightRenderers } from './light-dom-api.js';
import { rootTemplate, uiView } from './fixture.js';
import { drain, serve } from './round-trip.js';

/** The router an explicit-router host is constructed with, set before the parse. */
let explicitRouter: UIRouterLit | undefined;

/** A plain light-DOM host watching `.leaf`, which connects and renders while its view sleeps. */
class PlainRelative extends LitElement {
  readonly leaf = new SrefStatusController(this, {
    state: '.leaf',
    router: explicitRouter,
  });

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a aria-current=${this.leaf.ariaCurrent()}>Leaf</a>`;
  }
}

customElements.define('plain-relative', PlainRelative);

/** The attribute-part directives on one relative link. */
class PlainDirectives extends LitElement {
  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a
      href=${srefHref('.leaf')}
      class=${srefActiveClass({ state: '.leaf', activeClasses: ['active'] })}
      aria-current=${srefAriaCurrent({ state: '.leaf' })}
      >Leaf</a
    >`;
  }
}

customElements.define('plain-directives', PlainDirectives);

/** The element-part directives: a relative link, and an explicit relative target. */
class PlainElementParts extends LitElement {
  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a
        ${uiSref('.leaf', {}, { assignHref: 'auto' })}
        ${uiSrefActive({ activeClasses: ['active'] })}
        >Linked</a
      ><span ${uiSrefActive({ state: '.leaf', activeClasses: ['active'] })}
        >Marked</span
      >`;
  }
}

customElements.define('plain-element-parts', PlainElementParts);

/** An opted-in routed class watching `.leaf` through its controller and the status directives, served and then hydrated. */
class RelativeCard extends LightDomHydrating(LitElement) {
  uiViewProps?: UIViewInjectedProps;

  readonly leaf = new SrefStatusController(this, { state: '.leaf' });

  constructor(props?: UIViewInjectedProps) {
    super();
    this.uiViewProps = props;
  }

  override render(): TemplateResult {
    return html`<a
        href=${srefHref('.leaf')}
        aria-current=${this.leaf.ariaCurrent()}
        >Card leaf</a
      ><a
        href=${srefHref('.leaf')}
        class=${srefActiveClass({ state: '.leaf', activeClasses: ['active'] })}
        aria-current=${srefAriaCurrent({ state: '.leaf' })}
        >Card directives</a
      >`;
  }
}

customElements.define('relative-card', RelativeCard);

/** An opted-in routed class at `climb.a`, linking up to its parent and across to a sibling. */
class ClimbCard extends LightDomHydrating(LitElement) {
  uiViewProps?: UIViewInjectedProps;

  readonly up = new SrefStatusController(this, { state: '^' });

  constructor(props?: UIViewInjectedProps) {
    super();
    this.uiViewProps = props;
  }

  override render(): TemplateResult {
    return html`<a
        href=${srefHref('^')}
        class=${srefActiveClass({ state: '^', activeClasses: ['active'] })}
        aria-current=${this.up.ariaCurrent({ active: 'true' })}
        >Up</a
      ><a
        href=${srefHref('^.b')}
        aria-current=${srefAriaCurrent({ state: '^.b' })}
        >Sibling</a
      >`;
  }
}

customElements.define('climb-card', ClimbCard);

// A wrapper keeps the view from forwarding its own updates to the host.
const RelView: RoutedLitTemplate = () =>
  html`<div><plain-relative></plain-relative></div>`;

const DirView: RoutedLitTemplate = () =>
  html`<div><plain-directives></plain-directives></div>`;

const PartsView: RoutedLitTemplate = () =>
  html`<div><plain-element-parts></plain-element-parts></div>`;

const ClimbView: RoutedLitTemplate = () => html`<section>${uiView()}</section>`;

/** A parent template with a default and a named child view. */
const Outer: RoutedLitTemplate = () =>
  html`<section>${uiView()}</section>
    <aside>${uiView('side')}</aside>`;

const makeRelativeRouter = (): UIRouterLit => {
  const router = installServerLocation(new UIRouterLit(), {
    urlConfig: { strict: false },
  });

  const states: LitStateDeclaration[] = [
    { name: 'rel', url: '/rel', component: RelView },
    { name: 'rel.leaf', url: '/leaf' },
    { name: 'dir', url: '/dir', component: DirView },
    { name: 'dir.leaf', url: '/leaf' },
    { name: 'parts', url: '/parts', component: PartsView },
    { name: 'parts.leaf', url: '/leaf' },
    { name: 'card', url: '/card', component: RelativeCard },
    { name: 'card.leaf', url: '/leaf' },
    { name: 'outer', url: '/outer', component: Outer },
    {
      name: 'outer.inner',
      url: '/inner',
      views: { $default: RelativeCard, side: RelativeCard },
    },
    { name: 'outer.inner.leaf', url: '/leaf' },
    { name: 'climb', url: '/climb', component: ClimbView },
    { name: 'climb.a', url: '/a', component: ClimbCard },
    { name: 'climb.b', url: '/b' },
  ];

  for (const state of states) router.stateRegistry.register(state);

  return router;
};

const draw = async (path: string): Promise<string> => {
  const router = makeRelativeRouter();
  await settle(router, path);

  return renderPage(
    rootTemplate(router),
    router,
    new EventTarget(),
    lightRenderers,
  );
};

const errors: unknown[] = [];

const onError = (event: ErrorEvent): void => {
  errors.push(event.error ?? event.message);
};

type Flow = 'bootstrap' | 'late-bootstrap' | 'settled-hydrateRoot';

/** Collects thrown errors, and mutes the warning a view still asleep after its connect task gives. */
const watchErrors = (): void => {
  errors.length = 0;
  window.addEventListener('error', onError);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
};

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/** The served document after a boot, and the router it booted. */
interface Trip {
  container: HTMLElement;
  router: UIRouterLit;
}

/** How a trip treats the served document before its boot. */
interface TripOptions {
  /** Hands plain hosts the client router through `options.router` as they parse. */
  explicit?: boolean;
  /** Reads the served document before any boot. */
  served?: (container: HTMLElement) => void;
}

/**
 * Serves `path` and boots a client into it, asserting that the nodes a
 * selector found in the served markup are the nodes still standing, and that
 * the views reported adoption.
 *
 * - `bootstrap`: the router starts right after the parse.
 * - `late-bootstrap`: a task passes first, as while a chunk loads, so the hosts connect under sleeping views.
 * - `settled-hydrateRoot`: the router settles before the hydrate, and no transition follows the wake.
 */
const trip = async (
  path: string,
  flow: Flow,
  standing: string,
  { explicit = false, served }: TripOptions = {},
): Promise<Trip> => {
  watchErrors();
  const markup = await draw(path);
  const router = makeRelativeRouter();
  explicitRouter = explicit ? router : undefined;
  const outcomes: string[] = [];

  const onAdopt = (_view: Element, outcome: string): void => {
    outcomes.push(outcome);
  };

  const { container } = serve(markup);
  const parsed = [...container.querySelectorAll(standing)];
  served?.(container);

  if (flow === 'late-bootstrap') await tick();

  if (flow === 'settled-hydrateRoot') {
    await settle(router, path);
    hydrateRoot(container, rootTemplate(router), { onAdopt });
  } else {
    router.urlService.url(path);
    await bootstrap(router, container, rootTemplate(router), { onAdopt });
  }

  await drain(container);

  expect(parsed.length).toBeGreaterThan(0);
  expect([...container.querySelectorAll(standing)]).toEqual(parsed);
  expect(outcomes.length).toBeGreaterThan(0);
  expect(outcomes.every((outcome) => outcome === 'adopted')).toBe(true);

  return { container, router };
};

afterEach(() => {
  vi.restoreAllMocks();
  window.removeEventListener('error', onError);
  document.body.replaceChildren();
  explicitRouter = undefined;
});

describe.each<Flow>(['bootstrap', 'late-bootstrap', 'settled-hydrateRoot'])(
  'a relative sref name in a served view (%s)',
  (flow) => {
    it('marks a plain host before any getter read, and moves the DOM and the getter together', async () => {
      const { container, router } = await trip(
        '/rel/leaf',
        flow,
        'plain-relative',
      );

      const host = container.querySelector<PlainRelative>('plain-relative')!;

      expect(errors).toEqual([]);
      expect(getByText(host, 'Leaf').getAttribute('aria-current')).toBe('page');
      expect(host.leaf.exact).toBe(true);

      await router.stateService.go('rel');
      await host.updateComplete;

      expect(getByText(host, 'Leaf').hasAttribute('aria-current')).toBe(false);
      expect(host.leaf.exact).toBe(false);

      await router.stateService.go('rel.leaf');
      await host.updateComplete;

      expect(getByText(host, 'Leaf').getAttribute('aria-current')).toBe('page');
    });

    it('marks a plain host given options.router', async () => {
      const { container } = await trip('/rel/leaf', flow, 'plain-relative', {
        explicit: true,
      });

      const host = container.querySelector<PlainRelative>('plain-relative')!;

      expect(errors).toEqual([]);
      expect(host.leaf.router).toBe(explicitRouter);
      expect(getByText(host, 'Leaf').getAttribute('aria-current')).toBe('page');
    });

    it('writes the attribute-part directives without throwing', async () => {
      const { container } = await trip('/dir/leaf', flow, 'plain-directives');
      const link = getByText(container, 'Leaf');

      expect(errors).toEqual([]);
      expect(link.getAttribute('href')).toBe('/dir/leaf');
      expect(link.classList.contains('active')).toBe(true);
      expect(link.getAttribute('aria-current')).toBe('page');
    });

    it('writes the element-part directives without throwing', async () => {
      const { container } = await trip(
        '/parts/leaf',
        flow,
        'plain-element-parts',
      );

      await tick();

      expect(errors).toEqual([]);
      expect(getByText(container, 'Linked').getAttribute('href')).toBe(
        '/parts/leaf',
      );
      expect(getByText(container, 'Linked').classList.contains('active')).toBe(
        true,
      );
      expect(getByText(container, 'Marked').classList.contains('active')).toBe(
        true,
      );
    });

    it('serves and keeps a light-DOM routed class status', async () => {
      const { container, router } = await trip(
        '/card/leaf',
        flow,
        'relative-card, relative-card a',
        {
          served: (page) => {
            expect(
              getByText(page, 'Card leaf').getAttribute('aria-current'),
            ).toBe('page');
          },
        },
      );

      const card = container.querySelector<RelativeCard>('relative-card')!;

      expect(errors).toEqual([]);
      expect(card.leaf.exact).toBe(true);
      expect(getByText(card, 'Card leaf').getAttribute('aria-current')).toBe(
        'page',
      );

      await router.stateService.go('card');
      await card.updateComplete;

      expect(getByText(card, 'Card leaf').hasAttribute('aria-current')).toBe(
        false,
      );
    });

    it('serves and keeps the srefActiveClass and srefAriaCurrent a routed class renders', async () => {
      const { container, router } = await trip(
        '/card/leaf',
        flow,
        'relative-card, relative-card a',
        {
          served: (page) => {
            const link = getByText(page, 'Card directives');

            expect(link.getAttribute('href')).toBe('/card/leaf');
            expect(link.classList.contains('active')).toBe(true);
            expect(link.getAttribute('aria-current')).toBe('page');
          },
        },
      );

      const link = getByText(container, 'Card directives');

      expect(errors).toEqual([]);
      expect(link.getAttribute('href')).toBe('/card/leaf');
      expect(link.classList.contains('active')).toBe(true);
      expect(link.getAttribute('aria-current')).toBe('page');

      await router.stateService.go('card');
      await tick();

      expect(link.isConnected).toBe(true);
      expect(link.classList.contains('active')).toBe(false);
      expect(link.hasAttribute('aria-current')).toBe(false);
    });

    it('serves and keeps the status in nested and named views', async () => {
      const { container } = await trip(
        '/outer/inner/leaf',
        flow,
        'relative-card, relative-card a',
        {
          served: (page) => {
            for (const view of ['section', 'aside']) {
              const link = getByText(page.querySelector(view)!, 'Card leaf');

              expect(link.getAttribute('aria-current')).toBe('page');
              expect(link.getAttribute('href')).toBe('/outer/inner/leaf');
            }
          },
        },
      );

      expect(errors).toEqual([]);

      for (const view of ['section', 'aside']) {
        const card = container
          .querySelector(view)!
          .querySelector<RelativeCard>('relative-card')!;

        expect(card.leaf.exact).toBe(true);
        expect(getByText(card, 'Card leaf').getAttribute('aria-current')).toBe(
          'page',
        );
      }
    });
  },
);

/** Asserts `^` resolved to `climb`, active as an ancestor, and `^.b` to `climb.b`, inactive. */
const expectClimbed = (page: HTMLElement): void => {
  const up = getByText(page, 'Up');
  const sibling = getByText(page, 'Sibling');

  expect(up.getAttribute('href')).toBe('/climb');
  expect(up.classList.contains('active')).toBe(true);
  expect(up.getAttribute('aria-current')).toBe('true');
  expect(sibling.getAttribute('href')).toBe('/climb/b');
  expect(sibling.hasAttribute('aria-current')).toBe(false);
};

describe.each<Flow>(['bootstrap', 'late-bootstrap', 'settled-hydrateRoot'])(
  'a name that climbs from a served view (%s)',
  (flow) => {
    it('serves and keeps ^ and ^.b, relative to the view that renders the class', async () => {
      const { container } = await trip(
        '/climb/a',
        flow,
        'climb-card, climb-card a',
        { served: expectClimbed },
      );

      expect(errors).toEqual([]);
      expect(container.querySelector<ClimbCard>('climb-card')!.up.active).toBe(
        true,
      );
      expectClimbed(container);
    });
  },
);

describe('a relative sref name in a served view that never wakes', () => {
  it('reads 50 statuses from fields, dispatching nothing and throwing nothing', async () => {
    watchErrors();
    const { container } = serve(await draw('/rel/leaf'));
    await tick();
    const host = container.querySelector<PlainRelative>('plain-relative')!;
    let dispatched = 0;

    const count = (): void => {
      dispatched++;
    };

    container.addEventListener('context-request', count, true);
    container.addEventListener('ui-view-context', count, true);

    for (let read = 0; read < 50; read += 1) {
      expect(host.leaf.exact).toBe(false);
      expect(host.leaf.status).toBeUndefined();
    }

    expect(dispatched).toBe(0);
    expect(errors).toEqual([]);
  });

  it('leaves the sref directives quiet', async () => {
    watchErrors();
    const { container } = serve(await draw('/dir/leaf'));
    const parts = serve(await draw('/parts/leaf')).container;
    await tick();
    await tick();

    expect(errors).toEqual([]);
    expect(getByText(container, 'Leaf').hasAttribute('href')).toBe(false);
    expect(getByText(parts, 'Linked').hasAttribute('href')).toBe(false);
  });
});

describe('a relative sref in a nested view with no authored fallback', () => {
  const makeNestedRouter = (parent: RoutedLitTemplate): UIRouterLit => {
    const router = installServerLocation(new UIRouterLit(), {
      urlConfig: { strict: false },
    });

    const states: LitStateDeclaration[] = [
      { name: 'top', url: '/top', component: parent },
      {
        name: 'top.a',
        url: '/a',
        component: () => html`<p><a ${uiSref('.deep')}>Deep</a></p>`,
      },
      { name: 'top.a.deep', url: '/deep' },
      { name: 'top.b', url: '/b', component: () => html`<p>b</p>` },
    ];

    for (const state of states) router.stateRegistry.register(state);

    return router;
  };

  const bare: RoutedLitTemplate = () => html`<ui-view></ui-view>`;

  const slotted: RoutedLitTemplate = () =>
    html`<ui-view>${uiViewSlot()}</ui-view>`;

  it.each([
    { nested: 'no slot', parent: bare, drawn: '/top/a' },
    { nested: 'no slot', parent: bare, drawn: '/top' },
    { nested: 'its slot', parent: slotted, drawn: '/top/a' },
    { nested: 'its slot', parent: slotted, drawn: '/top/b' },
    { nested: 'its slot', parent: slotted, drawn: '/top' },
  ])(
    'resolves against the routed state in a view holding $nested, drawn for $drawn',
    async ({ parent, drawn }) => {
      // bootstrap() warns where the document was drawn for another state
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const server = makeNestedRouter(parent);
      await settle(server, drawn);

      const { container } = serve(
        renderPage(
          rootTemplate(server),
          server,
          new EventTarget(),
          lightRenderers,
        ),
      );

      const client = makeNestedRouter(parent);
      client.urlService.url('/top/a');
      await bootstrap(client, container, rootTemplate(client));
      await drain(container);
      await tick();

      expect(getByText(container, 'Deep').getAttribute('href')).toBe(
        '/top/a/deep',
      );
    },
  );
});
