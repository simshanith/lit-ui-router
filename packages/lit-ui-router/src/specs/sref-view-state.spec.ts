import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getByText } from '@testing-library/dom';
import { ContextProvider } from '@lit/context';
import { memoryLocationPlugin } from '@uirouter/core';
import type { UIRouter } from '@uirouter/core';
import { html, LitElement, nothing } from 'lit';
import type { TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { cache } from 'lit/directives/cache.js';

import {
  isContextRequest,
  provideRouter,
  requestContext,
  routerContext,
} from '../context.js';
import type { UIRouterLit } from '../core.js';
import type { ParentView } from '../events.js';
import type { LitStateDeclaration } from '../interface.js';
import { srefActiveClass, srefAriaCurrent } from '../sref-active.js';
import { srefHref } from '../sref-href.js';
import { SrefStatusController } from '../sref-status-controller.js';
import { SrefTargets } from '../sref-status.js';
import { uiSref } from '../ui-sref.js';
import { uiSrefActive } from '../ui-sref-active.js';
import type { UIRouterLitElement } from '../ui-router.js';
import type { UiView } from '../ui-view.js';
import {
  srefTransitionOptions,
  UI_SREF_TARGET_EVENT,
  UI_SREF_TARGET_REMOVED_EVENT,
  uiSrefTargetEvent,
} from '../sref-internals.js';
import type { UiSrefTargetEvent } from '../sref-internals.js';
import { noUnsubscribe } from '../no-unsubscribe.js';
import { awaitViewState, viewStateContext } from '../view-state.js';
import '../ui-router.register.js';
import '../ui-view.register.js';
import { appendParentFirst } from '@tools/happy-dom/append.ts';

import { createTestRouter, routerGo, tick } from './test-utils.js';

/** The router an explicit-router host is constructed with, set before it connects. */
let explicitRouter: UIRouterLit | undefined;

/** A light-DOM host watching `.leaf` by name. */
@customElement('view-state-relative')
class RelativeHost extends LitElement {
  readonly leaf = new SrefStatusController(this, {
    state: '.leaf',
    router: explicitRouter,
  });

  renders = 0;

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    this.renders++;

    return html`<a aria-current=${this.leaf.ariaCurrent()}>Leaf</a>`;
  }
}

/** The attribute-part directives on one relative link. */
@customElement('view-state-directives')
class DirectivesHost extends LitElement {
  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a
      href=${srefHref('.leaf')}
      class=${srefActiveClass({ state: '.leaf', activeClasses: ['active'] })}
      aria-current=${srefAriaCurrent({ state: '.leaf' })}
      >Leaf</a
    >`;
  }
}

/** The element-part directives: a relative link, and an explicit relative target. */
@customElement('view-state-element-parts')
class ElementPartsHost extends LitElement {
  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a
        ${uiSref('.leaf', {}, { assignHref: 'auto' })}
        ${uiSrefActive({ activeClasses: ['active'] })}
        >Linked</a
      ><span ${uiSrefActive({ state: '.leaf', activeClasses: ['active'] })}
        >Marked</span
      >`;
  }
}

// core binds a declaration to the registry it joins: one set per router
const states = (): LitStateDeclaration[] => [
  { name: 'rel', url: '/rel', component: () => html`` },
  { name: 'rel.leaf', url: '/leaf' },
  { name: 'other', url: '/other', component: () => html`` },
];

type Flow = 'adopted' | 'late' | 'settled';

const errors: unknown[] = [];

const onError = (event: ErrorEvent): void => {
  errors.push(event.error ?? event.message);
};

/**
 * Parses a host into a `<ui-view>` under a `<ui-router>` still on its
 * placeholder, as a served page does: the view answers the host before it
 * knows its state. The leading part marker makes the interior a render the
 * view holds rather than a fallback set; the wrapper keeps the view from
 * forwarding its own updates to the host.
 */
interface Served<T> {
  routerEl: UIRouterLitElement;
  view: UiView;
  host: T;
}

/** A host parsed into a view, as {@link parseInto} leaves it. */
type Parsed<T> = Omit<Served<T>, 'routerEl'>;

const serve = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  viewName?: string,
): Served<HTMLElementTagNameMap[K]> => {
  const routerEl = document.createElement('ui-router');
  document.body.append(routerEl);
  const { view, host } = parseInto(routerEl, tag, viewName);

  return { routerEl, view, host };
};

/** Parses a host into a fresh `<ui-view>` under `parent`, ahead of the view's first state. */
const parseInto = <K extends keyof HTMLElementTagNameMap>(
  parent: Element,
  tag: K,
  viewName?: string,
): Parsed<HTMLElementTagNameMap[K]> => {
  const view = document.createElement('ui-view');

  if (viewName) view.name = viewName;

  view.append(document.createComment('lit-part'));
  const wrapper = document.createElement('div');
  const host = document.createElement(tag);
  wrapper.append(host);
  appendParentFirst(parent, view, wrapper);

  return { view, host };
};

/**
 * Hands the provider its router, the way a boot does.
 *
 * - `adopted`: the view adopts the router, then the transition gives it its state.
 * - `late`: a task passes first, as while a chunk loads.
 * - `settled`: the router has settled already, so the adoption alone gives the view its state.
 */
