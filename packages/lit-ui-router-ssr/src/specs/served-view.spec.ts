// The element half of the seam: what a served `<ui-view>` does between the
// server's markup arriving and an adopter taking it.
import { html, noChange, nothing } from 'lit';
import { memoryLocationPlugin } from '@uirouter/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { provideContext } from 'lit-ui-router/context';
import { UIRouterLit, uiSref } from 'lit-ui-router/pure';
import { getByText } from '@testing-library/dom';
import type { LitElement } from 'lit';
import type { LitStateDeclaration, UiView } from 'lit-ui-router/pure';

import { adoptUiViewContext } from '../adopt-context.js';
import type { AdoptableView } from '../adopt-context.js';
import {
  warnDeferredNeverWoken,
  warnDeferredWithoutClient,
} from '../dev-warn.js';
import {
  findSlotPair,
  markSlotless,
  recordSlotPart,
  servedPair,
} from '../served-slot.js';
import { dropHeldRender, heldElement } from '../served-view.js';
import type { ServedUiView } from '../served-view.js';
import '../register.js';

/** The `<ui-view>` these specs drive: core's element with the served half on it. */
type View = ServedUiView;

/** `document.createElement`, typed as the class `lit-ui-router-ssr/register` defined. */
// SAFETY: `lit-ui-router-ssr/register` defines `ui-view` as the served class.
const makeView = (): View => document.createElement('ui-view') as View;

const tick = (ms = 0): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const waitForUpdate = async (element: LitElement): Promise<void> => {
  await element.updateComplete;
  await tick();
};

const createTestRouter = (states: LitStateDeclaration[] = []): UIRouterLit => {
  const router = new UIRouterLit();
  router.plugin(memoryLocationPlugin);

  for (const state of states) router.stateRegistry.register(state);

  return router;
};

const routerGo = async (router: UIRouterLit, state: string): Promise<void> => {
  await router.stateService.go(state);
  await tick();
};

