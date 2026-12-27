import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { ContextConsumer } from '@lit/context';
import { UIRouter } from '@uirouter/core';
import { html, LitElement } from 'lit';

import {
  contextRequestEventName,
  ContextRequestEvent,
  provideRouter,
  requestRouter,
  routerContext,
} from '../context.js';
import type { ContextCallback, ContextRouter } from '../context.js';
import { noUnsubscribe } from '../no-unsubscribe.js';
import { setDefaultRouterFactory } from '../router-hooks.js';
import { RouterSubscribers, subscribeRouter } from '../router-subscription.js';
import { UIRouterLitElement, UiView } from '../view.js';

// Nothing here loads a router entry, so <ui-router> creates a placeholder only when a test asks for one.
let placeholder: ContextRouter | undefined;

// SAFETY: createDefaultRouter() returns undefined itself while no entry registered a factory
setDefaultRouterFactory(() => placeholder!);

class HeldRouterElement extends UIRouterLitElement {}

customElements.define('test-held-ui-router', HeldRouterElement);

class HeldView extends UiView {}

customElements.define('test-held-ui-view', HeldView);

class HeldConsumer extends LitElement {
  readonly answers: ContextRouter[] = [];

  readonly consumer = new ContextConsumer(this, {
    context: routerContext,
    subscribe: true,
    callback: (router) => this.answers.push(router),
  });
}

customElements.define('test-held-consumer', HeldConsumer);