const boot = async (
  flow: Flow,
  routerEl: UIRouterLitElement,
  router: UIRouterLit,
): Promise<void> => {
  if (flow === 'settled') await routerGo(router, 'rel.leaf');

  if (flow === 'late') await tick();

  routerEl.uiRouter = router;
  // the adoption lands, and every directive has sought its view, before the state does
  await tick();

  if (flow !== 'settled') await routerGo(router, 'rel.leaf');

  await tick();
};

let router: UIRouterLit;

beforeEach(() => {
  router = createTestRouter(states());
  errors.length = 0;
  window.addEventListener('error', onError);
});

afterEach(() => {
  window.removeEventListener('error', onError);
  document.body.replaceChildren();
  explicitRouter = undefined;
  router.dispose();
});

describe.each<Flow>(['adopted', 'late', 'settled'])(
  'a relative name under a view that learns its state after the host connects (%s)',
  (flow) => {
    it('renders the status into the DOM before any getter is read', async () => {
      const { routerEl, host } = serve('view-state-relative');
      await boot(flow, routerEl, router);

      expect(errors).toEqual([]);
      expect(getByText(host, 'Leaf').getAttribute('aria-current')).toBe('page');
      expect(host.leaf.exact).toBe(true);
    });

    it('moves the DOM and the getter together on a later transition', async () => {
      const { routerEl, host } = serve('view-state-relative');
      await boot(flow, routerEl, router);

      await routerGo(router, 'rel');
      await host.updateComplete;

      expect(getByText(host, 'Leaf').hasAttribute('aria-current')).toBe(false);
      expect(host.leaf.exact).toBe(false);

      await routerGo(router, 'rel.leaf');
      await host.updateComplete;

      expect(getByText(host, 'Leaf').getAttribute('aria-current')).toBe('page');
      expect(host.leaf.exact).toBe(true);
    });

    it('renders the status for a host given options.router', async () => {
      explicitRouter = router;
      const { routerEl, host } = serve('view-state-relative');

      expect(host.leaf.status).toBeUndefined();

      await boot(flow, routerEl, router);

      expect(errors).toEqual([]);
      expect(getByText(host, 'Leaf').getAttribute('aria-current')).toBe('page');
      expect(host.leaf.exact).toBe(true);
    });

    it('writes the attribute-part directives without throwing', async () => {
      const { routerEl, host } = serve('view-state-directives');
      await boot(flow, routerEl, router);
      const link = getByText(host, 'Leaf');

      expect(errors).toEqual([]);
      expect(link.getAttribute('href')).toBe('#/rel/leaf');
      expect(link.classList.contains('active')).toBe(true);
      expect(link.getAttribute('aria-current')).toBe('page');
    });

    it('writes the element-part directives without throwing', async () => {
      const { routerEl, host } = serve('view-state-element-parts');

      await boot(flow, routerEl, router);
      await tick();

      expect(errors).toEqual([]);
      expect(getByText(host, 'Linked').getAttribute('href')).toBe('#/rel/leaf');
      expect(getByText(host, 'Linked').classList.contains('active')).toBe(true);
      expect(getByText(host, 'Marked').classList.contains('active')).toBe(true);
    });
  },
);

describe('a view that adopts a router already settled', () => {
  it('re-renders each waiting host once, after handing it the router', async () => {
    const { routerEl, host } = serve('view-state-relative');
    await host.updateComplete;
    const before = host.renders;

    expect(host.leaf.router).not.toBe(router);

    await boot('settled', routerEl, router);

    expect(host.leaf.router).toBe(router);
    expect(host.renders).toBe(before + 1);
    expect(getByText(host, 'Leaf').getAttribute('aria-current')).toBe('page');
  });

  it('pushes the state once: a later state of the view reaches no subscriber', async () => {
    const { routerEl, host } = serve('view-state-relative');
    const seen: (string | undefined)[] = [];

    requestContext(host, viewStateContext, {
      subscribe: true,
      callback: (view) => seen.push(view.viewContext?.name),
    });

    await boot('settled', routerEl, router);
    await routerGo(router, 'other');
    await tick();

    expect(seen).toEqual([undefined, 'rel']);
  });

  it('re-renders a waiting srefHref and uiSref once, and asks nothing for an absolute name', async () => {
    const { routerEl, host } = serve('view-state-href-counts');
    const asked: string[] = [];

    const onRequest = (event: Event): void => {
      if (isContextRequest(event, viewStateContext)) {
        // SAFETY: a context-request is dispatched from the element that asks
        asked.push((event.target as Element).textContent);
      }
    };

    document.addEventListener('context-request', onRequest, true);
    const href = router.stateService.href.bind(router.stateService);
    const hrefs: unknown[] = [];

    router.stateService.href = (state, ...rest) => {
      hrefs.push(state);

      return href(state, ...rest);
    };

    await boot('settled', routerEl, router);
    document.removeEventListener('context-request', onRequest, true);

    expect(getByText(host, 'Relative').getAttribute('href')).toBe('#/rel/leaf');
    expect(getByText(host, 'Element').getAttribute('href')).toBe('#/rel/leaf');
    expect(asked.sort()).toEqual(['Element', 'Relative']);
    expect(hrefs.filter((state) => state === '.leaf')).toHaveLength(2);
  });
});