describe('the served <ui-view>', () => {
  let container: HTMLElement;
  let router: UIRouterLit;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
  });

  afterEach(() => {
    container.remove();
    vi.restoreAllMocks();
  });

  const homeStates: LitStateDeclaration[] = [
    {
      name: 'home',
      url: '/home',
      component: () => html`<div class="home-content">Home</div>`,
    },
  ];

  // A render's nodes between the part markers that render wrote, opaque to the element.
  const heldMarkup =
    '<!--lit-part vXOrb1NPBFc=-->' +
    '<div class="wrap"><p class="held">held</p></div>' +
    '<ui-view defer-hydration><p class="nested">nested</p></ui-view>' +
    '<!--/lit-part-->';

  /** Parses a deferred `<ui-view>` inside a connected `<ui-router>`, the way the document arrives. */
  function mountHeld(
    attributes = 'defer-hydration',
    markup = heldMarkup,
  ): View {
    const uiRouterEl = document.createElement('ui-router');
    uiRouterEl.uiRouter = router;
    container.append(uiRouterEl);
    uiRouterEl.innerHTML = `<ui-view ${attributes}>${markup}</ui-view>`;

    return uiRouterEl.querySelector<View>('ui-view')!;
  }

  /** Mounts one view under a `<ui-router>`, parent first, the way an upgrade order allows. */
  async function setupRouter(
    states: LitStateDeclaration[],
    options: { configure?: (view: View) => void; start?: boolean } = {},
  ): Promise<{ uiRouterEl: HTMLElementTagNameMap['ui-router']; uiView: View }> {
    router = createTestRouter(states);
    const uiRouterEl = document.createElement('ui-router');
    uiRouterEl.uiRouter = router;
    container.append(uiRouterEl);
    const uiView = makeView();
    options.configure?.(uiView);
    uiRouterEl.append(uiView);
    await waitForUpdate(uiRouterEl);
    await waitForUpdate(uiView);

    if (options.start !== false) {
      router.start();
      await tick();
    }

    return { uiRouterEl, uiView };
  }

  // `defer-hydration` is lit's own attribute: @lit-labs/ssr writes it on every
  // nested custom element, and a `<ui-view>` carrying it holds server content
  // between part markers, behind whatever the author wrote ahead of them.
  describe('the slot the enclosing render reaches', () => {
    it('answers with noChange, so that render leaves this view alone', () => {
      expect(makeView().renderLight()).toBe(noChange);
    });
  });

  describe('sleeping under defer-hydration', () => {
    // Nothing wakes these views, so each warns that it is still asleep.
    beforeEach(() => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    it('should capture authored hold content when the attribute is absent', async () => {
      const { uiView } = await setupRouter([], {
        configure: (el) => {
          el.innerHTML = '<p class="hold">hold</p>';
        },
        start: false,
      });

      // Taken as the fallback set: the authored <p> stands in the light DOM as
      // itself, past the render's markers, and the hold render adds nothing over it.
      expect(uiView.render()).toBe(nothing);
      expect(uiView.querySelectorAll('p.hold')).toHaveLength(1);
      expect(uiView.firstElementChild!.className).toBe('hold');
    });

    it('should read the attribute the parser wrote, before connect', async () => {
      router = createTestRouter([]);
      const uiRouterEl = document.createElement('ui-router');
      uiRouterEl.uiRouter = router;
      container.appendChild(uiRouterEl);
      // Parsed with the attribute already on it, the way server output arrives.
      uiRouterEl.innerHTML =
        '<ui-view defer-hydration><p class="server">server</p></ui-view>';
      const uiView = uiRouterEl.querySelector<View>('ui-view')!;
      await waitForUpdate(uiView);

      expect(uiView.deferHydration).toBe(true);
      // Capture waits for the wake, so nothing is taken while the view sleeps.
      expect(uiView.render()).toMatchObject({ strings: ['<slot></slot>'] });
      expect(uiView.querySelector('p.server')).not.toBeNull();
    });

    it('should not capture anything while the attribute is present', async () => {
      const { uiView } = await setupRouter([], {
        configure: (el) => {
          el.setAttribute('defer-hydration', '');
          el.innerHTML = '<p class="server">server</p>';
        },
        start: false,
      });

      expect(uiView.deferHydration).toBe(true);

      // A sleeping view holds its children as they stand, whoever wrote them:
      // the capture is the wake's, and the hold render is the bare slot template.
      expect(uiView['fallback']).toBeUndefined();
      expect(uiView.render()).toMatchObject({ strings: ['<slot></slot>'] });
      const server = uiView.querySelector('p.server')!;
      expect(server.parentElement).toBe(uiView);
      expect(uiView.firstElementChild).toBe(server);
    });

    it('should not run any update while the attribute is present', async () => {
      router = createTestRouter([]);
      const uiView = mountHeld();
      const before = [...uiView.childNodes];

      await tick();

      expect(uiView.hasUpdated).toBe(false);
      expect([...uiView.childNodes]).toEqual(before);
    });
  });

  describe('waking from defer-hydration', () => {
    it('should re-register on the provided router when the attribute is removed', async () => {
      // No router on <ui-router>, so it provides a placeholder of its own and
      // the view registers against that — the prerendered upgrade order.
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const uiRouterEl = document.createElement('ui-router');
      const uiView = makeView();
      uiView.setAttribute('defer-hydration', '');
      container.appendChild(uiRouterEl);
      uiRouterEl.appendChild(uiView);
      await waitForUpdate(uiView);

      router = createTestRouter([
        {
          name: 'home',
          url: '/home',
          component: () => html`<div class="home-content">Home</div>`,
        },
      ]);
      uiRouterEl.uiRouter = router;

      uiView.removeAttribute('defer-hydration');
      await waitForUpdate(uiView);

      expect(uiView.deferHydration).toBe(false);
      expect(uiView.uiRouter).toBe(router);

      router.start();
      await tick();

      await routerGo(router, 'home');
      await waitForUpdate(uiView);

      expect(uiView.querySelector('.home-content')).not.toBeNull();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(
          'nothing answered its adoptUiViewContext request',
        ),
        uiView,
      );
    });

    it('should re-seek before a first update, where lit records no old value', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const uiRouterEl = document.createElement('ui-router');
      const uiView = makeView();
      uiView.setAttribute('defer-hydration', '');
      container.appendChild(uiRouterEl);
      uiRouterEl.appendChild(uiView);

      router = createTestRouter([
        {
          name: 'home',
          url: '/home',
          component: () => html`<div class="home-content">Home</div>`,
        },
      ]);
      uiRouterEl.uiRouter = router;
      // Same task as the connect: the wake update is the view's first update.
      uiView.removeAttribute('defer-hydration');
      await waitForUpdate(uiView);

      expect(uiView.deferHydration).toBe(false);
      expect(uiView.uiRouter).toBe(router);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(
          'nothing answered its adoptUiViewContext request',
        ),
        uiView,
      );
    });

    it('should leave a view already registered on the real router alone', async () => {
      const { uiView } = await setupRouter([
        { name: 'home', url: '/home', component: () => html`<div>Home</div>` },
      ]);

      const registerUIView = vi.spyOn(router.viewService, 'registerUIView');

      uiView.setAttribute('defer-hydration', '');
      await waitForUpdate(uiView);
      uiView.removeAttribute('defer-hydration');
      await waitForUpdate(uiView);

      expect(registerUIView).not.toHaveBeenCalled();
      expect(uiView.uiRouter).toBe(router);
      expect(router.viewService.available()).toHaveLength(1);
    });

    it('should hand the woken view to an adopter, re-sought and unrendered', async () => {
      // The nested view in heldMarkup is never woken, so it warns that it is still asleep.
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      // No router on <ui-router>, so it provides a placeholder of its own and
      // the view registers against that — the prerendered upgrade order.
      const uiRouterEl = document.createElement('ui-router');
      container.appendChild(uiRouterEl);
      uiRouterEl.innerHTML = `<ui-view defer-hydration>${heldMarkup}</ui-view>`;
      const uiView = uiRouterEl.querySelector('ui-view')!;
      await waitForUpdate(uiView);

      router = createTestRouter(homeStates);
      uiRouterEl.uiRouter = router;

      let seenRouter: unknown;
      let seenHasUpdated: boolean | undefined;
      let seenHeld: Element | null = null;

      const adopt = vi.fn((view: AdoptableView) => {
        // SAFETY: only a waking `<ui-view>` requests the adopter.
        const woken = view as UiView;
        seenRouter = woken.uiRouter;
        seenHasUpdated = woken.hasUpdated;
        seenHeld = view.querySelector('p.held');
      });

      const uninstall = provideContext(container, adoptUiViewContext, adopt);

      try {
        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);
      } finally {
        uninstall();
      }

      expect(adopt).toHaveBeenCalledTimes(1);
      expect(adopt.mock.calls[0]?.[0]).toBe(uiView);
      // The re-seek runs first, so the adopter renders against the real router.
      expect(seenRouter).toBe(router);
      // And it runs before this update's render, so the adopter owns that render.
      expect(seenHasUpdated).toBe(false);
      // The held nodes are still there for the adopter to take.
      expect(seenHeld).not.toBeNull();
    });

    it('should keep its held nodes for the adopter when it reconnects after the wake is queued', async () => {
      // The nested view in heldMarkup is never woken, so it warns that it is still asleep.
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const uiRouterEl = document.createElement('ui-router');
      container.appendChild(uiRouterEl);
      uiRouterEl.innerHTML = `<ui-view defer-hydration>${heldMarkup}</ui-view>`;
      const uiView = uiRouterEl.querySelector('ui-view')!;
      await waitForUpdate(uiView);

      router = createTestRouter(homeStates);
      uiRouterEl.uiRouter = router;

      let seenHeld: Element | null = null;
      let seenNested: Element | null = null;

      const adopt = vi.fn((view: AdoptableView) => {
        seenHeld = view.querySelector('p.held');
        seenNested = view.querySelector('ui-view');
      });

      const uninstall = provideContext(container, adoptUiViewContext, adopt);

      try {
        // Detach, wake, re-attach in one task: the connect runs before the queued update.
        uiView.remove();
        uiView.removeAttribute('defer-hydration');
        uiRouterEl.append(uiView);
        await waitForUpdate(uiView);
      } finally {
        uninstall();
      }

      expect(adopt).toHaveBeenCalledTimes(1);
      expect(adopt.mock.calls[0]?.[0]).toBe(uiView);
      // The reconnect must not sweep the served nodes aside as authored hold content.
      expect(seenHeld).not.toBeNull();
      expect(seenNested).not.toBeNull();
      expect(uiView.querySelector('p.held')).not.toBeNull();
      expect(uiView.querySelector('.home-content')).toBeNull();
    });

    it('should stay asleep when it is detached before the wake update flushes', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const uiRouterEl = document.createElement('ui-router');
      container.appendChild(uiRouterEl);
      uiRouterEl.innerHTML = `<ui-view defer-hydration>${heldMarkup}</ui-view>`;
      const uiView = uiRouterEl.querySelector('ui-view')!;
      // Microtasks only: a task boundary here is the never-woken check, a different case.
      await uiView.updateComplete;

      router = createTestRouter(homeStates);
      uiRouterEl.uiRouter = router;
      const registerUIView = vi.spyOn(router.viewService, 'registerUIView');

      let seenHeld: Element | null = null;
      let seenParent: unknown;

      const adopt = vi.fn((view: AdoptableView) => {
        seenHeld = view.querySelector('p.held');
        seenParent = view.parentElement;
      });

      const uninstall = provideContext(container, adoptUiViewContext, adopt);
      const held = uiView.querySelector('p.held');

      try {
        // Wake, then detach the enclosing subtree in the same task: the queued update runs detached.
        uiView.removeAttribute('defer-hydration');
        uiRouterEl.remove();
        await waitForUpdate(uiView);

        expect(adopt).not.toHaveBeenCalled();
        expect(uiView.querySelector('p.held')).toBe(held);
        expect(uiView.hasUpdated).toBe(false);
        expect(warn).not.toHaveBeenCalled();
        expect(registerUIView).not.toHaveBeenCalled();

        container.appendChild(uiRouterEl);
        await waitForUpdate(uiView);
      } finally {
        uninstall();
        warn.mockRestore();
      }

      expect(adopt).toHaveBeenCalledTimes(1);
      expect(adopt.mock.calls[0]?.[0]).toBe(uiView);
      expect(seenHeld).toBe(held);
      expect(seenParent).toBe(uiRouterEl);
      expect(uiView.uiRouter).toBe(router);
    });

    it('should not request an adopter again on a later update', async () => {
      // The nested view in heldMarkup is never woken, so it warns that it is still asleep.
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      router = createTestRouter(homeStates);
      const uiView = mountHeld();
      const adopt = vi.fn();
      const uninstall = provideContext(container, adoptUiViewContext, adopt);

      try {
        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);
        expect(adopt).toHaveBeenCalledTimes(1);

        router.start();
        await routerGo(router, 'home');
        await waitForUpdate(uiView);

        expect(adopt).toHaveBeenCalledTimes(1);
        expect(uiView.hasUpdated).toBe(true);
      } finally {
        uninstall();
      }
    });

    it('should not reach a provider installed off the path it requests on', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const elsewhere = document.createElement('div');
      container.appendChild(elsewhere);
      const adopt = vi.fn();
      const uninstall = provideContext(elsewhere, adoptUiViewContext, adopt);

      try {
        router = createTestRouter(homeStates);
        const uiView = mountHeld();

        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);

        expect(adopt).not.toHaveBeenCalled();
        expect(uiView.querySelector('p.held')).toBeNull();
      } finally {
        uninstall();
        warn.mockRestore();
      }
    });

    it('should stop being answered once the provider is uninstalled', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const adopt = vi.fn();
      const uninstall = provideContext(container, adoptUiViewContext, adopt);
      uninstall();

      try {
        router = createTestRouter(homeStates);
        const uiView = mountHeld();

        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);

        expect(adopt).not.toHaveBeenCalled();
        expect(uiView.querySelector('p.held')).toBeNull();
      } finally {
        warn.mockRestore();
      }
    });

    it('should drop the held nodes and warn when nothing answers', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        router = createTestRouter(homeStates);
        router.start();
        await routerGo(router, 'home');
        // Mounted and woken in one task: a task asleep is the never-woken check, a different case.
        const uiView = mountHeld();
        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);

        // Dropped, not rendered over: a cold render on top would double them.
        expect(uiView.querySelector('p.held')).toBeNull();
        expect(uiView.querySelector('ui-view')).toBeNull();
        expect(uiView.querySelector('.home-content')).not.toBeNull();
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0]?.[0]).toBe(
          'lit-ui-router-ssr: this <ui-view> woke from defer-hydration and nothing answered its adoptUiViewContext request, so its held nodes were dropped and it rendered cold. Provide an adopter before the wake.',
        );
      } finally {
        warn.mockRestore();
      }
    });

    it('should drop the held render and keep the authored nodes ahead of it', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        router = createTestRouter(homeStates);
        router.start();
        await routerGo(router, 'home');

        const uiView = mountHeld(
          'defer-hydration',
          `<p class="hold">hold</p>${heldMarkup}`,
        );

        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);

        // The held render goes whole: an authored node ahead of it is no reason to keep it.
        expect(uiView.querySelector('p.held')).toBeNull();
        expect(uiView.querySelector('ui-view')).toBeNull();
        expect(uiView.querySelector('.home-content')).not.toBeNull();

        // And what stood ahead of it is the fallback set, parked while a component renders.
        // SAFETY: the fallback this markup authors is a lone `<p>`.
        const fallbackNodes = uiView['fallbackNodes'] as Element[];
        expect(fallbackNodes).toHaveLength(1);
        expect(fallbackNodes[0].className).toBe('hold');
        expect(uiView['fallbackParked']).toBe(true);
        expect(fallbackNodes[0].parentNode).toBe(uiView['fallback']);
        expect(uiView.querySelectorAll('p.hold')).toHaveLength(0);

        expect(warn).toHaveBeenCalledTimes(1);
      } finally {
        warn.mockRestore();
      }
    });

    describe('in a shadow root whose host hydrated no slot part', () => {
      /** Wakes one view in a plain shadow root, in the task that parses it. */
      const wakeInShadow = async (markup: string): Promise<View> => {
        router = createTestRouter(homeStates);
        router.start();
        await routerGo(router, 'home');
        const uiRouterEl = document.createElement('ui-router');
        uiRouterEl.uiRouter = router;
        const host = document.createElement('div');
        uiRouterEl.append(host);
        container.append(uiRouterEl);
        const shadow = host.attachShadow({ mode: 'open' });
        shadow.innerHTML = `<ui-view defer-hydration>${markup}</ui-view>`;
        const uiView = shadow.querySelector<View>('ui-view')!;
        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);

        return uiView;
      };

      it('should keep every child as the fallback set, bindings included, when nothing answers', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const uiView = await wakeInShadow(
          '<!--lit-part--><p class="bound">bound</p><!--/lit-part-->',
        );

        expect(warn).not.toHaveBeenCalled();
        expect(uiView.querySelector('.home-content')).not.toBeNull();
        expect(uiView.querySelector('.bound')).toBeNull();
        expect(uiView['fallback']?.querySelector('.bound')).not.toBeNull();
      });

      it('should still drop a render whose prefixed markers it holds', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const uiView = await wakeInShadow(
          '<!--lit-part--><!--served:lit-part--><p class="held">held</p><!--served:/lit-part--><!--/lit-part-->',
        );

        expect(warn).toHaveBeenCalledTimes(1);
        expect(uiView.querySelector('.home-content')).not.toBeNull();
        expect(uiView.querySelector('.held')).toBeNull();
        expect(uiView['fallback']?.querySelector('.held') ?? null).toBeNull();
      });
    });
  });

  describe('never waking from defer-hydration', () => {
    /** Served output with no nested view, so one sleeping element is one warning. */
    const servedMarkup =
      '<!--lit-part vXOrb1NPBFc=-->' +
      '<p class="held">held</p>' +
      '<!--/lit-part-->';

    const asleepMessage =
      'lit-ui-router-ssr: this <ui-view> is still asleep after the task it connected in, because nothing removed defer-hydration. ' +
      'It renders nothing and holds the served markup as it stands. ' +
      'Usual causes: a clone of a served view, which copies the attribute but not the hydrate walk that clears it, ' +
      'and a document whose hydrate walk threw before reaching this view or never ran. ' +
      'Hydrate the document, or remove defer-hydration from the clone.';

    /** The never-woken calls only: waking without an adopter warns on the same channel. */
    function asleepWarnings(warn: {
      mock: { calls: unknown[][] };
    }): unknown[][] {
      return warn.mock.calls.filter((call) => call[0] === asleepMessage);
    }

    it('should warn once when nothing ever removes the attribute', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        router = createTestRouter(homeStates);
        const uiView = mountHeld('defer-hydration', servedMarkup);

        await tick();

        expect(asleepWarnings(warn)).toHaveLength(1);
        expect(asleepWarnings(warn)[0]?.[1]).toBe(uiView);
        expect(uiView.hasUpdated).toBe(false);

        await tick();

        expect(asleepWarnings(warn)).toHaveLength(1);
      } finally {
        warn.mockRestore();
      }
    });

    it('should stay quiet under node when NODE_ENV is production', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        router = createTestRouter(homeStates);
        mountHeld('defer-hydration', servedMarkup);

        await tick();

        expect(warn).not.toHaveBeenCalled();
      } finally {
        warn.mockRestore();
        vi.unstubAllEnvs();
      }
    });

    it('should warn for a clone of a served view the walk already passed', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const adopt = vi.fn();
      const uninstall = provideContext(container, adoptUiViewContext, adopt);

      try {
        router = createTestRouter(homeStates);
        const uiView = mountHeld('defer-hydration', servedMarkup);
        // SAFETY: a `<ui-view>` clones through the same registered class.
        const clone = uiView.cloneNode(true) as View;
        // The walk wakes the served view in the task it connected in, and never sees the clone.
        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);

        container.appendChild(clone);
        await tick();

        expect(adopt).toHaveBeenCalledTimes(1);
        expect(clone.deferHydration).toBe(true);
        expect(clone.hasUpdated).toBe(false);
        expect(asleepWarnings(warn)).toHaveLength(1);
        expect(asleepWarnings(warn)[0]?.[1]).toBe(clone);
      } finally {
        uninstall();
        warn.mockRestore();
      }
    });

    it('should not warn for a view the walk wakes in the same task', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const adopt = vi.fn();
      const uninstall = provideContext(container, adoptUiViewContext, adopt);

      try {
        router = createTestRouter(homeStates);
        const uiView = mountHeld('defer-hydration', servedMarkup);
        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);

        expect(adopt).toHaveBeenCalledTimes(1);
        expect(asleepWarnings(warn)).toHaveLength(0);
      } finally {
        uninstall();
        warn.mockRestore();
      }
    });

    it('should not warn for a view detached at the check and woken on its re-attach', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const adopt = vi.fn();
      const uninstall = provideContext(container, adoptUiViewContext, adopt);

      try {
        router = createTestRouter(homeStates);
        const uiView = mountHeld('defer-hydration', servedMarkup);
        const uiRouterEl = uiView.parentElement!;
        uiView.remove();

        await tick();

        expect(asleepWarnings(warn)).toHaveLength(0);

        // Back in the document and woken in that same task, the way the pin wakes it.
        uiRouterEl.appendChild(uiView);
        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);

        expect(adopt).toHaveBeenCalledTimes(1);
        expect(asleepWarnings(warn)).toHaveLength(0);
      } finally {
        uninstall();
        warn.mockRestore();
      }
    });
  });

  describe('the router a sleeping view holds', () => {
    it('should keep the router the app assigned to a sleeping view', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        // No router on <ui-router>, so it provides a placeholder the view latches at connect.
        const uiRouterEl = document.createElement('ui-router');
        const uiView = makeView();
        uiView.setAttribute('defer-hydration', '');
        container.appendChild(uiRouterEl);
        uiRouterEl.appendChild(uiView);
        await waitForUpdate(uiView);
        expect(uiView.uiRouter).toBe(uiRouterEl.uiRouter);

        router = createTestRouter(homeStates);
        // The app hands this view its own router; <ui-router> keeps the placeholder.
        uiView.uiRouter = router;
        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);

        expect(uiView.uiRouter).toBe(router);
        expect(router.viewService.available()).toContain('$default');

        router.start();
        await routerGo(router, 'home');
        await waitForUpdate(uiView);

        expect(uiView.querySelector('.home-content')).not.toBeNull();
      } finally {
        warn.mockRestore();
      }
    });
  });

  describe('capturing hold content at the wake', () => {
    const holdStates: LitStateDeclaration[] = [
      ...homeStates,
      { name: 'blank', url: '/blank' },
    ];

    // The nested view in heldMarkup is never woken, so it warns that it is still asleep.
    beforeEach(() => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    it('should capture a deferred view’s authored content without parking it', async () => {
      router = createTestRouter(holdStates);
      const uiView = mountHeld('defer-hydration', '<p class="hold">hold</p>');
      const hold = uiView.querySelector('p.hold')!;

      // Asleep: the document keeps showing what the server drew.
      await uiView.updateComplete;
      expect(uiView.hasUpdated).toBe(false);
      expect(uiView.querySelector('p.hold')).toBe(hold);

      const adopt = vi.fn();
      const uninstall = provideContext(container, adoptUiViewContext, adopt);

      try {
        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);

        expect(adopt).toHaveBeenCalledTimes(1);
        expect(uiView.querySelector('p.hold')).toBe(hold);

        router.start();
        await routerGo(router, 'home');
        await waitForUpdate(uiView);

        expect(uiView.querySelector('p.hold')).toBeNull();
        expect(uiView.querySelector('.home-content')).not.toBeNull();

        await routerGo(router, 'blank');
        await waitForUpdate(uiView);

        expect(uiView.querySelector('p.hold')).toBe(hold);
      } finally {
        uninstall();
      }
    });

    /** Wakes a deferred view under an adopter that takes nothing, so what it holds is what the capture saw. */
    async function wakeHolding(markup: string): Promise<View> {
      router = createTestRouter(holdStates);
      const uiView = mountHeld('defer-hydration', markup);
      const uninstall = provideContext(container, adoptUiViewContext, () => {});

      try {
        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);
      } finally {
        uninstall();
      }

      return uiView;
    }

    it('should capture nothing from a deferred view holding a render’s nodes', async () => {
      const uiView = await wakeHolding(heldMarkup);

      expect(uiView['fallback']).toBeUndefined();
      expect(uiView['fallbackNodes']).toHaveLength(0);
      expect(uiView.querySelector('p.held')).not.toBeNull();
    });

    it('should capture only what stands ahead of the render it holds', async () => {
      const uiView = await wakeHolding(`<p class="hold">hold</p>${heldMarkup}`);

      // SAFETY: the fallback this markup authors is a lone `<p>`.
      const fallbackNodes = uiView['fallbackNodes'] as Element[];
      expect(fallbackNodes.map((node) => node.className)).toEqual(['hold']);
      expect(uiView.querySelector('p.held')).not.toBeNull();
    });

    it('should capture nothing from a view holding another render’s prefixed markers', async () => {
      const uiView = await wakeHolding(
        '<!--served:lit-part--><p class="held">held</p><!--served:/lit-part-->',
      );

      expect(uiView['fallback']).toBeUndefined();
      expect(uiView['fallbackNodes']).toHaveLength(0);
    });

    it('should keep the fallback set it captured when it is re-deferred and woken again', async () => {
      const uiView = await wakeHolding(`<p class="hold">hold</p>${heldMarkup}`);
      const hold = uiView.querySelector('p.hold')!;
      const uiRouterEl = uiView.parentElement!;

      // Put back to sleep with content arriving in front of the set it already holds.
      uiView.remove();
      uiView.setAttribute('defer-hydration', '');
      uiView.insertAdjacentHTML('afterbegin', '<p class="late">late</p>');
      uiRouterEl.appendChild(uiView);

      const uninstall = provideContext(container, adoptUiViewContext, () => {});

      try {
        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);
      } finally {
        uninstall();
      }

      const fallbackNodes = uiView['fallbackNodes'];
      expect(fallbackNodes).toHaveLength(1);
      expect(fallbackNodes[0]).toBe(hold);
      expect(uiView.querySelectorAll('p.hold')).toHaveLength(1);
    });
  });

  describe('waking with authored hold content', () => {
    it('should keep it when nothing answers', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        router = createTestRouter(homeStates);

        // Hand-written and markerless: no render put these here, so they are not ours to drop.
        const uiView = mountHeld(
          'defer-hydration',
          '<p class="authored">authored</p>',
        );

        uiView.removeAttribute('defer-hydration');
        await waitForUpdate(uiView);

        expect(uiView.querySelector('p.authored')).not.toBeNull();
        expect(warn).toHaveBeenCalledTimes(1);
      } finally {
        warn.mockRestore();
      }
    });
  });
  describe('a relative link in its fallback', () => {
    it('resolves against the enclosing state once the view wakes', async () => {
      const { uiRouterEl } = await setupRouter([
        {
          name: 'nested',
          url: '/nested',
          component: () =>
            html`<!-- @ts-expect-error --><ui-view defer-hydration
                ><a ${uiSref('.child')}>Show the child</a></ui-view
              >`,
        },
        { name: 'nested.child', url: '/child' },
      ]);

      const uninstall = provideContext(container, adoptUiViewContext, () => {});

      try {
        await routerGo(router, 'nested');
        const inner = uiRouterEl.querySelector<View>('ui-view ui-view')!;

        // One macrotask: the link seeks its view before the wake.
        await tick();
        inner.removeAttribute('defer-hydration');
        await waitForUpdate(inner);

        expect(
          getByText(uiRouterEl, 'Show the child').getAttribute('href'),
        ).toBe('#/nested/child');
      } finally {
        uninstall();
      }
    });
  });
});