describe('a <ui-router> with no router yet', () => {
  const routers: UIRouter[] = [];

  const createRouter = (): ContextRouter => {
    const router = new UIRouter();
    routers.push(router);

    // SAFETY: these specs hand the router on without reading it
    return router as ContextRouter;
  };

  /** A connected, updated <ui-router>, inside `parent`. */
  const mount = async (
    parent: Element = document.body,
  ): Promise<HeldRouterElement> => {
    const routerEl = new HeldRouterElement();
    parent.append(routerEl);
    await routerEl.updateComplete;

    return routerEl;
  };

  const child = (parent: Element): HTMLElement =>
    parent.appendChild(document.createElement('div'));

  const subscribe = (target: EventTarget) => {
    const callback = vi.fn<ContextCallback<ContextRouter>>();
    requestRouter(target, { subscribe: true, callback });

    return callback;
  };

  const assign = async (
    routerEl: HeldRouterElement,
  ): Promise<ContextRouter> => {
    const router = createRouter();
    routerEl.uiRouter = router;
    await routerEl.updateComplete;

    return router;
  };

  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    placeholder = undefined;
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
    document.body.replaceChildren();

    while (routers.length) routers.pop()?.dispose();
  });

  it('answers a subscriber once when its router arrives, and not on a later swap', async () => {
    const routerEl = await mount();
    const callback = subscribe(child(routerEl));
    expect(callback).not.toHaveBeenCalled();

    const router = await assign(routerEl);
    expect(callback.mock.calls).toEqual([[router, noUnsubscribe]]);
    expect(warn).not.toHaveBeenCalled();

    await assign(routerEl);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls).toEqual([
      [expect.stringContaining('different uiRouter'), routerEl],
    ]);
  });

  it('answers a subscriber that asks again before the router reaches the others once', async () => {
    const routerEl = await mount();
    const other = subscribe(child(routerEl));
    const consumer = new HeldConsumer();
    routerEl.append(consumer);

    const router = createRouter();
    routerEl.uiRouter = router;
    // Asks again, with the same callback, before <ui-router> updates.
    child(routerEl).append(consumer);
    expect(consumer.answers).toEqual([router]);
    expect(other).not.toHaveBeenCalled();

    await routerEl.updateComplete;
    expect(consumer.answers).toEqual([router]);
    expect(other.mock.calls).toEqual([[router, noUnsubscribe]]);
  });

  it('answers a consumer that reconnected while held once', async () => {
    const routerEl = await mount();
    const consumer = new HeldConsumer();
    routerEl.append(consumer);
    child(routerEl).append(consumer);

    const router = await assign(routerEl);

    expect(consumer.answers).toEqual([router]);
  });

  it('drops a subscription that ended while held', async () => {
    const routerEl = await mount();
    const target = child(routerEl);
    const dropped = vi.fn();
    const kept = vi.fn();
    subscribeRouter(target, dropped).unsubscribe!();
    subscribeRouter(target, kept);

    const router = await assign(routerEl);

    expect(kept.mock.calls).toEqual([[router, true]]);
    expect(dropped).not.toHaveBeenCalled();
  });

  describe('whose subscriber left it while held', () => {
    let routerEl: HeldRouterElement;
    let other: HeldRouterElement;
    let otherPlaceholder: ContextRouter;
    let stayed: ReturnType<typeof subscribe>;

    /** `routerEl` gets its router, then `other` does. */
    const assignBoth = async (): Promise<ContextRouter> => {
      const router = await assign(routerEl);
      expect(stayed.mock.calls).toEqual([[router, noUnsubscribe]]);

      return assign(other);
    };

    beforeEach(async () => {
      routerEl = await mount();
      stayed = subscribe(child(routerEl));
      placeholder = createRouter();
      other = await mount();
      otherPlaceholder = placeholder;
      placeholder = undefined;
    });

    it('answers it nowhere when it was removed, or moved without asking again', async () => {
      const removed = child(routerEl);
      const onRemoved = subscribe(removed);
      const moved = child(routerEl);
      const onMoved = subscribe(moved);
      removed.remove();
      other.append(moved);

      await assignBoth();

      expect(onRemoved).not.toHaveBeenCalled();
      expect(onMoved).not.toHaveBeenCalled();
    });

    it('leaves a raw subscriber that asked again to the other <ui-router>', async () => {
      const target = child(routerEl);
      const callback = vi.fn<ContextCallback<ContextRouter>>();
      requestRouter(target, { subscribe: true, callback });
      other.append(target);
      requestRouter(target, { subscribe: true, callback });

      const otherRouter = await assignBoth();

      expect(callback.mock.calls.map(([value]) => value)).toEqual([
        otherPlaceholder,
        otherRouter,
      ]);
    });

    it('leaves a ContextConsumer to the other <ui-router>', async () => {
      const consumer = new HeldConsumer();
      routerEl.append(consumer);
      other.append(consumer);

      const otherRouter = await assignBoth();

      expect(consumer.answers).toEqual([otherPlaceholder, otherRouter]);
    });

    it('does not call one that dropped its latest subscription', async () => {
      const target = child(routerEl);
      const answers: ContextRouter[] = [];
      let unsubscribe: (() => void) | undefined;

      const callback: ContextCallback<ContextRouter> = (router, drop) => {
        answers.push(router);
        unsubscribe = drop;
      };

      requestRouter(target, { subscribe: true, callback });
      other.append(target);
      requestRouter(target, { subscribe: true, callback });
      await assign(routerEl);
      unsubscribe!();
      await assign(other);

      expect(answers).toEqual([otherPlaceholder]);
    });

    it('leaves one that moved under a nested provider to that provider', async () => {
      const nested = child(routerEl);
      const nestedRouter = createRouter();
      const target = child(routerEl);
      const callback = vi.fn<ContextCallback<ContextRouter>>();
      requestRouter(target, { subscribe: true, callback });
      provideRouter(nested, nestedRouter);
      nested.append(target);
      requestRouter(target, { subscribe: true, callback });

      await assignBoth();

      expect(callback.mock.calls.map(([value]) => value)).toEqual([
        nestedRouter,
      ]);
    });
  });

  it('answers in the order the requests came in', async () => {
    const routerEl = await mount();
    const order: string[] = [];

    const ask = (name: string, target: Element) =>
      requestRouter(target, {
        subscribe: true,
        callback: () => order.push(name),
      });

    // Asked in the reverse of tree order.
    const last = child(routerEl);
    const middle = routerEl.insertBefore(document.createElement('p'), last);
    const first = routerEl.insertBefore(document.createElement('p'), middle);
    ask('last', last);
    ask('middle', middle);
    ask('first', first);

    await assign(routerEl);

    expect(order).toEqual(['last', 'middle', 'first']);
  });

  it('answers a subscriber that asks again after the router was cleared', async () => {
    const routerEl = await mount();
    const target = child(routerEl);
    const before = subscribe(target);
    const first = await assign(routerEl);
    routerEl.uiRouter = undefined;
    await routerEl.updateComplete;
    const after = subscribe(target);

    const second = await assign(routerEl);

    expect(before.mock.calls).toEqual([[first, noUnsubscribe]]);
    expect(after.mock.calls).toEqual([[second, noUnsubscribe]]);
  });

  it('keeps holding when a placeholder subscriber clears the router it is handed', async () => {
    placeholder = createRouter();
    const routerEl = await mount();
    requestRouter(child(routerEl), {
      subscribe: true,
      callback: (router) => {
        if (router !== placeholder) routerEl.uiRouter = undefined;
      },
    });
    routerEl.uiRouter = undefined;
    await routerEl.updateComplete;
    const callback = subscribe(child(routerEl));

    await assign(routerEl);
    expect(routerEl.uiRouter).toBeUndefined();
    expect(callback).not.toHaveBeenCalled();

    const router = await assign(routerEl);

    expect(callback.mock.calls).toEqual([[router, noUnsubscribe]]);
  });

  it('holds a subscriber while its router is null, and hands any other request the null', async () => {
    const routerEl = await mount();
    // SAFETY: the type has no null; an untyped caller can still assign one
    const none = null as never;
    routerEl.uiRouter = none;
    await routerEl.updateComplete;
    const target = child(routerEl);
    const callback = subscribe(target);
    expect(callback).not.toHaveBeenCalled();
    expect(requestRouter(target)).toBeNull();

    const router = await assign(routerEl);

    expect(callback.mock.calls).toEqual([[router, noUnsubscribe]]);
  });

  describe('around a <ui-view>', () => {
    const mountView = async (parent: Element): Promise<HeldView> => {
      const view = new HeldView();
      view.append(document.createElement('a'));

      parent.append(view);
      await view.updateComplete;

      return view;
    };

    const createRoutedRouter = async (): Promise<ContextRouter> => {
      const { createTestRouter, routerGo } = await import('./test-utils.js');

      const router = createTestRouter([
        { name: 'home', url: '/home', component: () => html`<p>Home</p>` },
      ]);

      routers.push(router);
      await routerGo(router, 'home');

      return router;
    };

    it('answers a subscriber in the fallback set that asked while parked', async () => {
      const routerEl = await mount();
      const view = new HeldView();
      const link = view.appendChild(document.createElement('a'));
      routerEl.append(view);
      // Parked from connect until the first render.
      expect(link.isConnected).toBe(false);
      const callback = subscribe(link);
      await view.updateComplete;

      const router = await assign(routerEl);

      expect(callback.mock.calls).toEqual([[router, noUnsubscribe]]);
    });

    /** Gives a view a router of its own, which it takes as it reconnects, and parks its fallback set. */
    const routeView = async (
      view: HeldView,
      router: ContextRouter,
    ): Promise<void> => {
      const parent = view.parentElement!;
      view.remove();
      view.uiRouter = router;
      parent.append(view);
      await vi.waitFor(() => expect(view.textContent).toContain('Home'));
    };

    it('answers a subscriber in the fallback set that was parked while held', async () => {
      const routerEl = await mount();
      const view = await mountView(routerEl);
      const link = view.querySelector('a')!;
      expect(link.isConnected).toBe(true);
      const callback = subscribe(link);
      const router = await createRoutedRouter();
      await routeView(view, router);
      expect(link.isConnected).toBe(false);
      expect(callback).not.toHaveBeenCalled();

      routerEl.uiRouter = router;
      await routerEl.updateComplete;

      expect(callback.mock.calls).toEqual([[router, noUnsubscribe]]);
    });

    it('gives a subscriber under a view with another router neither router', async () => {
      const routerEl = await mount();
      const callback = subscribe(child(routerEl));
      const view = await mountView(routerEl);
      const inside = subscribe(view.querySelector('a')!);
      await routeView(view, await createRoutedRouter());

      const router = await assign(routerEl);

      expect(callback.mock.calls).toEqual([[router, noUnsubscribe]]);
      expect(inside).not.toHaveBeenCalled();
    });

    it('moves the view to its router before it answers a subscriber held inside', async () => {
      placeholder = createRouter();
      const routerEl = await mount();
      const view = await mountView(routerEl);
      expect(view.uiRouter).toBe(placeholder);
      routerEl.uiRouter = undefined;
      await routerEl.updateComplete;
      const target = child(routerEl);
      const callback = subscribe(target);
      view.append(target);

      const router = await assign(routerEl);

      expect(view.uiRouter).toBe(router);
      expect(callback.mock.calls).toEqual([[router, noUnsubscribe]]);
    });
  });

  it('keeps its subscribers through a disconnect', async () => {
    const routerEl = await mount();
    const callback = subscribe(child(routerEl));
    routerEl.remove();
    document.body.append(routerEl);

    const router = await assign(routerEl);

    expect(callback.mock.calls).toEqual([[router, noUnsubscribe]]);
  });

  it('keeps a subscriber from an outer provider, and lets any other request through to it', async () => {
    const outer = child(document.body);
    const outerRouter = createRouter();
    provideRouter(outer, outerRouter);
    const reachedOuter: Event[] = [];
    outer.addEventListener(
      contextRequestEventName,
      (event) => reachedOuter.push(event),
      true,
    );
    const target = child(await mount(outer));
    // SAFETY: mount() put the element there
    const inner = target.parentElement as HeldRouterElement;

    const callback = subscribe(target);
    expect(callback).not.toHaveBeenCalled();
    const once = vi.fn<ContextCallback<ContextRouter>>();
    expect(requestRouter(target, { callback: once })).toBe(outerRouter);

    const router = await assign(inner);

    expect(callback.mock.calls).toEqual([[router, noUnsubscribe]]);
    expect(once).toHaveBeenCalledTimes(1);
    expect(requestRouter(target)).toBe(router);
  });

  it('answers with a placeholder that arrives first, then once more with the router', async () => {
    const routerEl = await mount();
    const consumer = new HeldConsumer();
    routerEl.append(consumer);
    const target = child(routerEl);
    const callback = subscribe(target);

    placeholder = createRouter();
    routerEl.remove();
    document.body.append(routerEl);
    await routerEl.updateComplete;
    expect(routerEl.uiRouter).toBe(placeholder);
    expect(callback).toHaveBeenCalledTimes(1);

    const router = await assign(routerEl);

    expect(callback.mock.calls.map(([value]) => value)).toEqual([
      placeholder,
      router,
    ]);
    expect(consumer.answers.filter((value) => value === router)).toHaveLength(
      1,
    );
  });
});