describe('a view that never learns its state', () => {
  it('serves 50 reads from fields, dispatching nothing', async () => {
    const { host } = serve('view-state-relative');
    await host.updateComplete;
    let dispatched = 0;

    const count = (): void => {
      dispatched++;
    };

    document.addEventListener('context-request', count, true);
    document.addEventListener('ui-view-context', count, true);

    for (let read = 0; read < 50; read++) {
      expect(host.leaf.exact).toBe(false);
      expect(host.leaf.status).toBeUndefined();
      expect(host.leaf.ariaCurrent()).toBe(host.leaf.ariaCurrent());
    }

    document.removeEventListener('context-request', count, true);
    document.removeEventListener('ui-view-context', count, true);

    expect(dispatched).toBe(0);
    expect(errors).toEqual([]);
  });

  it('leaves every directive unwritten, and quiet', async () => {
    const { host: attrs } = serve('view-state-directives');
    const { host: parts } = serve('view-state-element-parts');
    await tick();
    await tick();

    expect(errors).toEqual([]);
    expect(getByText(attrs, 'Leaf').hasAttribute('href')).toBe(false);
    expect(getByText(attrs, 'Leaf').hasAttribute('aria-current')).toBe(false);
    expect(getByText(parts, 'Linked').hasAttribute('href')).toBe(false);
    expect(getByText(parts, 'Marked').classList.contains('active')).toBe(false);
  });

  it('leaves a click on a waiting link to the browser', async () => {
    const { routerEl, host: attrs } = serve('view-state-directives');
    const { host: parts } = serve('view-state-element-parts');

    routerEl.uiRouter = router;
    await tick();
    await tick();

    let transitions = 0;
    router.transitionService.onStart({}, () => {
      transitions++;
    });

    for (const link of [getByText(attrs, 'Leaf'), getByText(parts, 'Linked')]) {
      const click = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
      });

      link.dispatchEvent(click);

      expect(click.defaultPrevented).toBe(false);
    }

    expect(transitions).toBe(0);
    expect(errors).toEqual([]);
  });

  it('stops waiting once the host disconnects', async () => {
    const { routerEl, host } = serve('view-state-directives');
    const { host: parts } = serve('view-state-element-parts');
    const { host: status } = serve('view-state-relative');
    await tick();
    const renders = status.renders;
    const link = getByText(host, 'Leaf');
    host.remove();
    parts.remove();
    status.remove();
    await boot('adopted', routerEl, router);

    expect(errors).toEqual([]);
    expect(link.hasAttribute('href')).toBe(false);
    expect(status.renders).toBe(renders);
  });
});

/** What an outgoing host showed on one of its renders. */
interface OutgoingRender {
  connected: boolean;
  href: string | null;
  sref: string | null;
  activeClass: boolean;
  ariaCurrent: string | null;
  /** whether the router still had the outgoing `p.a.leaf` active then */
  outgoingActive: boolean;
  targets: string[];
}

/** A routed class watching `.leaf` relative to its own state, recording each render's links and targets. */
@customElement('view-state-outgoing')
class OutgoingHost extends LitElement {
  static renders: OutgoingRender[] = [];

