// The seam `lit-ui-router-ssr` answers a served view's fallback through; its own specs hold the answers.
import { html } from 'lit';
import type { PropertyValues } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parentUiViewContext, requestContext } from '../context.js';
import type { UIRouterLit } from '../core.js';
import { UiView } from '../ui-view.js';
import '../ui-view.register.js';
import {
  createTestRouter,
  routerGo,
  tick,
  waitForUpdate,
} from './test-utils.js';

const servedFallback: unique symbol = Symbol.for(
  'lit-ui-router#served-fallback',
);

const answers = {
  holds: vi.fn<(child: ChildNode) => boolean | undefined>(),
  capture: vi.fn<() => ChildNode[] | undefined>(),
  place: vi.fn<(fragment: DocumentFragment, park: boolean) => boolean>(),
};

/** Captures on its first update, as the served view of `lit-ui-router-ssr` does at its wake. */
class TestSeamView extends UiView {
  readonly [servedFallback] = answers;

  /** How often core had asked for a placement by the end of the capture. */
  placedAtCapture = 0;

  protected override captureContent(): void {}

  protected override willUpdate(changed: PropertyValues<this>): void {
    this.captureContentInPlace();
    this.placedAtCapture = answers.place.mock.calls.length;
    super.willUpdate(changed);
  }
}

customElements.define('test-seam-view', TestSeamView);

describe('the fallback seam of a served view', () => {
  let container: HTMLElement;
  let router: UIRouterLit;

  beforeEach(() => {
    vi.resetAllMocks();
    container = document.createElement('div');
    document.body.append(container);

    router = createTestRouter([
      { name: 'bare', url: '/bare' },
      {
        name: 'home',
        url: '/home',
        component: () => html`<p class="home">Home</p>`,
      },
    ]);
  });

  afterEach(() => container.remove());

  /** Parses `<a>`, a served render, `<b>` into a view, before its first update runs. */
  const parse = () => {
    const uiRouterEl = document.createElement('ui-router');
    uiRouterEl.uiRouter = router;
    container.append(uiRouterEl);
    uiRouterEl.innerHTML =
      '<test-seam-view><a></a><!--lit-part--><!--/lit-part--><b></b></test-seam-view>';
    // SAFETY: the tag is defined as `TestSeamView` above
    const view = uiRouterEl.firstElementChild as TestSeamView;

    return { view, a: view.children[0], b: view.children[1] };
  };

  const parentOf = (node: Element) => requestContext(node, parentUiViewContext);

  it('decides what is fallback before the capture', () => {
    const { view, a, b } = parse();
    answers.holds.mockImplementation((child) => child === b);

    expect(parentOf(a)).toBe(view);
    expect(parentOf(b)).toBeUndefined();
  });

  it('leaves each answer to core when it declines', async () => {
    const { view, a, b } = parse();

    expect(parentOf(a)).toBeUndefined();
    expect(parentOf(b)).toBe(view);

    await waitForUpdate(view);
    await routerGo(router, 'home');
    await tick();

    expect(a.isConnected).toBe(false);
    expect(b.parentNode).toBe(view);

    await routerGo(router, 'bare');
    await tick();

    expect(view.firstChild).toBe(a);
  });

  it('names the set, and moves nothing itself when the view placed it', async () => {
    const { view, a, b } = parse();
    answers.capture.mockReturnValue([b]);
    answers.place.mockReturnValue(true);
    await waitForUpdate(view);

    expect(parentOf(a)).toBe(view);
    expect(parentOf(b)).toBeUndefined();
    expect(answers.place).not.toHaveBeenCalled();

    await routerGo(router, 'home');
    await tick();

    expect(view.querySelector('.home')).not.toBeNull();
    expect(b.parentNode).toBe(view);

    const parked = document.createElement('i');
    answers.place.mock.calls[0][0].append(parked);
    await routerGo(router, 'bare');
    await tick();

    expect(parked.isConnected).toBe(false);
    expect(answers.place.mock.calls.map(([, park]) => park)).toEqual([
      true,
      false,
    ]);
  });

  it('moves the named set itself when the view declines to place it', async () => {
    const { view, a, b } = parse();
    answers.capture.mockReturnValue([b]);
    answers.place.mockReturnValue(false);
    await waitForUpdate(view);
    await routerGo(router, 'home');
    await tick();

    expect(a.parentNode).toBe(view);
    expect(b.parentNode).toBe(answers.place.mock.calls[0][0]);

    await routerGo(router, 'bare');
    await tick();

    expect(view.firstChild).toBe(b);
  });

  it('parks at the capture when a component is already routed', async () => {
    await routerGo(router, 'home');
    const { view, b } = parse();
    answers.capture.mockReturnValue([b]);

    answers.place.mockImplementation((fragment) => {
      // ahead of the render: the routed element is not in the view yet
      expect(view.querySelector('.home')).toBeNull();
      fragment.append(b);

      return true;
    });

    await waitForUpdate(view);

    expect(view.placedAtCapture).toBe(1);
    expect(answers.place).toHaveBeenCalledOnce();
    expect(b.isConnected).toBe(false);
  });

  it('counts an empty set as captured', async () => {
    const { view, a } = parse();
    answers.capture.mockReturnValue([]);
    await waitForUpdate(view);

    expect(parentOf(a)).toBe(view);
    expect(answers.holds).not.toHaveBeenCalled();
    expect(answers.capture).toHaveBeenCalledOnce();
  });
});
