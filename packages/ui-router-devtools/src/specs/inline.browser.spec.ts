import { afterEach, beforeAll, describe, expect, it } from 'vitest';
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

import '../define.ts';
import type { Session } from '../schema.ts';
import type { UIRouterDevtools } from '../ui-router-devtools.ts';
import { tierOf } from '../element/embed.ts';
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

const routers: UIRouter[] = [];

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
  router?: UIRouter;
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

  it('keeps a selection set from outside across a replay', async () => {
    const session = await recordCards(2);
    const element = await mount({ width: 720, height: 420 });

    element.selection = { tx: 1 };
    await element.play(session, { speed: 1000 });
    await element.updateComplete;

    expect(element.selection).toEqual({ tx: 1 });
  });
});
