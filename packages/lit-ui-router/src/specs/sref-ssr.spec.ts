import { describe, it, expect, vi } from 'vitest';
import { render } from '@lit-labs/ssr';
import { collectResultSync } from '@lit-labs/ssr/lib/render-result.js';
import { memoryLocationPlugin } from '@uirouter/core';
import { getByRole, getByText, queryByRole } from '@testing-library/dom';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';
import { html, LitElement, nothing } from 'lit';
import type { TemplateResult } from 'lit';
import { classMap } from 'lit/directives/class-map.js';

import { UIRouterLit } from '../core.js';
import { provideRouter, withRouterSync } from '../context.js';
import { srefActiveClass, srefAriaCurrent } from '../sref-active.js';
import { srefHref } from '../sref-href.js';
import { SrefStatusController } from '../sref-status-controller.js';
import { viewContextSlot } from '../scoped-view-context.js';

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
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

/** Outside any render-scoped view context, a relative name has no base. */
class RelativeStatusLink extends LitElement {
  private readonly status = new SrefStatusController(this, {
    state: '.detail',
  });

  override render(): TemplateResult {
    return html`<a
      class=${classMap({ active: this.status.active })}
      aria-current=${this.status.ariaCurrent()}
      >Detail</a
    >`;
  }
}

customElements.define('relative-status-link', RelativeStatusLink);

/** Targets from the constructor, as a property setter would before render. */
class RetargetedStatusLink extends LitElement {
  private readonly status = new SrefStatusController(this);

  constructor() {
    super();
    this.status.retarget({ state: 'sheet', params: { num: '7B' } });
  }

  override render(): TemplateResult {
    return html`<a
      href=${srefHref('sheet', { num: '7B' })}
      aria-current=${this.status.ariaCurrent()}
      >7B</a
    >`;
  }
}

customElements.define('retargeted-status-link', RetargetedStatusLink);

const shadowOf = (out: string, tag: string): HTMLElement =>
  body(body(out).querySelector(`${tag} > template`)!.innerHTML);

describe('relative state names on the server', () => {
  it('leaves a discovering controller status-less instead of throwing', async () => {
    const router = await startedRouter();

    const out = withRouterSync(router, () =>
      emit(html`<relative-status-link></relative-status-link>`),
    );

    const link = getByText(shadowOf(out, 'relative-status-link'), 'Detail');
    expect(link.hasAttribute('aria-current')).toBe(false);
    expect([...link.classList]).toEqual([]);
  });

  it('leaves the sref directives unwritten instead of throwing', async () => {
    const router = await startedRouter();

    const out = withRouterSync(router, () => emit(navLink('.detail', {})));

    const link = getByText(body(out), '7B');
    expect(link.hasAttribute('href')).toBe(false);
    expect(link.getAttribute('class')).toBe('nav ');
    expect(link.hasAttribute('aria-current')).toBe(false);
  });

  it('treats an empty relative base as none', async () => {
    const router = await startedRouter();

    const out = withRouterSync(router, () =>
      emit(
        html`<a href=${srefHref('.', { num: '7B' }, { relative: '' })}>7B</a>`,
      ),
    );

    expect(getByText(body(out), '7B').hasAttribute('href')).toBe(false);
  });

  it('resolves against an explicit relative base', async () => {
    const router = await startedRouter();

    const out = withRouterSync(router, () =>
      emit(
        html`<a
          href=${srefHref('.', { num: '7B' }, { relative: 'sheet' })}
          aria-current=${srefAriaCurrent({
            state: '.',
            params: { num: '7B' },
            options: { relative: 'sheet' },
          })}
          >7B</a
        >`,
      ),
    );

    getByRole(body(out), 'link', { name: '7B', current: 'page' });
  });
});

describe('SrefStatusController retargeted before its first read on the server', () => {
  it('still discovers the render-scoped router', async () => {
    const router = await startedRouter();

    const out = withRouterSync(router, () =>
      emit(html`<retargeted-status-link></retargeted-status-link>`),
    );

    getByRole(shadowOf(out, 'retargeted-status-link'), 'link', {
      name: '7B',
      current: 'page',
    });
  });
});

/** Retargets to a relative name after a first read against the render-scoped router. */
class LateRelativeStatusLink extends LitElement {
  private readonly status = new SrefStatusController(this, { state: 'sheet' });

  override render(): TemplateResult {
    const before = this.status.active;
    this.status.retarget({ state: '.detail' });

    return html`<a aria-current=${this.status.ariaCurrent()}
      >${before ? 'Was active' : 'Was inactive'}</a
    >`;
  }
}

customElements.define('late-relative-status-link', LateRelativeStatusLink);

describe('a relative retarget after a server read', () => {
  it('leaves the status off instead of throwing', async () => {
    const router = await startedRouter();

    const out = withRouterSync(router, () =>
      emit(html`<late-relative-status-link></late-relative-status-link>`),
    );

    const link = getByText(
      shadowOf(out, 'late-relative-status-link'),
      'Was active',
    );

    expect(link.hasAttribute('aria-current')).toBe(false);
  });
});

