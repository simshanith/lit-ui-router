import { getByText } from '@testing-library/dom';
import { html, LitElement, nothing, render } from 'lit';
import type { TemplateResult } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from 'vitest';
import { requestContext } from 'lit-ui-router/context';
import {
  srefActiveClass,
  srefAriaCurrent,
  UIRouterLit,
  uiSref,
  uiSrefActive,
  UiView,
} from 'lit-ui-router/pure';
import type { LitStateDeclaration } from 'lit-ui-router/pure';
import { installServerLocation } from 'ui-router-server/location';
import { settle } from 'ui-router-server/ssr';
import { adoptUiViewContext } from '../adopt-context.js';
import '../register.js';
import './tags.js';

import { RejectType } from '@uirouter/core';
import {
  bootstrap,
  hydrateRoot,
  LightDomHydrating,
  lightSlot,
  readHydrationSignature,
  uiViewAdoptEventName,
  uiViewSlot,
} from '../client.js';
import { LightElementRenderer } from '../light-element-renderer.js';
import type {
  AdoptOutcome,
  BootstrapResult,
  BootstrapSignature,
  HydrateRootOptions,
  UiViewAdoptEvent,
} from '../client.js';
import { signatureBlock } from '../render.js';
import { isSlotless } from '../served-slot.js';
import { signatureAttribute, signatureSelector } from '../signature.js';
import { countRetained } from '../testing.js';
import { UiViewRenderer } from '../ui-view-renderer.js';
import {
  DetailView,
  fallbackRootTemplate,
  makeRouter,
  plainRootTemplate,
  rootTemplate,
  slottedFallbackRootTemplate,
  tailRootTemplate,
  uiView,
} from './fixture.js';
import type { Page } from './round-trip.js';
import {
  boot,
  bootAt,
  comments,
  draw,
  dropViewNodeMarkers,
  hydrateInto,
  serve,
  drain,
  stripComments,
  withoutSignature,
} from './round-trip.js';

/** A `<ui-view>`, as the assertions read it. */
type View = UiView & { deferHydration: boolean };

const views = (container: HTMLElement): View[] => [
  ...container.querySelectorAll<View>('ui-view'),
];

/** One macrotask, which the directives' deferred seek runs in. */
const nextTask = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve);
  });

/** Holds `found` to the very nodes of `served`: `toEqual` takes an equal copy for the same node. */
const expectSameNodes = (
  found: readonly Element[],
  served: readonly Element[],
): void => {
  expect(found).toHaveLength(served.length);

  for (const [index, node] of served.entries()) expect(found[index]).toBe(node);
};

/** The text of every match, so a duplicate shows. */
const texts = (container: HTMLElement, selector: string): (string | null)[] =>
  [...container.querySelectorAll(selector)].map((match) => match.textContent);

/** `hydrateRoot`'s release, for a container it adopts. */
const hydrated = (
  container: HTMLElement,
  value: TemplateResult,
  options?: HydrateRootOptions,
): (() => void) => {
  const release = hydrateRoot(container, value, options);

  if (!release) throw new Error('hydrateRoot left the container cold');

  return release;
};

/** The document a build would have emitted for `path`. */
const drawShell = (path: string): Promise<string> =>
  draw(rootTemplate, [UiViewRenderer], path);

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('the round trip', () => {
  it('adopts the server nodes rather than replacing them', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container, stamp } = serve(await drawShell('/shell/detail'));

    await boot(container, rootTemplate, '/shell/detail');

    // the one addition is <ui-router>'s shadow <slot>, which the server never draws
    expect(countRetained(stamp)).toMatchObject({ removed: 0, added: 1 });
    // no fallback anywhere: every part the server wrote matched the client value
    expect(warn).not.toHaveBeenCalled();
  });

  it('leaves no element deferred, and both views live', async () => {
    const { container } = serve(await drawShell('/shell/detail'));

    await boot(container, rootTemplate, '/shell/detail');

    expect(container.querySelectorAll('[defer-hydration]')).toHaveLength(0);

    for (const view of views(container)) {
      expect(view.deferHydration).toBe(false);
    }

    expect(container.querySelector('h1')?.textContent).toContain('shell hello');
    expect(container.querySelector('.detail')?.textContent).toBe('leaf');
  });

  it('leaves no prefixed marker behind', async () => {
    const { container } = serve(await drawShell('/shell/detail'));

    await boot(container, rootTemplate, '/shell/detail');

    expect(
      comments(container).filter((data) => data.startsWith('served:')),
    ).toEqual([]);
  });

  it('wakes the nested view from the parent’s own hydrate', async () => {
    const { container } = serve(await drawShell('/shell/detail'));
    // Nothing here removes an attribute: the walk the root hydrate starts does.
    const nested = [...container.querySelectorAll('ui-view')].at(-1)!;
    expect(nested.hasAttribute('defer-hydration')).toBe(true);

    await boot(container, rootTemplate, '/shell/detail');

    expect(nested.hasAttribute('defer-hydration')).toBe(false);
    expect(nested.querySelector('.detail')?.textContent).toBe('leaf');
  });

  it('wakes every view from its own slot part, with no node marker to help', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container, stamp } = serve(await drawShell('/shell/detail'));
    // `@lit-labs/ssr` emits these only under a host-stack entry it leaks for light-DOM renderers, so nothing here may depend on them.
    expect(dropViewNodeMarkers(container)).toBe(2);

    await boot(container, rootTemplate, '/shell/detail');

    const woken = views(container);
    expect(woken).toHaveLength(2);

    for (const view of woken) {
      expect(view.deferHydration).toBe(false);
      expect(view.hasUpdated).toBe(true);
    }

    expect(countRetained(stamp)).toMatchObject({ removed: 0 });
    expect(warn).not.toHaveBeenCalled();
    expect(
      comments(container).filter((data) => data.startsWith('served:')),
    ).toEqual([]);
  });

  it('keeps the routed view live across a later transition', async () => {
    const { container } = serve(await drawShell('/shell/detail'));

    const router = await boot(container, rootTemplate, '/shell/detail');
    await router.stateService.go('shell');

    expect(container.querySelector('.detail')).toBeNull();
    expect(container.querySelector('h1')?.textContent).toContain('shell hello');
  });

  it('reports nothing to adopt when the container holds a cold render', () => {
    const container = document.createElement('div');
    document.body.append(container);

    expect(hydrateRoot(container, rootTemplate(makeRouter()))).toBe(false);
  });
});

