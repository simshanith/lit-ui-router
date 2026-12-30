import { afterEach, describe, expect, it } from 'vitest';
import { html, LitElement } from 'lit';
import { customElement } from 'lit/decorators.js';
import { UIRouterLit, UIRouterLitElement } from 'lit-ui-router/runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';

import { appendParentFirst } from '@tools/happy-dom/append.ts';
import {
  RouterRefController,
  type RouterRefControllerOptions,
} from '../router-ref-controller.js';
import { interrupted, recordingRuntime } from './effect-compat.js';
import { routerGo, testStates, waitForUpdate } from './test-utils.js';

@customElement('runtime-router-host')
class RuntimeRouterHost extends LitElement {
  readonly runtime = recordingRuntime();
  route?: RouterRefController<string | undefined>;

  follow(options: RouterRefControllerOptions<string | undefined> = {}): void {
    this.route = new RouterRefController(this, (route) => route.current?.name, {
      ...options,
      runtime: this.runtime,
    });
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
  await routerGo(router, 'a');
  expect(host.route?.value).toBe('b');

  const fibers = await Promise.all(host.runtime.fibers.map(interrupted));
  expect(fibers).not.toHaveLength(0);
  expect(fibers).not.toContain(false);
}

describe('RouterRefController on a lit-ui-router/runtime router', () => {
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

  it('follows the router a function returns', async () => {
    const router = await routerAt('a');
    const host = new RuntimeRouterHost();
    host.follow({ router: () => router });
    expect(host.route?.value).toBe('a');

    document.body.append(host);
    await followsUntilRemoved(host, router);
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
