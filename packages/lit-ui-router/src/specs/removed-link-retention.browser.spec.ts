import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { commands, server } from 'vitest/browser';
import { html, LitElement, nothing, render } from 'lit';
import type { TemplateResult } from 'lit';

import type { UIRouterLit } from '../core.js';
import type { LitStateDeclaration } from '../interface.js';
import { srefActiveClass } from '../sref-active.js';
import { srefHref } from '../sref-href.js';
import { uiSref } from '../ui-sref.js';
import { uiSrefActive } from '../ui-sref-active.js';
import '../ui-router.register.js';
import '../ui-view.register.js';

import { createTestRouter, routerGo, tick } from './test-utils.js';

declare global {
  var litElementHydrateSupport:
    | ((lit: { LitElement: typeof LitElement }) => void)
    | undefined;
}

declare module 'vitest/browser' {
  interface BrowserCommands {
    requestGC: () => Promise<void>;
  }
}

// @lit-labs/ssr-client patches lit 3's LitElement alone.
const lit3 = import.meta.env.VITE_EXPECT_LIT_MAJOR !== '2';

/** Pages opened and left in each case. */
const VISITS = 10;

/** WebKit may still hold the last page, with no link in it too; a router that keeps them holds all {@link VISITS}. */
const STRAY = server.browser === 'webkit' ? 1 : 0;

type Rendered = TemplateResult | typeof nothing;

const links: [string, () => Rendered][] = [
  ['srefHref', () => html`<a href=${srefHref('late')}>link</a>`],
  ['uiSref', () => html`<a ${uiSref('late')}>link</a>`],
  [
    'srefActiveClass',
    () =>
      html`<a class=${srefActiveClass({ state: 'away', activeClasses: ['on'] })}
        >link</a
      >`,
  ],
  [
    'uiSrefActive',
    () =>
      html`<a ${uiSrefActive({ state: 'away', activeClasses: ['on'] })}
        >link</a
      >`,
  ],
];

const noLink: (typeof links)[number] = ['no link', () => nothing];

/** The link under test, which every {@link LinkPage} renders. */
let link: () => Rendered;

/** Every {@link LinkPage} made since the test began. */
let opened: WeakRef<Element>[];

class LinkPage extends LitElement {
  constructor() {
    super();
    opened.push(new WeakRef(this));
  }

  override render(): Rendered {
    return link();
  }
}

customElements.define('link-page', LinkPage);

const states = (): LitStateDeclaration[] => [
  { name: 'page', url: '/page', component: LinkPage },
  { name: 'away', url: '/away', component: () => html`<p>away</p>` },
];

let root: HTMLElement;

let router: UIRouterLit;

/** Mounts a `<ui-router>`: on the test's router, or, with `own`, on the placeholder it makes itself. */
const mount = async (own = false): Promise<void> => {
  render(
    own
      ? html`<ui-router
          ><ui-view></ui-view>
          <main></main
        ></ui-router>`
      : html`<ui-router .uiRouter=${router}
          ><ui-view></ui-view>
          <main></main
        ></ui-router>`,
    root,
  );
  const element = root.querySelector('ui-router')!;
  await element.updateComplete;

  if (own) {
    router.dispose();
    router = element.uiRouter!;
    states().forEach((state) => router.stateRegistry.register(state));
  }

  await tick();
};

const survivors = async (): Promise<number> => {
  let alive = opened;

  for (let round = 0; round < 5 && alive.length; round++) {
    await tick();
    await commands.requestGC();
    alive = alive.filter((ref) => ref.deref());
  }

  return alive.length;
};

const hooks = (): number =>
  router.transitionService.getHooks('onStart').length +
  router.stateRegistry.listeners.length;

/** Expects no more than {@link STRAY} links' registrations, two each, on top of `before`. */
const expectHooksDropped = (before: number): Promise<void> =>
  expect
    .poll(async () => {
      // Firefox runs a collection's finalizers only at a later one
      await commands.requestGC();

      return hooks();
    })
    .toBeLessThanOrEqual(before + 2 * STRAY);

/** Gives a `<ui-router>` on its own router the app's, as an app that has one late does. */
const upgrade = async (): Promise<void> => {
  router.dispose();
  router = createTestRouter(states());
  const element = root.querySelector('ui-router')!;
  element.uiRouter = router;
  await element.updateComplete;
};

beforeAll(async () => {
  if (!lit3) return;
  await import('@lit-labs/ssr-client/lit-element-hydrate-support.js');

  // the module above sets the hook; the setup file loaded lit first, so nothing has called it
  globalThis.litElementHydrateSupport!({ LitElement });
});

beforeEach(() => {
  opened = [];
  router = createTestRouter(states());
  root = document.createElement('div');
  document.body.append(root);
});

afterEach(() => {
  root.remove();
  router.dispose();
});

/** Renders the link with lit's standalone `render()`, which is never told that its container left. */
const openStandalone = async (): Promise<HTMLElement> => {
  const page = document.createElement('section');
  root.querySelector('main')!.append(page);
  render(link(), page);
  await tick();

  return page;
};

const visitStandalone = async (): Promise<void> => {
  for (let visit = 0; visit < VISITS; visit++) {
    const page = await openStandalone();
    opened.push(new WeakRef(page));
    page.remove();
  }
};

