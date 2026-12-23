// The fallback half of a served view: what core captures around the slot pair `lit-ui-router-ssr` marks.
import { html } from 'lit';
import type { PropertyValues } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { parentUiViewContext, requestContext } from '../context.js';
import type { ParentUiView } from '../context.js';
import type { UIRouterLit } from '../core.js';
import type { LitStateDeclaration } from '../interface.js';
import { UiView } from '../ui-view.js';
import '../ui-view.register.js';
import {
  createTestRouter,
  routerGo,
  tick,
  waitForUpdate,
} from './test-utils.js';

const servedSlot: unique symbol = Symbol.for('lit-ui-router#served-slot');

type Boundary = { open: Comment; close: Comment } | null | undefined;

/** Captures on its first update, as the served view of `lit-ui-router-ssr` does at its wake. */
class TestServedView extends UiView {
  [servedSlot]?: Boundary;

  protected override captureContent(): void {}

  protected override willUpdate(changed: PropertyValues<this>): void {
    this.captureContentInPlace();
    super.willUpdate(changed);
  }
}

customElements.define('test-served-view', TestServedView);

declare global {
  interface HTMLElementTagNameMap {
    'test-served-view': TestServedView;
  }
}

const states: LitStateDeclaration[] = [
  { name: 'bare', url: '/bare' },
  {
    name: 'home',
    url: '/home',
    component: () => html`<p class="home">Home</p>`,
  },
];

const BEFORE = '<a class="before">before</a>';

const AFTER = '<a class="after">after</a>';

const SLOT = '<!--lit-part--><!--/lit-part-->';

/** Holds `found` to the very nodes of `authored`: `toEqual` takes an equal copy for the same node. */
const expectSameNodes = (
  found: HTMLCollection,
  authored: readonly Element[],
): void => {
  expect(found).toHaveLength(authored.length);

  for (const [index, node] of authored.entries()) {
    expect(found[index]).toBe(node);
  }
};

/** The pair around the slot in `view`, which holds no other comment. */
const pairIn = (view: Element): Boundary => {
  const [open, close] = [...view.childNodes].filter(
    (node): node is Comment => node.nodeType === Node.COMMENT_NODE,
  );

  return { open, close };
};

describe('the fallback of a served view', () => {
  let container: HTMLElement;
  let router: UIRouterLit;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    router = createTestRouter(states);
  });

  afterEach(() => container.remove());

  /** Parses a served view into a connected router and marks its slot, before its first update runs. */
  const parse = (
    markup: string,
    boundary: (view: Element) => Boundary = pairIn,
  ): TestServedView => {
    const uiRouterEl = document.createElement('ui-router');
    uiRouterEl.uiRouter = router;
    container.append(uiRouterEl);
    uiRouterEl.innerHTML = `<test-served-view>${markup}</test-served-view>`;
    const view = uiRouterEl.querySelector('test-served-view')!;
    view[servedSlot] = boundary(view);

    return view;
  };

  const elements = (view: Element): string[] =>
    [...view.children].map((child) => child.className);

  const placements = [
    { placed: 'before the slot', markup: BEFORE + SLOT, set: ['before'] },
    { placed: 'after the slot', markup: SLOT + AFTER, set: ['after'] },
    {
      placed: 'on both sides of the slot',
      markup: BEFORE + SLOT + AFTER,
      set: ['before', 'after'],
    },
    {
      placed: 'in a view with no slot',
      markup: BEFORE + AFTER,
      set: ['before', 'after'],
      boundary: () => null,
    },
    {
      placed: 'in a view whose slot nothing marked',
      markup: BEFORE + SLOT,
      set: ['before'],
      boundary: () => undefined,
    },
  ];

  describe.each(placements)('authored $placed', ({ markup, set, boundary }) => {
    it('leaves for a routed component and returns, the same nodes in order', async () => {
      const view = parse(markup, boundary);
      const authored = [...view.children];
      await waitForUpdate(view);

      expect(elements(view)).toEqual(set);

      await routerGo(router, 'home');
      await tick();

      expect(elements(view)).toEqual(['home']);

      await routerGo(router, 'bare');
      await tick();

      expectSameNodes(view.children, authored);
    });

    it('is parked by the capture when a component is already routed', async () => {
      await routerGo(router, 'home');
      const view = parse(markup, boundary);
      const authored = [...view.children];
      await waitForUpdate(view);

      expect(elements(view)).toEqual(['home']);

      await routerGo(router, 'bare');
      await tick();

      expectSameNodes(view.children, authored);
    });

    it('leaves a parent-view request to the view above, before the capture and after it', async () => {
      const view = parse(markup, boundary);

      const answers = (): (ParentUiView | undefined)[] =>
        [...view.children].map((child) =>
          requestContext(child, parentUiViewContext),
        );

      expect(answers()).toEqual(set.map(() => undefined));

      await waitForUpdate(view);

      expect(answers()).toEqual(set.map(() => undefined));
    });
  });

  it('does not include what the server drew inside the slot', () => {
    const view = parse(
      `${BEFORE}<!--lit-part--><p class="held"></p><!--/lit-part-->${AFTER}`,
    );

    expect(
      requestContext(view.querySelector('.held')!, parentUiViewContext),
    ).toBe(view);
  });

  it('falls back to what stands ahead of the render when the pair has left the view', () => {
    const view = parse(`${BEFORE}<!--lit-part--><p class="held"></p>`, () => ({
      open: document.createComment('lit-part'),
      close: document.createComment('/lit-part'),
    }));

    const answerTo = (selector: string): ParentUiView | undefined =>
      requestContext(view.querySelector(selector)!, parentUiViewContext);

    expect(answerTo('.before')).toBeUndefined();
    expect(answerTo('.held')).toBe(view);
  });

  it.each([
    { kind: 'an empty view with no slot', markup: '', boundary: () => null },
    { kind: 'a view holding only its slot', markup: SLOT, boundary: pairIn },
  ])(
    'is empty in $kind, so routed content finds this view',
    async ({ markup, boundary }) => {
      const view = parse(markup, boundary);
      await waitForUpdate(view);
      await routerGo(router, 'home');
      await tick();

      expect(
        requestContext(view.querySelector('.home')!, parentUiViewContext),
      ).toBe(view);
    },
  );
});
