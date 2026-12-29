import { describe, expect, it, vi } from 'vitest';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { html, nothing, render } from 'lit';
import { cache } from 'lit/directives/cache.js';

import { srefActiveClass } from '../sref-active.js';
import { srefHref } from '../sref-href.js';
import { uiSref } from '../ui-sref.js';
import { uiSrefActive } from '../ui-sref-active.js';
import { subscribeWeakly } from '../weak-subscription.js';
import { createTestRouter, tick } from './test-utils.js';

const macrotask = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve);
  });

/** Collects garbage: `--expose-gc` reaches contexts created after it is set. */
const collect = async (): Promise<void> => {
  setFlagsFromString('--expose-gc');
  // SAFETY: the flag above adds gc() to every new context
  const gc = runInNewContext('gc') as () => void;

  // A WeakRef holds its target until the job that made it ends.
  await macrotask();
  gc();
  // Finalizers run in a task of their own.
  await macrotask();
  await macrotask();
};

/** What outlives a link: the listeners it subscribed to, as core keeps them. */
class Source {
  readonly listeners: ((value: string) => void)[] = [];

  readonly dropped = vi.fn<() => void>();

  /** What an app's own hook on its router reaches. */
  page: Link | undefined;

  /** As core does, returns an unsubscribe that closes over the listener. */
  readonly on = (listener: (value: string) => void): (() => void) => {
    this.listeners.push(listener);

    return () => {
      this.dropped();
      const index = this.listeners.indexOf(listener);

      if (index >= 0) this.listeners.splice(index, 1);
    };
  };

  emit(value: string): void {
    for (const listener of [...this.listeners]) listener(value);
  }
}

/** The shape of a link directive: its callback, its element and its unsubscribe all lead back to it. */
class Link {
  readonly element = document.createElement('a');

  readonly heard: string[] = [];

  unsubscribe: (() => void) | undefined;

  readonly onValue = (value: string): void => {
    this.heard.push(value);
    this.element.title = value;
  };

  constructor(source: Source) {
    this.element.addEventListener('click', () => this.onValue('click'));
    this.unsubscribe = subscribeWeakly(this.onValue, source.on);
  }
}

describe('subscribeWeakly', () => {
  it('keeps calling a callback that is still held, after a collection', async () => {
    const source = new Source();
    const link = new Link(source);

    source.emit('one');
    await collect();
    source.emit('two');

    expect(link.heard).toEqual(['one', 'two']);
    expect(source.dropped).not.toHaveBeenCalled();
  });

  it('unsubscribes once its callback is collected', async () => {
    const source = new Source();
    const kept = new Link(source);
    new Link(source);
    expect(source.listeners).toHaveLength(2);

    await collect();

    expect(source.listeners).toHaveLength(1);
    expect(source.dropped).toHaveBeenCalledTimes(1);
    source.emit('one');
    expect(kept.heard).toEqual(['one']);
  });

  it('stops at once when it is unsubscribed, and does not unsubscribe again at the collection', async () => {
    const source = new Source();

    const ref = (() => {
      const link = new Link(source);
      link.unsubscribe!();
      source.emit('one');
      expect(link.heard).toEqual([]);

      return new WeakRef(link);
    })();

    expect(source.dropped).toHaveBeenCalledTimes(1);

    await collect();

    expect(ref.deref()).toBeUndefined();
    expect(source.dropped).toHaveBeenCalledTimes(1);
  });

  // The cycle @lit-labs/signals shipped: a registry whose held value led back to its target, so nothing was ever collected.
  it('has no retention cycle: neither the stub, the unsubscribe nor the registry holds the link or its element', async () => {
    const source = new Source();
    const refs: Record<string, WeakRef<object>> = {};
    const unsubscribes: (() => void)[] = [];

    (() => {
      const link = new Link(source);
      refs.link = new WeakRef(link);
      refs.callback = new WeakRef(link.onValue);
      refs.element = new WeakRef(link.element);
      unsubscribes.push(link.unsubscribe!);
    })();

    // held here as a router that never deregisters would, so the registry's drop can't hide a strong stub
    const stubs = [...source.listeners];
    await collect();

    expect(
      Object.keys(refs).filter((name) => refs[name].deref() !== undefined),
    ).toEqual([]);
    expect(stubs).toHaveLength(1);
    expect(unsubscribes).toHaveLength(1);
  });

  // The registry lives as long as the module: holding the unsubscribe held the router, and through its hook the page.
  it('has no retention cycle through its source: a source that leads back to the link is collected with it', async () => {
    const open = (): WeakRef<Source> => {
      const source = new Source();
      source.page = new Link(source);

      return new WeakRef(source);
    };

    const sources = Array.from({ length: 10 }, open);

    await collect();

    expect(sources.filter((ref) => ref.deref())).toEqual([]);
  });

  // The first call makes the registry: a cleanup function made there too kept that call's scope, and so its router.
  it('does not keep the source of the first subscription the module makes', async () => {
    vi.resetModules();
    const register = vi.spyOn(FinalizationRegistry.prototype, 'register');
    const fresh = await import('../weak-subscription.js');

    const sources = Array.from({ length: 3 }, () => {
      const source = new Source();
      fresh.subscribeWeakly(() => source.dropped(), source.on);

      return new WeakRef(source);
    });

    const registries = new Set(register.mock.contexts);
    register.mockRestore();
    expect(registries.size).toBe(1);
    registries.clear();
    await collect();

    expect(sources.map((ref) => ref.deref())).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('loads where FinalizationRegistry is missing, as on some server runtimes', async () => {
    vi.stubGlobal('FinalizationRegistry', undefined);
    vi.resetModules();

    try {
      await expect(import('../weak-subscription.js')).resolves.toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe.each([
  ["the app's router", false],
  ["<ui-router>'s own router", true],
])(
  'the registry entries of a link that cache() puts away and brings back, on %s',
  (_provider, own) => {
    it.each([
      ['srefHref', html`<a href=${srefHref('b')}>b</a>`],
      ['uiSref', html`<a ${uiSref('b')}>b</a>`],
      [
        'srefActiveClass',
        html`<a class=${srefActiveClass({ state: 'b' })}>b</a>`,
      ],
      ['uiSrefActive', html`<a ${uiSrefActive({ state: 'b' })}>b</a>`],
    ])('do not add up for %s', async (_name, link) => {
      const register = vi.spyOn(FinalizationRegistry.prototype, 'register');
      const unregister = vi.spyOn(FinalizationRegistry.prototype, 'unregister');

      const entries = (): number =>
        register.mock.calls.length -
        unregister.mock.results.filter(({ value }) => value === true).length;

      const router = createTestRouter([{ name: 'b', url: '/b' }]);
      const root = document.body.appendChild(document.createElement('div'));

      const show = async (shown: boolean): Promise<void> => {
        render(
          html`<ui-router .uiRouter=${own ? undefined : router}
            >${cache(shown ? link : html`${nothing}`)}</ui-router
          >`,
          root,
        );
        await tick();
        await tick();
      };

      try {
        await show(true);
        const first = entries();
        expect(first).toBeGreaterThan(0);

        for (let round = 0; round < 10; round++) {
          await show(false);
          expect(entries()).toBe(0);
          await show(true);
        }

        expect(entries()).toBe(first);
      } finally {
        vi.restoreAllMocks();
        root.remove();
        router.dispose();
      }
    });
  },
);
