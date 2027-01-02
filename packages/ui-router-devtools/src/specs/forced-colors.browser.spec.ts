import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';
import {
  configure,
  findByRole,
  getByRole,
  getConfig,
} from '@testing-library/dom';
import { memoryLocationPlugin, servicesPlugin, UIRouter } from '@uirouter/core';

import '../define.ts';
import { TOKENS, tokensCss } from '../element/tokens.ts';
import { layoutNested, renderMapSvg } from '../map.ts';
import type { UIRouterDevtools } from '../ui-router-devtools.ts';
import { laidOut } from './laid-out.ts';

declare module 'vitest/browser' {
  interface BrowserCommands {
    forceColors: (force: boolean) => Promise<void>;
  }
}

const { getElementError } = getConfig();

// prettyDOM takes no ShadowRoot, so a failed query in one names its host instead of throwing a TypeError.
configure({
  getElementError: (message, container) =>
    getElementError(
      message,
      container instanceof ShadowRoot ? container.host : container,
    ),
});

// SAFETY: testing-library types its container as HTMLElement and only calls querySelectorAll on it
const shadow = (element: UIRouterDevtools): HTMLElement =>
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a ShadowRoot is a DocumentFragment, never an HTMLElement
  element.renderRoot as unknown as HTMLElement;

// A page's own colour for every token, as a themed site sets them.
const PAGE_PALETTE = Object.keys(TOKENS)
  .map((name) => `--uird-${name}: rgb(1, 2, 3);`)
  .join('');

const sheets: HTMLStyleElement[] = [];

const addSheet = (text: string) => {
  const sheet = document.createElement('style');
  sheet.textContent = text;
  document.head.append(sheet);
  sheets.push(sheet);
};

const systemColour = (name: string): string => {
  const probe = document.createElement('i');
  probe.style.color = name;
  document.body.append(probe);
  const { color } = getComputedStyle(probe);
  probe.remove();

  return color;
};

/** A figure in a `.site` wrapper, parsed into the page. */
const figure = (): SVGElement => {
  const layout = layoutNested({
    states: [
      { name: 'app' },
      { name: 'app.home', parent: 'app' },
      { name: 'app.lazy.**', parent: 'app', future: true },
    ],
    size: { width: 480, height: 240 },
    current: 'app.home',
  });

  const wrapper = document.createElement('div');
  wrapper.className = 'site';
  wrapper.innerHTML = renderMapSvg(
    layout,
    [
      { from: 'app', to: 'app.home' },
      { from: 'app.home', to: 'app.lazy.**', style: 'fault' },
    ],
    { title: 'Forced' },
  );
  document.body.append(wrapper);

  return getByRole<SVGElement & HTMLElement>(wrapper, 'img', {
    name: 'Forced',
  });
};

// A drawing's parts are presentational, so no role reaches them.
const paint = (
  root: Element | ShadowRoot,
  selector: string,
  property: 'fill' | 'stroke',
) => getComputedStyle(root.querySelector(selector)!)[property];

const expectSystemFigure = (svg: Element) => {
  const ink = systemColour('CanvasText');
  const ground = systemColour('Canvas');

  expect(paint(svg, '.role-ancestor > .frame', 'fill')).toBe(ground);
  expect(paint(svg, '.role-ancestor > .frame', 'stroke')).toBe(ink);
  expect(paint(svg, '.role-current > .name', 'fill')).toBe(ink);
  expect(paint(svg, '.role-future > .name', 'fill')).toBe(ink);
  expect(paint(svg, '.edge-ok .line', 'stroke')).toBe(ink);
  expect(paint(svg, '.edge-ok .head', 'fill')).toBe(ink);
  expect(paint(svg, '.edge-fault .line', 'stroke')).toBe(ink);
  expect(paint(svg, '.halo', 'stroke')).toBe(ground);
};

describe('under forced colours', () => {
  beforeAll(() => commands.forceColors(true));

  afterAll(() => commands.forceColors(false));

  afterEach(() => {
    for (const sheet of sheets.splice(0)) sheet.remove();
    document.body.replaceChildren();
  });

  it('draws a figure in system colours from the token sheet', () => {
    addSheet(tokensCss());
    expectSystemFigure(figure());
  });

  it.for([
    ['its wrapper', '.site'],
    ['the root', ':root'],
    ['the figure', '.uird-map'],
  ] as const)(
    'keeps the system colours over page colours set on %s',
    ([, selector]) => {
      addSheet(tokensCss());
      addSheet(`${selector} { ${PAGE_PALETTE} }`);
      expectSystemFigure(figure());
    },
  );

  it('keeps the panel in system colours over page colours set on the element', async () => {
    addSheet(`ui-router-devtools { ${PAGE_PALETTE} }`);
    const router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(memoryLocationPlugin);
    router.stateRegistry.register({
      name: 'home',
      url: '/home',
    });

    const element = document.createElement('ui-router-devtools');
    element.inline = true;
    element.view = 'map';
    element.style.cssText =
      'display: block; inline-size: 720px; block-size: 480px';
    element.router = router;
    document.body.append(element);
    await laidOut(element);

    const tokens = getComputedStyle(element);

    expect(tokens.getPropertyValue('--uird-ink')).toBe('CanvasText');
    expect(tokens.getPropertyValue('--uird-surface')).toBe('Canvas');
    expect(tokens.getPropertyValue('--uird-red')).toBe('CanvasText');
    expect(tokens.getPropertyValue('--uird-on-red')).toBe('Canvas');

    const fit = await findByRole<HTMLButtonElement>(shadow(element), 'button', {
      name: 'Fit',
    });

    expect(fit.disabled).toBe(true);
    expect(getComputedStyle(fit).color).toBe(systemColour('GrayText'));
    expect(getComputedStyle(fit).opacity).toBe('1');
    router.dispose();
  });
});
