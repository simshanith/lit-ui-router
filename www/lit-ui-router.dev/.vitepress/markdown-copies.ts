import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { markdownPath } from '../worker/docs-page.ts';
import { pageUrl, surfaceOf } from './surfaces.ts';

/** Whether the llms plugin writes a page's Markdown copy; a row it ignores is the list of exceptions. */
export const hasMarkdownCopy = (url: string): boolean =>
  surfaceOf(url).llms !== false;

/** Built pages without the Markdown copy the worker serves to a request for one, and exceptions that have one. */
export const copyProblems = (
  relativePaths: readonly string[],
  outDir: string,
): string[] =>
  relativePaths.flatMap((relativePath) => {
    const url = pageUrl(relativePath);
    const copy = markdownPath(url);
    const built = copy !== undefined && existsSync(join(outDir, copy));

    if (built === hasMarkdownCopy(url)) return [];

    return [
      built
        ? `${url}: has a Markdown copy, but its row in catalog/surfaces.ts says it has none`
        : `${url}: no Markdown copy at ${copy}`,
    ];
  });
