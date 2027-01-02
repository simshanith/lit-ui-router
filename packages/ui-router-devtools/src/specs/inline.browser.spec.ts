import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import {
  configure,
  getAllByRole,
  getAllByText,
  getByRole,
  getByText,
  getConfig,
  queryByRole,
  queryByText,
  waitFor,
  within,
} from '@testing-library/dom';
import { memoryLocationPlugin, servicesPlugin, UIRouter } from '@uirouter/core';
import { navigationLocationPlugin } from 'ui-router-navigation-location-plugin';
import { UIRouter as RuntimeUIRouter } from 'ui-router-runtime';
import { navigationLocationPlugin as runtimeNavigationLocationPlugin } from 'ui-router-runtime/location/navigation';

import '../define.ts';
import type { Session } from '../schema.ts';
import type { UIRouterDevtools } from '../ui-router-devtools.ts';
import { tierOf } from '../element/embed.ts';
import { replaySpan } from '../element/playback.ts';
import { laidOut } from './laid-out.ts';

const { getElementError } = getConfig();

// prettyDOM takes no ShadowRoot, so a failed query in one names its host instead of throwing a TypeError.
configure({
  getElementError: (message, container) =>
    getElementError(
      message,
      container instanceof ShadowRoot ? container.host : container,
    ),
});

const routers: { dispose(): void }[] = [];

const makeRouter = (): UIRouter => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(memoryLocationPlugin);
  router.stateRegistry.register({ name: 'home', url: '/home' });
  router.stateRegistry.register({ name: 'card', url: '/card/:cardId' });
  routers.push(router);

  return router;
};

// SAFETY: testing-library types its container as HTMLElement and only calls querySelectorAll on it
const shadow = (element: UIRouterDevtools): HTMLElement =>
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a ShadowRoot is a DocumentFragment, never an HTMLElement
  element.renderRoot as unknown as HTMLElement;

interface Mount {
  /** The panel's attributes, besides `inline`. */
  attributes?: Record<string, string>;
  /** The host's size in px; without a block size the panel sizes itself. */
  width?: number;
  height?: number;
  router?: UIRouterDevtools['router'];
}

/** An inline panel in a wrapper of the given size, attached to `router`, laid out. */
const mount = async ({
  attributes = {},
  width = 720,
  height,
  router,
}: Mount = {}): Promise<UIRouterDevtools> => {
  const wrapper = document.createElement('div');
  wrapper.style.inlineSize = `${width}px`;

  if (height !== undefined) wrapper.style.blockSize = `${height}px`;

  const element = document.createElement('ui-router-devtools');
  element.setAttribute('inline', '');

  for (const [name, value] of Object.entries(attributes))
    element.setAttribute(name, value);

  if (router) element.router = router;
  wrapper.append(element);
  document.body.append(wrapper);
  await laidOut(element);

  return element;
};

const region = (element: UIRouterDevtools) =>
  getByRole(shadow(element), 'region');

const visible = (element: Element | null) =>
  Boolean(element?.checkVisibility());

// The Map and the Timeline are lazy, and a ShadowRoot's mutations reach no observer on document.body.
const waitInShadow = <T>(element: UIRouterDevtools, callback: () => T) =>
  waitFor(callback, { container: shadow(element), timeout: 3000 });

// The layout switch presses the layout drawn, so a spec reads it once the lazy Map draws: nested boxes are a tree, the node-link tree a group.
const drawn = (element: UIRouterDevtools, role: 'tree' | 'group') =>
  waitInShadow(element, () =>
    getByRole(shadow(element), role, { name: 'State map' }),
  );

beforeAll(async () => {
  await page.viewport(1280, 800);
});

afterEach(() => {
  for (const router of routers.splice(0)) router.dispose();
  document.body.replaceChildren();
  localStorage.clear();
  document.documentElement.style.colorScheme = '';
});