  readonly leaf = new SrefStatusController(this, { state: '.leaf' });

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a
        href=${srefHref('.leaf')}
        class=${srefActiveClass({ state: '.leaf', activeClasses: ['active'] })}
        aria-current=${srefAriaCurrent({ state: '.leaf' })}
        >Out</a
      ><a ${uiSref('.leaf', {}, { assignHref: 'auto' })}>Sref</a>`;
  }

  override updated(): void {
    OutgoingHost.renders.push({
      connected: this.isConnected,
      href: getByText(this, 'Out').getAttribute('href'),
      sref: getByText(this, 'Sref').getAttribute('href'),
      activeClass: getByText(this, 'Out').classList.contains('active'),
      ariaCurrent: getByText(this, 'Out').getAttribute('aria-current'),
      outgoingActive: !!this.leaf.router?.stateService.is('p.a.leaf'),
      targets: this.leaf.targetStates.map((target) => target.name()),
    });
  }
}

/** The class that replaces it, re-rendering the outgoing host while both stand. */
@customElement('view-state-incoming')
class IncomingHost extends LitElement {
  static outgoing?: OutgoingHost;

  override connectedCallback(): void {
    super.connectedCallback();
    IncomingHost.outgoing = document.querySelector('view-state-outgoing')!;
    // rebuilt while the view already shows the incoming state
    IncomingHost.outgoing.leaf.retarget({ state: '.leaf' });
    IncomingHost.outgoing.requestUpdate();
  }
}

describe('a class swap', () => {
  it.each(['p.a.leaf', 'p.a'])(
    'leaves the outgoing element on its own base while both stand, from %s',
    async (from) => {
      const swap = createTestRouter([
        { name: 'p', url: '/p', component: () => html`<ui-view></ui-view>` },
        { name: 'p.a', url: '/a', component: OutgoingHost },
        { name: 'p.a.leaf', url: '/leaf' },
        { name: 'p.b', url: '/b', component: IncomingHost },
        { name: 'p.b.leaf', url: '/leaf' },
      ]);

      OutgoingHost.renders = [];
      const routerEl = document.createElement('ui-router');
      routerEl.uiRouter = swap;
      routerEl.append(document.createElement('ui-view'));
      document.body.append(routerEl);
      await routerGo(swap, from);
      await tick();
      const served = OutgoingHost.renders.length;

      await routerGo(swap, 'p.b.leaf');
      await IncomingHost.outgoing?.updateComplete;
      await tick();

      const during = OutgoingHost.renders
        .slice(served)
        .filter((seen) => seen.connected);

      // the router settles on p.b.leaf while the outgoing element still stands
      expect(during.some((seen) => !seen.outgoingActive)).toBe(true);

      for (const seen of during) {
        expect(seen).toEqual({
          connected: true,
          href: '#/p/a/leaf',
          sref: '#/p/a/leaf',
          activeClass: seen.outgoingActive,
          ariaCurrent: seen.outgoingActive ? 'page' : null,
          outgoingActive: seen.outgoingActive,
          targets: ['p.a.leaf'],
        });
      }

      swap.dispose();
    },
  );

  it("keeps a status directive's or controller's base until the next connection", () => {
    const swap = createTestRouter([
      { name: 'p', url: '/p' },
      { name: 'p.a', url: '/a' },
      { name: 'p.a.leaf', url: '/leaf' },
      { name: 'p.b', url: '/b' },
      { name: 'p.b.leaf', url: '/leaf' },
    ]);

    const context = (name: string) => swap.stateRegistry.matcher.find(name);
    const view = { fqn: 'v', viewContext: context('p.a'), uiRouter: swap };
    const targets = new SrefTargets();
    targets.params = { state: '.leaf' };
    targets.attach(swap);
    targets.connect(view);
    targets.setExplicit();
    const names = (): string[] => targets.list().map((target) => target.name());

    expect(names()).toEqual(['p.a.leaf']);

    view.viewContext = context('p.b');
    targets.rebuild();

    expect(names()).toEqual(['p.a.leaf']);

    targets.connect(view);
    targets.setExplicit();

    expect(names()).toEqual(['p.b.leaf']);
    swap.dispose();
  });
});

/** A client-only host under a view that knew its state before the host connected. */
@customElement('view-state-client-only')
class ClientOnlyHost extends LitElement {
  readonly leaf = new SrefStatusController(this, { state: '.leaf' });

  readonly rendered: (string | null)[] = [];

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    const value = this.leaf.ariaCurrent();
    this.rendered.push(value === nothing ? null : value);

    return html`<a aria-current=${value}>Client</a>`;
  }
}

describe('a client-only app', () => {
  it('renders a relative status on the first render, once', async () => {
    const client = createTestRouter([
      { name: 'c', url: '/c', component: ClientOnlyHost },
      { name: 'c.leaf', url: '/leaf' },
    ]);

    const routerEl = document.createElement('ui-router');
    routerEl.uiRouter = client;
    routerEl.append(document.createElement('ui-view'));
    document.body.append(routerEl);
    await routerGo(client, 'c.leaf');
    await tick();

    const host = routerEl.querySelector<ClientOnlyHost>(
      'view-state-client-only',
    )!;

    expect(host.rendered).toEqual(['page']);
    client.dispose();
  });

  it('gives no base to a controller bound to another router than its view', async () => {
    const other = createTestRouter(states());
    await routerGo(other, 'rel.leaf');
    await routerGo(router, 'rel.leaf');
    const routerEl = document.createElement('ui-router');
    routerEl.uiRouter = router;
    document.body.append(routerEl);
    const view = document.createElement('ui-view');
    routerEl.append(view);
    await view.updateComplete;
    explicitRouter = other;
    const host = document.createElement('view-state-relative');
    view.append(host);
    await host.updateComplete;

    expect(errors).toEqual([]);
    expect(host.leaf.status).toBeUndefined();
    other.dispose();
  });
});

describe('a relative name outside any view', () => {
  it('throws on connect, as core does', () => {
    const routerEl = document.createElement('ui-router');
    routerEl.uiRouter = router;
    document.body.append(routerEl);
    const host = document.createElement('view-state-relative');

    // happy-dom rethrows from the connect, where a browser reports it
    expect(() => routerEl.append(host)).toThrow(
      "No reference point given for path '.leaf'",
    );
  });
});

/** Named consumers of `.missing` beside an unrelated link, which none of them may count. */
@customElement('view-state-named')
class NamedHost extends LitElement {
  readonly missing = new SrefStatusController(this, { state: '.missing' });

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<span
      class=${srefActiveClass({ state: '.missing', activeClasses: ['active'] })}
      aria-current=${srefAriaCurrent({ state: '.missing' })}
      >Missing <a href=${srefHref('other')}>Other</a></span
    >`;
  }
}

describe('a named consumer waiting on its view', () => {
  it('counts none of the links it encloses', async () => {
    await routerGo(router, 'other');
    const routerEl = document.createElement('ui-router');
    routerEl.uiRouter = router;
    document.body.append(routerEl);
    // `other` fills no `side` view, so this one never learns a state
    const { view, host } = parseInto(routerEl, 'view-state-named', 'side');
    await tick();
    await tick();
    await host.updateComplete;

    expect(view.viewContext).toBeUndefined();
    const missing = getByText(host, /^Missing/);

    expect(getByText(host, 'Other').getAttribute('href')).toBe('#/other');
    expect(host.missing.status).toBeUndefined();
    expect(host.missing.active).toBe(false);
    expect(missing.classList.contains('active')).toBe(false);
    expect(missing.hasAttribute('aria-current')).toBe(false);
  });
});