describe('RouterSubscribers.hold', () => {
  // SAFETY: nothing here reads the router
  const router = new UIRouter() as ContextRouter;

  const collect = async (): Promise<void> => {
    setFlagsFromString('--expose-gc');
    // SAFETY: the flag above adds gc() to every new context
    const gc = runInNewContext('gc') as () => void;

    // A WeakRef holds its target until the job that made it ends.
    await new Promise((resolve) => {
      setTimeout(resolve);
    });
    gc();
  };

  let subscribers: RouterSubscribers;
  let answered: string[];

  beforeEach(() => {
    subscribers = new RouterSubscribers();
    answered = [];
  });

  afterAll(() => router.dispose());

  /** Holds a request whose callback closes over its requester. */
  const hold = (name: string) => {
    const requester = {
      name,
      dispatchEvent: (event: Event) => {
        subscribers.answer(event, router, false);

        return true;
      },
    };

    const event = Object.assign(
      new ContextRequestEvent(
        routerContext,
        () => answered.push(requester.name),
        true,
      ),
      { contextTarget: requester },
    );

    subscribers.hold(event);

    return requester;
  };

  it('does not keep a requester alive', async () => {
    const kept = hold('kept');
    const dropped = new WeakRef(hold('dropped'));
    await collect();

    expect(dropped.deref()).toBeUndefined();
    subscribers.answerHeld(router, false);
    expect(answered).toEqual([kept.name]);
  });

  it('forgets collected requesters as more ask, in order', async () => {
    const kept: ReturnType<typeof hold>[] = [];

    for (let round = 0; round < 10; round++) {
      kept.push(hold(`kept ${round}`));

      for (let i = 0; i < 100; i++) hold('dropped');
      await collect();
    }

    // Of 1010 held.
    expect(subscribers['requesters'].length).toBeLessThan(200);
    subscribers.answerHeld(router, false);
    expect(answered).toEqual(kept.map(({ name }) => name));
  });
});