describe('the size tiers', () => {
  it('names each size the way the container queries draw it', () => {
    expect(tierOf({ width: 480, height: 30 })).toBe('strip');
    expect(tierOf({ width: 360, height: 300 })).toBe('single');
    expect(tierOf({ width: 1000, height: 200 })).toBe('single');
    expect(tierOf({ width: 360, height: 520 })).toBe('tabs');
    expect(tierOf({ width: 360, height: 600 })).toBe('sheet');
    expect(tierOf({ width: 560, height: 600 })).toBe('sheet');
    expect(tierOf({ width: 720, height: 420 })).toBe('dock');
    expect(tierOf({ width: 960, height: 680 })).toBe('full');
  });

  it('is one line with no block size: the current state and the latest outcome', async () => {
    const router = makeRouter();
    const element = await mount({ width: 480, router });
    await router.stateService.go('home');
    await element.updateComplete;

    expect(region(element).getBoundingClientRect().height).toBeLessThan(40);
    await waitFor(() =>
      expect(getAllByText(shadow(element), 'home').some(visible)).toBe(true),
    );
    expect(
      queryByRole(shadow(element), 'group', { name: 'State view' }),
    ).toBeNull();
    expect(queryByRole(shadow(element), 'tablist')).toBeNull();
    expect(queryByRole(shadow(element), 'tree')).toBeNull();
  });

  it('shows the one view it opens on in a small box, the Map by default', async () => {
    const router = makeRouter();
    const element = await mount({ width: 360, height: 300, router });
    await router.stateService.go('home');

    // Too narrow for the nested boxes, the Map draws its node-link tree.
    await waitInShadow(element, () =>
      getByRole(shadow(element), 'group', { name: 'State map' }),
    );
    expect(
      queryByRole(shadow(element), 'group', { name: 'State view' }),
    ).toBeNull();
    expect(queryByRole(shadow(element), 'tablist')).toBeNull();
  });

  it('takes turns behind tabs when narrow', async () => {
    const element = await mount({
      width: 360,
      height: 520,
      router: makeRouter(),
    });

    const tabs = getAllByRole(getByRole(shadow(element), 'tablist'), 'tab').map(
      (tab) => tab.textContent?.replace(/\s+/g, ''),
    );

    expect(tabs).toEqual(['1States', '2Transitions', '3Router']);
  });

  describe('its tabs', () => {
    const narrow = async (attributes: Record<string, string> = {}) => {
      const element = await mount({
        attributes,
        width: 360,
        height: 520,
        router: makeRouter(),
      });

      const tabs = getAllByRole(getByRole(shadow(element), 'tablist'), 'tab');

      const press = async (key: string, init: KeyboardEventInit = {}) => {
        const event = new KeyboardEvent('keydown', {
          key,
          bubbles: true,
          cancelable: true,
          composed: true,
          ...init,
        });

        element.shadowRoot?.activeElement?.dispatchEvent(event);
        await element.updateComplete;

        return event.defaultPrevented;
      };

      // The focused tab, which is also the one selected and the one tab stop.
      const current = () => {
        const at = tabs.findIndex(
          (tab) => tab === element.shadowRoot?.activeElement,
        );

        expect(tabs.map((tab) => tab.ariaSelected)).toEqual(
          tabs.map((_tab, index) => String(index === at)),
        );
        expect(tabs.map((tab) => tab.tabIndex)).toEqual(
          tabs.map((_tab, index) => (index === at ? 0 : -1)),
        );

        return at;
      };

      tabs[0].focus();

      return { element, tabs, press, current };
    };

    it('are one tab stop, moved and selected by the arrow, Home and End keys', async () => {
      const { press, current } = await narrow();

      expect(current()).toBe(0);

      for (const [key, at] of [
        ['ArrowRight', 1],
        ['ArrowRight', 2],
        ['ArrowRight', 0],
        ['ArrowLeft', 2],
        ['Home', 0],
        ['End', 2],
      ] as const) {
        expect(await press(key)).toBe(true);
        expect(current()).toBe(at);
      }
    });

    it('follow the reading direction right to left', async () => {
      const { press, current } = await narrow({ dir: 'rtl' });

      await press('ArrowLeft');
      expect(current()).toBe(1);
      await press('ArrowRight');
      expect(current()).toBe(0);
    });

    it("leave the browser's own shortcuts and other keys alone", async () => {
      const { press, current } = await narrow();

      expect(await press('ArrowLeft', { altKey: true })).toBe(false);
      expect(await press('ArrowDown')).toBe(false);
      expect(current()).toBe(0);
    });

    it('move the tab stop with a click', async () => {
      const { element, tabs } = await narrow();

      tabs[1].click();
      await element.updateComplete;

      expect(tabs.map((tab) => tab.tabIndex)).toEqual([-1, 0, -1]);
    });

    it.for([
      ['nothing', '', ['pane-tree', 'pane-log', 'pane-router']],
      ['the log', 'log', ['pane-tree', 'pane-router']],
      ['the inspector', 'inspector', ['pane-tree', 'pane-log']],
    ] as const)(
      'each control the panel they show, with %s hidden',
      async ([, hide, panels]) => {
        const { element, tabs } = await narrow({ hide });
        const shown: string[] = [];

        for (const tab of tabs) {
          tab.click();
          await element.updateComplete;
          // Only the selected tab's panel is displayed, so the role finds that one.
          shown.push(getByRole(shadow(element), 'tabpanel').id);
        }

        expect(shown).toEqual(panels);
        expect(tabs.map((tab) => tab.getAttribute('aria-controls'))).toEqual(
          panels,
        );
      },
    );
  });

  it('stacks the states over the log when narrow and tall', async () => {
    const element = await mount({
      width: 560,
      height: 600,
      router: makeRouter(),
    });

    expect(queryByRole(shadow(element), 'tablist')).toBeNull();
    expect(
      getByRole(shadow(element), 'heading', { name: /States/ }),
    ).toBeTruthy();
    expect(
      getByRole(shadow(element), 'heading', { name: /Transitions/ }),
    ).toBeTruthy();
  });

  it('docks: the drawing over the transition strip, with the switches in the header', async () => {
    const element = await mount({
      width: 720,
      height: 420,
      router: makeRouter(),
    });

    expect(
      getByRole(shadow(element), 'group', { name: 'State view' }),
    ).toBeTruthy();
    expect(
      getByRole(shadow(element), 'heading', { name: /Transitions/ }).id,
    ).toBe('h-scrub');
    expect(
      queryByRole(shadow(element), 'heading', { name: /Inspector/ }),
    ).toBeNull();
  });

  it('lays the drawing over the full log and inspector when wide and tall', async () => {
    const element = await mount({
      width: 960,
      height: 680,
      router: makeRouter(),
    });

    await waitFor(() =>
      expect(
        getByRole(shadow(element), 'heading', { name: /Inspector/ }),
      ).toBeTruthy(),
    );
    expect(
      getByRole(shadow(element), 'heading', { name: /Transitions/ }).id,
    ).toBe('h-log');
    // Maximising is the size's to decide, so neither it nor collapsing is offered.
    expect(
      queryByRole(shadow(element), 'button', { name: /Maximise/ }),
    ).toBeNull();
    expect(
      queryByRole(shadow(element), 'button', { name: /Collapse/ }),
    ).toBeNull();
  });
});

