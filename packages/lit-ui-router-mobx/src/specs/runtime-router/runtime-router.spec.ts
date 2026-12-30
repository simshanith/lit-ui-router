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
  RouterReactionController,
  type RouterReactionControllerOptions,
} from '../../router-reaction-controller.js';

@customElement('runtime-router-host')
class RuntimeRouterHost extends LitElement {
  route?: RouterReactionController<string | undefined>;
  selections = 0;

  follow(options?: RouterReactionControllerOptions<string | undefined>): void {
    this.route = new RouterReactionController(
      this,
      (route) => {
        this.selections++;

        return route.current?.name;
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

/** The mounted host renders `a`, follows a navigation, lets go once removed, and catches up when `reconnect` mounts it again. */
async function followsWhileConnected(
  host: RuntimeRouterHost,
  router: UIRouterLit,
  reconnect: () => void,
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

  reconnect();
  await waitForUpdate(host);
  expect(text(host)).toBe('a');
}

describe('RouterReactionController on a lit-ui-router/runtime router', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('follows a router given directly', async () => {
    const router = await routerAt('a');
    const host = new RuntimeRouterHost();
    host.follow({ router });
    expect(host.route?.value).toBeUndefined();

    const mount = () => document.body.append(host);
    mount();
    await followsWhileConnected(host, router, mount);
  });

  it('finds the router of the enclosing <ui-router>', async () => {
    const router = await routerAt('a');
    const host = new RuntimeRouterHost();
    host.follow();
    expect(host.route?.value).toBeUndefined();

    const provider = new UIRouterLitElement();
    provider.uiRouter = router;
    appendParentFirst(document.body, provider, host);
    await followsWhileConnected(host, router, () => provider.append(host));
  });
});