/** Every consumer of `.leaf`, for the provider specs. */
@customElement('view-state-all')
class AllHost extends LitElement {
  readonly leaf = new SrefStatusController(this, { state: '.leaf' });

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a
        href=${srefHref('.leaf')}
        class=${srefActiveClass({ state: '.leaf', activeClasses: ['active'] })}
        aria-current=${srefAriaCurrent({ state: '.leaf' })}
        >Attrs</a
      ><a
        ${uiSref('.leaf', {}, { assignHref: 'auto' })}
        ${uiSrefActive({ activeClasses: ['active'] })}
        >Parts</a
      ><b aria-current=${this.leaf.ariaCurrent()}>Status</b>`;
  }
}

/** Lets every directive run the deferred seek its first update scheduled. */
const seeked = async (): Promise<void> => {
  await tick();
  await tick();
};

/** Asserts every consumer in an {@link AllHost} resolved `.leaf` against `rel` and marks it. */
const expectAllResolved = async (host: AllHost): Promise<void> => {
  await tick();
  await host.updateComplete;

  expect(errors).toEqual([]);
  expect(host.leaf.exact).toBe(true);
  expect(getByText(host, 'Status').getAttribute('aria-current')).toBe('page');
  expect(getByText(host, 'Attrs').getAttribute('href')).toBe('#/rel/leaf');
  expect(getByText(host, 'Attrs').classList.contains('active')).toBe(true);
  expect(getByText(host, 'Attrs').getAttribute('aria-current')).toBe('page');
  expect(getByText(host, 'Parts').getAttribute('href')).toBe('#/rel/leaf');
  expect(getByText(host, 'Parts').classList.contains('active')).toBe(true);
};

describe('a view under another router provider, learning its state after the host connects', () => {
  it('reaches every waiting consumer under a @lit/context ContextProvider', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    new ContextProvider(root, { context: routerContext, initialValue: router });
    const { host } = parseInto(root, 'view-state-all');
    await seeked();

    await routerGo(router, 'rel.leaf');
    await expectAllResolved(host);
  });

  it("reaches every waiting consumer under lit-ui-router/context's provideRouter", async () => {
    const root = document.createElement('div');
    document.body.append(root);
    provideRouter(root, router);
    const { host } = parseInto(root, 'view-state-all');
    await seeked();

    await routerGo(router, 'rel.leaf');
    await expectAllResolved(host);
  });

  it("reaches every waiting consumer under the router a <ui-router> minted, used as the app's", async () => {
    const routerEl = document.createElement('ui-router');
    document.body.append(routerEl);
    const { host } = parseInto(routerEl, 'view-state-all');
    await seeked();
    const minted = routerEl.uiRouter!;
    router.dispose();
    router = minted;
    minted.plugin(memoryLocationPlugin);
    states().forEach((state) => minted.stateRegistry.register(state));

    await routerGo(minted, 'rel.leaf');
    await expectAllResolved(host);
  });

  it('reaches a controller given options.router once its view moves onto that router', async () => {
    const first = createTestRouter(states());
    await routerGo(first, 'rel');
    const root = document.createElement('div');
    document.body.append(root);

    const replacing = new Set<
      (value: UIRouterLit, unsubscribe: () => void) => void
    >();

    let current = first;

    // a provider that replaces its router once, calling back the subscribers it had
    root.addEventListener('context-request', (event) => {
      if (!isContextRequest(event, routerContext)) return;
      event.stopImmediatePropagation();
      const { callback } = event;

      if (event.subscribe) {
        replacing.add(callback);
        callback(current, () => replacing.delete(callback));
      } else {
        callback(current);
      }
    });

    const view = document.createElement('ui-view');
    root.append(view);
    await view.updateComplete;
    await tick();

    expect(view.viewContext?.name).toBe('rel');

    explicitRouter = router;
    const host = document.createElement('view-state-relative');
    view.append(host);
    await host.updateComplete;

    expect(host.leaf.status).toBeUndefined();

    await routerGo(router, 'rel.leaf');
    current = router;

    for (const callback of [...replacing]) callback(router, () => {});

    await tick();
    await host.updateComplete;

    expect(view.uiRouter).toBe(router);
    expect(errors).toEqual([]);
    expect(host.leaf.exact).toBe(true);
    expect(getByText(host, 'Leaf').getAttribute('aria-current')).toBe('page');
    first.dispose();
  });
});

/** A relative srefActiveClass and srefAriaCurrent that `cache()` can take away and give back. */
@customElement('view-state-cached')
class CachedHost extends LitElement {
  @property({ type: Boolean }) shown = true;

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`${cache(
      this.shown
        ? html`<a
            class=${srefActiveClass({
              state: '.leaf',
              activeClasses: ['active'],
            })}
            aria-current=${srefAriaCurrent({ state: '.leaf' })}
            >Cached</a
          >`
        : html`<p>Away</p>`,
    )}`;
  }
}

describe('a relative status directive cache() gives back', () => {
  it('keeps its status on the restoring render, before the re-seek', async () => {
    const cached = createTestRouter([
      { name: 'c', url: '/c', component: CachedHost },
      { name: 'c.leaf', url: '/leaf' },
    ]);

    const routerEl = document.createElement('ui-router');
    routerEl.uiRouter = cached;
    routerEl.append(document.createElement('ui-view'));
    document.body.append(routerEl);
    await routerGo(cached, 'c.leaf');
    await tick();
    const host = routerEl.querySelector('view-state-cached')!;
    const link = getByText(host, 'Cached');

    expect(link.classList.contains('active')).toBe(true);

    const flashes: string[] = [];

    const observer = new MutationObserver(() => {
      if (!link.isConnected) return;

      if (!link.classList.contains('active')) flashes.push('class');

      if (!link.hasAttribute('aria-current')) flashes.push('aria-current');
    });

    observer.observe(link, { attributes: true });
    host.shown = false;
    await host.updateComplete;
    host.shown = true;
    await host.updateComplete;

    expect(link.isConnected).toBe(true);
    expect(link.classList.contains('active')).toBe(true);
    expect(link.getAttribute('aria-current')).toBe('page');

    await tick();
    observer.disconnect();

    expect(flashes).toEqual([]);
    expect(link.classList.contains('active')).toBe(true);
    expect(link.getAttribute('aria-current')).toBe('page');
    cached.dispose();
  });
});

/** Names that climb: `^` to the view's parent, `^.other` to its sibling. */
@customElement('view-state-climb')
class ClimbHost extends LitElement {
  readonly sibling = new SrefStatusController(this, { state: '^.b' });

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a
        href=${srefHref('^')}
        class=${srefActiveClass({ state: '^', activeClasses: ['active'] })}
        aria-current=${srefAriaCurrent({ state: '^' })}
        >Up</a
      ><a
        ${uiSref('^.b', {}, { assignHref: 'auto' })}
        aria-current=${this.sibling.ariaCurrent()}
        >Sibling</a
      >`;
  }
}

