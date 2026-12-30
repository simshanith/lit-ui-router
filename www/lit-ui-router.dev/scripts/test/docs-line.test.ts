import assert from 'node:assert/strict';
import {
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { before, describe, it } from 'node:test';

import { getAllByRole, getByRole, getByTitle } from '@testing-library/dom';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';

import { siteIn } from '../../.vitepress/line-build.ts';
import { SITE_ORIGIN } from '../../.vitepress/versions.ts';
import { snapshotLines } from '../../worker/snapshot.ts';
import { bakeLine, buildLine, installPins } from '../docs-line.ts';

const NAME = 'lit-ui-router-mobx';

const [LINE] = snapshotLines({
  others: [],
  packages: { [NAME]: [{ id: 'v1' }] },
});

/** Writes these files under a temporary folder. */
function folder(files: Readonly<Record<string, string>>): string {
  const dir = mkdtempSync(join(tmpdir(), 'docs-line-test-'));

  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }

  return dir;
}

const files = folder(
  Object.fromEntries(
    Object.entries({
      [`packages/${NAME}.md`]: `# ${NAME}

<p class="badges">
<a href="https://npmx.dev/package/${NAME}"><img alt="NPM Version" src="https://img.shields.io/npm/v/${NAME}" /></a>
</p>

<llm-only>

For a language model.

</llm-only>

\`\`\`bash
npm install ${NAME} ui-router-mobx mobx
\`\`\`

[Reference](/reference/${NAME}/), [Store](/reference/${NAME}/classes/Store),
[Guards](/guides/route-guards#async), [Sibling](/packages/ui-router-mobx),
[Releases](/releases/${NAME}/), <a href="/guides/redirects">Redirects</a>,
<a href="/app-mobx" target="_self">App</a>, [MobX](https://mobx.js.org)

<LiveExample name="hellosolarsystem-mobx" />

<!--@include: ../../../packages/${NAME}/README.md-->
`,
      [`../../packages/${NAME}/README.md`]: `<p class="badges">
<a href="https://npmx.dev/package/${NAME}">npm</a>
</p>

\`\`\`bash
npm install --save-dev ${NAME}
\`\`\`

[Changelog](CHANGELOG.md)
`,
      'packages/ui-router-mobx.md': '# Not on the line\n',
      'guides/route-guards.md': '# Not on the line\n',
      [`reference/${NAME}/index.md`]: `# ${NAME}\n\n## Classes\n\n- [Store](classes/Store.md)\n`,
      [`reference/${NAME}/classes/Store.md`]: `# Class: Store\n\nHolds the state. See [the index](../index.md).\n`,
      [`reference/${NAME}/typedoc-sidebar.json`]: JSON.stringify([
        {
          text: 'Classes',
          items: [
            { text: 'Store', link: `/reference/${NAME}/classes/Store.md` },
          ],
        },
      ]),
    }).map(([file, text]) => [join(siteIn(''), file), text]),
  ),
);

// Through a symlink, as macOS's temporary folder is.
const checkout = join(folder({}), 'checkout');

symlinkSync(files, checkout);

/** The main site's build, where the reference has since dropped `Store`. */
const mainBuild = folder(
  Object.fromEntries(
    [
      'index.html',
      'site/index.html',
      'llms.txt',
      'favicon.ico',
      'apple-touch-icon.png',
      'images/lit-ui-router.svg',
      `packages/${NAME}.html`,
      `reference/${NAME}/index.html`,
    ].map((file) => [file, '']),
  ),
);

const root = join(mkdtempSync(join(tmpdir(), 'docs-line-out-')), 'v1');

const pageOf = (file: string): Document =>
  parseHtml(readFileSync(join(root, file), 'utf8'));

const hrefOf = (scope: HTMLElement, name: string): string | null =>
  getByRole(scope, 'link', { name }).getAttribute('href');

