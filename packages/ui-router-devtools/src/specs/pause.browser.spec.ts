import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import {
  getByRole,
  getByText,
  queryByRole,
  queryByText,
  waitFor,
  within,
} from '@testing-library/dom';
import {
  memoryLocationPlugin,
  servicesPlugin,
  UIRouter,
  type ActiveUIView,
} from '@uirouter/core';

import '../define.ts';
import { record, type Recorder } from '../recorder.ts';
import type { DevtoolsPanel } from '../element/panel.ts';
import type { Session } from '../schema.ts';
import type { UIRouterDevtools } from '../ui-router-devtools.ts';
import { laidOut } from './laid-out.ts';

const routers: UIRouter[] = [];

const makeRouter = (): UIRouter => {
  const router = new UIRouter();

  router.plugin(servicesPlugin);
  router.plugin(memoryLocationPlugin);
  router.stateService.defaultErrorHandler(() => {});
  router.stateRegistry.register({ name: 'home', url: '/home' });
  router.stateRegistry.register({ name: 'card', url: '/card/:cardId' });
  router.stateRegistry.register({
    name: 'reports.**',
    url: '/reports',
    lazyLoad: () =>
      Promise.resolve({ states: [{ name: 'reports', url: '/reports' }] }),
  });
  routers.push(router);

  return router;
};

// SAFETY: testing-library types its container as HTMLElement and only calls querySelectorAll on it
const shadow = (element: UIRouterDevtools): HTMLElement =>
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a ShadowRoot is a DocumentFragment, never an HTMLElement
  element.renderRoot as unknown as HTMLElement;

// SAFETY: the registered class is DevtoolsPanel; the public type hides its render state
const panelOf = (element: UIRouterDevtools) => element as DevtoolsPanel;

const mount = async (
  router?: UIRouter,
  { width = 720, height = 420, view = 'outline' } = {},
): Promise<UIRouterDevtools> => {
  const wrapper = document.createElement('div');
  const element = document.createElement('ui-router-devtools');

  wrapper.style.inlineSize = `${width}px`;
  wrapper.style.blockSize = `${height}px`;
  element.setAttribute('inline', '');
  element.setAttribute('view', view);

  if (router) element.router = router;
  wrapper.append(element);
  document.body.append(wrapper);
  await laidOut(element);

  return element;
};

const button = (element: UIRouterDevtools, name: string | RegExp) =>
  getByRole(shadow(element), 'button', { name });

const waitInShadow = <T>(element: UIRouterDevtools, callback: () => T) =>
  waitFor(callback, { container: shadow(element), timeout: 3000 });

const slider = (element: UIRouterDevtools) =>
  waitInShadow(element, () =>
    getByRole<HTMLInputElement>(shadow(element), 'slider', {
      name: 'Transition',
    }),
  );

const current = (element: UIRouterDevtools) =>
  panelOf(element)._model.current.name;

const press = async (element: UIRouterDevtools, name: string) => {
  button(element, name).click();
  await element.updateComplete;
};

const said = (element: UIRouterDevtools) =>
  getByRole(shadow(element), 'status').textContent?.trim();

const recordVisits = async (): Promise<Session> => {
  const router = makeRouter();
  const element = await mount(router);

  await router.stateService.go('home');
  await router.stateService.go('card', { cardId: 'c1' });
  await router.stateService.go('home');

  const session = element.session({ params: 'all' });

  element.parentElement?.remove();

  if (!session) throw new Error('the panel recorded no session');

  return session;
};

beforeAll(async () => {
  await page.viewport(1280, 800);
});

afterEach(() => {
  for (const router of routers.splice(0)) router.dispose();
  document.body.replaceChildren();
  localStorage.clear();
});