describe('the served view warnings under node with NODE_ENV=production', () => {
  it('raise nothing', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const view = makeView();

    warnDeferredWithoutClient(view);
    warnDeferredNeverWoken(view);

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    vi.unstubAllEnvs();
  });
});

describe('heldElement', () => {
  const holding = (markup: string): HTMLElement => {
    const host = document.createElement('div');
    host.innerHTML = markup;

    return host;
  };

  it('reads the first element after the render marker, past the author’s fallback', () => {
    const host = holding(
      '<p class="fallback"></p><!--lit-part BRUAAAUVAAA--><!--served:lit-part--><routed-card></routed-card>',
    );

    expect(heldElement(host)?.localName).toBe('routed-card');
  });

  it('reads nothing from a host that holds no render', () => {
    expect(heldElement(holding('<p class="fallback"></p>'))).toBeUndefined();
  });

  it('reads nothing from a slotless view, whatever its fallback holds', () => {
    const host = document.createElement('div');
    host.innerHTML = '<!--lit-part--><p></p><!--/lit-part-->';
    markSlotless(host);

    expect(heldElement(host)).toBeUndefined();
  });

  it('reads nothing from an empty render', () => {
    expect(
      heldElement(holding('<!--lit-part--><!--/lit-part-->')),
    ).toBeUndefined();
  });

  it('reads the element inside the recorded slot pair, past a preceding parent part', () => {
    const host = holding(
      '<!--lit-part--><a class="fallback">go</a><!--/lit-part-->' +
        '<!--lit-part BRUAAAUVAAA--><routed-card></routed-card><!--/lit-part-->' +
        '<p class="after">after</p>',
    );

    const comments = [...host.childNodes].filter(
      (node): node is Comment => node.nodeType === Node.COMMENT_NODE,
    );

    // SAFETY: minimal ChildPart shape (`startNode`, `endNode`) for slot lookup.
    recordSlotPart(host, {
      startNode: comments[2],
      endNode: comments[3],
    } as never);

    expect(heldElement(host)?.localName).toBe('routed-card');

    dropHeldRender(host);
    expect(host.querySelector('routed-card')).toBeNull();
    expect(host.querySelector('a.fallback')?.textContent).toBe('go');
    expect(host.querySelector('p.after')?.textContent).toBe('after');
  });
});

