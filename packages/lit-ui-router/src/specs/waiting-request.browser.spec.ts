import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commands } from 'vitest/browser';
import { html, LitElement, render } from 'lit';
import type { TemplateResult } from 'lit';
import { ContextProvider, ContextRoot, createContext } from '@lit/context';

import { requestContext, requestRouter, routerContext } from '../context.js';
import type { UIRouterLit } from '../core.js';
import { uiRouterContextEventName } from '../events.js';
import type { UiRouterContextEvent } from '../events.js';
import type { LitStateDeclaration } from '../interface.js';
import { subscribeRouter } from '../router-subscription.js';
import { srefActiveClass } from '../sref-active.js';
import { srefHref } from '../sref-href.js';
import { SrefStatusController } from '../sref-status-controller.js';
import { TransitionController } from '../transition-controller.js';
import { uiSref } from '../ui-sref.js';
import { uiSrefActive } from '../ui-sref-active.js';
import { UiViewController } from '../ui-view-controller.js';
import '../ui-view.register.js';

import { createTestRouter, routerGo, tick } from './test-utils.js';

declare module 'vitest/browser' {
  interface BrowserCommands {
    requestGC: () => Promise<void>;
  }
}

const states: LitStateDeclaration[] = [
  { name: 'home', url: '/home', component: () => html`<h1>Home</h1>` },
  { name: 'other', url: '/other', component: () => html`<h1>Other</h1>` },
];

/** A Lit host that shows what each of the package's own controllers found. */
class WaitingHost extends LitElement {
  readonly transition = new TransitionController(this);

  readonly status = new SrefStatusController(this, { state: 'home' });

  readonly view = new UiViewController(this);

  override render(): TemplateResult {
    return html`<output
        >${this.transition.current?.name} ${this.status.active}</output
      >${this.view.outlet()}`;
  }
}

customElements.define('waiting-host', WaitingHost);

let router: UIRouterLit;

/** What the `ContextRoot` is attached to. */
let container: HTMLElement;

/** Where the late provider mounts: below the root, above every requester. */
let shell: HTMLElement;

let root: ContextRoot;

const { warn } = console;

/** Collects twice, each in a task of its own: a `WeakRef` holds its target until the job that read it ends. */
const collect = async (): Promise<void> => {
  for (let round = 0; round < 2; round++) {
    await tick();
    await commands.requestGC();
  }
};

/** Whether everything `refs` name is collected, given the rounds an engine may need. */
const collected = async (
  refs: readonly WeakRef<object>[],
): Promise<boolean> => {
  for (let round = 0; round < 5; round++) {
    await collect();

    if (refs.every((ref) => !ref.deref())) return true;
  }

  return false;
};

/** Counts the requesters it would call again. */
class CountingProvider extends ContextProvider<typeof routerContext> {
  get subscriberCount(): number {
    return this.subscriptions.size;
  }
}

/** Mounts a provider as a host element's controller would: it announces itself, and the root replays. */
const provideLate = (): CountingProvider => {
  const provider = new CountingProvider(shell, {
    context: routerContext,
    initialValue: router,
  });

  provider.hostConnected();

  return provider;
};

beforeEach(async () => {
  // each requester asks before any router exists, which the dev build reports with its element: a spy would keep it
  console.warn = () => {};

  router = createTestRouter(states);
  await routerGo(router, 'home');
  container = document.createElement('div');
  shell = document.createElement('div');
  container.append(shell);
  document.body.append(container);
  root = new ContextRoot();
  root.attach(container);
});

afterEach(() => {
  root.detach(container);
  container.remove();
  router.dispose();
  console.warn = warn;
});

describe('a request still waiting after a collection', () => {
  it('is answered by a late provider: requestRouter', async () => {
    const answers: UIRouterLit[] = [];
    // in a call of its own, so nothing here holds the request
    (() => {
      requestRouter(shell.appendChild(document.createElement('div')), {
        subscribe: true,
        callback: (value) => answers.push(value),
      });
    })();

    await collect();
    provideLate();

    expect(answers).toEqual([router]);
  });

  it('is answered for each key its element asked for', async () => {
    const key = createContext<string>({ name: 'app' });
    const answers: (string | UIRouterLit)[] = [];
    (() => {
      const target = shell.appendChild(document.createElement('div'));

      const options = {
        subscribe: true,
        callback: (value: string | UIRouterLit) => answers.push(value),
      };

      requestContext(target, key, options);
      requestRouter(target, options);
    })();

    await collect();
    provideLate();
    await collect();
    new ContextProvider(shell, {
      context: key,
      initialValue: 'late',
    }).hostConnected();

    expect(answers).toEqual([router, 'late']);
  });

  it('survives a provider that mounts beside it', async () => {
    const answers: UIRouterLit[] = [];
    (() => {
      requestRouter(shell.appendChild(document.createElement('div')), {
        subscribe: true,
        callback: (value) => answers.push(value),
      });
    })();

    await collect();
    const beside = container.appendChild(document.createElement('div'));
    new ContextProvider(beside, {
      context: routerContext,
      initialValue: router,
    }).hostConnected();
    expect(answers).toEqual([]);
    await collect();
    provideLate();

    expect(answers).toEqual([router]);
  });

  it('is answered by a late provider: <ui-view>', async () => {
    render(html`<ui-view></ui-view>`, shell);
    await collect();
    provideLate();

    await expect
      .poll(() => shell.querySelector('h1')?.textContent)
      .toBe('Home');
  });

  it("is answered by a late provider: the package's controllers", async () => {
    const host = shell.appendChild(new WaitingHost());
    await host.updateComplete;
    await collect();
    provideLate();

    await expect
      .poll(() => host.shadowRoot!.querySelector('output')!.textContent)
      .toBe('home true');
    expect(host.shadowRoot!.querySelector('h1')!.textContent).toBe('Home');
  });

  it.each([
    ['srefHref', () => html`<a href=${srefHref('home')}>link</a>`],
    ['uiSref', () => html`<a ${uiSref('home')}>link</a>`],
    [
      'srefActiveClass',
      () =>
        html`<a
          class=${srefActiveClass({ state: 'home', activeClasses: ['on'] })}
          >link</a
        >`,
    ],
    [
      'uiSrefActive',
      () =>
        html`<a ${uiSrefActive({ state: 'home', activeClasses: ['on'] })}
          >link</a
        >`,
    ],
  ])('is answered by a late provider: %s', async (_name, link) => {
    render(link(), shell);
    await tick();
    await collect();
    provideLate();
    const anchor = shell.querySelector('a')!;

    await expect
      .poll(
        () =>
          anchor.getAttribute('href') === '#/home' ||
          anchor.classList.contains('on'),
      )
      .toBe(true);
  });
});

