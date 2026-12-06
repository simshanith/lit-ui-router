import { globSync } from 'node:fs';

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
