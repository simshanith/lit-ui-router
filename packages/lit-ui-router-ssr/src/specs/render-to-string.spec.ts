import { describe, expect, it, vi } from 'vitest';
import { html as serverHtml, LitElementRenderer } from '@lit-labs/ssr';
import { getByRole } from '@testing-library/dom';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';
import {
  element,
  parseMarkup,
  shadowRoot,
  text,
} from '@tools/lit-test-env/ssr-tree.ts';
import { html as honoHtml, raw } from 'hono/html';
import { jsx } from 'hono/jsx';
import { jsx as domJsx } from 'hono/jsx/dom/jsx-runtime';
import { Suspense } from 'hono/jsx/streaming';
import { html, LitElement, noChange, nothing, svg } from 'lit';
import type { TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { srefHref, UIRouterLit } from 'lit-ui-router';
import {
  RouterContextRequestEvent,
  requestRouter,
} from 'lit-ui-router/context';
import { installServerLocation } from 'ui-router-server/location';
import { dehydrate, settle } from 'ui-router-server/ssr';

import type { HydrationSignature } from '../client.js';
import { prerender } from '../prerender.js';
import type { FileWriter } from '../prerender.js';
import { renderToString } from '../render.js';
import { signatureText, withoutSignature } from './markup.js';

// `deps: []`, since core reads a bare function's dependencies from its source.
const resolved = <T>(token: string, resolveFn: () => T) => ({
  token,
  resolveFn,
  deps: [],
});

/** A router over `home`, `sheet` and a `plate` whose resolves take a string and a `Date`. */
const plateRouter = (): UIRouterLit => {
  const router = new UIRouterLit();
  installServerLocation(router, { urlConfig: { strict: false } });
  router.stateRegistry.register({ name: 'home', url: '/' });
  router.stateRegistry.register({ name: 'sheet', url: '/sheet/:num' });
  router.stateRegistry.register({
    name: 'plate',
    url: '/plate/:num',
    resolve: [
      resolved('title', () => 'Plate 7B'),
      resolved('when', () => new Date(0)),
    ],
  });

  return router;
};

/** A router settled on `path`. */
const settled = async (path: string): Promise<UIRouterLit> => {
  const router = plateRouter();
  await settle(router, path);

  return router;
};

const page = (): TemplateResult =>
  html`<main><a href=${srefHref('sheet', { num: '7B' })}>7B</a></main>`;

const signatureIn = (markup: string): HydrationSignature =>
  JSON.parse(signatureText(markup));

class RootProbe extends LitElement {
  override render(): TemplateResult {
    const router = requestRouter(this);

    return html`<span>${router ? router.globals.current.name : 'none'}</span>`;
  }
}

customElements.define('root-probe', RootProbe);

describe('renderToString', () => {
  it('writes the bytes prerender() writes for the same path', async () => {
    const files = new Map<string, string>();
    const write: FileWriter = (file, body) => void files.set(file, body);
    const prerendered = plateRouter();

    await prerender({
      mounts: {
        '/': {
          routes: [{ name: 'plate', url: '/plate/:num' }],
          config: { strict: false },
        },
      },
      router: prerendered,
      outDir: 'dist',
      paths: ['/plate/7B'],
      notFound: false,
      dehydrate: {},
      write,
      renderShell: async (_verdict, { subpath }) => {
        await settle(prerendered, subpath);

        return page();
      },
    });

    const { html: markup } = renderToString(page(), {
      router: await settled('/plate/7B'),
      dehydrate: {},
    });

    expect(markup).toBe(files.get('dist/plate/7B/index.html'));
  });

  it('opens on the signature of the state the router stands on, then the render', async () => {
    const { html: markup, payload } = renderToString(page(), {
      router: await settled('/sheet/9'),
    });

    expect(signatureIn(markup)).toEqual({
      version: expect.any(String),
      state: 'sheet',
      params: { num: '9' },
      views: [],
    });
    expect(
      getByRole(parseHtml(markup).body, 'link', { name: '7B' }).getAttribute(
        'href',
      ),
    ).toBe('/sheet/7B');
    expect(payload).toBeUndefined();
  });

  it('answers a context-request at the root during the render, and removes the provider after', async () => {
    const root = new EventTarget();
    const router = await settled('/');

    const { html: markup } = renderToString(html`<root-probe></root-probe>`, {
      router,
      root,
      elementRenderers: [LitElementRenderer],
    });

    const probe = element(parseMarkup(markup), 'root-probe');

    expect(text(element(shadowRoot(probe), 'span'))).toBe('home');

    let answered: UIRouterLit | undefined;
    root.dispatchEvent(
      new RouterContextRequestEvent((value) => (answered = value)),
    );
    expect(answered).toBeUndefined();
  });

  it('draws the payload dehydrate draws for the landed transition, and reports it', async () => {
    const router = await settled('/plate/7B');

    const { html: markup, payload } = renderToString(page(), {
      router,
      dehydrate: {},
    });

    expect(signatureIn(markup)).toMatchObject({
      state: 'plate',
      resolves: { plate: { title: 'Plate 7B' } },
    });
    expect(payload).toEqual({
      bytes: expect.any(Number),
      unserializable: [{ state: 'plate', token: 'when' }],
    });
  });

  it('carries a payload drawn by hand, reported by its bytes alone', async () => {
    const router = await settled('/plate/7B');
    const landed = router.globals.successfulTransitions.peekTail();

    const byHand = renderToString(page(), {
      router,
      payload: dehydrate(landed, {}).payload,
    });

    const built = renderToString(page(), { router, dehydrate: {} });

    expect(byHand.html).toBe(built.html);
    expect(byHand.payload).toEqual({ bytes: built.payload!.bytes });
  });

  it('throws when both dehydrate and payload are passed', async () => {
    const router = await settled('/plate/7B');
    const landed = router.globals.successfulTransitions.peekTail();

    expect(() =>
      renderToString(page(), {
        router,
        dehydrate: {},
        payload: dehydrate(landed, {}).payload,
      }),
    ).toThrow('pass `dehydrate` or `payload`, not both');
  });

  it('warns once per process when the current registry has no <ui-view>', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('customElements', new CustomElementRegistry());
    vi.resetModules();
    const fresh = await import('../render.js');
    const router = await settled('/');

    fresh.renderToString(page(), { router });
    fresh.renderToString(page(), { router });

    expect(
      warn.mock.calls.filter(([message]) =>
        String(message).includes('<ui-view> is not defined'),
      ),
    ).toHaveLength(1);
    vi.unstubAllGlobals();
    warn.mockRestore();
  });
});

