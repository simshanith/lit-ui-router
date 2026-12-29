// `String` objects as page bodies, made by the real `hono/html`.
import { css, Style } from 'hono/css';
import { html, raw } from 'hono/html';
import { jsx } from 'hono/jsx';
import { Suspense } from 'hono/jsx/streaming';
import { HtmlEscapedCallbackPhase, resolveCallback } from 'hono/utils/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { html as serverHtml } from '@lit-labs/ssr';
import { html as litHtml, nothing, svg } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { until } from 'lit/directives/until.js';
import { UIRouterLit } from 'lit-ui-router';
import { installServerLocation } from 'ui-router-server/location';
import { describe, expect, it } from 'vitest';

import { hookHtml } from '../hook-html.js';
import { isString, stringOf } from '../predicates.js';
import { prerender } from '../prerender.js';
import type { PrerenderOptions } from '../prerender.js';
import { withoutSignature } from './markup.js';

type Hook = Pick<PrerenderOptions, 'template' | 'renderShell' | 'document'>;

/** Prerenders `/` through `hook` and returns the page written. */
const pageFrom = async (hook: Hook): Promise<string | undefined> => {
  const files = new Map<string, string>();
  const router = new UIRouterLit();
  installServerLocation(router);
  router.stateRegistry.register({ name: 'home', url: '/' });

  await prerender({
    mounts: { '/': { routes: [{ name: 'home', url: '/' }] } },
    router,
    outDir: 'dist',
    paths: ['/'],
    notFound: false,
    document: (body) => `<main>${body}</main>`,
    write: (file, body) => void files.set(file, body),
    ...hook,
  });

  return files.get('dist/index.html');
};

const unsafe = 'a & <b>';

const Late = async (): Promise<HtmlEscapedString> => {
  await Promise.resolve();

  return html`<b>late</b>`;
};

/** A page whose late content is still in `callbacks`. */
const suspended = async (): Promise<HtmlEscapedString> =>
  html`<div>${jsx(Suspense, { fallback: 'loading' }, jsx(Late, {}))}</div>`;

/** A page whose styles are still in `callbacks`. */
const styled = async (): Promise<HtmlEscapedString> => {
  const red = await css`
    color: red;
  `;

  return html`${Style({})}
    <p class="${red}">styled</p>`;
};

/** The call the docs name. */
const resolved = async (result: HtmlEscapedString): Promise<string> =>
  // oxlint-disable-next-line typescript/no-unnecessary-type-conversion -- typed as a string, but may be a `String` object
  String(
    await resolveCallback(
      result,
      HtmlEscapedCallbackPhase.Stringify,
      false,
      {},
    ),
  );

const UNRESOLVED =
  'lit-ui-router-ssr: a `String` object has unresolved content in its `callbacks`; resolve it before returning it';

