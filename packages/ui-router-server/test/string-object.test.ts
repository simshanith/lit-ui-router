// `String` objects as rendered pages, made by the real `hono/html`.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { TestContext } from 'node:test';

import { getByText, queryByText } from '@testing-library/dom';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';
import { css, Style } from 'hono/css';
import { html, raw } from 'hono/html';
import { jsx } from 'hono/jsx';
import { Suspense } from 'hono/jsx/streaming';
import { HtmlEscapedCallbackPhase, resolveCallback } from 'hono/utils/html';
import type { HtmlEscapedString } from 'hono/utils/html';

import { prerender, redirectPages } from '../src/prerender.ts';
import type {
  FileWriter,
  PrerenderOptions,
  RedirectPagesOptions,
} from '../src/prerender.ts';

const run = async (
  render: PrerenderOptions['render'],
  paths = ['/about'],
  overrides: Partial<PrerenderOptions> = {},
) => {
  const files = new Map<string, string>();

  const result = await prerender({
    mounts: {
      '/': {
        routes: [
          { name: 'home', url: '/' },
          { name: 'about', url: '/about' },
          { name: 'notFound' },
        ],
        otherwise: { state: 'notFound' },
        config: { strict: false },
      },
    },
    outDir: 'dist',
    paths,
    notFound: false,
    render,
    write: (file, body) => void files.set(file, body),
    ...overrides,
  });

  return { files, result };
};

const unsafe = 'a & <b>';

const pageBody = (files: Map<string, string>): HTMLElement => {
  const page = files.get('dist/about/index.html');

  // Strict equality: a primitive reached `write`, not the object.
  assert.equal(page, String(page));

  return parseHtml(page).body;
};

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

const UNRESOLVED =
  'ui-router-server: a `String` object has unresolved content in its `callbacks`; resolve it before returning it';

describe('a String object as a rendered page', () => {
  it('writes the text of a hono/html result, escaped once', async () => {
    const page = html`<p>${unsafe}</p>`;

    assert.ok(page instanceof String);
    const { files, result } = await run(() => page);

    getByText(pageBody(files), unsafe, { selector: 'p' });
    assert.deepEqual([...files.keys()], ['dist/about/index.html']);
    assert.equal(result.tally.shell, 1);
    assert.equal(result.tally.redirect, 0);
    assert.equal(result.pages[0]?.bytes, page.toString().length);
  });

  it('writes the text of an awaited promise of one', async () => {
    const { files } = await run(
      async () => html`<p>${Promise.resolve(unsafe)}</p>`,
    );

    getByText(pageBody(files), unsafe, { selector: 'p' });
  });

  it('writes a plain String object, an empty one included', async () => {
    // SAFETY: hono types its own String objects as strings too.
    const text = await run(() => Object('<p>x</p>') as string);
    const empty = await run(() => raw(''));

    getByText(pageBody(text.files), 'x', { selector: 'p' });
    assert.equal(empty.files.get('dist/about/index.html'), '');
  });

  for (const [label, make] of [
    ['Suspense content', suspended],
    ['hono/css styles', styled],
    [
      'content nested in another html',
      async () => html`<p>${await suspended()}</p>`,
    ],
  ] as const)
    it(`throws for unresolved ${label}, naming the page`, async () => {
      await assert.rejects(run(make), (error: Error) => {
        assert.equal(
          error.message,
          `prerender: the render returned unresolved content for '/about' (about/index.html): ${UNRESOLVED}`,
        );
        assert.ok(error.cause instanceof Error);
        assert.equal(error.cause.message, UNRESOLVED);

        return true;
      });
    });

  it('names the path as listed, base included, for unresolved content', async () => {
    await assert.rejects(
      run(suspended, ['/app/about'], { base: '/app/', pathsIncludeBase: true }),
      {
        message: `prerender: the render returned unresolved content for '/app/about' (about/index.html): ${UNRESOLVED}`,
      },
    );
  });

  it('names the 404 document’s file for unresolved content in it', async () => {
    await assert.rejects(
      prerender({
        mounts: {
          '/': {
            routes: [{ name: 'notFound' }],
            otherwise: { state: 'notFound' },
          },
        },
        outDir: 'dist',
        paths: [],
        render: suspended,
        write: () => {},
      }),
      /for '\/__ui-router-server-probe__' \(404\.html\): ui-router-server:/,
    );
  });

  // The call the docs name; hono leaves the callbacks on a result with no `</head>`.
  it('writes the String of a resolved result that still carries callbacks', async () => {
    const Title = async () => {
      await Promise.resolve();

      return jsx('title', {}, unsafe);
    };

    const resolved = await resolveCallback(
      await html`<main>${jsx(Title, {})}</main>`,
      HtmlEscapedCallbackPhase.Stringify,
      false,
      {},
    );

    await assert.rejects(
      run(() => resolved),
      { cause: new Error(UNRESOLVED) },
    );
    // oxlint-disable-next-line typescript/no-unnecessary-type-conversion -- hono types a `String` object as a string
    const { files } = await run(() => String(resolved));

    getByText(pageBody(files), unsafe, { selector: 'main > title' });
  });

  it('writes the fallback of unresolved content hidden in raw', async () => {
    const { files } = await run(async () => raw(await suspended()));

    getByText(pageBody(files), /loading/);
    assert.equal(queryByText(pageBody(files), 'late'), null);
  });

  it('keeps a redirect object a redirect beside a String object page', async () => {
    const { files, result } = await run(
      (_verdict, { path }) =>
        path === '/'
          ? { location: '/about', status: 308 }
          : html`<p>${unsafe}</p>`,
      ['/', '/about'],
    );

    getByText(pageBody(files), unsafe, { selector: 'p' });
    assert.deepEqual(result.rules, [{ from: '/', to: '/about', status: 308 }]);
    assert.equal(result.tally.redirect, 1);
    assert.equal(result.tally.shell, 1);
  });

  it('takes a String object with redirect fields as a page', async () => {
    const { result } = await run(() =>
      Object.assign(raw('<p>x</p>'), { location: '/', status: 302 }),
    );

    assert.deepEqual(result.rules, []);
    assert.equal(result.tally.shell, 1);
  });
});

