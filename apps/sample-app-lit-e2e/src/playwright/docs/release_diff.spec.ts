import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';

// The built /release-diff.js on its page. The served site has no ledger or release-diffs worker here, so the page
// and its data routes are fixtures; www/lit-ui-router.dev/worker/test covers the served ones.

const PAGE = '/releases/lit-ui-router/diff/1.9.0...1.10.0/';

const PATHS = {
  src: ['src/core.ts'],
  types: ['dist/core.d.ts'],
  all: ['dist/core.d.ts', 'src/core.ts'],
} as const;

type Preset = keyof typeof PATHS;

const isPreset = (name: string): name is Preset => name in PATHS;

// The parts of CompareView (worker/releases/views.ts) the client fills in.
const DOCUMENT = `<!doctype html>
<html lang="en">
<title>lit-ui-router 1.9.0...1.10.0</title>
<script type="module" src="/release-diff.js"></script>
<section data-npm-diff data-package="lit-ui-router" data-from="1.9.0" data-to="1.10.0" aria-label="Changed files">
  <p class="diff-status" role="status">Loading the diff…</p>
  <fieldset class="diff-filter" hidden><legend>Show</legend></fieldset>
  <button type="button" class="diff-fold-all" hidden>Collapse all files</button>
  <p class="diff-note" role="status"></p>
  <nav class="diff-nav" aria-label="Files" hidden>
    <button type="button" class="diff-nav-toggle" aria-expanded="false" aria-controls="diff-tree">Files</button>
    <div class="diff-tree" id="diff-tree"></div>
  </nav>
  <ol class="diff-files"></ol>
</section>
</html>`;

const patchOf = (path: string) =>
  `diff --git a/${path} b/${path}\nindex v1.9.0..v1.10.0 100644\n--- a/${path}\n+++ b/${path}\n@@ -1,1 +1,1 @@\n-const version = '1.9.0';\n+const version = '1.10.0';\n`;

const INDEX = {
  files: PATHS.all.map((path) => ({
    path,
    kind: 'modified',
    added: 1,
    removed: 1,
    offset: 0,
    length: patchOf(path).length,
    filters: Object.entries(PATHS).flatMap(([preset, paths]) =>
      paths.some((shown) => shown === path) ? [preset] : [],
    ),
  })),
  bytes: 0,
};

/** Serves the fixture page, and returns the data routes it asks for, below the layout. */
const serve = async (page: Page): Promise<string[]> => {
  const asked: string[] = [];

  await page.route(
    ({ pathname }) => pathname.startsWith(PAGE),
    (route) => {
      const { pathname } = new URL(route.request().url());
      const [, ...rest] = pathname.slice(PAGE.length).split('/');

      if (rest.length === 0)
        return route.fulfill({ contentType: 'text/html', body: DOCUMENT });

      asked.push(rest.join('/'));

      const preset = rest.at(-1) ?? '';

      if (preset === 'index.json') return route.fulfill({ json: INDEX });

      return isPreset(preset)
        ? route.fulfill({ body: PATHS[preset].map(patchOf).join('') })
        : route.fulfill({ status: 404 });
    },
  );

  return asked;
};

const preset = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Show' }).getByRole('radio', { name });

const showsFiles = async (page: Page, paths: readonly string[]) => {
  // each file's fold toggle is named by its path
  for (const path of paths)
    await expect(page.getByRole('button', { name: path })).toBeVisible();

  await expect(
    page.getByRole('region', { name: 'Changed files' }).locator('.diff-files'),
  ).toHaveJSProperty('childElementCount', PATHS.all.length);
  await expect(page.locator('.diff-files > li:not([hidden])')).toHaveCount(
    paths.length,
  );
};

const entries = (page: Page) => page.evaluate(() => history.length);

test.describe('the release diff page', () => {
  test('shows Source at the bare url, and fetches its files alone', async ({
    page,
  }) => {
    const asked = await serve(page);
    await page.goto(PAGE);
    await expect(preset(page, 'Source')).toBeChecked();
    await showsFiles(page, PATHS.src);
    await expect(page).toHaveURL(PAGE);
    expect(asked).toEqual(['index.json', 'files/src']);
  });

  test('keeps the chosen preset in the url, in the same history entry', async ({
    page,
  }) => {
    await serve(page);
    await page.goto(PAGE);
    await expect(preset(page, 'Source')).toBeChecked();
    const before = await entries(page);

    await preset(page, 'Types').check();
    await expect(page).toHaveURL(`${PAGE}?files=types`);
    await showsFiles(page, PATHS.types);

    await page.reload();
    await expect(preset(page, 'Types')).toBeChecked();
    await showsFiles(page, PATHS.types);

    await preset(page, 'Source').check();
    await expect(page).toHaveURL(PAGE);
    await showsFiles(page, PATHS.src);
    expect(await entries(page)).toBe(before);
  });

  test('follows Back and Forward between its own urls', async ({ page }) => {
    await serve(page);
    await page.goto(`${PAGE}?files=all`);
    await expect(preset(page, 'All')).toBeChecked();

    // a fragment link adds an entry on the same page
    await page.evaluate(() => {
      location.hash = 'file-src/core.ts';
    });
    await preset(page, 'Types').check();
    await expect(page).toHaveURL(`${PAGE}?files=types`);

    await page.goBack();
    await expect(page).toHaveURL(`${PAGE}?files=all`);
    await expect(preset(page, 'All')).toBeChecked();
    await showsFiles(page, PATHS.all);

    await page.goForward();
    await expect(preset(page, 'Types')).toBeChecked();
    await showsFiles(page, PATHS.types);
  });

  test('links the patch of the pair', async ({ page }) => {
    await serve(page);
    await page.goto(PAGE);
    await expect(
      page.getByRole('link', { name: 'Download the patch' }),
    ).toHaveAttribute(
      'href',
      /\/releases\/lit-ui-router\/diff\/1\.9\.0\.\.\.1\.10\.0\/[^/]+\/patch$/,
    );
  });
});