describe('a String object as a page body', () => {
  it('is written from `template` as the text it holds, escaped once', async () => {
    const body = await html`<p>${unsafe}</p>`;

    // What makes the case: not a primitive, with fields of its own.
    expect(isString(body)).toBe(false);
    expect(body).toHaveProperty('isEscaped', true);
    expect(await pageFrom({ template: () => body })).toBe(
      '<main><p>a &amp; &lt;b&gt;</p></main>',
    );
  });

  it.each(['template', 'renderShell'] as const)(
    'is written from the promise `%s` returns',
    async (hook) => {
      const page = () => html`<p>${Promise.resolve(unsafe)}</p>`;

      expect(page()).toBeInstanceOf(Promise);
      expect(await pageFrom({ [hook]: page })).toBe(
        '<main><p>a &amp; &lt;b&gt;</p></main>',
      );
    },
  );

  it.each(['template', 'renderShell'] as const)(
    'rejects with the error the promise `%s` returns rejects with',
    async (hook) => {
      const page = () => html`<p>${Promise.reject(new Error('no copy'))}</p>`;

      await expect(pageFrom({ [hook]: page })).rejects.toThrow('no copy');
    },
  );

  it.each([
    ['raw', () => raw('<i>&amp;</i>'), '<i>&amp;</i>'],
    ['empty', () => html``, ''],
    ['outer whitespace', () => raw('\n <p>x</p> \n'), '\n <p>x</p> \n'],
    [
      'nested html',
      () => html`<p>${html`<b>${unsafe}</b>`}</p>`,
      '<p><b>a &amp; &lt;b&gt;</b></p>',
    ],
    [
      'an array of results',
      () => html`<p>${['<', '&'].map((x) => html`<b>${x}</b>`)}</p>`,
      '<p><b>&lt;</b><b>&amp;</b></p>',
    ],
    [
      'an array of promised results',
      () => {
        const items = ['<', '&'].map((x) => html`<b>${Promise.resolve(x)}</b>`);

        return html`<p>${items}</p>`;
      },
      '<p><b>&lt;</b><b>&amp;</b></p>',
    ],
    [
      'raw beside text and jsx',
      () => html`${raw('<hr>')}${unsafe}${jsx('p', {}, unsafe)}`,
      '<hr>a &amp; &lt;b&gt;<p>a &amp; &lt;b&gt;</p>',
    ],
  ])('writes %s unchanged', async (_label, make, expected) => {
    const body = await make();

    expect(await pageFrom({ template: () => body })).toBe(
      `<main>${expected}</main>`,
    );
  });

  it('rejects one with unresolved Suspense content', async () => {
    const body = await suspended();

    await expect(pageFrom({ template: () => body })).rejects.toThrow(
      UNRESOLVED,
    );
    await expect(pageFrom({ template: suspended })).rejects.toThrow(UNRESOLVED);
    await expect(pageFrom({ renderShell: suspended })).rejects.toThrow(
      UNRESOLVED,
    );
  });

  it('rejects one whose hono/css styles are unresolved', async () => {
    const body = await styled();

    await expect(pageFrom({ template: () => body })).rejects.toThrow(
      UNRESOLVED,
    );
  });

  it('writes the late content of one passed through resolveCallback', async () => {
    const body = await resolved(await suspended());

    expect(await pageFrom({ template: () => body })).toBe(
      '<main><div><b>late</b></div></main>',
    );
  });

  it('writes the styles of one passed through resolveCallback', async () => {
    const body = await resolved(await styled());

    expect(await pageFrom({ template: () => body })).toMatch(
      /^<main><style id="hono-css">\.(css-\d+)\{color:red\}<\/style>\s*<p class="\1">styled<\/p><\/main>$/,
    );
  });

  // hono hands these back as `String` objects that still have callbacks.
  it.each([
    [
      'a Style with no class',
      () => html`${Style({})}<b>x</b>`,
      '<style id="hono-css"></style><b>x</b>',
    ],
    [
      'a title beside an async component',
      () => html`${jsx('div', {}, jsx('title', {}, 'T'), jsx(Late, {}))}`,
      '<div><title>T</title><b>late</b></div>',
    ],
  ])(
    'needs String() around resolveCallback for %s',
    async (_label, make, expected) => {
      const bare = async () =>
        resolveCallback(
          await make(),
          HtmlEscapedCallbackPhase.Stringify,
          false,
          {},
        );

      await expect(pageFrom({ template: bare })).rejects.toThrow(UNRESOLVED);
      expect(
        await pageFrom({ template: async () => resolved(await make()) }),
      ).toBe(`<main>${expected}</main>`);
    },
  );

  it('rejects an unresolved one nested in another html', async () => {
    const body = await html`<p>${await suspended()}</p>`;

    await expect(pageFrom({ template: () => body })).rejects.toThrow(
      UNRESOLVED,
    );
  });

  it.each([
    ['raw', async () => raw(await suspended())],
    ['a JSX element', async () => html`${jsx('p', {}, await suspended())}`],
  ])('writes the fallback of one hidden in %s', async (_label, make) => {
    const page = await pageFrom({ renderShell: make });

    expect(page).toContain('loading');
    expect(page).not.toContain('<b>late</b>');
  });

  it('leaves any other object to the lit render', async () => {
    const other = { toString: () => 'text' };

    const page = await pageFrom({
      // @ts-expect-error neither a template nor a string, as an untyped caller may return
      template: () => other,
    });

    expect(page).toContain('data-lit-ui-router-ssr');
  });
});

