import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import {
  getAllByRole,
  getByRole,
  getByText,
  queryByRole,
  waitFor,
  within,
} from '@testing-library/dom';
import { memoryLocationPlugin } from '@uirouter/core';
import { html, LitElement, render } from 'lit';
import { UIRouterLit, type LitStateDeclaration } from 'lit-ui-router';

import { DevtoolsPlugin } from '../plugin.ts';
import { litViewLocator } from '../lit-ui-router.ts';
import type { DevtoolsPanel } from '../element/panel.ts';
import type { UIRouterDevtools } from '../ui-router-devtools.ts';

// A routed element with a shadow root, so a nested view is found across it.
class TestMail extends LitElement {
  render() {
    return html`<ui-view name="list"></ui-view
      ><ui-view name="content"></ui-view>`;
  }
}

customElements.define('test-mail', TestMail);

const routers: UIRouterLit[] = [];

afterEach(() => {
  for (const router of routers.splice(0)) router.dispose();
  document.body.replaceChildren();
  localStorage.clear();
});

// SAFETY: testing-library types its container as HTMLElement and only calls querySelectorAll on it
const shadow = (element: UIRouterDevtools): HTMLElement =>
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a ShadowRoot is a DocumentFragment, never an HTMLElement
  element.renderRoot as unknown as HTMLElement;

// SAFETY: the element `./define` registers is a DevtoolsPanel
const panelOf = (element: UIRouterDevtools) => element as DevtoolsPanel;

const overlay = () =>
  document.body.querySelector<HTMLElement>('[data-ui-router-devtools-view]');

/**
 * The Views' tree once it holds every named item: its chunk has loaded, the room has been measured and the snapshot
 * after the last sync has been drawn.
 */
const drawn = (
  element: UIRouterDevtools,
  names: readonly (string | RegExp)[],
) =>
  waitFor(() => {
    const tree = getByRole(shadow(element), 'tree', { name: /Views/ });

    for (const name of names) getByRole(tree, 'treeitem', { name });

    return tree;
  });

const item = (tree: HTMLElement, name: string | RegExp) =>
  waitFor(() => getByRole(tree, 'treeitem', { name }));

interface MailApp {
  locate?: boolean;
  /** Names of empty views drawn beside the root view. */
  asides?: readonly string[];
  width?: number;
}

const mailApp = async ({
  locate = true,
  asides = [],
  width = 1280,
}: MailApp = {}) => {
  await page.viewport(width, 800);

  const router = new UIRouterLit();
  routers.push(router);
  router.plugin(memoryLocationPlugin);
  router.stateService.defaultErrorHandler(() => {});

  const states: LitStateDeclaration[] = [
    {
      name: 'mail',
      url: '/mail',
      views: {
        $default: TestMail,
        // No `<ui-view name="side">` exists at the root, so no view takes it.
        side: () => html`<p>side</p>`,
      },
    },
    {
      name: 'mail.list',
      url: '/list',
      views: { list: () => html`<p>messages</p>` },
    },
    { name: 'home', url: '/home', component: () => html`<p>home</p>` },
  ];

  for (const state of states) router.stateRegistry.register(state);

  const host = document.createElement('main');
  document.body.append(host);
  render(
    html`<ui-view .uiRouter=${router}></ui-view>${asides.map(
        (name) => html`<ui-view name=${name} .uiRouter=${router}></ui-view>`,
      )}`,
    host,
  );

  const { element } = router.plugin(DevtoolsPlugin, {
    ...(locate && { viewLocator: litViewLocator }),
  });

  await router.stateService.go('mail.list');
  await element.updateComplete;
  getByRole(shadow(element), 'button', { name: /Router/ }).click();
  await element.updateComplete;
  getByRole(shadow(element), 'button', { name: 'views' }).click();

  const tree = await drawn(element, [
    /^\$default mail$/,
    /^list mail\.list$/,
    /^content Empty$/,
    ...asides.map((name) => `${name} Empty`),
  ]);

  return { router, element, tree };
};

// The Views are a lazy chunk; loaded once here, a cold transform never counts against a wait in a spec.
beforeAll(() => import('../element/viewmap.ts'));

