import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { commands } from 'vitest/browser';
import { memoryLocationPlugin, servicesPlugin, UIRouter } from '@uirouter/core';

import { LazyDevtoolsPlugin } from '../lazy.ts';
import { DevtoolsPlugin } from '../plugin.ts';
import { laidOut } from './laid-out.ts';

const routers: UIRouter[] = [];

const makeRouter = (): UIRouter => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(memoryLocationPlugin);
  router.stateRegistry.register({ name: 'home', url: '/home' });
  router.stateRegistry.register({ name: 'card', url: '/card' });
  routers.push(router);

  return router;
};

const POPOVER = [
  'popover',
  'showPopover',
  'hidePopover',
  'togglePopover',
] as const;

// Chromium, Firefox and WebKit all have Popover, so a browser without it is one with its members taken away.
describe('without Popover support', () => {
  const { prototype } = HTMLElement;

  const members = POPOVER.map(
    (name) =>
      [name, Object.getOwnPropertyDescriptor(prototype, name)!] as const,
  );

  beforeAll(() => {
    for (const name of POPOVER) Reflect.deleteProperty(prototype, name);
  });

  afterAll(() => {
    for (const [name, member] of members)
      Object.defineProperty(prototype, name, member);
  });

  afterEach(() => {
    for (const router of routers.splice(0)) router.dispose();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('draws no fixed panel, keeps recording, and warns once for the page', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const router = makeRouter();
    const { element } = router.plugin(DevtoolsPlugin);
    await element.updateComplete;
    await router.stateService.go('home');
    element.selection = { state: 'home' };
    await element.updateComplete;

    const other = makeRouter();
    const lazy = other.plugin(LazyDevtoolsPlugin);
    await lazy.mount(document.body);
    await lazy.element?.updateComplete;

    expect(element.shadowRoot?.childElementCount).toBe(0);
    expect(lazy.element?.shadowRoot?.childElementCount).toBe(0);
    expect(element.session()?.events.length).toBeGreaterThan(0);

    const ours = warn.mock.calls.filter(([text]) =>
      String(text).startsWith('ui-router-devtools'),
    );

    expect(ours).toHaveLength(1);
    expect(ours[0][0]).toMatch(
      /Popover.*Chrome 123.*Firefox 125.*Safari 17\.5/,
    );
  });

  it('draws an inline panel, and takes it away when it leaves page flow', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const element = document.createElement('ui-router-devtools');
    element.inline = true;
    element.router = makeRouter();
    document.body.append(element);
    await laidOut(element);

    const panel = element.shadowRoot!.querySelector('.panel')!;
    expect(getComputedStyle(panel).display).toBe('grid');

    element.inline = false;
    await element.updateComplete;
    expect(element.shadowRoot?.childElementCount).toBe(0);
  });

  it('takes a Map away while its layout changes, and draws it again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await commands.reduceMotion(false);

    try {
      const element = document.createElement('ui-router-devtools');
      const map = () => element.shadowRoot!.querySelector('.map-scroll > *');

      element.inline = true;
      element.view = 'map';
      element.style.cssText = 'inline-size: 960px; block-size: 680px';
      element.router = makeRouter();
      document.body.append(element);
      await laidOut(element);
      await vi.waitFor(() => expect(map()).toBeTruthy());
      await laidOut(element);

      // The boxes have places to move from, and then none to move to.
      element.inline = false;
      element.layout = 'tree';
      await element.updateComplete;
      expect(element.shadowRoot?.childElementCount).toBe(0);

      element.inline = true;
      element.layout = 'nested';
      await element.updateComplete;
      expect(map()).toBeTruthy();
    } finally {
      await commands.reduceMotion(true);
    }
  });
});