describe('bootstrap', () => {
  it('adopts a document drawn for the state it boots into', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container, stamp } = serve(await drawShell('/shell/detail'));

    const result = await bootAt(container, rootTemplate, '/shell/detail');

    expect(result).toEqual({
      outcome: 'adopted',
      signature: 'matched',
      views: new Map([
        ['$default', { outcome: 'adopted', view: views(container)[0] }],
        [
          '$default.$default',
          { outcome: 'adopted', view: views(container)[1] },
        ],
      ]),
      router: result.router,
    });
    expect(countRetained(stamp)).toMatchObject({ removed: 0 });
    expect(container.querySelectorAll('[defer-hydration]')).toHaveLength(0);
    expect(container.querySelector('.detail')?.textContent).toBe('leaf');
    expect(warn).not.toHaveBeenCalled();
  });

  it('names a named view alike on both sides', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawShell('/split/both'));

    const result = await bootAt(container, rootTemplate, '/split/both');

    const drawn = readHydrationSignature(container)?.views;
    expect(drawn).toEqual(['$default', '$default.$default', '$default.aside']);
    expect([...result.views.keys()]).toEqual(drawn);
    expect([...result.views.values()].map(({ outcome }) => outcome)).toEqual([
      'adopted',
      'adopted',
      'adopted',
    ]);
    expect(container.querySelector('.other')?.textContent).toBe('other');
    expect(warn).not.toHaveBeenCalled();
  });

  it('resolves once the nested view is live, and releases the adopter', async () => {
    const { container } = serve(await drawShell('/shell/detail'));

    await bootAt(container, rootTemplate, '/shell/detail');

    for (const view of views(container)) {
      expect(view.hasUpdated).toBe(true);
      expect(view.isUpdatePending).toBe(false);
    }

    expect(requestContext(container, adoptUiViewContext)).toBeUndefined();
  });

  it('renders cold into a container with nothing to adopt', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const container = document.createElement('div');
    document.body.append(container);

    const { outcome, signature } = await bootAt(
      container,
      rootTemplate,
      '/shell/detail',
    );

    expect({ outcome, signature }).toEqual({
      outcome: 'cold',
      signature: 'absent',
    });
    expect(container.querySelector('h1')?.textContent).toContain('shell hello');
    expect(container.querySelector('.detail')?.textContent).toBe('leaf');
    expect(warn).not.toHaveBeenCalled();
  });

  it('marks the first page’s links over a cold render whose resolve takes a task', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const detail = { state: 'shell.detail', activeClasses: ['active'] };

    const { outcome } = await bootAt(
      container,
      (router) =>
        html`<ui-router .uiRouter=${router}
          ><a
            class=${srefActiveClass(detail)}
            aria-current=${srefAriaCurrent({ state: 'shell.detail' })}
            >Attributes</a
          ><a ${uiSrefActive(detail)}>Element</a>${uiView()}</ui-router
        >`,
      '/shell/detail',
      undefined,
      makeRouter(async () => {
        await nextTask();

        return 'leaf';
      }),
    );

    await drain(container);

    expect(outcome).toBe('cold');

    for (const text of ['Attributes', 'Element']) {
      const link = getByText(container, text);
      expect(link.classList.contains('active')).toBe(true);
    }

    expect(
      getByText(container, 'Attributes').getAttribute('aria-current'),
    ).toBe('page');
  });

  it('renders the page once over a document with no signature', async () => {
    const { container, stamp } = serve(
      withoutSignature(await drawShell('/shell/detail')),
    );

    const { outcome, signature } = await bootAt(
      container,
      rootTemplate,
      '/shell/detail',
    );

    expect({ outcome, signature }).toEqual({
      outcome: 'cold',
      signature: 'absent',
    });
    expect(countRetained(stamp)).toMatchObject({ retained: 0 });
    expect(container.querySelectorAll('.detail')).toHaveLength(1);
  });

  it('renders cold over a page written from a string', async () => {
    const { container, stamp } = serve(
      '<h1>drawn by hand</h1><p class="detail">leaf</p>',
    );

    const { outcome, signature } = await bootAt(
      container,
      rootTemplate,
      '/shell/detail',
    );

    expect({ outcome, signature }).toEqual({
      outcome: 'cold',
      signature: 'absent',
    });
    expect(countRetained(stamp)).toMatchObject({ retained: 0 });
    expect(texts(container, '.detail')).toEqual(['leaf']);
    expect(container.querySelector('h1')?.textContent).toContain('shell hello');
  });

  it('types the signature as exactly the three comparisons', () => {
    type Compared = 'matched' | 'elsewhere' | 'absent';

    expectTypeOf<BootstrapResult['signature']>().toEqualTypeOf<Compared>();
    expectTypeOf<BootstrapSignature>().toEqualTypeOf<Compared>();
  });

  it('still compares a signature from another release line, over the cold render', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const version = import.meta.env.PACKAGE_VERSION;

    const markup = (await drawShell('/shell/detail')).replace(
      `"version":"${version}"`,
      '"version":"99.0.0"',
    );

    const { container, stamp } = serve(markup);

    const matched = await bootAt(container, rootTemplate, '/shell/detail');

    expect(matched).toMatchObject({ outcome: 'cold', signature: 'matched' });
    expect(countRetained(stamp)).toMatchObject({ retained: 0 });

    const elsewhere = await bootAt(
      serve(markup).container,
      rootTemplate,
      '/shell',
    );

    expect(elsewhere).toMatchObject({
      outcome: 'cold',
      signature: 'elsewhere',
    });
  });

  it('seeds the boot transition with the payload it is handed', async () => {
    const detail = vi.fn(() => 'leaf');
    const { container, stamp } = serve(await drawShell('/shell/detail'));

    const { outcome } = await bootAt(
      container,
      rootTemplate,
      '/shell/detail',
      {
        payload: {
          state: 'shell.detail',
          params: {},
          resolves: { 'shell.detail': { detail: 'leaf' } },
        },
      },
      makeRouter(detail),
    );

    expect(outcome).toBe('adopted');
    expect(detail).not.toHaveBeenCalled();
    expect(countRetained(stamp)).toMatchObject({ removed: 0 });
  });

  describe('over a form the visitor typed into before boot', () => {
    /** Types into a served input the way a visitor does: its value changes, its attribute doesn't. */
    const typeInto = (container: HTMLElement, selector: string): void => {
      const input = container.querySelector<HTMLInputElement>(selector)!;
      input.value = 'typed';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    it('keeps the text in an input whose value is bound as an attribute', async () => {
      const { container } = serve(await drawShell('/shell/form'));
      const input = container.querySelector('.by-attribute');
      typeInto(container, '.by-attribute');

      const { signature } = await bootAt(
        container,
        rootTemplate,
        '/shell/form',
      );

      expect(signature).toBe('matched');
      expect(container.querySelector('.by-attribute')).toBe(input);
      expect(
        container.querySelector<HTMLInputElement>('.by-attribute')?.value,
      ).toBe('typed');
    });

    // Hydrate commits property parts, so a `.value` binding overwrites what the visitor typed: bind `value=` instead.
    it('overwrites the text in an input whose value is bound as a property', async () => {
      const { container } = serve(await drawShell('/shell/form'));
      typeInto(container, '.by-property');

      await bootAt(container, rootTemplate, '/shell/form');

      expect(
        container.querySelector<HTMLInputElement>('.by-property')?.value,
      ).toBe('drawn');
    });
  });

  describe('comparing the url parameters the document was drawn with', () => {
    it('leaves a config parameter out, so a document drawn for the url adopts', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      // `shell.item` declares a `mode` config parameter the signature never carries.
      const { container, stamp } = serve(await drawShell('/shell/item/7'));
      expect(readHydrationSignature(container)?.params).toEqual({ id: '7' });

      const { outcome, signature, router } = await bootAt(
        container,
        rootTemplate,
        '/shell/item/7',
      );

      expect(router.globals.params.mode).toBe('list');
      expect({ outcome, signature }).toEqual({
        outcome: 'adopted',
        signature: 'matched',
      });
      expect(countRetained(stamp)).toMatchObject({ removed: 0 });
      expect(warn).not.toHaveBeenCalled();
    });

    it('shows the booted path parameter, not the drawn one, in a view it adopts', async () => {
      const { container } = serve(await drawShell('/shell/item/7'));

      await bootAt(container, rootTemplate, '/shell/item/8');

      expect(container.querySelector('.item')?.textContent).toBe('8');
    });

    it('shows the booted query, not the drawn one, in a view it adopts', async () => {
      // A CDN-cached search page is drawn once, without a query, and served for every query.
      const { container } = serve(await drawShell('/shell/search'));

      const { signature } = await bootAt(
        container,
        rootTemplate,
        '/shell/search?q=foo',
      );

      expect(signature).toBe('elsewhere');
      expect(container.querySelector('.search')?.textContent).toBe('foo');
    });

    it.each([
      ['path parameter', '/shell/item/7', '/shell/item/8', '.item', '8'],
      ['query', '/shell/search', '/shell/search?q=foo', '.search', 'foo'],
    ])(
      'renders the view cold over another %s, keeping its ancestors',
      async (_, drawnAt, bootedAt, selector, shown) => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        // A CDN-cached search page is drawn once, without a query, and served for every query.
        const { container } = serve(await drawShell(drawnAt));
        const shell = container.querySelector('h1');
        const leaf = container.querySelector(selector);
        const onAdopt = vi.fn();

        const { outcome, signature } = await bootAt(
          container,
          rootTemplate,
          bootedAt,
          { onAdopt },
        );

        expect({ outcome, signature }).toEqual({
          outcome: 'adopted',
          signature: 'elsewhere',
        });
        expect(container.querySelector(selector)?.textContent).toBe(shown);
        expect(container.querySelector(selector)).not.toBe(leaf);
        expect(container.querySelector('h1')).toBe(shell);
        expect(
          onAdopt.mock.calls.map(([, out, error]) => [out, error]),
        ).toEqual([
          ['adopted', undefined],
          [
            'fell-back',
            'the view was drawn for another state or other url parameters',
          ],
        ]);
        // One state drawn for every value of its url parameters is a shared shell's normal case.
        expect(warn).not.toHaveBeenCalled();
      },
    );

    it('tells a boot into other url parameter values from the drawn ones', async () => {
      const { container } = serve(await drawShell('/shell/item/7'));

      const { outcome, signature } = await bootAt(
        container,
        rootTemplate,
        '/shell/item/8',
      );

      expect({ outcome, signature }).toEqual({
        outcome: 'adopted',
        signature: 'elsewhere',
      });
    });
  });

  describe('over a document drawn for another state', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('says nothing of the boot in production, where the warning is folded away', async () => {
      vi.stubEnv('DEV', false);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = serve(await drawShell('/shell/detail'));
      const onAdopt = vi.fn();

      const { signature } = await bootAt(container, rootTemplate, '/shell', {
        onAdopt,
      });

      expect(signature).toBe('elsewhere');
      expect(onAdopt.mock.calls.map(([, outcome]) => outcome)).toContain(
        'fell-back',
      );
      expect(warn).not.toHaveBeenCalled();
    });

    it('warns once for the boot, renders that view cold, and keeps its ancestors', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      // Drawn with the nested view routed; the client boots into the parent state.
      const { container, stamp } = serve(await drawShell('/shell/detail'));
      const shell = container.querySelector('h1');

      const { outcome, signature } = await bootAt(
        container,
        rootTemplate,
        '/shell',
      );

      expect({ outcome, signature }).toEqual({
        outcome: 'adopted',
        signature: 'elsewhere',
      });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]).toEqual([
        expect.stringContaining('drawn for another state'),
        'shell.detail',
        'shell',
        1,
      ]);
      // the view the document was not drawn for dropped the server's nodes
      expect(container.querySelector('.detail')).toBeNull();
      // the shell's own nodes were hydrated, not thrown away with the mismatch
      expect(container.querySelector('h1')).toBe(shell);
      expect(
        stamp.elements.filter((element) => container.contains(element)),
      ).toContain(shell);
    });

    it('says nothing when the document drew that view empty', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      // The empty pair carries no render to adopt, so the view renders cold in silence.
      const { container } = serve(await drawShell('/shell'));

      const { signature } = await bootAt(
        container,
        rootTemplate,
        '/shell/detail',
      );

      expect(signature).toBe('elsewhere');
      expect(warn).not.toHaveBeenCalled();
      expect(container.querySelector('.detail')?.textContent).toBe('leaf');
    });

    it('renders once over a served view that opens on a nested part', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = serve(await drawShell('/shell/lead'));
      expect(container.querySelectorAll('#plate')).toHaveLength(1);

      await bootAt(container, rootTemplate, '/shell/detail');

      expect(warn).toHaveBeenCalledTimes(1);
      // Every served sibling after the nested pair went with it, not only that pair.
      expect(container.querySelector('#plate')).toBeNull();
      expect(container.querySelectorAll('.detail')).toHaveLength(1);
      expect(container.querySelector('.detail')?.textContent).toBe('leaf');
    });

    it('still reports each view’s own outcome', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = serve(await drawShell('/shell/detail'));
      const onAdopt = vi.fn();

      await bootAt(container, rootTemplate, '/shell/other', { onAdopt });

      expect(onAdopt.mock.calls.map(([, outcome]) => outcome)).toEqual([
        'adopted',
        'fell-back',
      ]);
      expect(container.querySelector('.other')?.textContent).toBe('other');
    });
  });

  it('decides a boot that redirects once, against the state it lands on', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawShell('/shell/detail'));
    const shell = container.querySelector('h1');
    const router = makeRouter();
    router.transitionService.onBefore({ to: 'shell.detail' }, (transition) =>
      transition.router.stateService.target('shell.other'),
    );

    const result = await bootAt(
      container,
      rootTemplate,
      '/shell/detail',
      {},
      router,
    );

    expect(router.globals.current.name).toBe('shell.other');
    expect(result).toMatchObject({
      outcome: 'adopted',
      signature: 'elsewhere',
    });
    expect(result).not.toHaveProperty('error');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0].slice(1)).toEqual([
      'shell.detail',
      'shell.other',
      1,
    ]);
    expect(container.querySelector('h1')).toBe(shell);
    expect(container.querySelector('.detail')).toBeNull();
    expect(container.querySelector('.other')?.textContent).toBe('other');
  });

  it('renders cold, and resolves with the rejection, when the boot transition fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container, stamp } = serve(await drawShell('/shell/detail'));
    const router = makeRouter();
    router.transitionService.onBefore({ to: 'shell.detail' }, () => false);

    const result = await bootAt(
      container,
      rootTemplate,
      '/shell/detail',
      {},
      router,
    );

    expect(result).toMatchObject({ outcome: 'cold', signature: 'elsewhere' });
    expect(result.error).toMatchObject({ type: RejectType.ABORTED });
    expect(countRetained(stamp)).toMatchObject({ retained: 0 });
    expect(container.querySelector('ui-router')).not.toBeNull();
    expect(container.querySelector('.detail')).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it('renders cold when the url starts no transition', async () => {
    const { container, stamp } = serve(await drawShell('/shell/detail'));

    const result = await bootAt(container, rootTemplate, '/nowhere');

    expect(result).toMatchObject({ outcome: 'cold', signature: 'elsewhere' });
    expect(result).not.toHaveProperty('error');
    expect(countRetained(stamp)).toMatchObject({ retained: 0 });
  });

  it('renders cold, and resolves with what the root walk threw, over a template the document was not drawn from', async () => {
    const { container } = serve(await drawShell('/shell/detail'));

    const result = await bootAt(
      container,
      (router) => tailRootTemplate(router, 'first'),
      '/shell/detail',
    );

    expect(result).toMatchObject({ outcome: 'cold', signature: 'matched' });
    expect(result.error).toBeInstanceOf(Error);
    expect(container.querySelectorAll('ui-router')).toHaveLength(1);
    expect(container.querySelector('.tail')?.textContent).toBe('first');
    expect(container.querySelectorAll('.detail')).toHaveLength(1);
  });

  it('throws what router.start() throws on a router already started', async () => {
    const container = document.createElement('div');
    const router = makeRouter();
    router.start();

    await expect(
      bootstrap(router, container, rootTemplate(router)),
    ).rejects.toThrow('start() called multiple times');
  });

  describe('over a document whose served view was emptied before boot', () => {
    const noneAdopted = (warn: { mock: { calls: unknown[][] } }): unknown[][] =>
      warn.mock.calls.filter(([message]) =>
        String(message).includes('none of the views it was drawn with'),
      );

    /** The drawn document, with everything between the outer view's served pair dropped, as a re-render that wrote an empty view leaves it. */
    const emptied = async (): Promise<HTMLElement> => {
      const { container } = serve(await drawShell('/shell/detail'));
      const [outer] = views(container);

      const pair = [...outer.childNodes].filter(
        (node) => node.nodeType === Node.COMMENT_NODE,
      );

      outer.replaceChildren(pair[0], pair.at(-1)!);

      return container;
    };

    it('says in the result that no drawn view adopted', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const container = await emptied();

      const result = await bootAt(container, rootTemplate, '/shell/detail');

      const [outer] = views(container);
      expect(result.outcome).toBe('adopted');
      expect(Object.fromEntries(result.views)).toEqual({
        $default: { outcome: 'none', view: outer },
        '$default.$default': { outcome: 'pending' },
      });
      expect(container.querySelector('.detail')?.textContent).toBe('leaf');
    });

    it('warns once in development', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      await bootAt(await emptied(), rootTemplate, '/shell/detail');

      expect(noneAdopted(warn)).toHaveLength(1);
    });

    it('says nothing in production, where the warning is folded away', async () => {
      vi.stubEnv('DEV', false);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        await bootAt(await emptied(), rootTemplate, '/shell/detail');
      } finally {
        vi.unstubAllEnvs();
      }

      expect(warn).not.toHaveBeenCalled();
    });
  });

  it('stays silent over a document drawn for a state that fills no view', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawShell('/bare'));

    const result = await bootAt(container, rootTemplate, '/bare');

    expect(readHydrationSignature(container)?.views).toEqual([]);
    expect(Object.fromEntries(result.views)).toEqual({
      $default: { outcome: 'none', view: views(container)[0] },
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('tracks the views that report, over a signature drawn before views were signed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { container } = serve(
      (await drawShell('/shell/detail')).replace(/,"views":\[[^\]]*\]/, ''),
    );

    const result = await bootAt(container, rootTemplate, '/shell/detail');

    expect(readHydrationSignature(container)).not.toHaveProperty('views');
    const [outer, nested] = views(container);
    expect(Object.fromEntries(result.views)).toEqual({
      $default: { outcome: 'adopted', view: outer },
      '$default.$default': { outcome: 'adopted', view: nested },
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps the first report under a name two views share, and hands both to onAdopt', async () => {
    const twinTemplate: Page = (router) =>
      html`<ui-router .uiRouter=${router}>${uiView()}${uiView()}</ui-router>`;

    const { container } = serve(
      await draw(twinTemplate, [UiViewRenderer], '/shell/detail'),
    );

    const received: [Element, AdoptOutcome][] = [];

    const result = await bootAt(container, twinTemplate, '/shell/detail', {
      onAdopt: (view, outcome) => received.push([view, outcome]),
    });

    const [first, firstNested, second, secondNested] = views(container);
    expect(received).toEqual([
      [first, 'adopted'],
      [second, 'adopted'],
      [firstNested, 'adopted'],
      [secondNested, 'adopted'],
    ]);
    expect(Object.fromEntries(result.views)).toEqual({
      $default: { outcome: 'adopted', view: first },
      '$default.$default': { outcome: 'adopted', view: firstNested },
    });
  });

  it('keeps the asleep warning quiet through a boot transition slower than a task', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawShell('/shell/detail'));

    const slow = makeRouter(
      () =>
        new Promise<string>((resolve) => {
          setTimeout(() => resolve('leaf'), 20);
        }),
    );

    const result = await bootAt(
      container,
      rootTemplate,
      '/shell/detail',
      {},
      slow,
    );

    expect(result.outcome).toBe('adopted');
    expect(container.querySelector('.detail')?.textContent).toBe('leaf');
    expect(warn).not.toHaveBeenCalled();
  });
});