const press = (element: UIRouterDevtools, key: string) =>
  element.shadowRoot?.activeElement?.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, composed: true }),
  );

describe('the Views', () => {
  it('draws each ui-view inside the view that holds it, named by its visible text and described with what fills it', async () => {
    const { element, tree } = await mailApp();

    const items = await waitFor(() => {
      const found = getAllByRole(tree, 'treeitem');

      expect(found).toHaveLength(3);

      return found;
    });

    expect(
      items.map((item) => [
        item.getAttribute('aria-label'),
        item.getAttribute('aria-description'),
        item.getAttribute('aria-level'),
      ]),
    ).toEqual([
      ['$default mail', 'view, filled by mail', '1'],
      ['list mail.list', 'view, filled by mail.list', '2'],
      ['content Empty', 'view, empty', '2'],
    ]);

    // The name is the text the item shows, word for word, so speech input can say it.
    for (const item of items)
      expect(item.getAttribute('aria-label')).toBe(
        item.textContent?.replace(/\s+/g, ' ').trim(),
      );
    expect(within(items[2]).getByText('Empty')).toBeTruthy();

    // The config no view took is listed with the state that declared it.
    const unmatched = getByRole(shadow(element), 'region', {
      name: 'No view took',
    });

    expect(unmatched.textContent).toMatch(/views\.side → side@/);
  });

  it('names the state that fills a view in ink, its identity colour on the glyph before it', async () => {
    const { tree } = await mailApp();
    const head = await item(tree, /^list view, filled by mail\.list$/);
    const name = within(head).getByText('mail.list');
    // SAFETY: a filled view's head draws the state's glyph before its name, and sits in its box
    const glyph = name.previousElementSibling!;
    const box = head.closest<HTMLElement>('.box')!;

    expect(glyph.getAttribute('aria-hidden')).toBe('true');
    expect(getComputedStyle(name).color).toBe(getComputedStyle(head).color);
    expect(getComputedStyle(glyph).color).toBe(
      getComputedStyle(box, '::before').borderTopColor,
    );
    expect(getComputedStyle(glyph).color).not.toBe(
      getComputedStyle(name).color,
    );
  });

  it('gives a state the session does not list the glyph of its place on the active path', async () => {
    const { element } = await mailApp();
    const session = element.session({ params: 'all' })!;

    // A hand-made session: `mail` is no longer listed, and the empty content view is filled by a state it never had.
    element.importSession({
      ...session,
      events: session.events.map((event) => {
        if (event.type === 'states')
          return {
            ...event,
            states: event.states.filter((state) => state.name !== 'mail'),
          };

        if (event.type !== 'views') return event;

        return {
          ...event,
          views: event.views.map((view) =>
            view.name === 'content'
              ? {
                  ...view,
                  fill: {
                    state: 'gone',
                    view: '$default',
                    target: { name: 'content', anchor: 'mail' },
                  },
                }
              : view,
          ),
        };
      }),
    });

    const tree = await drawn(element, [
      /^\$default view, filled by mail$/,
      /^content view, filled by gone, inactive$/,
    ]);

    const glyphOf = (name: RegExp) =>
      within(getByRole(tree, 'treeitem', { name }))
        .getByText(/^(mail|gone)$/)
        .previousElementSibling?.getAttribute('class');

    expect(glyphOf(/^\$default view/)).toBe('glyph role-ancestor');
    expect(glyphOf(/^content view/)).toBe('glyph role-inactive');
  });

  it('moves with the tree keys, shows a view’s details, and opens its state in the Outline', async () => {
    const { element, tree } = await mailApp();
    const items = () => getAllByRole(tree, 'treeitem');

    await waitFor(() => expect(items()).toHaveLength(3));
    items()[0]?.focus();
    press(element, 'ArrowRight');
    await waitFor(() =>
      expect(element.shadowRoot?.activeElement).toBe(items()[1]),
    );
    press(element, 'End');
    await waitFor(() =>
      expect(element.shadowRoot?.activeElement).toBe(items()[2]),
    );
    press(element, 'ArrowUp');
    await waitFor(() =>
      expect(element.shadowRoot?.activeElement).toBe(items()[1]),
    );
    press(element, 'ArrowLeft');
    await waitFor(() =>
      expect(element.shadowRoot?.activeElement).toBe(items()[0]),
    );
    press(element, 'End');
    await waitFor(() =>
      expect(element.shadowRoot?.activeElement).toBe(items()[2]),
    );
    press(element, 'Home');
    await waitFor(() =>
      expect(element.shadowRoot?.activeElement).toBe(items()[0]),
    );

    // A key the tree does not use is left to the page.
    const typed = new KeyboardEvent('keydown', {
      key: 'a',
      bubbles: true,
      composed: true,
      cancelable: true,
    });

    items()[0]?.dispatchEvent(typed);
    expect(typed.defaultPrevented).toBe(false);

    press(element, 'ArrowDown');
    await waitFor(() =>
      expect(element.shadowRoot?.activeElement).toBe(items()[1]),
    );
    press(element, 'Enter');

    const details = await waitFor(() =>
      getByRole(shadow(element), 'region', { name: 'list' }),
    );

    expect(within(details).getByText('$default.list')).toBeTruthy();
    expect(within(details).getByText('list@mail')).toBeTruthy();
    expect(
      within(details).getByText('<ui-view name="list"> in <test-mail>'),
    ).toBeTruthy();

    // Selecting outlines the view on the page, and Escape takes the outline away with the details.
    await waitFor(() =>
      expect(overlay()?.dataset.uiRouterDevtoolsView).toBe('$default.list'),
    );
    press(element, 'Escape');
    await waitFor(() => expect(overlay()).toBeNull());
    expect(queryByRole(shadow(element), 'region', { name: 'list' })).toBeNull();

    items()[1]?.click();
    await element.updateComplete;
    within(getByRole(shadow(element), 'region', { name: 'list' }))
      .getByRole('button', { name: 'mail.list' })
      .click();

    const row = await waitFor(() =>
      getByRole(shadow(element), 'treeitem', { name: 'list', selected: true }),
    );

    expect(panelOf(element)._view).toBe('outline');
    expect(element.shadowRoot?.activeElement).toBe(row);
    expect(overlay()).toBeNull();
  });

  it('drops the outline and the details of a selected view that goes away', async () => {
    const { router, element, tree } = await mailApp();

    const list = await item(tree, /^list /);

    list.click();
    await waitFor(() =>
      expect(overlay()?.dataset.uiRouterDevtoolsView).toBe('$default.list'),
    );

    // Home replaces the mail element, and the views inside it with it.
    await router.stateService.go('home');
    await waitFor(() =>
      getByRole(shadow(element), 'treeitem', {
        name: '$default home',
      }),
    );

    expect(overlay()).toBeNull();
    expect(panelOf(element)._viewSelected).toBeNull();
    expect(queryByRole(shadow(element), 'region', { name: 'list' })).toBeNull();
  });

  it('outlines the view under the pointer, and stops when the panel closes', async () => {
    const { element, tree } = await mailApp();

    const root = await item(tree, /^\$default /);

    root.dispatchEvent(new PointerEvent('pointerenter'));
    expect(overlay()?.dataset.uiRouterDevtoolsView).toBe('$default');
    expect(overlay()?.getBoundingClientRect().height).toBeGreaterThan(0);

    // The outline follows its view when the page moves under it.
    const top = overlay()?.getBoundingClientRect().top ?? 0;

    document.querySelector('main')?.style.setProperty('margin-top', '40px');
    window.dispatchEvent(new Event('resize'));
    expect(overlay()?.getBoundingClientRect().top).toBeGreaterThan(top);

    root.dispatchEvent(new PointerEvent('pointerleave'));
    expect(overlay()).toBeNull();

    root.dispatchEvent(new PointerEvent('pointerenter'));
    getByRole(shadow(element), 'button', { name: 'Collapse devtools' }).click();
    expect(overlay()).toBeNull();
  });

  it('draws each top-level view, and gives an empty view’s details', async () => {
    const { element, tree } = await mailApp({ asides: ['aside'] });

    const aside = await item(tree, 'aside Empty');

    expect(aside.getAttribute('aria-level')).toBe('1');
    expect((await item(tree, /^\$default /)).getAttribute('aria-level')).toBe(
      '1',
    );

    aside.click();

    const details = await waitFor(() =>
      getByRole(shadow(element), 'region', { name: 'aside' }),
    );

    expect(within(details).getByText('nothing; empty')).toBeTruthy();
    expect(within(details).queryByText('Declared')).toBeNull();
    // An empty `<ui-view>` has no box, so the page has nothing to outline.
    expect(
      within(details).getByText('<ui-view name="aside">, not displayed'),
    ).toBeTruthy();
    expect(overlay()).toBeNull();
  });

  const SIDEBARS = ['one', 'two', 'three', 'four', 'five', 'six'].map(
    (n) => `sidebar-navigation-${n}`,
  );

  // The dock puts the details beside the boxes; the side sheet, 360px wide, puts them below.
  it.each([
    ['beside', 1280, SIDEBARS],
    ['below', 700, []],
  ] as const)(
    'packs the boxes into the room left with the details %s them',
    async (where, width, asides) => {
      const { element, tree } = await mailApp({ asides, width });

      (await item(tree, /^\$default /)).click();

      const details = await waitFor(() =>
        getByRole(shadow(element), 'region', { name: '$default' }),
      );

      // SAFETY: the tree is drawn inside the Views' main area
      const main = tree.closest<HTMLElement>('.vm-main')!;
      const style = getComputedStyle(main);

      const room = () => ({
        width:
          main.clientWidth -
          parseFloat(style.paddingInlineStart) -
          parseFloat(style.paddingInlineEnd),
        height:
          main.clientHeight -
          parseFloat(style.paddingBlockStart) -
          parseFloat(style.paddingBlockEnd),
      });

      // The packing is made for that room, and the drawing stays inside it.
      await waitFor(() => {
        const packed = panelOf(element)._mapSize;

        expect(Math.abs(packed.width - room().width)).toBeLessThanOrEqual(1);
        expect(Math.abs(packed.height - room().height)).toBeLessThanOrEqual(1);
      });

      const drawn = tree.getBoundingClientRect();

      expect(drawn.width).toBeLessThanOrEqual(room().width);
      expect(drawn.height).toBeLessThanOrEqual(room().height);

      const box = details.getBoundingClientRect();
      const area = main.getBoundingClientRect();

      expect(where === 'beside' ? box.left : box.top).toBeGreaterThanOrEqual(
        where === 'beside' ? area.right : area.bottom,
      );
    },
  );

  // The drawing's distance from each edge of the room it is drawn in, above the list of configs no view took.
  const margins = (tree: HTMLElement) => {
    // SAFETY: the tree is drawn inside the Views' main area
    const main = tree.closest<HTMLElement>('.vm-main')!;
    const style = getComputedStyle(main);
    const room = main.getBoundingClientRect();
    const drawn = tree.getBoundingClientRect();
    const list = within(main).getByRole('region', { name: 'No view took' });
    const left = room.left + parseFloat(style.paddingLeft);
    const right = room.left + main.clientWidth - parseFloat(style.paddingRight);

    return {
      start: drawn.left - left,
      end: right - drawn.right,
      top: drawn.top - room.top - parseFloat(style.paddingTop),
      bottom: list.getBoundingClientRect().top - drawn.bottom,
    };
  };

  const select = async (element: UIRouterDevtools, tree: HTMLElement) => {
    (await item(tree, /^\$default /)).click();
    await waitFor(() =>
      getByRole(shadow(element), 'region', { name: '$default' }),
    );
  };

  // Centred while the details' column is free either side; past that the drawing gives up its end margin first.
  const keepsColumn = ({ start, end }: { start: number; end: number }) =>
    expect(Math.abs(end - Math.max(296, start))).toBeLessThanOrEqual(1);

  it.each([
    ['in the middle of the whole room', [], true],
    ['at the column’s edge for a wider drawing', SIDEBARS, false],
  ] as const)(
    'keeps the dock’s details column free, %s, so a selection moves nothing',
    async (_, asides, middle) => {
      const { element, tree } = await mailApp({ asides });

      await waitFor(() => {
        const closed = margins(tree);

        keepsColumn(closed);
        expect(Math.abs(closed.end - closed.start) <= 1).toBe(middle);
        expect(Math.abs(closed.bottom - closed.top)).toBeLessThanOrEqual(1);
      });

      const before = tree.getBoundingClientRect();

      await select(element, tree);
      await waitFor(() =>
        getByRole(shadow(element), 'region', { name: '$default' }),
      );
      await element.updateComplete;
      expect(tree.getBoundingClientRect().toJSON()).toEqual(before.toJSON());
    },
  );

  it('keeps the details column free at the inline end in a right-to-left panel', async () => {
    const { element, tree } = await mailApp({ asides: SIDEBARS });

    element.dir = 'rtl';

    // The margins helper measures from the left, which is the inline end here.
    await waitFor(() => {
      const { start: end, end: start } = margins(tree);

      keepsColumn({ start, end });
      expect(end - start).toBeGreaterThan(1);
    });
  });

  it('centres the drawing in a side sheet, above the details once they open', async () => {
    const { element, tree } = await mailApp({ width: 700 });

    for (const open of [false, true]) {
      if (open) await select(element, tree);

      await waitFor(() => {
        const { start, end, top, bottom } = margins(tree);

        expect(start).toBeGreaterThan(0);
        expect(Math.abs(end - start)).toBeLessThanOrEqual(1);
        expect(Math.abs(bottom - top)).toBeLessThanOrEqual(1);
      });
    }
  });

  it('starts a drawing that overflows its room at the start edge', async () => {
    const { tree } = await mailApp({ asides: SIDEBARS, width: 700 });

    await waitFor(() => {
      const { start, top } = margins(tree);

      expect(start).toBe(0);
      expect(top).toBe(0);
    });
  });

  it('draws without a locator, and leaves the page alone', async () => {
    const { element, tree } = await mailApp({ locate: false });

    const root = await item(tree, /^\$default /);

    root.click();

    const details = await waitFor(() =>
      getByRole(shadow(element), 'region', { name: '$default' }),
    );

    expect(within(details).queryByText('On page')).toBeNull();
    expect(overlay()).toBeNull();
  });

  it('shows an imported session’s views, and says when a session has none', async () => {
    const { element } = await mailApp();
    const session = element.session({ params: 'all' })!;

    element.importSession(session);

    const imported = await drawn(element, [/^\$default /]);
    const root = await item(imported, /^\$default /);

    // The page is not the recorded one, so nothing on it is outlined.
    root.dispatchEvent(new PointerEvent('pointerenter'));
    expect(overlay()).toBeNull();

    // Nor do its details name a place on it.
    root.click();
    await element.updateComplete;

    const details = await waitFor(() =>
      getByRole(shadow(element), 'region', { name: /\$default/ }),
    );

    expect(within(details).getByText('Filled by')).toBeTruthy();
    expect(within(details).queryByText('On page')).toBeNull();

    element.importSession({
      ...session,
      events: session.events.filter((event) => event.type !== 'views'),
    });
    await element.updateComplete;
    expect(
      getByText(shadow(element), 'This session holds no views.'),
    ).toBeTruthy();
  });

  it('says so when the router has no ui-view, and when the Views fail to load', async () => {
    await page.viewport(1280, 800);
    const router = new UIRouterLit();
    routers.push(router);
    router.plugin(memoryLocationPlugin);
    const { element } = router.plugin(DevtoolsPlugin);
    const panel = panelOf(element);
    await element.updateComplete;

    panel._importViews = () => Promise.reject(new Error('chunk failed'));
    getByRole(shadow(element), 'button', { name: /Router/ }).click();
    await element.updateComplete;
    getByRole(shadow(element), 'button', { name: 'views' }).click();
    await waitFor(() =>
      getByText(
        shadow(element),
        'The Views did not load. Switch views to retry.',
        {
          selector: '.empty',
        },
      ),
    );

    panel._importViews = () => import('../element/viewmap.ts');
    getByRole(shadow(element), 'button', { name: 'outline' }).click();
    await element.updateComplete;
    getByRole(shadow(element), 'button', { name: 'views' }).click();
    await waitFor(() =>
      getByText(shadow(element), 'No ui-view is registered with the router.'),
    );
  });
});
