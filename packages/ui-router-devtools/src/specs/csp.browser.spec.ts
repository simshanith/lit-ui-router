import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { waitFor } from '@testing-library/dom';
import { memoryLocationPlugin } from '@uirouter/core';
import { html, render } from 'lit';
import { UIRouterLit } from 'lit-ui-router';

import '../define.ts';
import type { UIRouterDevtools } from '../ui-router-devtools.ts';
import { laidOut } from './laid-out.ts';

// SAFETY: testing-library types its container as HTMLElement and only calls querySelectorAll on it
const shadow = (element: UIRouterDevtools): HTMLElement =>
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a ShadowRoot is a DocumentFragment, never an HTMLElement
  element.renderRoot as unknown as HTMLElement;

const slow = (value: string) => () =>
  new Promise<string>((resolve) => setTimeout(resolve, 20, value));

// A policy can't be taken back from a document, so these specs have a file, and so a page, of their own.
describe("under `style-src 'self'`", () => {
  const refused: string[] = [];
  const router = new UIRouterLit();
  const element = document.createElement('ui-router-devtools');

  const onRefused = (event: SecurityPolicyViolationEvent) =>
    refused.push(`${event.effectiveDirective} ${event.sample}`);

  // The drawn boxes carry their places in layout alone, which no role tells.
  const lefts = (selector: string) =>
    new Set(
      [...shadow(element).querySelectorAll(selector)].map(
        (each) => each.getBoundingClientRect().left,
      ),
    ).size;

  beforeAll(async () => {
    await page.viewport(1280, 800);

    const policy = document.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    policy.content = "style-src 'self'";
    document.head.append(policy);
    document.addEventListener('securitypolicyviolation', onRefused);

    router.plugin(memoryLocationPlugin);

    for (const state of [
      {
        name: 'mail',
        url: '/mail',
        component: () => html`<ui-view></ui-view>`,
      },
      {
        name: 'mail.list',
        url: '/list',
        component: () => html`<p>list</p>`,
        resolve: [
          { token: 'folders', resolveFn: slow('folders') },
          {
            token: 'messages',
            deps: ['folders'],
            resolveFn: slow('messages'),
          },
        ],
      },
      { name: 'home', url: '/home' },
    ])
      router.stateRegistry.register(state);

    const host = document.createElement('main');
    document.body.append(host);
    render(html`<ui-view .uiRouter=${router}></ui-view>`, host);

    element.inline = true;
    element.timeResolves = true;
    element.style.cssText =
      'display: block; inline-size: 1200px; block-size: 700px';
    element.router = router;
    document.body.append(element);
    await router.stateService.go('home');
    await router.stateService.go('mail.list');
  });

  beforeEach(() => {
    refused.length = 0;
  });

  afterAll(() => {
    document.removeEventListener('securitypolicyviolation', onRefused);
    router.dispose();
    document.body.replaceChildren();
  });

  it('refuses a style attribute, so the specs below can fail', async () => {
    const probe = document.createElement('i');
    probe.setAttribute('style', 'color: red');
    document.body.append(probe);
    await waitFor(() => expect(refused).toHaveLength(1));
  });

  it.for([
    ['outline', 'nested', '.row > .glyph', 2],
    ['map', 'nested', '.box', 3],
    ['map', 'tree', '.map-node', 2],
    ['timeline', 'nested', '.tl-bar', 2],
    ['views', 'nested', '[data-view]', 2],
  ] as const)(
    'places the %s, drawn %s',
    async ([view, layout, drawn, least]) => {
      element.view = view;
      element.layout = layout;
      await laidOut(element);
      await waitFor(() => expect(lefts(drawn)).toBeGreaterThanOrEqual(least));
      expect(refused).toEqual([]);
    },
  );

  it("places a selected transition's resolve bars", async () => {
    element.view = 'outline';
    // The second transition; its resolves run one after the other.
    element.selection = { tx: 1 };
    await element.updateComplete;
    await waitFor(() => expect(lefts('.inspector .track > .bar')).toBe(2));
    expect(refused).toEqual([]);
  });
});