/**
 * The markers `UiViewRenderer` writes around and inside one view, as strings:
 * the outer pair plain, everything the view owns carrying one `served:` layer,
 * and a nested view's own interior carrying two layers until the parent peels one.
 */
const SERVED_SHELL = [
  '<!--lit-part SHELL-->',
  '<h1>shell <!--served:lit-part-->hello<!--served:/lit-part--></h1>',
  '<ui-view defer-hydration>',
  '<!--served:lit-part DETAIL-->',
  '<!--served:served:lit-part-->',
  '<p class="detail">leaf</p>',
  '<!--served:served:/lit-part-->',
  '<!--served:/lit-part-->',
  '</ui-view>',
  '<!--/lit-part-->',
].join('');

/** Whether core reported dropping a woken view's held nodes for want of an adopter. */
const dropped = (warn: { mock: { calls: unknown[][] } }): boolean =>
  warn.mock.calls.some(([message]) =>
    String(message).includes('adoptUiViewContext'),
  );

/** A served `<ui-view>`, asleep, holding exactly what the server wrote into it. */
const servedView = (
  markup: string,
  parent: ParentNode = document.body,
): UiView => {
  const view = document.createElement('ui-view');
  view.setAttribute('defer-hydration', '');
  view.innerHTML = markup;
  parent.append(view);

  return view;
};

/** Requests the adopter and calls it, as a waking view does; false when nobody answered. */
const wake = (view: UiView): boolean => {
  const adopt = requestContext(view, adoptUiViewContext);
  adopt?.(view);

  return adopt !== undefined;
};

describe('the adopter hydrateRoot provides', () => {
  let container: HTMLElement;
  let release: () => void;

  beforeEach(async () => {
    ({ container } = serve(await drawShell('/shell/detail')));
    ({ release } = await hydrateInto(container, rootTemplate, '/shell/detail'));
    await drain(container);
  });

  afterEach(() => {
    release();
  });

  it('reveals the view’s own markers and leaves a nested view closed', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const view = servedView(SERVED_SHELL, container);
    let revealed: string[] = [];
    // The reveal has to be done by the time core's `render()` is read, because that value is what hydrates against these markers.
    view.render = () => {
      revealed = comments(view);

      return nothing;
    };

    expect(wake(view)).toBe(true);

    expect(revealed).toEqual([
      'lit-part SHELL',
      'lit-part',
      '/lit-part',
      'lit-part DETAIL',
      'served:lit-part',
      'served:/lit-part',
      '/lit-part',
      '/lit-part',
    ]);
  });

  it('keeps the pair the server wrote for an address no state routed', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const view = servedView('<!--lit-part--><!--/lit-part-->', container);

    expect(wake(view)).toBe(true);

    // The pair is the enclosing template's own part marker; the element renders after it.
    expect(comments(view)).toEqual(['lit-part', '/lit-part']);
    expect(warn).not.toHaveBeenCalled();
  });

  describe('on a mismatch', () => {
    // The pair's interior as the renderer writes it: the view's template pair plain, everything inside prefixed.
    const interiors = {
      'opens on a nested part':
        '<!--served:lit-part--><div class="util" id="util">util</div><!--served:/lit-part-->' +
        '<p class="plate" id="plate">plate</p><p class="caption">caption</p>',
      'holds a nested part in the middle':
        '<p class="lead">lead</p><!--served:lit-part--><span>mid</span><!--served:/lit-part-->' +
        '<p class="plate" id="plate">plate</p>',
      'holds a node marker beside a nested part':
        '<!--served:lit-part-->lead<!--served:/lit-part--><!--served:lit-node 0-->' +
        '<p class="plate" id="plate">plate</p>',
      'holds no nested part': '<p class="plate" id="plate">plate</p>',
    };

    for (const [contents, interior] of Object.entries(interiors)) {
      it(`clears everything up to the matching close when the view ${contents}`, () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const view = servedView(
          `<!--lit-part VIEW-->${interior}<!--/lit-part--><p class="after">after</p>`,
          container,
        );

        const [open, close] = [
          view.firstChild,
          view.lastChild!.previousSibling,
        ];

        view.render = () => {
          throw new Error('drawn for another state');
        };

        expect(wake(view)).toBe(true);

        expect(warn).toHaveBeenCalledTimes(1);
        // The pair itself stays, and so does what the enclosing template wrote after it.
        expect([...view.childNodes]).toEqual([
          open,
          close,
          view.querySelector('.after'),
        ]);
        expect(comments(view)).toEqual(['lit-part VIEW', '/lit-part']);
      });
    }
  });

  it('leaves a view the document served no markers for to its own fallback', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const view = servedView('<p class="cold">cold</p>', container);
    const rendered = vi.fn();
    view.render = rendered;

    expect(wake(view)).toBe(true);

    // Nothing here is a render's: the view takes it as its fallback set.
    expect(rendered).not.toHaveBeenCalled();
    expect(view.querySelector('.cold')).not.toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it('drops the served nodes of a view whose pair the document lost', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Prefixed markers under no plain pair: a render's nodes with nothing left to hydrate against.
    const view = servedView(
      '<!--served:lit-part--><p class="detail">leaf</p><!--served:/lit-part-->',
      container,
    );

    expect(wake(view)).toBe(true);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warnedText(warn)).toContain('the served part pair is gone');
    expect(view.childNodes).toHaveLength(0);
  });

  it.each([
    {
      where: 'below an element',
      fill: (inner: Element, markers: string) => {
        inner.innerHTML = markers;
      },
    },
    {
      where: 'in a shadow root',
      fill: (inner: Element, markers: string) => {
        inner.attachShadow({ mode: 'open' }).innerHTML = markers;
      },
    },
  ])(
    'drops the served nodes of a view whose only markers left are $where',
    ({ fill }) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const view = servedView(
        '<p class="hold">hold</p><section class="served"></section>',
        container,
      );

      const hold = view.querySelector('.hold')!;
      // a shadow root holding no marker is authored content, and stays
      hold.attachShadow({ mode: 'open' }).innerHTML = '<slot></slot>';
      fill(
        view.querySelector('.served')!,
        '<!--served:lit-part-->leaf<!--served:/lit-part-->',
      );

      expect(wake(view)).toBe(true);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warnedText(warn)).toContain('the served part pair is gone');
      expect([...view.children]).toEqual([hold]);
    },
  );

  it('keeps what the author wrote ahead of a render whose pair is gone', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const view = servedView(
      '<p class="hold">hold</p><!--served:lit-part--><p class="detail">leaf</p><!--served:/lit-part-->',
      container,
    );

    const hold = view.querySelector('.hold');

    expect(wake(view)).toBe(true);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warnedText(warn)).toContain('the served part pair is gone');
    // The render goes; the authored prefix stands, and core captures it as this view's fallback set.
    expect(view.querySelector('.detail')).toBeNull();
    expect([...view.childNodes]).toEqual([hold]);
  });

  it('answers nothing outside its container', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const view = servedView(SERVED_SHELL);

    view.removeAttribute('defer-hydration');
    await view.updateComplete;

    expect(view.querySelector('.detail')).toBeNull();
    expect(dropped(warn)).toBe(true);
  });

  it('stops answering once released', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const view = servedView(SERVED_SHELL, container);
    release();

    view.removeAttribute('defer-hydration');
    await view.updateComplete;

    expect(view.querySelector('.detail')).toBeNull();
    expect(dropped(warn)).toBe(true);
  });

  it('keeps answering when a second hydrateRoot throws on the same container', () => {
    expect(() => hydrateRoot(container, rootTemplate(makeRouter()))).toThrow(
      /live render/,
    );
    const view = servedView(SERVED_SHELL, container);
    const render = vi.fn((): typeof nothing => nothing);
    view.render = render;

    expect(wake(view)).toBe(true);

    // One provider answered: the failed call released its own before rethrowing.
    expect(render).toHaveBeenCalledTimes(1);
  });
});

