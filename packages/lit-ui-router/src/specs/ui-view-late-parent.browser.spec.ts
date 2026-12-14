import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { html } from 'lit';
import { ContextProvider } from '@lit/context';

import { routerContext } from '../context.js';
import type { UIRouterLit } from '../core.js';
import { UiView } from '../ui-view.js';
import type { UIRouterLitElement } from '../ui-router.js';
import '../ui-router.register.js';
import '../ui-view.register.js';
import type { LitStateDeclaration } from '../interface.js';
import {
  createTestRouter,
  routerGo,
  tick,
  waitForUpdate,
} from './test-utils.js';

// Browser-only: real engines connect parent-first, so a nested view meets its enclosing view first only when that view's tag is defined late.

const states: LitStateDeclaration[] = [
  {
    name: 'shell',
    url: '/shell',
    component: () => html`<h1>Shell</h1>`,
  },
  {
    name: 'shell.detail',
    url: '/detail',
    views: { nested: { component: () => html`<h2>Detail</h2>` } },
  },
];

/** A provider that counts the requests it answers and the subscriptions it holds. */
class CountingProvider extends ContextProvider<typeof routerContext> {
  requests = 0;

  get subscriberCount(): number {
    return this.subscriptions.size;
  }

  override addCallback(
    ...args: Parameters<ContextProvider<typeof routerContext>['addCallback']>
  ): void {
    this.requests++;
    super.addCallback(...args);
  }
}

describe('a <ui-view> whose enclosing view is defined after it', () => {
  let container: HTMLElement;
  let routers: UIRouterLit[];

  /** a started router sitting on `shell.detail` */
  const startedRouter = async (): Promise<UIRouterLit> => {
    const router = createTestRouter(states);
    routers.push(router);
    router.start();
    await routerGo(router, 'shell.detail');

    return router;
  };

  beforeEach(() => {
    routers = [];
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(async () => {
    container.remove();
    await tick();
    routers.forEach((router) => router.dispose());
  });

  it.each(['ui-router', 'provider'] as const)(
    'registers under that view after a router swap, under a %s',
    async (kind) => {
      const tag = `test-late-view-${kind}`;
      let provider: CountingProvider | undefined;
      let uiRouter: UIRouterLitElement | undefined;
      let host: HTMLElement;

      if (kind === 'provider') {
        host = container.appendChild(document.createElement('div'));
        provider = new CountingProvider(host, {
          context: routerContext,
          initialValue: createTestRouter(states),
        });
        routers.push(provider.value);
      } else {
        uiRouter = container.appendChild(document.createElement('ui-router'));
        host = uiRouter;
        await waitForUpdate(uiRouter);
      }

      // the lit-part marker stands for server output the enclosing view will hydrate
      host.innerHTML = `<${tag} id="outer"><!--lit-part--><ui-view id="nested" name="nested"></ui-view><!--/lit-part--></${tag}>`;
      const nested = host.querySelector<UiView>('#nested')!;
      await waitForUpdate(nested);

      customElements.define(tag, class extends UiView {});
      const outer = host.querySelector<UiView>('#outer')!;
      await waitForUpdate(outer);

      expect(nested.uiViewData?.fqn).toBe('nested');

      const router = await startedRouter();
      const requests = provider?.requests;

      provider?.setValue(router);

      if (uiRouter) {
        uiRouter.uiRouter = router;
        await waitForUpdate(uiRouter);
      }

      await waitForUpdate(outer);
      await waitForUpdate(nested);
      await tick();

      expect(outer.uiRouter).toBe(router);
      expect(nested.uiRouter).toBe(router);
      expect(nested.isConnected).toBe(true);
      expect(nested.uiViewData?.fqn).toBe('$default.nested');
      expect(nested.uiViewData?.creationContext?.name).toBe('shell');
      expect(router.viewService.available()).toEqual([
        '$default',
        '$default.nested',
      ]);

      if (provider) {
        expect(provider.requests).toBe(requests);
        expect(provider.subscriberCount).toBe(1);
      }
    },
  );
});