describe('the slot pair of a served element', () => {
  const holding = (markup: string): HTMLElement => {
    const host = document.createElement('div');
    host.innerHTML = markup;

    return host;
  };

  const markersOf = (host: Element): Comment[] =>
    [...host.childNodes].filter(
      (node): node is Comment => node.nodeType === Node.COMMENT_NODE,
    );

  /** Records a part spanning `startNode` to `endNode`, the two members the lookup reads. */
  const record = (
    host: Element,
    startNode: ChildNode,
    endNode: ChildNode | null,
  ): void => {
    // SAFETY: the lookup reads only the two nodes off a `ChildPart`.
    recordSlotPart(host, { startNode, endNode } as never);
  };

  it('closes on the marker balancing the opening one', () => {
    const host = holding(
      '<!--lit-part--><!--lit-part--><!--/lit-part--><!--/lit-part-->',
    );

    const [open, , , close] = markersOf(host);

    expect(findSlotPair(host)).toEqual({ open, close });
  });

  it('is missing where the opening marker is never closed', () => {
    const host = holding('<!--lit-part--><p>cut short</p>');
    const [open] = markersOf(host);

    expect(servedPair(host)).toBe(open);
    expect(findSlotPair(host)).toBeUndefined();

    record(host, open, null);

    expect(findSlotPair(host)).toBeUndefined();
  });

  it('closes a recorded part with no end of its own on the balancing marker', () => {
    const host = holding(
      '<!--lit-part--><!--/lit-part--><!--lit-part--><!--/lit-part-->',
    );

    const [, , open, close] = markersOf(host);
    record(host, open, null);

    expect(servedPair(host)).toBe(open);
    expect(findSlotPair(host)).toEqual({ open, close });
  });

  it('is missing once the recorded part has left the element', () => {
    const host = holding('<!--lit-part--><!--/lit-part-->');
    const [open, close] = markersOf(host);
    record(host, open, close);
    open.remove();

    expect(servedPair(host)).toBeUndefined();
    expect(findSlotPair(host)).toBeUndefined();
  });

  it('is missing where the recorded part opens on no served marker', () => {
    const host = holding('<!----><!--lit-part--><!--/lit-part-->');
    record(host, host.firstChild!, null);

    expect(servedPair(host)).toBeUndefined();
    expect(findSlotPair(host)).toBeUndefined();
  });

  it('is missing in a view marked slotless, whatever its fallback holds', () => {
    const host = holding('<!--lit-part--><!--/lit-part-->');
    markSlotless(host);

    expect(servedPair(host)).toBeUndefined();
    expect(findSlotPair(host)).toBeUndefined();
  });

  it('leaves the render of an element whose recorded pair is gone to the marker scan', () => {
    const host = holding(
      '<p class="fallback"></p><!--lit-part--><p class="held"></p>',
    );

    record(host, host.querySelector('.fallback')!, null);
    dropHeldRender(host);

    expect(host.querySelector('.fallback')).not.toBeNull();
    expect(host.querySelector('.held')).toBeNull();
  });
});