/** Prerenders `/`, `/about` and the 404 document through `document`; returns the files written and the server's result. */
const siteFrom = async (
  document: PrerenderOptions['document'],
  paths = ['/', '/about'],
) => {
  const files = new Map<string, string>();
  const router = new UIRouterLit();
  installServerLocation(router);

  const routes = [
    { name: 'home', url: '/' },
    { name: 'about', url: '/about' },
    { name: 'notFound' },
  ];

  for (const route of routes) router.stateRegistry.register(route);
  router.urlService.rules.otherwise({ state: 'notFound' });

  const result = await prerender({
    mounts: { '/': { routes, otherwise: { state: 'notFound' } } },
    router,
    outDir: 'dist',
    paths,
    template: ({ globals }) => `<h1>${globals.current.name}</h1>`,
    document,
    write: (file, body) => void files.set(file, body),
  });

  return { files, result };
};

describe('a String object from `document`', () => {
  const written = new Map([
    ['dist/index.html', '<main><h1>home</h1>a &amp; &lt;b&gt;</main>'],
    ['dist/about/index.html', '<main><h1>about</h1>a &amp; &lt;b&gt;</main>'],
    ['dist/404.html', '<main><h1>notFound</h1>a &amp; &lt;b&gt;</main>'],
  ]);

  it.each<[string, PrerenderOptions['document']]>([
    ['a result', (body) => html`<main>${raw(body)}${unsafe}</main>`],
    [
      'a promised result',
      (body) => html`<main>${raw(body)}${Promise.resolve(unsafe)}</main>`,
    ],
  ])(
    'is written as its text on each page and the 404 document: %s',
    async (_label, document) => {
      const { files, result } = await siteFrom(document);

      expect(files).toEqual(written);
      expect([...files.values()].every(isString)).toBe(true);
      expect(result.rules).toEqual([]);
    },
  );

  it.each([
    ['string', ''],
    ['result', raw('')],
  ])('writes an empty page for an empty %s', async (_label, empty) => {
    const { files } = await siteFrom(() => empty, ['/']);

    expect(files.get('dist/index.html')).toBe('');
  });

  it('is written as a page even with the fields of a redirect', async () => {
    const page = Object.assign(raw('page'), {
      location: '/elsewhere',
      status: 301,
    });

    const { files, result } = await siteFrom(() => page, ['/']);

    expect(files.get('dist/index.html')).toBe('page');
    expect(result.rules).toEqual([]);
  });

  it.each([
    ['Suspense content', suspended],
    ['hono/css styles', styled],
  ])(
    'rejects one with unresolved %s, naming the hook and the page',
    async (_label, unresolved) => {
      await expect(siteFrom(unresolved, ['/about'])).rejects.toMatchObject({
        message: `prerender: \`document\` returned unresolved content for '/about' (about/index.html): ${UNRESOLVED}`,
        cause: { message: UNRESOLVED },
      });
    },
  );

  it('rejects an unresolved one from the 404 document, naming its file', async () => {
    await expect(
      siteFrom((body, { file }) => (file === '404.html' ? suspended() : body)),
    ).rejects.toThrow(
      /^prerender: `document` returned unresolved content for '\/.+' \(404\.html\): /,
    );
  });

  it.each([
    ['raw', async () => raw(await suspended())],
    ['a JSX element', async () => html`${jsx('p', {}, await suspended())}`],
  ])('writes the fallback of one hidden in %s', async (_label, document) => {
    const { files } = await siteFrom(document, ['/']);

    expect(files.get('dist/index.html')).toContain('loading');
    expect(files.get('dist/index.html')).not.toContain('<b>late</b>');
  });

  it('leaves a redirect object to the server', async () => {
    const redirect = { location: '/elsewhere', status: 301 };

    const { files, result } = await siteFrom(
      // @ts-expect-error not in the hook's type, but the server takes it for a redirect
      (body, { path }) => (path === '/about' ? redirect : body),
    );

    expect([...files.keys()]).toEqual([
      'dist/index.html',
      'dist/404.html',
      'dist/_redirects',
    ]);
    expect(result.rules).toEqual([
      { from: '/about', to: '/elsewhere', status: 301 },
      { from: '/about/', to: '/elsewhere', status: 301 },
    ]);
  });
});

describe('a redirect from `document` whose location is a String object', () => {
  it('is left to the server', async () => {
    const redirect = { location: raw('/elsewhere'), status: 302 };

    const { files } = await siteFrom(
      // @ts-expect-error not in the hook's type, but the server takes it for a redirect
      (body, { path }) => (path === '/about' ? redirect : body),
    );

    expect(files.get('dist/_redirects')).toBe(
      '/about /elsewhere 302\n/about/ /elsewhere 302\n',
    );
  });
});