describe('a view detached before its update flushes', () => {
  it('sleeps until it is re-attached, then adopts through the pin', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container, stamp } = serve(await drawShell('/shell'));
    const router = makeRouter();
    await settle(router, '/shell');
    const shell = container.querySelector('h1');

    const release = hydrated(container, rootTemplate(router));
    // The walk woke the view; the app takes the subtree holding it out of the container, and the root provider down, in the same task — before that wake updates.
    const app = container.querySelector('ui-router')!;
    const view = app.querySelector<UiView>('ui-view')!;
    app.remove();
    release();
    await view.updateComplete;

    // Asleep while detached: the held nodes are untouched and nothing adopted them.
    expect(view.querySelector('h1')).toBe(shell);
    expect(view.hasUpdated).toBe(false);
    expect(warn).not.toHaveBeenCalled();

    container.append(app);
    await view.updateComplete;

    // The root provider is gone, so only the pin can have answered.
    expect(view.querySelector('h1')).toBe(shell);
    expect(view.querySelector('h1')?.textContent).toContain('shell hello');
    expect(
      stamp.elements.filter((element) => view.contains(element)),
    ).toContain(shell);
    expect(warn).not.toHaveBeenCalled();
    // answered once, then off: nothing on the element is left to answer a second request
    expect(requestContext(view, adoptUiViewContext)).toBeUndefined();
  });
});

describe('a view the document drew empty', () => {
  it('keeps the pair the enclosing part is anchored on', async () => {
    const page: Page = (router) => tailRootTemplate(router, 'first');
    const { container } = serve(await draw(page, [UiViewRenderer], '/bare'));

    const router = await boot(container, page, '/bare');
    await router.stateService.go('shell');
    await router.stateService.go('bare');
    // The part standing after the view in the same template still commits.
    render(tailRootTemplate(router, 'second'), container);

    expect(container.querySelector('.tail')?.textContent).toBe('second');
  });
});

describe('a view the document drew with authored fallback content', () => {
  it('parks it for the component the boot routes in', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { container } = serve(
      await draw(fallbackRootTemplate, [UiViewRenderer], '/shell'),
    );

    expect(container.querySelector('.loading')).not.toBeNull();

    await boot(container, fallbackRootTemplate, '/shell');

    expect(container.querySelector('.loading')).toBeNull();
    expect(container.querySelector('h1')?.textContent).toContain('shell hello');
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps it across the boot, and brings the same nodes back', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { container } = serve(
      await draw(fallbackRootTemplate, [UiViewRenderer], '/bare'),
    );

    const loading = container.querySelector('.loading');
    expect(loading).not.toBeNull();

    const router = await boot(container, fallbackRootTemplate, '/bare');
    expect(container.querySelector('.loading')).toBe(loading);

    await router.stateService.go('shell');
    await drain(container);
    expect(container.querySelector('.loading')).toBeNull();
    expect(container.querySelector('h1')?.textContent).toContain('shell hello');

    await router.stateService.go('bare');
    await drain(container);
    expect(container.querySelector('.loading')).toBe(loading);
    expect(warn).not.toHaveBeenCalled();
  });

  it('parks it around the served render it stands in front of', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { container, stamp } = serve(
      await draw(slottedFallbackRootTemplate, [UiViewRenderer], '/shell'),
    );

    const loading = container.querySelector('.loading');
    const shell = container.querySelector('h1');
    expect(loading).not.toBeNull();

    const router = await boot(container, slottedFallbackRootTemplate, '/shell');

    // Adopted, not re-rendered: the server's own heading is the live one.
    expect(container.querySelector('h1')).toBe(shell);
    expect(
      stamp.elements.filter((element) => container.contains(element)),
    ).toContain(shell);
    expect(container.querySelector('.loading')).toBeNull();

    await router.stateService.go('bare');
    await drain(container);
    expect(container.querySelector('.loading')).toBe(loading);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('a view this cannot adopt', () => {
  it('adopts past whitespace, a foreign comment and an injected element', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawShell('/shell/detail'));

    for (const view of views(container)) {
      view.prepend(
        document.createTextNode('\n  '),
        document.createComment('ext'),
        document.createElement('ext-bar'),
      );
    }

    await boot(container, rootTemplate, '/shell/detail');

    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(container.querySelectorAll('.detail')).toHaveLength(1);
    expect(
      comments(container).filter((data) => data.startsWith('served:')),
    ).toEqual([]);

    for (const view of views(container)) {
      expect(view.deferHydration).toBe(false);
      expect(view.hasUpdated).toBe(true);
    }

    expect(warn).not.toHaveBeenCalled();
  });
});

/** One served view's markup peeled by one layer: what the walk passes at the top level. */
const servedDetail = async (): Promise<string> => {
  const { container } = serve(await drawShell('/shell/detail'));
  const nested = [...container.querySelectorAll('ui-view')].at(-1)!;
  const walker = document.createTreeWalker(nested, NodeFilter.SHOW_COMMENT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // SAFETY: a `SHOW_COMMENT` walker yields only comments.
    const marker = node as Comment;

    if (marker.data.startsWith('served:')) {
      marker.data = marker.data.slice('served:'.length);
    }
  }

  const markup = nested.innerHTML;
  container.remove();

  return markup;
};

describe('the pin the walk leaves on a served view', () => {
  it('is installed once, however many walks reach the element', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container: first } = serve(await drawShell('/shell'));
    const firstRouter = makeRouter();
    await settle(firstRouter, '/shell');
    const release = hydrated(first, rootTemplate(firstRouter));
    // Detached before its update: the view sleeps, holding its nodes and its pin.
    const app = first.querySelector('ui-router')!;
    const view = app.querySelector<UiView>('ui-view')!;
    app.remove();
    release();

    const { container: second } = serve(await drawShell('/shell'));
    const secondRouter = makeRouter();
    await settle(secondRouter, '/shell');
    second.querySelector('ui-router')!.replaceWith(app);

    const releaseSecond = hydrated(second, rootTemplate(secondRouter));

    await drain(second);
    releaseSecond();

    expect(view.querySelector('h1')?.textContent).toContain('shell hello');
    // One pin, answered once: nothing is left to re-adopt this live view.
    expect(requestContext(view, adoptUiViewContext)).toBeUndefined();
    // The second walk hands the moved <ui-router> its own router.
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(
        'was given a different uiRouter after its first update',
      ),
      app,
    );
  });

  it('adopts a descendant without being spent by it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawShell('/shell/detail'));
    const shell = container.querySelector('h1');
    const router = makeRouter();
    await settle(router, '/shell/detail');

    // Drawn before the walk: everything from here to the guest's request is one task.
    const markup = await servedDetail();

    const release = hydrated(container, rootTemplate(router));
    // The view the walk woke has not updated yet, so its pin is still armed.
    const view = container.querySelector<UiView>('ui-view')!;
    const guest = document.createElement('ui-view');
    guest.setAttribute('defer-hydration', '');
    guest.innerHTML = markup;
    // The render the served markup was drawn from: a guest registers at an address this document does not fill.
    guest.render = () => DetailView({ resolves: { detail: 'leaf' }, router });
    view.append(guest);
    const detail = guest.querySelector('.detail');

    const answer = requestContext(guest, adoptUiViewContext);
    expect(answer).toBeTypeOf('function');
    answer?.(guest);

    // Adopted: the served nodes are the ones still standing, and nothing is left hidden.
    expect(guest.querySelector('.detail')).toBe(detail);
    expect(guest.querySelector('.detail')?.textContent).toBe('leaf');
    expect(
      comments(guest).filter((data) => data.startsWith('served:')),
    ).toEqual([]);

    guest.remove();
    release();
    await drain(container);

    // Only the pin is left to answer, and it still belongs to its own view.
    expect(container.querySelector('h1')).toBe(shell);
    expect(dropped(warn)).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('the guard on what there is to adopt', () => {
  it('reports nothing to adopt when the comments were stripped', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const markup = stripComments(await drawShell('/shell/detail'));
    const { container } = serve(markup);
    // The attributes and the signature survived the strip; nothing the walk reads did.
    expect(container.querySelector('[defer-hydration]')).not.toBeNull();
    expect(readHydrationSignature(container)).not.toBeNull();

    expect(hydrateRoot(container, rootTemplate(makeRouter()))).toBe(false);

    expect(container.childNodes).toHaveLength(0);
    expect(warnedText(warn)).toContain('no lit-part marker follows it');
  });

  it('hydrates a document whose signature and root marker stand behind whitespace', async () => {
    // What a formatter that indents the served page leaves around the block.
    const markup = (await drawShell('/shell/detail')).replace(
      '</script>',
      '</script>\n  ',
    );

    const { container } = serve(`\n  ${markup}`);

    await boot(container, rootTemplate, '/shell/detail');

    expect(container.querySelector('.detail')?.textContent).toBe('leaf');
  });

  it('leaves an element inside a sleeping view deferred until that view wakes', async () => {
    const { container } = serve(await drawShell('/shell/mark'));
    const mark = container.querySelector('plain-mark.routed')!;
    const wrapped = container.querySelector('plain-mark.wrapped')!;
    const nested = views(container).at(-1)!;
    expect(mark.hasAttribute('defer-hydration')).toBe(true);
    expect(wrapped.hasAttribute('defer-hydration')).toBe(true);
    const router = makeRouter();
    await settle(router, '/shell/mark');

    const release = hydrated(container, rootTemplate(router));

    // The walk has returned and the nested view has not woken: its interior is still its own.
    expect(nested.hasAttribute('defer-hydration')).toBe(true);
    expect(mark.hasAttribute('defer-hydration')).toBe(true);
    // Markup between the element and its view does not hand it to the root sweep.
    expect(wrapped.hasAttribute('defer-hydration')).toBe(true);

    await drain(container);
    release();

    expect(nested.hasAttribute('defer-hydration')).toBe(false);
    expect(container.querySelector('plain-mark.routed')).toBe(mark);
    expect(mark.hasAttribute('defer-hydration')).toBe(false);
    expect(container.querySelector('plain-mark.wrapped')).toBe(wrapped);
    expect(wrapped.hasAttribute('defer-hydration')).toBe(false);
  });

  it('wakes a custom element the render wrote no marker for', async () => {
    const { container } = serve(
      await draw(plainRootTemplate, [UiViewRenderer], '/shell'),
    );

    expect(
      container.querySelector('plain-mark')?.hasAttribute('defer-hydration'),
    ).toBe(true);

    await boot(container, plainRootTemplate, '/shell');

    expect(container.querySelectorAll('[defer-hydration]')).toHaveLength(0);
  });
});

