import { getByRole } from '@testing-library/dom';
import type { ByRoleOptions } from '@testing-library/dom';
import type { UIRouterLit } from 'lit-ui-router/pure';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { commands, page as browserPage } from 'vitest/browser';
import { bootstrap } from '../client.js';
import type { AdoptOutcome, BootstrapResult } from '../client.js';
import { countRetained, stampServed } from '../testing.js';
import { makeRouter, page } from './hydrate-fixture.js';

declare module 'vitest/browser' {
  interface BrowserCommands {
    renderSsr: (paths: readonly string[]) => Promise<Record<string, string>>;
  }
}

const paths = ['/parent', '/parent/child', '/parent/sibling'] as const;

type Path = (typeof paths)[number];

let documents: Record<string, string>;

beforeAll(async () => {
  documents = await commands.renderSsr(paths);
});

let container: HTMLElement | undefined;

let router: UIRouterLit | undefined;

afterEach(() => {
  container?.remove();
  router?.dispose();
  container = undefined;
  router = undefined;
  vi.restoreAllMocks();
});

/** The server's document, parsed as a page load parses it: declarative shadow roots attach, and every element waits under `defer-hydration`. */
const serve = (path: Path): HTMLElement => {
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
});
