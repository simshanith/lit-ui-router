import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { llmsPlugins } from '../llms.ts';
import { copyProblems } from '../markdown-copies.ts';
import { buildLlms } from './llms-build.ts';
import { sitePages } from './page-sources.ts';

const site = join(import.meta.dirname, '../..');

describe('copyProblems', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'copies-'));

  after(() => rmSync(outDir, { recursive: true, force: true }));

  it('finds a copy of every page in what the llms plugin writes', async () => {
    const pages = sitePages(site);
    const [, tags, build] = llmsPlugins();

    await buildLlms(
      [tags, build],
      pages.map((page) => [page, `# ${page}\n`]),
      { srcDir: site, outDir },
    );

    assert.ok(pages.length > 0);
    assert.deepEqual(copyProblems(pages, outDir), []);
  });

  it('names a page without a copy, and an exception with one', () => {
    writeFileSync(join(outDir, 'site.md'), '');

    assert.deepEqual(
      copyProblems(['guides/new-page.md', 'site/index.md'], outDir),
      [
        '/guides/new-page: no Markdown copy at /guides/new-page.md',
        '/site/: has a Markdown copy, but its row in catalog/surfaces.ts says it has none',
      ],
    );
  });
});