const visitRouted = async (): Promise<void> => {
  for (let visit = 0; visit < VISITS; visit++) {
    await routerGo(router, 'page');
    await tick();
    await routerGo(router, 'away');
  }
};

const visits: [string, boolean, () => Promise<void>][] = [
  ['left by navigation, with the hydrate support', lit3, visitRouted],
  ["rendered by lit's standalone render()", true, visitStandalone],
];

const providers: [string, boolean][] = [
  ["the app's router", false],
  ["<ui-router>'s own router", true],
];

describe.each(providers)('on %s', (_provider, own) => {
  describe.each(visits)('pages %s', (_how, runs, visit) => {
    it.runIf(runs).each([noLink, ...links])(
      'are not kept in memory by %s',
      async (_name, rendered) => {
        link = rendered;
        await mount(own);
        const before = hooks();
        await visit();
        expect(opened).toHaveLength(VISITS);

        expect(await survivors()).toBeLessThanOrEqual(STRAY);
        await expectHooksDropped(before);
      },
    );
  });
});

/** An app's root element, whose hook makes its own router lead back to it. */
class AppRoot extends LitElement {
  readonly router = createTestRouter(states());

  constructor() {
    super();
    this.router.transitionService.onSuccess({}, () => {
      this.requestUpdate();
    });
  }

  override render(): TemplateResult {
    return html`<ui-router .uiRouter=${this.router}>${link()}</ui-router>`;
  }
}

customElements.define('app-root', AppRoot);

/** The same app without a root element: `render()` into a box its router's hook leads back to. */
const openBoxedApp = (): [HTMLElement, UIRouterLit] => {
  const app = document.createElement('div');
  const own = createTestRouter(states());
  own.transitionService.onSuccess({}, () => {
    app.title = 'arrived';
  });
  root.append(app);
  render(html`<ui-router .uiRouter=${own}>${link()}</ui-router>`, app);

  return [app, own];
};

const openAppRoot = (): [HTMLElement, UIRouterLit] => {
  const app = new AppRoot();
  root.append(app);

  return [app, app.router];
};

const apps: [string, boolean, () => [HTMLElement, UIRouterLit]][] = [
  ['with the hydrate support', lit3, openAppRoot],
  ["rendered by lit's standalone render()", true, openBoxedApp],
];

/** A function of its own: a loop's suspended frame would still hold the last app. */
const visitApp = async (
  open: () => [HTMLElement, UIRouterLit],
): Promise<void> => {
  const [app, own] = open();
  opened.push(new WeakRef(app));
  await tick();
  await routerGo(own, 'away');
  app.remove();
};

describe.each(apps)(
  'whole apps removed without router.dispose(), %s',
  (_how, runs, open) => {
    it.runIf(runs).each([noLink, ...links])(
      'are not kept in memory by %s',
      async (_name, rendered) => {
        link = rendered;

        for (let visit = 0; visit < VISITS; visit++) await visitApp(open);

        expect(await survivors()).toBeLessThanOrEqual(STRAY);
      },
    );
  },
);

/** Expects the link to follow its router: `late`, which an href names, to be registered, and `away`, which a class names, to be entered. */
const expectFollows = async (anchor: HTMLElement): Promise<void> => {
  const followed = (): boolean =>
    anchor.getAttribute('href') === '#/late' || anchor.classList.contains('on');

  expect(followed()).toBe(false);
  router.stateRegistry.register({ name: 'late', url: '/late' });
  await routerGo(router, 'away');
  await tick();
  expect(followed()).toBe(true);
};

describe.each(links)('a %s link that is still held', (_name, rendered) => {
  let page: HTMLElement;

  let anchor: HTMLElement;

  beforeEach(async () => {
    link = rendered;
    await mount();
    page = await openStandalone();
    anchor = page.querySelector('a')!;
  });

  const collect = async (): Promise<void> => {
    await tick();
    await commands.requestGC();
    await tick();
  };

  it('keeps every registration and follows its router after a collection', async () => {
    const held = hooks();
    await collect();
    // Firefox runs a collection's finalizers only at a later one
    await collect();
    expect(hooks()).toBe(held);
    await expectFollows(anchor);
  });

  it('follows its router while its page is removed', async () => {
    page.remove();
    await collect();
    await expectFollows(anchor);
  });

  it('follows its router once its page is brought back', async () => {
    page.remove();
    await collect();
    root.querySelector('main')!.append(page);
    await expectFollows(anchor);
  });
});

describe.each(links)(
  "a %s link that moves from <ui-router>'s own router to the app's",
  (_name, rendered) => {
    beforeEach(async () => {
      link = rendered;
      await mount(true);
    });

    it('is not kept in memory by the second', async () => {
      for (let page = 0; page < VISITS; page++)
        opened.push(new WeakRef(await openStandalone()));
      await upgrade();
      const held = hooks();
      expect(held).toBeGreaterThanOrEqual(VISITS);
      root.querySelector('main')!.replaceChildren();

      expect(await survivors()).toBeLessThanOrEqual(STRAY);
      await expectHooksDropped(held - VISITS);
    });

    it('follows the second after a collection on either', async () => {
      const page = await openStandalone();
      await commands.requestGC();
      await upgrade();
      await tick();
      await commands.requestGC();
      await expectFollows(page.querySelector('a')!);
    });
  },
);