describe('what renderToString takes', () => {
  /** The markup of `value`, which an untyped caller may pass. */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- as above
  const markupOf = async (value: unknown): Promise<string> =>
    withoutSignature(
      // SAFETY: the values the types refuse are the cases here.
      renderToString(value as TemplateResult, { router: await settled('/') })
        .html,
    );

  it.each([
    ['a string', '<p>x</p>'],
    ['a string', ''],
    ['a `String` object', raw('<p>x</p>')],
    ['a `String` object', honoHtml`<p>${'x'}</p>`],
    ['a `hono/jsx` element', jsx('p', {}, 'x')],
    ['a `hono/jsx` element', jsx(() => Promise.resolve(jsx('p', {}, 'x')), {})],
    ['a `hono/jsx` element', jsx(Suspense, { fallback: 'loading' }, 'x')],
  ])('refuses %s: %o', async (what, value) => {
    await expect(markupOf(value)).rejects.toThrow(
      `renderToString: pass a lit template, not ${what}; html you already have needs no render`,
    );
  });

  it.each([
    ['a lit template', Promise.resolve(html`<p>x</p>`)],
    ['an `html` result', honoHtml`<p>${Promise.resolve('x')}</p>`],
    ['a string', Promise.resolve('<p>x</p>')],
    ['a lit template, as a thenable', { then: () => html`<p>x</p>` }],
  ])('refuses a promise of %s', async (_label, value) => {
    await expect(markupOf(value)).rejects.toThrow(
      'renderToString: pass a lit template, not a promise; await it and pass the template',
    );
  });

  it('refuses a `hono/jsx/dom` element, which has no html', async () => {
    await expect(markupOf(domJsx('p', { children: 'x' }))).rejects.toThrow(
      'renderToString: pass a lit template, not a `hono/jsx/dom` element; it has no html to write',
    );
  });

  it.each([
    [
      'with its own toString',
      { tag: 'p', props: {}, isEscaped: true, toString: (): string => '<i>' },
    ],
    ['spread from one', Object.assign({}, jsx('p', {}, 'x'))],
  ])('refuses a `hono/jsx` look-alike %s', async (_label, value) => {
    await expect(markupOf(value)).rejects.toThrow(
      'renderToString: pass a lit template, not an object that looks like a `hono/jsx` element; lit would write it as text',
    );
  });

  // Each output as it was before the refusals above.
  it.each<[string, unknown, string]>([
    [
      'an array of templates',
      [html`<i>a</i>`, html`<b>b</b>`],
      '<!--lit-part--><!--lit-part 0qRVfBzxcXw=--><i>a</i><!--/lit-part--><!--lit-part 2aRVfLQwcHw=--><b>b</b><!--/lit-part--><!--/lit-part-->',
    ],
    [
      'an array of strings',
      ['<', 'b'],
      '<!--lit-part--><!--lit-part-->&lt;<!--/lit-part--><!--lit-part-->b<!--/lit-part--><!--/lit-part-->',
    ],
    [
      'unsafeHTML()',
      unsafeHTML('<b>x</b>'),
      '<!--lit-part 2aRVfK6ccHw=--><b>x</b><!--/lit-part-->',
    ],
    [
      'repeat()',
      repeat(['a', 'b'], (letter) => html`<i>${letter}</i>`),
      '<!--lit-part--><!--lit-part 0qRVfP1bhws=--><i><!--lit-part-->a<!--/lit-part--></i><!--/lit-part--><!--lit-part 0qRVfP1bhws=--><i><!--lit-part-->b<!--/lit-part--></i><!--/lit-part--><!--/lit-part-->',
    ],
    ['nothing', nothing, '<!--lit-part--><!--/lit-part-->'],
    ['noChange', noChange, '<!--lit-part--><!--/lit-part-->'],
    ['null', null, '<!--lit-part--><!--/lit-part-->'],
    ['undefined', undefined, '<!--lit-part--><!--/lit-part-->'],
    [
      'an svg template',
      svg`<circle r="1"></circle>`,
      '<!--lit-part G5rCeCoXYAg=--><circle r="1"></circle><!--/lit-part-->',
    ],
    [
      'a server-only template',
      serverHtml`<p>${'a & b'}</p>`,
      '<p>a &amp; b</p>',
    ],
    ['7', 7, '<!--lit-part-->7<!--/lit-part-->'],
    ['0', 0, '<!--lit-part-->0<!--/lit-part-->'],
    ['true', true, '<!--lit-part-->true<!--/lit-part-->'],
    ['false', false, '<!--lit-part-->false<!--/lit-part-->'],
    ['a plain object', {}, '<!--lit-part-->[object Object]<!--/lit-part-->'],
    [
      'an object whose `then` is no method',
      { then: 'later' },
      '<!--lit-part-->[object Object]<!--/lit-part-->',
    ],
    [
      'an object with a tag and props, and no key',
      { tag: 'p', props: {} },
      '<!--lit-part-->[object Object]<!--/lit-part-->',
    ],
    [
      'an object with its own toString',
      { tag: 'p', props: {}, toString: (): string => '<i>' },
      '<!--lit-part-->&lt;i&gt;<!--/lit-part-->',
    ],
  ])('still renders %s', async (_label, value, expected) => {
    expect(await markupOf(value)).toBe(expected);
  });
});
