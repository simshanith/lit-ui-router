import { parseHtml } from '@tools/lit-test-env/parse-html.ts';
import { html, raw } from 'hono/html';
import { jsx } from 'hono/jsx';
import { Suspense } from 'hono/jsx/streaming';
import type { HtmlEscapedString } from 'hono/utils/html';
import { UIRouterLit } from 'lit-ui-router';
import { installServerLocation } from 'ui-router-server/location';
import { describe, expect, it, vi } from 'vitest';

import type { FileWriter } from '../prerender.js';
import { definePrerender } from '../vite.js';
import type { PrerenderScriptOptions } from '../vite.js';
import { withoutSignature } from './markup.js';

const SHELL =
  '<!doctype html><html><head><title>shell</title></head><body><div id="app"><!--app--></div><script type="module" src="/assets/main.js"></script></body></html>';

/** Runs a definePrerender entry over `shellHtml`, for `/` unless overridden, and returns the written files. */
const run = async (
  shellHtml: string,
  overrides: Partial<PrerenderScriptOptions> = {},
): Promise<Map<string, string>> => {
  const files = new Map<string, string>();
  const write: FileWriter = (file, text) => void files.set(file, text);
  const router = new UIRouterLit();
  installServerLocation(router);
  router.stateRegistry.register({ name: 'home', url: '/' });

  const entry = definePrerender(() => ({
    mounts: { '/': { routes: [{ name: 'home', url: '/' }] } },
    router,
    paths: ['/'],
    notFound: false,
    renderShell: () => '<p>page $& $1</p>',
    ...overrides,
  }));

  await entry({ outDir: 'dist', base: '/', shellHtml, write });

  return files;
};

/** The index.html a {@link run} writes. */
const build = async (
  shellHtml: string,
  overrides: Partial<PrerenderScriptOptions> = {},
): Promise<string | undefined> =>
  (await run(shellHtml, overrides)).get('dist/index.html');

const MARKERLESS = SHELL.replace('<!--app-->', '');

describe("definePrerender's default document", () => {
  it('puts the body in place of the shell’s <!--app--> marker, verbatim', async () => {
    const written = parseHtml(withoutSignature((await build(SHELL))!));

    expect(written.title).toBe('shell');
    // the mount point has no role, so it's found by id
    expect(written.querySelector('#app')?.innerHTML).toBe(
      '<p>page $&amp; $1</p>',
    );
    expect(
      written.querySelector('script[src="/assets/main.js"]'),
    ).not.toBeNull();
  });

  it('puts a string `template` returns at the marker, with no signature', async () => {
    const page = await build(SHELL, {
      renderShell: undefined,
      template: (router) => `<p>${router.globals.current.name}</p>`,
    });

    expect(page).toBe(SHELL.replace('<!--app-->', '<p>home</p>'));
  });

  it('empties the marker for an empty string', async () => {
    const page = await build(SHELL, { renderShell: () => '' });

    expect(page).toBe(SHELL.replace('<!--app-->', ''));
  });

  it('fills the first marker only', async () => {
    const page = await build(
      SHELL.replace('</body>', '<template><!--app--></template></body>'),
    );

    expect(page).toContain('<template><!--app--></template>');
  });

  it('throws at the first shell page, naming the marker, when the shell has none', async () => {
    await expect(build(MARKERLESS)).rejects.toThrow(
      "definePrerender: the built index.html has no <!--app--> marker; put <!--app--> where each page's body goes, or return a `document` hook",
    );
  });

  it('needs no marker for a run that writes no shell page', async () => {
    const files = await run(MARKERLESS, {
      mounts: {
        '/': {
          routes: [
            { name: 'home', url: '/' },
            { name: 'legacy', url: '/legacy', redirectTo: 'home' },
          ],
        },
      },
      paths: ['/legacy'],
    });

    expect([...files.keys()]).toEqual(['dist/_redirects']);
    expect(files.get('dist/_redirects')).toBe(
      '/legacy / 302\n/legacy/ / 302\n',
    );
  });

  it('gives way to a document hook, which needs no marker', async () => {
    const page = await build('<html><body><main></main></body></html>', {
      document: (body) => `<main>${body}</main>`,
    });

    expect(page).toBe('<main><p>page $& $1</p></main>');
  });
});

