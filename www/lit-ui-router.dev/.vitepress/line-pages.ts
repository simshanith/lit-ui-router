import type { Plugin } from 'vite';
import type { MarkdownRenderer } from 'vitepress';

import { lineHref } from './docs-line.ts';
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

const BADGES = /<p class="badges">[\s\S]*?<\/p>\n/;

const INSTALL = /^([ \t]*(?:npm (?:install|i)|pnpm add|yarn add) )(.+)$/gm;

/** A tag's page as its line shows it: no badges, which name the newest release, and install commands at the line's versions. */
export const linePage = (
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

/** Reads a tag's pages into this checkout's build: `linePage` runs first, and their Vue is the theme's, not the tag's own copy. */
export const linePagePlugin = (
  srcDir: string,
  pins: Readonly<Record<string, string>>,
): Plugin => ({
  name: 'line-page',
  enforce: 'pre',
  resolveId: {
    filter: { id: /^vue(?:\/|$)/ },
    handler(id, importer) {
      return importer?.startsWith(srcDir)
        ? this.resolve(id, import.meta.filename, { skipSelf: true })
        : null;
    },
  },
  transform: {
    filter: { id: /\.md$/ },
    handler: (code) => ({ code: linePage(code, pins), map: null }),
  },
});