describe('a built package line', () => {
  before(async () => {
    assert.ok(LINE);
    await buildLine(
      {
        line: { package: NAME, id: 'v1', tag: `${NAME}@1.5.1`, router: 1 },
        checkout,
        pins: { [NAME]: '1', 'ui-router-mobx': '0.3' },
      },
      LINE,
      root,
    );
    await bakeLine(root, mainBuild);
  });

  it('holds its page, its reference, its assets and a 404 page at each root, and nothing else', () => {
    const files = globSync('**/*.*', { cwd: root });

    assert.deepEqual(files.filter((file) => file.endsWith('.html')).sort(), [
      `packages/${NAME}/v1.html`,
      `packages/${NAME}/v1/404.html`,
      `reference/${NAME}/v1/404.html`,
      `reference/${NAME}/v1/classes/Store.html`,
      `reference/${NAME}/v1/index.html`,
    ]);
    assert.ok(existsSync(join(root, `reference/${NAME}/v1/assets`)));
    assert.deepEqual(
      files.filter(
        (file) =>
          !file.endsWith('.html') &&
          !file.startsWith(`reference/${NAME}/v1/assets/`),
      ),
      [],
    );
  });

  it("keeps its own links on the line and sends the rest to the router's 1.x docs", () => {
    const main = getByRole(pageOf(`packages/${NAME}/v1.html`).body, 'main');

    for (const [name, href] of [
      ['Reference', `/reference/${NAME}/v1/`],
      ['Store', `/reference/${NAME}/v1/classes/Store`],
      ['Guards', '/v1/guides/route-guards#async'],
      ['Sibling', '/v1/packages/ui-router-mobx'],
      ['Redirects', '/v1/guides/redirects'],
      ['Releases', `/releases/${NAME}/`],
      ['App', '/app-mobx'],
      ['MobX', 'https://mobx.js.org'],
    ] as const)
      assert.equal(hrefOf(main, name), href, name);
  });

  it('has its own sidebar, and a top nav that leaves the line', () => {
    const { body } = pageOf(`reference/${NAME}/v1/classes/Store.html`);

    const sidebar = getByRole(body, 'navigation', {
      name: 'Sidebar Navigation',
    });

    assert.deepEqual(
      getAllByRole(sidebar, 'link').map((link) => link.getAttribute('href')),
      [
        `/packages/${NAME}/v1`,
        `/reference/${NAME}/v1/`,
        `/reference/${NAME}/v1/classes/Store`,
      ],
    );

    const nav = getByRole(body, 'navigation', { name: 'Main Navigation' });

    assert.equal(hrefOf(nav, 'Guides'), '/v1/guides/');
    assert.deepEqual(
      getAllByRole(body, 'link', { name: 'Lit UI Router' }).map((link) =>
        link.getAttribute('href'),
      ),
      ['/v1/', '/v1/'],
      'the logo and the footer',
    );
  });

  it('names its exact version in the banner, which links the same page in latest', () => {
    const banner = getByRole(
      pageOf(`reference/${NAME}/v1/classes/Store.html`).body,
      'note',
      { name: 'Docs version' },
    );

    assert.match(
      banner.textContent.replace(/\s+/g, ' '),
      /lit-ui-router-mobx 1\.x docs, from version 1\.5\.1\./,
    );
    assert.equal(
      hrefOf(banner, 'Go to latest'),
      `/reference/${NAME}/classes/Store`,
    );
  });

  it("pins its install commands, an included README's too, and drops the badges, the Markdown copy and the text for language models", () => {
    const doc = pageOf(`packages/${NAME}/v1.html`);
    const text = doc.body.textContent;

    assert.ok(text.includes(`npm install ${NAME}@1 ui-router-mobx@0.3 mobx`));
    assert.ok(text.includes(`npm install --save-dev ${NAME}@1`));
    assert.ok(!text.includes('For a language model.'));
    // Head metadata has no role, and the badges' absence is of a whole element.
    assert.ok(!doc.querySelector('[type="text/markdown"], .badges'));
  });

  it("runs the 1.x site's example and links its source at the tag", () => {
    const { body } = pageOf(`packages/${NAME}/v1.html`);

    assert.equal(
      getByTitle(body, /example$/).getAttribute('src'),
      '/v1/examples/hellosolarsystem-mobx/',
    );
    assert.equal(
      hrefOf(body, 'Hello Solar System (MobX) source on GitHub'),
      `https://github.com/simshanith/lit-ui-router/tree/${NAME}@1.5.1/examples/hellosolarsystem-mobx`,
    );
  });

  it("links an included README's files at the tag", () => {
    assert.equal(
      hrefOf(pageOf(`packages/${NAME}/v1.html`).body, 'Changelog'),
      `https://github.com/simshanith/lit-ui-router/blob/${NAME}@1.5.1/packages/${NAME}/CHANGELOG.md`,
    );
  });

  it("points each canonical at today's page, or the package's when it is gone", () => {
    for (const [file, path] of [
      [`packages/${NAME}/v1.html`, `/packages/${NAME}`],
      [`reference/${NAME}/v1/index.html`, `/reference/${NAME}/`],
      [`reference/${NAME}/v1/classes/Store.html`, `/packages/${NAME}`],
    ] as const)
      assert.equal(
        pageOf(file)
          .querySelector('link[rel="canonical"]')
          ?.getAttribute('href'),
        `${SITE_ORIGIN}${path}`,
        file,
      );

    assert.ok(
      !pageOf(`packages/${NAME}/v1/404.html`).querySelector(
        'link[rel="canonical"]',
      ),
    );
  });

  it('fails the bake on a link that names no page', async () => {
    const page = join(root, `packages/${NAME}/v1.html`);
    const html = readFileSync(page, 'utf8');

    writeFileSync(
      page,
      html.replace('/v1/guides/redirects', '/v1/guides/no-such-guide'),
    );
    await assert.rejects(bakeLine(root, mainBuild), {
      message: `/packages/${NAME}/v1: /v1/guides/no-such-guide is no page`,
    });
    writeFileSync(page, html);
  });
});