describe('inline', () => {
  it('sits in page flow with no pill and no popover', async () => {
    const element = await mount({
      width: 720,
      height: 420,
      router: makeRouter(),
    });

    const panel = region(element);

    expect(panel.hasAttribute('popover')).toBe(false);
    expect(getComputedStyle(panel).position).toBe('relative');
    expect(
      queryByRole(shadow(element), 'button', {
        name: /^Router (succeeded|running)/,
      }),
    ).toBeNull();
  });

  it('names its region from aria-label and moves its headings to heading-level', async () => {
    const element = await mount({
      width: 960,
      height: 680,
      router: makeRouter(),
      attributes: { 'aria-label': 'Tour router', 'heading-level': '3' },
    });

    expect(
      getByRole(shadow(element), 'region', { name: 'Tour router' }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(
        getByRole(shadow(element), 'heading', {
          name: /Transitions/,
          level: 3,
        }),
      ).toBeTruthy(),
    );
  });

  it('follows the page’s colour scheme rather than the system’s', async () => {
    const element = await mount({
      width: 720,
      height: 420,
      router: makeRouter(),
    });

    const background = () => getComputedStyle(region(element)).backgroundColor;

    document.documentElement.style.colorScheme = 'light';
    const light = background();

    document.documentElement.style.colorScheme = 'dark';

    expect(background()).not.toBe(light);
  });

  it('announces a transition from only the first panel on a router', async () => {
    const router = makeRouter();
    const first = await mount({ width: 720, height: 420, router });
    const second = await mount({ width: 720, height: 420, router });
    await router.stateService.go('home');

    await waitFor(() =>
      expect(getByRole(shadow(first), 'status').textContent).toContain(
        'succeeded: home',
      ),
    );
    expect(getByRole(shadow(second), 'status').textContent?.trim()).toBe('');

    first.remove();
    await router.stateService.go('card', { cardId: 'c1' });

    await waitFor(() =>
      expect(getByRole(shadow(second), 'status').textContent).toContain(
        'succeeded: card',
      ),
    );
  });

  it('stays quiet about the live router while it shows an imported session', async () => {
    const router = makeRouter();
    const element = await mount({ width: 720, height: 420, router });

    await router.stateService.go('home');
    element.importSession(element.session()!);
    await element.updateComplete;

    const said = getByRole(shadow(element), 'status').textContent;

    await router.stateService.go('card', { cardId: 'c1' });
    await element.updateComplete;

    expect(said).toContain('Imported session');
    expect(getByRole(shadow(element), 'status').textContent).toBe(said);
  });

  it('keeps its section headings at level 2 for a heading-level that is not a whole number', async () => {
    const element = await mount({
      width: 720,
      height: 420,
      router: makeRouter(),
      attributes: { 'heading-level': '2.5' },
    });

    expect(
      getAllByRole(shadow(element), 'heading', { level: 2 }).length,
    ).toBeGreaterThan(0);
    expect(
      queryByRole(shadow(element), 'heading', { level: 3, name: /States/ }),
    ).toBeNull();
  });

  it('opens the file picker from Import', async () => {
    const element = await mount({
      width: 960,
      height: 420,
      router: makeRouter(),
    });

    const picked = new Promise<Event>((resolve) =>
      element.renderRoot
        .querySelector('input[type="file"]')
        ?.addEventListener('click', resolve, { once: true }),
    );

    getByRole(shadow(element), 'button', { name: /Import session/ }).click();

    expect((await picked).type).toBe('click');
  });

  it('names an invalid target in the inspector of a transition that never ran', async () => {
    const router = makeRouter();
    const element = await mount({ width: 960, height: 680, router });

    await router.stateService.go('nowhere').catch(() => {});
    await element.updateComplete;

    getByRole(shadow(element), 'button', { name: /nowhere/ }).click();
    await element.updateComplete;

    expect(
      getByRole(shadow(element), 'heading', { name: /Inspector/ }).textContent,
    ).toContain('Invalid target');
  });
});

describe('options', () => {
  it('offers the views given, in their order, and opens on the first', async () => {
    const router = makeRouter();

    const element = await mount({
      height: 420,
      router,
      attributes: { views: 'timeline map' },
    });

    await router.stateService.go('home');

    const views = within(
      getByRole(shadow(element), 'group', { name: 'State view' }),
    )
      .getAllByRole('button')
      .map((button) => button.textContent?.trim());

    expect(views).toEqual(['timeline', 'map']);
    await waitInShadow(element, () =>
      getByRole(shadow(element), 'tree', { name: /Timeline/ }),
    );
  });

  it('drops the view switch for one view, and opens on `view` among several', async () => {
    const one = await mount({
      router: makeRouter(),
      height: 420,
      attributes: { views: 'map' },
    });

    expect(
      queryByRole(shadow(one), 'group', { name: 'State view' }),
    ).toBeNull();

    const chosen = await mount({
      router: makeRouter(),
      height: 420,
      attributes: { view: 'outline' },
    });

    expect(
      within(getByRole(shadow(chosen), 'group', { name: 'State view' }))
        .getByRole('button', { name: 'outline' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('hides the log and the inspector, leaving no empty column', async () => {
    const element = await mount({
      width: 960,
      height: 420,
      router: makeRouter(),
      attributes: { view: 'outline', hide: 'log inspector' },
    });

    expect(
      queryByRole(shadow(element), 'heading', { name: /Transitions/ }),
    ).toBeNull();
    expect(
      queryByRole(shadow(element), 'heading', { name: /Inspector/ }),
    ).toBeNull();
    expect(
      queryByRole(shadow(element), 'button', { name: 'Router' }),
    ).toBeNull();

    const states = getByRole(shadow(element), 'heading', { name: /States/ });

    expect(states.getBoundingClientRect().width).toBeGreaterThan(900);
  });

  it('hides the header’s controls', async () => {
    const element = await mount({
      width: 720,
      height: 420,
      router: makeRouter(),
      attributes: { hide: 'controls' },
    });

    expect(
      queryByRole(shadow(element), 'group', { name: 'Map layout' }),
    ).toBeNull();
    expect(
      queryByRole(shadow(element), 'button', { name: /Export/ }),
    ).toBeNull();
    expect(
      getByRole(shadow(element), 'group', { name: 'State view' }),
    ).toBeTruthy();
  });

  it('offers no Go button when readonly', async () => {
    const router = makeRouter();

    const go = async (attributes: Record<string, string>) => {
      const element = await mount({
        width: 960,
        height: 420,
        router,
        attributes: { view: 'outline', ...attributes },
      });

      element.selection = { state: 'home' };
      await element.updateComplete;

      return queryByRole(shadow(element), 'button', { name: 'Go' });
    };

    expect(await go({})).not.toBeNull();
    expect(await go({ readonly: '' })).toBeNull();
  });

  it('keeps layout choices out of localStorage unless persist is set', async () => {
    localStorage.setItem('ui-router-devtools:map-layout', 'tree');

    const quiet = await mount({
      width: 720,
      height: 420,
      router: makeRouter(),
    });

    await drawn(quiet, 'tree');

    expect(
      getByRole(shadow(quiet), 'button', { name: 'Nested' }).getAttribute(
        'aria-pressed',
      ),
    ).toBe('true');

    localStorage.clear();
    getByRole(shadow(quiet), 'button', { name: 'Tree' }).click();
    await quiet.updateComplete;

    expect(localStorage.getItem('ui-router-devtools:map-layout')).toBeNull();

    const kept = await mount({
      width: 720,
      height: 420,
      router: makeRouter(),
      attributes: { persist: '' },
    });

    getByRole(shadow(kept), 'button', { name: 'Tree' }).click();
    await kept.updateComplete;

    expect(localStorage.getItem('ui-router-devtools:map-layout')).toBe('tree');
  });

  it('opens on the layout given', async () => {
    const element = await mount({
      width: 720,
      height: 420,
      router: makeRouter(),
      attributes: { layout: 'tree' },
    });

    await drawn(element, 'group');

    expect(
      getByRole(shadow(element), 'button', { name: 'Tree' }).getAttribute(
        'aria-pressed',
      ),
    ).toBe('true');
  });

  it('selects a state set before the router has it', async () => {
    const element = await mount({
      height: 420,
      attributes: { view: 'outline' },
    });

    element.selection = { state: 'card' };
    await element.updateComplete;

    expect(element.selection).toEqual({ state: 'card' });

    element.router = makeRouter();

    await waitInShadow(element, () =>
      expect(
        getByRole(shadow(element), 'treeitem', { name: /^card/ }).ariaSelected,
      ).toBe('true'),
    );
    expect(element.selection).toEqual({ state: 'card' });
  });
});

// The view the State view switch has pressed.
const pressedView = (element: UIRouterDevtools) =>
  within(getByRole(shadow(element), 'group', { name: 'State view' }))
    .getAllByRole('button')
    .find((button) => button.ariaPressed === 'true')
    ?.textContent?.trim();

describe('options changed after the first render', () => {
  it('ignores a view, a layout and views it does not know', async () => {
    const element = await mount({
      width: 720,
      height: 420,
      router: makeRouter(),
      attributes: { view: 'graph', layout: 'radial', views: 'graph radial' },
    });

    await drawn(element, 'tree');

    expect(pressedView(element)).toBe('map');
    expect(
      within(getByRole(shadow(element), 'group', { name: 'State view' }))
        .getAllByRole('button')
        .map((button) => button.textContent?.trim()),
    ).toEqual(['outline', 'map', 'timeline', 'views']);
  });

  it('follows view and layout, and keeps the panel’s choice when either is removed', async () => {
    const element = await mount({
      width: 720,
      height: 420,
      router: makeRouter(),
    });

    element.setAttribute('view', 'timeline');
    await element.updateComplete;
    expect(pressedView(element)).toBe('timeline');

    element.removeAttribute('view');
    await element.updateComplete;
    expect(pressedView(element)).toBe('timeline');

    element.setAttribute('view', 'map');
    element.setAttribute('layout', 'tree');
    await drawn(element, 'group');

    element.removeAttribute('layout');
    await element.updateComplete;

    expect(
      getByRole(shadow(element), 'button', { name: 'Tree' }).ariaPressed,
    ).toBe('true');
  });

  it('moves to the first view offered when views drops the one shown, and offers all four once views is removed', async () => {
    const element = await mount({
      width: 720,
      height: 420,
      router: makeRouter(),
      attributes: { views: 'map' },
    });

    element.setAttribute('views', 'timeline outline');
    await element.updateComplete;
    expect(pressedView(element)).toBe('timeline');

    element.removeAttribute('views');
    await element.updateComplete;

    expect(
      within(getByRole(shadow(element), 'group', { name: 'State view' }))
        .getAllByRole('button')
        .map((button) => button.textContent?.trim()),
    ).toEqual(['outline', 'map', 'timeline', 'views']);
  });

  it('leaves the Transitions tab for States when the log is hidden', async () => {
    const element = await mount({
      width: 360,
      height: 520,
      router: makeRouter(),
    });

    getByRole(shadow(element), 'tab', { name: /Transitions/ }).click();
    await element.updateComplete;

    element.setAttribute('hide', 'log');
    await element.updateComplete;

    expect(
      queryByRole(shadow(element), 'tab', { name: /Transitions/ }),
    ).toBeNull();
    expect(
      getByRole(shadow(element), 'tab', { name: /States/ }).ariaSelected,
    ).toBe('true');
  });

  it('closes the Router card when the inspector is hidden', async () => {
    const element = await mount({
      width: 720,
      height: 420,
      router: makeRouter(),
    });

    getByRole(shadow(element), 'button', { name: 'Router' }).click();
    await element.updateComplete;

    element.setAttribute('hide', 'inspector');
    await element.updateComplete;
    element.removeAttribute('hide');
    await element.updateComplete;

    expect(
      getByRole(shadow(element), 'button', { name: 'Router' }).ariaPressed,
    ).toBe('false');
  });

  it('clears the selection when it is set to null', async () => {
    const router = makeRouter();

    const element = await mount({
      height: 420,
      router,
      attributes: { view: 'outline' },
    });

    expect(element.selection).toBeNull();

    await router.stateService.go('home');
    element.selection = { state: 'home' };

    await waitInShadow(element, () =>
      expect(
        getByRole(shadow(element), 'treeitem', { name: /^home/ }).ariaSelected,
      ).toBe('true'),
    );

    element.selection = null;
    await element.updateComplete;

    expect(element.selection).toBeNull();
    expect(
      getByRole(shadow(element), 'treeitem', { name: /^home/ }).ariaSelected,
    ).toBe('false');
  });

  it('keeps the view path choice out of localStorage', async () => {
    const recorded = (
      await mount({ width: 480, router: makeRouter() })
    ).session()!;

    const view = {
      id: 1,
      name: '$default',
      fqn: '$default',
      type: 'lit',
      context: '',
      fill: null,
    };

    const element = await mount({ width: 720, height: 420 });

    element.importSession({
      ...recorded,
      events: recorded.events.map((event) =>
        event.type === 'views' ? { ...event, views: [view] } : event,
      ),
    });
    await element.updateComplete;

    getByRole(shadow(element), 'button', { name: 'View path' }).click();
    await element.updateComplete;

    expect(
      getByRole(shadow(element), 'button', { name: 'View path' }).ariaPressed,
    ).toBe('false');
    expect(localStorage.getItem('ui-router-devtools:map-views')).toBeNull();
  });
});

describe('play()', () => {
  // A session of `count` card transitions, recorded live.
  const recordCards = async (count: number): Promise<Session> => {
    const router = makeRouter();
    const recorder = await mount({ width: 480, router });

    for (let n = 0; n < count; n += 1)
      await router.stateService.go('card', { cardId: `c${n}` });

    const session = recorder.session();

    if (!session) throw new Error('the panel recorded no session');

    return session;
  };

  const ticks = (element: UIRouterDevtools) =>
    within(getByRole(shadow(element), 'listbox')).queryAllByRole('option');

  it('replays a session on its own clock, and stops where it is', async () => {
    const session = await recordCards(3);
    const element = await mount({ width: 720, height: 420 });

    const done = element.play(session, { speed: 0.001 });
    await element.updateComplete;

    expect(getByText(shadow(element), 'Replay')).toBeTruthy();
    expect(
      queryByRole(shadow(element), 'button', { name: /Export/ }),
    ).toBeNull();
    expect(ticks(element).length).toBeLessThan(3);
    expect(queryByRole(shadow(element), 'button', { name: /Live/ })).toBeNull();

    element.stop();
    await done;
  });

  it('offers Live over a router it replays in place of, and goes back to it', async () => {
    const session = await recordCards(2);
    const router = makeRouter();
    const element = await mount({ width: 720, height: 420, router });

    void element.play(session, { speed: 0.001 });
    await element.updateComplete;

    expect(
      queryByRole(shadow(element), 'button', { name: /Export/ }),
    ).toBeNull();

    getByRole(shadow(element), 'button', { name: /Live/ }).click();
    await element.updateComplete;

    expect(queryByText(shadow(element), 'Replay')).toBeNull();
    expect(queryByRole(shadow(element), 'button', { name: /Live/ })).toBeNull();
  });

  it('settles at the end with every transition shown', async () => {
    const session = await recordCards(3);
    const element = await mount({ width: 720, height: 420 });

    await element.play(session, { speed: 1000 });
    await element.updateComplete;

    expect(ticks(element)).toHaveLength(3);
  });

  it('refuses a speed that is not above 0', async () => {
    const session = await recordCards(1);
    const element = await mount({ width: 720, height: 420 });

    expect(() => element.play(session, { speed: 0 })).toThrow(RangeError);
  });

  it('tags the fixed panel’s pill as a replay', async () => {
    const session = await recordCards(1);
    const element = document.createElement('ui-router-devtools');

    document.body.append(element);
    await element.updateComplete;

    void element.play(session, { speed: 1000 });
    await element.updateComplete;

    expect(
      getByRole(shadow(element), 'button', { name: /Replay/ }),
    ).toBeTruthy();
    element.stop();
  });

  it('starts again after a pause at the end with loop, until stop()', async () => {
    const session = await recordCards(3);
    const element = await mount({ width: 720, height: 420 });
    const { start, end } = replaySpan(session);
    const speed = 0.001;

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });

    try {
      let settled = false;

      const done = element
        .play(session, { speed, loop: true })
        .then(() => (settled = true));

      vi.advanceTimersByTime((end - start) / speed + 200);
      await element.updateComplete;
      expect(ticks(element)).toHaveLength(3);

      vi.advanceTimersByTime(1500);
      await element.updateComplete;
      expect(ticks(element).length).toBeLessThan(3);
      expect(settled).toBe(false);

      element.stop();
      await done;
      expect(settled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps a selection set from outside across a replay', async () => {
    const session = await recordCards(2);
    const element = await mount({ width: 720, height: 420 });

    element.selection = { tx: 1 };
    await element.play(session, { speed: 1000 });
    await element.updateComplete;

    expect(element.selection).toEqual({ tx: 1 });
  });
});

describe('review fixes', () => {
  // A fixed panel in the page, attached to `router`, its pill shown.
  const fixed = async (router = makeRouter()) => {
    const element = document.createElement('ui-router-devtools');

    element.router = router;
    document.body.append(element);
    await element.updateComplete;

    return element;
  };

  const pill = (element: UIRouterDevtools) =>
    getByRole(shadow(element), 'button', { name: /^Router / });

  it('keeps the close button on a fixed panel too short for more than a line', async () => {
    await page.viewport(390, 360);

    try {
      const element = await fixed();

      pill(element).click();
      await element.updateComplete;

      const close = getByRole(shadow(element), 'button', {
        name: 'Collapse devtools',
      });

      expect(visible(close)).toBe(true);
      await waitFor(() =>
        expect(element.shadowRoot?.activeElement).toBe(close),
      );

      close.click();
      await element.updateComplete;

      expect(pill(element).matches(':popover-open')).toBe(true);
    } finally {
      await page.viewport(1280, 800);
    }
  });

  it('shows the pill again when a panel leaves page flow', async () => {
    const element = await fixed();

    element.inline = true;
    await element.updateComplete;
    element.inline = false;
    await element.updateComplete;

    expect(pill(element).matches(':popover-open')).toBe(true);
  });

  it('drops the maximised layout when a fixed panel goes inline', async () => {
    const router = makeRouter();
    const element = await fixed(router);

    pill(element).click();
    await element.updateComplete;
    within(getByRole(shadow(element), 'group', { name: 'State view' }))
      .getByRole('button', { name: 'map' })
      .click();
    await element.updateComplete;
    getByRole(shadow(element), 'button', { name: 'Maximise devtools' }).click();
    await element.updateComplete;

    const wrapper = document.createElement('div');

    wrapper.style.inlineSize = '720px';
    wrapper.style.blockSize = '420px';
    wrapper.append(element);
    document.body.append(wrapper);
    element.inline = true;
    await laidOut(element);
    await router.stateService.go('home');
    await element.updateComplete;

    // The dock's map shows the scrubber, which a maximised drawing covers with the full log.
    expect(
      visible(getByRole(shadow(element), 'listbox', { name: /Transitions/ })),
    ).toBe(true);
  });

  it('offers every view when views is empty', async () => {
    const element = await mount({ height: 420, router: makeRouter() });

    element.views = [];
    await element.updateComplete;

    expect(pressedView(element)).toBe('map');
    expect(
      within(getByRole(shadow(element), 'group', { name: 'State view' }))
        .getAllByRole('button')
        .map((button) => button.textContent?.trim()),
    ).toEqual(['outline', 'map', 'timeline', 'views']);
  });

  it('keeps an inline panel’s borders on a narrow viewport', async () => {
    await page.viewport(390, 800);

    try {
      const element = await mount({
        width: 360,
        height: 520,
        router: makeRouter(),
      });

      const style = getComputedStyle(region(element));

      expect(style.borderInlineStartWidth).not.toBe('0px');
      expect(style.borderInlineEndWidth).not.toBe('0px');
      expect(style.borderBlockEndWidth).not.toBe('0px');
    } finally {
      await page.viewport(1280, 800);
    }
  });

  it('applies a selection set before the element upgrades', async () => {
    const router = makeRouter();
    const tag = `uird-upgrade-${Math.random().toString(36).slice(2)}`;
    // SAFETY: the tag is defined below as a subclass of the devtools element, which upgrades this one
    const element = document.createElement(tag) as UIRouterDevtools;

    element.selection = { state: 'home' };
    element.setAttribute('inline', '');
    element.setAttribute('view', 'outline');
    element.style.blockSize = '420px';
    document.body.append(element);

    const Devtools = customElements.get('ui-router-devtools');

    if (!Devtools) throw new Error('ui-router-devtools is not defined');

    customElements.define(tag, class extends Devtools {});
    element.router = router;

    await waitInShadow(element, () =>
      expect(
        getByRole(shadow(element), 'treeitem', { name: /^home/ }).ariaSelected,
      ).toBe('true'),
    );
    expect(element.selection).toEqual({ state: 'home' });
  });

  it('offers Live on the Router tab during a replay over a live router', async () => {
    const router = makeRouter();
    const recorder = await mount({ width: 480, router });

    await router.stateService.go('home');

    const session = recorder.session();

    if (!session) throw new Error('the panel recorded no session');

    const element = await mount({
      width: 360,
      height: 520,
      router: makeRouter(),
    });

    void element.play(session, { speed: 0.001 });
    await element.updateComplete;
    getByRole(shadow(element), 'tab', { name: /Router/ }).click();
    await element.updateComplete;

    const live = getByRole(shadow(element), 'button', { name: /Live/ });

    expect(visible(live)).toBe(true);
    live.click();
    await element.updateComplete;

    expect(queryByText(shadow(element), 'Replay')).toBeNull();
  });

  it('refuses a speed that is not finite', async () => {
    const router = makeRouter();
    const recorder = await mount({ width: 480, router });

    await router.stateService.go('home');

    const session = recorder.session();

    if (!session) throw new Error('the panel recorded no session');

    expect(() => recorder.play(session, { speed: Infinity })).toThrow(
      RangeError,
    );
    expect(() => recorder.play(session, { speed: Number.NaN })).toThrow(
      RangeError,
    );
  });

  it('follows its size again after a move to another parent', async () => {
    // No router, and the Map drawn: attaching a router or the Map's arrival would update the panel anyway.
    const element = await mount({ width: 720, height: 420 });

    const log = () =>
      queryByRole(shadow(element), 'tabpanel', { name: /Transitions/ });

    await drawn(element, 'tree');
    expect(log()).toBeNull();

    const wrapper = document.createElement('div');

    wrapper.style.inlineSize = '960px';
    wrapper.style.blockSize = '680px';
    wrapper.append(element);
    document.body.append(wrapper);

    // Only the panel's measured size lays the drawing over the full log.
    await waitInShadow(element, () => expect(log()).not.toBeNull());
  });
});

describe('the location in the Router card', () => {
  // With nothing selected the inspector is the Router card.
  const locationFact = async (element: UIRouterDevtools) => {
    const inspector = await waitInShadow(element, () =>
      getByRole(shadow(element), 'region', { name: /Inspector/ }),
    );

    return within(inspector).getByText('Location').nextElementSibling
      ?.textContent;
  };

  // Playwright's engines differ in Navigation API support.
  it.skipIf(!('navigation' in window)).each([
    [
      'ui-router-navigation-location-plugin',
      () => {
        const router = new UIRouter();
        router.plugin(servicesPlugin);
        router.plugin(navigationLocationPlugin);

        return router;
      },
    ],
    [
      'ui-router-runtime/location/navigation',
      () => {
        const router = new RuntimeUIRouter();
        router.plugin(runtimeNavigationLocationPlugin);

        return router;
      },
    ],
  ])('names the Navigation API location of %s', async (_name, make) => {
    const router = make();
    routers.push(router);
    const element = await mount({ width: 960, height: 680, router });

    expect(await locationFact(element)).toBe('Navigation API');
  });

  it.each([
    ['navigation', 'Navigation API'],
    ['other', 'Other'],
    ['teleport', 'Other'],
  ])(
    'shows an imported session of location kind %s as %s',
    async (kind, label) => {
      const element = await mount({
        width: 960,
        height: 680,
        router: makeRouter(),
      });

      const session = element.session()!;

      const file = JSON.stringify({
        ...session,
        events: session.events.map((event) =>
          event.type === 'config'
            ? { ...event, location: { ...event.location, kind } }
            : event,
        ),
      });

      const input =
        element.renderRoot.querySelector<HTMLInputElement>(
          'input[type="file"]',
        )!;

      const files = new DataTransfer();
      files.items.add(new File([file], 'session.json'));
      input.files = files.files;
      input.dispatchEvent(new Event('change'));
      await waitInShadow(element, () =>
        getByText(shadow(element), /Imported session/),
      );

      expect(await locationFact(element)).toBe(label);
    },
  );
});
