import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { before, describe, it } from 'node:test';

import { getByRole, queryByRole } from '@testing-library/dom';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';

const PAGES = [
  'packages/ui-router-server',
  'reference/ui-router-server/index',
  'packages/lit-ui-router',
  'guides/index',
];

const NOTE = { name: 'Docs version' };

describe('the notice of an unreleased breaking change, on built pages', () => {
  // Vite names pages by real path, and VitePress compares them with this one.
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ahead-notice-')));
  const out = join(dir, 'out');

  const body = (page: string): HTMLElement =>
    parseHtml(readFileSync(join(out, `${page}.html`), 'utf8')).body;

  before(() => {
    for (const page of PAGES) {
      const file = join(dir, 'pages', `${page}.md`);

      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, '# Page\n');
    }

    execFileSync(
      'pnpm',
      [
        'exec',
        'vitepress',
        'build',
        '.vitepress/test/ahead-notice',
        '--outDir',
        out,
      ],
      {
        cwd: join(import.meta.dirname, '../..'),
        env: { ...process.env, AHEAD_NOTICE_PAGES: join(dir, 'pages') },
        stdio: 'pipe',
      },
    );
  });

  it("shows on the package's page and reference, linking the released line", () => {
    for (const [page, href] of [
      ['packages/ui-router-server', '/packages/ui-router-server/v1'],
      ['reference/ui-router-server/index', '/reference/ui-router-server/v1/'],
    ] as const) {
      const note = getByRole(body(page), 'note', NOTE);

      assert.match(
        note.textContent.replace(/\s+/g, ' '),
        /the next breaking release of ui-router-server/,
      );
      assert.equal(
        getByRole(note, 'link', { name: 'Go to 1.x' }).getAttribute('href'),
        href,
      );
    }
  });

  it('shows on no other page', () => {
    for (const page of ['packages/lit-ui-router', 'guides/index', '404'])
      assert.equal(queryByRole(body(page), 'note', NOTE), null, page);
  });
});