describe('a built line of a package with custom elements', () => {
  const name = 'lit-ui-router';
  const reference = `reference/${name}/v1`;
  const out = join(mkdtempSync(join(tmpdir(), 'docs-line-out-')), 'v1');

  // An element only the tag defines, in a manifest too large for Vite to inline.
  const manifest = {
    modules: [
      {
        path: 'src/tag-view.ts',
        declarations: [
          {
            name: 'TagView',
            customElement: true,
            summary: 'Shows a zebra.',
            description: 'x'.repeat(5000),
          },
        ],
        exports: [
          {
            kind: 'custom-element-definition',
            name: 'tag-view',
            declaration: { name: 'TagView' },
          },
        ],
      },
    ],
  };

  const page = (): Document =>
    parseHtml(readFileSync(join(out, reference, 'elements.html'), 'utf8'));

  before(async () => {
    const tag = folder(
      Object.fromEntries(
        Object.entries({
          [`packages/${name}.md`]: `# ${name}\n\n[Elements](/reference/${name}/elements)\n`,
          [`reference/${name}/index.md`]: `# ${name}\n\n## Classes\n\n- [TagView](classes/TagView.md)\n`,
          [`reference/${name}/classes/TagView.md`]: '# Class: TagView\n',
          [`reference/${name}/typedoc-sidebar.json`]: '[]',
          [`reference/${name}-elements.md`]:
            '# Custom elements\n\n<!-- element-index -->\n\n<ElementApiViewer />\n',
          'reference/index.md': '# Not on the line: aardvark\n',
          [`reference/${name}-mobx/index.md`]: '# Not on the line: wombat\n',
          [`node_modules/${name}/custom-elements.json`]:
            JSON.stringify(manifest),
        }).map(([file, text]) => [join(siteIn(''), file), text]),
      ),
    );

    const [line] = snapshotLines({
      others: [],
      packages: { [name]: [{ id: 'v1' }] },
    });

    assert.ok(line);
    await buildLine(
      {
        line: { package: name, id: 'v1', tag: `${name}@1.30.0`, router: 1 },
        checkout: tag,
        pins: {},
      },
      line,
      out,
    );
  });

  it("lists the tag's elements, each linking its class on the line", () => {
    const main = getByRole(page().body, 'main');

    assert.ok(main.textContent.includes('Shows a zebra.'));
    assert.equal(hrefOf(main, 'TagView'), `/${reference}/classes/TagView`);
  });

  it('is linked from the package page, the reference index and the sidebar', () => {
    const packagePage = parseHtml(
      readFileSync(join(out, `packages/${name}/v1.html`), 'utf8'),
    );

    const index = parseHtml(
      readFileSync(join(out, reference, 'index.html'), 'utf8'),
    );

    const sidebar = getByRole(page().body, 'navigation', {
      name: 'Sidebar Navigation',
    });

    for (const [scope, link] of [
      [getByRole(packagePage.body, 'main'), 'Elements'],
      [getByRole(index.body, 'main'), 'Custom elements'],
      [sidebar, 'Elements'],
    ] as const)
      assert.equal(hrefOf(scope, link), `/${reference}/elements`);
  });

  it("gives the viewer and the search index the tag's manifest", () => {
    const assets = join(out, reference, 'assets');

    const read = (pattern: string): string[] =>
      globSync(pattern, { cwd: assets }).map((file) =>
        readFileSync(join(assets, file), 'utf8'),
      );

    assert.deepEqual(read('custom-elements.*.json'), [
      JSON.stringify(manifest),
    ]);
    const search = read('**/*localSearchIndex*.js').join('');

    assert.ok(search.includes('zebra'));
    assert.doesNotMatch(search, /aardvark|wombat/, "another page's text");
  });
});

describe('installPins', () => {
  it("names the package's major, and each catalog peer's at its newest range", () => {
    assert.deepEqual(
      installPins(NAME, '1.5.1', {
        mobx: '^6.0.0 || ^7.0.0',
        'lit-ui-router': '^1.16.0',
        'ui-router-mobx': '^0.2.0 || ^0.3.0',
      }),
      { [NAME]: '1', 'lit-ui-router': '1', 'ui-router-mobx': '0.3' },
    );
  });
});