/** Writers over node's filesystem. */
const writers = {
  // As the prerender thread and `lit-ui-router-ssr` write by default.
  'fs/promises writeFile': async (file, body) => {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body, 'utf8');
  },
  writeFileSync: (file, body) => {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, body);
  },
} satisfies Record<string, FileWriter>;

const memoryWrite: FileWriter = () => {};

// Runs one redirect line through `page`; answers the bodies `write` received.
const redirect = async (
  page: RedirectPagesOptions['page'],
  write = memoryWrite,
  outDir = 'dist',
): Promise<unknown[]> => {
  const bodies: unknown[] = [];

  await run(() => '', [], {
    outDir,
    extraRules: [{ from: '/old', to: '/about', status: 301 }],
    rules: redirectPages({ page }),
    write: async (file, body) => {
      bodies.push(body);
      await write(file, body);
    },
  });

  return bodies;
};

const tempDir = async (t: TestContext): Promise<string> => {
  const dir = await mkdtemp(path.join(tmpdir(), 'string-object-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  return dir;
};

describe('a String object as a redirect page', () => {
  for (const [name, write] of Object.entries(writers)) {
    for (const [label, page] of [
      ['a hono/html result', () => html`<p>${unsafe}</p>`],
      ['a promise of one', async () => html`<p>${Promise.resolve(unsafe)}</p>`],
      // SAFETY: hono types its own String objects as strings too.
      ['a plain one', () => Object('<p>a &amp; &lt;b&gt;</p>') as string],
    ] as const)
      it(`writes the text of ${label} through ${name}`, async (t) => {
        const outDir = await tempDir(t);
        const bodies = await redirect(page, write, outDir);
        const text = readFileSync(path.join(outDir, 'old/index.html'), 'utf8');

        // Strict equality: a primitive reached `write`, not the object.
        assert.deepEqual(bodies, [text]);
        getByText(parseHtml(text).body, unsafe, { selector: 'p' });
      });

    for (const [label, page] of [
      ['Suspense content', suspended],
      ['hono/css styles', styled],
    ] as const)
      it(`throws for unresolved ${label} before ${name} runs, naming the line and file`, async (t) => {
        const received: string[] = [];
        const outDir = await tempDir(t);

        await assert.rejects(
          redirect(
            page,
            async (file, body) => {
              received.push(file);
              await write(file, body);
            },
            outDir,
          ),
          {
            message: `redirectPages: \`page\` returned unresolved content for '/old' (old/index.html): ${UNRESOLVED}`,
            cause: new Error(UNRESOLVED),
          },
        );
        assert.deepEqual(received, []);
      });
  }

  it('writes an empty String object as an empty page', async () => {
    assert.deepEqual(await redirect(() => raw('')), ['']);
  });

  // Outside the option's type: `write` gets the value as `page` returned it.
  for (const [label, value] of [
    ['a number', 7],
    ['a Buffer', Buffer.from('<p>x</p>')],
    ['undefined', undefined],
    ['null', null],
  ] as const)
    it(`hands ${label} to write unchanged`, async () => {
      // SAFETY: a value the type refuses, as untyped code may return.
      const [body] = await redirect(() => value as never);

      assert.equal(body, value);
    });
});
