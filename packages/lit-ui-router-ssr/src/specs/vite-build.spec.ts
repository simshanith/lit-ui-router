// A real `vite build` of a Lit app through lit-ui-router-ssr/vite, run twice in this vitest process, whose --conditions include `development`.
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';
import {
  element,
  outline,
  parseMarkup,
  shadowRoot,
  text,
} from '@tools/lit-test-env/ssr-tree.ts';
import type { Element } from '@tools/lit-test-env/ssr-tree.ts';
import { build } from 'vite';
import type { Plugin } from 'vite';
import { createServerRouter } from 'ui-router-server';
import type { PrerenderOptions } from 'ui-router-server/vite';

import { serverRouterPlugin } from '../vite.js';
import { mounts } from './vite-build/routes.js';

const root = path.join(import.meta.dirname, 'vite-build');

const outDirs: string[] = [];

afterAll(() =>
  Promise.all(outDirs.map((dir) => rm(dir, { recursive: true, force: true }))),
);

const buildSite = async (
  prerender: string | PrerenderOptions,
  extraPlugins: Plugin[] = [],
  base = '/',
): Promise<string> => {
  const outDir = await mkdtemp(path.join(tmpdir(), 'lit-ui-router-ssr-vite-'));
  outDirs.push(outDir);

  await build({
    root,
    base,
    configFile: false,
    logLevel: 'silent',
    build: { outDir, emptyOutDir: true },
    plugins: [
      ...extraPlugins,
      serverRouterPlugin(createServerRouter({ mounts }), {
        prerender,
      }),
    ],
  });

  return outDir;
};

const page = (outDir: string, file: string): Promise<string> =>
  readFile(path.join(outDir, file), 'utf8');

const routedView = async (outDir: string, file: string): Promise<Element> =>
  element(parseMarkup(await page(outDir, file)), 'ui-view');

/** The outline of `node`, whitespace-only text left out. */
const labels = (node: Element): string[] =>
  outline(node).filter((label) => label.trim() !== '');

