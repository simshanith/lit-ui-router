import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { parseHtml } from '@tools/lit-test-env/parse-html.ts';

import { namesType } from '../accept.ts';
import { type Assets, prefersMarkdown, serveDocsPage } from '../docs-page.ts';

const ORIGIN = 'http://docs.test';

const MARKDOWN = 'text/markdown';

const CHROME =
  'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7';

/** What `_headers` puts on every static asset. */
const SITE_LINK = '</llms.txt>; rel="describedby"';

const page = (title: string) => `<!doctype html><title>${title}</title>`;

/** The built files by the URL `auto-trailing-slash` HTML handling serves them at. */
const FILES = new Map([
  ['/', page('Home')],
  ['/llms.txt', '# Index\n'],
  ['/introduction', page('Introduction')],
  ['/introduction.md', '# Introduction\n'],
  ['/guides/', page('Guides')],
  ['/guides.md', '# Guides\n'],
  ['/guides/redirects', page('Redirects')],
  ['/guides/redirects.md', '# Redirects\n'],
  ['/guides/no-copy', page('No copy')],
  // A copy whose page moved: the redirect has to win.
  ['/packages/server.md', '# Old\n'],
]);

const REDIRECTS = new Map<string, readonly [status: number, to: string]>([
  ['/packages/server', [301, '/packages/ui-router-server']],
  ['/introduction/', [307, '/introduction']],
  ['/introduction.html', [307, '/introduction']],
  ['/guides', [307, '/guides/']],
  ['/guides/redirects/', [307, '/guides/redirects']],
]);

const typeOf = (path: string): string => {
  if (path.endsWith('.md')) return MARKDOWN;

  return path.endsWith('.txt') ? 'text/plain' : 'text/html';
};

let calls: string[] = [];

/** The assets binding over those files: redirects, ETags, a 405 for a write and a 404 page. */
const assets: Assets = {
  fetch: ({ method, headers, url }) => {
    const path = new URL(url).pathname;
    const body = FILES.get(path);
    const redirect = REDIRECTS.get(path);
    const etag = `"${path}"`;

    calls.push(`${method} ${path}`);

    const answer = (
      text: string | null,
      status: number,
      type: Record<string, string>,
    ) =>
      Promise.resolve(
        new Response(method === 'HEAD' ? null : text, {
          status,
          headers: { Link: SITE_LINK, ...type },
        }),
      );

    if (method !== 'GET' && method !== 'HEAD') return answer(null, 405, {});

    if (redirect) return answer(null, redirect[0], { Location: redirect[1] });

    if (body === undefined)
      return answer(page('Not found'), 404, { 'Content-Type': 'text/html' });

    if (headers.get('If-None-Match') === etag)
      return answer(null, 304, { ETag: etag });

    return answer(body, 200, { ETag: etag, 'Content-Type': typeOf(path) });
  },
};

beforeEach(() => {
  calls = [];
});

const ask = (path: string, accept: string | null, init?: RequestInit) => {
  const headers = new Headers(init?.headers);

  if (accept !== null) headers.set('Accept', accept);

  return serveDocsPage(
    new Request(`${ORIGIN}${path}`, {
      redirect: 'manual',
      ...init,
      headers,
    }),
    assets,
  );
};

const assertMarkdown = async (res: Response, body: string) => {
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
  assert.equal(res.headers.get('Vary'), 'Accept');
  assert.equal(res.headers.get('Link'), SITE_LINK);
  assert.equal(await res.text(), body);
};

const assertHtml = async (res: Response, title: string, copy?: string) => {
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'text/html');
  assert.equal(res.headers.get('Vary'), 'Accept');
  assert.equal(
    res.headers.get('Link'),
    copy === undefined
      ? SITE_LINK
      : `${SITE_LINK}, <${copy}>; rel="alternate"; type="text/markdown"`,
  );
  assert.equal(parseHtml(await res.text()).title, title);
};

describe('prefersMarkdown', () => {
  it('takes a header that names Markdown and ranks it over HTML', () => {
    for (const accept of [
      'text/markdown',
      'TEXT/Markdown',
      'text/markdown, */*',
      'text/markdown, text/html, */*',
      'text/markdown, text/html;q=0.9',
      'text/html;q=0.5, text/markdown;q=0.6',
      'text/markdown;q=0.1',
    ])
      assert.equal(prefersMarkdown(accept), true, accept);
  });

  it('leaves HTML to a browser, a wildcard, no header, and one that ranks Markdown lower or refuses it', () => {
    for (const accept of [
      null,
      '',
      CHROME,
      '*/*',
      'text/*',
      'application/json',
      'text/html, text/markdown',
      'text/html, text/markdown;q=0.9',
      'text/markdown;q=0',
      'text/markdown;q=0, */*',
      // Ranks Markdown over HTML by its wildcard alone.
      'text/html;q=0.1, */*',
      'text/html;q=0, text/*',
    ])
      assert.equal(prefersMarkdown(accept), false, String(accept));
  });

  it('names a type only by its own range', () => {
    assert.equal(namesType('text/*, */*', MARKDOWN), false);
    assert.equal(namesType('text/markdown;q=0', MARKDOWN), true);
    assert.equal(namesType('application/x;a="text/markdown"', MARKDOWN), false);
  });
});

