import { getByRole } from '@testing-library/dom';
import type { ByRoleOptions } from '@testing-library/dom';
import type { UIRouterLit } from 'lit-ui-router/pure';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { commands, page as browserPage } from 'vitest/browser';
import { bootstrap } from '../client.js';
import type { AdoptOutcome, BootstrapResult } from '../client.js';
import { countRetained, stampServed } from '../testing.js';
import { makeRouter, page } from './hydrate-fixture.js';
import type { BeforeCard, GapsCard } from './hydrate-fixture.js';

declare module 'vitest/browser' {
  interface BrowserCommands {
    /** Each path's document, from the app `src/specs/<app>-server.ts` serves. */
    renderSsr: (
      paths: readonly string[],
      app:
        | 'hydrate'
        | 'register-upgrade'
        | 'early-subscribers/bare'
        | 'early-subscribers/drawn',
    ) => Promise<Record<string, string>>;
  }
}

const paths = ['/parent', '/parent/child', '/parent/sibling'] as const;

const fallbackPaths = [
  '/gaps',
  '/gaps/e2e-handoff',
  '/before',
  '/before/detail',
] as const;

type Path = (typeof paths)[number];

type FallbackPath = (typeof fallbackPaths)[number];

let documents: Record<string, string>;

beforeAll(async () => {
  documents = await commands.renderSsr([...paths, ...fallbackPaths], 'hydrate');
});

let container: HTMLElement | undefined;

let router: UIRouterLit | undefined;

/** The server's document, parsed as a page load parses it: declarative shadow roots attach, and every element waits under `defer-hydration`. */
const serve = (path: Path | FallbackPath): HTMLElement => {
  container = document.createElement('div');
  document.body.append(container);
  container.setHTMLUnsafe(documents[path] ?? '');

  return container;
};

/** The `<article>` in the shadow root of the element `tag`, through any depth of shadow roots under `root`. */
const findCard = (root: ParentNode, tag: string): HTMLElement | undefined => {
  // Roles never name a host element, and a role query takes no shadow root, so the card and its article are found by tag.
  const article = root.querySelector(tag)?.shadowRoot?.querySelector('article');

  if (article) return article;

  for (const element of root.querySelectorAll('*')) {
    const found = element.shadowRoot && findCard(element.shadowRoot, tag);

    if (found) return found;
  }

  return undefined;
};

/** Every element `tag` under `root`, through any depth of shadow roots. */
const findHosts = <Tag extends keyof HTMLElementTagNameMap>(
  root: ParentNode,
  tag: Tag,
): HTMLElementTagNameMap[Tag][] => [
  ...root.querySelectorAll(tag),
  ...[...root.querySelectorAll('*')].flatMap(({ shadowRoot }) =>
    shadowRoot ? findHosts(shadowRoot, tag) : [],
  ),
];

/** Removes the page once every link has its `href`: a relative `uiSref` still waiting on its queued lookup throws from a removed page. */
const unmount = async (): Promise<void> => {
  try {
    await vi.waitFor(() => {
      const pending = container
        ? findHosts(container, 'a').filter((a) => !a.hasAttribute('href'))
        : [];

      expect(pending).toEqual([]);
    });
  } finally {
    container?.remove();
    router?.dispose();
    container = undefined;
    router = undefined;
  }
};

afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
});

const cardRoot = (root: ParentNode, tag: string): HTMLElement => {
  const card = findCard(root, tag);

  if (!card) throw new Error(`no <${tag}> with an article in its shadow root`);

  return card;
};

const link = (
  root: HTMLElement,
  name: string,
  options: ByRoleOptions = {},
): HTMLAnchorElement => getByRole(root, 'link', { name, ...options });

/** The link `name` in the card `tag`, once its first render gave it an `href`. */
const liveLink = (
  root: ParentNode,
  tag: string,
  name: string,
): Promise<HTMLAnchorElement> =>
  vi.waitFor(() => link(cardRoot(root, tag), name));

const status = (root: HTMLElement, name: string): HTMLOutputElement =>
  getByRole(root, 'status', { name });

