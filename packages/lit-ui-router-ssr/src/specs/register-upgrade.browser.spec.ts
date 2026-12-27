// A served page whose tags are defined after it is parsed. In a real engine, which upgrades the outer element first; happy-dom upgrades the inner one first.
// Nothing here may import `register` or a router statically: the spec's subject is the document at the moment `register` runs.
import type { UIRouterLit } from 'lit-ui-router/pure';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { commands } from 'vitest/browser';

import type { ServedUiView } from '../served-view.js';

const path = '/shell/detail';

/** One served page and the nodes the server drew in it. */
interface ServedPage {
  container: HTMLElement;
  host: HTMLElement & { uiRouter?: UIRouterLit };
  views: ServedUiView[];
  nodes: Element[];
}

const pages: ServedPage[] = [];

/** What the registry held for each tag before `register` ran. */
const definedBefore: (CustomElementConstructor | undefined)[] = [];

/** Everything the page logged, kept here because vitest clears a mock's calls between tests. */
const logged: string[] = [];

const servePage = (markup: string): ServedPage => {
  const container = document.createElement('div');
  document.body.append(container);
  container.setHTMLUnsafe(markup);

  // SAFETY: the fixture's page is one `<ui-router>`, after the signature's `<script>`.
  const host = container.querySelector('ui-router') as ServedPage['host'];

  return {
    container,
    host,
    // SAFETY: `register` defines `ui-view` with the served class before a member is read.
    views: [...container.querySelectorAll('ui-view')] as ServedUiView[],
    nodes: [host, ...host.querySelectorAll('*')],
  };
};

const text = ({ host }: ServedPage): string =>
  host.textContent.replaceAll(/\s+/g, ' ').trim();

const stillAsleep = 'still asleep after the task it connected in';

/** The page as the server drew it: asleep, named, and on no router. */
const expectAsleep = (served: ServedPage): void => {
  expect(served.host.uiRouter).toBeUndefined();
  expect(served.views.map((view) => view.fqn)).toEqual([
    '$default',
    '$default.$default',
  ]);
  expect(
    served.views.every((view) => view.hasAttribute('defer-hydration')),
  ).toBe(true);
  expect(text(served)).toBe('shell hello leaf');
  expect(served.nodes.every((node) => node.isConnected)).toBe(true);
};

/** The page after its boot: awake on `router`, and still the server's nodes. */
const expectAwake = (served: ServedPage, router: UIRouterLit): void => {
  expect(served.host.uiRouter).toBe(router);
  expect(served.views.map((view) => view.uiRouter === router)).toEqual([
    true,
    true,
  ]);
  expect(served.container.querySelector('[defer-hydration]')).toBeNull();
  expect(
    router.viewService._pluginapi._registeredUIViews().map(({ fqn }) => fqn),
  ).toEqual(['$default', '$default.$default']);
  expect(text(served)).toBe('shell hello leaf');
  expect(served.nodes.every((node) => node.isConnected)).toBe(true);
};

/** Leaves the leaf and comes back to it. */
const expectRoutes = async (
  served: ServedPage,
  router: UIRouterLit,
): Promise<void> => {
  await router.stateService.go('shell');
  await vi.waitFor(() => {
    expect(text(served)).toBe('shell hello');
  });
  await router.stateService.go('shell.detail');
  await vi.waitFor(() => {
    expect(text(served)).toBe('shell hello leaf');
  });
};

beforeAll(async () => {
  const documents = await commands.renderSsr([path], 'register-upgrade');

  for (const level of ['warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((message: string) => {
      logged.push(`${level}: ${message}`);
    });
  }

  // One page for each boot: an element upgrades at `define` once.
  pages.push(
    servePage(documents[path] ?? ''),
    servePage(documents[path] ?? ''),
  );

  definedBefore.push(
    customElements.get('ui-router'),
    customElements.get('ui-view'),
  );

  await import('../register.js');
});

afterAll(() => {
  for (const { container } of pages) container.remove();
  vi.restoreAllMocks();
});

describe('register, run on a page that is already parsed', () => {
  it('upgrades the served page without giving it a router', async () => {
    expect(definedBefore).toEqual([undefined, undefined]);
    expect(pages.map(({ nodes }) => nodes.map((n) => n.localName))).toEqual([
      ['ui-router', 'ui-view', 'h1', 'ui-view', 'p'],
      ['ui-router', 'ui-view', 'h1', 'ui-view', 'p'],
    ]);

    for (const served of pages) expectAsleep(served);

    // One for each of the two views on each page, which wait longer than a task for their app.
    await vi.waitFor(() => {
      expect(logged).toHaveLength(4);
    });
  });

  it('leaves the page to bootstrap(), which hands it the app’s router', async () => {
    const served = pages[0];
    const { makeRouter, page } = await import('./register-upgrade-fixture.js');
    const { bootstrap } = await import('../client.js');
    const router = makeRouter();
    router.urlService.url(path);
    expectAsleep(served);

    const result = await bootstrap(router, served.container, page(router));

    expect(result.error).toBeUndefined();
    expect(result.outcome).toBe('adopted');
    expect(result.signature).toBe('matched');
    expect(
      [...result.views].map(([name, { outcome }]) => [name, outcome]),
    ).toEqual([
      ['$default', 'adopted'],
      ['$default.$default', 'adopted'],
    ]);
    expectAwake(served, router);
    await expectRoutes(served, router);
    router.dispose();
  });

  it('leaves the page to an app that assigns, starts and hydrates by hand', async () => {
    const served = pages[1];
    const { makeRouter, page } = await import('./register-upgrade-fixture.js');
    const { hydrateRoot } = await import('../client.js');
    const router = makeRouter();
    expectAsleep(served);

    served.host.uiRouter = router;
    router.urlService.url(path);
    router.start();
    await vi.waitFor(() => {
      expect(router.globals.current.name).toBe('shell.detail');
    });

    expect(hydrateRoot(served.container, page(router))).toBeTruthy();
    await vi.waitFor(() => {
      expectAwake(served, router);
    });
    await expectRoutes(served, router);
    router.dispose();
  });

  it('warns of the wait and of nothing else', () => {
    expect(logged).toEqual(
      Array.from({ length: 4 }, () => expect.stringContaining(stillAsleep)),
    );
    expect(logged.every((line) => line.startsWith('warn: '))).toBe(true);
  });
});