describe('a name that climbs from the view', () => {
  const climbStates = (): LitStateDeclaration[] => [
    { name: 'p', url: '/p', component: () => html`<ui-view></ui-view>` },
    { name: 'p.a', url: '/a', component: ClimbHost },
    { name: 'p.b', url: '/b', component: () => html`` },
  ];

  it('resolves ^ and ^.sibling against the view that renders the host', async () => {
    const climb = createTestRouter(climbStates());
    const routerEl = document.createElement('ui-router');
    routerEl.uiRouter = climb;
    routerEl.append(document.createElement('ui-view'));
    document.body.append(routerEl);
    await routerGo(climb, 'p.a');
    await tick();
    const host = routerEl.querySelector('view-state-climb')!;
    await host.updateComplete;
    const up = getByText(host, 'Up');

    expect(errors).toEqual([]);
    expect(up.getAttribute('href')).toBe('#/p');
    expect(up.classList.contains('active')).toBe(true);
    expect(up.hasAttribute('aria-current')).toBe(false);
    expect(getByText(host, 'Sibling').getAttribute('href')).toBe('#/p/b');
    expect(host.sibling.targetStates.map((target) => target.name())).toEqual([
      'p.b',
    ]);
    expect(host.sibling.active).toBe(false);
    climb.dispose();
  });

  it.each<Flow>(['adopted', 'late', 'settled'])(
    'waits for a sleeping view, then resolves ^.sibling (%s)',
    async (flow) => {
      const { routerEl, host } = serve('view-state-climb-top');
      await boot(flow, routerEl, router);
      await host.updateComplete;

      expect(errors).toEqual([]);
      expect(getByText(host, 'Other').getAttribute('href')).toBe('#/other');
      expect(host.other.targetStates.map((target) => target.name())).toEqual([
        'other',
      ]);
      expect(host.other.active).toBe(false);
    },
  );
});

/** `^.other` from the top-level view: the sibling of `rel`. */
@customElement('view-state-climb-top')
class ClimbTopHost extends LitElement {
  readonly other = new SrefStatusController(this, { state: '^.other' });

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a
      href=${srefHref('^.other')}
      class=${srefActiveClass({ state: '^.other', activeClasses: ['active'] })}
      >Other</a
    >`;
  }
}

/** One relative srefHref, one relative uiSref and one absolute srefHref. */
@customElement('view-state-href-counts')
class HrefCountsHost extends LitElement {
  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a href=${srefHref('.leaf')}>Relative</a
      ><a ${uiSref('.leaf', {}, { assignHref: 'auto' })}>Element</a
      ><a href=${srefHref('rel.leaf')}>Absolute</a>`;
  }
}

describe('the deprecated srefTransitionOptions', () => {
  it("defaults relative to the view's state when called with two arguments", () => {
    // SAFETY: the function reads `viewContext.name` alone
    const view = { fqn: 'v', viewContext: { name: 'p' } } as ParentView;

    expect(srefTransitionOptions(view, { reload: true })).toEqual({
      relative: 'p',
      inherit: true,
      source: 'sref',
      reload: true,
    });
  });
});

declare global {
  interface HTMLElementTagNameMap {
    'view-state-named': NamedHost;
    'view-state-all': AllHost;
    'view-state-cached': CachedHost;
    'view-state-climb': ClimbHost;
    'view-state-climb-top': ClimbTopHost;
    'view-state-href-counts': HrefCountsHost;
    'view-state-relative': RelativeHost;
    'view-state-directives': DirectivesHost;
    'view-state-element-parts': ElementPartsHost;
    'view-state-outgoing': OutgoingHost;
    'view-state-incoming': IncomingHost;
    'view-state-client-only': ClientOnlyHost;
    'view-state-container': ContainerHost;
    'view-state-switching-href': SwitchingHrefHost;
    'view-state-switching-sref': SwitchingSrefHost;
  }
}