/** What the server and client should both draw at each path. */
const expectDrawn: Record<Path, (root: ParentNode) => void> = {
  '/parent': (root) => {
    const top = link(cardRoot(root, 'hydrate-app'), 'parent', {
      current: 'page',
    });

    const parent = cardRoot(root, 'parent-card');
    const child = link(parent, 'child', { current: false });
    const childStatus = status(parent, 'child status');

    expect(top.getAttribute('href')).toBe('/parent');
    expect(top.classList.contains('active')).toBe(true);
    expect(child.getAttribute('href')).toBe('/parent/child');
    expect(child.classList.contains('active')).toBe(false);
    expect(link(parent, 'sibling').getAttribute('href')).toBe(
      '/parent/sibling',
    );
    expect(childStatus.dataset.active).toBe('no');
    expect(childStatus.hasAttribute('aria-current')).toBe(false);
  },
  '/parent/child': (root) => {
    const parent = cardRoot(root, 'parent-card');
    const child = cardRoot(root, 'child-card');
    const childLink = link(parent, 'child', { current: 'page' });
    const up = link(child, 'up', { current: 'location' });
    const across = link(child, 'across', { current: false });
    const childStatus = status(parent, 'child status');

    expect(
      link(cardRoot(root, 'hydrate-app'), 'parent').classList.contains(
        'active',
      ),
    ).toBe(true);
    expect(childLink.getAttribute('href')).toBe('/parent/child');
    expect(childLink.classList.contains('active')).toBe(true);
    expect(up.getAttribute('href')).toBe('/parent');
    expect(up.classList.contains('active')).toBe(true);
    expect(across.getAttribute('href')).toBe('/parent/sibling');
    expect(across.classList.contains('active')).toBe(false);
    expect(childStatus.dataset.active).toBe('yes');
    expect(childStatus.getAttribute('aria-current')).toBe('page');
    expect(status(child, 'parent status').getAttribute('aria-current')).toBe(
      'true',
    );
  },
  '/parent/sibling': (root) => {
    const parent = cardRoot(root, 'parent-card');
    const sibling = cardRoot(root, 'sibling-card');
    const siblingLink = link(parent, 'sibling', { current: 'page' });
    const back = link(sibling, 'back to child', { current: false });

    expect(siblingLink.getAttribute('href')).toBe('/parent/sibling');
    expect(siblingLink.classList.contains('active')).toBe(true);
    expect(back.getAttribute('href')).toBe('/parent/child');
    expect(back.classList.contains('active')).toBe(false);
    expect(
      link(parent, 'child', { current: false }).classList.contains('active'),
    ).toBe(false);
  },
};

const watched = ['href', 'class', 'aria-current', 'data-active'];

/** The router-driven attributes the server wrote on each of `elements`. */
const servedAttributes = (elements: readonly Element[]): [Element, string][] =>
  elements.flatMap((element) =>
    watched.flatMap((name): [Element, string][] =>
      element.hasAttribute(name) ? [[element, name]] : [],
    ),
  );

/** Each served attribute as it reads now, labelled for a readable diff. */
const readNow = (served: [Element, string][]): string[] =>
  served.map(
    ([element, name]) =>
      `${element.localName}[${element.textContent.trim()}] ${name}=${element.getAttribute(name)?.trim()}`,
  );

/** What each view comes to, in the order the walk wakes them, and how many elements the client adds. */
const expectedBoot: Record<Path, { outcomes: AdoptOutcome[]; added: number }> =
  {
    // The empty view under `parent` has nothing served to adopt, so it renders cold: its one `<slot>`.
    '/parent': { outcomes: ['adopted', 'none'], added: 1 },
    '/parent/child': { outcomes: ['adopted', 'adopted'], added: 0 },
    '/parent/sibling': { outcomes: ['adopted', 'adopted'], added: 0 },
  };

interface Booted {
  result: BootstrapResult;
  outcomes: AdoptOutcome[];
  router: UIRouterLit;
}

const boot = async (root: HTMLElement, path: Path): Promise<Booted> => {
  const outcomes: AdoptOutcome[] = [];
  router = makeRouter();
  router.urlService.url(path);

  const result = await bootstrap(router, root, page(router), {
    onAdopt: (_view, outcome) => {
      outcomes.push(outcome);
    },
  });

  await vi.waitFor(() => {
    expect(outcomes).toHaveLength(expectedBoot[path].outcomes.length);
  });

  return { result, outcomes, router };
};

