import { describe, it, expect, vi } from 'vitest';
import { render } from '@lit-labs/ssr';
import { collectResultSync } from '@lit-labs/ssr/lib/render-result.js';
import { memoryLocationPlugin } from '@uirouter/core';
import { getByRole, getByText, queryByRole } from '@testing-library/dom';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';
import { html, LitElement } from 'lit';
import type { TemplateResult } from 'lit';
import { classMap } from 'lit/directives/class-map.js';

import { UIRouterLit } from '../core.js';
import { provideRouter, withRouterSync } from '../context.js';
import { srefActiveClass, srefAriaCurrent } from '../sref-active.js';
import { srefHref } from '../sref-href.js';
import { SrefStatusController } from '../sref-status-controller.js';

// @lit-labs/ssr's root event target: what `provideRouter` serves elements from.
// SAFETY: the @lit-labs/ssr DOM shim installs `litServerRoot` on globalThis
const litServerRoot = (globalThis as { litServerRoot?: EventTarget })
  .litServerRoot;

const emit = (template: TemplateResult): string =>
  collectResultSync(render(template));

const body = (out: string): HTMLElement => parseHtml(out).body;

// Core's memory location is hash-shaped; path-shaped hrefs are lit-ui-router-ssr's to assert.
const sheetRouter = (): UIRouterLit => {
  const router = new UIRouterLit();
  router.plugin(memoryLocationPlugin);
  router.stateRegistry.register({ name: 'sheet', url: '/sheet/:num' });
  router.stateRegistry.register({ name: 'index', url: '/' });
  router.urlService.url('/sheet/7B');

  return router;
};

/** A router settled on `/sheet/7B`, as a request handler hands one over. */
const startedRouter = async (): Promise<UIRouterLit> => {
  const router = sheetRouter();

  const settled = new Promise<void>((resolve) =>
    router.transitionService.onSuccess({}, () => {
      resolve();
    }),
  );

  router.start();
  await settled;

  return router;
};

const sheetLink = (): TemplateResult =>
  html`<a href=${srefHref('sheet', { num: '7B' })}>7B</a>`;

const navLink = (state: string, params: Record<string, string>) =>
  html`<a
    href=${srefHref(state, params)}
    class="nav ${srefActiveClass({
      state,
      params,
      activeClasses: ['active'],
      exactClasses: ['exact'],
    })}"
    aria-current=${srefAriaCurrent({ state, params })}
    >7B</a
  >`;

describe('srefHref on the server', () => {
  it('emits the href from the render-scoped router slot', () => {
    const out = withRouterSync(sheetRouter(), () => emit(sheetLink()));

    expect(
      getByRole(body(out), 'link', { name: '7B' }).getAttribute('href'),
    ).toBe('#/sheet/7B');
  });

  it('ignores a provider on the render root: the directive reads the scope, not the tree', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const uninstall = provideRouter(litServerRoot!, sheetRouter());

    const out = emit(sheetLink());
    uninstall();

    expect(queryByRole(body(out), 'link')).toBeNull();
    expect(getByText(body(out), '7B').hasAttribute('href')).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('leaves the attribute off, and stays quiet, with no router in reach', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const out = emit(sheetLink());

    expect(queryByRole(body(out), 'link')).toBeNull();
    expect(getByText(body(out), '7B').hasAttribute('href')).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('async resolves ahead of the sync render', () => {
  it('settle in the awaited transition, and the render reads them', async () => {
    const router = new UIRouterLit();
    router.plugin(memoryLocationPlugin);
    router.stateRegistry.register({
      name: 'sheet',
      url: '/sheet/:num',
      resolve: {
        title: () =>
          new Promise<string>((resolve) => {
            setTimeout(() => resolve('Sheet 7B'), 5);
          }),
      },
    });
    router.urlService.url('/sheet/7B');

    const settled = new Promise<void>((resolve) =>
      router.transitionService.onSuccess({}, () => {
        resolve();
      }),
    );

    router.start();
    await settled;

    const out = withRouterSync(router, () =>
      emit(
        html`<h1>
          ${router.globals.successfulTransitions
            .peekTail()
            .injector()
            .get('title')}
        </h1>`,
      ),
    );

    expect(router.globals.current.name).toBe('sheet');
    expect(
      queryByRole(body(out), 'heading', { name: 'Sheet 7B' }),
    ).not.toBeNull();
  });
});

describe('the sref status directives on the server', () => {
  it('marks the state the request settled on', async () => {
    const router = await startedRouter();

    const out = withRouterSync(router, () =>
      emit(navLink('sheet', { num: '7B' })),
    );

    const link = getByRole(body(out), 'link', { name: '7B', current: 'page' });
    expect([...link.classList]).toEqual(['nav', 'active', 'exact']);
  });

  it('leaves an inactive state unmarked', async () => {
    const router = await startedRouter();

    const out = withRouterSync(router, () => emit(navLink('index', {})));

    const link = getByRole(body(out), 'link', { name: '7B' });
    expect([...link.classList]).toEqual(['nav']);
    expect(link.hasAttribute('aria-current')).toBe(false);
  });

  it('ignores a provider on the render root: the directives read the scope, not the tree', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const uninstall = provideRouter(litServerRoot!, await startedRouter());

    const out = emit(navLink('sheet', { num: '7B' }));
    uninstall();

    // no router, so no href and no link role
    const link = getByText(body(out), '7B');
    expect(link.getAttribute('class')).toBe('nav ');
    expect(link.hasAttribute('aria-current')).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('leaves the attributes as authored, and stays quiet, with no router', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const out = emit(navLink('sheet', { num: '7B' }));

    // no router, so no href and no link role
    const link = getByText(body(out), '7B');
    expect(link.getAttribute('class')).toBe('nav ');
    expect(link.hasAttribute('aria-current')).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

/** A router-discovering controller's host: @lit-labs/ssr never connects it. */
class StatusLink extends LitElement {
  private readonly status = new SrefStatusController(this, {
    state: 'sheet',
    params: { num: '7B' },
  });

  override render(): TemplateResult {
    return html`<a
      href=${srefHref('sheet', { num: '7B' })}
      class=${classMap({ active: this.status.active, exact: this.status.exact })}
      aria-current=${this.status.ariaCurrent()}
      >7B</a
    >`;
  }
}

customElements.define('status-link', StatusLink);

/** The declarative shadow root the server wrote, parsed as a document of its own. */
const shadowBody = (out: string): HTMLElement =>
  body(body(out).querySelector('status-link > template')!.innerHTML);

describe('SrefStatusController on the server', () => {
  it('discovers the render-scoped router, so the served status matches the client', async () => {
    const router = await startedRouter();

    const out = withRouterSync(router, () =>
      emit(html`<status-link></status-link>`),
    );

    const link = getByRole(shadowBody(out), 'link', {
      name: '7B',
      current: 'page',
    });

    expect([...link.classList]).toEqual(['active', 'exact']);
  });

  it('leaves the status off with no router in scope', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const out = emit(html`<status-link></status-link>`);

    // no router, so no href and no link role
    const link = getByText(shadowBody(out), '7B');
    expect(link.hasAttribute('aria-current')).toBe(false);
    expect([...link.classList]).toEqual([]);
    warn.mockRestore();
  });
});
