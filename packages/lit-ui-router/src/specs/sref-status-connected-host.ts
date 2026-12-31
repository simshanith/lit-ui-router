// Shared by the lit-ui-router and lit-ui-router/runtime specs: a SrefStatusController constructed before, while and after its host is connected.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { html, LitElement, render } from 'lit';
import type { TemplateResult } from 'lit';

import type { UIRouterLit } from '../core.js';
import type { LitStateDeclaration } from '../interface.js';
import { srefHref } from '../sref-href.js';
import type { SrefStatusController } from '../sref-status-controller.js';
import { defer, routerGo, tick, waitForUpdate } from './test-utils.js';

/** What a spec takes from its entry. */
export interface StatusEntry {
  createRouter: () => UIRouterLit;
  SrefStatusController: typeof SrefStatusController;
}

class ConnectedHost extends LitElement {
  status?: SrefStatusController;

  override render(): TemplateResult {
    return html`<p>${this.status?.active ? 'active' : 'inactive'}</p>`;
  }

  get text(): string | null | undefined {
    return this.renderRoot.querySelector('p')?.textContent;
  }
}

/** Counts the hooks a controller holds on `router`: one of each while connected. */
const countListeners = (router: UIRouterLit) => {
  const live = { onStart: 0, onStatesChanged: 0 };

  const counted = (key: keyof typeof live, deregister: () => void) => {
    live[key]++;

    return () => {
      live[key]--;
      deregister();
    };
  };

  const { transitionService, stateRegistry } = router;
  const onStart = transitionService.onStart.bind(transitionService);
  const onStatesChanged = stateRegistry.onStatesChanged.bind(stateRegistry);

  vi.spyOn(transitionService, 'onStart').mockImplementation((...args) =>
    // SAFETY: hook registration returns its deregistration function
    counted('onStart', onStart(...args) as () => void),
  );
  vi.spyOn(stateRegistry, 'onStatesChanged').mockImplementation((listener) =>
    counted('onStatesChanged', onStatesChanged(listener)),
  );

  return live;
};

const NONE = { onStart: 0, onStatesChanged: 0 };

const ONE = { onStart: 1, onStatesChanged: 1 };

export const describeConnectedHost = (entry: StatusEntry): void => {
  customElements.define('test-connected-host', ConnectedHost);

  let router: UIRouterLit;
  let provider: HTMLElement;
  let warn: ReturnType<typeof vi.spyOn>;
  let gate = defer();

  const states: LitStateDeclaration[] = [
    { name: 'home', url: '/home' },
    {
      name: 'users',
      url: '/users',
      component: () => html`<test-connected-host></test-connected-host>`,
    },
    { name: 'users.detail', url: '/detail' },
    {
      name: 'slow',
      url: '/slow',
      resolve: [{ token: 'gate', resolveFn: () => gate.promise }],
    },
  ];

  beforeEach(async () => {
    gate = defer();
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    router = entry.createRouter();
    states.forEach((state) => router.stateRegistry.register(state));

    const uiRouter = document.createElement('ui-router');
    uiRouter.uiRouter = router;
    provider = uiRouter;
    document.body.append(uiRouter);
    await waitForUpdate(uiRouter);
    await routerGo(router, 'home');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
    await tick();
    router.dispose();
  });

  const connect = async (parent: Element, host = new ConnectedHost()) => {
    parent.append(host);
    await waitForUpdate(host);

    return host;
  };

  const constructed = {
    'before its host connects': async (parent: Element, watch: Watch) => {
      const host = new ConnectedHost();
      watch(host);

      return connect(parent, host);
    },
    'on a connected host': async (parent: Element, watch: Watch) => {
      const host = await connect(parent);
      watch(host);

      return host;
    },
    'on a removed host': async (parent: Element, watch: Watch) => {
      const host = await connect(parent);
      host.remove();
      watch(host);

      return connect(parent, host);
    },
  };

  type Watch = (host: ConnectedHost) => void;

  describe.each(Object.entries(constructed))('constructed %s', (_, mount) => {
    it.each(['passed explicitly', 'found by discovery'])(
      'follows a router %s, holding one set of listeners while connected',
      async (found) => {
        const explicit = found === 'passed explicitly';
        const parent = explicit ? document.body : provider;
        const live = countListeners(router);

        const host = await mount(parent, (target) => {
          target.status = new entry.SrefStatusController(target, {
            state: 'users',
            ...(explicit && { router }),
          });
        });

        const status = host.status!;

        expect(warn).not.toHaveBeenCalled();
        expect(live).toEqual(ONE);
        expect(status.router).toBe(router);

        await routerGo(router, 'users');
        await host.updateComplete;
        expect(status.exact).toBe(true);
        expect(host.text).toBe('active');

        host.remove();
        expect(live).toEqual(NONE);
        await routerGo(router, 'home');

        await connect(parent, host);
        expect(live).toEqual(ONE);
        expect(host.text).toBe('inactive');

        await routerGo(router, 'users');
        await host.updateComplete;
        expect(host.text).toBe('active');

        host.remove();
        expect(live).toEqual(NONE);
      },
    );
  });

  describe('with an explicit router, constructed on a connected host', () => {
    it('reports a transition already in flight', async () => {
      const host = await connect(document.body);
      const navigation = routerGo(router, 'slow');
      await tick();

      const status = new entry.SrefStatusController(host, {
        state: 'slow',
        router,
      });

      expect(status.entering).toBe(true);

      gate.resolve();
      await navigation;
      expect(status.entering).toBe(false);
      expect(status.exact).toBe(true);
    });

    it('resolves a relative state against the view it is in', async () => {
      const view = document.createElement('ui-view');
      provider.append(view);
      await waitForUpdate(view);
      await routerGo(router, 'users');
      await waitForUpdate(view);

      const host = view.querySelector<ConnectedHost>('test-connected-host')!;

      const status = new entry.SrefStatusController(host, {
        state: '.detail',
        router,
      });

      expect(status.targetStates.map((t) => t.name())).toEqual([
        'users.detail',
      ]);
      expect(status.active).toBe(false);

      await routerGo(router, 'users.detail');
      expect(status.exact).toBe(true);
    });

    it('follows the links of a container', async () => {
      const host = await connect(provider);
      const status = new entry.SrefStatusController(host, { router });

      const links = document.createElement('div');
      host.renderRoot.append(links);
      render(html`<a href=${srefHref('users')}>Users</a>`, links);
      await tick();
      expect(status.targetStates.map((t) => t.name())).toEqual(['users']);

      await routerGo(router, 'users');
      expect(status.exact).toBe(true);
    });
  });
};
