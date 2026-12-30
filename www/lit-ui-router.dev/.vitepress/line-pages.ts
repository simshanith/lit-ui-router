import { join } from 'node:path';

import type { Plugin } from 'vite';
import type { MarkdownRenderer } from 'vitepress';

import { lineHref } from './docs-line.ts';
import { elementIndex } from './element-index.ts';
import type { DocsLine } from './lines.ts';

const HTML_HREF = /(<a\s[^>]*?\bhref=")([^"]*)(?=")/g;

/** Points each link on a line's pages, Markdown or HTML, where `lineHref` sends it. */
export function lineLinks(md: MarkdownRenderer, line: DocsLine): void {
  const { rules } = md.renderer;
  const linkOpen = rules.link_open;

  if (!linkOpen) throw new Error('lineLinks: VitePress registers link_open');

  // Before VitePress's own rule, whose dead-link check then sees the line's links.
  rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const href = token?.attrGet('href');

    if (token && href) token.attrSet('href', lineHref(line, href));

    return linkOpen(tokens, idx, options, env, self);
  };

  for (const type of ['html_block', 'html_inline'] as const) {
    const html = rules[type];

    rules[type] = (tokens, idx, options, env, self) => {
      const token = tokens[idx];

      if (token)
        token.content = token.content.replace(
          HTML_HREF,
          (_, before: string, href: string) =>
            `${before}${lineHref(line, href)}`,
        );

      return html?.(tokens, idx, options, env, self) ?? token?.content ?? '';
    };
  }
}

const BADGES = /<p class="badges">[\s\S]*?<\/p>\n/g;

const INSTALL = /^([ \t]*(?:npm (?:install|i)|pnpm add|yarn add) )(.+)$/gm;

/** A tag's page as its line shows it: no badges, which name the newest release, and install commands at the line's versions. */
const linePage = (
  markdown: string,
  pins: Readonly<Record<string, string>>,
): string =>
  markdown.replace(BADGES, '').replace(
    INSTALL,
    (_, command: string, names: string) =>
      command +
      names
        .split(' ')
        .map((name) =>
          Object.hasOwn(pins, name) ? `${name}@${pins[name]}` : name,
        )
        .join(' '),
  );

/** Applies `linePage` to each page once VitePress has expanded its includes. */
export function linePages(
  md: MarkdownRenderer,
  pins: Readonly<Record<string, string>>,
): void {
  md.core.ruler.after('normalize', 'line-page', (state) => {
    state.src = linePage(state.src, pins);
  });
}

const ELEMENT_INDEX = '<!-- element-index -->';

/** A tag's page with the elements its own build and reference list, not this checkout's. */
export const lineElements = (markdown: string, srcDir: string): string =>
  markdown.replace(ELEMENT_INDEX, () => elementIndex(srcDir));

/** Applies `lineElements` to each page the build reads; search reads the source itself. */
export const lineElementsPlugin = (srcDir: string): Plugin => ({
  name: 'line-elements',
  enforce: 'pre',
  transform: {
    filter: { id: /\.md$/, code: ELEMENT_INDEX },
    handler: (code) => ({ code: lineElements(code, srcDir), map: null }),
  },
});

/** Gives the theme's element viewer the manifest the tag's build ships, not this checkout's. */
export const lineManifestPlugin = (srcDir: string): Plugin => ({
  name: 'line-manifest',
  enforce: 'pre',
  resolveId: {
    filter: { id: /\/custom-elements\.json(?:\?|$)/ },
    handler(id) {
      return this.resolve(id, join(srcDir, 'index.md'), { skipSelf: true });
    },
  },
});

/** Gives a tag's pages the theme's Vue, not the tag's own copy. */
export const lineVuePlugin = (srcDir: string): Plugin => ({
  name: 'line-vue',
  enforce: 'pre',
  resolveId: {
    filter: { id: /^vue(?:\/|$)/ },
    handler(id, importer) {
      return importer?.startsWith(srcDir)
        ? this.resolve(id, import.meta.filename, { skipSelf: true })
        : null;
    },
  },
});
