import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getByText } from '@testing-library/dom';
import { html, LitElement, nothing } from 'lit';
import type { TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';

import { UIRouterLit } from '../core.js';
import { LitStateDeclaration } from '../interface.js';
import { srefActiveClass, srefAriaCurrent } from '../sref-active.js';
import { srefHref } from '../sref-href.js';
import { SrefStatusController } from '../sref-status-controller.js';
import { uiSref } from '../ui-sref.js';
import { uiSrefActive } from '../ui-sref-active.js';
import { UIRouterLitElement } from '../ui-router.js';
import { UiView } from '../ui-view.js';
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

const serve = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
): Served<HTMLElementTagNameMap[K]> => {
  const routerEl = document.createElement('ui-router');
  document.body.append(routerEl);
  const view = document.createElement('ui-view');
  view.append(document.createComment('lit-part'));
  const wrapper = document.createElement('div');
  const host = document.createElement(tag);
  wrapper.append(host);
  appendParentFirst(routerEl, view, wrapper);

  return { routerEl, view, host };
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

  it('pushes the state once: a later state of the view reaches no host', async () => {
    const { routerEl, host } = serve('view-state-relative');
    await boot('settled', routerEl, router);

    await routerGo(router, 'other');

    expect(host.leaf.targetStates.map((target) => target.name())).toEqual([
      'rel.leaf',
    ]);
    expect(host.leaf.exact).toBe(false);
  });
});

describe('a view that never learns its state', () => {
  it('serves 50 reads from fields, dispatching nothing', async () => {
    const { host } = serve('view-state-relative');
    await host.updateComplete;
    let dispatched = 0;
    const count = (): void => void dispatched++;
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
    router.transitionService.onStart({}, () => void transitions++);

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

/** A routed class watching `.leaf` relative to its own state, recording when it is replaced. */
@customElement('view-state-outgoing')
class OutgoingHost extends LitElement {
  static last?: OutgoingHost;

  readonly leaf = new SrefStatusController(this, { state: '.leaf' });

  constructor() {
    super();
    OutgoingHost.last = this;
  }

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<a href=${srefHref('.leaf')}>Out</a>`;
  }
}

/** The class that replaces it, reading the outgoing host while both stand. */
@customElement('view-state-incoming')
class IncomingHost extends LitElement {
  static seen?: { connected: boolean; targets: string[]; href: string | null };

  override connectedCallback(): void {
    super.connectedCallback();
    const outgoing = OutgoingHost.last!;

    IncomingHost.seen = {
      connected: outgoing.isConnected,
      targets: outgoing.leaf.targetStates.map((target) => target.name()),
      href: outgoing.querySelector('a')!.getAttribute('href'),
    };
  }
}

describe('a class swap', () => {
  it('leaves the outgoing element on its own base while both stand', async () => {
    const swap = createTestRouter([
      { name: 'p', url: '/p', component: () => html`<ui-view></ui-view>` },
      { name: 'p.a', url: '/a', component: OutgoingHost },
      { name: 'p.a.leaf', url: '/leaf' },
      { name: 'p.b', url: '/b', component: IncomingHost },
      { name: 'p.b.leaf', url: '/leaf' },
    ]);

    const routerEl = document.createElement('ui-router');
    routerEl.uiRouter = swap;
    routerEl.append(document.createElement('ui-view'));
    document.body.append(routerEl);
    await routerGo(swap, 'p.a');
    await tick();

    await routerGo(swap, 'p.b');
    await tick();

    expect(IncomingHost.seen).toEqual({
      connected: true,
      targets: ['p.a.leaf'],
      href: '#/p/a/leaf',
    });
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

declare global {
  interface HTMLElementTagNameMap {
    'view-state-relative': RelativeHost;
    'view-state-directives': DirectivesHost;
    'view-state-element-parts': ElementPartsHost;
    'view-state-outgoing': OutgoingHost;
    'view-state-incoming': IncomingHost;
    'view-state-client-only': ClientOnlyHost;
  }
}
