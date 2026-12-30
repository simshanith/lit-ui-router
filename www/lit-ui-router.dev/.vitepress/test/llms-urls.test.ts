import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it, mock } from 'node:test';

import MarkdownIt from 'markdown-it';

import { llmsPlugins } from '../llms.ts';
import { SITE_ORIGIN } from '../versions.ts';
import { buildLlms, urlLines } from './llms-build.ts';

const root = await mkdtemp(path.join(tmpdir(), 'llms-urls-'));

after(() => rm(root, { recursive: true, force: true }));

const outDir = path.join(root, 'out');

const [, tags, build] = llmsPlugins([
  {
    text: 'Guides',
    items: [
      { text: 'Route Guards', link: '/guides/route-guards' },
      { text: 'Redirects', link: '/guides/redirects' },
    ],
  },
]);

const warn = mock.method(console, 'warn', () => {});

const error = mock.method(console, 'error', () => {});

await buildLlms(
  [tags, build],
  [
    ['index.md', '# Home\n'],
    ['guides/redirects.md', '# Redirects\n'],
    ['guides/route-guards.md', '# Route Guards\n'],
  ],
  { srcDir: path.join(root, 'src'), outDir },
);

const logged = [...warn.mock.calls, ...error.mock.calls].flatMap(
  (call) => call.arguments,
);

mock.restoreAll();

const read = (file: string) => readFile(path.join(outDir, file), 'utf8');

const linkTargets = (markdown: string) =>
  new MarkdownIt()
    .parse(markdown, {})
    .flatMap(({ children }) => children ?? [])
    .flatMap((token) => token.attrGet('href') ?? []);

describe('llmsPlugins', () => {
  it('builds without a warning or an error', () => {
    assert.deepEqual(logged, []);
  });

  // The other tests build their expectations from SITE_ORIGIN, so this one checks its form.
  it('publishes under an https origin with no path', () => {
    assert.match(SITE_ORIGIN, /^https:\/\/[^/]+$/);
  });

  it('heads a page copy with its absolute URL', async () => {
    assert.deepEqual(urlLines(await read('guides/redirects.md')), [
      `${SITE_ORIGIN}/guides/redirects.md`,
    ]);
  });

  it('heads every llms-full.txt entry with its absolute URL', async () => {
    assert.deepEqual(urlLines(await read('llms-full.txt')).sort(), [
      `${SITE_ORIGIN}/guides/redirects.md`,
      `${SITE_ORIGIN}/guides/route-guards.md`,
    ]);
  });

  it('writes one Base URL line in llms.txt and leaves no template slot unfilled', async () => {
    const llms = await read('llms.txt');

    assert.deepEqual(llms.match(/^.*Base URL:.*$/gm), [
      `Base URL: ${SITE_ORIGIN}/`,
    ]);
    assert.deepEqual(llms.match(/\{\w+\}/g) ?? [], []);
  });

  it('lists pages in llms.txt by absolute URL', async () => {
    const targets = linkTargets(await read('llms.txt'));

    assert.deepEqual(
      targets.filter((href) => /\/(?:redirects|route-guards)\.md$/.test(href)),
      [
        `${SITE_ORIGIN}/guides/route-guards.md`,
        `${SITE_ORIGIN}/guides/redirects.md`,
      ],
    );
    assert.deepEqual(
      targets.filter((href) => !URL.canParse(href)),
      [],
    );
  });
});