/** A router settled on the nested `books.detail`, so `books` is active but not exact. */
const booksRouter = async (): Promise<UIRouterLit> => {
  const router = new UIRouterLit();
  router.plugin(memoryLocationPlugin);
  router.stateRegistry.register({ name: 'books', url: '/books' });
  router.stateRegistry.register({ name: 'books.detail', url: '/:id' });
  router.stateRegistry.register({ name: 'index', url: '/' });
  router.urlService.url('/books/7');

  const settled = new Promise<void>((resolve) =>
    router.transitionService.onSuccess({}, () => {
      resolve();
    }),
  );

  router.start();
  await settled;

  return router;
};

/** Reads one controller per target, as a nav bar would. */
class BooksNav extends LitElement {
  private readonly books = new SrefStatusController(this, { state: 'books' });

  private readonly index = new SrefStatusController(this, { state: 'index' });

  private readonly detail = new SrefStatusController(this, {
    state: '.detail',
    params: { id: '7' },
    options: { relative: 'books' },
  });

  override render(): TemplateResult {
    const link = (name: string, status: SrefStatusController) =>
      html`<a
        href="#"
        class=${classMap({ active: status.active, exact: status.exact })}
        aria-current=${status.ariaCurrent()}
        >${name}</a
      >`;

    return html`${link('Books', this.books)} ${link('Index', this.index)}
    ${link('Detail', this.detail)}`;
  }
}

customElements.define('books-nav', BooksNav);

describe('SrefStatusController statuses on the server', () => {
  it('marks an active ancestor active but not exact, and leaves an inactive target off', async () => {
    const router = await booksRouter();

    const out = withRouterSync(router, () =>
      emit(html`<books-nav></books-nav>`),
    );

    const shadow = shadowOf(out, 'books-nav');
    const books = getByRole(shadow, 'link', { name: 'Books' });
    expect([...books.classList]).toEqual(['active']);
    expect(books.hasAttribute('aria-current')).toBe(false);

    const index = getByRole(shadow, 'link', { name: 'Index' });
    expect([...index.classList]).toEqual([]);
    expect(index.hasAttribute('aria-current')).toBe(false);
  });

  it('resolves a relative name against an explicit `options.relative`', async () => {
    const router = await booksRouter();

    const out = withRouterSync(router, () =>
      emit(html`<books-nav></books-nav>`),
    );

    const detail = getByRole(shadowOf(out, 'books-nav'), 'link', {
      name: 'Detail',
      current: 'page',
    });

    expect([...detail.classList]).toEqual(['active', 'exact']);
  });
});

/** One controller a spec reads directly, as a host's render would. */
class BooksHost extends LitElement {
  readonly books = new SrefStatusController(this, { state: 'books' });
}

customElements.define('books-host', BooksHost);

/** A sticky routed class keeps one instance across a router's prerendered paths. */
describe('one unconnected host read across server renders', () => {
  it('serves each render the status of its own router state', async () => {
    const router = await booksRouter();
    const { books } = new BooksHost();

    expect(withRouterSync(router, () => books.active)).toBe(true);

    await router.stateService.go('index');

    expect(withRouterSync(router, () => books.active)).toBe(false);
  });

  it('holds no router once the render scope closes', async () => {
    const router = await booksRouter();
    const { books } = new BooksHost();

    expect(withRouterSync(router, () => books.router)).toBe(router);
    expect(books.router).toBeUndefined();
    expect(books.status).toBeUndefined();
  });

  it('reads the router of the render in progress', async () => {
    const first = await booksRouter();
    const second = await booksRouter();
    await second.stateService.go('index');
    const { books } = new BooksHost();

    expect(withRouterSync(first, () => books.active)).toBe(true);
    expect(withRouterSync(second, () => books.router)).toBe(second);
    expect(withRouterSync(second, () => books.active)).toBe(false);
  });
});

/** A sticky host's controller bound to a router up front. */
class StickyHost extends LitElement {
  readonly bound: SrefStatusController;

  constructor(router: UIRouterLit) {
    super();
    this.bound = new SrefStatusController(this, { state: 'books', router });
  }
}

customElements.define('sticky-host', StickyHost);

