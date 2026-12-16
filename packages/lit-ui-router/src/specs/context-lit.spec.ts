import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  expectTypeOf,
  vi,
} from 'vitest';
import { html, LitElement, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { getByRole } from '@testing-library/dom';
import type { Transition } from '@uirouter/core';
import {
  consume,
  type Context,
  ContextConsumer,
  ContextProvider,
  ContextRoot,
  createContext,
} from '@lit/context';

import {
  provideRouter,
  requestRouter,
  routerContext,
  type RouterContextKey,
} from '../context.js';
import type { UIRouterLit } from '../core.js';
import { uiRouterContextEventName } from '../events.js';
import type { UiRouterContextEvent } from '../events.js';
import { noUnsubscribe } from '../no-unsubscribe.js';
import { srefHref } from '../sref-href.js';
import { TransitionController } from '../transition-controller.js';
import { UIRouterLitElement } from '../ui-router.js';
import { uiSref } from '../ui-sref.js';
import { uiSrefActive } from '../ui-sref-active.js';
import '../ui-router.register.js';
import '../ui-view.register.js';
import type { LitStateDeclaration } from '../interface.js';
import {
  createTestRouter,
  routerGo,
  tick,
  waitForUpdate,
} from './test-utils.js';

// Imports @lit/context itself; runs under test:lit2-compat too since it accepts @lit/reactive-element ^1.6.2 || ^2.1.0.

/** what a subscribing consumer was handed, call by call */
type SubscriptionCall = [UIRouterLit, (() => void) | undefined];

/** the decorator path: `@consume` on a plain field */
@customElement('test-lit-context-consumer')
class LitContextConsumer extends LitElement {
  @consume({ context: routerContext })
  uiRouter?: UIRouterLit;

  createRenderRoot() {
    return this;
  }

  render() {
    return html`<span class="router"
      >${this.uiRouter ? 'found' : 'missing'}</span
    >`;
  }
}

/** the controller path, asking for updates */
@customElement('test-lit-context-subscriber')
class LitContextSubscriber extends LitElement {
  readonly calls: SubscriptionCall[] = [];

  readonly consumer = new ContextConsumer(this, {
    context: routerContext,
    subscribe: true,
    callback: (value: UIRouterLit, unsubscribe?: () => void) => {
      this.calls.push([value, unsubscribe]);
    },
  });

  createRenderRoot() {
    return this;
  }

  render() {
    return html`<span class="subscriber"></span>`;
  }
}

/** a host watching transitions on whichever router it is handed */
@customElement('test-lit-context-transitions')
class LitContextTransitions extends LitElement {
  readonly transitions = new TransitionController(this);

  createRenderRoot() {
    return this;
  }
}

/** a host for one directive under test */
@customElement('test-lit-context-link')
class LitContextLink extends LitElement {
  template: () => TemplateResult = () => html``;

  createRenderRoot() {
    return this;
  }

  render() {
    return this.template();
  }
}

/** a routed class component that answers `uiCanExit` */
@customElement('test-lit-context-exit')
class LitContextExit extends LitElement {
  readonly exits: Transition[] = [];

  uiCanExit(trans: Transition) {
    this.exits.push(trans);

    return true;
  }

  createRenderRoot() {
    return this;
  }

  render() {
    return html`<h1>Exit</h1>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'test-lit-context-exit': LitContextExit;
    'test-lit-context-transitions': LitContextTransitions;
    'test-lit-context-link': LitContextLink;
    'test-lit-context-consumer': LitContextConsumer;
    'test-lit-context-subscriber': LitContextSubscriber;
  }
}

const states: LitStateDeclaration[] = [
  { name: 'home', url: '/home', component: () => html`<div>Home</div>` },
];

const otherStates: LitStateDeclaration[] = [
  { name: 'other', url: '/other', component: () => html`<h1>Other</h1>` },
  { name: 'third', url: '/third', component: () => html`<h1>Third</h1>` },
];

/** What a mounted router subscriber exposes: whether it shows the provided router sitting on `other`, and its removal. */
interface MountedCaller {
  follows: () => boolean;
  remove: () => void;
}

/** mounts one directive in a host element and reads it through its link */
const mountLink =
  (template: () => TemplateResult, follows: (link: HTMLElement) => boolean) =>
  async (parent: HTMLElement): Promise<MountedCaller> => {
    const element = document.createElement('test-lit-context-link');
    element.template = template;
    parent.appendChild(element);
    await waitForUpdate(element);
    await tick();
    const link = getByRole(element, 'link', { name: 'other' });

    return { follows: () => follows(link), remove: () => element.remove() };
  };

/** the router subscribers that kept no unsubscribe across a swap */
const callers: [string, (parent: HTMLElement) => Promise<MountedCaller>][] = [
  [
    'uiSref',
    mountLink(
      () => html`<a ${uiSref('other')}>other</a>`,
      (link) => link.getAttribute('href') === '#/other',
    ),
  ],
  [
    'srefHref',
    mountLink(
      () => html`<a href=${srefHref('other')}>other</a>`,
      (link) => link.getAttribute('href') === '#/other',
    ),
  ],
  [
    'uiSrefActive',
    mountLink(
      () =>
        html`<a
          href="/other"
          ${uiSrefActive({ state: 'other', activeClasses: ['active'] })}
          >other</a
        >`,
      (link) => link.classList.contains('active'),
    ),
  ],
  [
    'TransitionController',
    async (parent) => {
      const element = document.createElement('test-lit-context-transitions');
      parent.appendChild(element);
      await waitForUpdate(element);

      return {
        follows: () => element.transitions.current?.name === 'other',
        remove: () => element.remove(),
      };
    },
  ],
];

/** A provider that throws past a bound, so a re-request loop fails the spec instead of the heap. */
class BoundedProvider extends ContextProvider<typeof routerContext> {
  static readonly bound = 50;

  requests = 0;

  get subscriberCount(): number {
    return this.subscriptions.size;
  }

  /** What a host does when it has no router to provide any more. */
  empty(): void {
    // SAFETY: `setValue(undefined)` is reachable at runtime, outside the context's type
    this.setValue(undefined as never);
  }

  override addCallback(
    ...args: Parameters<ContextProvider<typeof routerContext>['addCallback']>
  ): void {
    if (++this.requests > BoundedProvider.bound) {
      throw new Error('the provider was asked for the router without end');
    }

    super.addCallback(...args);
  }
}

describe('lit-ui-router/context with @lit/context', () => {
  let container: HTMLElement;
  let router: UIRouterLit;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    router = createTestRouter(states);
  });

  afterEach(async () => {
    container.remove();
    await tick();
    router.dispose();
    await tick();
  });

  /** a `<ui-router>` holding the test router, connected and updated */
  async function mountRouterElement(): Promise<UIRouterLitElement> {
    const element = document.createElement('ui-router');
    element.uiRouter = router;
    container.appendChild(element);
    await waitForUpdate(element);

    return element;
  }

  describe('@consume', () => {
    it('gets the router from an ancestor <ui-router>', async () => {
      const uiRouter = await mountRouterElement();

      const consumer = document.createElement('test-lit-context-consumer');
      uiRouter.appendChild(consumer);
      await waitForUpdate(consumer);

      expect(consumer.uiRouter).toBe(router);
      expect(consumer.innerHTML).toContain('found');
    });

    it('leaves the field undefined when nothing provides the context', async () => {
      const consumer = document.createElement('test-lit-context-consumer');
      container.appendChild(consumer);
      await waitForUpdate(consumer);

      expect(consumer.uiRouter).toBeUndefined();
      expect(consumer.innerHTML).toContain('missing');
    });
  });

  describe('ContextConsumer with subscribe', () => {
    it('is called once with the router and an unsubscribe function', async () => {
      const uiRouter = await mountRouterElement();

      const subscriber = document.createElement('test-lit-context-subscriber');
      uiRouter.appendChild(subscriber);
      await waitForUpdate(subscriber);

      expect(subscriber.calls).toHaveLength(1);
      const [value, unsubscribe] = subscriber.calls[0];
      expect(value).toBe(router);
      expect(unsubscribe).toBeTypeOf('function');
      expect(subscriber.consumer.value).toBe(router);
    });

    it('survives the no-op unsubscribe the element hands back', async () => {
      const uiRouter = await mountRouterElement();

      const subscriber = document.createElement('test-lit-context-subscriber');
      uiRouter.appendChild(subscriber);
      await waitForUpdate(subscriber);

      // hostDisconnected calls it; nothing throws and no further call arrives
      subscriber.remove();
      await tick();

      expect(subscriber.calls).toHaveLength(1);
    });
  });

  describe('a ContextProvider with no <ui-router>', () => {
    /** the library's provider on a plain element, holding the test router */
    function provideFrom(
      host: HTMLElement,
      value: UIRouterLit = router,
    ): ContextProvider<typeof routerContext> {
      return new ContextProvider(host, {
        context: routerContext,
        initialValue: value,
      });
    }

    let others: UIRouterLit[];

    /** a started router sitting on `name` */
    async function routerAt(name: string): Promise<UIRouterLit> {
      const other = createTestRouter(otherStates);
      others.push(other);
      other.start();
      await routerGo(other, name);

      return other;
    }

    beforeEach(() => {
      others = [];
    });

    afterEach(async () => {
      await tick();
      others.forEach((other) => other.dispose());
    });

    it('satisfies seekRouter', () => {
      const host = document.createElement('div');
      container.appendChild(host);
      const provider = provideFrom(host);

      const seeker = document.createElement('div');
      host.appendChild(seeker);

      expect(provider.value).toBe(router);
      // eslint-disable-next-line typescript/no-deprecated -- the house ui-router-context path under test (#874)
      expect(UIRouterLitElement.seekRouter(seeker)).toBe(router);
    });

    it('lets a <ui-view> find its router and render', async () => {
      const host = document.createElement('div');
      container.appendChild(host);
      provideFrom(host);

      const uiView = document.createElement('ui-view');
      host.appendChild(uiView);
      await waitForUpdate(uiView);

      router.start();
      await routerGo(router, 'home');
      await waitForUpdate(uiView);

      expect(uiView.uiRouter).toBe(router);
      expect(uiView.innerHTML).toContain('Home');
    });

    describe('setValue with another router', () => {
      let host: HTMLElement;
      let provider: BoundedProvider;
      let uiView: HTMLElementTagNameMap['ui-view'];

      beforeEach(async () => {
        host = document.createElement('div');
        container.appendChild(host);
        provider = new BoundedProvider(host, {
          context: routerContext,
          initialValue: router,
        });
        uiView = document.createElement('ui-view');
        host.appendChild(uiView);
        await waitForUpdate(uiView);
      });

      it('costs no request', async () => {
        const other = await routerAt('other');
        const before = provider.requests;

        provider.setValue(other);

        expect(provider.requests).toBe(before);
        expect(provider.subscriberCount).toBe(1);
        expect(uiView.uiRouter).toBe(other);
      });

      it('renders the new router state', async () => {
        provider.setValue(await routerAt('other'));
        await waitForUpdate(uiView);

        expect(getByRole(uiView, 'heading', { name: 'Other' })).toBeInstanceOf(
          HTMLElement,
        );
      });

      it('keeps one subscription, dropped on disconnect', async () => {
        provider.setValue(await routerAt('other'));

        expect(provider.subscriberCount).toBe(1);

        uiView.remove();

        expect(provider.subscriberCount).toBe(0);
      });

      it('leaves the replaced router without the view', async () => {
        provider.setValue(await routerAt('other'));

        expect(router.viewService.available()).toEqual([]);
      });

      it('takes a second swap, and a swap back', async () => {
        const other = await routerAt('other');
        const third = await routerAt('third');
        const before = provider.requests;

        provider.setValue(other);
        provider.setValue(third);
        await waitForUpdate(uiView);

        expect(getByRole(uiView, 'heading', { name: 'Third' })).toBeInstanceOf(
          HTMLElement,
        );

        provider.setValue(other);
        await waitForUpdate(uiView);

        expect(uiView.uiRouter).toBe(other);
        expect(getByRole(uiView, 'heading', { name: 'Other' })).toBeInstanceOf(
          HTMLElement,
        );
        expect(provider.subscriberCount).toBe(1);
        expect(provider.requests).toBe(before);
      });

      it('reaches a nested <ui-view> on every swap', async () => {
        const nested = document.createElement('ui-view');
        nested.name = 'nested';
        uiView.appendChild(nested);
        await waitForUpdate(nested);
        const other = await routerAt('other');
        const third = await routerAt('third');
        const before = provider.requests;

        provider.setValue(other);

        expect(nested.uiRouter).toBe(other);

        provider.setValue(third);

        expect(nested.uiRouter).toBe(third);
        // the nested view subscribes to its parent view, never to the provider
        expect(provider.requests).toBe(before);
        expect(provider.subscriberCount).toBe(1);
      });

      it('reaches sibling views with one subscription each', async () => {
        const sibling = document.createElement('ui-view');
        host.appendChild(sibling);
        await waitForUpdate(sibling);
        const other = await routerAt('other');
        const before = provider.requests;

        provider.setValue(other);

        expect(uiView.uiRouter).toBe(other);
        expect(sibling.uiRouter).toBe(other);
        expect(provider.requests).toBe(before);
        expect(provider.subscriberCount).toBe(2);
      });

      it('keeps its router and its subscription through setValue(undefined)', async () => {
        const before = provider.requests;

        provider.empty();

        expect(provider.requests).toBe(before);
        expect(provider.subscriberCount).toBe(1);
        expect(uiView.uiRouter).toBe(router);

        const other = await routerAt('other');
        provider.setValue(other);

        expect(uiView.uiRouter).toBe(other);
        expect(provider.requests).toBe(before);
      });

      it('keeps a router the app assigned through a swap', async () => {
        const other = await routerAt('other');
        const third = await routerAt('third');
        uiView.uiRouter = third;

        provider.setValue(other);

        expect(uiView.uiRouter).toBe(third);
        expect(other.viewService.available()).toEqual([]);

        // An assignment takes effect when the view next attaches.
        uiView.remove();
        host.appendChild(uiView);
        await waitForUpdate(uiView);

        expect(getByRole(uiView, 'heading', { name: 'Third' })).toBeInstanceOf(
          HTMLElement,
        );
      });

      it.each(['before', 'after'] as const)(
        'settles on the router a subscriber %s it sets during delivery',
        async (position) => {
          const other = await routerAt('other');
          const third = await routerAt('third');

          const subscribeReentrant = () =>
            requestRouter(host.appendChild(document.createElement('div')), {
              subscribe: true,
              callback: (value) => {
                if (value === other) {
                  provider.setValue(third);
                }
              },
            });

          if (position === 'before') {
            uiView.remove();
            subscribeReentrant();
            host.appendChild(uiView);
            await waitForUpdate(uiView);
          } else {
            subscribeReentrant();
          }

          const before = provider.requests;

          provider.setValue(other);

          expect(uiView.uiRouter).toBe(third);
          expect(other.viewService.available()).toEqual([]);
          expect(provider.requests).toBe(before);
          expect(provider.subscriberCount).toBe(2);
        },
      );

      it('settles on the router set while it registers with another', async () => {
        const other = await routerAt('other');
        const third = await routerAt('third');

        const register = other.viewService.registerUIView.bind(
          other.viewService,
        );

        other.viewService.registerUIView = (view) => {
          const deregister = register(view);
          provider.setValue(third);

          return deregister;
        };

        provider.setValue(other);

        expect(uiView.uiRouter).toBe(third);
        expect(other.viewService.available()).toEqual([]);
        expect(third.viewService.available()).toHaveLength(1);

        uiView.remove();

        expect(third.viewService.available()).toEqual([]);
      });

      it('settles on the router set while it looks for a new parent view', async () => {
        const other = await routerAt('other');
        const third = await routerAt('third');

        host.addEventListener(
          UIRouterLitElement.uiViewContextEventName,
          () => provider.setValue(third),
          { once: true },
        );

        provider.setValue(other);

        expect(uiView.uiRouter).toBe(third);
        expect(other.viewService.available()).toEqual([]);
        expect(third.viewService.available()).toHaveLength(1);
      });

      it('settles on the router set back while it looks for a new parent view', async () => {
        const other = await routerAt('other');

        host.addEventListener(
          UIRouterLitElement.uiViewContextEventName,
          () => provider.setValue(router),
          { once: true },
        );

        provider.setValue(other);

        expect(provider.value).toBe(router);
        expect(uiView.uiRouter).toBe(router);
        expect(other.viewService.available()).toEqual([]);
        expect(router.viewService.available()).toHaveLength(1);
      });

      it('keeps a router the app assigns while it looks for a new parent view', async () => {
        const other = await routerAt('other');
        const third = await routerAt('third');

        host.addEventListener(
          UIRouterLitElement.uiViewContextEventName,
          () => {
            uiView.uiRouter = third;
          },
          { once: true },
        );

        provider.setValue(other);

        expect(uiView.uiRouter).toBe(third);
        expect(other.viewService.available()).toEqual([]);
      });

      it('keeps the parent view a registration found when it overtakes another', async () => {
        const outer = host.appendChild(document.createElement('ui-view'));
        outer.name = 'outer';
        await waitForUpdate(outer);
        // `outer` takes the swap first, so no later delivery corrects the leaf
        uiView.remove();
        host.appendChild(uiView);
        await waitForUpdate(uiView);
        const wrapper = uiView.appendChild(document.createElement('div'));
        const leaf = wrapper.appendChild(document.createElement('ui-view'));
        leaf.name = 'leaf';
        await waitForUpdate(leaf);
        const other = await routerAt('other');
        let done = false;

        // the seek of the registration for `other` moves the view under `outer`
        wrapper.addEventListener(
          UIRouterLitElement.uiViewContextEventName,
          () => {
            if (!done && leaf.uiRouter === other) {
              done = true;
              outer.appendChild(leaf);
            }
          },
        );

        provider.setValue(other);

        expect(leaf.parentElement).toBe(outer);
        expect(leaf.uiViewData?.fqn).toBe('outer.leaf');
        // private: `render()` asks this view whether it retires the leaf
        expect(leaf['parentView']).toBe(outer);
      });

      it('hooks the router set while it seeks its parent view once', async () => {
        const other = await routerAt('other');

        const third = createTestRouter([
          ...otherStates,
          { name: 'exit', url: '/exit', component: LitContextExit },
        ]);

        others.push(third);
        third.start();
        await routerGo(third, 'exit');
        const onBefore = third.transitionService.getHooks('onBefore').length;
        const onSuccess = third.transitionService.getHooks('onSuccess').length;

        let done = false;

        // the seek of the registration for `other`, not the one before it
        host.addEventListener(UIRouterLitElement.uiViewContextEventName, () => {
          if (!done && uiView.uiRouter === other) {
            done = true;
            provider.setValue(third);
          }
        });

        provider.setValue(other);

        expect(uiView.uiRouter).toBe(third);
        expect(third.transitionService.getHooks('onBefore')).toHaveLength(
          onBefore + 1,
        );
        expect(third.transitionService.getHooks('onSuccess')).toHaveLength(
          onSuccess + 1,
        );
        expect(other.transitionService.getHooks('onBefore')).toHaveLength(
          router.transitionService.getHooks('onBefore').length,
        );
        expect(uiView.viewContext?.name).toBe('exit');
        expect(uiView.uiViewData?.config).toBeDefined();

        await waitForUpdate(uiView);
        const exit = uiView.routedElement;

        if (!(exit instanceof LitContextExit)) {
          throw new Error('the view did not render the exit component');
        }

        await third.stateService.go('third');

        expect(exit.exits).toHaveLength(1);
        expect(third.globals.current.name).toBe('third');
      });

      it('registers nothing when its own seek detaches it', () => {
        const late = document.createElement('ui-view');
        host.addEventListener('context-request', () => late.remove(), {
          capture: true,
          once: true,
        });

        host.appendChild(late);

        expect(late.isConnected).toBe(false);
        expect(router.viewService.available()).toHaveLength(1);
        expect(provider.subscriberCount).toBe(1);
      });

      it('settles on the router set back while it registers with another', async () => {
        const other = await routerAt('other');

        const register = other.viewService.registerUIView.bind(
          other.viewService,
        );

        other.viewService.registerUIView = (view) => {
          const deregister = register(view);
          provider.setValue(router);

          return deregister;
        };

        provider.setValue(other);

        expect(uiView.uiRouter).toBe(router);
        expect(other.viewService.available()).toEqual([]);
        expect(router.viewService.available()).toHaveLength(1);
      });

      it('delivers once a router it returns to while two registrations are open', async () => {
        const other = await routerAt('other');
        const third = await routerAt('third');
        const delivered: UIRouterLit[] = [];

        requestRouter(uiView.appendChild(document.createElement('div')), {
          subscribe: true,
          callback: (value) => delivered.push(value),
        });

        /** sets `next` on the provider the first time `from` registers a view */
        const setDuringRegister = (from: UIRouterLit, next: UIRouterLit) => {
          const register = from.viewService.registerUIView.bind(
            from.viewService,
          );

          let done = false;

          from.viewService.registerUIView = (view) => {
            const deregister = register(view);

            if (!done) {
              done = true;
              provider.setValue(next);
            }

            return deregister;
          };
        };

        setDuringRegister(other, third);
        setDuringRegister(third, other);

        provider.setValue(other);

        expect(uiView.uiRouter).toBe(other);
        expect(delivered).toEqual([router, other]);
        expect(other.viewService.available()).toHaveLength(1);
        expect(third.viewService.available()).toEqual([]);
      });

      it('registers nothing when the swap it registers for detaches it', async () => {
        const other = await routerAt('other');
        const delivered: UIRouterLit[] = [];

        requestRouter(uiView.appendChild(document.createElement('div')), {
          subscribe: true,
          callback: (value) => delivered.push(value),
        });

        const register = other.viewService.registerUIView.bind(
          other.viewService,
        );

        other.viewService.registerUIView = (view) => {
          const deregister = register(view);
          uiView.remove();

          return deregister;
        };

        provider.setValue(other);

        expect(other.viewService.available()).toEqual([]);
        expect(delivered).toEqual([router]);
        expect(provider.subscriberCount).toBe(0);
      });

      it('reaches views nested three deep that were inserted together', async () => {
        uiView.remove();
        const outer = document.createElement('ui-view');
        const middle = document.createElement('ui-view');
        const inner = document.createElement('ui-view');
        middle.name = 'middle';
        inner.name = 'inner';
        middle.appendChild(inner);
        outer.appendChild(middle);
        host.appendChild(outer);
        await waitForUpdate(outer);
        await waitForUpdate(middle);
        await waitForUpdate(inner);
        const other = await routerAt('other');
        const third = await routerAt('third');

        provider.setValue(other);

        expect(middle.uiRouter).toBe(other);
        expect(inner.uiRouter).toBe(other);

        provider.setValue(third);

        expect(inner.uiRouter).toBe(third);
        expect(provider.subscriberCount).toBe(1);
      });

      it('follows the provider it is moved under before its first update', async () => {
        const other = await routerAt('other');
        const third = await routerAt('third');
        const otherHost = container.appendChild(document.createElement('div'));

        const otherProvider = new BoundedProvider(otherHost, {
          context: routerContext,
          initialValue: other,
        });

        const moved = document.createElement('ui-view');
        host.appendChild(moved);
        otherHost.appendChild(moved);

        expect(moved.uiRouter).toBe(other);
        expect(provider.subscriberCount).toBe(1);
        expect(otherProvider.subscriberCount).toBe(1);

        otherProvider.setValue(third);

        expect(moved.uiRouter).toBe(third);
      });

      describe('an inner provider mounted under it', () => {
        let inner: HTMLElement;

        /** the inner provider arrives late, and announces itself as a host controller would */
        function provideInner(value: UIRouterLit): BoundedProvider {
          const innerProvider = new BoundedProvider(inner, {
            context: routerContext,
            initialValue: value,
          });

          innerProvider.hostConnected();

          return innerProvider;
        }

        beforeEach(() => {
          inner = host.appendChild(document.createElement('div'));
        });

        it('moves a <ui-view> to the inner provider', async () => {
          inner.appendChild(uiView);
          await waitForUpdate(uiView);
          const other = await routerAt('other');
          const third = await routerAt('third');

          const innerProvider = provideInner(other);

          expect(uiView.uiRouter).toBe(other);
          expect(provider.subscriberCount).toBe(0);
          expect(innerProvider.subscriberCount).toBe(1);

          provider.setValue(third);

          expect(uiView.uiRouter).toBe(other);

          uiView.remove();

          expect(innerProvider.subscriberCount).toBe(0);
        });

        it('moves a TransitionController to the inner provider', async () => {
          uiView.remove();

          const element = document.createElement(
            'test-lit-context-transitions',
          );

          inner.appendChild(element);
          await waitForUpdate(element);
          const other = await routerAt('other');
          const third = await routerAt('third');

          const innerProvider = provideInner(other);

          expect(element.transitions.router).toBe(other);
          expect(provider.subscriberCount).toBe(0);
          expect(innerProvider.subscriberCount).toBe(1);

          provider.setValue(third);

          expect(element.transitions.router).toBe(other);
        });
      });

      it('subscribes once more on reconnect, then follows a swap', async () => {
        uiView.remove();

        expect(provider.subscriberCount).toBe(0);

        const reconnecting = provider.requests;
        host.appendChild(uiView);
        await waitForUpdate(uiView);

        expect(provider.requests).toBe(reconnecting + 1);
        expect(provider.subscriberCount).toBe(1);

        const other = await routerAt('other');
        provider.setValue(other);

        expect(uiView.uiRouter).toBe(other);
        expect(provider.requests).toBe(reconnecting + 1);
        expect(provider.subscriberCount).toBe(1);
      });

      describe('a subscriber inside the view', () => {
        it('hands a ContextConsumer every swap, until it disconnects', async () => {
          const subscriber = document.createElement(
            'test-lit-context-subscriber',
          );

          uiView.appendChild(subscriber);
          await waitForUpdate(subscriber);
          const other = await routerAt('other');
          const third = await routerAt('third');

          provider.setValue(other);
          provider.setValue(third);

          expect(subscriber.calls.map(([value]) => value)).toEqual([
            router,
            other,
            third,
          ]);

          subscriber.remove();
          provider.setValue(other);

          expect(subscriber.calls).toHaveLength(3);
        });

        it('hands a later sibling only the router a subscriber set during delivery', async () => {
          const other = await routerAt('other');
          const third = await routerAt('third');

          requestRouter(uiView.appendChild(document.createElement('div')), {
            subscribe: true,
            callback: (value) => {
              if (value === other) {
                provider.setValue(third);
              }
            },
          });

          const later = document.createElement('test-lit-context-subscriber');
          uiView.appendChild(later);
          await waitForUpdate(later);

          provider.setValue(other);

          expect(later.calls.map(([value]) => value)).toEqual([router, third]);
        });

        it('hands a TransitionController every swap', async () => {
          const transitions = document.createElement(
            'test-lit-context-transitions',
          );

          uiView.appendChild(transitions);
          await waitForUpdate(transitions);
          const other = await routerAt('other');
          const third = await routerAt('third');

          provider.setValue(other);

          expect(transitions.transitions.router).toBe(other);

          provider.setValue(third);

          expect(transitions.transitions.router).toBe(third);
        });
      });

      describe.each(callers)('%s under the provider', (_name, mount) => {
        let follows: () => boolean;
        let remove: () => void;
        let first: UIRouterLit;

        beforeEach(async () => {
          uiView.remove();
          first = await routerAt('other');
          provider.setValue(first);
          ({ follows, remove } = await mount(host));
        });

        it('holds one subscription and follows every swap', async () => {
          // the same state at another url, and not the current one
          const second = createTestRouter([{ name: 'other', url: '/second' }]);
          others.push(second);
          const third = await routerAt('other');
          const before = provider.requests;

          expect(provider.subscriberCount).toBe(1);
          expect(follows()).toBe(true);

          provider.setValue(second);
          await tick();

          expect(follows()).toBe(false);

          provider.setValue(third);
          await tick();

          expect(follows()).toBe(true);
          expect(provider.requests).toBe(before);
          expect(provider.subscriberCount).toBe(1);
        });

        it('drops its subscription on disconnect', () => {
          remove();

          expect(provider.subscriberCount).toBe(0);
        });

        it('drops its subscription on disconnect after a swap', async () => {
          provider.setValue(await routerAt('other'));
          remove();

          expect(provider.subscriberCount).toBe(0);
        });
      });
    });

    describe('with no value yet', () => {
      let host: HTMLElement;
      let provider: BoundedProvider;
      let uiView: HTMLElementTagNameMap['ui-view'];

      beforeEach(async () => {
        // the view asks before any router exists, which the dev build reports
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        host = document.createElement('div');
        container.appendChild(host);
        provider = new BoundedProvider(host, { context: routerContext });
        uiView = document.createElement('ui-view');
        host.appendChild(uiView);
        await waitForUpdate(uiView);
      });

      afterEach(() => {
        vi.restoreAllMocks();
      });

      it('holds one subscription, dropped on disconnect', () => {
        expect(provider.subscriberCount).toBe(1);

        uiView.remove();

        expect(provider.subscriberCount).toBe(0);
      });

      it('adopts the first router without another request', async () => {
        const before = provider.requests;
        const other = await routerAt('other');

        provider.setValue(other);
        await waitForUpdate(uiView);

        expect(provider.requests).toBe(before);
        expect(provider.subscriberCount).toBe(1);
        expect(getByRole(uiView, 'heading', { name: 'Other' })).toBeInstanceOf(
          HTMLElement,
        );
      });
    });

    describe('mounted late under a ContextRoot', () => {
      let root: ContextRoot;
      let host: HTMLElement;
      let uiView: HTMLElementTagNameMap['ui-view'];

      beforeEach(async () => {
        // the view asks before any router exists, which the dev build reports
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        root = new ContextRoot();
        root.attach(container);
        host = document.createElement('div');
        container.appendChild(host);
        uiView = document.createElement('ui-view');
        host.appendChild(uiView);
        await waitForUpdate(uiView);
      });

      afterEach(() => {
        root.detach(container);
        vi.restoreAllMocks();
      });

      /** the provider arrives after the view asked, and announces itself as a host controller would */
      function provideLate(value: UIRouterLit): BoundedProvider {
        const provider = new BoundedProvider(host, {
          context: routerContext,
          initialValue: value,
        });

        provider.hostConnected();

        return provider;
      }

      it('hands the view the router with one subscription', async () => {
        const other = await routerAt('other');
        const provider = provideLate(other);
        await waitForUpdate(uiView);

        expect(provider.subscriberCount).toBe(1);
        expect(getByRole(uiView, 'heading', { name: 'Other' })).toBeInstanceOf(
          HTMLElement,
        );

        uiView.remove();

        expect(provider.subscriberCount).toBe(0);
      });

      it('leaves no subscription for a view that left first', async () => {
        uiView.remove();
        const provider = provideLate(await routerAt('other'));

        expect(provider.subscriberCount).toBe(0);
        expect(uiView.uiRouter).toBeUndefined();
      });

      it('leaves no subscription for a view the house event answered', async () => {
        uiView.remove();
        // eslint-disable-next-line typescript/no-deprecated -- the house ui-router-context path under test (#874)
        host.addEventListener(uiRouterContextEventName, (event) => {
          // SAFETY: only `UiRouterContextEvent`s are dispatched under this name
          // eslint-disable-next-line typescript/no-deprecated -- the house ui-router-context path under test (#874)
          (event as UiRouterContextEvent).detail.uiRouter = router;
        });

        const housed = document.createElement('ui-view');
        host.appendChild(housed);
        await waitForUpdate(housed);

        const provider = provideLate(await routerAt('other'));

        expect(provider.subscriberCount).toBe(0);
        expect(housed.uiRouter).toBe(router);
      });
    });

    describe('under provideRouter', () => {
      it('hands a subscriber inside a <ui-view> the final unsubscribe', async () => {
        const host = document.createElement('div');
        container.appendChild(host);
        const uninstall = provideRouter(host, router);
        const uiView = document.createElement('ui-view');
        host.appendChild(uiView);
        await waitForUpdate(uiView);
        const handed: unknown[] = [];

        requestRouter(uiView.appendChild(document.createElement('div')), {
          subscribe: true,
          callback: (_value, unsubscribe) => handed.push(unsubscribe),
        });

        uninstall();

        expect(handed).toHaveLength(1);
        expect(handed[0]).toBe(noUnsubscribe);
      });
    });

    describe('precedence', () => {
      it('gives a consumer the nearest provider, not the outer <ui-router>', async () => {
        const uiRouter = await mountRouterElement();

        const inner = createTestRouter(states);
        const host = document.createElement('div');
        uiRouter.appendChild(host);
        const provider = provideFrom(host, inner);

        const consumer = document.createElement('test-lit-context-consumer');
        host.appendChild(consumer);
        await waitForUpdate(consumer);

        expect(provider.value).toBe(inner);
        expect(consumer.uiRouter).toBe(inner);
        expect(consumer.uiRouter).not.toBe(router);

        inner.dispose();
      });

      it('answers from <ui-router> when the provider sits above it', async () => {
        const outerHost = document.createElement('div');
        container.appendChild(outerHost);
        const outerRouter = createTestRouter(states);
        provideFrom(outerHost, outerRouter);

        const uiRouter = document.createElement('ui-router');
        uiRouter.uiRouter = router;
        outerHost.appendChild(uiRouter);
        await waitForUpdate(uiRouter);

        const consumer = document.createElement('test-lit-context-consumer');
        uiRouter.appendChild(consumer);
        await waitForUpdate(consumer);

        expect(consumer.uiRouter).toBe(router);

        outerRouter.dispose();
      });
    });
  });

  describe('types', () => {
    it('is a @lit/context Context key without a cast', () => {
      // the assignments are the assertion: this file is typechecked
      const key: Context<RouterContextKey, UIRouterLit> = routerContext;
      const loose: Context<unknown, UIRouterLit> = routerContext;

      expect(key).toBe(routerContext);
      expect(loose).toBe(routerContext);
      expectTypeOf(routerContext).toExtend<Context<unknown, UIRouterLit>>();
    });

    it('carries the brand createContext would have produced', () => {
      const made = createContext<UIRouterLit, RouterContextKey>(routerContext);

      expect(made).toBe(routerContext);
      expectTypeOf(made).toEqualTypeOf<
        Context<RouterContextKey, UIRouterLit>
      >();
      expectTypeOf(routerContext).toEqualTypeOf<
        Context<RouterContextKey, UIRouterLit>
      >();
    });

    it('infers the router through the library generics', async () => {
      const uiRouter = await mountRouterElement();
      const subscriber = document.createElement('test-lit-context-subscriber');
      uiRouter.appendChild(subscriber);
      await waitForUpdate(subscriber);

      expectTypeOf(subscriber.consumer.value).toEqualTypeOf<
        UIRouterLit | undefined
      >();
      expect(subscriber.consumer.value).toBe(router);
    });
  });
});