describe('a live panel', () => {
  it('pauses, steps back and forward, and resumes, keeping focus on each control', async () => {
    const router = makeRouter();
    const element = await mount(router);

    await router.stateService.go('home');
    await router.stateService.go('card', { cardId: 'c1' });
    await element.updateComplete;
    expect(element.paused).toBe(false);

    const toggle = button(element, 'Pause');

    await userEvent.click(toggle);
    await slider(element);
    expect(element.paused).toBe(true);
    expect(getByText(shadow(element), 'Paused')).toBeTruthy();
    expect(button(element, 'Resume')).toBe(toggle);
    expect(element.shadowRoot?.activeElement).toBe(toggle);
    expect(said(element)).toBe(
      'Paused. Transition 1 succeeded: card, 2 of 2. Recording continues.',
    );

    const back = button(element, 'Previous transition');

    await userEvent.click(back);
    expect(current(element)).toBe('home');
    expect(said(element)).toBe('Transition 0 succeeded: home, 1 of 2.');
    expect(
      getByRole(shadow(element), 'treeitem', { name: /^home/ }).ariaCurrent,
    ).toBe('true');
    expect(back.getAttribute('aria-disabled')).toBe('true');
    expect(element.shadowRoot?.activeElement).toBe(back);

    await userEvent.click(back, { force: true });
    expect(current(element)).toBe('home');

    await press(element, 'Next transition');
    expect(current(element)).toBe('card');

    await userEvent.click(toggle);
    expect(element.paused).toBe(false);
    expect(element.shadowRoot?.activeElement).toBe(toggle);
    expect(queryByRole(shadow(element), 'slider')).toBeNull();
    expect(said(element)).toBe('Showing the live router.');
  });

  it('moves the slider by keyboard, which names the stop and is not announced twice', async () => {
    const router = makeRouter();
    const element = await mount(router);

    await router.stateService.go('home');
    await router.stateService.go('card', { cardId: 'c1' });
    await router.stateService.go('home');
    await press(element, 'Pause');

    const range = await slider(element);
    const announced = said(element);

    expect(range.valueAsNumber).toBe(3);
    range.focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(current(element)).toBe('card');
    await userEvent.keyboard('{Home}');
    await element.updateComplete;
    expect(range.getAttribute('aria-valuetext')).toBe(
      'Transition 0 succeeded: home, 1 of 3.',
    );
    await userEvent.keyboard('{End}');
    expect(range.valueAsNumber).toBe(3);
    expect(element.shadowRoot?.activeElement).toBe(range);
    expect(said(element)).toBe(announced);
  });

  it('records while paused, counts what is new, and shows it on Resume', async () => {
    const router = makeRouter();
    const element = await mount(router);

    await router.stateService.go('home');
    await press(element, 'Pause');

    const range = await slider(element);

    await router.stateService.go('card', { cardId: 'c1' });
    await router.stateService.go('home');
    await element.updateComplete;

    expect(range.max).toBe('1');
    expect(current(element)).toBe('home');
    expect(panelOf(element)._model.txs).toHaveLength(1);
    expect(getByText(shadow(element), /new/).textContent).toBe('2 new');
    expect(
      element.session()?.events.filter((event) => event.type === 'transition'),
    ).toHaveLength(3);

    await press(element, 'Resume');
    expect(panelOf(element)._model.txs).toHaveLength(3);
    expect(said(element)).toBe('Showing the live router. 2 new transitions.');
  });

  it('never calls the router while it pauses, seeks and resumes', async () => {
    const router = makeRouter();
    const element = await mount(router);

    await router.stateService.go('home');
    await router.stateService.go('card', { cardId: 'c1' });

    const created = vi.fn();
    const urls = vi.spyOn(router.urlService, 'url');
    const go = vi.spyOn(router.stateService, 'go');
    const off = router.transitionService.onCreate({}, created);

    element.pause();
    element.seek(0);
    await element.updateComplete;
    getByRole(shadow(element), 'treeitem', { name: /^card/ }).dispatchEvent(
      new MouseEvent('dblclick', { bubbles: true, composed: true }),
    );
    expect(queryByRole(shadow(element), 'button', { name: 'Go' })).toBeNull();
    element.resume();
    await element.updateComplete;

    expect(created).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
    expect(urls).not.toHaveBeenCalled();
    expect(router.globals.current.name).toBe('card');
    off();
  });

  it('shows a lazy state as it was before its load', async () => {
    const router = makeRouter();
    const element = await mount(router);

    await router.stateService.go('home');
    await router.stateService.go('reports');
    await element.updateComplete;

    const names = () => panelOf(element)._model.states.map(({ name }) => name);

    expect(names()).toContain('reports');
    element.seek(0);
    expect(names()).toContain('reports.**');
    expect(names()).not.toContain('reports');
  });

  it('shows the views each stop left', async () => {
    const router = makeRouter();
    const element = await mount(router, { view: 'views' });

    await router.stateService.go('home');
    await router.stateService.go('card', { cardId: 'c1' });

    const view: Omit<ActiveUIView, 'config'> = {
      $type: 'test',
      id: 1,
      name: '$default',
      fqn: '$default',
      // SAFETY: core's sync reads only the creation context's name
      creationContext: { name: '' } as ActiveUIView['creationContext'],
      configUpdated: () => {},
    };

    // SAFETY: a ui-view starts with no config; core sets one on its first sync
    router.viewService.registerUIView(view as ActiveUIView);
    // The recorder reads the views a microtask after core syncs them.
    await Promise.resolve();
    await router.stateService.go('home');
    await element.updateComplete;

    const views = () => panelOf(element)._model.views?.views.length;

    expect(views()).toBe(1);
    element.seek(0);
    expect(views()).toBe(0);
    element.seek(1);
    expect(views()).toBe(1);
  });

  it('lets go of a selected transition that is after the stop, and keeps a selected state', async () => {
    const router = makeRouter();
    const element = await mount(router);

    await router.stateService.go('home');
    await router.stateService.go('card', { cardId: 'c1' });
    element.selection = { tx: 1 };
    await element.updateComplete;
    element.seek(0);
    await element.updateComplete;
    expect(element.selection).toBeNull();

    element.selection = { state: 'home' };
    await element.updateComplete;
    element.seek(1);
    element.resume();
    await element.updateComplete;
    expect(element.selection).toEqual({ state: 'home' });
  });

  it('pauses with nothing recorded', async () => {
    const element = await mount(makeRouter());

    await press(element, 'Pause');

    const row = await waitInShadow(element, () =>
      getByRole(shadow(element), 'group', { name: 'Step through transitions' }),
    );

    expect(
      within(row).getByText('No transitions to step through.'),
    ).toBeTruthy();
    expect(within(row).queryByRole('slider')).toBeNull();
  });

  it('refuses a transition the log does not hold, and stays live', async () => {
    const element = await mount(makeRouter());

    expect(() => element.seek(7)).toThrow(RangeError);
    expect(element.paused).toBe(false);
  });

  it('goes live when it gets another router or leaves the page', async () => {
    const element = await mount(makeRouter());

    element.pause();
    element.router = makeRouter();
    await element.updateComplete;
    expect(element.paused).toBe(false);

    element.pause();

    const { parentElement } = element;

    element.remove();
    parentElement?.append(element);
    await element.updateComplete;
    expect(element.paused).toBe(false);
  });

  it('tags the fixed panel’s pill', async () => {
    const element = document.createElement('ui-router-devtools');

    element.router = makeRouter();
    document.body.append(element);
    await element.updateComplete;
    element.pause();
    await element.updateComplete;
    expect(button(element, /^Router .*Paused/)).toBeTruthy();
  });

  it('has no controls under hide="controls", and its methods still work', async () => {
    const router = makeRouter();
    const element = await mount(router);

    element.hide = ['controls'];
    await router.stateService.go('home');
    await router.stateService.go('card', { cardId: 'c1' });
    await element.updateComplete;
    expect(
      queryByRole(shadow(element), 'button', { name: 'Pause' }),
    ).toBeNull();
    element.seek(0);
    await element.updateComplete;
    expect(element.paused).toBe(true);
    expect(current(element)).toBe('home');
    expect(queryByRole(shadow(element), 'slider')).toBeNull();
  });

  it('says so when its controls fail to load, and retries on the next pause', async () => {
    const element = await mount(makeRouter());
    const panel = panelOf(element);
    const load = panel._importSeek;

    panel._importSeek = () => Promise.reject(new Error('offline'));
    await press(element, 'Pause');
    await waitInShadow(element, () =>
      expect(said(element)).toMatch(/did not load/),
    );

    panel._importSeek = load;
    await press(element, 'Resume');
    expect(queryByText(shadow(element), /did not load/)).toBeNull();
    await press(element, 'Pause');
    await waitInShadow(element, () =>
      getByRole(shadow(element), 'group', { name: 'Step through transitions' }),
    );
  });
});