/** Every argument of every warning, joined. */
const warnedText = (warn: { mock: { calls: unknown[][] } }): string =>
  warn.mock.calls.map((call) => call.map(String).join(' ')).join('\n');

describe('the mismatch warning', () => {
  it('names router.start() when the view had no routed component', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawShell('/shell/detail'));

    await boot(container, rootTemplate, '/shell');

    expect(warnedText(warn)).toContain('router.start()');
  });

  it('says nothing of the boot when the view is routed elsewhere', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawShell('/shell/detail'));

    await boot(container, rootTemplate, '/shell/other');

    expect(warnedText(warn)).toContain('could not adopt the server render');
    expect(warnedText(warn)).not.toContain('router.start()');
    expect(container.querySelector('.other')?.textContent).toBe('other');
  });
});

/** One report, as both the event and `onAdopt` carry it. */
type Report = [view: Element, outcome: AdoptOutcome, error?: unknown];

/** Every `ui-view:adopt` that reaches `target`, in dispatch order. */
const listen = (target: EventTarget): Report[] => {
  const reports: Report[] = [];
  target.addEventListener(uiViewAdoptEventName, (event) => {
    // SAFETY: only `ui-view:adopt` reaches this listener, dispatched from the `<ui-view>` it reports.
    const { detail, target: view } = event as UiViewAdoptEvent & {
      target: Element;
    };

    reports.push(
      'error' in detail
        ? [view, detail.outcome, detail.error]
        : [view, detail.outcome],
    );
  });

  return reports;
};

/** The round trip with `onAdopt` wired, returning what the callback received. */
const bootReporting = async (
  container: HTMLElement,
  path: string,
): Promise<Report[]> => {
  const received: Report[] = [];
  const router = makeRouter();
  await settle(router, path);

  const release = hydrated(container, rootTemplate(router), {
    onAdopt: (view, outcome, error) => {
      received.push(
        outcome === 'fell-back' ? [view, outcome, error] : [view, outcome],
      );
    },
  });

  expect(release).toBeTypeOf('function');
  await drain(container);
  release();

  return received;
};

describe('the hydration outcome', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reports adopted once per view, parent first, with no error', async () => {
    const { container } = serve(await drawShell('/shell/detail'));
    const reports = listen(document);

    const received = await bootReporting(container, '/shell/detail');

    const [outer, nested] = views(container);
    expect(reports).toEqual([
      [outer, 'adopted'],
      [nested, 'adopted'],
    ]);
    expect(received).toEqual(reports);
  });

  it('reports fell-back with the error for the view drawn for another state', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawShell('/shell/detail'));
    const reports = listen(container);

    const received = await bootReporting(container, '/shell/other');

    const [outer, nested] = views(container);
    expect(reports).toHaveLength(2);
    expect(reports[0]).toEqual([outer, 'adopted']);
    expect(reports[1][0]).toBe(nested);
    expect(reports[1][1]).toBe('fell-back');
    expect(reports[1][2]).toBeInstanceOf(Error);
    expect(received).toEqual(reports);
  });

  it('reports none for a view the document drew empty', async () => {
    const { container } = serve(await drawShell('/shell'));
    const reports = listen(container);

    const received = await bootReporting(container, '/shell/detail');

    const [outer, nested] = views(container);
    expect(reports).toEqual([
      [outer, 'adopted'],
      [nested, 'none'],
    ]);
    expect(received).toEqual(reports);
  });

  it('bubbles out of a shadow root', async () => {
    const { container } = serve(await drawShell('/shell/detail'));
    const host = document.createElement('div');
    document.body.append(host);
    host.attachShadow({ mode: 'open' }).append(container);
    const reports = listen(document);

    await boot(container, rootTemplate, '/shell/detail');

    expect(reports.map(([, outcome]) => outcome)).toEqual([
      'adopted',
      'adopted',
    ]);
  });

  it('reports in production, where the warning is folded away', async () => {
    vi.stubEnv('DEV', false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawShell('/shell/detail'));
    const reports = listen(container);

    await boot(container, rootTemplate, '/shell/other');

    expect(warn).not.toHaveBeenCalled();
    expect(reports.map(([, outcome]) => outcome)).toEqual([
      'adopted',
      'fell-back',
    ]);
  });

  it('reaches onAdopt through the pin after the release', async () => {
    const { container } = serve(await drawShell('/shell'));
    const router = makeRouter();
    await settle(router, '/shell');
    const received: Report[] = [];

    const release = hydrated(container, rootTemplate(router), {
      onAdopt: (view, outcome) => received.push([view, outcome]),
    });

    const app = container.querySelector('ui-router')!;
    const view = app.querySelector<UiView>('ui-view')!;
    app.remove();
    release();
    await view.updateComplete;
    expect(received).toEqual([]);

    container.append(app);
    await drain(container);

    const nested = view.querySelector('ui-view');
    expect(received).toEqual([
      [view, 'adopted'],
      [nested, 'none'],
    ]);
  });

  it('keeps a throwing onAdopt out of the adoption, through reportError', async () => {
    const { container } = serve(await drawShell('/shell'));
    const router = makeRouter();
    await settle(router, '/shell');
    const reports = listen(container);
    const reportError = vi.fn<typeof globalThis.reportError>();
    vi.stubGlobal('reportError', reportError);
    const failure = new Error('reporter failed');

    const release = hydrated(container, rootTemplate(router), {
      onAdopt: () => {
        throw failure;
      },
    });

    await drain(container);
    release();
    vi.unstubAllGlobals();

    const view = container.querySelector('ui-view')!;
    expect(reports.map(([, outcome]) => outcome)).toEqual(['adopted', 'none']);
    expect(view.querySelector('h1')?.textContent).toContain('shell');
    expect(reportError.mock.calls).toEqual([[failure], [failure]]);
  });

  it('throws a failing onAdopt into the view update without reportError, after adopting', async () => {
    const { container } = serve(await drawShell('/shell'));
    const router = makeRouter();
    await settle(router, '/shell');
    const reports = listen(container);
    vi.stubGlobal('reportError', undefined);
    const failure = new Error('reporter failed');
    let thrown: Promise<void> | undefined;

    const release = hydrated(container, rootTemplate(router), {
      onAdopt: (view) => {
        if (thrown) return;
        // SAFETY: `onAdopt` reports only `<ui-view>` elements.
        thrown = expect((view as View).updateComplete).rejects.toBe(failure);
        throw failure;
      },
    });

    await drain(container);
    release();
    vi.unstubAllGlobals();

    expect(thrown).toBeDefined();
    await thrown;
    const view = container.querySelector('ui-view')!;
    expect(reports[0]?.[1]).toBe('adopted');
    expect(view.querySelector('h1')?.textContent).toContain('shell');
  });

  describe('from the adopter a view requests', () => {
    let container: HTMLElement;
    let release: () => void;

    beforeEach(async () => {
      ({ container } = serve(await drawShell('/shell/detail')));
      ({ release } = await hydrateInto(
        container,
        rootTemplate,
        '/shell/detail',
      ));
      await drain(container);
    });

    afterEach(() => {
      release();
    });

    it('reports none for a view the document served no markers for', () => {
      const view = servedView('<p class="cold">cold</p>', container);
      const reports = listen(view);

      wake(view);

      expect(reports).toEqual([[view, 'none']]);
    });

    it('reports fell-back with the cause for a view whose pair is gone', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const view = servedView(
        '<!--served:lit-part--><p class="detail">leaf</p><!--served:/lit-part-->',
        container,
      );

      const reports = listen(view);

      wake(view);

      expect(reports).toEqual([
        [view, 'fell-back', 'the served part pair is gone'],
      ]);
    });

    it('reports fell-back with what hydrate threw', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const view = servedView(
        '<!--lit-part VIEW--><p>plate</p><!--/lit-part-->',
        container,
      );

      const thrown = new Error('drawn for another state');
      view.render = () => {
        throw thrown;
      };

      const reports = listen(view);

      wake(view);

      expect(reports).toEqual([[view, 'fell-back', thrown]]);
    });
  });
});