describe("definePrerender's head hook", () => {
  const HEADED = SHELL.replace('<title>shell</title>', '<!--head-->');

  const pages = {
    mounts: {
      '/': {
        routes: [
          { name: 'home', url: '/' },
          { name: 'about', url: '/about' },
          { name: 'notFound' },
        ],
        otherwise: { state: 'notFound' },
      },
    },
    paths: ['/', '/about'],
    notFound: undefined,
    renderShell: undefined,
    template: (router) => `<p>${router.globals.current.name}</p>`,
  } satisfies Partial<PrerenderScriptOptions>;

  /** A router standing up every state of {@link pages}. */
  const pagesRouter = (): UIRouterLit => {
    const router = new UIRouterLit();
    installServerLocation(router);
    router.stateRegistry.register({ name: 'home', url: '/' });
    router.stateRegistry.register({ name: 'about', url: '/about' });
    router.stateRegistry.register({ name: 'notFound' });
    router.urlService.rules.otherwise({ state: 'notFound' });

    return router;
  };

  it('fills each page’s marker from the settled router and the page’s context, the 404 document included', async () => {
    const router = pagesRouter();

    const files = await run(HEADED, {
      ...pages,
      router,
      head: ({ file }, settled) =>
        `<title>${settled.globals.current.name}</title><meta name="file" content="${file}">`,
    });

    const read = ['index.html', 'about/index.html', '404.html'].map((file) => {
      const written = parseHtml(files.get(`dist/${file}`)!);

      return [
        written.title,
        written.head.querySelector<HTMLMetaElement>('meta[name="file"]')
          ?.content,
        written.querySelector('#app')?.textContent,
      ];
    });

    expect(read).toEqual([
      ['home', 'index.html', 'home'],
      ['about', 'about/index.html', 'about'],
      ['notFound', '404.html', 'notFound'],
    ]);
  });

  it('hands the hook the script’s own router', async () => {
    const router = pagesRouter();
    const head = vi.fn(() => '');

    await run(HEADED, {
      ...pages,
      router,
      paths: ['/'],
      head,
      notFound: false,
    });

    expect(head).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ path: '/', subpath: '', file: 'index.html' }),
      router,
    );
  });

  it('writes the html verbatim and awaits a promise of it', async () => {
    const page = await build(HEADED, {
      head: () => Promise.resolve('<title>$& $1</title>'),
    });

    expect(page).toBe(
      HEADED.replace('<!--head-->', () => '<title>$& $1</title>').replace(
        '<!--app-->',
        () => '<p>page $& $1</p>',
      ),
    );
  });

  it.each([
    ['a string', '\n <title>x</title> \n'],
    ['a String object', raw('\n <title>x</title> \n')],
  ])('writes the text of %s untrimmed', async (_, text) => {
    expect(await build(HEADED, { head: () => text })).toContain(
      '<head>\n <title>x</title> \n</head>',
    );
  });

  it('leaves a marker inside a page’s own html alone', async () => {
    const page = await build(HEADED, {
      renderShell: () => '<p><!--head--><!--app--></p>',
      head: () => '<meta content="<!--app--><!--head-->">',
    });

    expect(page).toBe(
      '<!doctype html><html><head><meta content="<!--app--><!--head-->"></head><body><div id="app"><p><!--head--><!--app--></p></div><script type="module" src="/assets/main.js"></script></body></html>',
    );
  });

  it('fills a <!--head--> marker that follows <!--app-->', async () => {
    const page = await build('<main><!--app--></main><!--head-->|<!--head-->', {
      renderShell: () => 'body',
      head: () => 'head',
    });

    expect(page).toBe('<main>body</main>head|<!--head-->');
  });

  it('leaves the marker in place without the hook', async () => {
    expect(await build(HEADED)).toContain('<head><!--head--></head>');
  });

  it('throws at the first shell page, naming the marker, when the shell has none', async () => {
    await expect(build(SHELL, { head: () => '' })).rejects.toThrow(
      "definePrerender: the built index.html has no <!--head--> marker; put <!--head--> where each page's `head` html goes, or leave out `head`",
    );
  });

  it.each<[string, unknown]>([
    ['undefined', undefined],
    ['null', null],
    ['an object', { title: 'home' }],
    ['a number', 7],
    ['a promise of a number', Promise.resolve(7)],
  ])('throws, naming the page, when the hook returns %s', async (_, value) => {
    // SAFETY: Vite runs a script without type-checking it, so the hook can return any value.
    const head = () => value as string;

    await expect(build(HEADED, { head })).rejects.toThrow(
      "definePrerender: `head` returned something other than a string for '/' (index.html); return the page's head html, or '' for none",
    );
  });

  const unsafe = 'a & <b>';

  const Late = async (): Promise<HtmlEscapedString> => {
    await Promise.resolve();

    return html`<title>late</title>`;
  };

  it.each<[string, PrerenderScriptOptions['head'], string]>([
    [
      'html',
      () => html`<title>${unsafe}</title>`,
      '<title>a &amp; &lt;b&gt;</title>',
    ],
    [
      'html over a promise',
      () => html`<title>${Promise.resolve(unsafe)}</title>`,
      '<title>a &amp; &lt;b&gt;</title>',
    ],
    ['raw', () => raw('<title>&amp;</title>'), '<title>&amp;</title>'],
    [
      'nested html',
      () => html`${html`<title>${unsafe}</title>`}<meta name="x" />`,
      '<title>a &amp; &lt;b&gt;</title><meta name="x" />',
    ],
    [
      'an array of results',
      () => html`${['<', '"'].map((x) => html`<meta content="${x}" />`)}`,
      '<meta content="&lt;" /><meta content="&quot;" />',
    ],
    ['an empty result', () => html``, ''],
  ])('writes hono’s %s as the text it holds', async (_, head, expected) => {
    expect(await build(HEADED, { head })).toContain(`<head>${expected}</head>`);
  });

  class Tagged extends String {
    readonly isEscaped = true;
    readonly callbacks: string[] = [];
  }

  it.each<[string, unknown]>([
    ['a String object', Object('<title>x</title>')],
    ['a String subclass with fields', new Tagged('<title>x</title>')],
  ])('writes %s as its text', async (_, value) => {
    // SAFETY: hono types its own String objects as strings too.
    const head = () => value as string;

    expect(await build(HEADED, { head })).toContain(
      '<head><title>x</title></head>',
    );
  });

  it('throws for a String object with unresolved content, naming the page', async () => {
    const head: PrerenderScriptOptions['head'] = ({ path }) =>
      path === '/about'
        ? html`${jsx(Suspense, { fallback: 'loading' }, jsx(Late, {}))}`
        : '';

    const unresolved =
      'lit-ui-router-ssr: a `String` object has unresolved content in its `callbacks`; resolve it before returning it';

    await expect(
      run(HEADED, { ...pages, router: pagesRouter(), head }),
    ).rejects.toMatchObject({
      message: `definePrerender: \`head\` returned unresolved content for '/about' (about/index.html): ${unresolved}`,
      cause: { message: unresolved },
    });
  });

  it('throws for the 404 document alone, naming its probe path and file', async () => {
    const missing: unknown = undefined;

    const head: NonNullable<PrerenderScriptOptions['head']> = ({ file }) =>
      // SAFETY: as above, a script can return any value.
      file === '404.html' ? (missing as string) : '';

    await expect(
      run(HEADED, { ...pages, router: pagesRouter(), head }),
    ).rejects.toThrow(
      "definePrerender: `head` returned something other than a string for '/__ui-router-server-probe__' (404.html); return the page's head html, or '' for none",
    );
  });

  it('empties the marker for an empty string', async () => {
    expect(await build(HEADED, { head: () => '' })).toContain('<head></head>');
  });

  it('passes on an error the hook throws, after the pages before it are written', async () => {
    const files = new Map<string, string>();

    await expect(
      run(HEADED, {
        ...pages,
        router: pagesRouter(),
        write: (file, text) => void files.set(file, text),
        head: ({ path }) => {
          if (path === '/about') throw new Error('no title');

          return '';
        },
      }),
    ).rejects.toThrow(/^no title$/);
    expect([...files.keys()]).toEqual(['dist/index.html']);
  });

  it('throws beside a document hook, before any page renders', async () => {
    const renderShell = vi.fn(() => '');

    await expect(
      build(HEADED, { renderShell, head: () => '', document: (body) => body }),
    ).rejects.toThrow(
      'definePrerender: pass `document` or `head`, not both; a `document` hook writes the head itself',
    );
    expect(renderShell).not.toHaveBeenCalled();
  });
});