// Visits `count` states in turn, home first.
const visit = async (router: UIRouter, count: number) => {
  for (let i = 0; i < count; i++)
    await (i % 2
      ? router.stateService.go('card', { cardId: `c${i}` })
      : router.stateService.go('home'));
};

const logged = (element: UIRouterDevtools) =>
  panelOf(element)._model.txs.map(({ id }) => id);

describe('a recorder that dropped events the log still lists', () => {
  it('stops only at the transitions it holds, and keeps the older ones in the log', async () => {
    const router = makeRouter();
    const recorder = record(router, { limit: 60 });
    const element = await mount();

    element.recorder = recorder;
    element.router = router;
    await element.updateComplete;
    await visit(router, 12);
    await element.updateComplete;

    const held = recorder.events.flatMap((event) =>
      event.type === 'transition' ? [event.id] : [],
    );

    const all = Array.from({ length: 12 }, (_, id) => id);

    expect(held.length).toBeGreaterThan(1);
    expect(held.length).toBeLessThan(12);
    expect(logged(element)).toEqual(all);
    expect(() => element.seek(0)).toThrow(RangeError);
    expect(element.paused).toBe(false);

    for (const [stop, id] of held.entries()) {
      element.seek(id);
      await element.updateComplete;
      expect(logged(element)).toEqual(all.slice(0, id + 1));
      expect(current(element)).toBe(id % 2 ? 'card' : 'home');
      expect(said(element)).toBe(
        `Transition ${id} succeeded: ${id % 2 ? 'card' : 'home'}, ${stop + 1} of ${held.length}.`,
      );
    }

    expect((await slider(element)).max).toBe(String(held.length));
    recorder.stop();
  });

  it('has no stop for a transition from before clear()', async () => {
    const router = makeRouter();
    const element = await mount(router);

    await visit(router, 3);
    element.recorder?.clear();
    await press(element, 'Pause');
    expect(said(element)).toBe(
      'Paused. No transitions to step through. Recording continues.',
    );
    expect(logged(element)).toEqual([0, 1, 2]);
    await waitInShadow(element, () =>
      getByText(shadow(element), 'No transitions to step through.'),
    );
    expect(() => element.seek(0)).toThrow(RangeError);

    element.resume();
    await router.stateService.go('card', { cardId: 'c9' });
    expect(() => element.seek(0)).toThrow(RangeError);
    element.seek(3);
    expect(logged(element)).toEqual([0, 1, 2, 3]);
  });

  it('shows the latest snapshots with a recorder of another make', async () => {
    const router = makeRouter();
    const made = record(router);
    const element = await mount();

    // SAFETY: every Recorder member is reached through the prototype.
    element.recorder = Object.create(made) as Recorder;
    element.router = router;
    await element.updateComplete;
    await router.stateService.go('home');
    await router.stateService.go('reports');
    element.seek(0);

    const names = panelOf(element)._model.states.map(({ name }) => name);

    expect(current(element)).toBe('home');
    expect(names).toContain('reports');
    made.stop();
  });
});