describe('the hydration signature', () => {
  const version = import.meta.env.PACKAGE_VERSION;
  const [major, minor] = version.split('.');

  /** The drawn document with its signature's version swapped for `served`. */
  const drawnBy = async (served: string): Promise<string> =>
    (await drawShell('/shell/detail')).replace(
      `"version":"${version}"`,
      `"version":"${served}"`,
    );

  /** A data block as `prerender()` spells it, around arbitrary text. */
  const block = (text: string): string =>
    `<script type="application/json" ${signatureAttribute}>${text}</script>`;

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reads the version, the state, its params and the views drawn off the drawn document', async () => {
    const { container } = serve(await drawShell('/shell/detail'));

    expect(readHydrationSignature(container)).toEqual({
      version,
      state: 'shell.detail',
      params: {},
      views: ['$default', '$default.$default'],
    });
  });

  it('adopts with the block in place ahead of the render, and keeps it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container, stamp } = serve(await drawShell('/shell/detail'));
    const signature = container.firstElementChild;
    expect(signature?.matches(signatureSelector)).toBe(true);

    await boot(container, rootTemplate, '/shell/detail');

    expect(countRetained(stamp)).toMatchObject({ removed: 0 });
    expect(container.querySelector('.detail')?.textContent).toBe('leaf');
    expect(container.firstElementChild).toBe(signature);
    expect(readHydrationSignature(container)?.state).toBe('shell.detail');
    expect(warn).not.toHaveBeenCalled();
  });

  it('reads only the container’s own children', () => {
    const signature = { version, state: 's', params: {} };
    const { container } = serve(`<div>${signatureBlock(signature)}</div>`);

    expect(readHydrationSignature(container)).toBeNull();
  });

  it('brings an awkward param value back through the parser', () => {
    const awkward = `--><script>alert("x")</script><!--&'`;
    const signature = { version, state: 's', params: { q: awkward } };
    const { container } = serve(`${signatureBlock(signature)}<p>page</p>`);

    expect(container.childNodes).toHaveLength(2);
    expect(readHydrationSignature(container)).toEqual(signature);
  });

  it.each([
    ['no signature', '<p>page</p>'],
    ['one that does not parse', block('{"version":')],
    ['one with no version', block('{"state":"s"}')],
    ['one that is not an object', block('null')],
    [
      'a JSON block without the marker',
      `<script type="application/json">{"version":"${version}"}</script>`,
    ],
  ])('reads null off a container holding %s', (_label, markup) => {
    const { container } = serve(markup);

    expect(readHydrationSignature(container)).toBeNull();
  });

  it('leaves a document without one to a cold render, silently', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const markup = withoutSignature(await drawShell('/shell/detail'));
    const { container } = serve(markup);
    expect(container.querySelector('[defer-hydration]')).not.toBeNull();

    expect(hydrateRoot(container, rootTemplate(makeRouter()))).toBe(false);

    expect(container.childNodes).toHaveLength(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it('adopts a document from another patch on the same release line', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container, stamp } = serve(await drawnBy(`${major}.${minor}.999`));

    await boot(container, rootTemplate, '/shell/detail');

    expect(countRetained(stamp)).toMatchObject({ removed: 0 });
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['another minor', `${major}.${Number(minor) + 1}.0`],
    ['another major', `${Number(major) + 1}.${minor}.0`],
  ])(
    'leaves a document from %s to a cold render, naming both versions',
    async (_skew, served) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = serve(await drawnBy(served));

      expect(hydrateRoot(container, rootTemplate(makeRouter()))).toBe(false);

      expect(container.childNodes).toHaveLength(0);
      expect(warn).toHaveBeenCalledOnce();
      const text = warnedText(warn);
      expect(text).toContain('does not adopt');
      expect(text).toContain(served);
      expect(text).toContain(version);
    },
  );

  it('leaves a stripped document cold in production without a word', async () => {
    vi.stubEnv('DEV', false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const markup = stripComments(await drawShell('/shell/detail'));
    const { container } = serve(markup);

    expect(hydrateRoot(container, rootTemplate(makeRouter()))).toBe(false);

    expect(container.childNodes).toHaveLength(0);
    expect(warn).not.toHaveBeenCalled();
  });

  /** Each document hydrateRoot leaves to a cold render, as served. */
  const coldDocuments: [string, () => Promise<string>][] = [
    [
      'no signature',
      async () => withoutSignature(await drawShell('/shell/detail')),
    ],
    ['another release line', () => drawnBy('99.0.0')],
    [
      'stripped markers',
      async () => stripComments(await drawShell('/shell/detail')),
    ],
  ];

  it.each(coldDocuments)(
    'clears a document with %s, so the cold render draws the page once, silently',
    async (_label, markup) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = serve(await markup());
      const router = makeRouter();
      await settle(router, '/shell/detail');

      expect(hydrateRoot(container, rootTemplate(router))).toBe(false);
      expect(container.childNodes).toHaveLength(0);
      render(rootTemplate(router), container);
      await drain(container);

      expect(container.querySelectorAll('ui-router')).toHaveLength(1);
      expect(container.querySelectorAll('.detail')).toHaveLength(1);
      expect(dropped(warn)).toBe(false);
    },
  );

  it.each(coldDocuments)(
    'wakes no served view without an adopter for a document with %s',
    async (_label, markup) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = serve(await markup());
      const served = views(container);

      expect(hydrateRoot(container, rootTemplate(makeRouter()))).toBe(false);
      await Promise.all(served.map((view) => view.updateComplete));
      await drain(container);

      expect(dropped(warn)).toBe(false);
    },
  );

  it('clears a document whose walk throws, so the cold render draws the page once, silently', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawShell('/shell/detail'));
    const router = makeRouter();
    await settle(router, '/shell/detail');

    expect(() =>
      hydrateRoot(container, tailRootTemplate(router, 'first')),
    ).toThrow();
    expect(container.childNodes).toHaveLength(0);
    render(tailRootTemplate(router, 'first'), container);
    await drain(container);

    expect(container.querySelectorAll('ui-router')).toHaveLength(1);
    expect(container.querySelectorAll('.detail')).toHaveLength(1);
    expect(dropped(warn)).toBe(false);
  });

  it('leaves a skewed document cold in production without a word', async () => {
    vi.stubEnv('DEV', false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = serve(await drawnBy('99.0.0'));

    expect(hydrateRoot(container, rootTemplate(makeRouter()))).toBe(false);

    expect(warn).not.toHaveBeenCalled();
  });
});

/** Reactive parent element for testing live `${expr}` updates inside a nested `<ui-view>` fallback (#2428). */
class InteractiveFallbackParent extends LightDomHydrating(LitElement) {
  static override properties = {
    mode: { type: String },
    hint: { state: true },
    ready: { state: true },
  };

  mode: 'after' | 'before' | 'both' | 'slotless' = 'after';
  hint = 'initial';
  ready = false;
  clicks = 0;

  private readonly onClick = (): void => {
    this.clicks += 1;
  };

  private renderFallbackBody(): TemplateResult {
    return html`<div class="fb-wrap">
      <a class="fb-link" ${uiSref('.child')} @click=${this.onClick}>Go child</a>
    </div>`;
  }

  private renderDynamicPart(): TemplateResult {
    return this.ready
      ? html`<em class="fb-part">ready:${this.hint}</em>`
      : html`<span class="fb-part">wait:${this.hint}</span>`;
  }

  override render(): TemplateResult {
    if (this.mode === 'after') {
      return html`<ui-view
        >${uiViewSlot()}${this.renderFallbackBody()}${this.renderDynamicPart()}</ui-view
      >`;
    }

    if (this.mode === 'before') {
      return html`<ui-view
        >${this.renderDynamicPart()}${this.renderFallbackBody()}${uiViewSlot()}</ui-view
      >`;
    }

    if (this.mode === 'both') {
      return html`<ui-view
        >${this.renderDynamicPart()}${uiViewSlot()}${this.renderFallbackBody()}</ui-view
      >`;
    }

    return html`<ui-view
      >${this.renderDynamicPart()}${this.renderFallbackBody()}</ui-view
    >`;
  }
}

customElements.define('interactive-fallback-parent', InteractiveFallbackParent);

declare global {
  interface HTMLElementTagNameMap {
    'interactive-fallback-parent': InteractiveFallbackParent;
  }
}

/** Fallback that counts how often it leaves the document. */
class ConnectionProbe extends HTMLElement {
  disconnects = 0;

  disconnectedCallback(): void {
    this.disconnects += 1;
  }
}

customElements.define('connection-probe', ConnectionProbe);

declare global {
  interface HTMLElementTagNameMap {
    'connection-probe': ConnectionProbe;
  }
}

/** Moves itself to the front of the body the moment it wakes. */
class SelfMover extends HTMLElement {
  static observedAttributes = ['defer-hydration'];

  attributeChangedCallback(
    _name: string,
    _previous: string | null,
    value: string | null,
  ): void {
    if (value === null) document.body.prepend(this);
  }
}

customElements.define('self-mover', SelfMover);

const makeFallbackRouter = (
  mode: InteractiveFallbackParent['mode'],
): UIRouterLit => {
  const router = installServerLocation(new UIRouterLit(), {
    urlConfig: { strict: false },
  });

  const states: LitStateDeclaration[] = [
    {
      name: 'parent',
      url: '/parent',
      component: () =>
        html`<interactive-fallback-parent mode=${mode}
          >${lightSlot()}</interactive-fallback-parent
        >`,
    },
    {
      name: 'parent.child',
      url: '/child',
      component: () => html`<p class="child-leaf">child leaf</p>`,
    },
  ];

  for (const state of states) router.stateRegistry.register(state);

  return router;
};

const drawWithRouter = async (
  routerFactory: () => UIRouterLit,
  path: string,
): Promise<string> => {
  const router = routerFactory();
  await settle(router, path);

  const { renderPage } = await import('../render.js');

  return renderPage(rootTemplate(router), router, new EventTarget(), [
    UiViewRenderer,
    LightElementRenderer,
  ]);
};

