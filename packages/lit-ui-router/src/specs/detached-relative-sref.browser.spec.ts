import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { html, LitElement, nothing, render } from 'lit';
import type { TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';

import { parentUiViewContext, requestContext } from '../context.js';
import type { UIRouterLit } from '../core.js';
import type { LitStateDeclaration } from '../interface.js';
import { srefActiveClass } from '../sref-active.js';
import { srefHref } from '../sref-href.js';
import { uiSref } from '../ui-sref.js';
import { uiSrefActive } from '../ui-sref-active.js';
import { UiViewController } from '../ui-view-controller.js';
import '../ui-router.register.js';
import '../ui-view.register.js';
import { createTestRouter, routerGo, tick } from './test-utils.js';

// Browser-only: happy-dom connects a re-attached page's views child-first.

/** A routed host whose outlet is a {@link UiViewController}, not a `<ui-view>`. */
@customElement('detached-outlet-host')
class OutletHost extends LitElement {
  private readonly outlet = new UiViewController(this);

  override render(): ReturnType<UiViewController['outlet']> {
    return this.outlet.outlet();
  }
}

const card = (): TemplateResult => html`<div id="card"></div>`;

const statesUnder = (
  parent: LitStateDeclaration['component'],
): LitStateDeclaration[] => [
  { name: 'p', url: '/p', component: parent },
  { name: 'p.c', url: '/c', component: card },
  { name: 'p.c.leaf', url: '/leaf' },
];

// `.leaf` exists under the card's own state alone, so a base from any other view shows
const links: [string, () => TemplateResult][] = [
  ['uiSref', () => html`<a ${uiSref('.leaf')}>leaf</a>`],
  ['srefHref', () => html`<a href=${srefHref('.leaf')}>leaf</a>`],
  [
    'srefActiveClass',
    () =>
      html`<a class=${srefActiveClass({ state: '.leaf', exactClasses: ['on'] })}
        >leaf</a
      >`,
  ],
  [
    'uiSrefActive',
    () =>
      html`<a ${uiSrefActive({ state: '.leaf', exactClasses: ['on'] })}
        >leaf</a
      >`,
  ],
];

const errors: string[] = [];

const onError = (event: ErrorEvent): void => {
  errors.push(event.message);
  // an expected core error must not reach vitest's own listener
  event.preventDefault();
  event.stopImmediatePropagation();
};

const onRejection = (event: PromiseRejectionEvent): void => {
  errors.push(String(event.reason));
  event.preventDefault();
  event.stopImmediatePropagation();
};

let page: HTMLElement;

let router: UIRouterLit;

beforeEach(() => {
  errors.length = 0;
  window.addEventListener('error', onError, true);
  window.addEventListener('unhandledrejection', onRejection, true);
  page = document.createElement('div');
  document.body.append(page);
});

afterEach(async () => {
  page.remove();
  await tick();
  window.removeEventListener('error', onError, true);
  window.removeEventListener('unhandledrejection', onRejection, true);
  router.dispose();
});

/** Mounts `content` under a `<ui-router>`, and settles `state`. */
const mount = async (
  states: LitStateDeclaration[],
  content: TemplateResult,
  state?: string,
): Promise<void> => {
  router = createTestRouter(states);
  render(html`<ui-router .uiRouter=${router}>${content}</ui-router>`, page);
  await tick();

  if (state) await routerGo(router, state);
  await tick();
};

const find = (root: ParentNode, selector: string): HTMLElement | null => {
  const found = root.querySelector<HTMLElement>(selector);

  if (found) return found;

  for (const { shadowRoot } of root.querySelectorAll('*')) {
    const nested = shadowRoot && find(shadowRoot, selector);

    if (nested) return nested;
  }

  return null;
};

/**
 * Renders `link` into the routed card and removes the page in the same task.
 * Lit's standalone `render()` is never told its container left the document,
 * so the directive still counts as connected when its queued lookup runs.
 */
const removeRightAfterRender = async (link: TemplateResult): Promise<void> => {
  render(link, find(page, '#card')!);
  page.remove();
  await tick();
  await tick();
};

/** Whether the page's one link names `p.c.leaf`, by its href or, for a status directive, its class. */
const namesLeaf = (): boolean => {
  const anchor = find(page, 'a')!;

  return (
    anchor.getAttribute('href') === '#/p/c/leaf' ||
    anchor.classList.contains('on')
  );
};

const outlets: [string, LitStateDeclaration['component']][] = [
  ['<ui-view>', () => html`<ui-view></ui-view>`],
  ['UiViewController', OutletHost],
];

describe.each(outlets)(
  'a relative link whose page is removed before its lookup runs (%s)',
  (_outlet, parent) => {
    beforeEach(() =>
      mount(statesUnder(parent), html`<ui-view></ui-view>`, 'p.c.leaf'),
    );

    it.each(links)(
      '%s reports nothing, and is resolved against its own view',
      async (_name, link) => {
        await removeRightAfterRender(link());

        expect(errors).toEqual([]);
        expect(namesLeaf()).toBe(true);
      },
    );

    it.each(links)(
      '%s is resolved once the page is back',
      async (_name, link) => {
        await removeRightAfterRender(link());
        document.body.append(page);
        await tick();

        expect(errors).toEqual([]);
        expect(namesLeaf()).toBe(true);
      },
    );

    it('navigates from a link the page brought back', async () => {
      await removeRightAfterRender(html`<a href=${srefHref('^')}>up</a>`);
      document.body.append(page);
      await tick();
      find(page, 'a')!.click();
      await tick();
      await tick();

      expect(router.globals.current.name).toBe('p');
    });
  },
);

describe('a relative link removed before its view knows its state', () => {
  it.each([
    ['uiSref', html`<a ${uiSref('.c')}>child</a>`],
    ['srefHref', html`<a href=${srefHref('.c')}>child</a>`],
  ])(
    '%s waits, and resolves once the page is back and the view learns it',
    async (_name, link) => {
      await mount(statesUnder(card), html`${nothing}`);
      const view = document.createElement('ui-view');
      // a leading part marker makes the interior a render the view holds, not its fallback set
      view.append(document.createComment('lit-part'));
      const held = document.createElement('div');
      held.id = 'card';
      view.append(held);
      find(page, 'ui-router')!.append(view);

      await removeRightAfterRender(link);
      const anchor = held.querySelector('a')!;

      expect(anchor.hasAttribute('href')).toBe(false);

      document.body.append(page);
      await routerGo(router, 'p');
      await tick();

      expect(errors).toEqual([]);
      expect(anchor.getAttribute('href')).toBe('#/p/c');
    },
  );
});

describe('the public parent-view context of a removed page', () => {
  it('goes unanswered until the page is back', async () => {
    await mount(
      statesUnder(() => html`<ui-view></ui-view>`),
      html`<ui-view></ui-view>`,
      'p.c',
    );
    const held = find(page, '#card')!;
    const view = held.closest('ui-view');

    expect(requestContext(held, parentUiViewContext)).toBe(view);

    page.remove();

    expect(requestContext(held, parentUiViewContext)).toBeUndefined();

    document.body.append(page);

    expect(requestContext(held, parentUiViewContext)).toBe(view);
  });
});

describe('a relative link in the document, outside any view', () => {
  it.each(links)("%s still reports core's error", async (_name, link) => {
    await mount(statesUnder(card), html`<div id="card"></div>`);
    render(link(), find(page, '#card')!);
    await tick();
    await tick();

    expect(errors).toEqual([
      expect.stringContaining("No reference point given for path '.leaf'"),
    ]);
  });
});