describe('review fixes', () => {
  it('clears the selection on Escape from the slider, which keeps focus', async () => {
    const router = makeRouter();
    const element = await mount(router);

    await visit(router, 2);
    await press(element, 'Pause');

    const range = await slider(element);

    element.selection = { state: 'home' };
    await element.updateComplete;
    range.focus();
    await userEvent.keyboard('{Escape}');
    expect(element.selection).toBeNull();
    expect(element.paused).toBe(true);
  });

  it('counts every transition recorded since, past what the log keeps', async () => {
    const router = makeRouter();
    const element = await mount(router);

    element.history = 3;
    await element.updateComplete;
    await visit(router, 3);
    await press(element, 'Pause');
    await slider(element);
    await visit(router, 10);
    await element.updateComplete;
    expect(getByText(shadow(element), /new/).textContent).toBe('10 new');

    await press(element, 'Resume');
    expect(said(element)).toBe('Showing the live router. 10 new transitions.');

    await press(element, 'Pause');
    await router.stateService.go('card', { cardId: 'last' });
    await press(element, 'Resume');
    expect(said(element)).toBe('Showing the live router. 1 new transition.');
  });

  it('does not announce a transition recorded while paused', async () => {
    const router = makeRouter();
    const element = await mount(router);

    await router.stateService.go('home');
    await press(element, 'Pause');

    const before = said(element);

    expect(before).toMatch(/^Paused\./);
    await router.stateService.go('card', { cardId: 'c1' });
    await element.updateComplete;
    expect(said(element)).toBe(before);

    await press(element, 'Resume');
    await router.stateService.go('home');
    await element.updateComplete;
    expect(said(element)).toMatch(/^Transition 2 succeeded: home/);
  });

  it('pauses and seeks on a router set just before the call', async () => {
    const paused = await mount();

    paused.router = makeRouter();
    paused.pause();
    expect(paused.paused).toBe(true);

    const router = makeRouter();
    const recorder = record(router);
    const sought = await mount();

    await visit(router, 2);
    sought.recorder = recorder;
    sought.router = router;
    sought.seek(0);
    expect(current(sought)).toBe('home');
    recorder.stop();
  });

  it('stays as it is when there is nothing to pause or to resume', async () => {
    const alone = await mount();

    alone.pause();
    expect(alone.paused).toBe(false);

    const detached = document.createElement('ui-router-devtools');

    detached.router = makeRouter();
    detached.pause();
    expect(detached.paused).toBe(false);
    expect(() => detached.seek(0)).toThrow(RangeError);

    const router = makeRouter();
    const element = await mount(router);

    await router.stateService.go('home');
    element.resume();
    await element.updateComplete;
    expect(element.paused).toBe(false);
    expect(said(element)).toMatch(/^Transition 0 succeeded: home/);
  });

  it('names an invalid target at its stop', async () => {
    const router = makeRouter();
    const element = await mount(router);

    await router.stateService.go('home');
    await router.stateService.go('typo').catch(() => {});
    await press(element, 'Pause');
    expect(said(element)).toBe(
      'Paused. Invalid target: typo, 2 of 2. Recording continues.',
    );
  });

  it('keeps a failed load’s notice while it seeks, and does not load again', async () => {
    const router = makeRouter();
    const element = await mount(router);
    const load = vi.fn(() => Promise.reject(new Error('offline')));

    panelOf(element)._importSeek = load;
    await visit(router, 2);
    await press(element, 'Pause');
    await waitInShadow(element, () =>
      getByText(shadow(element), /did not load/, { selector: '.notice' }),
    );
    element.seek(0);
    await element.updateComplete;
    expect(
      getByText(shadow(element), /did not load/, { selector: '.notice' }),
    ).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reads the position in order on a right-to-left page', async () => {
    const router = makeRouter();
    const element = await mount(router);

    element.dir = 'rtl';
    await visit(router, 2);
    await press(element, 'Pause');
    await slider(element);

    const words = document.createTreeWalker(
      getByText(shadow(element), '2 of 2'),
      NodeFilter.SHOW_TEXT,
    );

    const edges: number[] = [];

    while (words.nextNode()) {
      const range = document.createRange();

      range.selectNodeContents(words.currentNode);

      if (words.currentNode.textContent?.trim())
        edges.push(range.getBoundingClientRect().left);
    }

    expect(edges.length).toBeGreaterThan(1);
    expect(edges).toEqual(edges.toSorted((a, b) => a - b));
  });

  it('keeps Resume in a paused panel too small for the row', async () => {
    const router = makeRouter();
    const element = await mount(router);

    await router.stateService.go('home');
    await press(element, 'Pause');
    await slider(element);

    for (const height of ['200px', '30px']) {
      element.parentElement!.style.blockSize = height;
      await laidOut(element);

      const resume = button(element, 'Resume');

      expect(resume.checkVisibility()).toBe(true);
      expect(resume.getBoundingClientRect().right).toBeLessThanOrEqual(
        element.getBoundingClientRect().right,
      );
    }

    await press(element, 'Resume');
    expect(
      queryByRole(shadow(element), 'button', {
        name: 'Pause',
      })?.checkVisibility() ?? false,
    ).toBe(false);
  });

  it.each([
    ['box', 300],
    ['strip', 30],
  ])(
    'keeps focus on the button when Resume is pressed in a small %s',
    async (_size, height) => {
      const router = makeRouter();
      const element = await mount(router, { width: 320, height });

      await router.stateService.go('home');
      element.pause();
      await element.updateComplete;
      button(element, 'Resume').focus();
      await userEvent.keyboard('{Enter}');
      await laidOut(element);

      const pause = button(element, 'Pause');

      expect(element.paused).toBe(false);
      expect(pause.checkVisibility()).toBe(true);
      expect(element.shadowRoot?.activeElement).toBe(pause);

      // Once focus is elsewhere, a small live panel has no controls again.
      pause.blur();
      expect(pause.checkVisibility()).toBe(false);
    },
  );

  it('keeps the router’s card open when a seek lets go of a transition selected before it', async () => {
    const router = makeRouter();
    const element = await mount(router, { width: 360, height: 520 });

    await visit(router, 2);
    element.selection = { tx: 1 };
    await element.updateComplete;

    const tab = () => getByRole(shadow(element), 'tab', { name: /Router/ });

    tab().click();
    element.seek(0);
    await element.updateComplete;
    expect(tab().getAttribute('aria-selected')).toBe('true');

    // Its stop shows it again, and it is not selected.
    element.seek(1);
    await element.updateComplete;
    expect(element.selection).toBeNull();
  });

  it('moves focus from the row to Pause when the page resumes', async () => {
    const router = makeRouter();
    const element = await mount(router);

    await router.stateService.go('home');
    await press(element, 'Pause');
    (await slider(element)).focus();
    element.resume();
    await waitInShadow(element, () =>
      expect(element.shadowRoot?.activeElement).toBe(button(element, 'Pause')),
    );
  });
});