describe('stringOf', () => {
  it('returns the primitive of a string, a String object or a subclass with fields', () => {
    class Tagged extends String {
      readonly isEscaped = true;
      readonly callbacks: unknown[] = [];
    }

    expect(stringOf('text')).toBe('text');
    expect(stringOf('')).toBe('');
    expect(stringOf(raw('text'))).toBe('text');
    expect(stringOf(new Tagged('text'))).toBe('text');
  });

  it('returns undefined for anything else', () => {
    for (const value of [undefined, null, 7, ['a'], {}, { callbacks: [1] }])
      expect(stringOf(value)).toBeUndefined();
  });

  it('throws for non-empty callbacks only', async () => {
    // An awaited result has the key, empty.
    const settled = await html`<p>${Promise.resolve('x')}</p>`;

    expect(settled.callbacks).toEqual([]);
    expect(stringOf(settled)).toBe('<p>x</p>');
    expect(() => stringOf(raw('x', [() => Promise.resolve('late')]))).toThrow(
      UNRESOLVED,
    );
  });
});

describe('hookHtml', () => {
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a hook's return, which no type checks in a prerender script
  const read = (value: unknown) =>
    hookHtml('hook', value, { path: '/', file: 'index.html' });

  // The workspace server may take a `String` object itself; the published floor does not.
  class Tagged extends String {}

  it.each([
    ['a result', () => html`<p>${unsafe}</p>`, '<p>a &amp; &lt;b&gt;</p>'],
    [
      'an awaited promised result',
      () => html`<p>${Promise.resolve(unsafe)}</p>`,
      '<p>a &amp; &lt;b&gt;</p>',
    ],
    ['an empty String object', () => raw(''), ''],
    ['a String subclass', () => new Tagged('page'), 'page'],
  ])('returns a primitive for %s', async (_label, make, expected) => {
    const returned = await make();

    expect(isString(returned)).toBe(false);

    // `toBe` tells a primitive from a String object of the same text.
    expect(await read(returned)).toBe(expected);
    expect(isString(await read(returned))).toBe(true);
  });

  it('stringifies a hono/jsx element, its callbacks still checked', async () => {
    expect(await read(jsx('p', {}, unsafe))).toBe('<p>a &amp; &lt;b&gt;</p>');
    expect(await read(jsx(Late, {}))).toBe('<b>late</b>');
    await expect(
      read(jsx(Suspense, { fallback: 'loading' }, jsx(Late, {}))),
    ).rejects.toThrow(UNRESOLVED);
  });

  it.each([
    ['no tag or props', { isEscaped: true, toString: (): string => 'text' }],
    [
      'no isEscaped',
      { tag: 'p', props: {}, key: undefined, toString: (): string => 'text' },
    ],
    ['a tag and props, and no key', { tag: 'p', props: {} }],
    ['a redirect', { location: '/elsewhere', status: 301 }],
    ['a Lit template', litHtml`<p>x</p>`],
    ['null', null],
  ])('leaves an object with %s to its caller', async (_label, value) => {
    expect(await read(value)).toBeUndefined();
  });
});

describe('a hono value inside a lit template, as an unsafeHTML string', () => {
  /** Runs `make`'s value through `textOf` into a template; returns what its `<main>` holds. */
  const inside = async (
    textOf: (value: HtmlEscapedString) => Promise<string>,
    make: () => HtmlEscapedString | Promise<HtmlEscapedString>,
  ): Promise<string> => {
    const page = await pageFrom({
      document: undefined,
      template: async () =>
        litHtml`<main>${unsafeHTML(await textOf(await make()))}</main>`,
    });

    return withoutSignature(page!).replace(/<!--.*?-->/g, '');
  };

  const content = '<main><div><b>late</b></div></main>';

  it('is written once, with its late content, by the call the docs name', async () => {
    expect(await inside(resolved, suspended)).toBe(content);
    expect(await inside(resolved, () => html`<p>${unsafe}</p>`)).toBe(
      '<main><p>a &amp; &lt;b&gt;</p></main>',
    );
  });

  it('is written with its fallback, and no error, without that call', async () => {
    const page = await inside(
      (value) => Promise.resolve(value.toString()),
      suspended,
    );

    expect(page).toContain('loading');
    expect(page).not.toContain('<b>late</b>');
  });
});

