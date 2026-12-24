// The fallback half of a served view: what `ServedFallback` captures around the slot pair `lit-ui-router-ssr` marks.
import { memoryLocationPlugin } from '@uirouter/core';
import { html } from 'lit';
import type { LitElement, PropertyValues } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { parentUiViewContext, requestContext } from 'lit-ui-router/context';
import type { ParentUiView } from 'lit-ui-router/context';
import { UIRouterLit, UiView } from 'lit-ui-router/pure';
import type { LitStateDeclaration } from 'lit-ui-router/pure';
import 'lit-ui-router/ui-router.register';

import { ServedFallback } from '../served-fallback.js';
import { markSlotless } from '../served-slot.js';
import { withServedRender } from '../served-view.js';

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const waitForUpdate = async (element: LitElement): Promise<void> => {
  await element.updateComplete;
  await tick();
};

const createTestRouter = (states: LitStateDeclaration[]): UIRouterLit => {
  const router = new UIRouterLit();
  router.plugin(memoryLocationPlugin);

  for (const state of states) router.stateRegistry.register(state);

  return router;
};

const routerGo = async (router: UIRouterLit, state: string): Promise<void> => {
  await router.stateService.go(state);
  await tick();
};

// SAFETY: the served class is a `UiView` subclass; the intersection type cannot be extended.
const ServedView = withServedRender(UiView) as typeof UiView;

const servedSlot: unique symbol = Symbol.for('lit-ui-router#served-slot');

type Boundary = { open: Comment; close: Comment } | null | undefined;

/** Captures on its first update, as the served view of `lit-ui-router-ssr` does at its wake. */
class TestServedView extends ServedView {
  [servedSlot]?: Boundary;

  protected override captureContent(): void {}

  protected override willUpdate(changed: PropertyValues<this>): void {
    this.captureContentInPlace();
    super.willUpdate(changed);
  }
}

customElements.define('test-served-view', TestServedView);

/** Core's own view, which `lit-ui-router-ssr` adds nothing to. */
class TestCoreView extends UiView {}

customElements.define('test-core-view', TestCoreView);

declare global {
  interface HTMLElementTagNameMap {
    'test-core-view': TestCoreView;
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

/** Every child of `view`: an element by its class, a comment by its text. */
const layout = (view: Element): string[] =>
  [...view.childNodes].map((node) =>
    // SAFETY: the views here hold elements and comments alone
    node.nodeType === Node.COMMENT_NODE
      ? `<!--${(node as Comment).data}-->`
      : (node as Element).className,
  );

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

  const OPEN = '<!--lit-part-->';

  const CLOSE = '<!--/lit-part-->';

  // lit opens the view's own render, cold here, with an empty comment
  const RENDER = '<!---->';

  const END = '<!--ui-view-end-->';

  it.each([
    {
      placed: 'before the slot',
      markup: BEFORE + SLOT,
      expected: ['before', OPEN, CLOSE, RENDER],
    },
    {
      placed: 'after the slot',
      markup: SLOT + AFTER,
      expected: [OPEN, CLOSE, RENDER, END, 'after'],
    },
    {
      placed: 'on both sides of the slot',
      markup: BEFORE + SLOT + AFTER,
      expected: ['before', OPEN, CLOSE, RENDER, END, 'after'],
    },
    {
      placed: 'in a view with no slot',
      markup: BEFORE + AFTER,
      expected: [RENDER, END, 'before', 'after'],
      boundary: () => null,
    },
  ])(
    'returns fallback $placed to its own side, leaving no comment behind',
    async ({ markup, expected, boundary }) => {
      const view = parse(markup, boundary);
      await waitForUpdate(view);

      expect(layout(view)).toEqual(expected);

      for (const state of ['home', 'bare', 'home', 'bare']) {
        await routerGo(router, state);
        await tick();
      }

      expect(layout(view)).toEqual(expected);
    },
  );

  it('returns a node appended beside parked fallback to the side it was parked from', async () => {
    const view = parse(BEFORE + SLOT + AFTER);
    const [before, after] = view.children;
    await waitForUpdate(view);
    await routerGo(router, 'home');
    await tick();

    for (const [node, name] of [
      [before, 'beside-before'],
      [after, 'beside-after'],
    ] as const) {
      const late = document.createElement('a');
      late.className = name;
      node.parentNode!.append(late);
    }

    await routerGo(router, 'bare');
    await tick();

    expect(layout(view)).toEqual([
      'before',
      'beside-before',
      OPEN,
      CLOSE,
      RENDER,
      END,
      'after',
      'beside-after',
    ]);
  });

  // On a plain element: in a view, lit then rejects the update over the part markers it lost.
  it('puts trailing fallback back into a view app code has emptied', () => {
    const view = Object.assign(document.createElement('div'), {
      renderOptions: {},
    });

    view.innerHTML = AFTER;
    const [after] = view.children;
    markSlotless(view);
    const fallback = new ServedFallback(view);
    const fragment = document.createDocumentFragment();

    expect(fallback.capture()).toEqual([after]);

    fallback.place(fragment, true);
    view.replaceChildren();
    fallback.place(fragment, false);

    expect([...view.childNodes]).toEqual([after]);
  });

  it('leaves a parent-view request to the view above for a node rendered between fallback nodes', async () => {
    const view = parse(BEFORE + SLOT + AFTER);
    await waitForUpdate(view);
    const late = document.createElement('a');
    view.querySelector('.before')!.after(late);

    expect(requestContext(late, parentUiViewContext)).toBeUndefined();
  });

  it.each(['open', 'close'] as const)(
    'takes what stands ahead of the render when the slot has lost its %s end',
    (end) => {
      const view = parse(
        `${BEFORE}<!--lit-part--><p class="held"></p><!--/lit-part-->${AFTER}`,
      );

      view[servedSlot]![end].remove();
      // a render marker that is not the slot's still opens the held render
      view.querySelector('.held')!.before(document.createComment('lit-part'));

      const answerTo = (selector: string): ParentUiView | undefined =>
        requestContext(view.querySelector(selector)!, parentUiViewContext);

      expect(answerTo('.before')).toBeUndefined();
      expect(answerTo('.held')).toBe(view);
      expect(answerTo('.after')).toBe(view);
    },
  );

  it('ends a render with the comment core ends one with, which finds the fallback of a clone', async () => {
    const mountCore = async (markup: string): Promise<TestCoreView> => {
      const uiRouterEl = document.createElement('ui-router');
      uiRouterEl.uiRouter = router;
      container.append(uiRouterEl);
      uiRouterEl.innerHTML = `<test-core-view>${markup}</test-core-view>`;
      const view = uiRouterEl.querySelector('test-core-view')!;
      await waitForUpdate(view);

      return view;
    };

    const served = parse(SLOT + AFTER);
    await waitForUpdate(served);

    // Released cores and released copies of this package both write this text.
    expect(layout(await mountCore(AFTER))).toContain(END);
    expect(layout(served)).toContain(END);

    const clone = await mountCore(served.innerHTML);
    const [after] = clone.children;
    await routerGo(router, 'home');
    await tick();

    expect(elements(clone)).toEqual(['home']);

    await routerGo(router, 'bare');
    await tick();

    expect([...clone.children]).toEqual([after]);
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