describe('a request nobody waits for', () => {
  it('is collected with its removed element', async () => {
    const callback = vi.fn<() => void>();

    const refs = (() => {
      const element = shell.appendChild(document.createElement('div'));

      const own = (): void => {
        callback();
        // as a real requester's callback does, it leads back to its element
        element.title = 'answered';
      };

      requestRouter(element, { subscribe: true, callback: own });
      element.remove();

      return [new WeakRef(element), new WeakRef(own)];
    })();

    expect(await collected(refs)).toBe(true);
    provideLate();
    expect(callback).not.toHaveBeenCalled();
  });

  it('is collected on unsubscribe, while its element stays', async () => {
    const element = shell.appendChild(document.createElement('div'));
    const replaced = vi.fn<() => void>();

    const ref = (() => {
      const own = (): void => replaced();
      subscribeRouter(element, own).unsubscribe!();

      return new WeakRef(own);
    })();

    expect(await collected([ref])).toBe(true);
    provideLate();
    expect(replaced).not.toHaveBeenCalled();
  });

  it('is collected once the house event answered, while its element stays', async () => {
    const element = shell.appendChild(document.createElement('div'));
    // eslint-disable-next-line typescript/no-deprecated -- the house ui-router-context path under test (#874)
    shell.addEventListener(uiRouterContextEventName, (event) => {
      // SAFETY: only `UiRouterContextEvent`s are dispatched under this name
      // eslint-disable-next-line typescript/no-deprecated -- the house ui-router-context path under test (#874)
      (event as UiRouterContextEvent).detail.uiRouter = router;
    });

    const ref = (() => {
      const own = (): void => {};

      expect(subscribeRouter(element, own).router).toBe(router);

      return new WeakRef(own);
    })();

    expect(await collected([ref])).toBe(true);
  });

  it('is collected when it did not subscribe, while its element stays', async () => {
    const element = shell.appendChild(document.createElement('div'));

    const ref = (() => {
      const own = (): void => {};

      requestRouter(element, { callback: own });

      return new WeakRef(own);
    })();

    expect(await collected([ref])).toBe(true);
  });

  it('leaves no entry behind for each time its element reconnected', () => {
    // outside the root, whose own WeakMaps would be seen too
    const element = document.createElement('div');
    // nothing but the map itself shows an entry that holds no callback
    const set = vi.spyOn(WeakMap.prototype, 'set');

    try {
      for (let visit = 0; visit < 5; visit++) {
        subscribeRouter(element, () => {}).unsubscribe!();
      }

      const kept = set.mock.calls.filter(([target]) => target === element);

      expect(kept).toHaveLength(5);
      expect(kept.at(-1)![1]).toHaveLength(1);
    } finally {
      set.mockRestore();
    }
  });

  it('is collected once a provider that answered lets go of it', async () => {
    const element = shell.appendChild(document.createElement('div'));
    let drop: (() => void) | undefined;

    const ref = (() => {
      const own = (_value: UIRouterLit, unsubscribe?: () => void): void => {
        drop = unsubscribe;
      };

      requestRouter(element, { subscribe: true, callback: own });

      return new WeakRef(own);
    })();

    // in a call of its own: a suspended test still holds what its frame last read
    (() => {
      provideLate();
      drop!();
      drop = undefined;
    })();

    expect(await collected([ref])).toBe(true);
  });

  it.each([
    ['<ui-view>', () => document.createElement('ui-view')],
    ["the package's controllers", () => new WaitingHost()],
  ])('frees a removed host: %s', async (_name, make) => {
    const refs = await (async () => {
      const host = shell.appendChild(make());
      await host.updateComplete;
      host.remove();

      return [new WeakRef<object>(host)];
    })();

    expect(await collected(refs)).toBe(true);
    const provider = provideLate();

    expect(provider.subscriberCount).toBe(0);
  });

  it('frees a removed link that lit never disconnected', async () => {
    const refs = await (async () => {
      const page = shell.appendChild(document.createElement('section'));
      render(
        html`<a
          href=${srefHref('home')}
          ${uiSrefActive({ state: 'home', activeClasses: ['on'] })}
          >link</a
        >`,
        page,
      );
      await tick();
      page.remove();

      return [new WeakRef(page)];
    })();

    expect(await collected(refs)).toBe(true);
  });
});