describe('an object with some of the members of a hono/jsx element', () => {
  const fields = { tag: 'p', props: {}, isEscaped: true };

  it.each([
    [
      'a `toStringToBuffer` that is no method',
      { ...fields, toStringToBuffer: true, toString: (): string => '<i>' },
    ],
    [
      'no `toString` of its own',
      { ...fields, toStringToBuffer: (): void => {} },
    ],
  ])('is refused with %s', async (_label, value) => {
    await expect(
      hookHtml('hook', value, { path: '/', file: 'index.html' }),
    ).rejects.toThrow(
      'hook returned an object that looks like a `hono/jsx` element',
    );
  });
});

describe('a value that holds no html', () => {
  // Each output as it was before arrays of hono html were refused.
  it.each<[string, unknown, string]>([
    [
      'an array of templates',
      [litHtml`<i>a</i>`, [litHtml`<b>b</b>`]],
      '<!--lit-part--><!--lit-part 0qRVfBzxcXw=--><i>a</i><!--/lit-part--><!--lit-part--><!--lit-part 2aRVfLQwcHw=--><b>b</b><!--/lit-part--><!--/lit-part--><!--/lit-part-->',
    ],
    [
      'an array of strings',
      ['<', 'b'],
      '<!--lit-part--><!--lit-part-->&lt;<!--/lit-part--><!--lit-part-->b<!--/lit-part--><!--/lit-part-->',
    ],
    [
      'an array holding a bare String object',
      [Object('<')],
      '<!--lit-part--><!--lit-part--><!--lit-part-->&lt;<!--/lit-part--><!--/lit-part--><!--/lit-part-->',
    ],
    [
      'an array holding until(promise, text)',
      [until(Promise.resolve('late'), 'now')],
      '<!--lit-part--><!--lit-part-->now<!--/lit-part--><!--/lit-part-->',
    ],
    [
      'an array holding until(promise)',
      [until(Promise.resolve('late'))],
      '<!--lit-part--><!--lit-part--><!--/lit-part--><!--/lit-part-->',
    ],
    [
      'an array holding nothing and null',
      [nothing, null],
      '<!--lit-part--><!--lit-part--><!--/lit-part--><!--lit-part--><!--/lit-part--><!--/lit-part-->',
    ],
    ['an empty array', [], '<!--lit-part--><!--/lit-part-->'],
    [
      'unsafeHTML()',
      unsafeHTML('<b>x</b>'),
      '<!--lit-part 2aRVfK6ccHw=--><b>x</b><!--/lit-part-->',
    ],
    [
      'repeat()',
      repeat(['a'], (letter) => litHtml`<i>${letter}</i>`),
      '<!--lit-part--><!--lit-part 0qRVfP1bhws=--><i><!--lit-part-->a<!--/lit-part--></i><!--/lit-part--><!--/lit-part-->',
    ],
    ['nothing', nothing, '<!--lit-part--><!--/lit-part-->'],
    ['null', null, '<!--lit-part--><!--/lit-part-->'],
    ['undefined', undefined, '<!--lit-part--><!--/lit-part-->'],
    [
      'an svg template',
      svg`<circle r="1"></circle>`,
      '<!--lit-part G5rCeCoXYAg=--><circle r="1"></circle><!--/lit-part-->',
    ],
    [
      'a server-only template',
      serverHtml`<p>${unsafe}</p>`,
      '<p>a &amp; &lt;b&gt;</p>',
    ],
    ['7', 7, '<!--lit-part-->7<!--/lit-part-->'],
  ])('still renders %s from a body hook', async (_label, value, expected) => {
    for (const hook of ['template', 'renderShell'] as const) {
      const page = await pageFrom({
        document: undefined,
        // SAFETY: the values the types refuse, as an untyped caller may return.
        [hook]: () => value as string,
      });

      expect(withoutSignature(page!)).toBe(expected);
    }
  });

  it.each<[string, unknown]>([
    ['a Lit template', litHtml`<p>x</p>`],
    ['null', null],
    ['undefined', undefined],
    ['7', 7],
    ['an array of strings', ['x']],
    ['a location that is no string', { location: 7 }],
    [
      'a `URL` location',
      { location: new URL('https://example.com/x'), status: 302 },
    ],
  ])('names the page for %s from `document`', async (_label, value) => {
    await expect(
      // SAFETY: as above.
      siteFrom(() => value as string, ['/about']),
    ).rejects.toThrow(
      "prerender: `document` returned something other than a string for '/about' (about/index.html); return the page's html as a string",
    );
  });
});