describe('interactive fallback inside a nested <ui-view>', () => {
  describe.each(['after', 'before', 'both'] as const)(
    'with fallback placed %s uiViewSlot()',
    (mode) => {
      const factory = (): UIRouterLit => makeFallbackRouter(mode);

      it('hydrates uiSref, @click, and reactive parts on the parent route and keeps them live across child navigation', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { container } = serve(await drawWithRouter(factory, '/parent'));

        const initialLink =
          container.querySelector<HTMLAnchorElement>('.fb-link')!;

        expect(initialLink).not.toBeNull();

        const result = await bootAt(
          container,
          rootTemplate,
          '/parent',
          {},
          factory(),
        );

        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(warn).not.toHaveBeenCalled();
        expect(container.querySelectorAll('[defer-hydration]')).toHaveLength(0);
        expect(
          comments(container).filter((data) => data.startsWith('served:')),
        ).toEqual([]);

        const host = container.querySelector<InteractiveFallbackParent>(
          'interactive-fallback-parent',
        )!;

        // Same hydrated DOM node, with uiSref href and @click bound.
        const link = container.querySelector<HTMLAnchorElement>('.fb-link')!;
        expect(link).toBe(initialLink);
        expect(link.getAttribute('href')).toBe('/parent/child');
        expect(container.querySelector('.fb-part')?.textContent).toBe(
          'wait:initial',
        );

        // Reactive parent part updates in place (#2428) before parking.
        host.ready = true;
        host.hint = 'updated';
        await host.updateComplete;
        expect(container.querySelector('em.fb-part')?.textContent).toBe(
          'ready:updated',
        );

        // Clicking the hydrated fallback link fires @click and navigates via uiSref.
        link.click();
        await vi.waitFor(() => {
          expect(result.router.globals.current.name).toBe('parent.child');
        });
        await drain(container);

        expect(host.clicks).toBe(1);
        expect(texts(container, '.child-leaf')).toEqual(['child leaf']);
        // No leftover fallback nodes (including the swapped `em.fb-part`).
        expect(container.querySelector('.fb-link')).toBeNull();
        expect(container.querySelector('.fb-part')).toBeNull();

        // Update parent reactive part while parked, then navigate back to parent.
        host.hint = 'parked-edit';
        await host.updateComplete;
        await result.router.stateService.go('parent');
        await drain(container);

        expect(container.querySelector('.child-leaf')).toBeNull();
        expect(container.querySelector('.fb-link')).toBe(initialLink);
        expect(container.querySelector('em.fb-part')?.textContent).toBe(
          'ready:parked-edit',
        );

        // Restored fallback link is still interactive.
        initialLink.click();
        await vi.waitFor(() => {
          expect(result.router.globals.current.name).toBe('parent.child');
        });
        expect(host.clicks).toBe(2);
      });

      it('adopts the child route without warning and restores live interactive fallback on parent navigation', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const { container, stamp } = serve(
          await drawWithRouter(factory, '/parent/child'),
        );

        const servedChild = container.querySelector('.child-leaf');

        const servedLink =
          container.querySelector<HTMLAnchorElement>('.fb-link');

        expect(servedChild).not.toBeNull();
        expect(servedLink).not.toBeNull();

        let departures = 0;

        const observer = new MutationObserver((records) => {
          for (const { removedNodes } of records) {
            departures += [...removedNodes].filter((node) =>
              node.contains(servedLink),
            ).length;
          }
        });

        observer.observe(container, { childList: true, subtree: true });

        const result = await bootAt(
          container,
          rootTemplate,
          '/parent/child',
          {},
          factory(),
        );

        await new Promise((resolve) => setTimeout(resolve, 0));
        observer.disconnect();

        // Parked by the capture, ahead of `hydrate()`, which would otherwise set it aside and put it back first.
        expect(departures).toBe(1);
        expect(warn).not.toHaveBeenCalled();
        expect(result.views.get('$default.$default')?.outcome).toBe('adopted');
        expect(container.querySelectorAll('.child-leaf')).toHaveLength(1);
        expect(container.querySelectorAll('.child-leaf')[0]).toBe(servedChild);
        // Only the parked fallback left; `<ui-router>`'s own slot is the one arrival.
        expect(countRetained(stamp)).toMatchObject({ added: 1, removed: 3 });
        expect(container.querySelector('.fb-link')).toBeNull();
        expect(container.querySelector('.fb-part')).toBeNull();
        expect(
          comments(container).filter((data) => data.startsWith('served:')),
        ).toEqual([]);

        await result.router.stateService.go('parent');
        await drain(container);
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(container.querySelectorAll('.child-leaf')).toHaveLength(0);
        expect(container.querySelectorAll('.fb-link')).toHaveLength(1);
        expect(container.querySelectorAll('.fb-part')).toHaveLength(1);

        const host = container.querySelector<InteractiveFallbackParent>(
          'interactive-fallback-parent',
        )!;

        const restoredLink =
          container.querySelector<HTMLAnchorElement>('.fb-link')!;

        expect(restoredLink).toBe(servedLink);
        expect(restoredLink.getAttribute('href')).toBe('/parent/child');
        expect(container.querySelector('.fb-part')?.textContent).toBe(
          'wait:initial',
        );

        restoredLink.click();
        await vi.waitFor(() => {
          expect(result.router.globals.current.name).toBe('parent.child');
        });
        expect(host.clicks).toBe(1);
        await drain(container);
        expect(container.querySelectorAll('.child-leaf')).toHaveLength(1);
      });

      it('preserves interactive fallback when a document drawn for the child boots at the parent', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});

        const { container } = serve(
          await drawWithRouter(factory, '/parent/child'),
        );

        const servedLink =
          container.querySelector<HTMLAnchorElement>('.fb-link')!;

        const result = await bootAt(
          container,
          rootTemplate,
          '/parent',
          {},
          factory(),
        );

        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(result.signature).toBe('elsewhere');
        expect(container.querySelector('.child-leaf')).toBeNull();
        expect(container.querySelector('.fb-link')).toBe(servedLink);
        expect(servedLink.getAttribute('href')).toBe('/parent/child');

        const host = container.querySelector<InteractiveFallbackParent>(
          'interactive-fallback-parent',
        )!;

        servedLink.click();
        await vi.waitFor(() => {
          expect(result.router.globals.current.name).toBe('parent.child');
        });
        expect(host.clicks).toBe(1);
      });
    },
  );

  it('hydrates only the served pair when the core leaves the fallback around it in place', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const factory = (): UIRouterLit => makeFallbackRouter('both');
    const { container } = serve(await drawWithRouter(factory, '/parent/child'));
    const nested = views(container)[1];
    // A core from before fallback stood around the slot captures nothing here.
    Object.defineProperty(nested, 'captureContentInPlace', {
      value: () => {},
    });

    const drawn = (): Element[] => [
      ...container.querySelectorAll('.fb-part, .child-leaf, .fb-link'),
    ];

    const served = drawn();
    expect(served).toHaveLength(3);

    const result = await bootAt(
      container,
      rootTemplate,
      '/parent/child',
      {},
      factory(),
    );

    expect(warn).not.toHaveBeenCalled();
    expect(result.views.get('$default.$default')?.outcome).toBe('adopted');
    expectSameNodes(drawn(), served);
  });

  it('hydrates interactive fallback in a nested <ui-view> with no uiViewSlot()', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const factory = (): UIRouterLit => makeFallbackRouter('slotless');
    const { container } = serve(await drawWithRouter(factory, '/parent'));

    const servedLink = container.querySelector<HTMLAnchorElement>('.fb-link')!;

    const result = await bootAt(
      container,
      rootTemplate,
      '/parent',
      {},
      factory(),
    );

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(warn).not.toHaveBeenCalled();
    expect(container.querySelectorAll('[defer-hydration]')).toHaveLength(0);
    expect(
      comments(container).filter((data) => data.startsWith('served:')),
    ).toEqual([]);
    expect(container.querySelector('.fb-link')).toBe(servedLink);
    expect(servedLink.getAttribute('href')).toBe('/parent/child');

    const host = container.querySelector<InteractiveFallbackParent>(
      'interactive-fallback-parent',
    )!;

    host.ready = true;
    await host.updateComplete;
    expect(container.querySelector('em.fb-part')?.textContent).toBe(
      'ready:initial',
    );

    servedLink.click();
    await vi.waitFor(() => {
      expect(result.router.globals.current.name).toBe('parent.child');
    });
    await drain(container);

    expect(host.clicks).toBe(1);
    expect(texts(container, '.child-leaf')).toEqual(['child leaf']);
    expect(container.querySelector('.fb-link')).toBeNull();
    expect(container.querySelector('.fb-part')).toBeNull();

    await result.router.stateService.go('parent');
    await drain(container);
    expect(container.querySelector('.fb-link')).toBe(servedLink);
    expect(container.querySelector('em.fb-part')?.textContent).toBe(
      'ready:initial',
    );
  });

  it('hydrates interactive fallback directly inside a routed template parent with UiViewRenderer alone', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const clicks = vi.fn();

    const makeTemplateRouter = (): UIRouterLit => {
      const router = installServerLocation(new UIRouterLit(), {
        urlConfig: { strict: false },
      });

      const states: LitStateDeclaration[] = [
        {
          name: 'gaps',
          url: '/gaps',
          component: () =>
            html`<ui-view
              >${uiViewSlot()}
              <a
                class="btn primary"
                ${uiSref('gaps.e2eHandoff')}
                @click=${clicks}
                >Open E2E handoff contract</a
              >
            </ui-view>`,
        },
        {
          name: 'gaps.e2eHandoff',
          url: '/e2e-handoff',
          component: () => html`<p class="handoff">handoff</p>`,
        },
      ];

      for (const state of states) router.stateRegistry.register(state);

      return router;
    };

    const drawTemplate = async (path: string): Promise<string> => {
      const router = makeTemplateRouter();
      await settle(router, path);

      const { renderPage } = await import('../render.js');

      return renderPage(rootTemplate(router), router, new EventTarget(), [
        UiViewRenderer,
      ]);
    };

    const { container } = serve(await drawTemplate('/gaps'));
    const servedLink = container.querySelector<HTMLAnchorElement>('a.btn')!;

    const result = await bootAt(
      container,
      rootTemplate,
      '/gaps',
      {},
      makeTemplateRouter(),
    );

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(warn).not.toHaveBeenCalled();
    expect(container.querySelectorAll('a.btn')).toHaveLength(1);
    expect(container.querySelectorAll('a.btn')[0]).toBe(servedLink);
    expect(servedLink.getAttribute('href')).toBe('/gaps/e2e-handoff');

    servedLink.click();
    await vi.waitFor(() => {
      expect(result.router.globals.current.name).toBe('gaps.e2eHandoff');
    });
    await drain(container);
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(texts(container, '.handoff')).toEqual(['handoff']);
    expect(container.querySelector('a.btn')).toBeNull();

    await result.router.stateService.go('gaps');
    await drain(container);
    expect(container.querySelectorAll('a.btn')).toHaveLength(1);
    expect(container.querySelectorAll('a.btn')[0]).toBe(servedLink);
  });

  it.each([
    [
      'a trailing element',
      (): TemplateResult =>
        html`<ui-view>${uiViewSlot()}<i class="tail">tail</i></ui-view>`,
      2,
    ],
    [
      'whitespace around the slot',
      (): TemplateResult => html`<ui-view> ${uiViewSlot()} </ui-view>`,
      0,
    ],
  ])(
    'draws an adopted route once at every level with %s, and replaces it on navigation',
    async (_label, view, parked) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const makeTailRouter = (): UIRouterLit => {
        const router = installServerLocation(new UIRouterLit(), {
          urlConfig: { strict: false },
        });

        const states: LitStateDeclaration[] = [
          {
            name: 'p',
            url: '/p',
            component: () =>
              html`<h1 class="parent">${'parent'}</h1>
                ${view()}`,
          },
          {
            name: 'p.c',
            url: '/c',
            component: () => html`<p class="leaf">${'leaf'}</p>`,
          },
          {
            name: 'other',
            url: '/other',
            component: () => html`<p class="other">${'other'}</p>`,
          },
        ];

        for (const state of states) router.stateRegistry.register(state);

        return router;
      };

      const page = (router: UIRouterLit): TemplateResult =>
        html`<ui-router .uiRouter=${router}>${view()}</ui-router>`;

      const serverRouter = makeTailRouter();
      await settle(serverRouter, '/p/c');
      const { renderPage } = await import('../render.js');

      const { container, stamp } = serve(
        renderPage(page(serverRouter), serverRouter, new EventTarget(), [
          UiViewRenderer,
        ]),
      );

      const { router, views: outcomes } = await bootAt(
        container,
        page,
        '/p/c',
        {},
        makeTailRouter(),
      );

      const count = (selector: string): number =>
        container.querySelectorAll(selector).length;

      expect(warn).not.toHaveBeenCalled();
      expect([...outcomes.values()].map(({ outcome }) => outcome)).toEqual([
        'adopted',
        'adopted',
      ]);
      expect(count('.parent')).toBe(1);
      expect(count('.leaf')).toBe(1);
      expect(countRetained(stamp)).toMatchObject({ added: 1, removed: parked });

      await router.stateService.go('p');
      await drain(container);
      expect(count('.parent')).toBe(1);
      expect(count('.leaf')).toBe(0);

      await router.stateService.go('other');
      await drain(container);
      expect(count('.parent')).toBe(0);
      expect(count('.other')).toBe(1);
      expect(count('.tail')).toBe(0);
    },
  );

  it('leaves fallback connected when a document drawn for the child boots at the parent', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const makeProbeRouter = (): UIRouterLit => {
      const router = installServerLocation(new UIRouterLit(), {
        urlConfig: { strict: false },
      });

      const states: LitStateDeclaration[] = [
        {
          name: 'p',
          url: '/p',
          component: () =>
            html`<ui-view
              ><connection-probe></connection-probe
              >${uiViewSlot()}<connection-probe></connection-probe
            ></ui-view>`,
        },
        {
          name: 'p.c',
          url: '/c',
          component: () => html`<p class="leaf">leaf</p>`,
        },
      ];

      for (const state of states) router.stateRegistry.register(state);

      return router;
    };

    const { container } = serve(await drawWithRouter(makeProbeRouter, '/p/c'));
    const probes = [...container.querySelectorAll('connection-probe')];

    await bootAt(container, rootTemplate, '/p', {}, makeProbeRouter());

    expect(texts(container, '.leaf')).toEqual([]);
    expectSameNodes(
      [...container.querySelectorAll('connection-probe')],
      probes,
    );
    expect(probes.map(({ disconnects }) => disconnects)).toEqual([0, 0]);
  });

  it.each([
    [
      'one template each',
      (count: number): TemplateResult =>
        html`${Array.from({ length: count }, (_, i) => html`<p class="row">${i}</p>`)}`,
    ],
    [
      'one flat run',
      (count: number): TemplateResult =>
        html`${unsafeHTML('<p class="row">row</p>'.repeat(count))}`,
    ],
  ])(
    'does not rescan a deep view’s children for its slot pair at every element, rows drawn as %s',
    async (_label, rows) => {
      const readsFor = async (count: number): Promise<number> => {
        const makeRowsRouter = (): UIRouterLit => {
          const router = installServerLocation(new UIRouterLit(), {
            urlConfig: { strict: false },
          });

          const states: LitStateDeclaration[] = [
            { name: 'a', url: '/a', component: () => html`${uiView()}` },
            { name: 'a.b', url: '/b', component: () => html`${uiView()}` },
            { name: 'a.b.c', url: '/c', component: () => rows(count) },
          ];

          for (const state of states) router.stateRegistry.register(state);

          return router;
        };

        const { container } = serve(
          await drawWithRouter(makeRowsRouter, '/a/b/c'),
        );

        // `servedPair` asks each child its type, so its rescans show here; a scan that never reads `nodeType` would not.
        const reads = vi.spyOn(Node.prototype, 'nodeType', 'get');

        const result = await bootAt(
          container,
          rootTemplate,
          '/a/b/c',
          {},
          makeRowsRouter(),
        );

        const { length } = reads.mock.calls;
        reads.mockRestore();

        expect(result.outcome).toBe('adopted');
        expect(container.querySelectorAll('.row')).toHaveLength(count);

        return length;
      };

      const [once, twice] = [await readsFor(50), await readsFor(100)];

      expect(once).toBeGreaterThan(50);
      expect(twice).toBeLessThan(once * 2.2);
    },
  );

  describe.each([
    [
      'after',
      (link: TemplateResult): TemplateResult =>
        html`<ui-view>${uiViewSlot()}${link}</ui-view>`,
    ],
    [
      'before',
      (link: TemplateResult): TemplateResult =>
        html`<ui-view>${link}${uiViewSlot()}</ui-view>`,
    ],
  ])(
    'an active link in fallback %s uiViewSlot(), hydrated while a transition runs',
    (_placement, view) => {
      /** Hydrates the document drawn for `/p` with a transition to `target` waiting on its resolve. */
      const hydrateInFlight = async (target: 'p.quiet' | 'p.child') => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        let settleGate = (_error?: Error): void => {};

        const makeLinkRouter = (): UIRouterLit => {
          const router = installServerLocation(new UIRouterLit(), {
            urlConfig: { strict: false },
          });

          const gate = {
            token: 'gate',
            resolveFn: () =>
              new Promise<void>((resolve, reject) => {
                settleGate = (error) => {
                  if (error) reject(error);
                  else resolve();
                };
              }),
          };

          const states: LitStateDeclaration[] = [
            {
              name: 'p',
              url: '/p',
              component: () =>
                view(
                  html`<a
                    class="link"
                    ${uiSref(target)}
                    ${uiSrefActive({ activeClasses: ['active'] })}
                    >go</a
                  >`,
                ),
            },
            // Fills no view, so the fallback stays shown.
            { name: 'p.quiet', url: '/quiet', resolve: [gate] },
            {
              name: 'p.child',
              url: '/child',
              resolve: [gate],
              component: () => html`<p class="leaf">leaf</p>`,
            },
          ];

          for (const state of states) router.stateRegistry.register(state);
          // A refused transition is an expected outcome here.
          router.stateService.defaultErrorHandler(() => {});

          return router;
        };

        const { container } = serve(await drawWithRouter(makeLinkRouter, '/p'));
        const link = container.querySelector<HTMLAnchorElement>('.link')!;
        const router = makeLinkRouter();
        await settle(router, '/p');

        const going = router.stateService.go(target);
        const release = hydrateRoot(container, rootTemplate(router));
        await drain(container);

        // Armed, on the served node, and marking nothing before the outcome is known.
        expect(release).not.toBe(false);
        expect(container.querySelector('.link')).toBe(link);
        expect(link.getAttribute('href')).toBe(
          router.stateService.href(target),
        );
        expect(link.classList.contains('active')).toBe(false);
        expect(warn).not.toHaveBeenCalled();

        return { container, going, link, router, settleGate };
      };

      it('is marked once the transition lands, and unmarked by the next', async () => {
        const { container, going, link, router, settleGate } =
          await hydrateInFlight('p.quiet');

        settleGate();
        await going;
        await drain(container);
        expect(container.querySelector('.link')).toBe(link);
        expect(link.classList.contains('active')).toBe(true);

        await router.stateService.go('p');
        await drain(container);
        expect(link.classList.contains('active')).toBe(false);
      });

      it('is marked while parked by the state it landed on', async () => {
        const { container, going, link, router, settleGate } =
          await hydrateInFlight('p.child');

        settleGate();
        await going;
        await drain(container);
        expect(texts(container, '.leaf')).toEqual(['leaf']);
        expect(link.isConnected).toBe(false);
        expect(link.classList.contains('active')).toBe(true);

        await router.stateService.go('p');
        await drain(container);
        expect(container.querySelector('.link')).toBe(link);
        expect(link.classList.contains('active')).toBe(false);
      });

      it('is left alone when the transition fails', async () => {
        const { container, going, link, router, settleGate } =
          await hydrateInFlight('p.quiet');

        settleGate(new Error('refused'));
        await expect(going).rejects.toMatchObject({
          detail: { message: 'refused' },
        });
        await drain(container);

        expect(router.stateService.is('p')).toBe(true);
        expect(link.classList.contains('active')).toBe(false);
      });
    },
  );

  it('wakes only its own container when a waking element moves itself out of it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const moverRoot = (router: UIRouterLit): TemplateResult =>
      html`<self-mover></self-mover
        ><ui-router .uiRouter=${router}
          ><ui-view><p class="loading">loading</p></ui-view></ui-router
        >`;

    const { container } = serve(
      await draw(moverRoot, [UiViewRenderer], '/shell'),
    );

    const mover = container.querySelector('self-mover')!;
    const [view] = views(container);
    // Lit's own walk wakes what has a marker; the mover is left to the walk under test.
    expect(mover.hasAttribute('defer-hydration')).toBe(true);
    expect(view.hasAttribute('defer-hydration')).toBe(true);

    const bystander = document.createElement('div');
    bystander.innerHTML = '<i defer-hydration></i>';
    document.body.append(bystander);

    await bootAt(container, moverRoot, '/shell');

    expect(mover.parentNode).toBe(document.body);
    expect(bystander.querySelector('[defer-hydration]')).not.toBeNull();
    expect(isSlotless(view)).toBe(true);
    expect(container.querySelector('[defer-hydration]')).toBeNull();
  });

  it('peels one served: layer per boundary, so each of 3 nested levels hydrates its own fallback bindings', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const makeDeepRouter = (): UIRouterLit => {
      const router = installServerLocation(new UIRouterLit(), {
        urlConfig: { strict: false },
      });

      const states: LitStateDeclaration[] = [
        {
          name: 'g',
          url: '/g',
          component: () =>
            html`<h1>${'grand'}</h1>
              <ui-view
                ><em class="fb-g">${'fallback g'}</em>${uiViewSlot()}</ui-view
              >`,
        },
        {
          name: 'g.p',
          url: '/p',
          component: () =>
            html`<h2>${'parent'}</h2>
              <ui-view
                ><em class="fb-p">${'fallback p'}</em>${uiViewSlot()}</ui-view
              >`,
        },
        {
          name: 'g.p.c',
          url: '/c',
          component: () => html`<p class="deep-leaf">${'leaf'}</p>`,
        },
      ];

      for (const state of states) router.stateRegistry.register(state);

      return router;
    };

    const { container, stamp } = serve(
      await drawWithRouter(makeDeepRouter, '/g/p/c'),
    );

    const deepLeaf = container.querySelector('.deep-leaf');

    // One layer per boundary the server drew the leaf inside.
    expect(
      comments(container).some((data) =>
        data.startsWith('served:served:served:lit-part'),
      ),
    ).toBe(true);

    const result = await bootAt(
      container,
      rootTemplate,
      '/g/p/c',
      {},
      makeDeepRouter(),
    );

    expect(warn).not.toHaveBeenCalled();
    expect(result.outcome).toBe('adopted');
    expect([...result.views.values()].map((v) => v.outcome)).toEqual([
      'adopted',
      'adopted',
      'adopted',
    ]);
    // Only the two parked fallbacks left; `<ui-router>`'s own slot is the one arrival.
    expect(countRetained(stamp)).toMatchObject({ added: 1, removed: 2 });
    expect(container.querySelectorAll('.deep-leaf')).toHaveLength(1);
    expect(container.querySelectorAll('.deep-leaf')[0]).toBe(deepLeaf);
    expect(container.querySelectorAll('[defer-hydration]')).toHaveLength(0);
    expect(
      comments(container).filter((data) => data.startsWith('served:')),
    ).toEqual([]);

    await result.router.stateService.go('g.p');
    await drain(container);
    expect(container.querySelector('.deep-leaf')).toBeNull();
    expect(texts(container, '.fb-p')).toEqual(['fallback p']);
    expect(texts(container, '.fb-g')).toEqual([]);

    await result.router.stateService.go('g');
    await drain(container);
    expect(texts(container, '.fb-g')).toEqual(['fallback g']);
    expect(texts(container, '.fb-p')).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });
});
