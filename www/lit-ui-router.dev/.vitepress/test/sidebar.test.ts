import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import type { DefaultTheme } from 'vitepress';

import { packagePagePath, PACKAGES } from '../../catalog/packages.ts';
import { API_REFERENCES } from '../../catalog/references.ts';
import { packageLabelHtml } from '../package-label.ts';
import { sidebarByPath } from '../reference-sidebar.ts';
import { SITE_SIDEBAR } from '../sidebar.ts';

const site = join(import.meta.dirname, '../..');

const flat = (
  items: readonly DefaultTheme.SidebarItem[],
): DefaultTheme.SidebarItem[] =>
  items.flatMap((item) => [item, ...flat(item.items ?? [])]);

const linksOf = (items: readonly DefaultTheme.SidebarItem[]): string[] =>
  flat(items).flatMap(({ link }) => (link ? [link] : []));

const sidebars = Object.entries(SITE_SIDEBAR);

const references = PACKAGES.flatMap(({ name }) => {
  const link = API_REFERENCES[name];

  return link ? [{ name, link }] : [];
});

/** The member pages typedoc generated for a reference; the kind headings it also links are flattened away. */
const generatedLinks = (link: string): string[] =>
  linksOf(
    // SAFETY: typedoc-vitepress-theme emits typedoc-sidebar.json as SidebarItem[]
    JSON.parse(
      readFileSync(join(site, link, 'typedoc-sidebar.json'), 'utf8'),
    ) as DefaultTheme.SidebarItem[],
  ).filter((href) => href.endsWith('.md'));

describe('sidebarByPath', () => {
  const catalog: DefaultTheme.SidebarItem[] = [
    { text: 'Guides', items: [{ text: 'Linting', link: '/guides/linting' }] },
    {
      text: 'API',
      items: [
        {
          text: 'ui-router-otel',
          link: '/reference/ui-router-otel/',
          collapsed: true,
          items: [{ text: 'Elements', link: '/reference/ui-router-otel/el' }],
        },
      ],
    },
  ];

  const member = { text: 'trace', link: '/reference/ui-router-otel/trace.md' };

  const built = sidebarByPath(catalog, {
    '/reference/ui-router-otel/': [member],
  });

  it('keeps a reference as a single link in the catalog sidebar', () => {
    assert.deepEqual(built['/'], [
      catalog[0],
      {
        text: 'API',
        items: [{ text: 'ui-router-otel', link: '/reference/ui-router-otel/' }],
      },
    ]);
  });

  it("gives a reference a sidebar of the way back, its pages and its members, keyed by the reference's path", () => {
    assert.deepEqual(Object.keys(built), ['/', '/reference/ui-router-otel/']);
    assert.deepEqual(built['/reference/ui-router-otel/'], [
      {
        text: 'Package',
        items: [{ text: 'ui-router-otel', link: '/packages/ui-router-otel' }],
      },
      {
        text: 'API',
        items: [
          { text: 'Overview', link: '/reference/', docFooterText: 'API' },
          {
            text: 'ui-router-otel',
            link: '/reference/ui-router-otel/',
            collapsed: false,
            items: [
              { text: 'Elements', link: '/reference/ui-router-otel/el' },
              member,
            ],
          },
        ],
      },
    ]);
  });
});

describe('the site sidebar', () => {
  it('has the catalog sidebar and one sidebar per API reference', () => {
    assert.deepEqual(
      sidebars.map(([path]) => path).sort(),
      ['/', ...references.map(({ link }) => link)].sort(),
    );
  });

  it('lists no generated member in the catalog sidebar', () => {
    const inside = linksOf(SITE_SIDEBAR['/'] ?? []).filter((href) =>
      references.some(({ link }) => href.startsWith(link) && href !== link),
    );

    assert.deepEqual(inside, []);
  });

  it('lists every generated member once, in the sidebar of its own reference', () => {
    for (const { link } of references) {
      const generated = generatedLinks(link);

      assert.notDeepEqual(generated, [], link);

      for (const [path, items] of sidebars) {
        const listed = linksOf(items);

        assert.deepEqual(
          generated.filter((href) => listed.includes(href)),
          path === link ? generated : [],
          `${link} members in the ${path} sidebar`,
        );
        assert.equal(new Set(listed).size, listed.length, path);
      }
    }
  });

  it('opens each reference sidebar with the way back, then only its own pages', () => {
    for (const { name, link } of references) {
      const [packagePage, index, own, ...rest] = linksOf(
        SITE_SIDEBAR[link] ?? [],
      );

      assert.deepEqual(
        [packagePage, index, own],
        [packagePagePath(name), '/reference/', link],
      );
      assert.deepEqual(
        rest.filter((href) => !href.startsWith(link)),
        [],
        link,
      );
    }
  });

  it('marks up the package name on the reference heading and keeps the pager plain', () => {
    for (const { name, link } of references) {
      const heading = flat(SITE_SIDEBAR[link] ?? []).find(
        (item) => item.link === link,
      );

      assert.deepEqual(
        [heading?.text, heading?.docFooterText],
        [packageLabelHtml(name), name],
      );
    }
  });
});