describe('a replay', () => {
  it('keeps Resume in a small panel while it is paused', async () => {
    const session = await recordVisits();

    const element = await mount(undefined, { width: 320, height: 300 });

    void element.play(session, { speed: 0.001 });
    element.pause();
    await laidOut(element);

    const resume = button(element, 'Resume');

    expect(resume.checkVisibility()).toBe(true);
    expect(resume.getBoundingClientRect().right).toBeLessThanOrEqual(
      element.getBoundingClientRect().right,
    );
    element.stop();
  });

  it('gives a session that ends at its playhead', async () => {
    const session = await recordVisits();
    const element = await mount();

    void element.play(session, { speed: 0.001 });
    element.seek(1);

    const ids = element
      .session()
      ?.events.flatMap((event) =>
        event.type === 'transition' ? [event.id] : [],
      );

    expect(ids).toEqual([0, 1]);
    element.stop();
  });

  it('pauses at its playhead, goes on from the slider, and settles once', async () => {
    const session = await recordVisits();
    const element = await mount();
    const settled = vi.fn();
    const done = element.play(session, { speed: 0.001 }).then(settled);

    await element.updateComplete;
    expect(element.paused).toBe(false);

    await press(element, 'Pause');
    const range = await slider(element);

    expect(element.paused).toBe(true);
    expect(range.max).toBe('3');
    expect(range.value).toBe('1');

    element.seek(1);
    await element.updateComplete;
    expect(current(element)).toBe('card');

    await press(element, 'Resume');
    expect(element.paused).toBe(false);
    expect(panelOf(element)._model.txs.length).toBeGreaterThanOrEqual(2);
    expect(settled).not.toHaveBeenCalled();

    element.stop();
    await done;
    expect(element.paused).toBe(true);
    await press(element, 'Resume');
    element.stop();
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it('plays again from the start once it has ended', async () => {
    const session = await recordVisits();
    const element = await mount();

    await element.play(session, { speed: 1000 });
    await element.updateComplete;
    expect((await slider(element)).value).toBe('3');

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });

    try {
      element.resume();
      expect(panelOf(element)._model.txs).toHaveLength(1);
      element.stop();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('an imported session', () => {
  it('opens at its last transition and steps back, with nothing to resume', async () => {
    const session = await recordVisits();
    const element = await mount(makeRouter());

    element.importSession(session);

    const range = await slider(element);

    expect(range.value).toBe('3');
    expect(element.paused).toBe(true);
    expect(
      queryByRole(shadow(element), 'button', { name: /Pause|Resume/ }),
    ).toBeNull();

    await press(element, 'Previous transition');
    expect(current(element)).toBe('card');
    element.resume();
    expect(current(element)).toBe('card');
    expect(
      element.session()?.events.filter((event) => event.type === 'transition'),
    ).toHaveLength(3);

    await press(element, 'Live: return to the live router');
    expect(element.paused).toBe(false);
  });
});

describe('the layout', () => {
  it.each([
    ['tabs', 360, 520],
    ['sheet', 360, 600],
    ['dock', 640, 420],
    ['full', 960, 680],
  ])(
    'keeps the button and the row inside a %s panel',
    async (_tier, width, height) => {
      const router = makeRouter();
      const element = await mount(router, { width, height, view: 'map' });

      await router.stateService.go('home');
      await router.stateService.go('card', { cardId: 'c1' });
      await press(element, 'Pause');
      await slider(element);
      await router.stateService.go('home');
      await element.updateComplete;

      const panel = getByRole(shadow(element), 'region', {
        name: 'Router devtools',
      }).getBoundingClientRect();

      const parts = [
        button(element, 'Resume'),
        ...getByRole(shadow(element), 'group', {
          name: 'Step through transitions',
        }).children,
      ];

      for (const part of parts) {
        const rect = part.getBoundingClientRect();

        expect(rect.width).toBeGreaterThan(0);
        expect(rect.left).toBeGreaterThanOrEqual(panel.left);
        expect(rect.right).toBeLessThanOrEqual(panel.right);
      }

      const row = parts[1].parentElement!.getBoundingClientRect();

      const body = shadow(element)
        .querySelector('.body')!
        .getBoundingClientRect();

      expect(body.top).toBeGreaterThanOrEqual(row.bottom);
      expect(body.bottom).toBeLessThanOrEqual(panel.bottom);
      expect(body.height).toBeGreaterThan(height / 2);
    },
  );

  it.each(['replay', 'paused'])(
    'keeps the close button of a %s panel on a 360px phone',
    async (kind) => {
      const session = await recordVisits();

      await page.viewport(360, 800);

      try {
        const element = document.createElement('ui-router-devtools');

        element.router = makeRouter();
        document.body.append(element);
        await element.updateComplete;
        button(element, /^Router /).click();

        if (kind === 'replay') void element.play(session, { speed: 0.001 });
        else element.pause();
        await element.updateComplete;

        const close = button(element, 'Collapse devtools');

        expect(close.getBoundingClientRect().right).toBeLessThanOrEqual(360);
      } finally {
        await page.viewport(1280, 800);
      }
    },
  );

  it('keeps the Map’s inspector clear of the row', async () => {
    const router = makeRouter();
    const element = await mount(router, { view: 'map' });

    await router.stateService.go('home');
    await press(element, 'Pause');
    await slider(element);
    element.selection = { state: 'home' };

    await waitInShadow(element, () => {
      const inspector = getByRole(shadow(element), 'region', {
        name: /Inspector/,
      }).getBoundingClientRect();

      const row = getByRole(shadow(element), 'group', {
        name: 'Step through transitions',
      }).getBoundingClientRect();

      expect(inspector.height).toBeGreaterThan(0);
      expect(inspector.top).toBeGreaterThanOrEqual(row.bottom);
    });
  });
});