describe('a sticky host read across prerendered paths', () => {
  it('recomputes a controller bound to an explicit router during each render', async () => {
    const router = await booksRouter();
    const { bound } = new StickyHost(router);

    expect(withRouterSync(router, () => bound.exact)).toBe(false);
    expect(withRouterSync(router, () => bound.active)).toBe(true);

    await router.stateService.go('index');

    expect(withRouterSync(router, () => bound.active)).toBe(false);
    expect(withRouterSync(router, () => bound.ariaCurrent())).toBe(nothing);
  });

  it('reads its explicit router, never the one the render scoped', async () => {
    const bound = await booksRouter();
    const scoped = await booksRouter();
    await scoped.stateService.go('index');
    const { bound: books } = new StickyHost(bound);

    expect(withRouterSync(scoped, () => books.router)).toBe(bound);
    expect(withRouterSync(scoped, () => books.active)).toBe(true);
    expect(withRouterSync(scoped, () => books.targetStates[0]?.name())).toBe(
      'books',
    );
  });

  it('leaves an explicit-router relative name unbuilt in a server render, without the scoped router as its base', async () => {
    const bound = await booksRouter();
    const scoped = await booksRouter();

    const host = withRouterSync(
      scoped,
      () =>
        new (class extends LitElement {
          readonly status = new SrefStatusController(this, {
            state: '.detail',
            params: { id: '7' },
            router: bound,
          });
        })(),
    );

    expect(withRouterSync(scoped, () => host.status.status)).toBeUndefined();
    expect(host.status.status).toBeUndefined();
  });

  it('builds no explicit-router relative name before its host connects to a view', async () => {
    const router = await booksRouter();

    const host = new (class extends LitElement {
      readonly status = new SrefStatusController(this, {
        state: '.detail',
        router,
      });
    })();

    expect(host.status.status).toBeUndefined();
    expect(host.status.router).toBe(router);
  });

  it('leaves an explicit-router relative retarget unbuilt in a server render', async () => {
    const router = await booksRouter();
    const { bound } = new StickyHost(router);

    withRouterSync(router, () => bound.retarget({ state: '.detail' }));

    expect(withRouterSync(router, () => bound.status)).toBeUndefined();
  });

  it('throws on an explicit-router relative retarget outside a server render, as before', async () => {
    const router = await booksRouter();
    const { bound } = withRouterSync(router, () => new StickyHost(router));

    expect(() => bound.retarget({ state: '.detail' })).toThrow(
      "No reference point given for path '.detail'",
    );
  });
});

/** Runs `run` as a served `<ui-view>` for `state` would, marking `router` as lit-ui-router-ssr does. */
const serving = <T>(router: UIRouterLit, state: string, run: () => T): T => {
  // SAFETY: the slot is an optional member `UIRouter` does not declare
  const slot = router as { [viewContextSlot]?: string };
  slot[viewContextSlot] = state;

  try {
    return withRouterSync(router, run);
  } finally {
    delete slot[viewContextSlot];
  }
};

/** A relative name with params, as a routed `books` class would watch it. */
class ServedDetailLink extends LitElement {
  readonly detail = new SrefStatusController(this, {
    state: '.detail',
    params: { id: '7' },
  });

  override render(): TemplateResult {
    return html`<a
      href=${srefHref('.detail', { id: '7' })}
      class=${classMap({ active: this.detail.active })}
      aria-current=${this.detail.ariaCurrent()}
      >Detail</a
    >`;
  }
}

customElements.define('served-detail-link', ServedDetailLink);

describe('relative state names inside a served view', () => {
  it('resolves a discovering controller against the served state', async () => {
    const router = await booksRouter();

    const out = serving(router, 'books', () =>
      emit(html`<served-detail-link></served-detail-link>`),
    );

    const link = getByRole(shadowOf(out, 'served-detail-link'), 'link', {
      name: 'Detail',
      current: 'page',
    });

    expect(link.getAttribute('href')).toBe('#/books/7');
    expect([...link.classList]).toEqual(['active']);
  });

  it('resolves the sref directives against the served state', async () => {
    const router = await booksRouter();

    const out = serving(router, 'books', () =>
      emit(navLink('.detail', { id: '7' })),
    );

    const link = getByRole(body(out), 'link', { name: '7B', current: 'page' });
    expect(link.getAttribute('href')).toBe('#/books/7');
    expect([...link.classList]).toEqual(['nav', 'active', 'exact']);
  });

  it('derives each read and keeps nothing once the view closes', async () => {
    const router = await booksRouter();
    const { detail } = new ServedDetailLink();

    expect(serving(router, 'books', () => detail.exact)).toBe(true);
    expect(withRouterSync(router, () => detail.status)).toBeUndefined();
    expect(detail.status).toBeUndefined();
  });

  it("reads a bound router's own served view, never the scoped router's", async () => {
    const bound = await booksRouter();
    const scoped = await booksRouter();

    const host = new (class extends LitElement {
      readonly status = new SrefStatusController(this, {
        state: '.detail',
        params: { id: '7' },
        router: bound,
      });
    })();

    expect(serving(scoped, 'books', () => host.status.status)).toBeUndefined();
    expect(serving(scoped, 'books', () => host.status.exact)).toBe(false);
    expect(
      serving(bound, 'books', () =>
        withRouterSync(scoped, () => host.status.exact),
      ),
    ).toBe(true);
  });
});