describe('serveDocsPage', () => {
  it('serves the Markdown copy to a request that asks for it', async () => {
    await assertMarkdown(
      await ask('/introduction', MARKDOWN),
      '# Introduction\n',
    );
    assert.deepEqual(calls, ['HEAD /introduction', 'GET /introduction.md']);
  });

  it('serves HTML to a browser, a wildcard and a request with no Accept, in one read', async () => {
    for (const accept of [CHROME, '*/*', null]) {
      calls = [];
      await assertHtml(
        await ask('/introduction', accept),
        'Introduction',
        '/introduction.md',
      );
      assert.deepEqual(calls, ['GET /introduction']);
    }
  });

  it("reads a folder page's copy beside the folder, query ignored", async () => {
    await assertMarkdown(await ask('/guides/?a=1', MARKDOWN), '# Guides\n');
    await assertHtml(await ask('/guides/', CHROME), 'Guides', '/guides.md');
  });

  it('serves llms.txt as Markdown for the home page', async () => {
    await assertMarkdown(await ask('/', MARKDOWN), '# Index\n');
    await assertHtml(await ask('/', CHROME), 'Home', '/llms.txt');
  });

  it('answers a HEAD with the headers of its GET and no body', async () => {
    for (const accept of [MARKDOWN, CHROME]) {
      const head = await ask('/introduction', accept, { method: 'HEAD' });
      const get = await ask('/introduction', accept);

      assert.equal(head.status, 200);
      assert.equal(head.body, null);
      assert.deepEqual([...head.headers], [...get.headers]);
    }

    assert.ok(calls.includes('HEAD /introduction.md'));
  });

  it('redirects a moved URL and another spelling of a page alike for both', async () => {
    for (const [path, [status, location]] of REDIRECTS)
      for (const accept of [MARKDOWN, CHROME]) {
        const res = await ask(path, accept);

        assert.equal(res.status, status, path);
        assert.equal(res.headers.get('Location'), location, path);
      }
  });

  it('falls back to HTML for a page with no copy, naming none', async () => {
    await assertHtml(await ask('/guides/no-copy', MARKDOWN), 'No copy');
  });

  it('falls back to HTML, and logs it, when the binding throws on the page check or on the copy', async (t) => {
    for (const failing of ['HEAD /introduction', 'GET /introduction.md']) {
      const logged = t.mock.method(console, 'error', () => {});
      const failure = new Error(failing);

      const res = await serveDocsPage(
        new Request(`${ORIGIN}/introduction`, {
          headers: { Accept: MARKDOWN },
        }),
        {
          fetch: (request) =>
            `${request.method} ${new URL(request.url).pathname}` === failing
              ? Promise.reject(failure)
              : assets.fetch(request),
        },
      );

      await assertHtml(res, 'Introduction');
      assert.deepEqual(
        logged.mock.calls.map((call) => call.arguments),
        [['no Markdown from /introduction.md', failure]],
      );
      logged.mock.restore();
    }
  });

  it("keeps a miss the binding's own 404 page", async () => {
    for (const accept of [MARKDOWN, CHROME]) {
      const res = await ask('/guides/nope', accept);

      assert.equal(res.status, 404);
      assert.equal(res.headers.get('Link'), SITE_LINK);
      assert.equal(parseHtml(await res.text()).title, 'Not found');
    }
  });

  it("revalidates each version by its own ETag, never by the other's", async () => {
    const status = async (accept: string, etag: string) => {
      const res = await ask('/introduction', accept, {
        headers: { 'If-None-Match': etag },
      });

      assert.equal(res.headers.get('Vary'), 'Accept');

      return res.status;
    };

    assert.equal(await status(MARKDOWN, '"/introduction.md"'), 304);
    assert.equal(await status(MARKDOWN, '"/introduction"'), 200);
    assert.equal(await status(CHROME, '"/introduction"'), 304);
    assert.equal(await status(CHROME, '"/introduction.md"'), 200);
  });

  it('hands a file, and any method but GET and HEAD, to the binding untouched', async () => {
    const file = await ask('/introduction.md', MARKDOWN);

    assert.equal(file.headers.get('Content-Type'), MARKDOWN);
    assert.equal(file.headers.get('Vary'), null);

    const post = await ask('/introduction', MARKDOWN, { method: 'POST' });

    assert.equal(post.status, 405);
    assert.equal(post.headers.get('Vary'), null);
    assert.deepEqual(calls, ['GET /introduction.md', 'POST /introduction']);
  });
});