/** A container controller over one relative link, routed as the `b` view. */
@customElement('view-state-container')
class ContainerHost extends LitElement {
  readonly section = new SrefStatusController(this);

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a href=${srefHref('.leaf')}>Leaf</a>`;
  }
}

/** A provider on `root` that hands out `current`, and replaces it for every subscriber on `replace`. */
/** A router provider a spec drives, counting what it was asked. */
interface ReplacingProvider {
  /** Hands `next` to every subscriber, which stays subscribed. */
  replace: (next: UIRouterLit) => void;
  /** The `context-request`s it answered. */
  requests: () => number;
  /** The subscriptions it holds. */
  subscribed: () => number;
}

const replacingProvider = (
  root: Element,
  initial: UIRouterLit,
): ReplacingProvider => {
  // one unsubscribe per subscriber, handed out on every call, as @lit/context does
  const subscribers = new Map<
    (value: UIRouterLit, unsubscribe: () => void) => void,
    () => void
  >();

  let current = initial;
  let requests = 0;

  root.addEventListener('context-request', (event) => {
    if (!isContextRequest(event, routerContext)) return;
    event.stopImmediatePropagation();
    requests++;
    const { callback } = event;

    if (event.subscribe) {
      const unsubscribe = (): void => {
        subscribers.delete(callback);
      };

      subscribers.set(callback, unsubscribe);
      callback(current, unsubscribe);
    } else {
      callback(current);
    }
  });

  return {
    replace(next) {
      current = next;

      // each subscriber stays subscribed, as a @lit/context provider keeps it
      for (const [callback, unsubscribe] of [...subscribers]) {
        callback(next, unsubscribe);
      }
    },
    requests: () => requests,
    subscribed: () => subscribers.size,
  };
};

describe('a controller given options.router, waiting on its view', () => {
  it('holds one router subscription across moves, and drops it once the name stops waiting', async () => {
    const first = createTestRouter(states());
    const mid = createTestRouter(states());
    await routerGo(first, 'rel');
    const root = document.createElement('div');
    document.body.append(root);
    replacingProvider(root, first);
    const view = document.createElement('ui-view');
    root.append(view);
    await view.updateComplete;
    await tick();
    const wrapper = document.createElement('div');
    view.append(wrapper);
    // stands between the host and its view, counting what the host asks
    const between = replacingProvider(wrapper, first);

    explicitRouter = router;
    const host = document.createElement('view-state-relative');
    wrapper.append(host);
    await host.updateComplete;

    expect(host.leaf.status).toBeUndefined();
    expect(between.requests()).toBe(1);
    expect(between.subscribed()).toBe(1);

    between.replace(mid);
    between.replace(first);

    expect(between.requests()).toBe(1);
    expect(between.subscribed()).toBe(1);

    host.leaf.retarget({ state: 'other' });

    expect(between.subscribed()).toBe(0);
    expect(errors).toEqual([]);
    first.dispose();
    mid.dispose();
  });
});

describe('a router replacement under enclosed relative links', () => {
  it('drops a link whose base the new router lacks, without throwing', async () => {
    const before = createTestRouter([
      { name: 'b', url: '/b', component: ContainerHost },
      { name: 'b.leaf', url: '/leaf' },
    ]);

    const after = createTestRouter([{ name: 'other', url: '/other' }]);

    await routerGo(before, 'b.leaf');
    const root = document.createElement('div');
    document.body.append(root);
    const provider = replacingProvider(root, before);
    root.append(document.createElement('ui-view'));
    await tick();
    await tick();
    const host = root.querySelector('view-state-container')!;

    expect(host.section.targetStates.map((target) => target.name())).toEqual([
      'b.leaf',
    ]);

    expect(() => provider.replace(after)).not.toThrow();
    await tick();

    expect(errors).toEqual([]);
    expect(host.section.targetStates).toEqual([]);
    before.dispose();
    after.dispose();
  });

  it('keeps a link whose state is unregistered through a states change on the same router', async () => {
    const same = createTestRouter([
      { name: 'b', url: '/b', component: ContainerHost },
    ]);

    await routerGo(same, 'b');
    const root = document.createElement('div');
    document.body.append(root);
    replacingProvider(root, same);
    root.append(document.createElement('ui-view'));
    await tick();
    await tick();
    const host = root.querySelector('view-state-container')!;

    const names = (): string[] =>
      host.section.targetStates.map((target) => target.name());

    // a target built before its state exists keeps the name it was given
    expect(names()).toEqual(['.leaf']);
    expect(host.section.status).toMatchObject({ active: false });

    same.stateRegistry.register({ name: 'unrelated', url: '/unrelated' });
    await tick();

    expect(names()).toEqual(['.leaf']);
    expect(host.section.status).toMatchObject({ active: false });

    same.stateRegistry.register({ name: 'b.leaf', url: '/leaf' });
    await routerGo(same, 'b.leaf');
    await tick();

    expect(errors).toEqual([]);
    expect(host.section.status).toMatchObject({ active: true, exact: true });
    same.dispose();
  });

  it("rebuilds no relative link against another router's state of the same name", () => {
    const first = createTestRouter([{ name: 'b' }, { name: 'b.leaf' }]);

    const second = createTestRouter([
      { name: 'b' },
      { name: 'b.leaf' },
      { name: 'abs' },
    ]);

    const targets = new SrefTargets();

    targets.attach(first);
    const link = document.createElement('a');
    const kept = document.createElement('a');

    document.body.append(link, kept);
    link.addEventListener(UI_SREF_TARGET_EVENT, (event) => {
      // SAFETY: only `uiSrefTargetEvent()` dispatches UI_SREF_TARGET_EVENT
      targets.onLink(event as UiSrefTargetEvent);
    });
    kept.addEventListener(UI_SREF_TARGET_EVENT, (event) => {
      // SAFETY: only `uiSrefTargetEvent()` dispatches UI_SREF_TARGET_EVENT
      targets.onLink(event as UiSrefTargetEvent);
    });
    link.dispatchEvent(
      uiSrefTargetEvent(
        first.stateService.target('.leaf', {}, { relative: 'b' }),
      ),
    );
    kept.dispatchEvent(uiSrefTargetEvent(first.stateService.target('abs')));

    targets.attach(second);
    targets.rebuild(true);

    expect(targets.list().map((target) => target.name())).toEqual(['abs']);

    link.dispatchEvent(
      uiSrefTargetEvent(
        second.stateService.target('.leaf', {}, { relative: 'b' }),
      ),
    );
    targets.rebuild(true);

    expect(targets.list().map((target) => target.$state())).toEqual([
      second.stateRegistry.matcher.find('abs'),
      second.stateRegistry.matcher.find('b.leaf'),
    ]);
    first.dispose();
    second.dispose();
  });
});

/** An `srefHref` link whose state a property sets, absolute first; no container re-renders it. */
@customElement('view-state-switching-href')
class SwitchingHrefHost extends LitElement {
  @property() state = 'other';

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a href=${srefHref(this.state)}>Link</a>`;
  }
}

