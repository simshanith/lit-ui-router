import { afterEach, describe, expect, it } from 'vitest';
import { html, LitElement } from 'lit';
import { customElement } from 'lit/decorators.js';
import { UIRouterLit, UIRouterLitElement } from 'lit-ui-router/runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';

import { appendParentFirst } from '@tools/happy-dom/append.ts';
import {
  routerGo,
  testStates,
  waitForUpdate,
} from '@tools/lit-test-env/router.ts';
import {
  RouterSignalController,
  type RouterSignalControllerOptions,
} from '../../router-signal-controller.js';

@customElement('runtime-router-host')
class RuntimeRouterHost extends LitElement {
  route?: RouterSignalController<string | undefined>;
  selections = 0;

  follow(options?: RouterSignalControllerOptions<string | undefined>): void {
    this.route = new RouterSignalController(
      this,
      (route) => {
        this.selections++;

        return route.current.get()?.name;
      },
      options,
    );
  }

  render() {
    return html`${this.route?.value}`;
  }
}

async function routerAt(state: string): Promise<UIRouterLit> {
  const router = new UIRouterLit();
  router.plugin(memoryLocationPlugin);
  testStates.forEach((declaration) =>
    router.stateRegistry.register({ ...declaration }),
  );
  await routerGo(router, state);

  return router;
}

const text = (host: RuntimeRouterHost) => host.renderRoot.textContent;

/** The mounted host renders `a`, follows a navigation, and lets go once removed. */
async function followsUntilRemoved(
  host: RuntimeRouterHost,
  router: UIRouterLit,
): Promise<void> {
  await waitForUpdate(host);
  expect(text(host)).toBe('a');

  await routerGo(router, 'b', { id: '1' });
  await waitForUpdate(host);
  expect(host.route?.value).toBe('b');
  expect(text(host)).toBe('b');

  host.remove();
  const { selections } = host;
  await routerGo(router, 'a');
  expect(host.route?.value).toBe('b');
  expect(host.selections).toBe(selections);
}

describe('RouterSignalController on a lit-ui-router/runtime router', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('follows a router given directly', async () => {
    const router = await routerAt('a');
    const host = new RuntimeRouterHost();
    host.follow({ router });
    expect(host.route?.value).toBe('a');

    document.body.append(host);
    await followsUntilRemoved(host, router);
  });

  it('follows the router a function returns, on each connect', async () => {
    const router = await routerAt('a');
    const host = new RuntimeRouterHost();
    let current = router;
    host.follow({ router: () => current });
    expect(host.route?.value).toBe('a');

    document.body.append(host);
    await followsUntilRemoved(host, router);

    current = await routerAt('b.child');
    document.body.append(host);
    await waitForUpdate(host);
    expect(text(host)).toBe('b.child');
  });

  it('moves to the router setRouter hands it', async () => {
    const first = await routerAt('b');
    const router = await routerAt('a');
    const host = new RuntimeRouterHost();
    host.follow({ router: first });
    document.body.append(host);
    await waitForUpdate(host);
    expect(text(host)).toBe('b');

    host.route?.setRouter(router);
    await routerGo(first, 'b.child', { id: '1' });
    await followsUntilRemoved(host, router);
  });

  it('finds the router of the enclosing <ui-router>', async () => {
    const router = await routerAt('a');
    const host = new RuntimeRouterHost();
    host.follow();
    expect(host.route?.value).toBeUndefined();

    const provider = new UIRouterLitElement();
    provider.uiRouter = router;
    appendParentFirst(document.body, provider, host);
    await followsUntilRemoved(host, router);
  });
});
