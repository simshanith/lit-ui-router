// Shared by the core and runtime browser specs: a page whose elements come from lit-ui-router/view, so <ui-router> has no router until the app assigns one.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { html, LitElement } from 'lit';
import type { TemplateResult } from 'lit';

import { requestRouter, withRouterSync } from '../context.js';
import type { ContextRouter } from '../context.js';
import { SrefStatusController } from '../sref-status-controller.js';
import { srefHref } from '../sref-href.js';
import { TransitionController } from '../transition-controller.js';
import { UIRouterLitElement, UiView } from '../view.js';

/** What a page needs of either package's router. */
export interface LateApp {
  /** Either package's `UIRouterLit`. */
  router: object;
  /** Goes to a state, and resolves once its views have rendered. */
  go: (name: string) => Promise<void>;
}

/** The page's header: every way an element outside a <ui-view> asks for the router. */
class AppNav extends LitElement {
  readonly transitions = new TransitionController(this);

  readonly status = new SrefStatusController(this, { state: 'shell.detail' });

  readonly answers: (ContextRouter | undefined)[] = [];

  override connectedCallback(): void {
    super.connectedCallback();
    requestRouter(this, {
      subscribe: true,
      callback: (router) => {
        this.answers.push(router);
        this.requestUpdate();
      },
    });
  }

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    const name = this.transitions.current?.name;

    return html`<a href=${srefHref('shell.detail')}
      >${name || 'none'}|${this.status.active ? 'active' : 'inactive'}</a
    >`;
  }
}

interface PageContent {
  nav: string | null | undefined;
  href: string | null | undefined;
  view: string | null | undefined;
}

/** The page as served: its nav is not defined yet. */
class Page {
  readonly host = document.createElement('div');

  readonly navTag: string;

  constructor(name: string) {
    this.navTag = `late-nav-${name}`;
    this.host.innerHTML = `<ui-router><${this.navTag}></${this.navTag}><ui-view></ui-view></ui-router>`;
    document.body.append(this.host);
  }

  get routerEl(): UIRouterLitElement {
    return this.host.querySelector<UIRouterLitElement>('ui-router')!;
  }

  get nav(): AppNav {
    return this.host.querySelector<AppNav>(this.navTag)!;
  }

  defineNav(): void {
    customElements.define(this.navTag, class extends AppNav {});
  }

  /** What a reader of the page sees. */
  read(): PageContent {
    const link = this.nav.querySelector('a');

    return {
      nav: link?.textContent,
      href: link?.getAttribute('href'),
      view: this.host.querySelector('.view')?.textContent,
    };
  }
}

/** A task: past microtasks, and past the directives' deferred seek. */
const task = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 20);
  });

const timings = {
  'its nav in an earlier chunk than its router': task,
  'its nav and router in one task': undefined,
};

/** `load` imports the router's entry, which gives a later <ui-router> its placeholder. */
export const describeLateRouter = (
  load: () => Promise<() => LateApp>,
): void => {
  customElements.define('ui-router', UIRouterLitElement);
  customElements.define('ui-view', UiView);

  const cases = Object.entries(timings).map(([timing, pause], i) => ({
    timing,
    pause,
    // Connected before any entry with a router loads, so without a placeholder.
    late: new Page(`late-${i}`),
    placeholder: () => new Page(`placeholder-${i}`),
  }));

  // Connected with the pages above, and never given a router.
  const waiting = new Page('waiting');

  let createApp: () => LateApp;

  beforeAll(async () => {
    createApp = await load();
  });

  const boot = async (page: Page, pause?: () => Promise<void>) => {
    const { routerEl } = page;
    await routerEl.updateComplete;
    const app = createApp();
    // SAFETY: <ui-router> and the page drive either router structurally
    const router = app.router as ContextRouter;
    const warn = vi.spyOn(console, 'warn');

    page.defineNav();
    await pause?.();
    routerEl.uiRouter = router;
    await routerEl.updateComplete;
    router.start();
    await app.go('shell.detail');
    await task();

    const swapped = warn.mock.calls.filter(([message]) =>
      String(message).includes('different uiRouter'),
    );

    warn.mockRestore();
    expect(swapped).toEqual([]);

    return { router, go: app.go };
  };

  it.each([
    { name: 'no router', page: () => waiting },
    { name: 'a placeholder', page: () => new Page('scoped') },
  ])(
    'reads no router but its own while <ui-router> has $name',
    async ({ page: open }) => {
      const page = open();
      const { routerEl, host } = page;
      await routerEl.updateComplete;
      const own = routerEl.uiRouter;
      // SAFETY: the page reads either router structurally
      const scoped = createApp().router as ContextRouter;
      await scoped.stateService.go('shell');
      page.defineNav();
      const { nav } = page;

      const read = () => ({
        router: nav.transitions.router,
        current: nav.transitions.current?.name || 'none',
        includes: nav.transitions.includes('shell'),
        transition: nav.transitions.transition,
        status: nav.status.router,
      });

      expect(withRouterSync(scoped, read)).toEqual({
        router: own,
        current: 'none',
        includes: false,
        transition: undefined,
        status: own,
      });

      host.remove();
      own?.dispose();
      scoped.dispose();
    },
  );

  describe.each(cases)('$timing', ({ pause, late, placeholder }) => {
    it.each([
      { name: 'no router', page: () => late, first: [] },
      { name: 'a placeholder', page: placeholder, first: ['placeholder'] },
    ])(
      'follows the router that <ui-router> gets after $name',
      async ({ page: open, first }) => {
        const page = open();
        const before = page.routerEl.uiRouter;
        expect(before === undefined).toBe(!first.length);

        const { router, go } = await boot(page, pause);
        const { nav } = page;

        expect(page.read()).toEqual({
          nav: 'shell.detail|active',
          href: router.stateService.href('shell.detail'),
          view: 'Detail',
        });
        expect(nav.transitions.router).toBe(router);
        expect(nav.status.router).toBe(router);
        // The app's router once, after the placeholder if there was one.
        expect(nav.answers).toEqual([...first.map(() => before), router]);

        await go('shell');
        await nav.updateComplete;
        expect(page.read()).toMatchObject({
          nav: 'shell|inactive',
          view: 'Shell',
        });

        page.host.remove();
        before?.dispose();
        router.dispose();
      },
    );
  });
};