describe('a server-rendered page hydrated in a real browser', () => {
  describe.each(paths)('at %s', (path) => {
    it('serves relative hrefs, active classes and aria-current', async () => {
      const root = serve(path);
      expectDrawn[path](root);
      // booted, as a page would be, so no served view is left asleep
      await boot(root, path);
    });

    it('adopts the served nodes with no warning or error', async () => {
      const warn = vi.spyOn(console, 'warn');
      const error = vi.spyOn(console, 'error');
      const root = serve(path);
      const stamp = stampServed(root);
      const { result, outcomes } = await boot(root, path);

      expect(result.error).toBeUndefined();
      expect(result.outcome).toBe('adopted');
      expect(result.signature).toBe('matched');
      expect(outcomes).toEqual(expectedBoot[path].outcomes);
      expect(countRetained(stamp)).toMatchObject({
        removed: 0,
        added: expectedBoot[path].added,
      });
      expect(warn).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    });

    it('keeps the served attributes through the hydrate', async () => {
      const root = serve(path);
      const served = servedAttributes(stampServed(root).elements);
      const before = readNow(served);
      await boot(root, path);

      expect(readNow(served)).toEqual(before);
      expectDrawn[path](root);
    });
  });

  describe.each([
    ['/parent/child', '/parent/sibling'],
    ['/parent/sibling', '/parent/child'],
  ] as const)('drawn for %s, booted into %s', (drawn, booted) => {
    it("rewrites the adopted parent's link status", async () => {
      // bootstrap() warns that the document was drawn for another state
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const root = serve(drawn);

      const served = ['child', 'sibling'].map((name) =>
        link(cardRoot(root, 'parent-card'), name),
      );

      expect(served.map((a) => a.getAttribute('aria-current'))).toEqual(
        served.map((a) => (drawn.endsWith(a.textContent) ? 'page' : null)),
      );

      router = makeRouter();
      router.urlService.url(booted);
      await bootstrap(router, root, page(router));

      await vi.waitFor(() => {
        for (const a of served) {
          const current = booted.endsWith(a.textContent);

          // the served node stands: the parent was adopted, not redrawn
          expect(link(cardRoot(root, 'parent-card'), a.textContent)).toBe(a);
          expect(a.classList.contains('active')).toBe(current);
          expect(a.getAttribute('aria-current')).toBe(current ? 'page' : null);
        }
      });
    });
  });

  it('navigates by the relative links ^, .sibling and ^.child, and updates status', async () => {
    const root = serve('/parent/child');
    const booted = await boot(root, '/parent/child');

    const click = (element: Element): Promise<void> =>
      browserPage.elementLocator(element).click();

    const landed = async (state: string, path: Path): Promise<void> => {
      await vi.waitFor(() => {
        expect(booted.router.globals.current.name).toBe(state);
        expectDrawn[path](root);
      });
    };

    await click(link(cardRoot(root, 'child-card'), 'go up'));
    await landed('parent', '/parent');
    expect(status(cardRoot(root, 'parent-card'), 'child status').value).toBe(
      'child inactive',
    );

    await click(link(cardRoot(root, 'parent-card'), 'go to sibling'));
    await landed('parent.sibling', '/parent/sibling');

    await click(link(cardRoot(root, 'sibling-card'), 'go to child'));
    await landed('parent.child', '/parent/child');
    expect(status(cardRoot(root, 'parent-card'), 'child status').value).toBe(
      'child active',
    );
    expect(booted.router.urlService.path()).toBe('/parent/child');
  });

  it('hydrates interactive fallback placed after uiViewSlot() and keeps it live across navigation', async () => {
    const warn = vi.spyOn(console, 'warn');
    const error = vi.spyOn(console, 'error');
    const root = serve('/gaps');
    const stamp = stampServed(root);

    router = makeRouter();
    router.urlService.url('/gaps');
    const result = await bootstrap(router, root, page(router));

    expect(result.error).toBeUndefined();
    expect(result.outcome).toBe('adopted');
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(countRetained(stamp)).toMatchObject({ removed: 0 });

    const gapsHost = cardRoot(root, 'gaps-card').getRootNode();
    // SAFETY: `gaps-card` renders into its own shadow root.
    const gapsCard = (gapsHost as ShadowRoot).host as GapsCard;

    const openLink = link(
      cardRoot(root, 'gaps-card'),
      'Open E2E handoff contract',
    );

    await vi.waitFor(() => {
      expect(openLink.getAttribute('href')).toBe('/gaps/e2e-handoff');
    });

    await browserPage.elementLocator(openLink).click();
    await vi.waitFor(() => {
      expect(router!.globals.current.name).toBe('gaps.e2eHandoff');
      expect(findHosts(root, 'e2e-handoff-card')).toHaveLength(1);
    });
    expect(gapsCard.clicks).toBe(1);
    expect(
      cardRoot(root, 'gaps-card').querySelector('.fallback-wrap'),
    ).toBeNull();

    // Navigate back to parent and verify the same hydrated fallback link still works.
    await browserPage
      .elementLocator(await liveLink(root, 'e2e-handoff-card', 'back to gaps'))
      .click();
    await vi.waitFor(() => {
      expect(router!.globals.current.name).toBe('gaps');
      expect(
        link(cardRoot(root, 'gaps-card'), 'Open E2E handoff contract'),
      ).toBe(openLink);
    });

    await browserPage.elementLocator(openLink).click();
    await vi.waitFor(() => {
      expect(router!.globals.current.name).toBe('gaps.e2eHandoff');
    });
    expect(gapsCard.clicks).toBe(2);
  });

  it('adopts a served child route with trailing interactive fallback and restores it on parent navigation', async () => {
    const warn = vi.spyOn(console, 'warn');
    const error = vi.spyOn(console, 'error');
    const root = serve('/gaps/e2e-handoff');
    const stamp = stampServed(root);
    const served = findHosts(root, 'e2e-handoff-card');
    expect(served).toHaveLength(1);

    router = makeRouter();
    router.urlService.url('/gaps/e2e-handoff');
    const result = await bootstrap(router, root, page(router));

    expect(result.error).toBeUndefined();
    expect(result.views.get('$default.$default')?.outcome).toBe('adopted');
    expect(findHosts(root, 'e2e-handoff-card')).toHaveLength(1);
    expect(findHosts(root, 'e2e-handoff-card')[0]).toBe(served[0]);
    expect(served[0]?.disconnects).toBe(0);
    // Only the parked fallback left: its wrapper and link.
    expect(countRetained(stamp)).toMatchObject({
      added: 0,
      removed: 2,
    });
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();

    await browserPage
      .elementLocator(await liveLink(root, 'e2e-handoff-card', 'back to gaps'))
      .click();
    await vi.waitFor(() => {
      expect(router!.globals.current.name).toBe('gaps');
      expect(findHosts(root, 'e2e-handoff-card')).toEqual([]);
    });

    const openLink = link(
      cardRoot(root, 'gaps-card'),
      'Open E2E handoff contract',
    );

    await vi.waitFor(() => {
      expect(openLink.getAttribute('href')).toBe('/gaps/e2e-handoff');
    });

    await browserPage.elementLocator(openLink).click();
    await vi.waitFor(() => {
      expect(router!.globals.current.name).toBe('gaps.e2eHandoff');
    });
  });

  it('hydrates interactive fallback and reactive parts placed before uiViewSlot() in a real browser', async () => {
    const warn = vi.spyOn(console, 'warn');
    const error = vi.spyOn(console, 'error');
    const root = serve('/before');

    router = makeRouter();
    router.urlService.url('/before');
    const result = await bootstrap(router, root, page(router));

    expect(result.error).toBeUndefined();
    expect(result.outcome).toBe('adopted');
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();

    const beforeRoot = cardRoot(root, 'before-card');

    // SAFETY: `before-card` renders into its own shadow root.
    const beforeCard = (beforeRoot.getRootNode() as ShadowRoot)
      .host as BeforeCard;

    const detailLink = link(beforeRoot, 'Open before detail');
    await vi.waitFor(() => {
      expect(detailLink.getAttribute('href')).toBe('/before/detail');
    });

    beforeCard.hint = 'changed hint';
    await beforeCard.updateComplete;
    expect(beforeRoot.querySelector('.hint')?.textContent).toBe('changed hint');

    await browserPage.elementLocator(detailLink).click();
    await vi.waitFor(() => {
      expect(router!.globals.current.name).toBe('before.detail');
      expect(findHosts(root, 'before-detail-card')).toHaveLength(1);
    });
    expect(beforeCard.clicks).toBe(1);
    expect(beforeRoot.querySelector('.hint')).toBeNull();

    await browserPage
      .elementLocator(
        await liveLink(root, 'before-detail-card', 'back to before'),
      )
      .click();
    await vi.waitFor(() => {
      expect(router!.globals.current.name).toBe('before');
      expect(beforeRoot.querySelector('.hint')?.textContent).toBe(
        'changed hint',
      );
    });
  });

  it('adopts a served child route with leading interactive fallback and reactive part', async () => {
    const warn = vi.spyOn(console, 'warn');
    const error = vi.spyOn(console, 'error');
    const root = serve('/before/detail');
    const served = findHosts(root, 'before-detail-card');
    expect(served).toHaveLength(1);

    router = makeRouter();
    router.urlService.url('/before/detail');
    const result = await bootstrap(router, root, page(router));

    expect(result.error).toBeUndefined();
    expect(result.views.get('$default.$default')?.outcome).toBe('adopted');
    expect(findHosts(root, 'before-detail-card')).toHaveLength(1);
    expect(findHosts(root, 'before-detail-card')[0]).toBe(served[0]);
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();

    await browserPage
      .elementLocator(
        await liveLink(root, 'before-detail-card', 'back to before'),
      )
      .click();
    await vi.waitFor(() => {
      expect(router!.globals.current.name).toBe('before');
    });

    const detailLink = link(
      cardRoot(root, 'before-card'),
      'Open before detail',
    );

    await vi.waitFor(() => {
      expect(detailLink.getAttribute('href')).toBe('/before/detail');
    });
    await browserPage.elementLocator(detailLink).click();
    await vi.waitFor(() => {
      expect(router!.globals.current.name).toBe('before.detail');
    });
  });
});
