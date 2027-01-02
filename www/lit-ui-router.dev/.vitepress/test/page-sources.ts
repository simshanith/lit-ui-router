import { globSync } from 'node:fs';

import { ELEMENT_REFERENCES } from '../../catalog/references.ts';
import { GENERATED_PAGES } from '../page-meta.ts';

/** VitePress's page glob ignores these at any depth, so build output such as `worker/dist/README.md` is never a page. */
export const VITEPRESS_IGNORE = ['**/node_modules/**', '**/dist/**'];

/** The hand-written Markdown under `site` that VitePress builds into pages, in path order. */
export function pageSources(site: string, exclude: string[] = []): string[] {
  return globSync('**/*.md', {
    cwd: site,
    exclude: [...VITEPRESS_IGNORE, ...GENERATED_PAGES, ...exclude],
  }).sort();
}

/** Every page under `site`, generated ones included, at the path the config's rewrites give it. */
export function sitePages(site: string): string[] {
  const rewrites = new Map<string, string>(
    Object.values(ELEMENT_REFERENCES).map(({ source, link }) => [
      source,
      `${link.slice(1)}.md`,
    ]),
  );

  return globSync('**/*.md', { cwd: site, exclude: VITEPRESS_IGNORE }).map(
    (source) => rewrites.get(source) ?? source,
  );
}