/** The same, as a `uiSref` link. */
@customElement('view-state-switching-sref')
class SwitchingSrefHost extends LitElement {
  @property() state = 'other';

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a ${uiSref(this.state, {}, { assignHref: 'auto' })}>Link</a>`;
  }
}

describe.each([
  ['srefHref', 'view-state-switching-href'],
  ['uiSref', 'view-state-switching-sref'],
] as const)('%s switched from an absolute name to a relative one', (_, tag) => {
  it('withdraws its target, waits for the sleeping view, then resolves', async () => {
    const { routerEl, host } = serve(tag);
    const announced: string[] = [];

    host.addEventListener(UI_SREF_TARGET_EVENT, (event) => {
      // SAFETY: only `uiSrefTargetEvent()` dispatches UI_SREF_TARGET_EVENT
      announced.push((event as UiSrefTargetEvent).detail.targetState.name());
    });
    host.addEventListener(UI_SREF_TARGET_REMOVED_EVENT, () => {
      announced.push('withdrawn');
    });
    routerEl.uiRouter = router;
    await seeked();

    expect(getByText(host, 'Link').getAttribute('href')).toBe('#/other');

    host.state = '.leaf';
    await host.updateComplete;

    expect(announced.at(-1)).toBe('withdrawn');

    // nothing else re-renders the host: the link's own wait must
    await routerGo(router, 'rel.leaf');
    await tick();

    expect(errors).toEqual([]);
    expect(getByText(host, 'Link').getAttribute('href')).toBe('#/rel/leaf');
    expect(announced.at(-1)).toBe('rel.leaf');
  });
});

describe('awaitViewState', () => {
  const sleeping = (): ParentView => ({
    fqn: 'v',
    viewContext: undefined,
    uiRouter: router,
  });

  it('returns noUnsubscribe when nobody answers', () => {
    const target = document.createElement('div');

    expect(awaitViewState(target, sleeping(), () => {})).toBe(noUnsubscribe);
  });

  it('returns noUnsubscribe when the answer is final', () => {
    const root = document.createElement('div');
    const target = document.createElement('div');
    root.append(target);
    root.addEventListener('context-request', (event) => {
      if (!isContextRequest(event, viewStateContext)) return;
      event.stopImmediatePropagation();
      event.callback(sleeping(), noUnsubscribe);
    });

    expect(awaitViewState(target, sleeping(), () => {})).toBe(noUnsubscribe);
  });
});

describe('an adoption that a swap overtakes while the view registers', () => {
  it('tells a waiting subscriber the last router, then the state', async () => {
    const empty = createTestRouter(states());
    const settled = createTestRouter(states());
    const later = createTestRouter(states());

    await routerGo(settled, 'rel.leaf');
    await routerGo(later, 'rel');
    const root = document.createElement('div');

    document.body.append(root);
    const provider = replacingProvider(root, empty);
    const view = document.createElement('ui-view');

    root.append(view);
    await view.updateComplete;
    await tick();
    const probe = document.createElement('div');

    view.append(probe);
    const heard: string[] = [];

    const named = (value: UIRouter | undefined): string =>
      value === later ? 'later' : value === settled ? 'settled' : 'empty';

    requestContext(probe, routerContext, {
      subscribe: true,
      callback: (value) => heard.push(`router ${named(value)}`),
    });
    requestContext(probe, viewStateContext, {
      subscribe: true,
      callback: (value) =>
        heard.push(
          `state ${value.viewContext?.name} on ${named(value.uiRouter)}`,
        ),
    });

    const register = settled.viewService.registerUIView.bind(
      settled.viewService,
    );

    // the swap lands inside the registration it overtakes
    settled.viewService.registerUIView = (uiView) => {
      settled.viewService.registerUIView = register;
      provider.replace(later);

      return register(uiView);
    };

    provider.replace(settled);
    await tick();

    expect(errors).toEqual([]);
    expect(view.uiRouter).toBe(later);
    expect(heard).toEqual([
      'router empty',
      'state undefined on empty',
      'router later',
      'state rel on later',
    ]);
    empty.dispose();
    settled.dispose();
    later.dispose();
  });
});
