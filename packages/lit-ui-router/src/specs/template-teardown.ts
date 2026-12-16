// Shared by the happy-dom and browser specs: a view alternating between template components, and the listeners its links hold.
import { expect, vi } from 'vitest';
import { html, LitElement, render } from 'lit';
import type { TemplateResult } from 'lit';
import type { UIRouter } from '@uirouter/core';

import type { LitStateDeclaration } from '../interface.js';
import { srefActiveClass, srefAriaCurrent } from '../sref-active.js';
import { srefHref } from '../sref-href.js';
import { SrefStatusController } from '../sref-status-controller.js';
import { uiSref } from '../ui-sref.js';
import { uiSrefActive } from '../ui-sref-active.js';
import type { UiView } from '../ui-view.js';
import '../ui-router.register.js';
import '../ui-view.register.js';

import { createTestRouter, routerGo } from './test-utils.js';

/** A light-DOM host whose controller, in container mode, hears the one link it renders. */
class TeardownStatusHost extends LitElement {
  static override properties = { target: { attribute: false } };

  declare target: string;

  readonly status = new SrefStatusController(this);

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a href=${srefHref(this.target)}>controller</a>`;
  }
}

if (!customElements.get('teardown-status-host')) {
  customElements.define('teardown-status-host', TeardownStatusHost);
}

/** Every kind of sref binding, relative to the state rendering it: named, then container mode. */
const links = (target: string): TemplateResult =>
  html`<nav>
      <a
        ${uiSref(target)}
        ${uiSrefActive({ state: target, activeClasses: ['on'] })}
        >element</a
      >
      <a
        href=${srefHref(target)}
        class=${srefActiveClass({ state: target, activeClasses: ['on'] })}
        aria-current=${srefAriaCurrent({ state: target })}
        >attribute</a
      >
    </nav>
    <ul>
      <li class=${srefActiveClass({ activeClasses: ['on'] })}>
        <a href=${srefHref(target)}>class container</a>
      </li>
      <li aria-current=${srefAriaCurrent({})}>
        <a href=${srefHref(target)}>aria container</a>
      </li>
    </ul>
    <teardown-status-host .target=${target}></teardown-status-host>`;

/** `app` holds links and a view that alternates between the template components `app.p` and `app.sib`. */
export const teardownStates = (): LitStateDeclaration[] => [
  {
    name: 'app',
    url: '/app',
    component: () => html`${links('.p')}<ui-view></ui-view>`,
  },
  {
    name: 'app.p',
    url: '/p',
    component: () =>
      html`<p>p</p>
        ${links('.child')}`,
  },
  { name: 'app.p.child', url: '/child', component: () => html`child` },
  {
    name: 'app.sib',
    url: '/sib',
    component: () =>
      html`<p>sib</p>
        ${links('^.p')}`,
  },
];

/** Live registrations of the router listeners an sref binding takes. */
export interface RouterListeners {
  onStatesChanged: number;
  onStart: number;
}

/** Wraps `register` so `counts[kind]` tracks its registrations not yet deregistered. */
const counted =
  <A extends unknown[]>(
    counts: RouterListeners,
    kind: keyof RouterListeners,
    register: (...args: A) => () => void,
  ) =>
  (...args: A): (() => void) => {
    const deregister = register(...args);
    let live = true;

    counts[kind]++;

    return () => {
      if (live) counts[kind]--;

      live = false;
      deregister();
    };
  };

/** Counts the `onStatesChanged` listeners and `onStart` hooks registered on `router`. */
export const routerListeners = (router: UIRouter): RouterListeners => {
  const { stateRegistry, transitionService } = router;
  const onStatesChanged = stateRegistry.onStatesChanged.bind(stateRegistry);
  const onStart = transitionService.onStart.bind(transitionService);

  const counts: RouterListeners = { onStatesChanged: 0, onStart: 0 };

  vi.spyOn(stateRegistry, 'onStatesChanged').mockImplementation(
    counted(counts, 'onStatesChanged', onStatesChanged),
  );
  vi.spyOn(transitionService, 'onStart').mockImplementation(
    counted(counts, 'onStart', (...args: Parameters<typeof onStart>) => {
      // SAFETY: core types a hook's deregistration as `Function`; it takes no arguments
      const deregister = onStart(...args) as () => void;

      return deregister;
    }),
  );

  return counts;
};

/** Live `click` listeners anywhere, by registration. */
export interface ClickListeners {
  readonly count: number;
}

/** The prototype that owns `addEventListener`: happy-dom's elements inherit from an EventTarget other than the global one. */
const listenerOwner = (): EventTarget => {
  let owner: EventTarget = document.createElement('a');

  while (!Object.hasOwn(owner, 'addEventListener')) {
    // SAFETY: an element's prototype chain reaches the EventTarget that owns the method
    owner = Object.getPrototypeOf(owner) as EventTarget;
  }

  return owner;
};

/** Counts live `click` listeners anywhere, by registration. */
export const clickListeners = (): ClickListeners => {
  const live = new Map<EventTarget, Set<unknown>>();
  const owner = listenerOwner();
  const add = owner.addEventListener;
  const remove = owner.removeEventListener;

  vi.spyOn(owner, 'addEventListener').mockImplementation(function (
    this: EventTarget,
    type,
    listener,
    options,
  ) {
    if (type === 'click') {
      const listeners = live.get(this) ?? new Set();

      listeners.add(listener);
      live.set(this, listeners);
    }

    add.call(this, type, listener, options);
  });
  vi.spyOn(owner, 'removeEventListener').mockImplementation(function (
    this: EventTarget,
    type,
    listener,
    options,
  ) {
    if (type === 'click') live.get(this)?.delete(listener);

    remove.call(this, type, listener, options);
  });

  return {
    get count() {
      let count = 0;

      for (const listeners of live.values()) count += listeners.size;

      return count;
    },
  };
};

/** The private subscriber sets a view keeps for its state and router. */
interface ViewSubscriberSets {
  stateSubscribers: { pending: Set<unknown> };
  routerSubscribers: { pending: Set<unknown> };
}

/** The subscribers a view keeps for its state and router. */
export const viewSubscribers = (view: UiView): number => {
  const fields: object = view;
  // SAFETY: private fields of `UiView`, read by their runtime names
  const { stateSubscribers, routerSubscribers } = fields as ViewSubscriberSets;

  return stateSubscribers.pending.size + routerSubscribers.pending.size;
};

/** The `<ui-view>` nested in `root`'s view, which renders `app`'s children. */
export const innerView = (root: ParentNode): UiView => {
  const views = [...root.querySelectorAll('ui-view')];

  // the routed `app` template renders one nested `<ui-view>`
  return views.at(-1)!;
};

/** Live listeners, view subscribers and views at one point of an alternation. */
export interface AlternationCounts extends RouterListeners {
  clicks: number;
  subscribers: number;
  views: number;
}

/**
 * Mounts a router in `container`, settles on `app.p`, then alternates its
 * view with `app.sib` for `rounds`: the live counts before and after.
 */
export const alternate = async (
  container: HTMLElement,
  rounds: number,
): Promise<Record<'before' | 'after', AlternationCounts>> => {
  const router = createTestRouter(teardownStates());
  const listeners = routerListeners(router);
  const clicks = clickListeners();

  render(
    html`<ui-router .uiRouter=${router}><ui-view></ui-view></ui-router>`,
    container,
  );
  await routerGo(router, 'app.p');
  await routerGo(router, 'app.sib');
  await routerGo(router, 'app.p');

  const view = innerView(container);

  const counts = (): AlternationCounts => ({
    ...listeners,
    clicks: clicks.count,
    subscribers: viewSubscribers(view),
    views: container.querySelectorAll('ui-view').length,
  });

  const before = counts();

  for (let i = 0; i < rounds; i++) {
    await routerGo(router, 'app.sib');
    await routerGo(router, 'app.p');
  }

  const after = counts();

  expect(innerView(container)).toBe(view);
  router.dispose();

  return { before, after };
};