describe('lit-ui-router-ssr/vite serverRouterPlugin', () => {
  it('prerenders each routed <ui-view> from a script with static imports', async () => {
    const outDir = await buildSite('./prerender.ts');

    const files = (await readdir(outDir, { recursive: true })).filter(
      (file) => !file.startsWith('assets'),
    );

    expect(files.sort()).toEqual([
      '404.html',
      '_redirects',
      'about',
      'about/index.html',
      'index.html',
    ]);

    // The script returns no document, so each page lands at the shell's <!--app--> marker.
    const shell = element(
      parseMarkup(await page(outDir, 'index.html')),
      'div',
      { id: 'app' },
    );

    expect(element(shell, 'ui-view')).toBeDefined();

    const home = await routedView(outDir, 'index.html');
    expect(labels(home)).toEqual([
      expect.stringMatching(/^<!--lit-part /),
      '<h1>',
      '<!--served:lit-node 1-->',
      '<hello-card>',
      '<!--/lit-part-->',
    ]);
    expect(outline(element(home, 'h1'))).toEqual(['Home']);
    const card = element(home, 'hello-card');
    expect(card.attrs).toEqual([{ name: 'defer-hydration', value: '' }]);
    expect(outline(card)).toEqual([]);
    expect(
      outline(element(await routedView(outDir, 'about/index.html'), 'h1')),
    ).toEqual(['About']);
    expect(
      outline(element(await routedView(outDir, '404.html'), 'h1')),
    ).toEqual(['Not found']);
    expect(await page(outDir, '_redirects')).toBe(
      '/legacy /about 302\n/legacy/ /about 302\n',
    );
  });

  it('prerenders again in the same process, leaving none of the shim in its globals', async () => {
    const [first, second] = [
      await buildSite('./prerender.ts'),
      await buildSite('./prerender.ts'),
    ];

    const strip = (html: string) => html.replaceAll(/assets\/[^"]+/g, '');

    expect(strip(await page(second, 'index.html'))).toBe(
      strip(await page(first, 'index.html')),
    );
    expect('document' in globalThis).toBe(false);
    expect('customElements' in globalThis).toBe(false);
  });

  it('fills each page’s <!--head--> marker from the script’s head hook', async () => {
    const outDir = await buildSite('./prerender-head.ts');

    const titles = await Promise.all(
      ['index.html', 'about/index.html', '404.html'].map(
        async (file) =>
          parseHtml(await page(outDir, file)).head.querySelector('title')
            ?.textContent,
      ),
    );

    expect(titles).toEqual(['home', 'about', 'notFound']);
  });

  it('writes the text of a hono/html result, or of a promise of one, that head returns', async () => {
    const outDir = await buildSite('./prerender-head-hono.ts');

    const titles = await Promise.all(
      ['index.html', 'about/index.html', '404.html'].map(
        async (file) =>
          parseHtml(await page(outDir, file)).head.querySelector('title')
            ?.innerHTML,
      ),
    );

    expect(titles).toEqual([
      'home: a &amp; &lt;b&gt;',
      'about: a &amp; &lt;b&gt;',
      'notFound: a &amp; &lt;b&gt;',
    ]);
  });

  it('fails the build, naming the page, when head returns a hono/html result with a Suspense to resolve', async () => {
    await expect(buildSite('./prerender-head-suspense.ts')).rejects.toThrow(
      "definePrerender: `head` returned unresolved content for '/' (index.html): lit-ui-router-ssr: a `String` object has unresolved content in its `callbacks`",
    );
  });

  it('hands head a path without the base, and site.base to put in front of it', async () => {
    const outDir = await buildSite('./prerender-canonical.ts', [], '/solar/');

    const canonicals = await Promise.all(
      ['index.html', 'about/index.html', '404.html'].map(async (file) =>
        parseHtml(await page(outDir, file))
          .head.querySelector('link[rel="canonical"]')
          ?.getAttribute('href'),
      ),
    );

    expect(canonicals).toEqual([
      'https://example.com/solar/',
      'https://example.com/solar/about',
      undefined,
    ]);
  });

  it('renders an empty <ui-view> when the page leaves out uiViewSlot()', async () => {
    const outDir = await buildSite('./prerender-slotless.ts');

    expect(outline(await routedView(outDir, 'index.html'))).toEqual([]);
  });

  it.each([
    ['returns', './prerender-hono.ts'],
    ['promises', './prerender-hono-promise.ts'],
  ])(
    'writes the text of a String object `template` %s at each shell marker',
    async (_label, script) => {
      const outDir = await buildSite(script);

      for (const [file, state] of [
        ['index.html', 'home'],
        ['about/index.html', 'about'],
        ['404.html', 'notFound'],
      ] as const) {
        const shell = element(parseMarkup(await page(outDir, file)), 'div', {
          id: 'app',
        });

        expect(outline(shell)).toEqual(['<p>']);
        expect(outline(element(shell, 'p'))).toEqual([`${state}: a & <b>`]);
      }
    },
  );

  it.each([
    ['throws', './prerender-hono-throws.ts'],
    ['rejects with', './prerender-hono-rejects.ts'],
  ])('fails the build with the error `template` %s', async (_label, script) => {
    await expect(buildSite(script)).rejects.toMatchObject({
      message: 'serverRouterPlugin: prerender failed: no copy',
      cause: { message: 'no copy' },
    });
  });

  it('writes the text of a String object, or of a promise of one, that `document` returns', async () => {
    const outDir = await buildSite('./prerender-document-hono.ts');

    for (const [file, state] of [
      ['index.html', 'Home'],
      ['about/index.html', 'About'],
      ['404.html', 'Not found'],
    ] as const) {
      const markup = parseMarkup(await page(outDir, file));

      expect(outline(element(markup, 'h1'))).toEqual([state]);
      expect(outline(element(markup, 'footer'))).toEqual([`${file}: a & <b>`]);
    }
  });

  it('fails the build, naming the page, when `document` returns a Suspense to resolve', async () => {
    await expect(buildSite('./prerender-document-suspense.ts')).rejects.toThrow(
      "prerender: `document` returned unresolved content for '/' (index.html): lit-ui-router-ssr: a `String` object has unresolved content in its `callbacks`",
    );
  });

  it('prerenders a Lit component that imports a virtual:* module from another Vite plugin', async () => {
    const virtualId = 'virtual:highlighted-code';
    const resolvedId = `\0${virtualId}`;

    let highlighted = '';

    const highlightPlugin: Plugin = {
      name: 'fixture-highlighted-code',
      buildStart() {
        highlighted = 'const greeting = "hello from virtual";';
      },
      resolveId(id) {
        if (id === virtualId) return resolvedId;

        return undefined;
      },
      load(id) {
        if (id === resolvedId)
          return `export const snippet = ${JSON.stringify(highlighted)};`;

        return undefined;
      },
    };

    const outDir = await buildSite('./prerender-virtual.ts', [highlightPlugin]);
    const home = await routedView(outDir, 'index.html');
    const plate = element(home, 'code-plate');
    const code = element(shadowRoot(plate), 'code');

    expect(text(code)).toBe('const greeting = "hello from virtual";');
  });

  it('passes loader through, so a plugin that throws under ssr never sees the script', async () => {
    const browserOnly: Plugin = {
      name: 'fixture-browser-only',
      transform(_code, _id, options) {
        if (options?.ssr) throw new Error('browser code only');
      },
    };

    await expect(buildSite('./prerender.ts', [browserOnly])).rejects.toThrow(
      'browser code only',
    );

    const outDir = await buildSite(
      { entry: './prerender.ts', loader: 'isolated' },
      [browserOnly],
    );

    expect(
      outline(element(await routedView(outDir, 'index.html'), 'h1')),
    ).toEqual(['Home']);
  });

  it('rejects an unknown loader when the plugin is constructed', () => {
    expect(() =>
      serverRouterPlugin(createServerRouter({ mounts }), {
        prerender: {
          entry: './prerender.ts',
          // SAFETY: a JavaScript config can hold any value here, which the plugin has to reject.
          loader: 'legacy' as 'isolated',
        },
      }),
    ).toThrow("unknown loader 'legacy'");
  });
});
